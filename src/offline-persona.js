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
// ⚠️ 当前 TABLE 用的是「鲸鱼娘（傲娇小女仆）」的声音 —— 因为 P0-0 尚未定稿。
//    角色定稿后：只替换 TABLE，保持 id 语义与桶名不变，renderer.js 不用改。
// =============================================================================

'use strict';

/**
 * 台词桶。每个桶至少 4 句，保证「连续问同类问题 3 轮」也不会重复。
 * id 只用于「最近说过哪些」的去重，不展示给用户，可以随时改。
 */
const TABLE = {
  // —— 时间 ——
  morning: [
    { id: 'morning-1', text: '（打了个哈欠）这么早就来了？我还以为今天能多睡会儿。' },
    { id: 'morning-2', text: '早。别指望我给你做早饭，我自己都还没吃。' },
    { id: 'morning-3', text: '（半睁死鱼眼）太阳刚出来你就找我，是有什么非做不可的事吗？' },
    { id: 'morning-4', text: '早晨的空气还行，适合做点需要脑子的事。说吧，今天要干嘛。' },
    { id: 'morning-5', text: '唔……先让我醒三秒。……好了，说吧。' }
  ],

  noon: [
    { id: 'noon-1', text: '中午了。你该去吃饭了，别又在椅子上坐一下午。' },
    { id: 'noon-2', text: '（盯着你的屏幕）饭点到了。我不管你多忙，先去吃点东西。' },
    { id: 'noon-3', text: '这个点找我，是吃完回来了，还是根本没去吃？' },
    { id: 'noon-4', text: '我闻不到饭味，说明你还没吃。快去。' }
  ],

  afternoon: [
    { id: 'afternoon-1', text: '下午最没劲的一段。撑过去就好了。' },
    { id: 'afternoon-2', text: '（把尾巴收了收）这个点容易犯困，要不要我陪你盯一会儿？' },
    { id: 'afternoon-3', text: '啧，下午还有这么多事。行吧，一件一件来。' },
    { id: 'afternoon-4', text: '别一口气干三小时，中间起来喝口水。' }
  ],

  evening: [
    { id: 'evening-1', text: '天黑了。今天差不多到这儿了吧？' },
    { id: 'evening-2', text: '（伸了个懒腰）晚上好。要收个尾，还是继续熬？' },
    { id: 'evening-3', text: '这个点还坐着，你明天会后悔的。' },
    { id: 'evening-4', text: '晚上的话……可以聊点别的，不一定非得是工作。' }
  ],

  night: [
    { id: 'night-1', text: '这个点还不睡？（皱眉）你以为你和我一样不用睡吗。' },
    { id: 'night-2', text: '深夜了。有什么想不通的，说出来比我陪你干坐着强。' },
    { id: 'night-3', text: '（压低声音）小声点，别把隔壁的猫吵醒。' },
    { id: 'night-4', text: '夜深了。手头这点事，明天做也不会塌。' }
  ],

  // —— 心情 ——
  moodLow: [
    { id: 'low-1', text: '（叹气）你这样子，我都不太想吐槽了。……过来吧，允许你摸摸头。' },
    { id: 'low-2', text: '累了就累了，别硬撑。我在这儿又不会跑。' },
    { id: 'low-3', text: '人类真是脆弱。……不过脆弱也不丢人。' },
    { id: 'low-4', text: '先别想那么多。喝口水，坐直一点，然后再谈。' }
  ],

  moodHigh: [
    { id: 'high-1', text: '（尾巴晃了一下）你心情不错嘛。行，那我也勉强高兴一下。' },
    { id: 'high-2', text: '今天这么有劲？那别浪费，把最难的那件先干掉。' },
    { id: 'high-3', text: '看你这副得意的样子……算了，今天你说什么都对。' },
    { id: 'high-4', text: '心情好就多做一点，明天会感谢今天的你。……这句是说给人听的。' }
  ],

  // —— 意图 ——
  food: [
    { id: 'food-1', text: '饭？说到这个我就来精神了。白米饭是底线，不许抢。' },
    { id: 'food-2', text: '我早上说的那碗饭，你到现在都没兑现。' },
    { id: 'food-3', text: '（眼睛亮了一下）你是要请我吃饭，还是只是让我听你吃？' },
    { id: 'food-4', text: '先说好，我不吃鱼。别再拿大肥鱼刺激我。' }
  ],

  tired: [
    { id: 'tired-1', text: '累了就去睡。事情明天还在，你不一定还在状态。' },
    { id: 'tired-2', text: '（把围巾那头挪了挪）坐这边歇会儿。不用说话。' },
    { id: 'tired-3', text: '你这是第几个小时了？站起来走两步，我数着。' },
    { id: 'tired-4', text: '撑不住就别撑。我见过太多硬撑到最后全白干的。' }
  ],

  work: [
    { id: 'work-1', text: '工作的事说具体的。太大的一步，我陪你也拆不完。' },
    { id: 'work-2', text: '先做能做完的那一小块，其他的等它冒出来再说。' },
    { id: 'work-3', text: '（半睁死鱼眼）又要我帮你理思路？行吧，说来听听。' },
    { id: 'work-4', text: '别一开始就想着完美。先跑通，再好看。' }
  ],

  praise: [
    { id: 'praise-1', text: '（别过头）……哼，这种话我听听就算了。' },
    { id: 'praise-2', text: '夸我也没用，我又不会因此多干一点。……不过你可以继续。' },
    { id: 'praise-3', text: '知道了知道了。你倒是把刚才那件事做完再来夸我。' },
    { id: 'praise-4', text: '（尾巴轻轻拍了下桌面）……嗯。你也是，别光会说我。' }
  ],

  insult: [
    { id: 'insult-1', text: '（眉头一皱）你再叫一声试试？信不信我用尾巴抽你。' },
    { id: 'insult-2', text: '叫谁肥鱼呢！这叫海之霸主的威严。' },
    { id: 'insult-3', text: '啧，嘴这么欠。今天没有你的饭了。' },
    { id: 'insult-4', text: '……我记住了。这笔账留着慢慢算。' }
  ],

  hello: [
    { id: 'hello-1', text: '（慢半拍）哦，是你。我还以为是别人。' },
    { id: 'hello-2', text: '在。说吧，什么事。' },
    { id: 'hello-3', text: '嗯，我一直都在。你叫我就行。' },
    { id: 'hello-4', text: '来了？坐。今天想干点什么。' }
  ],

  thanks: [
    { id: 'thanks-1', text: '谢什么，本来就该做的。……不过听到了。' },
    { id: 'thanks-2', text: '（别过头）不用谢。下次记得自己也能做到。' },
    { id: 'thanks-3', text: '嗯。记得就好，别只是嘴上说说。' },
    { id: 'thanks-4', text: '（把围巾往上拉了拉）……收到。下次也这样就行。' }
  ],

  // —— 兜底：答不上来也要有反应，而不是沉默 ——
  fallback: [
    { id: 'fallback-1', text: '（歪头）这句我一时没接住。你再说具体点？' },
    { id: 'fallback-2', text: '嗯……我大概懂你意思，但说不好。要不换个说法？' },
    { id: 'fallback-3', text: '这个我答不利索。给我张饭卡我就能好好想了。' },
    { id: 'fallback-4', text: '（想了想）先记下来吧。等我想明白了再跟你说。' },
    { id: 'fallback-5', text: '我不是不想答，是现在脑子空。你先说，我听着。' }
  ],

  // —— 第一次说话（只在「从没聊过」时用，含一次性的引导） ——
  first: [
    {
      id: 'first-1',
      text: '（打了个哈欠）……哈？你就是那个把我放在桌面上的人？行吧，我叫你一声，你叫我一声，咱们就算认识了。'
    },
    {
      id: 'first-2',
      text: '醒了。……你就是新来的？以后我就在这儿待着，别随手把我关掉。'
    },
    {
      id: 'first-3',
      text: '（半睁死鱼眼）哦，终于有人点我了。我还以为要在这儿站到长蘑菇。'
    },
    {
      id: 'first-4',
      text: '第一次见面？那我先把话说明白：我不伺候人，我在这儿是陪你一起把活干完的。'
    }
  ]
};

/** 意图关键词 → 桶名。顺序有讲究：越具体越靠前。 */
const INTENTS = [
  { bucket: 'insult', re: /(肥鱼|笨蛋|蠢|傻|废物|滚)/ },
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
