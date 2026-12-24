# Greeter answer service: the contract

The store is a SQLite file (`greeter.db`) plus a folder of clips (`audio/`). `runtime/service2.py` serves
it over HTTP. Nothing in here calls a model: every answer is a recorded clip, chosen by matching the
player's words. The model path was removed from the service by decision, so a question the store does not
hold is refused rather than generated.

## Endpoints

| method | path | purpose |
| --- | --- | --- |
| POST | `/ask` | the only call the figure needs |
| GET | `/audio/<id>.mp3` | the clip for a row, with its hash in a header |
| GET | `/stats` | counters since start |
| GET | `/log` | the last 100 requests |
| GET | `/log/todo` | refused questions, most frequent first |
| GET | `/log/ambiguous` | ambiguous questions, most frequent first |

## Request

```json
{ "q": "المنشار بيعمل إيه", "player": "member-id" }
```

or, at a briefing checkpoint:

```json
{ "step": "load", "player": "member-id" }
```

`q` is the player's own words. `step` is one of the thirteen step ids in `steps.tsv`; when it is present the
store answers that step's re-explanation and ignores `q`. `player` is only recorded, never used to decide.

## Response

```json
{
  "question": "المنشار بيعمل إيه",
  "player": "member-id",
  "step": null,
  "kind": "store_hit",
  "answer_id": "saw",
  "text": "بيخلي الطلقة الحي الجاية تاخد اتنين صحة بدل واحدة...",
  "text_sha256": "…",
  "audio_sha256": "…",
  "audio_url": "/audio/saw.mp3",
  "score": 1.0,
  "match": "slots"
}
```

The figure plays `audio_url`. `text` is there so the screen can show the words the clip actually says, and
so a mismatch between screen and voice can be caught.

## The four outcomes, and which clip plays

| outcome | `kind` | `answer_id` | clip that plays |
| --- | --- | --- | --- |
| the store knows the answer | `store_hit` | the row | that row's clip |
| the store does not have it | `miss`, `no_clip`, `step_missing` | `not_in_rules` | the refusal clip |
| the question is none of the greeter's business | `guard` | `off_topic` | the off-topic refusal clip |
| two rows fit the words equally | `ambiguous` | `ambiguous` | the asking line, استنى. مش فاهم تقصد إيه. بتسأل عن إيه بالظبط؟ |
| a checkpoint asked for a part again | `step_explain` | `re_<step>` | that step's re-explanation clip |

Every one of those four has its clip on disk. There is no outcome that returns silence.

## Rules the service holds to

1. **A row without a clip is never served.** If a match resolves to a row whose clip is missing, the
   response is the refusal, with `kind: "no_clip"`.
2. **Ambiguity asks, it does not pick.** Two rows of the same subject fitting the player's words equally
   returns the asking line, and is logged apart from refusals: an ambiguity means two questions sound
   alike, a refusal means one is missing.
3. **The subject picks the field, the attribute picks the row.** When a question names two subjects and one
   attribute, the attribute decides inside the field the question named; if it fits two rows there, the
   question is ambiguous. This is `_rule_attribute_wins` in `runtime/service.py`, deliberately one rule and
   not a special case per question.
4. **An unknown step is a refusal**, never a guess at a neighbouring step.
5. **Nothing is generated at request time.** `kind` never takes a `model_*` value; a response table that
   mentions one is out of date.

## Clips

`index.tsv` lists every row: id, the words, the sha256 of the words, the clip name, its byte size, and the
sha256 of the clip. Clip paths in the store are relative to the package root. `GET /audio/<id>.mp3` returns
the bytes and the same hash in `X-Audio-SHA256`, so a consumer can prove it plays the clip it thinks it is
playing.

## Steps

`steps.tsv` maps the thirteen briefing step ids to their re-explanation rows: opening, consent, match, coin,
load, turn, health, items, items-base, items-saw, items-advanced, reload, close.

## Not in this package

The model path, removed from the service rather than shipped switched off, and anything that touches the
app. The service runs standalone; wiring it into the figure is the consumer's job.
