/* 折线图 —— 需求文档 7.2，以及第六节的「词尾错 vs WCPM 负荷计」。纯 SVG，无外部库。 */
(function (global) {
  'use strict';

  var R = global.RFT.rules;
  var NS = 'http://www.w3.org/2000/svg';

  function el(name, attrs, text) {
    var n = document.createElementNS(NS, name);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------- 主图：WCPM 折线 ---------- */
  /* readings 已按日期升序。onPick(reading) 点击某点时回调。 */
  function renderMain(container, readings, onPick) {
    container.innerHTML = '';
    if (!readings.length) {
      container.appendChild(empty('还没有记录。去「今日录入」记第一条。'));
      return;
    }

    var W = 1000, H = 460;
    var pad = { l: 52, r: 18, t: 22, b: 86 };
    var yMin = 60, yMax = 170;
    // 数据超出预设范围时自动放宽
    readings.forEach(function (r) {
      var v = R.wcpm(r.totalWords, r.errors);
      if (v < yMin) yMin = Math.floor((v - 5) / 10) * 10;
      if (v > yMax) yMax = Math.ceil((v + 5) / 10) * 10;
    });

    var dates = [];
    readings.forEach(function (r) { if (dates.indexOf(r.date) === -1) dates.push(r.date); });

    var svg = el('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      class: 'chart',
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': 'WCPM 折线图'
    });

    var plotW = W - pad.l - pad.r;
    var plotH = H - pad.t - pad.b;
    var slot = plotW / Math.max(dates.length, 1);

    function x(dateIdx, offset) {
      return pad.l + slot * (dateIdx + 0.5) + (offset || 0);
    }
    function y(v) {
      var t = (v - yMin) / (yMax - yMin);
      return pad.t + plotH - Math.max(0, Math.min(1, t)) * plotH;
    }

    // 网格 + Y 轴
    for (var v = yMin; v <= yMax; v += 10) {
      svg.appendChild(el('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: 'grid' }));
      svg.appendChild(el('text', { x: pad.l - 8, y: y(v) + 4, class: 'axis-label', 'text-anchor': 'end' }, String(v)));
    }
    svg.appendChild(el('text', { x: 12, y: pad.t + 4, class: 'axis-title' }, 'WCPM'));

    // 95% 红线不在这张图上（这是速度图），换册/换文本竖虚线在下面画

    // 每天一格，同一天多条记录横向错开
    var perDay = {};
    readings.forEach(function (r) { (perDay[r.date] = perDay[r.date] || []).push(r); });

    var points = readings.map(function (r) {
      var di = dates.indexOf(r.date);
      var sameDay = perDay[r.date];
      var k = sameDay.indexOf(r);
      var spread = Math.min(slot * 0.62, 46);
      var off = sameDay.length > 1 ? (k - (sameDay.length - 1) / 2) * (spread / Math.max(sameDay.length - 1, 1)) : 0;
      return {
        r: r,
        cx: x(di, off),
        cy: y(R.wcpm(r.totalWords, r.errors)),
        wcpm: R.wcpm(r.totalWords, r.errors),
        acc: R.accuracy(r.totalWords, r.errors),
        di: di
      };
    });

    // 换册 / 换文本竖虚线（标签上下错开，免得挤在一起）
    var prevText = null, prevBook = null, labelRow = 0;
    dates.forEach(function (d, i) {
      var first = perDay[d][0];
      if (prevText !== null && (first.textName !== prevText)) {
        var xx = pad.l + slot * i;
        var bookChanged = first.book !== prevBook;
        var nearRight = xx > W - pad.r - 90;
        svg.appendChild(el('line', { x1: xx, x2: xx, y1: pad.t, y2: pad.t + plotH, class: 'divider' + (bookChanged ? ' divider-book' : '') }));
        svg.appendChild(el('text', {
          x: xx + (nearRight ? -4 : 4),
          y: pad.t + 12 + (labelRow % 2) * 14,
          'text-anchor': nearRight ? 'end' : 'start',
          class: 'divider-label'
        }, (bookChanged ? '换册 · ' : '换文本 · ') + (first.book || first.textName)));
        labelRow++;
      }
      prevText = first.textName;
      prevBook = first.book;
    });

    // 冷读主线（作废点不上线，未过线的冷读仍然上线但画红点）
    var coldPts = points.filter(function (p) { return p.r.type === 'cold' && !p.r.voided; });
    if (coldPts.length > 1) {
      svg.appendChild(el('polyline', {
        class: 'series-cold',
        points: coldPts.map(function (p) { return p.cx + ',' + p.cy; }).join(' ')
      }));
    }

    // 点
    points.forEach(function (p) {
      var g = el('g', { class: 'pt', 'data-id': p.r.id, tabindex: '0', role: 'button' });
      var label = String(p.wcpm);
      if (p.r.voided) {
        g.setAttribute('class', 'pt pt-void');
        g.appendChild(el('path', {
          d: 'M' + (p.cx - 6) + ',' + (p.cy - 6) + 'L' + (p.cx + 6) + ',' + (p.cy + 6) +
             'M' + (p.cx + 6) + ',' + (p.cy - 6) + 'L' + (p.cx - 6) + ',' + (p.cy + 6),
          class: 'mark-void'
        }));
      } else if (p.r.type === 'cold') {
        var passed = p.acc >= R.ACCURACY_LINE;
        g.appendChild(el('circle', { cx: p.cx, cy: p.cy, r: 7, class: 'mark-cold' + (passed ? '' : ' mark-fail') }));
      } else {
        if (p.acc < R.ACCURACY_LINE) return;    // 热读没过线：不上图
        g.appendChild(el('circle', { cx: p.cx, cy: p.cy, r: 6, class: 'mark-warm' }));
      }
      g.appendChild(el('circle', { cx: p.cx, cy: p.cy, r: 16, class: 'hit' }));
      g.appendChild(el('text', { x: p.cx, y: p.cy - 13, class: 'pt-label', 'text-anchor': 'middle' }, label));
      g.appendChild(el('title', {}, p.r.date + ' ' + p.r.textName + ' ' +
        (p.r.type === 'cold' ? '冷读' : '热读') + ' WCPM ' + p.wcpm + ' / ' + R.round1(p.acc) + '%' +
        (p.r.voided ? ' · 作废' : '')));
      svg.appendChild(g);
    });

    // X 轴日期
    dates.forEach(function (d, i) {
      svg.appendChild(el('text', {
        x: x(i, 0), y: pad.t + plotH + 20, class: 'axis-label', 'text-anchor': 'middle'
      }, d.slice(5).replace('-', '/')));
    });

    // 用药状态色带
    var bandY = pad.t + plotH + 32;
    svg.appendChild(el('text', { x: 12, y: bandY + 14, class: 'axis-label' }, '用药'));
    dates.forEach(function (d, i) {
      var med = perDay[d][0].med === 'on' ? 'on' : 'off';
      svg.appendChild(el('rect', {
        x: pad.l + slot * i + 1, y: bandY, width: Math.max(slot - 2, 2), height: 16,
        class: 'med-band med-' + med
      }));
      if (i === 0 || (perDay[dates[i - 1]][0].med === 'on' ? 'on' : 'off') !== med) {
        svg.appendChild(el('text', {
          x: pad.l + slot * i + 5, y: bandY + 12, class: 'med-label'
        }, med === 'on' ? '服药' : '停药'));
      }
    });

    container.appendChild(svg);
    container.appendChild(legend([
      ['mark-cold', '冷读（实心，连线）'],
      ['mark-cold mark-fail', '冷读未过线'],
      ['mark-warm', '热读（空心，不连线）'],
      ['mark-void', '作废点（✗，不连线）']
    ]));

    svg.addEventListener('click', function (e) {
      var g = e.target.closest ? e.target.closest('.pt') : null;
      if (!g || !onPick) return;
      var id = g.getAttribute('data-id');
      var rec = readings.filter(function (r) { return r.id === id; })[0];
      if (rec) onPick(rec);
    });
    svg.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var g = e.target.closest ? e.target.closest('.pt') : null;
      if (!g || !onPick) return;
      var rec = readings.filter(function (r) { return r.id === g.getAttribute('data-id'); })[0];
      if (rec) { e.preventDefault(); onPick(rec); }
    });
  }

  /* ---------- 负荷计：词尾错数 vs WCPM ---------- */
  function renderLoad(container, readings) {
    container.innerHTML = '';
    var data = readings.filter(function (r) { return !r.voided; }).map(function (r) {
      return {
        r: r,
        endings: R.endingErrorCount(r),
        wcpm: R.wcpm(r.totalWords, r.errors)
      };
    });
    if (data.length < 2) {
      container.appendChild(empty('记录不够，至少要两遍才能画。'));
      return;
    }
    var hasEndings = data.some(function (d) { return d.endings > 0; });

    var W = 1000, H = 340, pad = { l: 46, r: 46, t: 20, b: 54 };
    var plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
    var maxEnd = Math.max(3, data.reduce(function (m, d) { return Math.max(m, d.endings); }, 0));
    var wVals = data.map(function (d) { return d.wcpm; });
    var wMin = Math.min.apply(null, wVals) - 5, wMax = Math.max.apply(null, wVals) + 5;

    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart', preserveAspectRatio: 'xMidYMid meet' });
    var step = plotW / Math.max(data.length - 1, 1);
    function x(i) { return pad.l + step * i; }
    function yEnd(v) { return pad.t + plotH - (v / maxEnd) * plotH; }
    function yW(v) { return pad.t + plotH - ((v - wMin) / (wMax - wMin || 1)) * plotH; }

    for (var i = 0; i <= maxEnd; i++) {
      svg.appendChild(el('line', { x1: pad.l, x2: W - pad.r, y1: yEnd(i), y2: yEnd(i), class: 'grid' }));
      svg.appendChild(el('text', { x: pad.l - 8, y: yEnd(i) + 4, class: 'axis-label', 'text-anchor': 'end' }, String(i)));
    }
    svg.appendChild(el('text', { x: 8, y: 14, class: 'axis-title' }, '词尾错'));
    svg.appendChild(el('text', { x: W - 62, y: 14, class: 'axis-title' }, 'WCPM'));

    svg.appendChild(el('polyline', {
      class: 'series-load',
      points: data.map(function (d, i) { return x(i) + ',' + yEnd(d.endings); }).join(' ')
    }));
    svg.appendChild(el('polyline', {
      class: 'series-wcpm',
      points: data.map(function (d, i) { return x(i) + ',' + yW(d.wcpm); }).join(' ')
    }));
    data.forEach(function (d, i) {
      svg.appendChild(el('circle', { cx: x(i), cy: yEnd(d.endings), r: 4, class: 'dot-load' }));
      svg.appendChild(el('circle', { cx: x(i), cy: yW(d.wcpm), r: 4, class: 'dot-wcpm' }));
      if (i % Math.ceil(data.length / 12) === 0) {
        svg.appendChild(el('text', {
          x: x(i), y: pad.t + plotH + 18, class: 'axis-label', 'text-anchor': 'middle'
        }, d.r.date.slice(5).replace('-', '/')));
      }
    });

    container.appendChild(svg);
    container.appendChild(legend([['dot-load', '每遍词尾错数'], ['dot-wcpm', '同一遍的 WCPM']]));

    var note = document.createElement('p');
    note.className = 'muted';
    if (!hasEndings) {
      note.textContent = '还没有录到词尾错。要看负荷计，录入时给错词选「词尾不稳」这一类。';
    } else {
      note.textContent = '相关系数 ' + corr(data.map(function (d) { return d.endings; }), data.map(function (d) { return d.wcpm; })).toFixed(2) +
        '（正数＝词尾错随速度同向升高，就是负荷计想看的信号）。';
    }
    container.appendChild(note);
  }

  function corr(a, b) {
    var n = a.length;
    var ma = a.reduce(function (x, y) { return x + y; }, 0) / n;
    var mb = b.reduce(function (x, y) { return x + y; }, 0) / n;
    var num = 0, da = 0, db = 0;
    for (var i = 0; i < n; i++) {
      num += (a[i] - ma) * (b[i] - mb);
      da += Math.pow(a[i] - ma, 2);
      db += Math.pow(b[i] - mb, 2);
    }
    if (!da || !db) return 0;
    return num / Math.sqrt(da * db);
  }

  function legend(items) {
    var d = document.createElement('div');
    d.className = 'legend';
    items.forEach(function (it) {
      var s = document.createElement('span');
      s.className = 'legend-item';
      s.innerHTML = '<svg viewBox="0 0 20 20" class="legend-swatch"><circle cx="10" cy="10" r="6" class="' + it[0] + '"></circle></svg>' + it[1];
      d.appendChild(s);
    });
    return d;
  }

  function empty(msg) {
    var p = document.createElement('p');
    p.className = 'muted';
    p.textContent = msg;
    return p;
  }

  global.RFT.charts = { renderMain: renderMain, renderLoad: renderLoad };
})(window);
