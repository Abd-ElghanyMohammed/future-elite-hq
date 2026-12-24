# -*- coding: utf-8 -*-
"""The greeter's answer service.

A question goes in, a recorded clip comes out. The store is the only source: there is no
model call anywhere in this file, by decision, so a question the store does not hold is
answered with the refusal rather than guessed at.

Order: a briefing step, if one is asked for, then the store's own matching, then the guard
for questions that are none of the greeter's business. Every outcome ends on a clip that
exists on disk.
"""
import hashlib, json, os, sqlite3, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
# In the package this file sits in runtime/ and the store sits one level up; in a checkout they
# sit together. GREETER_ROOT overrides both.
ROOT = os.environ.get("GREETER_ROOT") or (os.path.dirname(HERE) if os.path.basename(HERE) == "runtime" else HERE)
sys.path.insert(0, HERE)

import service                                    # the matcher: phrases, keys, slots, steps
from service import route, toks, OFFTOPIC

DB = os.environ.get("GREETER_DB", os.path.join(ROOT, "greeter.db"))
AUD = os.environ.get("GREETER_AUDIO", os.path.join(ROOT, "audio"))

STATS = {"requests": 0, "store_hit": 0, "step_explain": 0, "ambiguous": 0,
         "guard": 0, "no_clip": 0, "step_missing": 0, "miss": 0, "refusal_served": 0}


def _db():
    con = sqlite3.connect(DB)
    con.executescript("""
    CREATE TABLE IF NOT EXISTS log2(ts INTEGER, player TEXT, question TEXT, kind TEXT, answer_id TEXT,
        score REAL, note TEXT);
    """)
    return con


def _clip(path):
    """The clip path as stored, which is relative to the package root, made absolute here."""
    if not path:
        return ""
    return path if os.path.isabs(path) else os.path.join(ROOT, path)


def _row(con, aid):
    """A row is servable only when its clip is on disk: no clip, no answer."""
    r = con.execute("SELECT id,text,audio,audio_sha FROM answers WHERE id=?", (aid,)).fetchone()
    if not r or not r[2] or not r[3]:
        return None
    p = _clip(r[2])
    if not os.path.exists(p) or os.path.getsize(p) == 0:
        return None
    return (r[0], r[1], p, r[3])


def _safe(con, aid):
    """The row if it can be played, otherwise the stored refusal."""
    return _row(con, aid) or _row(con, "not_in_rules")


def answer(con, q, player, step=None):
    """(row, kind, extra). row is (id, text, audio, sha)."""
    if step:                                       # a checkpoint asking for this part again
        try:
            r = con.execute("SELECT answer_id FROM steps WHERE step=?", (step,)).fetchone()
        except Exception:
            r = None
        if r:
            row = _row(con, r[0])
            if row is not None:
                return row, "step_explain", {"note": step}
        return _safe(con, "not_in_rules"), "step_missing", {"note": step}

    if set(toks(q)) & OFFTOPIC:
        return _safe(con, "off_topic"), "guard", {"note": "not the greeter's business"}

    aid, how, score = route(q, con)
    if aid is None and how == "ambiguous":         # two rows fit equally: ask, do not pick
        return _safe(con, "ambiguous"), "ambiguous", {"score": score, "note": "two rows fit the words"}
    if aid is not None:
        row = _row(con, aid)
        if row is not None:
            return row, "store_hit", {"score": score, "match": how}
        return _safe(con, "not_in_rules"), "no_clip", {"note": "matched %s but its clip is missing" % aid}
    return _safe(con, "not_in_rules"), "miss", {"score": score, "note": how}


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def _send(self, code, body, ctype="application/json; charset=utf-8", extra=None):
        self.send_response(code); self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (extra or {}).items(): self.send_header(k, v)
        self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        if self.path == "/stats":
            return self._send(200, json.dumps(STATS).encode())
        if self.path.startswith("/log/ambiguous"):
            con = _db()
            rows = con.execute("""SELECT question, count(*) n, max(ts) last FROM log2
                                  WHERE kind='ambiguous' GROUP BY question ORDER BY n DESC, last DESC LIMIT 100""").fetchall()
            con.close()
            return self._send(200, json.dumps([{"question": r[0], "times": r[1], "last": r[2]} for r in rows],
                                              ensure_ascii=False).encode())
        if self.path.startswith("/log/todo"):
            con = _db()
            rows = con.execute("""SELECT question, count(*) n, max(ts) last FROM log2
                                  WHERE kind IN ('miss','no_clip','step_missing','guard')
                                  GROUP BY question ORDER BY n DESC, last DESC LIMIT 100""").fetchall()
            con.close()
            return self._send(200, json.dumps([{"question": r[0], "times": r[1], "last": r[2]} for r in rows],
                                              ensure_ascii=False).encode())
        if self.path.startswith("/log"):
            con = _db()
            rows = con.execute("""SELECT ts,player,question,kind,answer_id,score,note FROM log2
                                  ORDER BY ts DESC LIMIT 100""").fetchall()
            con.close()
            cols = ["ts", "player", "question", "kind", "answer_id", "score", "note"]
            return self._send(200, json.dumps([dict(zip(cols, r)) for r in rows], ensure_ascii=False).encode())
        if self.path.startswith("/audio/"):
            aid = self.path.split("/")[-1].rsplit(".", 1)[0]
            con = _db()
            r = con.execute("SELECT audio FROM answers WHERE id=?", (aid,)).fetchone(); con.close()
            p = _clip(r[0]) if r else ""
            if not p or not os.path.exists(p):
                return self._send(404, b'{"error":"no audio"}')
            data = open(p, "rb").read()
            mime = "audio/wav" if p.endswith(".wav") else "audio/mpeg"
            return self._send(200, data, mime, {"X-Audio-SHA256": hashlib.sha256(data).hexdigest()})
        self._send(404, b'{"error":"not found"}')
    def do_POST(self):
        if self.path != "/ask":
            return self._send(404, b'{"error":"not found"}')
        ln = int(self.headers.get("Content-Length", "0"))
        try:
            body = json.loads(self.rfile.read(ln) or b"{}")
        except Exception:
            return self._send(400, b'{"error":"bad json"}')
        q = body.get("q", ""); player = body.get("player", "anon"); step = body.get("step") or None
        STATS["requests"] += 1
        con = _db()
        row, kind, extra = answer(con, q, player, step)
        if row is None:                            # nothing playable at all: say so, do not crash
            con.close()
            return self._send(500, json.dumps({"error": "no playable clip in the store"}).encode())
        STATS[kind] = STATS.get(kind, 0) + 1
        if kind != "store_hit":
            STATS["refusal_served"] += 1
        con.execute("INSERT INTO log2 VALUES(?,?,?,?,?,?,?)",
                    (int(time.time() * 1000), player, q or ("step:" + str(step)), kind, row[0],
                     extra.get("score"), extra.get("note")))
        con.commit(); con.close()
        out = {"question": q, "player": player, "step": step, "kind": kind, "answer_id": row[0],
               "text": row[1], "text_sha256": hashlib.sha256(row[1].encode()).hexdigest(),
               "audio_sha256": row[3], "audio_url": "/audio/%s%s" % (row[0], os.path.splitext(row[2])[1])}
        out.update({k: v for k, v in extra.items() if v is not None})
        self._send(200, json.dumps(out, ensure_ascii=False).encode())


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    print("greeter store on http://127.0.0.1:%d  (db %s, clips %s)" % (port, DB, AUD), flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
