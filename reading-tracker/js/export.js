/* 7.5 导出：CSV / 制表符文本、给老师的英文摘要；十一节：每周小结。 */
(function (global) {
  'use strict';

  var R = global.RFT.rules;

  var HEADERS = ['日期', '文本', '册', '类型', '总词数', '错误次数', 'WCPM', '准确率%', '作废', '用药', '错词', '错误分类', '备注'];

  function rows(readings) {
    return readings.map(function (r) {
      return [
        r.date,
        r.textName,
        r.book || '',
        r.type === 'cold' ? '冷读' : '热读',
        r.totalWords,
        r.errors,
        R.wcpm(r.totalWords, r.errors),
        R.round1(R.accuracy(r.totalWords, r.errors)),
        r.voided ? '是' : '',
        r.med === 'on' ? '服' : '停',
        (r.errorWords || []).map(function (w) {
          return w.word + (w.position ? '(' + w.position + ')' : '') + (w.noCount ? '[不计错]' : '');
        }).join('; '),
        (r.errorWords || []).map(function (w) { return R.categoryName(w.category); }).join('; '),
        r.note || ''
      ];
    });
  }

  function toCSV(readings) {
    var all = [HEADERS].concat(rows(readings));
    return all.map(function (row) {
      return row.map(function (cell) {
        var s = String(cell == null ? '' : cell);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\n');
  }

  function toTSV(readings) {
    var all = [HEADERS].concat(rows(readings));
    return all.map(function (row) {
      return row.map(function (c) { return String(c == null ? '' : c).replace(/\t/g, ' '); }).join('\t');
    }).join('\n');
  }

  var EN_CATEGORY = {
    a: 'long-a family (ay/ai/a-e/ea)',
    er: 'er family (er/ir/ur/or/ear)',
    ou: 'ou family (ow/ou/oi/oy)',
    ending: 'unstable word endings',
    guess: 'guessing from the first letters',
    decode: 'other decoding errors',
    attention: 'attention errors (line skips, omissions, losing place)'
  };

  /* 给英语母语干预老师看的摘要 */
  function teacherSummary(readings, cards, board, range) {
    var inRange = readings.filter(function (r) { return inWindow(r.date, range); });
    var colds = inRange.filter(function (r) { return r.type === 'cold' && !r.voided; });
    var warms = inRange.filter(function (r) { return r.type === 'warm' && !r.voided; });
    var lines = [];
    var from = inRange.length ? inRange[0].date : '-';
    var to = inRange.length ? inRange[inRange.length - 1].date : '-';

    lines.push('Oral Reading Fluency — Home Practice Summary');
    lines.push('Period: ' + from + ' to ' + to);
    lines.push('Protocol: 1-minute timed cold read, 2-3 word recycle, 1-3 warm reads. WCPM = words read in 1 min - errors. Errors counted per occurrence, not per word type.');
    lines.push('Medication status: ' + medSummary(inRange));
    lines.push('');

    lines.push('COLD READS (unpracticed text, the trend line)');
    if (!colds.length) {
      lines.push('  (no cold reads in this period)');
    } else {
      colds.forEach(function (r) {
        var acc = R.accuracy(r.totalWords, r.errors);
        lines.push('  ' + r.date + '  ' + padEnd(r.textName, 14) +
          'WCPM ' + padStart(String(R.wcpm(r.totalWords, r.errors)), 3) +
          '   accuracy ' + R.round1(acc) + '%' +
          (acc >= R.ACCURACY_LINE ? '   [>=95%]' : '   [below 95%]'));
      });
      var first = R.wcpm(colds[0].totalWords, colds[0].errors);
      var last = R.wcpm(colds[colds.length - 1].totalWords, colds[colds.length - 1].errors);
      lines.push('  Trend: ' + first + ' -> ' + last + ' WCPM (' + (last - first >= 0 ? '+' : '') + (last - first) + ' over ' + colds.length + ' passages).');
      var passed = colds.filter(function (r) { return R.passes(r.totalWords, r.errors); }).length;
      lines.push('  Accuracy line (95%) met on ' + passed + ' of ' + colds.length + ' cold reads.');
    }
    lines.push('');

    lines.push('WARM READS (same passage, two gates: accuracy >=95% AND speed inside cold WCPM to cold WCPM x1.15)');
    lines.push('  ' + warms.length + ' warm reads recorded; ' +
      warms.filter(function (r) { return R.passes(r.totalWords, r.errors); }).length + ' met the accuracy gate.');
    lines.push('  Rationale: over-speeding is not counted as a win — repeated reading is not a speed race.');
    lines.push('');

    lines.push('ERROR PROFILE (classified by where in the word the error occurs, not by spelling present in the word)');
    var mix = R.familyMix(inRange);
    var total = Object.keys(mix).reduce(function (s, k) { return s + mix[k]; }, 0);
    if (!total) {
      lines.push('  (no per-word error detail recorded in this period)');
    } else {
      Object.keys(mix).forEach(function (k) {
        if (!mix[k]) return;
        lines.push('  ' + padEnd(EN_CATEGORY[k] || k, 46) + mix[k] + '  (' + Math.round(mix[k] / total * 100) + '%)');
      });
    }
    lines.push('');

    lines.push('MOST FREQUENT ERROR WORDS');
    (board || []).slice(0, 8).forEach(function (w) {
      lines.push('  ' + padEnd(w.word, 18) + padStart(String(w.count), 2) + 'x   ' +
        (EN_CATEGORY[w.category] || w.category || '-') +
        (w.lastSeen ? '   last: ' + w.lastSeen : '') +
        (w.inCards ? '   [in card deck]' : ''));
    });
    lines.push('');

    lines.push('CARD DECK (minimal-pair / pattern cards, retired after two consecutive clean days)');
    var active = (cards || []).filter(function (c) { return !c.retired; });
    var retired = (cards || []).filter(function (c) { return c.retired; });
    lines.push('  Active: ' + active.length + '   Retired: ' + retired.length);
    active.forEach(function (c) {
      lines.push('  - ' + padEnd(c.face, 24) + c.group + (c.streak ? '   (streak ' + c.streak + ')' : ''));
    });
    if (retired.length) {
      lines.push('  Retired: ' + retired.map(function (c) { return c.face; }).join('; '));
    }
    lines.push('');
    lines.push('Notes for the interventionist: high-frequency function words (for/of/the/a) are logged as attention errors unless read as a different sound code; year forms such as "1900s" read as "nineteen-hundred-s" are not counted as errors.');

    return lines.join('\n');
  }

  function medSummary(readings) {
    var on = readings.filter(function (r) { return r.med === 'on'; }).length;
    var off = readings.length - on;
    if (!readings.length) return 'n/a';
    if (!on) return 'unmedicated throughout';
    if (!off) return 'medicated throughout';
    return 'mixed (' + on + ' medicated / ' + off + ' unmedicated sessions)';
  }

  /* 十一节 2：每周自动小结 */
  function weeklySummary(readings, cards, days) {
    days = days || 7;
    var end = readings.length ? readings[readings.length - 1].date : global.RFT.store.today();
    var start = shift(end, -(days - 1));
    var win = readings.filter(function (r) { return r.date >= start && r.date <= end; });
    var prevWin = readings.filter(function (r) { return r.date >= shift(start, -days) && r.date < start; });

    var colds = win.filter(function (r) { return r.type === 'cold' && !r.voided; });
    var prevColds = prevWin.filter(function (r) { return r.type === 'cold' && !r.voided; });
    var out = { start: start, end: end, lines: [] };

    out.lines.push('冷读 ' + colds.length + ' 篇，热读 ' + win.filter(function (r) { return r.type === 'warm'; }).length + ' 遍，作废 ' + win.filter(function (r) { return r.voided; }).length + ' 个点。');

    if (colds.length >= 2) {
      var slope = (R.wcpm(colds[colds.length - 1].totalWords, colds[colds.length - 1].errors) -
        R.wcpm(colds[0].totalWords, colds[0].errors)) / (colds.length - 1);
      out.lines.push('冷读斜率：每篇 ' + (slope >= 0 ? '+' : '') + R.round1(slope) + ' WCPM。');
    } else {
      out.lines.push('冷读斜率：本周冷读不足 2 篇，算不出。');
    }

    var passed = colds.filter(function (r) { return R.passes(r.totalWords, r.errors); }).length;
    out.lines.push('冷读过线 ' + passed + '/' + colds.length + '（上一周期 ' +
      prevColds.filter(function (r) { return R.passes(r.totalWords, r.errors); }).length + '/' + prevColds.length + '）。');

    var mix = R.familyMix(win), prevMix = R.familyMix(prevWin);
    var changes = Object.keys(mix).filter(function (k) { return mix[k] || prevMix[k]; }).map(function (k) {
      var d = mix[k] - prevMix[k];
      return R.categoryName(k) + ' ' + mix[k] + '（' + (d >= 0 ? '+' : '') + d + '）';
    });
    out.lines.push('错词族属：' + (changes.length ? changes.join('，') : '本周期没录到分类明细'));

    var retiredThisWeek = (cards || []).filter(function (c) { return c.retired && c.retiredAt >= start && c.retiredAt <= end; });
    out.lines.push('卡组：本周退役 ' + retiredThisWeek.length + ' 张' +
      (retiredThisWeek.length ? '（' + retiredThisWeek.map(function (c) { return c.face; }).join('、') + '）' : '') +
      '，在役 ' + (cards || []).filter(function (c) { return !c.retired; }).length + ' 张。');

    return out;
  }

  function inWindow(date, range) {
    if (!range) return true;
    if (range.from && date < range.from) return false;
    if (range.to && date > range.to) return false;
    return true;
  }

  function shift(date, days) {
    var t = Date.parse(date + 'T00:00:00') + days * 86400000;
    var d = new Date(t);
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }

  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function padEnd(s, n) { s = String(s); if (s.length >= n) return s + '  '; while (s.length < n) s += ' '; return s; }
  function padStart(s, n) { s = String(s); while (s.length < n) s = ' ' + s; return s; }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: (mime || 'text/plain') + ';charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  global.RFT.exporter = {
    toCSV: toCSV, toTSV: toTSV, teacherSummary: teacherSummary,
    weeklySummary: weeklySummary, download: download, shift: shift
  };
})(window);
