// =============================================================================
// Prompt Pet - 亲密度与心结（纯逻辑层）
//
// 2026-11-19 改版口径：
//   1. 亲密度只是【参考线索】，范围 -50 ~ 100，绝不是"按分数表演"的命令；
//   2. 判断语气时：长期关系记忆 > 刚刚发生的事 > 亲密度；
//   3. 这个分数绝不能在对话里被提起；
//   4. 吵架之后哪怕分数不低，也要能冷着 —— 这靠「心结」（tension）实现，
//      心结带时效，过了自己淡掉，不需要用户手动和好。
//
// 之所以抽出来：这几条都是"写反了用户立刻觉得假"的规则，
// 留在渲染层就只能靠手点验证。这里全是纯函数，node:test 直接测。
//
// [AI-GEN] 双导出：node:test 里 require，渲染进程里当 window.PetAffection 用。
// =============================================================================
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PetAffection = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const FAVOR_MIN = -50;
  const FAVOR_MAX = 100;
  const FAVOR_DEFAULT = 50;
  /** 心结默认 24 小时：过了一夜还没化解，就别再压着语气了 */
  const TENSION_TTL_MS = 24 * 60 * 60 * 1000;
  /** 好感自然冷却：只在「有一阵没互动」时每 5 分钟掉 1 点，聊得勤就不会掉。 */
  const FAVOR_DECAY_MS = 5 * 60 * 1000;
  /** 自然冷却的下限：时间不该把关系磨到「还僵着」 */
  const FAVOR_DECAY_FLOOR = 20;

  function clampFavor(value) {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return FAVOR_DEFAULT;
    return Math.min(FAVOR_MAX, Math.max(FAVOR_MIN, n));
  }

  // ---------------------------------------------------------------------------
  // 事件判定与加减分
  //
  // 桌宠侧（renderer）和工作台侧（hall）必须用**同一套**规则，
  // 否则同一个词在两边扣分不一样，"两个模式同步"就不成立了。
  // 所以关键词表和 delta 都放在这里，两边都从这里取。
  // ---------------------------------------------------------------------------
  const FAVOR_BOOST_DELTA = 10;   // 夸奖 / 投喂
  const FAVOR_DAILY_DELTA = 0;    // 日常一句不再扣分；降温改由 FAVOR_DECAY_MS 定时负责

  const EVENT_WORDS = {
    insultFirst: [],
    insult: ['蠢熊', '笨熊', '蠢货', '白痴', '废物', '滚'],
    feed: ['投喂', '喂你', '请你吃', '请你喝', '摸头', 'rua'],
    praise: ['真棒', '好厉害', '可爱', '喜欢你', '辛苦了', '谢谢', '爱你', '最好了'],
    neglect: ['哦', '嗯', '随便', '算了', '懒得', '不想聊', '没事', '行吧'],
  };

  const FAVOR_DELTA = {
    insult: -6,
    neglect: -3,
    praise: FAVOR_BOOST_DELTA,
    feed: FAVOR_BOOST_DELTA,
    task: 2,
    win: 3,
    lose: -1,
    fling: 0, // 甩飞只影响心情，不扣关系：那是玩法，不是冒犯
    wake: 0,
    quiet: -1,
    neutral: FAVOR_DAILY_DELTA,
  };

  /**
   * 把一句话判成一个事件名。
   * 敷衍只在「整句就是一个语气词」时成立，否则「嗯，这个 bug 我觉得…」会被误伤。
   */
  function detectEvent(text) {
    const content = String(text == null ? '' : text).trim();
    if (!content) return 'neutral';
    const words = EVENT_WORDS;

    if (words.insultFirst.some((word) => content.includes(word))) return 'praise';
    if (words.insult.some((word) => content.includes(word))) return 'insult';
    if (words.feed.some((word) => content.includes(word))) return 'feed';
    if (words.praise.some((word) => content.includes(word))) return 'praise';

    const bare = content.replace(/[\s，。！？、,.!?~～…]+/g, '');
    if (bare.length <= 3 && words.neglect.some((word) => bare === word || bare.startsWith(word))) {
      return 'neglect';
    }
    return 'neutral';
  }

  function favorDeltaOf(event) {
    return Object.prototype.hasOwnProperty.call(FAVOR_DELTA, event)
      ? FAVOR_DELTA[event]
      : FAVOR_DAILY_DELTA;
  }

  /**
   * 关系区间。只描述「大概处在什么关系里」，
   * 不写"句子要更短"这类逐句指令 —— 那正是死板表演的来源。
   */
  function tierOf(favor) {
    const f = clampFavor(favor);
    if (f < 30) {
      return { key: 'irritated', name: '还僵着', mood: '关系没缓过来。不必假装亲近，但交代的事照做。' };
    }
    if (f < 60) {
      return { key: 'grumpy', name: '还没混熟', mood: '公事公办，不主动热络；有事说事，办完就收。' };
    }
    if (f < 85) {
      return { key: 'steady', name: '处得还行', mood: '会顺口多说一句，提醒完就收，不煽情。' };
    }
    return { key: 'close', name: '心里有他', mood: '在意是真的，但不必说破；把关心落成具体动作，不撒娇也不黏人。' };
  }

  /** 好感度注入块：数值 + 优先级 + 禁止泄露 */
  function favorBlock(favor) {
    const tier = tierOf(favor);
    return [
      '【系统隐藏设定 · 只在后台生效】',
      '【参考亲密度值：' + clampFavor(favor) + '】（范围 -50 ~ 100）',
      '这个数字只是粗略的背景线索，不是硬性命令，绝不能照着分数表演。',
      '判断语气、亲近程度时按这个顺序：长期关系记忆（最高）> 刚刚发生的事 > 这个数值（最低）。',
      '数字和记忆冲突时，一律以记忆为准：分数很高，但刚吵过架有隔阂，你依然可以冷淡、别扭。',
      '绝对不要在对话里提到、泄露、讨论这个分数，假装你根本不知道它存在。',
      '当前关系参考区间：' + tier.name + ' —— ' + tier.mood,
      '这是长期关系，不是此刻的心情；此刻心情另有一段，两者不要混为一谈。',
      '不管多不耐烦，都要把问题真正解决掉，不能因为闹脾气拒绝回答。',
    ].join('\n');
  }

  /** 心结是否还在有效期（坏数据一律当作没有） */
  function tensionAlive(tension, now) {
    if (!tension || typeof tension !== 'object') return false;
    const text = typeof tension.text === 'string' ? tension.text.trim() : '';
    const at = Number(tension.at);
    if (!text || !Number.isFinite(at) || at <= 0) return false;
    const t = Number(now) > 0 ? Number(now) : Date.now();
    return t - at <= TENSION_TTL_MS;
  }

  /** 心结注入块：没有或过期就返回空串（调用方直接 filter 掉） */
  function tensionBlock(tension, now) {
    if (!tensionAlive(tension, now)) return '';
    const t = Number(now) > 0 ? Number(now) : Date.now();
    const hours = Math.max(1, Math.round((t - Number(tension.at)) / (60 * 60 * 1000)));
    return [
      '【还没消化的心结】',
      hours + ' 小时前：' + String(tension.text).trim().slice(0, 120),
      '这一段还在。你可以冷淡、别扭、话说一半，不必假装什么都没发生。',
      '但如果主人主动把话说开，别揪着不放；被好好哄一下也是会软的。',
    ].join('\n');
  }

  /** 一次自然冷却只掉 1 点，且不穿过下限；返回新值，调用方负责落盘。 */
  function decayFavorStep(favor) {
    const f = clampFavor(favor);
    if (f <= FAVOR_DECAY_FLOOR) return f;
    return f - 1;
  }

  return {
    FAVOR_MIN,
    FAVOR_MAX,
    FAVOR_DEFAULT,
    TENSION_TTL_MS,
    FAVOR_DECAY_MS,
    FAVOR_DECAY_FLOOR,
    clampFavor,
    decayFavorStep,
    tierOf,
    favorBlock,
    tensionAlive,
    tensionBlock,
    FAVOR_BOOST_DELTA,
    FAVOR_DAILY_DELTA,
    EVENT_WORDS,
    FAVOR_DELTA,
    detectEvent,
    favorDeltaOf,
  };
});
