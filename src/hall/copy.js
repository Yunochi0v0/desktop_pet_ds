// =============================================================================
// Prompt Pet · Hall · 台词库
//
// 桌面宠物自己说的话，和「人格」分开：
//   · 人格决定 DSH 里的模型怎么回答（写进 AGENTS.md）
//   · 台词决定工作台左侧那几行字怎么说（只在本机渲染）
//
// 以前三态各只有一句硬编码文案，第二次打开就没有新鲜感。
// 这里按「时段 + 状态」挑一组，并在本次会话里避免连续重复。
// =============================================================================

'use strict';

(function initHallCopy() {
  const LINES = {
    work: [
      {
        title: '今晚也一起<br />写点东西吧。',
        text: '屏幕亮着，房间很安静。你写，我陪着。',
      },
      {
        title: '先把这一行<br />写完再说。',
        text: '光标还在闪，说明故事没停。',
      },
      {
        title: '不着急，<br />我们慢慢来。',
        text: '难题不会跑，先把它拆小一点。',
      },
      {
        title: '灯还亮着，<br />我也还在。',
        text: '你敲键盘的声音，是这个房间的背景音。',
      },
      {
        title: '再试一次，<br />这次会不一样。',
        text: '报错只是路标，不是判决书。',
      },
      {
        title: '今天想写点<br />什么？',
        text: '桌面收拾好了，随时可以开始。',
      },
      {
        title: '先把想法<br />放下来。',
        text: '不用一次写对，先让它存在。',
      },
    ],
    eat: [
      {
        title: '先吃口饭<br />再继续吧。',
        text: '汤还热着。屏幕暗下来了，正好歇一会儿。',
      },
      {
        title: '饭要趁热，<br />代码不会凉。',
        text: '离开一会儿，回来思路反而更清楚。',
      },
      {
        title: '歇十分钟，<br />不算偷懒。',
        text: '眼睛也需要保存一下进度。',
      },
      {
        title: '吃饱了<br />才有力气找 bug。',
        text: '这一顿算我请。',
      },
      {
        title: '别对着屏幕<br />吃饭。',
        text: '碗放在键盘旁边，是最容易后悔的事。',
      },
    ],
    sleep: [
      {
        title: '夜深了，<br />我先睡一会儿。',
        text: '电脑还留着一点余光。你回来的时候，我会醒。',
      },
      {
        title: '今天到这里<br />也可以。',
        text: '没写完的部分，明天还在。',
      },
      {
        title: '灯我留着，<br />人先睡。',
        text: '熬夜写出来的东西，第二天多半要重写。',
      },
      {
        title: '晚安，<br />明天见。',
        text: '合盖之前，记得保存。',
      },
      {
        title: '实在撑不住<br />就睡吧。',
        text: '桌子不会怪你。',
      },
    ],
  };

  // 时段只用来打破「同一个状态永远同一句」的重复感，
  // 不改变状态机本身的饭点/深夜判定（那在 lifecycle 里）。
  const PILL = { work: 'WORKING', eat: 'EATING', sleep: 'SLEEPING' };
  const BUBBLE = {
    work: { name: '专注模式', text: '大厅已就位。右边是你的工作台，左边是我。' },
    eat: { name: '休息模式', text: '我去盛碗饭。你回来的时候，屏幕会先亮一下。' },
    sleep: { name: '睡眠模式', text: '困了就先睡。工作台给你留着灯。' },
  };

  const STORE_KEY = 'pet-copy-last';

  function period(hour) {
    if (hour >= 5 && hour < 8) return 'dawn';
    if (hour >= 8 && hour < 11) return 'morning';
    if (hour >= 11 && hour < 14) return 'noon';
    if (hour >= 14 && hour < 18) return 'afternoon';
    if (hour >= 18 && hour < 23) return 'evening';
    return 'night';
  }

  // 白天优先挑偏「开始/轻松」的句子，夜里优先挑偏「陪伴/收尾」的句子。
  // 索引只是偏好，不是硬规则；池子不够时仍然能选到全部。
  const PREFER = {
    dawn: [6, 7, 1, 4],
    morning: [5, 6, 0, 1],
    noon: [1, 2, 0, 6],
    afternoon: [2, 3, 5, 1],
    evening: [0, 3, 4, 1],
    night: [0, 3, 2, 4],
  };

  function readLast() {
    try {
      const raw = sessionStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function writeLast(map) {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(map));
    } catch {
      /* 隐私模式/存储满了：退化为纯随机 */
    }
  }

  function pickIndex(state, length, hour) {
    const last = readLast();
    const previous = Number.isInteger(last[state]) ? last[state] : -1;
    const order = PREFER[period(hour)] || [];
    const candidates = [];

    for (const i of order) {
      if (i < length && i !== previous) candidates.push(i);
    }
    for (let i = 0; i < length; i += 1) {
      if (i !== previous && !candidates.includes(i)) candidates.push(i);
    }

    const chosen = candidates.length
      ? candidates[Math.floor(Math.random() * candidates.length)]
      : 0;

    last[state] = chosen;
    writeLast(last);
    return chosen;
  }

  // 特殊情况优先于普通台词：第一次打开、隔了几天、连续工作、周末。
  // 只在 work 态出现，吃饭/睡觉有自己的节奏，不抢。
  const SPECIALS = {
    first: {
      title: '第一次见，<br />我是你的桌宠。',
      text: '左边是我，右边是你的工作台。写累了就看看我。',
    },
    away: {
      title: '好几天没见，<br />我还在这儿。',
      text: '灯一直留着。今天想从哪一行开始？',
    },
    longWork: {
      title: '已经坐了两个小时，<br />起来走两步吧。',
      text: '肩膀比代码更需要你。',
    },
    weekend: {
      title: '周末也来写代码？',
      text: '如果只是顺手改两行，那就改完去晒太阳。',
    },
  };

  const LAST_OPEN = 'pet-last-open';
  const WEEKEND_FLAG = 'pet-weekend-shown';

  function escapeHtml(raw) {
    return String(raw)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // 自定义台词：.pet/quotes.json 里可以是字符串，也可以是 { title, text }
  function normalizeCustom(raw) {
    const out = { work: [], eat: [], sleep: [], any: [] };
    if (!raw || typeof raw !== 'object') return out;
    for (const key of Object.keys(out)) {
      const list = Array.isArray(raw[key]) ? raw[key] : [];
      for (const item of list) {
        if (typeof item === 'string' && item.trim()) {
          out[key].push({ title: '', text: item.trim() });
        } else if (item && typeof item === 'object' && typeof item.text === 'string' && item.text.trim()) {
          out[key].push({
            title: typeof item.title === 'string' ? item.title.trim() : '',
            text: item.text.trim(),
          });
        }
      }
    }
    return out;
  }

  function buildPool(key, custom) {
    const base = LINES[key].slice();
    for (const item of custom[key].concat(custom.any)) {
      // title 会走 innerHTML，必须转义；text 走 textContent，保持原样
      base.push({ title: item.title ? escapeHtml(item.title) : '', text: item.text });
    }
    return base;
  }

  function pickSpecial(state, options) {
    if (state !== 'work') return null;
    const now = options.now instanceof Date ? options.now : new Date();
    let lastOpen = 0;
    try {
      lastOpen = Number(localStorage.getItem(LAST_OPEN) || 0);
    } catch {
      /* 隐私模式 */
    }
    try {
      localStorage.setItem(LAST_OPEN, String(now.getTime()));
    } catch {
      /* 存不了就退化为普通台词 */
    }

    if (!lastOpen) return SPECIALS.first;
    if (now.getTime() - lastOpen > 2 * 86400000) return SPECIALS.away;

    if ((Number(options.workMinutes) || 0) >= 120) return SPECIALS.longWork;

    if (now.getDay() === 0 || now.getDay() === 6) {
      let shown = false;
      try {
        shown = Boolean(sessionStorage.getItem(WEEKEND_FLAG));
      } catch {
        /* 忽略 */
      }
      if (!shown) {
        try {
          sessionStorage.setItem(WEEKEND_FLAG, '1');
        } catch {
          /* 忽略 */
        }
        return SPECIALS.weekend;
      }
    }
    return null;
  }

  function pick(state, options = {}) {
    const key = LINES[state] ? state : 'work';
    const h = Number.isFinite(options.hour)
      ? options.hour
      : new Date().getHours() + new Date().getMinutes() / 60;
    const custom = normalizeCustom(options.custom);
    const pool = buildPool(key, custom);
    const line = pool[pickIndex(key, pool.length, h)];

    if (!line.title) {
      line.title = LINES[key][Math.floor(Math.random() * LINES[key].length)].title;
    }

    const special = pickSpecial(key, options);
    const bubble = BUBBLE[key];
    // 内置标题里的 <br /> 要保留，特殊标题同样是固定文案
    const title = special ? special.title : line.title;

    return {
      pill: PILL[key],
      title,
      text: special ? special.text : line.text,
      bubbleName: bubble.name,
      bubble: bubble.text,
      period: period(h),
    };
  }

  window.HALL_COPY = { pick, period, LINES };
})();
