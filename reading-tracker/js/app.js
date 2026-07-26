/* 界面逻辑。第七节各模块。 */
(function (global) {
  'use strict';

  var R = global.RFT.rules;
  var S = global.RFT.store;
  var C = global.RFT.charts;
  var X = global.RFT.exporter;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var editingId = null;

  /* ================= 启动 ================= */
  function init() {
    S.load();
    $('#todayBadge').textContent = S.today();
    $('#fDate').value = S.today();
    $('#fMed').setAttribute('data-value', S.state.settings.med || 'off');
    syncSegmented($('#fMed'));
    addWordRow();
    fillCategorySelects();
    bindTabs();
    bindEntry();
    bindCards();
    bindHistory();
    bindExport();
    bindMore();
    bindModal();
    renderAll();
  }

  function renderAll() {
    renderTextList();
    renderTodayList();
    renderAdvice();
    recalc();
  }

  function bindTabs() {
    $('#tabs').addEventListener('click', function (e) {
      var b = e.target.closest('.tab');
      if (!b) return;
      $$('.tab').forEach(function (t) { t.classList.toggle('active', t === b); });
      var v = b.getAttribute('data-view');
      $$('.view').forEach(function (s) { s.hidden = s.id !== 'view-' + v; });
      if (v === 'chart') renderCharts();
      if (v === 'cards') renderCards();
      if (v === 'history') renderHistory();
      if (v === 'more') renderMore();
      window.scrollTo(0, 0);
    });
  }

  /* ================= 7.1 今日录入 ================= */

  function bindEntry() {
    $$('.segmented').forEach(function (seg) {
      seg.addEventListener('click', function (e) {
        var b = e.target.closest('.seg');
        if (!b) return;
        seg.setAttribute('data-value', b.getAttribute('data-value'));
        syncSegmented(seg);
        recalc();
      });
    });

    ['#fTotal', '#fErrors', '#fText', '#fDate'].forEach(function (sel) {
      $(sel).addEventListener('input', recalc);
    });
    $('#fVoid').addEventListener('change', recalc);

    $('#btnAddWord').addEventListener('click', function () { addWordRow(); });
    $('#btnParse').addEventListener('click', parsePaste);
    $('#btnClear').addEventListener('click', function () { resetForm(); });
    $('#entryForm').addEventListener('submit', onSave);

    $('#wordRows').addEventListener('click', function (e) {
      var del = e.target.closest('[data-del]');
      if (del) { del.closest('.word-row').remove(); recalc(); }
    });
    $('#wordRows').addEventListener('input', function (e) {
      if (e.target.classList.contains('w-word') || e.target.classList.contains('w-pos')) {
        autoSuggest(e.target.closest('.word-row'));
      }
      recalc();
    });
    $('#wordRows').addEventListener('change', function (e) {
      if (e.target.classList.contains('w-cat')) e.target.dataset.touched = '1';
      recalc();
    });
  }

  function syncSegmented(seg) {
    var v = seg.getAttribute('data-value');
    $$('.seg', seg).forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-value') === v); });
  }

  function addWordRow(data) {
    data = data || {};
    var row = document.createElement('div');
    row.className = 'word-row';
    row.innerHTML =
      '<input type="text" class="w-word" placeholder="词" value="' + esc(data.word || '') + '">' +
      '<input type="text" class="w-pos" placeholder="错在哪个位置" value="' + esc(data.position || '') + '">' +
      '<select class="w-cat"><option value=""' + (data.category ? '' : ' selected') + '>（选分类）</option>' +
      categoryOptions(data.category) + '</select>' +
      '<label class="w-nocount"><input type="checkbox" class="w-nc"' + (data.noCount ? ' checked' : '') + '>不计错</label>' +
      '<button type="button" class="btn tiny ghost" data-del aria-label="删除">✕</button>';
    $('#wordRows').appendChild(row);
    if (data.word) autoSuggest(row, true);
    return row;
  }

  function categoryOptions(selected) {
    return R.CATEGORIES.map(function (c) {
      return '<option value="' + c.key + '"' + (c.key === selected ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
  }

  function fillCategorySelects() {
    var opts = '<option value="">（未指定）</option>' + categoryOptions('');
    $('#newTextFamily').innerHTML = opts;
    $('#setFamily').innerHTML = opts;
    $('#setFamily').value = S.state.settings.targetFamily || '';
    $('#setMode').value = S.state.settings.mode || 'book';
    $('#setCards').value = S.state.settings.cardsPerDay || 7;
  }

  /* 录词时给分类建议，并处理年份读法 / 高频功能词 */
  function autoSuggest(row, force) {
    var word = $('.w-word', row).value.trim();
    var pos = $('.w-pos', row).value.trim();
    var sel = $('.w-cat', row);
    var nc = $('.w-nc', row);
    if (!word) return;
    if (R.looksLikeYear(word)) {
      nc.checked = true;
      row.setAttribute('data-hint', '年份读法不计错');
      return;
    }
    if (!sel.dataset.touched || force) {
      sel.value = R.suggestCategory(word, pos);
    }
    row.setAttribute('data-hint', R.isFunctionWord(word) && sel.value === 'attention'
      ? '高频功能词，默认注意错；若读成了另一个音码请改分类' : '');
  }

  function parsePaste() {
    var lines = $('#fPaste').value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lines.length) return;
    $$('.word-row').forEach(function (r) {
      if (!$('.w-word', r).value.trim()) r.remove();
    });
    lines.forEach(function (line) {
      var m = /^(.*?)[\s]*[（(]([^）)]*)[）)]\s*$/.exec(line);
      var word = m ? m[1].trim() : line;
      var pos = m ? m[2].trim() : '';
      addWordRow({ word: word, position: pos, category: R.suggestCategory(word, pos), noCount: R.looksLikeYear(word) });
    });
    $('#fPaste').value = '';
    if (!Number($('#fErrors').value)) $('#fErrors').value = collectWords().length;
    recalc();
  }

  function collectWords() {
    return $$('.word-row').map(function (row) {
      return {
        word: $('.w-word', row).value.trim(),
        position: $('.w-pos', row).value.trim(),
        category: $('.w-cat', row).value,
        noCount: $('.w-nc', row).checked
      };
    }).filter(function (w) { return w.word; });
  }

  function formReading() {
    return {
      id: editingId || 'tmp',
      date: $('#fDate').value || S.today(),
      textName: $('#fText').value.trim() || '未命名',
      book: bookOf($('#fText').value.trim()),
      type: $('#fType').getAttribute('data-value'),
      totalWords: Number($('#fTotal').value || 0),
      errors: Number($('#fErrors').value || 0),
      errorWords: collectWords(),
      med: $('#fMed').getAttribute('data-value'),
      voided: $('#fVoid').checked,
      custom: isCustomText($('#fText').value.trim()),
      note: $('#fNote').value.trim()
    };
  }

  function bookOf(name) {
    var m = /^Book\s*(\d+)\s*-/i.exec(name || '');
    if (m) return '册 ' + m[1];
    return isCustomText(name) ? '定制短文' : '';
  }

  function isCustomText(name) {
    return S.state.texts.some(function (t) { return t.name === name && t.custom !== false; });
  }

  function recalc() {
    var rec = formReading();
    var total = rec.totalWords, errs = rec.errors;
    var out = $('#outWcpm'), acc = $('#outAcc'), verdict = $('#verdict'), band = $('#bandHint');

    if (!total) {
      out.textContent = '—'; acc.textContent = '—';
      verdict.className = 'verdict';
      verdict.textContent = '填了总词数和错误次数就会自动判定。';
    } else {
      out.textContent = R.wcpm(total, errs);
      acc.textContent = R.round1(R.accuracy(total, errs)) + '%';
      var j = S.judgeReading(rec);
      verdict.className = 'verdict v-' + j.level;
      verdict.innerHTML = '<strong>' + esc(j.headline) + '</strong>' +
        (j.notes && j.notes.length ? '<ul>' + j.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' : '');
    }

    // 热读显示当天冷读的目标带
    if (rec.type === 'warm') {
      var cold = S.coldWcpmFor(rec.date, rec.textName);
      band.hidden = false;
      band.textContent = cold
        ? '今天目标带 ' + R.bandText(cold.wcpm) + '（冷读 ' + cold.wcpm + (cold.from === 'today' ? '' : '，取自 ' + cold.from) + '）'
        : '这篇还没有冷读记录，先录冷读才有目标带。';
      band.className = 'band-hint' + (cold ? '' : ' warn');
    } else {
      band.hidden = true;
    }

    // 注意错击穿提醒
    var vh = $('#voidHint');
    if (!rec.voided && total && R.attentionBreakthrough(rec)) {
      vh.hidden = false;
      vh.textContent = '没过线，但错的全是注意错 → 这是注意错击穿，建议打开作废。';
    } else {
      vh.hidden = true;
    }

    // 错词条数和错误次数对不上时提示
    var counted = rec.errorWords.filter(function (w) { return !w.noCount; }).length;
    var warn = $('#countWarn');
    if (total && counted && counted !== errs) {
      warn.hidden = false;
      warn.textContent = '错词明细 ' + counted + ' 条，错误次数填的是 ' + errs + '。同一个词错多次要写多行。';
    } else {
      warn.hidden = true;
    }
  }

  function onSave(e) {
    e.preventDefault();
    var rec = formReading();
    if (!rec.totalWords) { toast('总词数不能是 0'); return; }
    if (rec.errors > rec.totalWords) { toast('错误次数比总词数还多，检查一下'); return; }

    if (editingId) {
      delete rec.id;
      S.updateReading(editingId, rec);
      toast('已更新');
      editingId = null;
      $('#btnSave').textContent = '保存这一遍';
    } else {
      delete rec.id;
      S.addReading(rec);
      var j = S.judgeReading(S.state.readings[S.state.readings.length - 1]);
      toast(j.headline);
    }

    var wasCold = rec.type === 'cold';
    var keepText = rec.textName, keepDate = rec.date;
    resetForm();
    $('#fText').value = keepText;
    $('#fDate').value = keepDate;
    if (wasCold) {
      // 录入冷读后自动切到热读模式
      $('#fType').setAttribute('data-value', 'warm');
      syncSegmented($('#fType'));
    }
    renderAll();
  }

  function resetForm() {
    editingId = null;
    $('#btnSave').textContent = '保存这一遍';
    $('#fTotal').value = '';
    $('#fErrors').value = '0';
    $('#fNote').value = '';
    $('#fPaste').value = '';
    $('#fVoid').checked = false;
    $('#wordRows').innerHTML = '';
    addWordRow();
    recalc();
  }

  function loadIntoForm(rec) {
    editingId = rec.id;
    $('#fDate').value = rec.date;
    $('#fText').value = rec.textName;
    $('#fType').setAttribute('data-value', rec.type);
    syncSegmented($('#fType'));
    $('#fMed').setAttribute('data-value', rec.med || 'off');
    syncSegmented($('#fMed'));
    $('#fTotal').value = rec.totalWords;
    $('#fErrors').value = rec.errors;
    $('#fNote').value = rec.note || '';
    $('#fVoid').checked = !!rec.voided;
    $('#wordRows').innerHTML = '';
    (rec.errorWords || []).forEach(function (w) { addWordRow(w); });
    if (!(rec.errorWords || []).length) addWordRow();
    $('#btnSave').textContent = '更新这一条';
    $$('.tab').forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-view') === 'entry'); });
    $$('.view').forEach(function (s) { s.hidden = s.id !== 'view-entry'; });
    closeModal();
    recalc();
    window.scrollTo(0, 0);
  }

  function renderTextList() {
    var names = {};
    S.state.readings.forEach(function (r) { names[r.textName] = true; });
    S.state.texts.forEach(function (t) { names[t.name] = true; });
    $('#textList').innerHTML = Object.keys(names).map(function (n) {
      return '<option value="' + esc(n) + '">';
    }).join('');
  }

  function renderTodayList() {
    var date = $('#fDate').value || S.today();
    var list = S.readingsOn(date);
    var box = $('#todayList');
    if (!list.length) {
      box.innerHTML = '<h2>' + esc(date) + ' 还没有记录</h2>';
      return;
    }
    box.innerHTML = '<h2>' + esc(date) + ' 已录 ' + list.length + ' 条</h2>' +
      '<table class="tbl"><thead><tr><th>文本</th><th>类型</th><th>词/错</th><th>WCPM</th><th>准确率</th><th>判定</th><th></th></tr></thead><tbody>' +
      list.map(function (r) {
        var j = S.judgeReading(r);
        return '<tr data-id="' + r.id + '">' +
          '<td>' + esc(r.textName) + '</td>' +
          '<td>' + (r.type === 'cold' ? '冷读' : '热读') + '</td>' +
          '<td>' + r.totalWords + '/' + r.errors + '</td>' +
          '<td>' + R.wcpm(r.totalWords, r.errors) + '</td>' +
          '<td>' + R.round1(R.accuracy(r.totalWords, r.errors)) + '%</td>' +
          '<td><span class="pill p-' + j.level + '">' + levelText(j.level) + '</span></td>' +
          '<td><button type="button" class="btn tiny" data-open="' + r.id + '">详情</button></td>' +
          '</tr>';
      }).join('') + '</tbody></table>';

    box.onclick = function (e) {
      var b = e.target.closest('[data-open]');
      if (b) openDetail(b.getAttribute('data-open'));
    };
  }

  function levelText(level) {
    return { green: '过线/赢', red: '未过线', yellow: '有效', void: '作废' }[level] || level;
  }

  /* 5.4 依据 + 建议 */
  function renderAdvice() {
    var a = R.advise(S.state.readings, S.state.settings);
    var box = $('#advicePanel');
    var mixRows = Object.keys(a.familyMix).filter(function (k) { return a.familyMix[k]; })
      .map(function (k) { return '<li>' + esc(R.categoryName(k)) + '：' + a.familyMix[k] + ' 次</li>'; }).join('');

    box.innerHTML = '<h2>换册 / 降档 / 返回：判断依据</h2>' +
      '<p class="hint">这三条是人工判断，应用只摆依据、给建议，不强制。</p>' +
      '<table class="tbl"><thead><tr><th>日期</th><th>文本</th><th>冷读准确率</th><th>WCPM</th><th>错词分布</th></tr></thead><tbody>' +
      a.evidence.map(function (e) {
        return '<tr><td>' + esc(e.date) + '</td><td>' + esc(e.text) + '</td>' +
          '<td class="' + (e.passed ? 'ok' : 'bad') + '">' + e.accuracy + '%</td>' +
          '<td>' + e.wcpm + '</td>' +
          '<td>' + (e.concentrated === null ? '没录明细' : (e.concentrated ? '集中在两三个词' : '散在各处')) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      (mixRows ? '<h3>最近错词族属</h3><ul class="mix">' + mixRows + '</ul>' : '') +
      (a.suggestions.length
        ? '<h3>建议</h3><ul class="suggestions">' + a.suggestions.map(function (s) {
            return '<li class="sg-' + s.kind + '">' + esc(s.text) + '</li>';
          }).join('') + '</ul>'
        : '<p class="muted">暂时没有触发换册 / 降档 / 返回的条件。</p>');
  }

  /* ================= 7.2 折线图 ================= */

  function renderCharts() {
    C.renderMain($('#mainChart'), S.state.readings, function (rec) { openDetail(rec.id); });
    C.renderLoad($('#loadChart'), S.state.readings);
    var colds = S.state.readings.filter(function (r) { return r.type === 'cold' && !r.voided; });
    $('#paperNumbers').innerHTML = colds.length
      ? '<p class="paper-line">' + colds.map(function (r) {
          var w = R.wcpm(r.totalWords, r.errors);
          var pass = R.passes(r.totalWords, r.errors);
          return '<span class="paper-num ' + (pass ? '' : 'bad') + '">' + r.date.slice(5).replace('-', '/') + '：' + w + '</span>';
        }).join('') + '</p><p class="hint">红色是未过线的点，画到纸上时标红。</p>'
      : '<p class="muted">还没有冷读记录。</p>';
  }

  /* ================= 7.3 卡组 ================= */

  function bindCards() {
    $('#btnReshuffle').addEventListener('click', function () {
      S.reshuffleCards(S.today());
      renderCards();
    });
    $('#btnAddCard').addEventListener('click', function () {
      var face = $('#newCardFace').value.trim();
      if (!face) { toast('先写卡面'); return; }
      S.addCard(face, $('#newCardGroup').value.trim());
      $('#newCardFace').value = ''; $('#newCardGroup').value = '';
      renderCards();
    });
  }

  function renderCards() {
    var date = S.today();
    var todays = S.todaysCards(date);
    $('#todayCards').innerHTML = todays.map(function (c) {
      var t = todayMark(c, date);
      return '<div class="deck-card">' +
        '<div class="deck-face">' + esc(c.face) + '</div>' +
        '<div class="deck-group">' + esc(c.group) + '</div>' +
        '<div class="deck-streak">连对 ' + (c.streak || 0) + ' 次' + (c.streak === 1 ? '（再全对一次就退役）' : '') + '</div>' +
        '<div class="deck-btns">' +
        '<button type="button" class="btn ok' + (t === true ? ' on' : '') + '" data-mark="' + c.id + '" data-ok="1">✓</button>' +
        '<button type="button" class="btn no' + (t === false ? ' on' : '') + '" data-mark="' + c.id + '" data-ok="0">✗</button>' +
        '</div></div>';
    }).join('') || '<p class="muted">在役卡片都退役了。可以从下面召回，或加新卡。</p>';

    $('#todayCards').onclick = function (e) {
      var b = e.target.closest('[data-mark]');
      if (!b) return;
      var res = S.markCard(b.getAttribute('data-mark'), date, b.getAttribute('data-ok') === '1');
      if (res && res.retiredNow) toast('「' + res.card.face + '」连续两次全对，自动退役。');
      renderCards();
    };

    var active = S.state.cards.filter(function (c) { return !c.retired; });
    $('#activeCards').innerHTML = active.map(function (c) {
      return '<div class="row">' +
        '<span class="row-main">' + c.no + '. ' + esc(c.face) + '</span>' +
        '<span class="row-sub">' + esc(c.group) + '</span>' +
        '<span class="row-sub">连对 ' + (c.streak || 0) + '｜上次 ' + (c.lastPracticed || '没练过') + '</span>' +
        '<button type="button" class="btn tiny ghost" data-delcard="' + c.id + '">删除</button>' +
        '</div>';
    }).join('') || '<p class="muted">没有在役卡片。</p>';
    $('#activeCards').onclick = function (e) {
      var b = e.target.closest('[data-delcard]');
      if (!b) return;
      if (confirm('删除这张卡？')) { S.deleteCard(b.getAttribute('data-delcard')); renderCards(); }
    };

    var retired = S.state.cards.filter(function (c) { return c.retired; });
    $('#retiredCards').innerHTML = retired.map(function (c) {
      return '<div class="row">' +
        '<span class="row-main">' + esc(c.face) + '</span>' +
        '<span class="row-sub">' + esc(c.group) + '｜退役于 ' + (c.retiredAt || '-') + '</span>' +
        '<button type="button" class="btn tiny" data-recall="' + c.id + '">召回</button>' +
        '</div>';
    }).join('') || '<p class="muted">还没有卡退役。</p>';
    $('#retiredCards').onclick = function (e) {
      var b = e.target.closest('[data-recall]');
      if (!b) return;
      S.recallCard(b.getAttribute('data-recall'));
      renderCards();
    };

    var cand = S.cardCandidates();
    $('#cardCandidates').innerHTML = cand.length
      ? '<h2>该进卡组的词</h2><p class="hint">朗读中连续两天读错。</p><ul class="cand">' +
        cand.map(function (c) {
          return '<li>「' + esc(c.word) + '」' + c.dates.join(' 和 ') + ' 连续两天读错 → 建议进卡组' +
            '<button type="button" class="btn tiny" data-promote="' + esc(c.word) + '">加成卡片</button></li>';
        }).join('') + '</ul>'
      : '<h2>该进卡组的词</h2><p class="muted">目前没有连续两天读错的词。</p>';
    $('#cardCandidates').onclick = function (e) {
      var b = e.target.closest('[data-promote]');
      if (!b) return;
      S.addCard(b.getAttribute('data-promote'), '朗读高频错词');
      toast('已加入卡组');
      renderCards();
    };
  }

  function todayMark(card, date) {
    var l = (card.log || []).filter(function (x) { return x.date === date; })[0];
    return l ? l.ok : null;
  }

  /* ================= 7.4 历史 ================= */

  function bindHistory() {
    ['#filterText', '#filterBook', '#filterType'].forEach(function (sel) {
      $(sel).addEventListener('change', renderHistory);
    });
  }

  function renderHistory() {
    // 筛选器选项
    var texts = {}, books = {};
    S.state.readings.forEach(function (r) { texts[r.textName] = true; if (r.book) books[r.book] = true; });
    fillSelect($('#filterText'), Object.keys(texts), '全部文本');
    fillSelect($('#filterBook'), Object.keys(books), '全部册');

    var ft = $('#filterText').value, fb = $('#filterBook').value, fy = $('#filterType').value;
    var list = S.state.readings.filter(function (r) {
      if (ft && r.textName !== ft) return false;
      if (fb && r.book !== fb) return false;
      if (fy && r.type !== fy) return false;
      return true;
    }).slice().reverse();

    $('#historyList').innerHTML =
      '<table class="tbl"><thead><tr><th>日期</th><th>文本</th><th>类型</th><th>词/错</th><th>WCPM</th><th>准确率</th><th>状态</th><th>备注</th></tr></thead><tbody>' +
      list.map(function (r) {
        var acc = R.accuracy(r.totalWords, r.errors);
        return '<tr data-open="' + r.id + '" class="clickable">' +
          '<td>' + esc(r.date) + '</td>' +
          '<td>' + esc(r.textName) + '</td>' +
          '<td>' + (r.type === 'cold' ? '冷读' : '热读') + '</td>' +
          '<td>' + r.totalWords + '/' + r.errors + '</td>' +
          '<td>' + R.wcpm(r.totalWords, r.errors) + '</td>' +
          '<td class="' + (acc >= R.ACCURACY_LINE ? 'ok' : 'bad') + '">' + R.round1(acc) + '%</td>' +
          '<td>' + (r.voided ? '<span class="pill p-void">作废</span>' : '') + (r.med === 'on' ? ' 服药' : '') + '</td>' +
          '<td>' + esc(r.note || '') + '</td>' +
          '</tr>';
      }).join('') + '</tbody></table>' +
      '<p class="hint">共 ' + list.length + ' 条。点任意一行看详情、编辑或删除。</p>';

    $('#historyList').onclick = function (e) {
      var tr = e.target.closest('[data-open]');
      if (tr) openDetail(tr.getAttribute('data-open'));
    };

    renderWordBoard();
  }

  function fillSelect(sel, values, allLabel) {
    var cur = sel.value;
    sel.innerHTML = '<option value="">' + allLabel + '</option>' +
      values.sort().map(function (v) { return '<option value="' + esc(v) + '">' + esc(v) + '</option>'; }).join('');
    sel.value = cur;
  }

  function renderWordBoard() {
    var board = S.wordBoard();
    $('#wordBoard').innerHTML = board.length
      ? '<table class="tbl"><thead><tr><th>词</th><th>次数</th><th>最近一次</th><th>类别</th><th>状态</th></tr></thead><tbody>' +
        board.map(function (w) {
          return '<tr><td class="word">' + esc(w.word) + '</td>' +
            '<td>' + w.count + '</td>' +
            '<td>' + esc(w.lastSeen || '-') + '</td>' +
            '<td>' + esc(w.label || R.categoryName(w.category)) + '</td>' +
            '<td>' + (w.inCards ? '<span class="pill p-green">已进卡组</span>' : '<span class="pill p-yellow">观察中</span>') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="muted">还没有错词记录。</p>';
  }

  /* ================= 详情弹层 ================= */

  function bindModal() {
    $('#modalClose').addEventListener('click', closeModal);
    $('#modal').addEventListener('click', function (e) { if (e.target.id === 'modal') closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
  }

  function openDetail(id) {
    var r = S.state.readings.filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    var j = S.judgeReading(r);
    var sameDay = S.readingsOn(r.date);
    $('#modalBody').innerHTML =
      '<h2>' + esc(r.date) + '　' + esc(r.textName) + '　' + (r.type === 'cold' ? '冷读' : '热读') + '</h2>' +
      '<div class="detail-nums"><span><b>' + R.wcpm(r.totalWords, r.errors) + '</b> WCPM</span>' +
      '<span><b>' + R.round1(R.accuracy(r.totalWords, r.errors)) + '%</b> 准确率</span>' +
      '<span>' + r.totalWords + ' 词 / ' + r.errors + ' 错</span>' +
      '<span>' + (r.med === 'on' ? '服药' : '停药') + '</span></div>' +
      '<div class="verdict v-' + j.level + '"><strong>' + esc(j.headline) + '</strong>' +
      (j.notes.length ? '<ul>' + j.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' : '') + '</div>' +
      ((r.errorWords || []).length
        ? '<h3>错词</h3><ul class="detail-words">' + r.errorWords.map(function (w) {
            return '<li><b>' + esc(w.word) + '</b>' + (w.position ? '（' + esc(w.position) + '）' : '') +
              ' <span class="tag">' + esc(R.categoryName(w.category)) + '</span>' + (w.noCount ? ' <span class="tag">不计错</span>' : '') + '</li>';
          }).join('') + '</ul>'
        : '<p class="muted">这一遍没录错词明细。</p>') +
      (r.note ? '<p class="note">备注：' + esc(r.note) + '</p>' : '') +
      '<h3>当天全部（' + sameDay.length + ' 条）</h3><ul class="detail-day">' +
      sameDay.map(function (x) {
        return '<li' + (x.id === r.id ? ' class="cur"' : '') + '>' + (x.type === 'cold' ? '冷读' : '热读') + '　' +
          R.wcpm(x.totalWords, x.errors) + ' WCPM　' + R.round1(R.accuracy(x.totalWords, x.errors)) + '%' +
          (x.voided ? '　作废' : '') + '</li>';
      }).join('') + '</ul>' +
      '<div class="actions">' +
      '<button type="button" class="btn" data-edit="' + r.id + '">编辑</button>' +
      '<button type="button" class="btn ghost" data-void="' + r.id + '">' + (r.voided ? '取消作废' : '标记作废') + '</button>' +
      '<button type="button" class="btn danger" data-delete="' + r.id + '">删除</button>' +
      '</div>';

    $('#modalBody').onclick = function (e) {
      var t = e.target.closest('[data-edit],[data-void],[data-delete]');
      if (!t) return;
      if (t.hasAttribute('data-edit')) { loadIntoForm(r); return; }
      if (t.hasAttribute('data-void')) {
        S.updateReading(r.id, { voided: !r.voided });
        closeModal(); refreshViews(); return;
      }
      if (t.hasAttribute('data-delete')) {
        if (!confirm('删除这条记录？')) return;
        S.deleteReading(r.id);
        closeModal(); refreshViews();
      }
    };
    $('#modal').hidden = false;
  }

  function closeModal() { $('#modal').hidden = true; }

  function refreshViews() {
    renderAll();
    if (!$('#view-chart').hidden) renderCharts();
    if (!$('#view-history').hidden) renderHistory();
    if (!$('#view-more').hidden) renderMore();
  }

  /* ================= 7.5 导出 ================= */

  function bindExport() {
    $('#btnCSV').addEventListener('click', function () {
      X.download('朗读记录-' + S.today() + '.csv', '﻿' + X.toCSV(rangeReadings()), 'text/csv');
    });
    $('#btnTSV').addEventListener('click', function () {
      var tsv = X.toTSV(rangeReadings());
      $('#tsvPreview').textContent = tsv;
      copy(tsv, '已复制，可以直接粘到表格里');
    });
    $('#btnJSON').addEventListener('click', function () {
      X.download('朗读追踪备份-' + S.today() + '.json', JSON.stringify(S.state, null, 2), 'application/json');
    });
    $('#btnSummary').addEventListener('click', function () {
      $('#summaryPreview').textContent = summaryText();
    });
    $('#btnCopySummary').addEventListener('click', function () {
      var t = $('#summaryPreview').textContent || summaryText();
      $('#summaryPreview').textContent = t;
      copy(t, '摘要已复制');
    });
    $('#btnSummaryFile').addEventListener('click', function () {
      X.download('reading-summary-' + S.today() + '.txt', summaryText(), 'text/plain');
    });
  }

  function summaryText() {
    return X.teacherSummary(rangeReadings(), S.state.cards, S.wordBoard(), currentRange());
  }

  function currentRange() {
    return { from: $('#expFrom').value || null, to: $('#expTo').value || null };
  }

  function rangeReadings() {
    var g = currentRange();
    return S.state.readings.filter(function (r) {
      if (g.from && r.date < g.from) return false;
      if (g.to && r.date > g.to) return false;
      return true;
    });
  }

  function copy(text, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(msg); }, function () { toast('复制失败，手动选中下方文本'); });
    } else {
      toast('手动选中下方文本复制');
    }
  }

  /* ================= 更多 ================= */

  function bindMore() {
    $('#btnPrint').addEventListener('click', doPrint);
    $('#btnAddText').addEventListener('click', function () {
      var name = $('#newTextName').value.trim();
      if (!name) { toast('先写短文名'); return; }
      S.addText({
        name: name,
        family: $('#newTextFamily').value,
        words: Number($('#newTextWords').value || 0),
        custom: true
      });
      $('#newTextName').value = ''; $('#newTextWords').value = '';
      renderMore(); renderTextList();
    });
    $('#setFamily').addEventListener('change', function () {
      S.updateSettings({ targetFamily: this.value }); renderAdvice();
    });
    $('#setMode').addEventListener('change', function () {
      S.updateSettings({ mode: this.value }); renderAdvice();
    });
    $('#setCards').addEventListener('change', function () {
      S.updateSettings({ cardsPerDay: Math.min(8, Math.max(6, Number(this.value) || 7)) });
      this.value = S.state.settings.cardsPerDay;
    });
    $('#btnReseed').addEventListener('click', function () {
      if (!confirm('恢复到需求文档里的预填数据？现有记录会被覆盖。')) return;
      S.resetToSeed(); renderAll(); renderMore(); toast('已恢复预填数据');
    });
    $('#btnWipe').addEventListener('click', function () {
      if (!confirm('清空全部记录？建议先备份 JSON。')) return;
      S.clearAll(); renderAll(); renderMore(); toast('已清空');
    });
    $('#fileImport').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () {
        try { S.importJSON(fr.result); renderAll(); renderMore(); toast('导入成功'); }
        catch (err) { toast('导入失败：' + err.message); }
      };
      fr.readAsText(f);
      e.target.value = '';
    });
  }

  function renderMore() {
    var w = X.weeklySummary(S.state.readings, S.state.cards, 7);
    $('#weekly').innerHTML = '<p class="hint">' + esc(w.start) + ' — ' + esc(w.end) + '</p><ul class="mix">' +
      w.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>';

    $('#textLib').innerHTML = S.state.texts.length
      ? S.state.texts.map(function (t) {
          return '<div class="row"><span class="row-main">' + esc(t.name) + '</span>' +
            '<span class="row-sub">目标族 ' + esc(t.family ? R.categoryName(t.family) : '未指定') + '｜' + (t.words || '?') + ' 词</span>' +
            '<button type="button" class="btn tiny ghost" data-deltext="' + esc(t.name) + '">删除</button></div>';
        }).join('')
      : '<p class="muted">短文库还是空的。</p>';
    $('#textLib').onclick = function (e) {
      var b = e.target.closest('[data-deltext]');
      if (!b) return;
      S.deleteText(b.getAttribute('data-deltext'));
      renderMore(); renderTextList();
    };
    fillCategorySelects();
  }

  function doPrint() {
    var pv = $('#printView');
    var end = S.state.readings.length ? S.state.readings[S.state.readings.length - 1].date : S.today();
    var start = X.shift(end, -6);
    var week = S.state.readings.filter(function (r) { return r.date >= start && r.date <= end; });
    pv.innerHTML = '<h1>朗读流畅度记录　' + esc(start) + ' — ' + esc(end) + '</h1><div id="printChart"></div>' +
      '<table class="tbl"><thead><tr><th>日期</th><th>文本</th><th>类型</th><th>词/错</th><th>WCPM</th><th>准确率</th><th>备注</th></tr></thead><tbody>' +
      week.map(function (r) {
        return '<tr><td>' + esc(r.date) + '</td><td>' + esc(r.textName) + '</td>' +
          '<td>' + (r.type === 'cold' ? '冷读' : '热读') + '</td>' +
          '<td>' + r.totalWords + '/' + r.errors + '</td>' +
          '<td>' + R.wcpm(r.totalWords, r.errors) + '</td>' +
          '<td>' + R.round1(R.accuracy(r.totalWords, r.errors)) + '%</td>' +
          '<td>' + esc(r.note || '') + (r.voided ? ' 作废' : '') + '</td></tr>';
      }).join('') + '</tbody></table>';
    C.renderMain($('#printChart'), S.state.readings, null);
    setTimeout(function () { window.print(); }, 60);
  }

  /* ================= 杂项 ================= */

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3200);
  }

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* file:// 下没有 SW，照样能用 */ });
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
