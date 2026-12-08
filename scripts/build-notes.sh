#!/bin/sh
# build-notes.sh — rewrite the build block in README.md after a verified publish.
#
# Usage:
#   scripts/build-notes.sh <publish-commit> <index-bytes> <sha256> "<first-served>" "<what changed>"
#
# Example:
#   scripts/build-notes.sh 748ce7dd 2833200 ea24c04c... "8 Dec 2026, 19:56:58 EET" "Rollback to last QA-passed build"
#
# Only the lines between <!-- BUILD-NOTES-START --> and <!-- BUILD-NOTES-END -->
# in README.md are replaced. Everything else in the file is untouched. Running
# it twice with the same arguments leaves the file byte-identical. It needs
# only sh, awk, sed and mktemp.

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

# table cells cannot carry pipes or newlines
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
BEGIN { inblock = 0; wrote = 0 }
/BUILD-NOTES-START/ && !wrote {
  print "<!-- BUILD-NOTES-START -->"
  print "| Field | Value |"
  print "| --- | --- |"
  print "| Publish commit | `" c "` |"
  print "| index.html bytes | " b " |"
  print "| SHA-256 | `" s "` |"
  print "| First served | " t " |"
  print "| What changed | " n " |"
  inblock = 1; wrote = 1
  next
}
/BUILD-NOTES-END/ && inblock {
  print "<!-- BUILD-NOTES-END -->"
  inblock = 0
  next
}
inblock { next }
{ print }
' "$README" > "$TMP"

cat "$TMP" > "$README"

echo "build-notes: README.md updated. Current block:"
sed -n '/BUILD-NOTES-START/,/BUILD-NOTES-END/p' "$README"
