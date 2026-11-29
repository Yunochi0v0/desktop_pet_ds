// 表达参数：不是人格，是「怎么说话」的四个旋钮。
// 只存四件事：主动程度、回复长度、免打扰时段、称呼。
// 任何一项都可以随时改回去；人格本体永远不在这里。
'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ExpressParams = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DEFAULTS = {
    proactive: 1, // 0 少主动 / 1 正常 / 2 多主动
    length: 1, // 0 短 / 1 正常 / 2 长
    quietFrom: '22:00',
    quietTo: '08:00',
    address: '',
  };

  const PROACTIVE_LABELS = ['少主动', '正常', '多主动'];
  const LENGTH_LABELS = ['简短', '正常', '详细'];

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function normalize(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = {};
    out.proactive = clamp(Number.isFinite(Number(src.proactive)) ? Math.round(Number(src.proactive)) : DEFAULTS.proactive, 0, 2);
    out.length = clamp(Number.isFinite(Number(src.length)) ? Math.round(Number(src.length)) : DEFAULTS.length, 0, 2);
    out.quietFrom = /^\d{1,2}:\d{2}$/.test(String(src.quietFrom || '')) ? String(src.quietFrom) : DEFAULTS.quietFrom;
    out.quietTo = /^\d{1,2}:\d{2}$/.test(String(src.quietTo || '')) ? String(src.quietTo) : DEFAULTS.quietTo;
    out.address = String(src.address == null ? '' : src.address).trim().slice(0, 12);
    return out;
  }

  function minutes(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
    if (!m) return 0;
    return clamp(Number(m[1]), 0, 23) * 60 + clamp(Number(m[2]), 0, 59);
  }

  /** 这个时刻是否落在免打扰时段（支持跨午夜，如 22:00—08:00）。 */
  function isQuiet(ts, params) {
    const p = normalize(params);
    const d = new Date(ts);
    const cur = d.getHours() * 60 + d.getMinutes();
    const from = minutes(p.quietFrom);
    const to = minutes(p.quietTo);
    if (from === to) return false;
    if (from < to) return cur >= from && cur < to;
    return cur >= from || cur < to;
  }

  /** 落在免打扰里就顺延到免打扰结束；否则原样返回。 */
  function deferOutOfQuiet(ts, params) {
    const p = normalize(params);
    const d = new Date(ts);
    if (!isQuiet(d.getTime(), p)) return d.getTime();
    const out = new Date(d.getTime());
    const to = minutes(p.quietTo);
    out.setHours(Math.floor(to / 60), to % 60, 0, 0);
    if (out.getTime() <= d.getTime()) out.setDate(out.getDate() + 1);
    return out.getTime();
  }

  /**
   * 从用户一句话里找可改的表达参数。
   * 只认很直白的说法，猜错宁可不动；返回 0—1 条，交给用户确认。
   */
  function observe(text) {
    const t = String(text || '').trim();
    if (!t || t.length > 80) return [];

    const addr = /(?:以后|你)?叫我(.{1,8}?)(?:就好|就行|吧|$)/.exec(t);
    if (addr) {
      const name = addr[1].trim();
      if (name && !/[，。！？,.!?]/.test(name)) {
        return [{ key: 'address', value: name, label: '以后叫你「' + name + '」', reason: '你刚刚这么说' }];
      }
    }

    const quiet = /(?:晚上|夜里)?([0-9]{1,2}|十[一二]?|[一二三四五六七八九]|两)点(?:以后|之后)(?:别|不要)(?:提醒|打扰)/.exec(t);
    if (quiet) {
      const raw = quiet[1];
      const cn = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12 };
      const num = Object.prototype.hasOwnProperty.call(cn, raw) ? cn[raw] : Number(raw);
      let h = Number.isFinite(num) ? num : 22;
      // 「晚上十一点」是 23:00，不是 11:00；「晚上十二点」是 0 点。
      if (/晚上|夜里/.test(t)) {
        if (h === 12) h = 0;
        else if (h < 12) h += 12;
      }
      h = clamp(h, 0, 23);
      const hh = String(h).padStart(2, '0') + ':00';
      return [{ key: 'quietFrom', value: hh, label: '以后 ' + hh + ' 之后不打扰你', reason: '你说了晚上几点后别提醒' }];
    }

    if (/(少|别|不要)(老|总)?(提醒|催|打扰)我|别老催/.test(t)) {
      return [{ key: 'proactive', value: 0, label: '以后少主动提醒你', reason: '你说过别老催' }];
    }
    if (/(多|经常)(提醒|催|陪)我|多主动点/.test(t)) {
      return [{ key: 'proactive', value: 2, label: '以后多主动一点', reason: '你说想让我多说话' }];
    }
    if (/话(短|少)点|简短点|别啰嗦|说短点/.test(t)) {
      return [{ key: 'length', value: 0, label: '以后回复短一点', reason: '你嫌我说得长' }];
    }
    if (/多(说|讲)点|详细点|话多点/.test(t)) {
      return [{ key: 'length', value: 2, label: '以后回复详细一点', reason: '你想让我多说' }];
    }

    return [];
  }

  /** 注入 system 的两三行；没人改过就返回空字符串。 */
  function systemBlock(params) {
    const p = normalize(params);
    const lines = [];
    if (p.address) lines.push('称呼：叫他「' + p.address + '」。');
    if (p.length === 0) lines.push('回复长度：尽量短，一两句说清，别铺陈。');
    if (p.length === 2) lines.push('回复长度：可以多说两句，把来龙去脉讲清楚。');
    if (p.proactive === 0) lines.push('主动程度：少主动找他，除非他先开口或事情到点。');
    if (p.proactive === 2) lines.push('主动程度：可以多主动搭一句话，但别刷屏。');
    const quietChanged = p.quietFrom !== DEFAULTS.quietFrom || p.quietTo !== DEFAULTS.quietTo;
    if (p.quietFrom && p.quietTo && p.quietFrom !== p.quietTo && quietChanged) {
      lines.push('免打扰：' + p.quietFrom + '—' + p.quietTo + ' 之间不主动打扰，到点的提醒顺延到时段结束。');
    }
    if (!lines.length) return '';
    return '【他调过的说话方式】\n' + lines.join('\n');
  }

  function describe(params) {
    const p = normalize(params);
    return {
      proactive: PROACTIVE_LABELS[p.proactive],
      length: LENGTH_LABELS[p.length],
      quiet: p.quietFrom + '—' + p.quietTo,
      address: p.address || '（没设）',
    };
  }

  return {
    DEFAULTS: DEFAULTS,
    normalize: normalize,
    isQuiet: isQuiet,
    deferOutOfQuiet: deferOutOfQuiet,
    observe: observe,
    systemBlock: systemBlock,
    describe: describe,
    minutes: minutes,
  };
});
