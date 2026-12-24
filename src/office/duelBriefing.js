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
    ar: 'في الأول بنرمي العملة. اللي تكسب، هي اللي تبدأ ماسكة البندقية. بعد كده اللي ماسك البندقية بيتنقل بينكم بالتبادل مع كل تحميلة. أما الدور، فبيتحرك على حسب الطلقة.',
  },
  {
    id: 'load',
    ar: 'اللعبة بتسمح بتحميلة من طلقتين لتمانية. نصهم حي والباقي فاضي، والترتيب محدش يعرفه. إحنا هنا بنلعب بأربعة، وده اتفاقنا مش قاعدة اللعبة: طلقتين حي وطلقتين فاضي.',
  },
  /* after a group of rules, the card asks whether any of it landed */
  { id: 'check-load', kind: 'check', about: ['match', 'coin', 'load'] },
  {
    id: 'turn',
    ar: 'في دورك عندك اختيارين: تضرب نفسك، أو تضربه. الطلقة الحي بتشيل صحة من اللي اتضربت فيه. والطلقة الفاضية على نفسك بتخلّيك تلعب تاني. أما لو ضربت بيها غيره، الدور بيروح له.',
  },
  {
    id: 'health',
    ar: 'الصحة اتنين في الأولى، وأربعة في التانية، وأربعة في التالتة. والتالتة بس فيها اتنين باهتين زيادة: وهما اللي فاضلين، السجاير مش بتنفع، وأول ضربة تخلص الجولة.',
  },
  { id: 'check-turn', kind: 'check', about: ['turn', 'health'] },
  {
    id: 'items',
    ar: 'الأغراض بتنزل مع التحميل. مفيش أغراض في الجولة الأولى، اتنين في التانية، وأربعة من التالتة. وإيدك تشيل أربعة بس.',
  },
  {
    id: 'items-base',
    ar: 'سجائر كليوباترا ترجّعلك صحة واحدة. الزجاجة المكبّرة توريك الطلقة اللي في الماسورة. البيرة تطلّع الطلقة وتوريها للاتنين.',
  },
  /* the saw gets a line of its own: it is spent on the very next pull, whatever
   * that pull is, and that is the part players get wrong */
  {
    id: 'items-saw',
    ar: 'والمنشار بيتصرف على أول سحبة بعده، حي كان أو فاضي. لو طلعت فاضي، المنشار بيروح هدر، والحي اللي بعده بيدوّي واحدة بس.',
  },
  {
    id: 'items-advanced',
    ar: 'من الجولة التالتة بينزل الأدرينالين: تاخد غرض من عنده وتستخدمه على طول. والتليفون يقولك الطلقة اللي بعد الجاية. والعاكس يقلب الطلقة. والجامر يخطّي دور اللي قصادك.',
  },
  {
    id: 'reload',
    ar: 'لما الماسورة تفضى، بنحمّل من جديد، واللي بيبدأ بيتنقل بينكم بالتبادل.',
  },
  { id: 'check-items', kind: 'check', about: ['items', 'items-base', 'items-saw', 'items-advanced', 'reload'] },
  {
    id: 'close',
    ar: 'ده كل اللي محتاجه. العب، وربنا معاك.',
    m: 'ده كل اللي محتاجه. العب، وربنا معاك.',
    f: 'ده كل اللي محتاجه. العبي، وربنا معاكي.',
  },
];

export const BRIEFING_COUNT = BRIEFING.length;

/* A fork or a checkpoint is a question the card asks; everything else is a
 * line he says. The nine rules carry no `kind` of their own: they are the
 * default. */
/* The line at a step, or null past either end: the card asks for a line and
 * never has to know how many there are. */
export function lineAt(index) {
  return BRIEFING[index] || null;
}

/* The greeting: the recorded line cannot know who is standing there, so the name
 * is said first, on its own, and the clip runs on from the second sentence. */
export function greetingFor(name = '') {
  const who = typeof name === 'string' ? name.trim() : '';
  return who ? `أهلاً ${who}.` : '';
}

export function isChoice(line) {
  return !!line && line.kind === 'choice';
}

export function isCheck(line) {
  return !!line && line.kind === 'check';
}

export function isAsk(line) {
  return isChoice(line) || isCheck(line);
}

/* The steps that are spoken. The questions are not: counting them would make
 * the counter say a line that is never said. */
export const SPOKEN_COUNT = BRIEFING.filter((line) => !isAsk(line)).length;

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
