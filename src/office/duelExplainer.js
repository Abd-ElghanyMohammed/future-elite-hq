/*
 * duelExplainer.js — the answer when a player says they did not understand.
 *
 * This is the seam, and it is the only file that changes when the answers stop
 * being written by hand. Everything above it - the card, the buttons, the
 * counter, the spoken line - asks one question of one function:
 *
 *   explainAgain({ rule, question, history, gender, name }) -> { ar }
 *
 *   rule      the checkpoint's rules, e.g. ['match', 'coin', 'load']: what the
 *             player was just told
 *   question  what they typed, or '' when they only pressed "explain again"
 *   history   the ids of the explanations they have already had, oldest first,
 *             so the same words are not said twice
 *   gender    'boy' | 'girl' | anything, for the wording that addresses them
 *   name      their display name, if a future answer wants to use it
 *
 * Today it answers from fixed text: a second and third way of saying the same
 * rule, and, when there is a question, the rule the question is about. A model
 * would replace the body of this function and nothing else.
 */

/* The second and third way of saying each group. The first time somebody says
 * they did not understand, they get the first alternative; the next time, the
 * second; then it wraps, but never to the sentence they just heard. */
const AGAIN = {
  'match': [
    'يعني ماتش مش جولة واحدة. مين يوصل لجولتين الأول، ياخد الماتش، وخلاص.',
    'ببساطة: تلات جولات بالكتير، واللي يجيب اتنين يخلص الموضوع.',
  ],
  'coin': [
    'العملة بتحدد مين يمسك البندقية أول تحميلة. بعد كده كل تحميلة، اللي ماسكها بيتنقل بينكم بالتبادل. مفيش عملة تانية، والدور مش هو اللي بيتبادل.',
    'يعني البداية بس هي اللي بتحصل بالحظ. بعد كده البندقية نفسها بتتنقل بينكم مع كل تحميلة.',
  ],
  'load': [
    'الطلقات بتتحط في الماسورة ومحدش شايف ترتيبها. نصهم حي والباقي فاضي، وإنت بتعرف العدد بس.',
    'فكر فيها كده: أربع طلقات، اتنين فيهم رصاص. مين فيهم الأول؟ الله أعلم، وده اللعب كله.',
  ],
  'turn': [
    'الطلقة الفاضية على نفسك مش بتخسرك دورك، بتكمل. أي حاجة تانية بتنهي دورك.',
    'لو ضربت نفسك وفاضية، العب تاني. لو حي، أو ضربت خصمك، الدور يروح له.',
  ],
  'health': [
    'الجولة الأولى اتنين، والتانية أربعة، والتالتة أربعة وكمان اتنين باهتين زيادة: مفيش سجاير تنفعك وهما الفاضلين، وأول ضربة تخلص الجولة.',
    'التالتة هي الطويلة: ست شحنات، بس اتنين فيهم باهتين مش بيتعالجوا، وأول ضربة فيهم تخلص الجولة.',
  ],
  'items': [
    'الأغراض بتنزل مع التحميل، مش في أول جولة. من التانية اتنين، ومن التالتة أربعة، وإيدك تشيل أربعة.',
    'مفيش أغراض في الجولة الأولى خالص. بعد كده بتنزل مع كل تحميل، وأربعة بس في إيدك.',
  ],
  'items-base': [
    'السجاير بترجع صحة. الزجاجة بتوريك الطلقة. البيرة بتطلّعها وتوريها للاتنين. والمنشار بيتصرف على أول سحبة بعده، فمتبهدلهوش في فاضي.',
    'كل غرض ليه شغلة واحدة: سجاير صحة، زجاجة كشف، بيرة إخراج، ومنشار بيخلي أول سحبة بعده تدوّي دبل لو كانت حي.',
  ],
  'items-advanced': [
    'الأربعة الجداد: أدرينالين ياخد غرض من عنده، تليفون يقولك طلقة جاية، عاكس يقلب الطلقة، وجامر يخطّي دور اللي قصادك.',
    'من الجولة التالتة بس: الأدرينالين والتليفون والعاكس والجامر. كلهم بيشتغلوا على الطلقة، أو على أغراضه، أو على دوره.',
  ],
  'reload': [
    'لما الطلقات تخلص، بنحمّل من جديد، واللي بيبدأ بيتنقل بينكم.',
    'الماسورة تفضى، تحميلة جديدة، والدور الأول بيتبادل.',
  ],
};

/* What a typed question is about. A word in the question is enough to send the
 * answer to the rule that owns it; nothing here is a language model, and the
 * seam is the function below. */
const ABOUT = [
  { rules: ['items-base', 'items', 'items-advanced'], words: ['سجاير', 'سجائر', 'جامر', 'تشويش', 'منشار', 'بيرة', 'زجاج', 'زجاجة', 'أدرينالين', 'ادرينالين', 'تليفون', 'عاكس', 'غرض', 'أغراض', 'اغراض'] },
  { rules: ['health'], words: ['صحة', 'صحه', 'دم', 'بيموت', 'أموت', 'اموت'] },
  { rules: ['coin'], words: ['عملة', 'عمله', 'مين يبدأ', 'مين يبدا'] },
  { rules: ['load'], words: ['تحميلة', 'تحميله', 'طلقات', 'الماسورة', 'ماسورة', 'ترتيب'] },
  { rules: ['turn'], words: ['دور', 'أضرب نفسي', 'اضرب نفسي', 'الدور'] },
  { rules: ['reload'], words: ['تحميل جديد', 'يفضى', 'تفضى'] },
  { rules: ['match'], words: ['ماتش', 'جولات', 'جولة', 'أكسب', 'اكسب'] },
];

function ruleFor(question, fallback) {
  const text = String(question || '');
  for (const entry of ABOUT) {
    if (entry.words.some((w) => text.includes(w))) {
      const hit = entry.rules.find((r) => fallback.includes(r)) || entry.rules[0];
      if (hit) return hit;
    }
  }
  /* no question: the thing he said last, not the first thing in the group */
  return fallback[fallback.length - 1];
}

/* The answer. `ar` is the words on the card and the words spoken; a model would
 * return the same shape and nothing above would change. */
export function explainAgain({ rule = [], question = '', history = [], gender = null } = {}) {
  const asked = String(question || '').trim();
  const target = ruleFor(asked, rule.length ? rule : ['match']);
  const list = AGAIN[target] || AGAIN.match;
  const used = history.filter((h) => typeof h === 'string' && h.startsWith(`${target}:`));
  const next = list[Math.min(used.length, list.length - 1)];
  const id = `${target}:${Math.min(used.length, list.length - 1)}`;

  /* a question gets an answer that names it first, so the player can see it was
   * read; an "explain again" gets the rule straight */
  if (asked) {
    const girl = gender === 'girl' || gender === 'female' || gender === 'f';
    const lead = girl ? 'سؤالك وصلني. ' : 'سؤالك وصلني. ';
    return { id, ar: `${lead}${next}` };
  }
  return { id, ar: next };
}

/* The question a checkpoint asks. Kept here so the card does not invent its own
 * wording and a future model can change it in one place. */
export const CHECK_QUESTION = 'فاهم اللي قلته ده، ولا محتاج توضيح؟';
