/*
 * duelBriefing.js — what the man at the door says, in the order he says it.
 *
 * One list, used twice: it is the transcript his voice is recorded from and the
 * Arabic that goes on screen beside him, so the two can never drift apart. A
 * line is short on purpose - it has to be heard in one breath and read in one
 * glance - and each one is a rule the code actually implements, not the game
 * the reference clip is.
 *
 * Where each line comes from:
 *   match, coin, load, turn, health, items, reload   app/game/match.py and
 *                                                    app/game/duel.py
 *   items-base, items-advanced                       app/game/facts.py ITEMS
 *                                                    and app/game/rules.py
 * Nothing here invents a mechanic: if a rule changes in the code, this list is
 * what has to change with it.
 */
export const BRIEFING = [
  /* He greets the player by name and talks down to them: a rich kid who has no
   * business here. This is the one step with two wordings, because it speaks
   * about the person in front of him. */
  {
    id: 'opening',
    kind: 'say',
    greet: true,
    ar: 'بص في عيني. انت ابن ناس ومكانك مش هنا، بلاش تلعب أحسنلك.',
    m: 'بص في عيني. انت ابن ناس ومكانك مش هنا، بلاش تلعب أحسنلك.',
    f: 'بصي في عيني. انتي بنت ناس ومكانك مش هنا، بلاش تلعبي، أحسنلك.',
  },
  /* the fork: nothing is said here, the card asks */
  { id: 'choice', kind: 'choice' },
  /* they said continue, so it is on them now */
  {
    id: 'consent',
    kind: 'say',
    ar: 'خلاص، إنت اللي اخترت. اللي جاي عليك، متلومش حد غير نفسك.',
    m: 'خلاص، إنت اللي اخترت. اللي جاي عليك، متلومش حد غير نفسك.',
    f: 'خلاص، إنتي اللي اخترتي. اللي جاي عليكي، متلومي حد غير نفسك.',
  },
  {
    id: 'match',
    ar: 'اللعبة اتنين بس. اللي يكسب جولتين من تلاتة، ياخد الماتش كله.',
  },
  {
    id: 'coin',
    ar: 'في الأول بنرمي العملة. اللي تكسب، هي اللي تبدأ ماسكة البندقية. وبعد كده بنتبادل.',
  },
  {
    id: 'load',
    ar: 'كل تحميلة فيها من طلقتين لتمانية. نصهم حي والباقي فاضي، والترتيب محدش يعرفه. إحنا بنلعب بأربعة: طلقتين حي وطلقتين فاضي.',
  },
  {
    id: 'turn',
    ar: 'في دورك عندك اختيارين: تضرب نفسك، أو تضربه. الطلقة الحي بتشيل صحة من اللي اتضربت فيه. والطلقة الفاضية على نفسك بتخلّيك تلعب تاني. أما لو ضربت بيها غيره، الدور بيروح له.',
  },
  {
    id: 'health',
    ar: 'الصحة بتزيد مع الجولات: اتنين في الأولى، تلاتة في التانية، أربعة في التالتة. اللي صِحته تخلص، يخسر الجولة.',
  },
  {
    id: 'items',
    ar: 'الأغراض بتنزل مع التحميل. مفيش أغراض في الجولة الأولى، اتنين في التانية، وأربعة من التالتة. وإيدك تشيل أربعة بس.',
  },
  {
    id: 'items-base',
    ar: 'سجائر كليوباترا ترجّعلك صحة واحدة. الكلبش يخلي خصمك يخسر دوره، بس مش مرتين ورا بعض. الزجاجة المكبّرة توريك الطلقة اللي في الماسورة. البيرة تطلّع الطلقة وتوريها للاتنين. والمنشار يخلي الطلقة الحي الجاية تدوّي دبل.',
  },
  {
    id: 'items-advanced',
    ar: 'من الجولة التالتة بينزل الأدرينالين: تاخد غرض من عنده وتستخدمه على طول. والتليفون يقولك الطلقة اللي بعد الجاية. والعاكس يقلب الطلقة: الحي يبقى فاضي، والفاضي يبقى حي.',
  },
  {
    id: 'reload',
    ar: 'لما الماسورة تفضى، بنحمّل من جديد، واللي بيبدأ بيتنقل بينكم بالتبادل.',
  },
  {
    id: 'close',
    ar: 'ده كل اللي محتاجه. العب، وربنا معاك.',
    m: 'ده كل اللي محتاجه. العب، وربنا معاك.',
    f: 'ده كل اللي محتاجه. العبي، وربنا معاكي.',
  },
];

export const BRIEFING_COUNT = BRIEFING.length;

/* The steps that are spoken. The fork is not one of them: it is a question on
 * the card, and counting it would make the counter say a line that is never
 * said. */
export const SPOKEN_COUNT = BRIEFING.filter((line) => line.kind !== 'choice').length;

/* The greeting: the recorded line cannot know who is standing there, so the name
 * is said first, on its own, and the clip runs on from the second sentence. */
export function greetingFor(name = '') {
  const who = typeof name === 'string' ? name.trim() : '';
  return who ? `أهلاً ${who}.` : '';
}

export function isChoice(line) {
  return !!line && line.kind === 'choice';
}

/* The line at a step, or null past either end: the card asks for a line and
 * never has to know how many there are. */
export function lineAt(index) {
  return BRIEFING[index] || null;
}

/* Which wording a line takes for this player.
 *
 * The member record carries the answer at `avatar.gender`, as 'boy' or 'girl'
 * (see office/look.js). Anything else - no avatar, an old record, a value from
 * somewhere else - falls back to the masculine wording, which is the one that
 * cannot be wrong about a person the app does not know. */
export function variantOf(line, gender) {
  const girl = gender === 'girl' || gender === 'female' || gender === 'f';
  if (girl && line.f) return 'f';
  return line.m ? 'm' : '';
}

/* The words for this player: the variant when the line has one, the plain line
 * when it does not. */
export function textOf(line, gender, name = '') {
  const variant = variantOf(line, gender);
  return fill((variant && line[variant]) || line.ar, name);
}

/* The player's name, dropped into a line that greets them. With no name on the
 * record the address is simply left out, so the line still reads. */
export function fill(text, name = '') {
  const who = typeof name === 'string' ? name.trim() : '';
  return String(text).replace(/\{name\}\s*[،,]?\s*/g, who ? `${who}، ` : '');
}

/* Where this line's recorded voice lives: beside the bundle, the way the room's
 * theme is. A line with variants has one file per variant, so the girl never
 * hears the boy's clip. */
export function clipOf(line, gender) {
  const variant = variantOf(line, gender);
  return `audio/greeter/${line.id}${variant ? `-${variant}` : ''}.mp3`;
}

/* The file a line's plain recording lives at, for the lines that have one. */
export function clipName(id) {
  return `audio/greeter/${id}.mp3`;
}
