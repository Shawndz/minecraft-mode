/* 预填数据 —— 需求文档第七节（卡组）与第九节（历史记录、高频错词） */
(function (global) {
  'use strict';

  var Y = '2026-';

  // 第九节：全程停药
  function r(date, textName, type, totalWords, errors, opts) {
    opts = opts || {};
    return {
      id: 'seed-' + date + '-' + textName + '-' + type + '-' + totalWords + '-' + errors,
      date: Y + date,
      textName: textName,
      book: opts.book || bookOf(textName),
      type: type,                       // cold | warm
      totalWords: totalWords,
      errors: errors,
      errorWords: opts.errorWords || [],
      med: 'off',                       // 服 / 停 —— 全程停药
      voided: !!opts.voided,
      custom: !!opts.custom,            // 定制短文
      note: opts.note || '',
      createdAt: Y + date + 'T20:00:00'
    };
  }

  function bookOf(name) {
    var m = /^Book(\d+)-/.exec(name);
    return m ? '册 ' + m[1] : '定制短文';
  }

  var READINGS = [
    r('07-05', 'Book1-1', 'cold', 94, 2, { note: '基线，停药' }),
    r('07-07', 'Book1-1', 'warm', 69, 5, { voided: true, note: '作废点（注意错击穿）' }),
    r('07-07', 'Book1-1', 'warm', 94, 0, {}),
    r('07-07', 'Book1-1', 'warm', 131, 1, {}),
    r('07-18', 'Book1-1', 'cold', 109, 0, { note: '册 1 末点' }),
    r('07-20', 'Book4-1', 'cold', 77, 2, { note: '换册，跌 31%' }),
    r('07-20', 'Book4-1', 'warm', 94, 6, { note: '竞速崩塌' }),
    r('07-20', 'Book4-1', 'warm', 128, 7, { note: '竞速崩塌' }),
    r('07-21', 'Book4-2', 'cold', 74, 7, { note: '未过线' }),
    r('07-21', 'Book4-2', 'warm', 79, 6, {}),
    r('07-21', 'Book4-2', 'warm', 105, 10, {}),
    r('07-22', 'Book4-2', 'warm', 74, 5, { note: '限速读，非冷读' }),
    r('07-22', 'Book4-2', 'warm', 113, 5, { note: '两关制首次生效' }),
    r('07-22', 'Book4-2', 'warm', 105, 4, {}),
    r('07-23', 'Book4-3', 'cold', 73, 5, { note: '未过线 → 降档' }),
    r('07-23', 'Book4-3', 'warm', 93, 2, {}),
    r('07-23', 'Book4-3', 'warm', 98, 2, {}),
    r('07-24', 'The Mantis', 'cold', 90, 2, { custom: true, note: '定制短文，过线' }),
    r('07-24', 'The Mantis', 'warm', 105, 3, { custom: true }),
    r('07-24', 'The Mantis', 'warm', 118, 5, { custom: true }),
    r('07-25', 'My Bug Tank', 'cold', 106, 5, { custom: true, note: '过线，连续第 2 篇' }),
    r('07-25', 'My Bug Tank', 'warm', 106, 2, { custom: true }),
    r('07-25', 'My Bug Tank', 'warm', 157, 1, { custom: true, note: '历史最好' })
  ];

  // 7.3 现有 13 张卡
  var CARD_FACES = [
    ['fake / tack', 'ck 条件规则'],
    ['joke / jock', 'ck 条件规则'],
    ['lake / lack', 'ck 条件规则'],
    ['stroke / stock', 'ck 条件规则'],
    ['ribbon / ribs', '双写 + 鼻音'],
    ['until / untie', '双写（读＋写都要练）'],
    ['common / come', '双写 + 鼻音'],
    ['consider', '鼻音'],
    ['bond / band / bend', '短元音'],
    ['tacks / tax', '短元音'],
    ['attic / tick', '-ic 不加 k'],
    ['si·ren / din·ner', '开音节切分'],
    ['for / from / form / of', '快闪辨读']
  ];

  var CARDS = CARD_FACES.map(function (f, i) {
    return {
      id: 'card-' + (i + 1),
      no: i + 1,
      face: f[0],
      group: f[1],
      log: [],          // [{date, ok}]
      streak: 0,        // 连续全对次数
      retired: false,
      retiredAt: null,
      lastPracticed: null,
      source: 'seed'
    };
  });

  /* 第九节：高频错词，预填到错词看板。
     这些次数来自纸质记录，不能从上面的记录条目里推出来，所以单独作为基线计数。 */
  var SEED_WORDS = [
    { word: 'sirens',        count: 8, category: 'decode', label: '开音节（si 读成短音）', status: 'card',    lastSeen: Y + '07-23' },
    { word: 'ambulances',    count: 5, category: 'decode', label: '非重读音节',           status: 'watch',   lastSeen: Y + '07-23' },
    { word: 'for / from / of', count: 5, category: 'decode', label: '混读',               status: 'card',    lastSeen: Y + '07-25' },
    { word: 'looks',         count: 3, category: 'ending', label: '词尾少读',             status: 'watch',   lastSeen: Y + '07-24' },
    { word: 'works',         count: 3, category: 'ending', label: '词尾少读',             status: 'watch',   lastSeen: Y + '07-24' },
    { word: 'hurdles',       count: 3, category: 'ending', label: '词尾（es 读成 is）',   status: 'watch',   lastSeen: Y + '07-25' }
  ];

  var TEXTS = [
    { name: 'The Mantis',  family: 'ending', words: 90,  custom: true,  note: '定制短文' },
    { name: 'My Bug Tank', family: 'ending', words: 106, custom: true,  note: '定制短文' }
  ];

  var SETTINGS = {
    med: 'off',              // 用药状态默认沿用上次
    targetFamily: 'ending',  // 当前目标拼写族
    mode: 'custom',          // book | custom（当前在定制短文档）
    cardsPerDay: 7,          // 每天轮 6–8 张
    lastText: 'My Bug Tank'
  };

  global.RFT = global.RFT || {};
  global.RFT.seed = {
    readings: READINGS,
    cards: CARDS,
    seedWords: SEED_WORDS,
    texts: TEXTS,
    settings: SETTINGS
  };
})(window);
