#!/bin/sh
# build-notes.sh — refresh the build block in README.md after a verified publish.
#
# Usage:
#   scripts/build-notes.sh <publish-commit> <index-bytes> <sha256> "<first-served>" "<what changed>"
#
# Example:
#   scripts/build-notes.sh c3e52b6adb45... 3812890 c1ea3807d848... "10 Dec 2026, 12:21:23 EET" "Stand up zooms to the wide map"
#
# It rewrites five rows of the block between <!-- BUILD-NOTES-START --> and
# <!-- BUILD-NOTES-END -->: "Publish commit", "index.html bytes", "SHA-256",
# "First served" and "What changed". Every other row in the block — Workflow
# run, Rollback point, Bundle patch history, Known source gap, Not the deploy
# target, or anything added by hand — is left exactly as it is, in its place.
# Text outside the block is never touched. Running it twice with the same
# arguments leaves the file byte-identical. It needs only sh, awk, sed, grep
# and mktemp.

set -eu

if [ "$#" -ne 5 ]; then
  echo "usage: $0 <publish-commit> <index-bytes> <sha256> \"<first-served>\" \"<what changed>\"" >&2
  exit 2
fi

COMMIT=$1
BYTES=$2
SHA=$3
SERVED=$4
NOTE=$5

case "$BYTES" in
  ''|*[!0-9]*) echo "build-notes: index bytes must be a number, got '$BYTES'" >&2; exit 2 ;;
esac
case "$SHA" in
  *[!0-9a-fA-F]*) echo "build-notes: sha256 must be hex, got '$SHA'" >&2; exit 2 ;;
esac
if [ "${#SHA}" -ne 64 ]; then
  echo "build-notes: sha256 must be 64 hex characters, got ${#SHA}" >&2
  exit 2
fi
if [ -z "$COMMIT" ] || [ -z "$SERVED" ] || [ -z "$NOTE" ]; then
  echo "build-notes: commit, first-served time and change note are all required" >&2
  exit 2
fi

# a table cell cannot carry a pipe or a newline
NOTE=$(printf '%s' "$NOTE" | tr '\n' ' ' | tr '|' '/')
SERVED=$(printf '%s' "$SERVED" | tr '\n' ' ' | tr '|' '/')

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
README="$ROOT/README.md"

if [ ! -f "$README" ]; then
  echo "build-notes: no README.md at $README" >&2
  exit 1
fi
if ! grep -q 'BUILD-NOTES-START' "$README" || ! grep -q 'BUILD-NOTES-END' "$README"; then
  echo "build-notes: README.md has no BUILD-NOTES-START / BUILD-NOTES-END markers" >&2
  exit 1
fi

TMP=$(mktemp)
trap 'rm -f "$TMP"' EXIT HUP INT TERM

awk -v c="$COMMIT" -v b="$BYTES" -v s="$SHA" -v t="$SERVED" -v n="$NOTE" '
function trim(x) { gsub(/^[ \t]+/, "", x); gsub(/[ \t]+$/, "", x); return x }
BEGIN { inblock = 0 }
/BUILD-NOTES-START/ {
  print "<!-- BUILD-NOTES-START -->"
  inblock = 1
  next
}
/BUILD-NOTES-END/ && inblock {
  if (!seen["Publish commit"])    print "| Publish commit | `" c "` |"
  if (!seen["index.html bytes"])  print "| index.html bytes | " b " |"
  if (!seen["SHA-256"])           print "| SHA-256 | `" s "` |"
  if (!seen["First served"])      print "| First served | " t " |"
  if (!seen["What changed"])      print "| What changed | " n " |"
  print "<!-- BUILD-NOTES-END -->"
  inblock = 0
  next
}
inblock && /^[ \t]*\|/ {
  np = split($0, parts, "|")
  key = (np >= 2) ? trim(parts[2]) : ""
  if (key == "Publish commit") { print "| Publish commit | `" c "` |"; seen[key] = 1; next }
  if (key == "index.html bytes") { print "| index.html bytes | " b " |"; seen[key] = 1; next }
  if (key == "SHA-256") { print "| SHA-256 | `" s "` |"; seen[key] = 1; next }
  if (key == "First served") { print "| First served | " t " |"; seen[key] = 1; next }
  if (key == "What changed") { print "| What changed | " n " |"; seen[key] = 1; next }
  print $0
  next
}
{ print }
' "$README" > "$TMP"

cat "$TMP" > "$README"

echo "build-notes: README.md updated. Current block:"
sed -n '/BUILD-NOTES-START/,/BUILD-NOTES-END/p' "$README"
