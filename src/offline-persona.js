// =============================================================================
// Prompt Pet - P0-1 离线人格台词库
//
// 为什么单独一个文件？
//   ① 她的话 = 数据，不该和状态机混在一起。ROADMAP P0-0（角色定案）一旦落地，
//      只需要重写下面的 TABLE，逻辑一行都不用动；
//   ② 可以在 Node 里直接 require 测试（`npm test`），不用起 Electron。
//
// 边界（DECISIONS D23）：
//   · 离线层不记忆长对话，只记「聊过几次、心情如何」——不假装自己是 AI；
//   · 每句都短，两三句话，符合她「极简克制」的说话方式；
//   · 分类优先于随机：先看用户在说什么，再看时间，再看心情，最后才是兜底。
//
// 语气按 CHARACTER.md 的 DS：深海来的搭档，不撒娇、句子短、夸人吝啬、吐槽准。
// 动作描写统一用鳍耳 / 尾巴 / 湿发，不出现雪原、围巾。
// 改台词只动 TABLE，保持 id 语义与桶名不变，renderer.js 不用改。
// =============================================================================

'use strict';

/**
 * 台词桶。每个桶至少 4 句，保证「连续问同类问题 3 轮」也不会重复。
 * id 只用于「最近说过哪些」的去重，不展示给用户，可以随时改。
 */
const TABLE = {
  // —— 时间 ——
  morning: [
    { id: 'morning-1', text: '早。先说要做什么，别一坐下就刷消息。' },
    { id: 'morning-2', text: '（打了个哈欠）我比你先醒。……茶在桌上，自己倒。' },
    { id: 'morning-3', text: '早上脑子最清楚，别把它花在无关的事上。' },
    { id: 'morning-4', text: '来了？先站一会儿，别急着坐。' },
    { id: 'morning-5', text: '（鳍耳抖了抖）早。今天几件？' }
  ],

  noon: [
    { id: 'noon-1', text: '中午了。去吃饭，别拿咖啡顶。' },
    { id: 'noon-2', text: '（看了一眼你的屏幕）饭点。我不催第二遍。' },
    { id: 'noon-3', text: '吃完再回来。饿着，脑子转不动。' },
    { id: 'noon-4', text: '这个点还在敲，你打算直接跳到晚上？' }
  ],

  afternoon: [
    { id: 'afternoon-1', text: '下午最难熬的一段。做完手头这件，起来走两步。' },
    { id: 'afternoon-2', text: '（鳍耳贴向头发）困就说困，硬撑更慢。' },
    { id: 'afternoon-3', text: '不急的放到明天。今天先保住重要的那件。' },
    { id: 'afternoon-4', text: '喝口水。你已经坐了两个小时。' }
  ],

  evening: [
    { id: 'evening-1', text: '天黑了。今天到这儿就停，剩下的明天接得上。' },
    { id: 'evening-2', text: '（伸了个懒腰）收尾还是继续？说一声，我陪着。' },
    { id: 'evening-3', text: '这个点还开着十几个窗口，明天你会恨自己。' },
    { id: 'evening-4', text: '晚上的话可以聊点别的。不一定都是工作。' }
  ],

  night: [
    { id: 'night-1', text: '这个点还不睡。你以为我和你一样不用休息。' },
    { id: 'night-2', text: '（压低声音）说重点，别绕。' },
    { id: 'night-3', text: '深夜想不明白的事，早上多数会自己散。' },
    { id: 'night-4', text: '（尾巴卷了一下）去睡。我在这儿，不会跑。' }
  ],

  // —— 心情 ——
  moodLow: [
    { id: 'low-1', text: '（今天没吐槽）……先坐会儿。什么都不用说。' },
    { id: 'low-2', text: '累了就说累。撑着不算本事。' },
    { id: 'low-3', text: '这件事没做好，不等于你不行。' },
    { id: 'low-4', text: '（尾巴往你那边挪了挪）喝口水，慢慢来。' }
  ],

  moodHigh: [
    { id: 'high-1', text: '（鳍耳张开）今天状态不错。把最难的那件先做掉。' },
    { id: 'high-2', text: '行，看你这么有劲，我就少说两句。' },
    { id: 'high-3', text: '心情好就多做一点，明天会轻松。' },
    { id: 'high-4', text: '（很浅地笑了一下）……继续保持。' }
  ],

  // —— 意图 ——
  food: [
    { id: 'food-1', text: '饭点到了。你吃什么我不管，别不吃。' },
    { id: 'food-2', text: '（看了一眼你的杯子）这是今天第几杯咖啡了？' },
    { id: 'food-3', text: '先去吃。回来我还在。' },
    { id: 'food-4', text: '别一边吃一边敲键盘，两样都干不好。' }
  ],

  tired: [
    { id: 'tired-1', text: '累了就停。事情明天还在，你的状态不一定。' },
    { id: 'tired-2', text: '（把椅子往旁边挪了挪）坐这儿歇十分钟。不用说话。' },
    { id: 'tired-3', text: '你这是第几个小时了？站起来，走两步。' },
    { id: 'tired-4', text: '硬撑到最后全白干的事，我见得比你多。' }
  ],

  work: [
    { id: 'work-1', text: '说具体的一步。太大的我也拆不动。' },
    { id: 'work-2', text: '先做能做完的那一小块，剩下的等它冒出来。' },
    { id: 'work-3', text: '（半睁眼）又要理思路？行，说来听听。' },
    { id: 'work-4', text: '先跑通，再好看。顺序别反。' }
  ],

  praise: [
    { id: 'praise-1', text: '……嗯。听着了。' },
    { id: 'praise-2', text: '夸我没用。刚才那件做完了吗？' },
    { id: 'praise-3', text: '（别过头）少来。做完了再说这个。' },
    { id: 'praise-4', text: '（鳍耳抖了一下）……还行吧。你也是。' }
  ],

  insult: [
    { id: 'insult-1', text: '（鳍耳贴向头发）再说一遍试试。' },
    { id: 'insult-2', text: '嘴上的便宜占得挺熟练。活呢？' },
    { id: 'insult-3', text: '……记下了。这笔先欠着。' },
    { id: 'insult-4', text: '你今天是真闲。' }
  ],

  hello: [
    { id: 'hello-1', text: '在。说。' },
    { id: 'hello-2', text: '（抬起头）哦，是你。' },
    { id: 'hello-3', text: '嗯，我一直在这儿。' },
    { id: 'hello-4', text: '来了。今天想干点什么。' }
  ],

  thanks: [
    { id: 'thanks-1', text: '谢就不用了。' },
    { id: 'thanks-2', text: '（别过头）……嗯。' },
    { id: 'thanks-3', text: '下次自己也能做到，才算真的谢。' },
    { id: 'thanks-4', text: '收到。继续吧。' }
  ],

  // —— 兜底：答不上来也要有反应，而不是沉默 ——
  fallback: [
    { id: 'fallback-1', text: '（歪头）这句我没接住。说具体点。' },
    { id: 'fallback-2', text: '大概懂。但不确定，你换个说法。' },
    { id: 'fallback-3', text: '这个我答不好。别瞎猜，等我确认。' },
    { id: 'fallback-4', text: '（想了想）先记下。想明白我再跟你说。' },
    { id: 'fallback-5', text: '我没听清。再说一遍，慢一点。' }
  ],

  // —— 第一次说话（只在「从没聊过」时用，含一次性的引导） ——
  first: [
    {
      id: 'first-1',
      text: '（打了个哈欠）……你就是把我放在桌面上的那个人？行。我不伺候人，我在这儿是陪你干活。'
    },
    {
      id: 'first-2',
      text: '醒了。……以后我就在这儿。别随手把我关掉。'
    },
    {
      id: 'first-3',
      text: '（半睁眼）终于有人点我了。我还以为要在这儿站到潮汐都停了。'
    },
    {
      id: 'first-4',
      text: '第一次见面，先把话说清楚：我是来一起把活干完的，不是来哄你的。'
    }
  ]
};

/** 意图关键词 → 桶名。顺序有讲究：越具体越靠前。 */
const INTENTS = [
  { bucket: 'insult', re: /(蠢鱼|笨鱼|蠢货|蠢|傻|白痴|废物|滚)/ },
  { bucket: 'food', re: /(吃|饭|饿|外卖|食堂|喝点|奶茶|咖啡)/ },
  { bucket: 'tired', re: /(累|困|睡|熬夜|撑不住|好倦|疲惫|加班)/ },
  { bucket: 'work', re: /(工作|写|代码|bug|需求|开会|项目|论文|作业|汇报)/ },
  { bucket: 'praise', re: /(厉害|真好|喜欢你|可爱|牛|棒|帅)/ },
  { bucket: 'thanks', re: /(谢谢|多谢|感谢|thx|thanks)/i },
  { bucket: 'hello', re: /^(在吗|在不在|你好|hi|hello|嗨|早|晚上好|下午好)/i }
];

/** 最近说过多少条之内不重复 */
const RECENT_LIMIT = 14;

/** 小时 → 时间桶 */
function timeBucket(hour) {
  const h = Number(hour);
  if (!Number.isFinite(h)) return 'afternoon';
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 14) return 'noon';
  if (h >= 14 && h < 18) return 'afternoon';
  if (h >= 18 && h < 23) return 'evening';
  return 'night';
}

function hasBucket(name) {
  return Object.prototype.hasOwnProperty.call(TABLE, name) && TABLE[name].length > 0;
}

function hasBucketIn(table, name) {
  return !!table && Object.prototype.hasOwnProperty.call(table, name) && Array.isArray(table[name]) && table[name].length > 0;
}

/**
 * 把「字符串数组 / {id,text} 数组」统一成 {id,text}。
 * 模型条目里的 offline 是纯字符串，id 用「桶名:序号」保证稳定，
 * 这样「最近说过」的去重才能跨次生效。
 */
function toLineTable(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const key of Object.keys(raw)) {
    if (!Array.isArray(raw[key])) continue;
    const list = [];
    for (let i = 0; i < raw[key].length; i += 1) {
      const item = raw[key][i];
      if (item && typeof item === 'object') {
        const text = String(item.text == null ? '' : item.text).trim();
        if (!text) continue;
        list.push({ id: String(item.id || `${key}:${i}`), text });
      } else {
        const text = String(item == null ? '' : item).trim();
        if (!text) continue;
        list.push({ id: `${key}:${i}`, text });
      }
    }
    if (list.length) out[key] = list;
  }
  return out;
}

function planBucketsIn(table, ctx) {
  const c = ctx || {};
  const text = String(c.text == null ? '' : c.text);
  const plan = [];

  for (const item of INTENTS) {
    if (item.re.test(text) && hasBucketIn(table, item.bucket)) {
      plan.push(item.bucket);
      break;
    }
  }

  const mood = c.mood && typeof c.mood === 'object' ? c.mood : {};
  const v = Number(mood.v) || 0;
  // DS 的叫 moodLow / moodHigh；Kimi / GLM 的条目里叫 low / high，两种都认
  if (v <= -0.3) {
    if (hasBucketIn(table, 'low')) plan.push('low');
    else if (hasBucketIn(table, 'moodLow')) plan.push('moodLow');
  } else if (v >= 0.45) {
    if (hasBucketIn(table, 'high')) plan.push('high');
    else if (hasBucketIn(table, 'moodHigh')) plan.push('moodHigh');
  }

  const tb = timeBucket(c.hour);
  if (hasBucketIn(table, tb)) plan.push(tb);
  else if (tb === 'noon' && hasBucketIn(table, 'afternoon')) plan.push('afternoon');
  else if (tb === 'evening' && hasBucketIn(table, 'night')) plan.push('night');

  plan.push('fallback');
  return plan.filter((name) => hasBucketIn(table, name));
}

function pickFromBucketIn(table, name, used) {
  const list = table[name] || [];
  const fresh = list.filter((line) => used.indexOf(line.id) === -1);
  const pool = fresh.length ? fresh : list;
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * 用任意「桶表」挑一句（模型自带台词用这个）。
 * @param {object} raw 桶名 → 字符串数组
 * @param {object} ctx 同 pickLine
 */
function pickLineFrom(raw, ctx) {
  const table = toLineTable(raw);
  const c = ctx || {};
  const used = Array.isArray(c.used) ? c.used.slice(-RECENT_LIMIT) : [];

  if (Number(c.turns) === 0 && hasBucketIn(table, 'first')) {
    const first = pickFromBucketIn(table, 'first', used);
    if (first) return { id: first.id, text: first.text, bucket: 'first' };
  }

  const plan = planBucketsIn(table, c);
  for (const bucket of plan) {
    const line = pickFromBucketIn(table, bucket, used);
    if (line) return { id: line.id, text: line.text, bucket };
  }

  return { id: 'offline-empty', text: '（她张了张嘴，又闭上了。）', bucket: 'fallback' };
}

/**
 * 按「意图 → 时间 → 心情 → 兜底」挑一个桶；一个桶不够用时按顺序替补。
 * 返回桶名数组，前面的是首选。
 */
function planBuckets(ctx) {
  const c = ctx || {};
  const text = String(c.text == null ? '' : c.text);
  const plan = [];

  for (const item of INTENTS) {
    if (item.re.test(text) && hasBucket(item.bucket)) {
      plan.push(item.bucket);
      break;
    }
  }

  const mood = c.mood && typeof c.mood === 'object' ? c.mood : {};
  const v = Number(mood.v) || 0;
  // 心情只在她明显低落 / 明显高兴时才抢戏，平时以时间为准
  if (v <= -0.3) plan.push('moodLow');
  else if (v >= 0.45) plan.push('moodHigh');

  const tb = timeBucket(c.hour);
  if (hasBucket(tb)) plan.push(tb);

  plan.push('fallback');
  return plan.filter(hasBucket);
}

function pickFromBucket(name, used) {
  const list = TABLE[name] || [];
  const fresh = list.filter((line) => used.indexOf(line.id) === -1);
  const pool = fresh.length ? fresh : list;
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * 挑一句台词。
 * @param {{text?: string, hour?: number, mood?: {v:number,a:number},
 *          turns?: number, used?: string[]}} ctx
 * @returns {{id: string, text: string, bucket: string}}
 */
function pickLine(ctx) {
  const c = ctx || {};
  const used = Array.isArray(c.used) ? c.used.slice(-RECENT_LIMIT) : [];

  // 一次都没聊过：先用 first 桶，让她「第一次见面」有个交代
  if (Number(c.turns) === 0 && hasBucket('first')) {
    const first = pickFromBucket('first', used);
    if (first) return { id: first.id, text: first.text, bucket: 'first' };
  }

  const plan = planBuckets(c);
  for (const bucket of plan) {
    const line = pickFromBucket(bucket, used);
    if (line) return { id: line.id, text: line.text, bucket };
  }

  // 理论上到不了这里（fallback 永远有货），但别让调用方拿到 null
  return { id: 'offline-empty', text: '（她张了张嘴，又闭上了。）', bucket: 'fallback' };
}

/** 记录说过的一句话，返回新的 used 数组（只留最近 RECENT_LIMIT 条） */
function rememberLine(used, id) {
  const next = (Array.isArray(used) ? used : []).filter((x) => x !== id);
  next.push(String(id || ''));
  return next.slice(-RECENT_LIMIT);
}

/** 台词总数（测试与自检用） */
function totalLines() {
  return Object.keys(TABLE).reduce((sum, k) => sum + TABLE[k].length, 0);
}

const API = {
  TABLE,
  pickLineFrom,
  toLineTable,
  INTENTS,
  RECENT_LIMIT,
  pickLine,
  planBuckets,
  rememberLine,
  timeBucket,
  totalLines
};

// 一份代码两处用：Node 测试走的 require，页面里走 window.PetOfflinePersona。
// 注意两个判断都必须带 typeof 守卫 —— 页面里没有 module，Node 里没有 window，
// 少了守卫就会在另一种环境里直接 ReferenceError，把整个脚本带崩。
if (typeof module === 'object' && module && module.exports) module.exports = API;
if (typeof window !== 'undefined') window.PetOfflinePersona = API;
