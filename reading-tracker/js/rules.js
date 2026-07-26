/* 计算与判定规则 —— 需求文档第四、五、六节
 * 这里只放纯函数，不碰 DOM、不碰存储。 */
(function (global) {
  'use strict';

  var ACCURACY_LINE = 95;      // 5.1 准确率红线
  var BAND_TOP = 1.15;         // 5.2 目标带上沿 / 5.3 换篇阈值
  var MAX_READS_PER_TEXT = 4;  // 5.3 一篇最多读 4 遍

  // 第六节 错误分类。decode = 是否算解码错（降档只由解码错触发）
  var CATEGORIES = [
    { key: 'a',         name: 'ā 族',      desc: 'ay · ai · a-e · ea',            decode: true },
    { key: 'er',        name: 'er 族',     desc: 'er · ir · ur · or · ear',       decode: true },
    { key: 'ou',        name: 'ou 族',     desc: 'ow · ou · oi · oy',             decode: true },
    { key: 'ending',    name: '词尾不稳',  desc: '词尾少读、多读一个音',          decode: true },
    { key: 'guess',     name: '看头猜词',  desc: '只对了开头，整词猜错',          decode: true },
    { key: 'decode',    name: '其他解码错', desc: '上面都不属于',                 decode: true },
    { key: 'attention', name: '注意错',    desc: '跳行、漏词、串行、丢位置',      decode: false }
  ];

  // 5.5 高频功能词：默认算注意错，除非明确读成了另一个音码
  var FUNCTION_WORDS = ['a', 'an', 'the', 'of', 'for', 'to', 'in', 'is', 'it', 'as', 'at',
    'on', 'or', 'and', 'but', 'that', 'this', 'was', 'were', 'are', 'be', 'been', 'from',
    'with', 'by', 'they', 'them', 'their', 'there', 'then', 'than', 'have', 'has', 'had',
    'he', 'she', 'his', 'her', 'him', 'you', 'your', 'we', 'our', 'not', 'no', 'so', 'if',
    'when', 'what', 'who', 'how', 'do', 'does', 'did', 'up', 'out', 'off', 'into', 'over'];

  function categoryByKey(key) {
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].key === key) return CATEGORIES[i];
    }
    return null;
  }

  function categoryName(key) {
    var c = categoryByKey(key);
    return c ? c.name : (key || '未分类');
  }

  function isDecodeError(key) {
    var c = categoryByKey(key);
    return c ? c.decode : true;
  }

  function isFunctionWord(word) {
    if (!word) return false;
    return FUNCTION_WORDS.indexOf(String(word).trim().toLowerCase()) !== -1;
  }

  // 5.5 年份读法（1900s 读成 nineteen-hundred-s）不计错
  function looksLikeYear(word) {
    return /^\d{3,4}('?s)?$/.test(String(word || '').trim());
  }

  /* 位置说明里出现「读成 / 读作 / →」并且给出了另一个词形，视为读成了另一个音码，
     此时高频功能词不再默认算注意错。 */
  function readAsAnotherWord(position) {
    return /读成|读作|念成|→|->/.test(String(position || ''));
  }

  // 录错词时给一个默认分类建议（家长可以改）
  function suggestCategory(word, position) {
    if (isFunctionWord(word) && !readAsAnotherWord(position)) return 'attention';
    if (/词尾|结尾|尾音|末尾|s$|es$|ed$/.test(String(position || ''))) return 'ending';
    return 'decode';
  }

  /* ---------- 第四节 计算规则 ---------- */

  function wcpm(totalWords, errors) {
    return num(totalWords) - num(errors);
  }

  function accuracy(totalWords, errors) {
    var t = num(totalWords);
    if (!t) return 0;
    return wcpm(t, errors) / t * 100;
  }

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function passes(totalWords, errors) {
    return accuracy(totalWords, errors) >= ACCURACY_LINE;
  }

  /* ---------- 5.2 目标带 ---------- */

  function targetBand(coldWcpm) {
    var lo = Math.round(num(coldWcpm));
    return { lo: lo, hi: Math.round(lo * BAND_TOP) };
  }

  function bandText(coldWcpm) {
    var b = targetBand(coldWcpm);
    return b.lo + '–' + b.hi;
  }

  /* ---------- 5.1 / 5.2 / 5.3 判定 ---------- */
  /* ctx = {
       coldWcpm:        当天该文本的冷读 WCPM（热读判定用，没有则 null）
       passStreak:      在这条记录之前，连续达标的冷读篇数
       readsOnText:     在这条记录之前，这篇已经读过的遍数（冷读+有效热读）
     }
     返回 { level: green|red|yellow|void, headline, notes[] } */
  function judge(reading, ctx) {
    ctx = ctx || {};
    var acc = accuracy(reading.totalWords, reading.errors);
    var w = wcpm(reading.totalWords, reading.errors);
    var notes = [];

    if (reading.voided) {
      return {
        level: 'void',
        headline: '这个点作废：不上图、不记 WCPM，次日重测。',
        notes: ['作废点仍然留在记录里 —— 它说明那天状态差，本身是有用的数据。'],
        accuracy: acc, wcpm: w
      };
    }

    if (reading.type === 'cold') {
      if (acc >= ACCURACY_LINE) {
        return {
          level: 'green',
          headline: '过线。这是连续第 ' + (num(ctx.passStreak) + 1) + ' 篇达标。',
          notes: ['接下来热读，目标带 ' + bandText(w) + '。'],
          accuracy: acc, wcpm: w
        };
      }
      return {
        level: 'red',
        headline: '没过线。看错词是集中在两三个词，还是散在各处。',
        notes: ['集中 → 回收那几个词再热读；散在各处 → 这篇可能太难，看降档建议。'],
        accuracy: acc, wcpm: w
      };
    }

    // 热读
    if (acc < ACCURACY_LINE) {
      return {
        level: 'red',
        headline: '这遍不算数，不上图、不记 WCPM。下一遍慢一点。',
        notes: ['热读没过线是「这遍作废」，不是「文本太难」，不要按冷读处理。'],
        accuracy: acc, wcpm: w
      };
    }

    if (ctx.coldWcpm == null) {
      notes.push('今天还没录冷读，没法判目标带。先补冷读，或按上一次同文本的冷读估。');
      return { level: 'yellow', headline: '准确率过线，但缺冷读基准，两关制只判了一关。', notes: notes, accuracy: acc, wcpm: w };
    }

    var band = targetBand(ctx.coldWcpm);
    var switchText = switchTextAdvice(w, ctx.coldWcpm, ctx.readsOnText);
    if (switchText) notes.push(switchText);

    if (w < band.lo) {
      notes.push('目标带 ' + band.lo + '–' + band.hi + '，这遍 ' + w + '，还差 ' + (band.lo - w) + '。');
      return { level: 'yellow', headline: '准确率过线，但速度没进目标带，这遍不算赢。', notes: notes, accuracy: acc, wcpm: w };
    }
    if (w > band.hi) {
      notes.push('目标带 ' + band.lo + '–' + band.hi + '，这遍 ' + w + '，超了 ' + (w - band.hi) + '。');
      notes.push('超速不算赢 —— 重读不是竞速赛，下一遍压回带内。');
      return { level: 'yellow', headline: '准确率过线，但超速，这遍不算赢。', notes: notes, accuracy: acc, wcpm: w };
    }
    return {
      level: 'green',
      headline: '两关都过：准确率 ' + round1(acc) + '%，速度在 ' + band.lo + '–' + band.hi + ' 带内。赢。',
      notes: notes, accuracy: acc, wcpm: w
    };
  }

  /* 5.3 换篇：热读比冷读快 ≥15%，或者这篇已读满 4 遍 */
  function switchTextAdvice(warmWcpm, coldWcpm, readsOnText) {
    var reasons = [];
    if (coldWcpm && warmWcpm >= coldWcpm * BAND_TOP) {
      reasons.push('比冷读快 ≥15%');
    }
    if (num(readsOnText) + 1 >= MAX_READS_PER_TEXT) {
      reasons.push('这篇已读满 ' + MAX_READS_PER_TEXT + ' 遍');
    }
    if (!reasons.length) return null;
    return '换篇：' + reasons.join('，') + ' → 这篇收工，下次换新段。';
  }

  /* ---------- 5.4 换册 / 降档 / 返回：只摆依据 + 给建议，不强制 ---------- */

  /* readings: 全部记录（按日期升序）
     settings: { targetFamily, mode: 'book'|'custom' } */
  function advise(readings, settings) {
    settings = settings || {};
    var colds = readings.filter(function (r) { return r.type === 'cold' && !r.voided; });
    var recent = colds.slice(-5);
    var out = { evidence: [], suggestions: [] };

    out.evidence = recent.map(function (r) {
      return {
        date: r.date,
        text: r.textName,
        accuracy: round1(accuracy(r.totalWords, r.errors)),
        wcpm: wcpm(r.totalWords, r.errors),
        passed: passes(r.totalWords, r.errors),
        concentrated: isConcentrated(r)
      };
    });

    out.familyMix = familyMix(readings.slice(-8));

    // 换册：目标拼写族的错词，在连续两个新段落的冷读中清零
    var target = settings.targetFamily;
    if (target) {
      var lastTwo = lastTwoDistinctTextColds(colds);
      if (lastTwo.length === 2) {
        var clean = lastTwo.every(function (r) { return countFamily(r, target) === 0; });
        if (clean) {
          out.suggestions.push({
            kind: 'book',
            text: '换册：目标族「' + categoryName(target) + '」在 ' +
              lastTwo.map(function (r) { return r.textName; }).join(' 和 ') +
              ' 两个新段落的冷读里都清零了 → 可以换下一册。'
          });
        }
      }
    }

    // 降档：冷读连续未过线，且错词分散（只由解码错触发）
    var tail = colds.slice(-2);
    if (tail.length === 2 && tail.every(function (r) { return !passes(r.totalWords, r.errors); })) {
      var dispersed = tail.every(function (r) { return !isConcentrated(r); });
      var decodeDriven = tail.some(function (r) { return decodeErrorCount(r) > 0; });
      if (dispersed && decodeDriven) {
        out.suggestions.push({
          kind: 'down',
          text: '降档：连续两篇冷读未过线（' +
            tail.map(function (r) { return round1(accuracy(r.totalWords, r.errors)) + '%'; }).join('、') +
            '），错词分散且是解码错 → 建议从教材换成定制短文。'
        });
      } else if (!dispersed) {
        out.suggestions.push({
          kind: 'info',
          text: '连续两篇冷读未过线，但错词集中在两三个词 → 先回收那几个词，暂不降档。'
        });
      } else {
        out.suggestions.push({
          kind: 'info',
          text: '连续两篇冷读未过线，但错的主要是注意错 → 注意错不触发降档，先看作废规则。'
        });
      }
    }

    // 返回：定制短文连续 2 篇冷读 ≥95%
    if (settings.mode === 'custom') {
      var customColds = colds.filter(function (r) { return r.custom; }).slice(-2);
      if (customColds.length === 2 && customColds.every(function (r) { return passes(r.totalWords, r.errors); })) {
        out.suggestions.push({
          kind: 'back',
          text: '返回：定制短文连续 2 篇冷读过线（' +
            customColds.map(function (r) { return round1(accuracy(r.totalWords, r.errors)) + '%'; }).join('、') +
            '）→ 可以回教材，从上次停的下一节开始。'
        });
      }
    }

    return out;
  }

  function lastTwoDistinctTextColds(colds) {
    var out = [], seen = {};
    for (var i = colds.length - 1; i >= 0 && out.length < 2; i--) {
      if (!seen[colds[i].textName]) {
        seen[colds[i].textName] = true;
        out.unshift(colds[i]);
      }
    }
    return out;
  }

  function countFamily(reading, key) {
    return (reading.errorWords || []).filter(function (w) { return w.category === key && !w.noCount; }).length;
  }

  function decodeErrorCount(reading) {
    return (reading.errorWords || []).filter(function (w) { return !w.noCount && isDecodeError(w.category); }).length;
  }

  function attentionErrorCount(reading) {
    return (reading.errorWords || []).filter(function (w) { return !w.noCount && w.category === 'attention'; }).length;
  }

  function endingErrorCount(reading) {
    return (reading.errorWords || []).filter(function (w) { return !w.noCount && w.category === 'ending'; }).length;
  }

  /* 错词是不是集中在两三个词：前 3 个词占了错误次数的 60% 以上 */
  function isConcentrated(reading) {
    var words = (reading.errorWords || []).filter(function (w) { return !w.noCount; });
    if (!words.length) return null;
    var counts = {};
    words.forEach(function (w) {
      var k = String(w.word || '').toLowerCase();
      counts[k] = (counts[k] || 0) + 1;
    });
    var vals = Object.keys(counts).map(function (k) { return counts[k]; }).sort(function (a, b) { return b - a; });
    if (vals.length <= 3) return true;
    var top3 = vals.slice(0, 3).reduce(function (a, b) { return a + b; }, 0);
    return top3 / words.length >= 0.6;
  }

  /* 5.5 注意错击穿：准确率没过线，但错的全是注意错 */
  function attentionBreakthrough(reading) {
    var words = (reading.errorWords || []).filter(function (w) { return !w.noCount; });
    if (!words.length) return false;
    if (passes(reading.totalWords, reading.errors)) return false;
    return words.every(function (w) { return w.category === 'attention'; });
  }

  function familyMix(readings) {
    var mix = {};
    CATEGORIES.forEach(function (c) { mix[c.key] = 0; });
    readings.forEach(function (r) {
      (r.errorWords || []).forEach(function (w) {
        if (w.noCount) return;
        if (mix[w.category] == null) mix[w.category] = 0;
        mix[w.category]++;
      });
    });
    return mix;
  }

  /* 连续达标的冷读篇数（按文本去重，从最后一篇往前数） */
  function passStreak(readings) {
    var colds = readings.filter(function (r) { return r.type === 'cold' && !r.voided; });
    var streak = 0, seen = {};
    for (var i = colds.length - 1; i >= 0; i--) {
      var r = colds[i];
      if (seen[r.textName]) continue;
      seen[r.textName] = true;
      if (passes(r.totalWords, r.errors)) streak++;
      else break;
    }
    return streak;
  }

  global.RFT = global.RFT || {};
  global.RFT.rules = {
    ACCURACY_LINE: ACCURACY_LINE,
    BAND_TOP: BAND_TOP,
    MAX_READS_PER_TEXT: MAX_READS_PER_TEXT,
    CATEGORIES: CATEGORIES,
    categoryByKey: categoryByKey,
    categoryName: categoryName,
    isDecodeError: isDecodeError,
    isFunctionWord: isFunctionWord,
    looksLikeYear: looksLikeYear,
    suggestCategory: suggestCategory,
    wcpm: wcpm,
    accuracy: accuracy,
    round1: round1,
    passes: passes,
    targetBand: targetBand,
    bandText: bandText,
    judge: judge,
    switchTextAdvice: switchTextAdvice,
    advise: advise,
    isConcentrated: isConcentrated,
    attentionBreakthrough: attentionBreakthrough,
    decodeErrorCount: decodeErrorCount,
    attentionErrorCount: attentionErrorCount,
    endingErrorCount: endingErrorCount,
    familyMix: familyMix,
    passStreak: passStreak
  };
})(window);
