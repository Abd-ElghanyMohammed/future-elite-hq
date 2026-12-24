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
  /* the two lines that speak TO the player carry two wordings, because he
   * addresses a boy and a girl differently; the rules in between do not */
  {
    id: 'intro',
    ar: 'أنا بوّاب الأوضة دي. اقعد على الترابيزة… بس الأول اسمع الكلام.',
    m: 'اسمع يا معلم… أنا بوّاب الأوضة دي. اقعد على الترابيزة، بس الأول اسمع الكلام.',
    f: 'اسمعي يا بنتي… أنا بوّاب الأوضة دي. اقعدي على الترابيزة، بس الأول اسمعي الكلام.',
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
    ar: 'السجاير ترجّعلك صحة واحدة. الكلبش يخلي خصمك يخسر دوره، بس مش مرتين ورا بعض. الزجاجة المكبّرة توريك الطلقة اللي في الماسورة. البيرة تطلّع الطلقة وتوريها للاتنين. والمنشار يخلي الطلقة الحي الجاية تدوّي دبل.',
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
    ar: 'ده كل اللي محتاجه. اقعد على الترابيزة… وربنا معاك.',
    m: 'ده كل اللي محتاجه. اقعد على الترابيزة… وربنا معاك.',
    f: 'ده كل اللي محتاجه. اقعدي على الترابيزة… وربنا معاكي.',
  },
];

export const BRIEFING_COUNT = BRIEFING.length;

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
export function textOf(line, gender) {
  const variant = variantOf(line, gender);
  return (variant && line[variant]) || line.ar;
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
