# -*- coding: utf-8 -*-
"""Greeter answer service: store and replay, with a logged miss path.

No model is called at request time. A question either hits a stored answer,
or it does not, and the miss is logged with the player's exact words.
"""
import hashlib, json, os, re, sqlite3, sys, time, unicodedata
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import answers as AN

DB = os.environ.get("GREETER_DB", os.path.join(os.path.dirname(os.path.abspath(__file__)), "greeter.db"))
CONFIDENT = 0.60      # similarity at or above this may answer as if sure
AMBIGUITY = 0.06      # two answers that fit the words this closely: refuse rather than pick
KEY_SIM = {2: 0.60, 3: 0.45}
WEIGHTED = 1.01
SUBJECT_STAGE = False
SLOTS_ON = True         # the three-slot table answers first when it can    # subject-only matching let too many neighbours through; kept off          # share of the question's rare words one row must cover
WEIGHTED_MARGIN = 0.08
FUZZY_MARGIN = 0.10      # a plain similarity answer needs a clear lead   # and how far ahead of the next row it must be   # a short key pattern has to be backed by a real overlap with the answer
LOW_BAND = 0.45       # between LOW_BAND and CONFIDENT: log it, do not answer
KEY_FLOOR = 0.0       # 0 = off: the patterns carry the intent, not the similarity
STATS = {"requests":0,"exact_hits":0,"key_hits":0,"fuzzy_hits":0,
         "low_confidence":0,"misses":0,"off_topic":0,"audio_bytes_served":0}

STRONG = set("""طلقه طلقات رصاص بندقيه ماسوره صحة صحه جوله جولات مبارزه
تحميله تحميل غرض اغراض سجاير كلبش زجاجه بيره منشار ادرينالين تليفون عاكس انفرتر ترابيزه
قواعد قاعده ديلر بندقية""".split())
WEAK = set("""ماتش لعبه دور خصم لاعب لاعبين ضرب ضربت""".split())
OUT_OF_SCOPE = set("""اشتري اشتريه ادفع فلوس بفلوس اكلم اتكلم كلام غلطت بالغلط
احتفظ اخبي اخفي اغش اهرب انترنت باسورد اكونت تسجيل""".split())
OFFTOPIC = set("""كوره اهلي زمالك منتخب مباراه الدولار بنك سعر امتحان مذاكره طقس جو
سياسه انتخابات فيلم اغنيه واتساب انستجرام تيك شغل مرتب""".split())

def norm(s):
    s = unicodedata.normalize("NFKC", s)
    s = re.sub(r"[\u064B-\u0652\u0670\u0640]", "", s)
    s = re.sub(r"[\u060C\u061B\u061F\u066A-\u066D\u06D4]", " ", s)
    s = re.sub(r"[^\w\s\u0600-\u06FF]", " ", s)
    s = (s.replace("أ","ا").replace("إ","ا").replace("آ","ا").replace("ى","ي")
          .replace("ة","ه").replace("ؤ","و").replace("ئ","ي"))
    return re.sub(r"\s+", " ", s).strip()

def base(t):
    return t[2:] if t.startswith("ال") and len(t) > 4 else t

def toks(s):
    out = []
    for t in norm(s).split():
        if not t:
            continue
        t = base(t)
        t = TOKEN_ALIAS.get(t, t)
        out.append(t)
    return out

def in_scope(q):
    ts = set(toks(q))
    if ts & OFFTOPIC: return False
    if ts & STRONG: return True
    if (ts & WEAK) and ("قواعد" in ts or "قاعده" in ts): return True
    return False

def trig(s):
    n = norm(s)
    return {n[i:i+3] for i in range(max(0, len(n)-2))}

def sim(q, canon):
    a, b = set(toks(q)), set(toks(canon))
    j = len(a & b)/len(a | b) if a and b else 0.0
    ca, cb = trig(q), trig(canon)
    tj = len(ca & cb)/len(ca | cb) if ca and cb else 0.0
    return 0.5*j + 0.5*tj

def _canon(con):
    out = [{"q": a["q"], "id": a["id"]} for a in AN.A]
    try:
        for aid, question in con.execute("SELECT id, question FROM answers WHERE question IS NOT NULL"):
            out.append({"q": question, "id": aid})
    except Exception:
        pass
    return out

SUBJECTS = set("""منشار زجاجه بيره سجاير ادرينالين تليفون عاكس جامر صحه تحميل جوله دور عملة ماتش
دعوه ترابيزه اغراض باهت ماسوره طلقه ضربه خصم لاعب قاعده شرح بواب ايد باب حياه""".split())

TOKEN_ALIAS = {"غرض": "اغراض", "ايدي": "ايد", "اديه": "ايد", "لعبه": "ماتش", "العب": "ماتش", "نلعب": "ماتش", "بلعب": "ماتش",
               "صاحبي": "لاعب", "واحد": "لاعب", "لاعبين": "لاعب",
               "صحتي": "صحه", "صحته": "صحه", "اغراضي": "اغراض", "دوري": "دور",
               "طلقاتي": "طلقات", "الطلقات": "طلقات"}

INTENT = {
 "does": ["بيعمل", "بتعمل", "شغلته", "وظيفته", "فايدته", "لزمته"],
 "when": ["امتى", "وقت", "متى"],
 "how": ["ازاي", "كيف", "طريقه"],
 "why": ["ليه", "لماذا"],
 "howmuch": ["كام", "قد"],
 "can": ["ينفع", "اقدر", "ممكن", "مسموح"],
 "whatif": ["لو"],
 "who": ["مين", "لمين"],
 "where": ["فين"],
 "which": ["انهي"],
 "what": ["ايه", "يعني", "معني"],
 "shows": ["بيوري", "بتوري", "بتوريك", "بتوريني", "توريني", "اشوف", "بتشوف"],
 "affects": ["بياثر", "بتاثر", "بيوثر"],
 "happens": ["بيحصل", "هيحصل", "بيصير"],
 "starts": ["بيبدا", "يبدا", "بتدي"],
 "changes": ["بيزيد", "بتزيد", "بيتغير", "بتتغير"],
}


# every word list is stored in the same shape the player's words come back in
def _nset(words):
    return [norm(w) for w in words]


for _k in list(INTENT):
    INTENT[_k] = [norm(_w) for _w in INTENT[_k]]


def _entries(con):
    """Everything reachable by words: the code set, plus every recorded row and its keys."""
    out = {}
    for a in AN.A:
        e = out.setdefault(a["id"], {"q": a["q"], "text": a["a"], "keys": []})
        e["keys"] += [(pat, None) for pat in a["keys"]]
    try:
        rows = con.execute("""SELECT k.id, k.pattern, a.question, a.text, k.subject FROM keys k
                              LEFT JOIN answers a ON a.id = k.id""").fetchall()
    except Exception:
        rows = []
    for aid, pattern, question, text, subject in rows:
        e = out.setdefault(aid, {"q": question or "", "text": text or "", "keys": []})
        if not e["q"]:
            e["q"] = question or ""
        e["keys"].append((pattern.split(), subject))
    try:                                   # every phrasing we already hold counts as the row's shape
        for aid, n in con.execute("SELECT answer_id, norm FROM aliases"):
            e = out.get(aid)
            if e is not None:
                e.setdefault("forms", []).append(n)
    except Exception:
        pass
    return out

def key_candidates(q, con):
    ts = set(toks(q))
    out = []
    for aid, e in _entries(con).items():
        forms = [e["q"], e.get("text") or ""] + e.get("forms", [])
        form_words = set()
        for f in forms:
            form_words |= set(toks(f))
        for pat, subject in e["keys"]:
            p = [base(t) for x in pat for t in norm(x).split()]
            if p and all(x in ts for x in p):
                sc = max([sim(q, f) for f in forms if f] or [0.0])
                ok_subject = bool(subject) and base(subject) in form_words
                out.append((len(p), sc, aid, ok_subject))
    out.sort(reverse=True)
    return out

ITEM_WORDS = {"عاكس":"inverter","انفرتر":"inverter","بيره":"beer","سجاير":"cigarettes",
              "سيجاره":"cigarettes","كلبش":"cuffs","زجاجه":"glass","مكبيره":"glass",
              "منشار":"saw","ادرينالين":"adrenaline","تليفون":"phone"}

STOP = set("""لو في من على عن ان انا انت هو هي ايه ازاي امتي ليه يعني بجد طيب كده ده دي دا
مش ما لا اه ينفع ممكن عايز اقدر مع الي""".split())

def clause_covered(q, answer_text, forms=None):
    """A conditional clause the stored answer does not talk about is a different question."""
    ts = toks(q)
    if "لو" not in ts:
        return True
    tail = ts[ts.index("لو")+1:]
    cond = [t for t in tail if t not in STOP]
    if not cond:
        return True
    have = set(toks(answer_text))
    for f in (forms or []):
        have |= set(toks(f))
    covered = sum(1 for t in cond if t in have) / len(cond)
    return covered >= 0.8

def _about(q, aid, con):
    """Is this answer actually about the words the question used?"""
    try:
        text = (con.execute("SELECT text FROM answers WHERE id=?", (aid,)).fetchone() or [""])[0] or ""
    except Exception:
        text = ""
    if not text:
        for a in AN.A:
            if a["id"] == aid:
                text = a["a"]
    want = [t for t in toks(q) if t not in STOP]
    if not want:
        return True
    have = set(toks(text))
    return sum(1 for t in want if t in have) / len(want) >= 0.5


_IDF_CACHE = None
_SUBJ_CACHE = None


def _idf(con):
    """How rare each word is across everything the store says, so a shared منشار counts and a shared ايه does not."""
    global _IDF_CACHE
    if _IDF_CACHE is not None:
        return _IDF_CACHE
    import math
    docs = []
    try:
        for aid, question, text in con.execute("SELECT id, question, text FROM answers"):
            docs.append(set(toks((question or "") + " " + (text or ""))))
        for (n,) in con.execute("SELECT norm FROM aliases"):
            docs.append(set(toks(n)))
    except Exception:
        pass
    for a in AN.A:
        docs.append(set(toks(a["q"] + " " + a["a"])))
    df = {}
    for d in docs:
        for t in d:
            df[t] = df.get(t, 0) + 1
    n = max(1, len(docs))
    _IDF_CACHE = {t: math.log(1 + n / (1 + c)) for t, c in df.items()}
    return _IDF_CACHE


def _weighted(q, con):
    """How much of the question's rare wording one row covers, so a new phrasing still lands."""
    idf = _idf(con)
    qw = [t for t in set(toks(q)) if t not in STOP]
    if not qw:
        return []
    total = sum(idf.get(t, 3.0) for t in qw)
    out = []
    for aid, e in _entries(con).items():
        forms = [e["q"], e.get("text") or ""] + e.get("forms", [])
        words = set()
        for f in forms:
            words |= set(toks(f))
        got = sum(idf.get(t, 3.0) for t in qw if t in words)
        out.append((got / total if total else 0.0, aid))
    out.sort(reverse=True)
    return out


VERBS = set("""بيعمل بتعمل بيسوي بيحصل بيصير بيبدا يبدا بيخلص بيقفل بيوقف بيتغير بيزيد بيقل
بياخد بيديني بيرجع بيطلع بيخلي بيشيل بيقلب بيوري بتوري بيقول بتقول بيسقط بيسرق بيأجل بياجل
بيضرب بتضرب بتخلص بيخلص بيحسم بيكسب بيخسر بيدفع بيستخدم بتستخدم بيشتري بيبعت بيبعت بيلغي
بتلغي بيروح بتروح بيجي بيجيب بيحط بيتحط بيبقي بيفضل بتحتاج محتاج ينفع اقدر ممكن لازم""".split())


def _subject_rows(con):
    """Which rows are about each subject, from their names."""
    global _SUBJ_CACHE
    if _SUBJ_CACHE is not None:
        return _SUBJ_CACHE
    import importlib
    ik = importlib.import_module("intent_keys")
    out = {}
    for aid, question in con.execute("SELECT id, question FROM answers"):
        subj = ik.subject_of(aid, question)
        if subj:
            out.setdefault(subj, []).append(aid)
    _SUBJ_CACHE = out
    return out


def _by_keys(q, con):
    """The pattern stage. Returns (answer_id, score) or (None, reason)."""
    cands = key_candidates(q, con)
    if not cands:
        return None, "no_key"
    spec, sc, aid, ok_subject = cands[0]
    floor = 0.0 if ok_subject else KEY_SIM.get(spec, 0.30)
    if sc < floor:
        return None, "low_confidence"
    rivals = [c for c in cands if c[0] == spec and c[2] != aid]
    if rivals and (sc - max(r[1] for r in rivals)) < AMBIGUITY:
        return None, "ambiguous"
    text = (con.execute("SELECT text FROM answers WHERE id=?", (aid,)).fetchone() or [""])[0]
    named = {ITEM_WORDS[t] for t in toks(q) if t in ITEM_WORDS}
    words = set(toks(text))
    about = {n for n in named
             if aid == n or aid.startswith(n + "_")
             or any(w in words for w, v in ITEM_WORDS.items() if v == n)}
    if named and not about:
        return None, "other_item"
    forms = []
    try:
        qrow = con.execute("SELECT question FROM answers WHERE id=?", (aid,)).fetchone()
        if qrow and qrow[0]:
            forms.append(qrow[0])
        forms += [r[0] for r in con.execute("SELECT norm FROM aliases WHERE answer_id=?", (aid,))]
    except Exception:
        pass
    if not clause_covered(q, text, forms):
        return None, "clause"
    return aid, sc


GENERIC_SUBJECTS = {"ماتش", "دور", "جوله", "قاعده", "لاعب", "ترابيزه", "شرح", "بواب", "صحه", "اغراض", "طلقه"}


def _cue_hit(cue, qs):
    """A cue matches the word as it comes back from toks(), which strips the article and
    keeps the present-tense ب that Egyptian Arabic puts on verbs."""
    c = norm(cue)
    forms = {c, base(c), "ب" + base(c), "ب" + c}
    if c.startswith("ال"):
        forms.add(c[2:])
        forms.add("ب" + c[2:])
    if c.startswith("ب"):
        forms.add(c[1:])
        forms.add(base(c[1:]))
    return bool(forms & qs)


def _rule_attribute_wins(qs, SL):
    """A question can name two subjects and one attribute (الجولة كام طلقة).

    The rule: the subject picks the field, the attribute picks the row inside it. When the
    attribute fits one row inside a field the question named, that row answers, even if the
    field was named second. When it fits two rows equally, the question is ambiguous and the
    player is asked. It lives here once, so the next question of this shape falls to the same
    rule instead of to a new special case.
    """
    attr = []
    for aid, (row_subj, cues) in SL.SLOTS.items():
        if row_subj not in qs:
            continue
        hit = {base(norm(c)) for c in cues if _cue_hit(c, qs)}
        if len(hit) >= 2:
            attr.append((len(hit), aid))
    if not attr:
        return None, "none"
    attr.sort(reverse=True)
    if any(x[0] == attr[0][0] and x[1] != attr[0][1] for x in attr):
        return None, "ambiguous"
    return attr[0][1], "slots"


def _by_slots(q, con):
    """The three slots. The subject the player said first narrows the field, the attribute
    picks the row, and two rows that fit the same words equally make the question ambiguous."""
    import slots as SL
    ts = toks(q)
    qs = set(ts)
    subs = []
    for t in ts:
        if t in SUBJECTS and t not in subs:
            subs.append(t)
    if not subs:
        scored = []
        for aid, sets in getattr(SL, "ATTR_ONLY", []):
            for need in sets:
                if all(_cue_hit(w, qs) for w in need):
                    scored.append((len(need), aid))
                    break
        if not scored:
            return None, "no_subject"
        scored.sort(reverse=True)
        if any(x[0] == scored[0][0] and x[1] != scored[0][1] for x in scored):
            return None, "ambiguous"
        return scored[0][1], "slots"
    for subj in subs:
        need = 2 if subj in GENERIC_SUBJECTS else 1
        scored = []
        for aid, (row_subj, cues) in SL.SLOTS.items():
            if row_subj != subj:
                continue
            hit = {base(norm(c)) for c in cues if _cue_hit(c, qs)}   # the same word twice is one signal
            score = len(hit)
            if score >= need:
                scored.append((score, aid))
        if not scored:
            continue
        scored.sort(reverse=True)
        top = scored[0]
        if any(s[0] == top[0] and s[1] != top[1] for s in scored):
            return None, "ambiguous"
        return top[1], "slots"
    got, how = _rule_attribute_wins(qs, SL)
    if got or how == "ambiguous":
        return got, how

    scored = []
    for aid, sets in getattr(SL, "ATTR_ONLY", []):
        for need in sets:
            if all(_cue_hit(w, qs) for w in need):
                scored.append((len(need), aid))
                break
    if scored:
        scored.sort(reverse=True)
        if not any(x[0] == scored[0][0] and x[1] != scored[0][1] for x in scored):
            return scored[0][1], "slots"
        return None, "ambiguous"
    return None, "no_cue"


def route(q, con):
    """(answer_id or None, how, score). None means nothing confident enough.

    Stages run in order and a stage that fails hands over to the next one instead of
    ending the question, so a pattern that half fits cannot silence a good match later.
    """
    n = norm(q)
    row = con.execute("SELECT answer_id FROM aliases WHERE norm=?", (n,)).fetchone()
    if row:
        return row[0], "exact", 1.0
    if set(toks(q)) & OUT_OF_SCOPE:
        return None, "out_of_scope", 0.0

    if SLOTS_ON:
        slot_aid, slot_info = _by_slots(q, con)
        if slot_aid:
            return slot_aid, "slots", 1.0
        if slot_info == "ambiguous":      # two rows fit equally: ask, do not pick
            return None, "ambiguous", 0.0
    aid, info = _by_keys(q, con)
    if aid:
        return aid, "key", round(min(1.0, 0.6 + 0.1 * info), 2)
    reason, why_score = "miss", 0.0
    if info != "no_key":
        reason = info

    subj = [t for t in set(toks(q)) if t in SUBJECTS]
    if SUBJECT_STAGE and len(subj) == 1 and set(toks(q)) & VERBS:
        scored_s = []
        for cand_aid in _subject_rows(con).get(subj[0], []):
            e = _entries(con).get(cand_aid)
            if not e:
                continue
            forms = [e["q"], e.get("text") or ""] + e.get("forms", [])
            scored_s.append((max([sim(q, f) for f in forms if f] or [0.0]), cand_aid))
        scored_s.sort(reverse=True)
        if scored_s:
            top_s2, top_id2 = scored_s[0]
            second_s2 = scored_s[1][0] if len(scored_s) > 1 else 0.0
            if top_s2 >= 0.30 and (top_s2 - second_s2) >= 0.05 and _about(q, top_id2, con):
                return top_id2, "subject", round(top_s2, 3)

    scored = sorted(((sim(q, a["q"]), a["id"]) for a in _canon(con)), reverse=True)
    top_s, top_id = scored[0]
    second = scored[1][0] if len(scored) > 1 else 0.0
    if top_s >= CONFIDENT and (top_s - second) >= FUZZY_MARGIN and _about(q, top_id, con):
        return top_id, "fuzzy", round(top_s, 3)
    return None, reason, round(top_s, 3)
