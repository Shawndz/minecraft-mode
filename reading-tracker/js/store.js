/* 本地存储与派生查询。第八节：纯前端、本地持久化、离线可用。 */
(function (global) {
  'use strict';

  var KEY = 'rft.v1';
  var R = global.RFT.rules;

  var state = null;

  function blank() {
    return { version: 1, readings: [], cards: [], seedWords: [], texts: [], settings: {}, cardDays: {} };
  }

  function load() {
    var raw = null;
    try { raw = global.localStorage.getItem(KEY); } catch (e) { raw = null; }
    if (raw) {
      try {
        state = JSON.parse(raw);
      } catch (e) {
        state = null;
      }
    }
    if (!state) state = seedState();
    // 老数据补字段
    var b = blank();
    Object.keys(b).forEach(function (k) { if (state[k] == null) state[k] = b[k]; });
    sortReadings();
    return state;
  }

  function seedState() {
    var s = blank();
    var seed = global.RFT.seed;
    s.readings = clone(seed.readings);
    s.cards = clone(seed.cards);
    s.seedWords = clone(seed.seedWords);
    s.texts = clone(seed.texts);
    s.settings = clone(seed.settings);
    return s;
  }

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function save() {
    sortReadings();
    try {
      global.localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      global.alert('保存失败：浏览器存储空间不足或被禁用。请先导出数据。');
    }
    return state;
  }

  function sortReadings() {
    state.readings.sort(function (a, b) {
      if (a.date === b.date) return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
      return a.date < b.date ? -1 : 1;
    });
  }

  function resetToSeed() {
    state = seedState();
    return save();
  }

  function clearAll() {
    state = blank();
    state.cards = clone(global.RFT.seed.cards);
    state.settings = clone(global.RFT.seed.settings);
    return save();
  }

  /* ---------- 记录 ---------- */

  function addReading(rec) {
    rec.id = rec.id || ('r-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
    rec.createdAt = rec.createdAt || new Date().toISOString();
    state.readings.push(rec);
    state.settings.med = rec.med;
    state.settings.lastText = rec.textName;
    return save();
  }

  function updateReading(id, patch) {
    var r = state.readings.filter(function (x) { return x.id === id; })[0];
    if (!r) return state;
    Object.keys(patch).forEach(function (k) { r[k] = patch[k]; });
    return save();
  }

  function deleteReading(id) {
    state.readings = state.readings.filter(function (x) { return x.id !== id; });
    return save();
  }

  function readingsOn(date) {
    return state.readings.filter(function (r) { return r.date === date; });
  }

  // 当天该文本的冷读 WCPM；没有就退回同文本最近一次冷读
  function coldWcpmFor(date, textName) {
    var sameDay = state.readings.filter(function (r) {
      return r.date === date && r.textName === textName && r.type === 'cold' && !r.voided;
    });
    if (sameDay.length) {
      var last = sameDay[sameDay.length - 1];
      return { wcpm: R.wcpm(last.totalWords, last.errors), from: 'today' };
    }
    var prior = state.readings.filter(function (r) {
      return r.textName === textName && r.type === 'cold' && !r.voided && r.date <= date;
    });
    if (prior.length) {
      var p = prior[prior.length - 1];
      return { wcpm: R.wcpm(p.totalWords, p.errors), from: p.date };
    }
    return null;
  }

  function readsOnText(textName, beforeId) {
    var n = 0;
    for (var i = 0; i < state.readings.length; i++) {
      var r = state.readings[i];
      if (r.id === beforeId) break;
      if (r.textName !== textName || r.voided) continue;
      if (r.type === 'cold') { n++; continue; }
      if (R.passes(r.totalWords, r.errors)) n++;   // 不算数的热读不占遍数
    }
    return n;
  }

  function judgeReading(rec) {
    var others = state.readings.filter(function (r) { return r.id !== rec.id; });
    var cold = rec.type === 'warm' ? coldWcpmFor(rec.date, rec.textName) : null;
    return R.judge(rec, {
      coldWcpm: cold ? cold.wcpm : null,
      coldFrom: cold ? cold.from : null,
      passStreak: R.passStreak(others.filter(function (r) { return r.date <= rec.date; })),
      readsOnText: readsOnText(rec.textName, rec.id)
    });
  }

  /* ---------- 7.4 错词看板 ---------- */

  function wordBoard() {
    var map = {};
    function bump(word, category, label, date, n) {
      var key = String(word).trim().toLowerCase();
      if (!key) return;
      if (!map[key]) {
        map[key] = { word: String(word).trim(), count: 0, category: category, label: label || '', lastSeen: date || '', dates: {}, positions: [] };
      }
      var e = map[key];
      e.count += n;
      if (category) e.category = category;
      if (label && !e.label) e.label = label;
      if (date && date > e.lastSeen) e.lastSeen = date;
      if (date) e.dates[date] = true;
    }

    state.seedWords.forEach(function (s) {
      bump(s.word, s.category, s.label, s.lastSeen, s.count);
      var k = s.word.trim().toLowerCase();
      map[k].status = s.status;
      map[k].seeded = true;
    });

    state.readings.forEach(function (r) {
      (r.errorWords || []).forEach(function (w) {
        if (w.noCount) return;
        bump(w.word, w.category, '', r.date, 1);
        var k = String(w.word).trim().toLowerCase();
        if (w.position) map[k].positions.push(w.position);
      });
    });

    var list = Object.keys(map).map(function (k) {
      var e = map[k];
      e.dateList = Object.keys(e.dates).sort();
      e.inCards = isWordInCards(e.word) || e.status === 'card';
      return e;
    });
    list.sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      return String(b.lastSeen).localeCompare(String(a.lastSeen));
    });
    return list;
  }

  function isWordInCards(word) {
    var w = String(word).trim().toLowerCase();
    return state.cards.some(function (c) {
      if (c.retired) return false;
      return c.face.toLowerCase().split(/[\/·\s]+/).indexOf(w) !== -1;
    });
  }

  /* 7.3 朗读中同一个词连续两天读错 → 提示进卡组 */
  function cardCandidates() {
    var byWord = {};
    state.readings.forEach(function (r) {
      (r.errorWords || []).forEach(function (w) {
        if (w.noCount) return;
        var k = String(w.word).trim().toLowerCase();
        if (!k) return;
        (byWord[k] = byWord[k] || { word: String(w.word).trim(), dates: {} }).dates[r.date] = true;
      });
    });
    var out = [];
    Object.keys(byWord).forEach(function (k) {
      var dates = Object.keys(byWord[k].dates).sort();
      for (var i = 1; i < dates.length; i++) {
        if (dayDiff(dates[i - 1], dates[i]) === 1) {
          if (!isWordInCards(k)) out.push({ word: byWord[k].word, dates: [dates[i - 1], dates[i]] });
          break;
        }
      }
    });
    return out;
  }

  /* ---------- 7.3 卡组 ---------- */

  function markCard(cardId, date, ok) {
    var c = state.cards.filter(function (x) { return x.id === cardId; })[0];
    if (!c) return null;
    c.log = (c.log || []).filter(function (l) { return l.date !== date; });
    c.log.push({ date: date, ok: !!ok });
    c.log.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    c.streak = 0;
    for (var i = c.log.length - 1; i >= 0; i--) {
      if (c.log[i].ok) c.streak++; else break;
    }
    c.lastPracticed = c.log[c.log.length - 1].date;
    var retiredNow = false;
    if (!c.retired && c.streak >= 2) {          // 连续两次全对 → 自动退役
      c.retired = true;
      c.retiredAt = date;
      retiredNow = true;
    }
    save();
    return { card: c, retiredNow: retiredNow };
  }

  function recallCard(cardId) {
    var c = state.cards.filter(function (x) { return x.id === cardId; })[0];
    if (!c) return state;
    c.retired = false;
    c.retiredAt = null;
    c.streak = 0;
    return save();
  }

  function addCard(face, group) {
    var no = state.cards.reduce(function (m, c) { return Math.max(m, c.no || 0); }, 0) + 1;
    state.cards.push({
      id: 'card-' + Date.now(), no: no, face: face, group: group || '',
      log: [], streak: 0, retired: false, retiredAt: null, lastPracticed: null, source: 'manual'
    });
    return save();
  }

  function deleteCard(cardId) {
    state.cards = state.cards.filter(function (c) { return c.id !== cardId; });
    return save();
  }

  /* 自动挑今天该练哪几张：优先最久没练的、连对次数少的 */
  function todaysCards(date) {
    var n = Math.min(8, Math.max(6, Number(state.settings.cardsPerDay) || 7));
    if (state.cardDays && state.cardDays[date]) {
      var picked = state.cardDays[date]
        .map(function (id) { return state.cards.filter(function (c) { return c.id === id; })[0]; })
        .filter(Boolean)
        .filter(function (c) { return !c.retired || (c.retiredAt === date); });
      if (picked.length) return picked;
    }
    var pool = state.cards.filter(function (c) { return !c.retired; });
    pool.sort(function (a, b) { return score(b) - score(a); });
    var chosen = pool.slice(0, n);
    state.cardDays[date] = chosen.map(function (c) { return c.id; });
    save();
    return chosen;

    function score(c) {
      var idle = c.lastPracticed ? dayDiff(c.lastPracticed, date) : 999;
      // 打散同分的卡，免得每天都从同一组的头几张开始
      return idle * 10 - (c.streak || 0) * 5 + hash(c.id + '|' + date) % 7;
    }
  }

  function hash(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100000;
    return h;
  }

  function reshuffleCards(date) {
    if (state.cardDays) delete state.cardDays[date];
    save();
    return todaysCards(date);
  }

  /* ---------- 短文库 ---------- */

  function addText(t) {
    state.texts = state.texts.filter(function (x) { return x.name !== t.name; });
    state.texts.push(t);
    return save();
  }

  function deleteText(name) {
    state.texts = state.texts.filter(function (x) { return x.name !== name; });
    return save();
  }

  function updateSettings(patch) {
    Object.keys(patch).forEach(function (k) { state.settings[k] = patch[k]; });
    return save();
  }

  /* ---------- 工具 ---------- */

  function dayDiff(a, b) {
    var ms = Date.parse(b + 'T00:00:00') - Date.parse(a + 'T00:00:00');
    return Math.round(ms / 86400000);
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function importJSON(text) {
    var data = JSON.parse(text);
    if (!data || !Array.isArray(data.readings)) throw new Error('不是本应用导出的数据');
    state = data;
    var b = blank();
    Object.keys(b).forEach(function (k) { if (state[k] == null) state[k] = b[k]; });
    return save();
  }

  global.RFT.store = {
    get state() { return state; },
    load: load, save: save, resetToSeed: resetToSeed, clearAll: clearAll,
    addReading: addReading, updateReading: updateReading, deleteReading: deleteReading,
    readingsOn: readingsOn, coldWcpmFor: coldWcpmFor, readsOnText: readsOnText, judgeReading: judgeReading,
    wordBoard: wordBoard, cardCandidates: cardCandidates, isWordInCards: isWordInCards,
    markCard: markCard, recallCard: recallCard, addCard: addCard, deleteCard: deleteCard,
    todaysCards: todaysCards, reshuffleCards: reshuffleCards,
    addText: addText, deleteText: deleteText, updateSettings: updateSettings,
    importJSON: importJSON,
    dayDiff: dayDiff, today: today
  };
})(window);
