/* ============================================================
   반짝 학습 플래너 — app.js
   기록은 ① 이 브라우저의 localStorage 에 한 벌,
          ② Firebase Realtime Database 의 '방 코드(familyId)'에 한 벌
   로 저장되어 PC와 폰이 실시간으로 이어집니다.
   (연결이 안 될 때도 localStorage 만으로 그대로 동작해요)
   ============================================================ */
(function () {
  'use strict';

  var STORE_KEY = 'kidsPlanner.v1';
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];

  var DEFAULT_MISSIONS = [
    { emoji: '📐', label: '팩토연산 P 풀기', stars: 2 },
    { emoji: '🧮', label: '팩토연산 A 풀기', stars: 2 },
    { emoji: '📖', label: '책 읽기', stars: 1 },
    { emoji: '🎧', label: '영어 듣기', stars: 1 },
    { emoji: '✍️', label: '독후감 쓰기', stars: 2 }
  ];

  // 소원 보상 가격은 별 단가와 상관없이 원(₩)으로 고정해요. (별 값을 바꿔도 가격이 따라 오르지 않아요)
  var DEFAULT_REWARDS = [
    { emoji: '📺', label: 'TV 보기', won: 300 },
    { emoji: '🏡', label: '친구네 놀러가기', won: 1500 },
    { emoji: '✈️', label: '해외여행', won: 10000 }
  ];

  // 예전 '별 가게' 기본 보상 — 이 조합이 그대로 남아 있으면 새 소원 보상으로 바꿔 드려요.
  var LEGACY_REWARD_LABELS = ['좋아하는 간식', '보드게임 1판', '주말 나들이 메뉴 고르기'];

  // 프로젝트 목표 — 하루 미션과 달리 여러 날(여러 단계)에 걸쳐 해내는 큰 목표예요.
  //   target 1  = 한 번에 달성 (예: 문제집 1권 다 풀기)
  //   target 10 = 10단계를 채우면 달성 (예: 동화책 10권 읽기)
  var DEFAULT_PROJECTS = [
    { emoji: '📕', label: '문제집 1권 다 풀기', stars: 10, target: 1, unit: '권' },
    { emoji: '📚', label: '동화책 10권 읽기', stars: 5, target: 10, unit: '권' }
  ];
  var MIN_PROJECT_STARS = 1;
  var MAX_PROJECT_STARS = 100;
  var MIN_PROJECT_TARGET = 1;
  var MAX_PROJECT_TARGET = 100;

  var DEFAULT_WON_PER_STAR = 50;
  var MIN_WON_PER_STAR = 1;
  var MAX_WON_PER_STAR = 10000;
  var MIN_REWARD_WON = 1;
  var MAX_REWARD_WON = 1000000;
  var DEFAULT_SETTLE_LABEL = '용돈 정산';

  var TIMER_LABELS = ['📐 팩토연산', '📖 책 읽기', '✍️ 독후감', '🎧 영어 듣기'];

  /* ---------------- 실시간 동기화 설정 (Firebase Realtime Database) ----------------
     무료 Spark 요금제 프로젝트(kids-planner-sync)의 웹 앱 설정값입니다.
     웹 앱 설정값은 비밀이 아니고(브라우저에 그대로 보이는 값), 실제 보호는
     추측할 수 없는 '방 코드(familyId)'로 합니다. 결제가 필요한 기능은 쓰지 않습니다. */
  var FIREBASE_CONFIG = {
    apiKey: 'AIzaSyA6jLGJrJiT9tkLctadLUheq78a4djqx04',
    authDomain: 'kids-planner-sync.firebaseapp.com',
    databaseURL: 'https://kids-planner-sync-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'kids-planner-sync',
    storageBucket: 'kids-planner-sync.firebasestorage.app',
    messagingSenderId: '371031327836',
    appId: '1:371031327836:web:a640c6d0c32c1bb1f01299'
  };

  // 두 기기가 함께 쓰는 기본 방 코드(난수 28자). 주소에 ?f=... 가 있으면 그 방이 우선이에요.
  var DEFAULT_FAMILY = 'kpl_ehij2b7avhefgbsfp9tzgwuka5pi';
  var FAMILY_KEY = 'kidsPlanner.family.v1';

  /* ---------------- helpers ---------------- */
  function $(id) { return document.getElementById(id); }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function keyOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseKey(k) {
    var p = String(k).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function todayKey() { return keyOf(new Date()); }
  function addDays(d, n) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
  }
  function startOfWeek(d) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  }
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  /* ---------------- state ---------------- */
  function defaults() {
    var st = { v: 2, missions: [], rewards: [], projects: [], days: {}, offDays: {}, log: [], pin: '0000', wonPerStar: DEFAULT_WON_PER_STAR, wonBalance: 0, createdAt: Date.now() };
    DEFAULT_MISSIONS.forEach(function (m, i) {
      st.missions.push({ id: 'm' + (i + 1), emoji: m.emoji, label: m.label, stars: m.stars });
    });
    DEFAULT_REWARDS.forEach(function (r, i) {
      st.rewards.push({ id: 'r' + (i + 1), emoji: r.emoji, label: r.label, won: r.won });
    });
    DEFAULT_PROJECTS.forEach(function (p, i) {
      st.projects.push({
        id: 'p' + (i + 1), emoji: p.emoji, label: p.label, stars: p.stars,
        target: p.target, progress: 0, completedCount: 0, unit: p.unit || '', lastCompletedAt: ''
      });
    });
    return st;
  }

  var state;

  // 같은 날 여러 번 한 기록은 done[미션id] = 횟수 로 저장해요. (예전 기록의 1 도 그대로 읽습니다)
  function sanitizeDone(done) {
    var o = {};
    if (!done || typeof done !== 'object') return o;
    Object.keys(done).forEach(function (id) {
      var n = parseInt(done[id], 10);
      if (!(n > 0)) n = done[id] ? 1 : 0;
      if (n > 0) o[id] = clamp(n, 1, 99);
    });
    return o;
  }

  function normalize(raw) {
    var st = raw && typeof raw === 'object' ? raw : {};
    var out = defaults();

    // 예전 기록에는 원(₩) 금액이 따로 없어요. 그때 쓰던 별 단가(없으면 기본 50원)로 원 금액을 채워 이어 갑니다.
    var legacyRate = clamp(parseInt(st.wonPerStar, 10) || DEFAULT_WON_PER_STAR, MIN_WON_PER_STAR, MAX_WON_PER_STAR);

    out.missions = Array.isArray(st.missions) ? st.missions.filter(function (m) {
      return m && typeof m.label === 'string';
    }).map(function (m, i) {
      return {
        id: typeof m.id === 'string' && m.id ? m.id : 'm' + (i + 1) + uid(),
        emoji: typeof m.emoji === 'string' && m.emoji ? m.emoji : '✨',
        label: String(m.label).slice(0, 60),
        stars: clamp(parseInt(m.stars, 10) || 1, 1, 9)
      };
    }) : out.missions;

    out.rewards = Array.isArray(st.rewards) ? st.rewards.filter(function (r) {
      return r && typeof r.label === 'string';
    }).map(function (r, i) {
      // 예전에는 '별 몇 개'로 가격을 매겼어요 → 그때 단가로 원 가격을 계산해 고정합니다. (6/30/200별 → 300/1,500/10,000원)
      var won = parseInt(r.won, 10);
      if (!(won > 0)) won = parseInt(r.price, 10);
      if (!(won > 0)) {
        var legacyStars = clamp(parseInt(r.stars, 10) || parseInt(r.cost, 10) || 1, 1, 9999);
        won = legacyStars * legacyRate;
      }
      return {
        id: typeof r.id === 'string' && r.id ? r.id : 'r' + (i + 1) + uid(),
        emoji: typeof r.emoji === 'string' && r.emoji ? r.emoji : '🎁',
        label: String(r.label).slice(0, 30),
        won: clamp(won, MIN_REWARD_WON, MAX_REWARD_WON)
      };
    }) : out.rewards;

    // 예전 별 가게의 기본 보상만 그대로 있던 기기는 새 소원 보상으로 바꿔요. (직접 고친 목록은 그대로 둡니다)
    var isLegacyRewards = out.rewards.length === LEGACY_REWARD_LABELS.length &&
      out.rewards.every(function (r, i) { return r.label === LEGACY_REWARD_LABELS[i]; });
    if (isLegacyRewards) out.rewards = defaults().rewards;

    // 프로젝트 목표 — 예전 저장 데이터·방 데이터에 projects 가 없으면 기본 예시 2개로 시작해요.
    // (한 번 저장된 뒤에는 아이가/부모님이 지운 빈 목록도 그대로 존중합니다)
    out.projects = Array.isArray(st.projects) ? st.projects.filter(function (p) {
      return p && typeof p.label === 'string';
    }).map(function (p, i) {
      var target = clamp(parseInt(p.target, 10) || 1, MIN_PROJECT_TARGET, MAX_PROJECT_TARGET);
      var progress = clamp(parseInt(p.progress, 10) || 0, 0, target);
      // 누적 완료 횟수 — 예전 데이터에 이 필드가 없으면 0이에요.
      // 이미 완료(done)인데 필드가 없던 구데이터는 1회 완료로 안전하게 채워요.
      var hasCount = p.completedCount !== undefined && p.completedCount !== null && p.completedCount !== '' && !isNaN(parseInt(p.completedCount, 10));
      var completedCount = clamp(parseInt(p.completedCount, 10) || 0, 0, 9999);
      if (progress >= target && !hasCount) completedCount = 1;
      return {
        id: typeof p.id === 'string' && p.id ? p.id : 'p' + (i + 1) + uid(),
        emoji: typeof p.emoji === 'string' && p.emoji ? p.emoji : '🎯',
        label: String(p.label).slice(0, 40),
        stars: clamp(parseInt(p.stars, 10) || 1, MIN_PROJECT_STARS, MAX_PROJECT_STARS),
        target: target,
        progress: progress,
        completedCount: completedCount,
        unit: typeof p.unit === 'string' ? p.unit.trim().slice(0, 6) : '',
        lastCompletedAt: typeof p.lastCompletedAt === 'string' ? p.lastCompletedAt : ''
      };
    }) : out.projects;

    out.days = {};
    if (st.days && typeof st.days === 'object') {
      Object.keys(st.days).forEach(function (k) {
        var d = st.days[k];
        if (!d || typeof d !== 'object') return;
        out.days[k] = {
          total: clamp(parseInt(d.total, 10) || 0, 0, 99),
          done: sanitizeDone(d.done),
          perfect: !!d.perfect
        };
      });
    }

    // 날짜별로 꺼 둔 미션 — { "YYYY-MM-DD": { 미션id: true } }. 없으면 그날은 모든 미션이 켜져 있어요.
    out.offDays = {};
    if (st.offDays && typeof st.offDays === 'object') {
      Object.keys(st.offDays).forEach(function (k) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
        var map = st.offDays[k];
        if (!map || typeof map !== 'object') return;
        var clean = {};
        Object.keys(map).forEach(function (id) { if (map[id]) clean[id] = true; });
        if (Object.keys(clean).length) out.offDays[k] = clean;
      });
    }

    out.log = Array.isArray(st.log) ? st.log.filter(function (e) {
      return e && typeof e === 'object' && typeof e.delta === 'number';
    }).map(function (e) {
      var delta = Number(e.delta) || 0;
      var rate = Number(e.rate) || 0;
      var won = Number(e.won);
      if (!isFinite(won)) won = 0;
      // won 은 '그때 오간 원 금액'을 부호까지 그대로 담아요. (적립 +, 사용 −)
      // 예전 기록은 적립 항목의 won 이 0이고, 사용 항목은 절댓값으로 저장돼 있어 부호를 맞춰 줍니다.
      if (delta > 0 && !(won > 0)) won = delta * legacyRate;
      else if (delta < 0 && won > 0) won = -won;
      else if (delta < 0 && !(won < 0)) won = delta * legacyRate;
      if (!(rate > 0)) rate = legacyRate;
      return {
        id: typeof e.id === 'string' ? e.id : uid(),
        ts: Number(e.ts) || Date.now(),
        date: typeof e.date === 'string' ? e.date : todayKey(),
        delta: delta,
        reason: typeof e.reason === 'string' ? e.reason : 'manual',
        ref: typeof e.ref === 'string' ? e.ref : '',
        label: typeof e.label === 'string' ? e.label : '',
        won: Math.round(won),
        rate: Math.round(rate),
        // 같은 미션을 그날 몇 번째로 '더' 했는지 (0/없음 = 기본 1회)
        extra: clamp(parseInt(e.extra, 10) || 0, 0, 99)
      };
    }) : [];

    out.pin = (typeof st.pin === 'string' && /^\d{4}$/.test(st.pin)) ? st.pin : '0000';
    out.wonPerStar = clamp(parseInt(st.wonPerStar, 10) || DEFAULT_WON_PER_STAR, MIN_WON_PER_STAR, MAX_WON_PER_STAR);
    out.wonBalance = Math.max(0, wonTotalOf(out.log));
    out.createdAt = Number(st.createdAt) || Date.now();
    return out;
  }

  function loadState() {
    var raw = null;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) { raw = null; }
    if (!raw) return defaults();
    try { return normalize(JSON.parse(raw)); } catch (e) { return defaults(); }
  }

  var saveWarned = false;
  function writeLocal() {
    state.wonBalance = Math.max(0, wonTotalOf(state.log));
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      if (!saveWarned) {
        saveWarned = true;
        toast('이 브라우저에는 저장할 수 없어요. 시크릿 모드인지 확인해 주세요.');
      }
    }
  }
  // 이 기기에 저장 + 클라우드(방)로 전송
  function save() {
    writeLocal();
    schedulePush();
  }

  /* ---------------- 실시간 동기화 (Realtime Database) ---------------- */
  var sync = {
    familyId: '',
    clientId: '',
    ref: null,
    ready: false,
    status: 'off',
    timer: null,
    seenTs: 0,
    familyKey: FAMILY_KEY
  };

  function cleanFamilyId(id) {
    return String(id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 64);
  }

  function makeFamilyId() {
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var buf = new Uint8Array(24);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(buf);
    else for (var i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
    var out = 'kpl_';
    for (var j = 0; j < buf.length; j++) out += chars.charAt(buf[j] % chars.length);
    return out;
  }

  // 방 코드 정하기: ① 주소의 ?f= ② 이 기기에 저장해 둔 방 ③ 기본 방
  function resolveFamilyId() {
    var fromUrl = '';
    try { fromUrl = cleanFamilyId(new URLSearchParams(location.search).get('f')); } catch (e) { fromUrl = ''; }
    if (fromUrl) {
      try { localStorage.setItem(FAMILY_KEY, fromUrl); } catch (e) { /* 저장 못해도 그냥 진행 */ }
      return fromUrl;
    }
    var saved = '';
    try { saved = cleanFamilyId(localStorage.getItem(FAMILY_KEY)); } catch (e) { saved = ''; }
    return saved || DEFAULT_FAMILY;
  }

  function pageLinkFor(id) {
    return location.origin + location.pathname + '?f=' + encodeURIComponent(id);
  }

  // 정말 남겨야 할 기록(미션 체크·별/용돈 내역)이 있는지 — 기본값만 있는 기기로 클라우드를 덮어쓰지 않으려고 봅니다.
  function hasRealData(st) {
    if (!st) return false;
    if (Array.isArray(st.log) && st.log.length > 0) return true;
    if (st.offDays && typeof st.offDays === 'object' && Object.keys(st.offDays).length > 0) return true;
    if (st.days && typeof st.days === 'object') {
      var keys = Object.keys(st.days);
      for (var i = 0; i < keys.length; i++) {
        var d = st.days[keys[i]];
        if (d && d.done && Object.keys(d.done).length > 0) return true;
      }
    }
    return false;
  }

  function payloadOf() {
    return {
      v: 2,
      createdAt: state.createdAt,
      missions: state.missions,
      rewards: state.rewards,
      projects: state.projects,
      days: state.days,
      offDays: state.offDays,
      log: state.log,
      pin: state.pin,
      wonPerStar: state.wonPerStar
    };
  }

  var STATUS_UI = {
    connecting: { dot: '🔄', text: '연결 중…', cls: 'is-saving' },
    saving: { dot: '🔄', text: '동기화 중', cls: 'is-saving' },
    online: { dot: '🟢', text: '실시간 연결됨', cls: 'is-on' },
    offline: { dot: '⚪', text: '오프라인', cls: 'is-off' },
    error: { dot: '🔴', text: '연결 오류', cls: 'is-off' }
  };

  function setSyncStatus(kind) {
    if (!STATUS_UI[kind]) kind = 'offline';
    sync.status = kind;
    var ui = STATUS_UI[kind];
    ['syncBadge', 'syncBadgeCard'].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.classList.remove('is-on', 'is-saving', 'is-off');
      el.classList.add(ui.cls);
      var dot = el.querySelector('.sync-dot');
      var txt = el.querySelector('.sync-text');
      if (dot) dot.textContent = ui.dot;
      if (txt) txt.textContent = ui.text;
    });
    var fam = $('syncFamilyText');
    if (fam && sync.familyId) fam.textContent = '방 코드 · ' + sync.familyId;
    var inp = $('familyInput');
    if (inp) inp.placeholder = sync.familyId || DEFAULT_FAMILY;
  }

  function schedulePush() {
    if (!sync.ref) return;
    clearTimeout(sync.timer);
    setSyncStatus('saving');
    sync.timer = setTimeout(pushNow, 220);
  }

  // 이 기기의 기록을 방에 통째로 올립니다. (마지막에 쓴 기기가 이김)
  function pushNow() {
    if (!sync.ref) return;
    clearTimeout(sync.timer);
    var ts = Date.now();
    sync.seenTs = ts;
    setSyncStatus('saving');
    try {
      sync.ref.set({ v: 2, ts: ts, src: sync.clientId, at: new Date(ts).toISOString(), data: payloadOf() })
        .then(function () {
          if (sync.status === 'saving') setSyncStatus('online');
        })
        .catch(function () { setSyncStatus('error'); });
    } catch (e) {
      setSyncStatus('error');
    }
  }

  // 클라우드 내용을 이 기기에 반영
  function applyCloud(data, ts) {
    sync.seenTs = ts;
    state = normalize(data);
    writeLocal();
    renderAll();
    setSyncStatus('online');
    toast('🔄 다른 기기와 맞췄어요');
  }

  function onCloudValue(snap) {
    var val = snap.val();
    var first = !sync.ready;
    sync.ready = true;

    // 방이 비어 있어요 → 이 기기의 기록을 먼저 올려 기존 기록을 지켜요.
    if (!val || !val.data) {
      if (hasRealData(state)) pushNow();
      else setSyncStatus('online');
      return;
    }

    var ts = Number(val.ts) || 0;

    // 내가 보낸 내용이 되돌아온 것
    if (val.src === sync.clientId) {
      if (ts > sync.seenTs) sync.seenTs = ts;
      if (sync.status === 'saving') setSyncStatus('online');
      return;
    }
    // 이미 반영했거나 더 새로운 내용을 가진 상태
    if (!first && ts <= sync.seenTs) return;

    applyCloud(val.data, ts);
  }

  function startSync() {
    sync.familyId = resolveFamilyId();
    sync.clientId = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    setSyncStatus('connecting');

    if (!(window.firebase && typeof window.firebase.database === 'function')) {
      setSyncStatus('offline');
      return;
    }
    try {
      if (!window.firebase.apps.length) window.firebase.initializeApp(FIREBASE_CONFIG);
      var db = window.firebase.database();
      sync.ref = db.ref('planners/' + sync.familyId);

      db.ref('.info/connected').on('value', function (s) {
        if (!s.val()) setSyncStatus('offline');
        else if (sync.status === 'offline') setSyncStatus(sync.ready ? 'online' : 'connecting');
      });

      sync.ref.on('value', function (snap) {
        try { onCloudValue(snap); } catch (e) { /* 동기화 오류는 앱을 멈추지 않아요 */ }
      }, function (err) {
        setSyncStatus('error');
        if (window.console) console.warn('[sync]', err && err.code);
      });
    } catch (e) {
      setSyncStatus('offline');
    }
  }

  function copyAny(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); })
        .catch(function () { copyAnyFallback(text, okMsg); });
    } else {
      copyAnyFallback(text, okMsg);
    }
  }
  function copyAnyFallback(text, okMsg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.setAttribute('readonly', '');
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    toast(ok ? okMsg : '주소창에 직접 붙여넣을 수 있게 코드를 확인해 주세요.');
  }

  // 방 코드를 바꾸면 그 방으로 새로 열어 처음 연결 절차를 다시 밟아요. (기록은 그대로 업로드)
  function goToFamily(id) {
    try { localStorage.setItem(FAMILY_KEY, id); } catch (e) { /* 무시 */ }
    location.href = pageLinkFor(id);
  }

  /* ---------------- derived ---------------- */
  /* ---------------- 날짜별 미션 활성화/비활성화 ----------------
     기본은 모든 미션이 켜짐이에요. offDays[날짜][미션id] = true 이면 그날만 꺼져요.
     이미 완료한 미션은 나중에 꺼 두어도 목록·분모에 남아 받은 별과 기록이 어긋나지 않아요. */
  function isOff(k, id) {
    return !!(state.offDays && state.offDays[k] && state.offDays[k][id]);
  }
  function offCountOf(k) {
    if (!state.offDays || !state.offDays[k]) return 0;
    var n = 0;
    state.missions.forEach(function (m) { if (isOff(k, m.id)) n++; });
    return n;
  }
  // 그날 실제로 보여 주는 미션 — 켜진 미션 + 이미 완료한(꺼 두었더라도 기록을 지키기 위해 남기는) 미션
  function activeMissions(k) {
    return state.missions.filter(function (m) {
      return !isOff(k, m.id) || countOf(k, m.id) > 0;
    });
  }
  // 그날 활성화된 미션이 하나도 없는 '쉬는 날'인지
  function isRestDay(k) {
    return missionCount() > 0 && totalOf(k) === 0;
  }

  function missionCount() { return state.missions.length; }
  // 그날 그 미션을 몇 번 했는지 (1 = 기본 완료, 2 이상 = 추가 학습)
  function countOf(k, id) {
    var rec = state.days[k];
    if (!rec || !rec.done) return 0;
    var n = parseInt(rec.done[id], 10);
    return n > 0 ? n : 0;
  }
  function doneCountOf(k) {
    var rec = state.days[k];
    if (!rec || !rec.done) return 0;
    var n = 0;
    state.missions.forEach(function (m) { if (countOf(k, m.id) > 0) n++; });
    return n;
  }
  // 학습으로 모은 별·용돈이 담긴 내역인지 (미션 기본·추가, 모두 완료 보너스, 프로젝트 달성)
  function isStudyReason(r) {
    return r === 'mission' || r === 'mission-extra' || r === 'perfect' || r === 'project';
  }
  // 하루 요약 — 모은 별·용돈, 한 미션 수, 모두 완료 여부
  function dayStats(k) {
    var stars = 0, won = 0;
    state.log.forEach(function (e) {
      if (e.date !== k || !isStudyReason(e.reason)) return;
      if (!(e.delta > 0)) return;
      stars += e.delta;
      won += Number(e.won) || 0;
    });
    return {
      stars: stars,
      won: Math.round(won),
      done: doneCountOf(k),
      total: totalOf(k),
      perfect: isPerfect(k)
    };
  }
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
  // 한 달 요약 (그달 날짜별 요약도 함께)
  function monthStats(y, m) {
    var out = { stars: 0, won: 0, perfectDays: 0, studyDays: 0, days: {} };
    var last = daysInMonth(y, m);
    for (var d = 1; d <= last; d++) {
      var k = keyOf(new Date(y, m, d));
      var s = dayStats(k);
      out.days[k] = s;
      out.stars += s.stars;
      out.won += s.won;
      if (s.perfect) out.perfectDays++;
      if (s.done > 0) out.studyDays++;
    }
    return out;
  }
  function totalOf(k) {
    var rec = state.days[k];
    var base = (rec && rec.total > 0) ? rec.total : missionCount();
    var off = 0;
    state.missions.forEach(function (m) {
      if (isOff(k, m.id) && countOf(k, m.id) <= 0) off++;
    });
    var t = base - off;
    var done = doneCountOf(k);
    if (t < done) t = done;
    return Math.max(0, t);
  }
  function isPerfect(k) {
    var rec = state.days[k];
    return !!(rec && rec.perfect);
  }
  function balance() {
    var s = 0;
    state.log.forEach(function (e) { s += e.delta; });
    return s;
  }
  function spendable() { return Math.max(0, balance()); }

  // 별과 용돈은 따로 관리해요.
  // · 별 = 지금까지 모은 개수(미션 진행의 척도)
  // · 원 = 적립·사용한 금액을 기록한 합계 → 별 단가를 바꿔도 이미 모인 용돈은 그대로예요.
  function wonTotalOf(log) {
    var s = 0;
    (log || []).forEach(function (e) { s += Number(e.won) || 0; });
    return Math.round(s);
  }
  function wonBalance() { return Math.max(0, wonTotalOf(state.log)); }
  // 지금 단가로 이 금액이 별 몇 개쯤인지 (안내 문구용)
  function starsAtRate(won) {
    var rate = state.wonPerStar || DEFAULT_WON_PER_STAR;
    return Math.max(1, Math.ceil((Number(won) || 0) / rate));
  }
  // 원을 쓰면 그만큼 별도 비율대로 줄어요. (전액을 쓰면 별도 0개)
  function starsForWon(amt) {
    var bal = wonBalance();
    var stars = spendable();
    if (!(amt > 0) || bal <= 0 || stars <= 0) return 0;
    if (amt >= bal) return stars;
    return Math.min(stars, Math.max(0, Math.round(stars * amt / bal)));
  }
  function fmtNum(n) {
    var v = Math.round(Number(n) || 0);
    try { return v.toLocaleString('ko-KR'); } catch (e) { return String(v); }
  }
  function wonText(n) { return fmtNum(n) + '원'; }

  function addLog(delta, reason, date, ref, label, won, rate, extra) {
    state.log.push({
      id: uid(), ts: Date.now(), date: date, delta: delta,
      reason: reason, ref: ref || '', label: label || '',
      won: Math.round(Number(won) || 0), rate: Math.round(Number(rate) || 0),
      extra: clamp(parseInt(extra, 10) || 0, 0, 99)
    });
  }

  function syncPerfect(k) {
    var rec = state.days[k];
    if (!rec) return false;
    rec.total = missionCount();
    var total = totalOf(k);
    var done = doneCountOf(k);
    var nowPerfect = total > 0 && done >= total;
    var hadBonus = state.log.some(function (e) { return e.reason === 'perfect' && e.date === k; });
    if (nowPerfect && !hadBonus) {
      addLog(2, 'perfect', k, '', '모든 미션 완료 보너스', 2 * state.wonPerStar, state.wonPerStar);
      rec.perfect = true;
      return 'earned';
    }
    if (!nowPerfect && hadBonus) {
      state.log = state.log.filter(function (e) { return !(e.reason === 'perfect' && e.date === k); });
      rec.perfect = false;
      return 'lost';
    }
    rec.perfect = nowPerfect;
    return 'same';
  }

  function calcStreak() {
    var d = new Date();
    if (!isPerfect(todayKey()) && !isRestDay(todayKey())) d = addDays(d, -1);
    var n = 0;
    var guard = 0;
    while (guard++ < 2500 && n < 2000) {
      var k = keyOf(d);
      // 쉬는 날은 연속 기록을 끊지 않고 건너뛰어요.
      if (isRestDay(k)) { d = addDays(d, -1); continue; }
      if (!isPerfect(k)) break;
      n++;
      d = addDays(d, -1);
    }
    return n;
  }

  /* ---------------- fx ---------------- */
  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  function burst(x, y, count) {
    var layer = $('fxLayer');
    var icons = ['⭐', '✨', '☁️', '🐾', '💙'];
    var n = count || 9;
    for (var i = 0; i < n; i++) {
      var s = document.createElement('span');
      s.className = 'fx-star';
      s.textContent = icons[Math.floor(Math.random() * icons.length)];
      var ang = (Math.PI * 2 * i) / n + Math.random() * 0.5;
      var dist = 50 + Math.random() * 70;
      s.style.left = x + 'px';
      s.style.top = y + 'px';
      s.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
      s.style.setProperty('--dy', (Math.sin(ang) * dist - 30) + 'px');
      s.style.setProperty('--rot', (Math.random() * 260 - 130) + 'deg');
      s.style.animationDelay = (Math.random() * 0.08) + 's';
      layer.appendChild(s);
      (function (node) { setTimeout(function () { node.remove(); }, 1200); })(s);
    }
  }

  function confetti(count) {
    var layer = $('fxLayer');
    var colors = ['#5BB8F5', '#8AD4FF', '#FFB6C8', '#C9B3EF', '#FFD98A', '#FFFFFF'];
    var n = count || 32;
    for (var i = 0; i < n; i++) {
      var c = document.createElement('span');
      c.className = 'fx-confetti';
      var size = 6 + Math.random() * 7;
      c.style.left = (Math.random() * 100) + 'vw';
      c.style.width = size + 'px';
      c.style.height = (size * 1.5) + 'px';
      c.style.background = colors[Math.floor(Math.random() * colors.length)];
      c.style.setProperty('--dur', (1.6 + Math.random() * 1.4) + 's');
      c.style.setProperty('--rot', (Math.random() * 900 - 450) + 'deg');
      c.style.animationDelay = (Math.random() * 0.5) + 's';
      layer.appendChild(c);
      (function (node) { setTimeout(function () { node.remove(); }, 3600); })(c);
    }
  }

  var audioCtx = null;
  function chime() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var notes = [659.25, 783.99, 987.77, 1318.51];
      notes.forEach(function (f, i) {
        var o = audioCtx.createOscillator();
        var g = audioCtx.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        var t = audioCtx.currentTime + i * 0.17;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
        o.connect(g);
        g.connect(audioCtx.destination);
        o.start(t);
        o.stop(t + 0.55);
      });
    } catch (e) { /* 소리는 없어도 괜찮아요 */ }
  }

  /* ---------------- modal ---------------- */
  var modalResolve = null;
  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      modalResolve = resolve;
      $('modalTitle').textContent = opts.title || '확인';
      $('modalBody').textContent = opts.body || '';
      $('modalOk').textContent = opts.okText || '확인';
      $('modalOk').className = 'btn ' + (opts.danger ? 'btn-danger-ghost' : 'btn-primary');
      $('modalCancel').textContent = opts.cancelText || '취소';
      $('modal').hidden = false;
      $('modalOk').focus();
    });
  }
  function closeModal(answer) {
    $('modal').hidden = true;
    if (modalResolve) {
      var r = modalResolve;
      modalResolve = null;
      r(answer);
    }
  }

  /* ---------------- 직접 넣은 캐릭터 이미지 (이 기기에만 저장) ----------------
     고른 사진은 이 브라우저의 localStorage 'kidsPlanner.customChars.v1' 에만 남기고,
     Firebase(payloadOf) · 백업 코드(makeBackupCode)에는 절대 넣지 않아요. */
  var CUSTOM_CHARS_KEY = 'kidsPlanner.customChars.v1';
  var CHAR_IMG_MAX = 240;
  var CHAR_SLOTS = [
    { id: 'today', name: '오늘 미션 친구', desc: '상단 로고 & 오늘 미션 응원 친구 · 기본: 구름 강아지', icon: 'ch-dog-badge', bg: '#EEF7FF', alt: '오늘 미션 친구' },
    { id: 'project', name: '프로젝트·타이머 친구', desc: '프로젝트 목표 & 집중 타이머 친구 · 기본: 라벤더 토끼', icon: 'ch-bunny-lav', bg: '#F3EEFF', alt: '프로젝트 목표 친구' },
    { id: 'stats', name: '스티커·통계 친구', desc: '스티커·통계 탭 인사 배너 친구 · 기본: 핑크 리본 토끼', icon: 'ch-bunny-pink', bg: '#FFF0F5', alt: '스티커·통계 친구' },
    { id: 'wallet', name: '용돈 지갑 친구', desc: '용돈 지갑 히어로 카드 친구 · 기본: 노랑 베레모 강아지', icon: 'ch-dog-beret', bg: '#FFF8E6', alt: '용돈 지갑 친구' }
  ];
  var customChars = {};

  function slotOf(id) {
    var found = null;
    CHAR_SLOTS.forEach(function (s) { if (s.id === id) found = s; });
    return found;
  }

  function loadCustomChars() {
    var out = {};
    var raw = null;
    try { raw = localStorage.getItem(CUSTOM_CHARS_KEY); } catch (e) { raw = null; }
    if (!raw) return out;
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return out;
      CHAR_SLOTS.forEach(function (s) {
        var e = parsed[s.id];
        if (!e || typeof e !== 'object') return;
        if (e.type === 'hidden') out[s.id] = { type: 'hidden' };
        else if (e.type === 'image' && typeof e.src === 'string' && e.src.indexOf('data:image/') === 0) out[s.id] = { type: 'image', src: e.src };
      });
    } catch (e) { /* 망가진 값은 무시하고 기본 캐릭터로 보여 줘요 */ }
    return out;
  }

  function writeCustomChars() {
    try {
      localStorage.setItem(CUSTOM_CHARS_KEY, JSON.stringify(customChars));
      return true;
    } catch (e) {
      toast('이 기기 저장 공간이 부족해 사진을 저장하지 못했어요. 다른 사진으로 해 보세요.');
      return false;
    }
  }

  function applyCustomChars() {
    // 1) 원래 캐릭터로 되돌리기
    Array.prototype.forEach.call(document.querySelectorAll('img.char-img'), function (img) {
      if (img.parentNode) img.parentNode.removeChild(img);
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-char-host]'), function (host) {
      host.classList.remove('char-host-hidden');
      var svg = host.tagName.toLowerCase() === 'svg' ? host : host.querySelector('svg');
      if (svg) svg.classList.remove('char-svg-hidden');
    });

    // 2) 저장해 둔 값 적용 (사진 또는 숨기기)
    Array.prototype.forEach.call(document.querySelectorAll('[data-char-host]'), function (host) {
      var slot = host.getAttribute('data-char-host');
      var entry = customChars[slot];
      if (!entry) return;
      var isSvg = host.tagName.toLowerCase() === 'svg';
      var svg = isSvg ? host : host.querySelector('svg');
      if (entry.type === 'hidden') {
        if (isSvg) svg.classList.add('char-svg-hidden');
        else host.classList.add('char-host-hidden');
        return;
      }
      var info = slotOf(slot);
      var img = document.createElement('img');
      img.src = entry.src;
      img.alt = (info ? info.alt : '캐릭터') + ' (직접 넣은 사진)';
      img.draggable = false;
      if (isSvg) {
        img.className = 'char-img ' + (host.getAttribute('class') || '');
        host.parentNode.insertBefore(img, host);
        host.classList.add('char-svg-hidden');
      } else {
        img.className = 'char-img char-img-box';
        host.appendChild(img);
        if (svg) svg.classList.add('char-svg-hidden');
      }
    });

    // 캐릭터 이름이 들어간 안내 문구 정리
    var timerSay = document.querySelector('.timer-say');
    if (timerSay) {
      timerSay.textContent = customChars.project ? '같이 집중할래요' : '라벤더 토끼도 같이 집중할래요';
    }
  }

  // 고른 사진을 240px 이하로 가볍게 줄여서 data URL 로 (투명 배경은 WebP/PNG, 아니면 JPEG 폴백)
  function resizeCharImage(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('read')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('decode')); };
        img.onload = function () {
          try {
            var w = img.naturalWidth || img.width;
            var h = img.naturalHeight || img.height;
            if (!w || !h) { reject(new Error('empty')); return; }
            var scale = Math.min(1, CHAR_IMG_MAX / Math.max(w, h));
            var tw = Math.max(1, Math.round(w * scale));
            var th = Math.max(1, Math.round(h * scale));
            var canvas = document.createElement('canvas');
            canvas.width = tw;
            canvas.height = th;
            var ctx = canvas.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
            var type = String(file.type || '').toLowerCase();
            var maybeAlpha = /^image\/(png|webp|gif|svg\+xml)$/.test(type) || type.indexOf('svg') >= 0;

            ctx.clearRect(0, 0, tw, th);
            ctx.drawImage(img, 0, 0, tw, th);

            // 1) WebP — 투명 배경을 살리면서 용량이 가장 작아요.
            var out = canvas.toDataURL('image/webp', 0.86);
            if (out.indexOf('data:image/webp') === 0) { resolve(out); return; }
            // 2) PNG — WebP를 못 만들면 투명을 살리는 PNG
            if (maybeAlpha) { resolve(canvas.toDataURL('image/png')); return; }
            // 3) JPEG — 마지막 폴백 (투명 대신 흰 배경)
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, tw, th);
            ctx.drawImage(img, 0, 0, tw, th);
            resolve(canvas.toDataURL('image/jpeg', 0.85));
          } catch (e) { reject(e); }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function handleCharFile(slotId, file) {
    var info = slotOf(slotId);
    if (!info || !file) return;
    if (!/^image\//.test(String(file.type || ''))) { toast('사진 파일(이미지)만 고를 수 있어요.'); return; }
    if (file.size > 20 * 1024 * 1024) { toast('사진이 너무 커요. 15MB 이하 사진을 골라 주세요.'); return; }
    resizeCharImage(file).then(function (src) {
      var prev = customChars[slotId];
      customChars[slotId] = { type: 'image', src: src };
      if (!writeCustomChars()) {
        if (prev) customChars[slotId] = prev; else delete customChars[slotId];
        return;
      }
      applyCustomChars();
      renderCharSlots();
      if (slotId === 'today') renderToday();
      toast('‘' + info.name + '’ 사진을 넣었어요! 이 기기에만 저장됐어요.');
    }).catch(function () {
      toast('사진을 읽을 수 없어요. 다른 사진으로 골라 주세요.');
    });
  }

  function setCharState(slotId, mode) {
    var info = slotOf(slotId);
    if (!info) return;
    if (mode === 'default') {
      if (!customChars[slotId]) return;
      delete customChars[slotId];
      writeCustomChars();
      toast('‘' + info.name + '’를 기본 캐릭터로 되돌렸어요.');
    } else if (mode === 'hidden') {
      customChars[slotId] = { type: 'hidden' };
      writeCustomChars();
      toast('‘' + info.name + '’를 숨겼어요.');
    } else return;
    applyCustomChars();
    renderCharSlots();
    if (slotId === 'today') renderToday();
  }

  function renderCharSlots() {
    var box = $('charSlots');
    if (!box) return;
    box.textContent = '';

    CHAR_SLOTS.forEach(function (info) {
      var entry = customChars[info.id];
      var mode = entry ? entry.type : 'default';

      var row = document.createElement('div');
      row.className = 'char-slot';
      row.dataset.slot = info.id;
      row.dataset.mode = mode;

      var preview = document.createElement('div');
      preview.className = 'char-preview' + (mode === 'hidden' ? ' is-hidden' : '');
      preview.style.setProperty('--char-bg', info.bg);
      if (mode === 'image') {
        var pimg = document.createElement('img');
        pimg.src = entry.src;
        pimg.alt = info.alt + ' 미리보기';
        preview.appendChild(pimg);
      } else if (mode === 'hidden') {
        preview.textContent = '🙈';
        preview.setAttribute('aria-label', '숨김');
      } else {
        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', info.icon === 'ch-dog-badge' ? '0 0 120 120' : '0 0 200 200');
        svg.setAttribute('aria-hidden', 'true');
        var use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        use.setAttribute('href', '#' + info.icon);
        svg.appendChild(use);
        preview.appendChild(svg);
      }
      row.appendChild(preview);

      var body = document.createElement('div');
      body.className = 'char-info';

      var title = document.createElement('b');
      title.textContent = info.name;
      body.appendChild(title);

      var desc = document.createElement('span');
      desc.className = 'char-desc';
      desc.textContent = info.desc;
      body.appendChild(desc);

      var state = document.createElement('span');
      state.className = 'char-state';
      state.textContent = mode === 'image' ? '✅ 내 사진이 보여요' : (mode === 'hidden' ? '🙈 숨김 (캐릭터 없이)' : '기본 캐릭터');
      body.appendChild(state);

      var btns = document.createElement('div');
      btns.className = 'char-btns';

      var pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'btn btn-primary btn-sm';
      pick.setAttribute('data-char-pick', info.id);
      pick.textContent = '📷 사진 고르기';
      btns.appendChild(pick);

      var dflt = document.createElement('button');
      dflt.type = 'button';
      dflt.className = 'btn btn-ghost btn-sm';
      dflt.setAttribute('data-char-default', info.id);
      dflt.textContent = '기본으로';
      dflt.disabled = mode === 'default';
      btns.appendChild(dflt);

      var hide = document.createElement('button');
      hide.type = 'button';
      hide.className = 'btn btn-ghost btn-sm';
      hide.setAttribute('data-char-hide', info.id);
      hide.textContent = '숨기기';
      hide.disabled = mode === 'hidden';
      btns.appendChild(hide);

      body.appendChild(btns);

      var fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = 'image/*';
      fileInput.className = 'char-file';
      fileInput.hidden = true;
      fileInput.setAttribute('data-char-file', info.id);
      fileInput.setAttribute('aria-label', info.name + ' 사진 고르기');
      body.appendChild(fileInput);

      row.appendChild(body);
      box.appendChild(row);
    });
  }

  /* ---------------- render: header / tabs ---------------- */
  function renderHeader() {
    var now = new Date();
    var label;
    try {
      label = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' }).format(now);
    } catch (e) {
      label = (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + DOW[now.getDay()] + '요일';
    }
    var narrow = false;
    try { narrow = window.matchMedia('(max-width:430px)').matches; } catch (e) { narrow = false; }
    $('todayDate').textContent = label + (narrow ? ' · 반짝반짝!' : ' · 오늘도 반짝반짝!');
    renderBalance();
  }

  var lastBalance = null;
  function renderBalance() {
    var b = balance();
    $('starBalance').textContent = b;
    $('wonBalance').textContent = fmtNum(wonBalance());
    var p = $('parentBalance');
    if (p) p.textContent = spendable();
    var pw = $('parentWonBalance');
    if (pw) pw.textContent = fmtNum(wonBalance());
    var ps = $('parentStarInline');
    if (ps) ps.textContent = spendable();
    var pwi = $('parentWonInline');
    if (pwi) pwi.textContent = fmtNum(wonBalance());
    if (lastBalance !== null && b > lastBalance) {
      var chip = $('starChip');
      chip.classList.remove('pop');
      void chip.offsetWidth;
      chip.classList.add('pop');
    }
    lastBalance = b;
  }

  /* ---------------- render: today ---------------- */
  function cheerFor(pct) {
    if (pct >= 100) return customChars.today ? '모두 완료! 정말 멋져요 🎉 (+2⭐ 보너스)' : '모두 완료! 구름 강아지가 꼬리를 흔들어요 🎉 (+2⭐ 보너스)';
    if (pct >= 50) return '거의 다 왔어요! 조금만 더 힘내요 ☁️';
    if (pct > 0) return '하나씩 하고 있어요. 잘하고 있어요!';
    return '첫 미션을 골라 볼까요?';
  }

  function renderToday() {
    var k = todayKey();
    var total = totalOf(k);
    var done = doneCountOf(k);
    var pct = total ? Math.round((done / total) * 100) : 0;
    var rest = total === 0 && state.missions.length > 0;

    var badge = $('todayPct');
    badge.textContent = rest ? '쉼' : pct + '%';
    badge.classList.toggle('is-full', pct >= 100 && total > 0);

    var bar = $('todayBar');
    bar.style.width = pct + '%';
    $('todayProgress').setAttribute('aria-valuenow', String(pct));

    $('todaySummary').textContent = rest ? '오늘은 쉬는 날이에요 🌙' : done + ' / ' + total + ' 완료';
    var streak = calcStreak();
    $('streakMini').textContent = '🔥 ' + streak + '일 연속';

    var cheer = $('todayCheer');
    var msg = rest ? '오늘은 쉬는 날이에요 🌙 푹 쉬고 내일 다시 반짝여요!' : cheerFor(pct);
    cheer.textContent = msg;
    cheer.classList.toggle('is-full', pct >= 100 && total > 0);

    // 응원하는 구름 강아지 표정: 시작 전 / 하던 중 / 모두 완료
    var buddyEl = $('todayBuddy');
    if (buddyEl) buddyEl.setAttribute('data-mood', pct >= 100 && total > 0 ? 'full' : (pct > 0 ? 'half' : 'idle'));

    var list = $('missionList');
    list.textContent = '';
    var extraTotal = 0;
    var shown = activeMissions(k);
    shown.forEach(function (m) {
      var cnt = countOf(k, m.id);
      var isDone = cnt > 0;
      if (cnt > 1) extraTotal += cnt - 1;

      var row = document.createElement('div');
      row.className = 'mission-row';
      row.dataset.id = m.id;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mission' + (isDone ? ' done' : '');
      btn.dataset.id = m.id;
      btn.setAttribute('aria-pressed', isDone ? 'true' : 'false');

      var emoji = document.createElement('span');
      emoji.className = 'm-emoji';
      emoji.textContent = m.emoji;

      var label = document.createElement('span');
      label.className = 'm-label';
      label.textContent = m.label;

      var stars = document.createElement('span');
      stars.className = 'm-stars';
      stars.textContent = '+' + m.stars + '⭐';

      var check = document.createElement('span');
      check.className = 'm-check';
      check.textContent = '✓';
      check.setAttribute('aria-hidden', 'true');

      btn.appendChild(emoji);
      btn.appendChild(label);
      btn.appendChild(stars);
      btn.appendChild(check);
      row.appendChild(btn);

      // 한 번 완료한 미션은 그날 더 한 만큼 옆에 쌓아 둘 수 있어요.
      var extra = document.createElement('div');
      extra.className = 'mission-extra';
      extra.hidden = !isDone;

      var times = document.createElement('span');
      times.className = 'm-times';
      times.textContent = '오늘 ×' + cnt;

      var addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'm-add';
      addBtn.dataset.add = m.id;
      addBtn.setAttribute('aria-label', m.label + ' 한 번 더 (+' + m.stars + '별)');
      addBtn.appendChild(document.createTextNode('+1 더 했어요 '));
      var addStars = document.createElement('b');
      addStars.textContent = '+' + m.stars + '⭐';
      addBtn.appendChild(addStars);

      extra.appendChild(times);
      extra.appendChild(addBtn);

      if (cnt >= 2) {
        var subBtn = document.createElement('button');
        subBtn.type = 'button';
        subBtn.className = 'm-sub';
        subBtn.dataset.sub = m.id;
        subBtn.textContent = '−1';
        subBtn.setAttribute('aria-label', m.label + ' 추가 1회 취소');
        extra.appendChild(subBtn);
      }

      row.appendChild(extra);
      list.appendChild(row);
    });

    $('todaySummary').textContent = rest ? '오늘은 쉬는 날이에요 🌙' : done + ' / ' + total + ' 완료' +
      (extraTotal > 0 ? ' · 추가 ' + extraTotal + '회' : '');
    if (extraTotal > 0) {
      $('todayCheer').textContent += ' 추가 학습 ' + extraTotal + '회까지 최고예요! 🌟';
    }

    $('missionEmpty').hidden = state.missions.length > 0;
    var restEl = $('missionRest');
    if (restEl) restEl.hidden = !rest;
    $('todayKicker').textContent = rest ? '오늘은 쉬는 날' : (total ? '오늘의 미션 · ' + total + '개' : '오늘의 미션');

    // 프로젝트 목표는 오늘의 미션 진행률과 따로 보여 줘요.
    renderProjects();
  }

  /* ---------------- 프로젝트 목표 (여러 날 걸리는 큰 목표) ---------------- */
  function findProject(id) {
    var p = null;
    state.projects.forEach(function (x) { if (x.id === id) p = x; });
    return p;
  }
  function isProjectDone(p) {
    return !!(p && p.target > 0 && p.progress >= p.target);
  }
  function projectWon(p) {
    return (parseInt(p.stars, 10) || 0) * state.wonPerStar;
  }
  function projectCount(p) {
    return Math.max(0, parseInt(p && p.completedCount, 10) || 0);
  }
  // 누적에 쓰는 단위 — 부모님이 정한 unit 이 먼저, 없으면 이름에서 자연스럽게 찾아요. (예: '문제집 1권 다 풀기' → 권)
  function projectUnit(p) {
    var u = p && typeof p.unit === 'string' ? p.unit.trim() : '';
    if (u) return u;
    var label = String((p && p.label) || '');
    if (label.indexOf('권') >= 0) return '권';
    if (label.indexOf('회') >= 0) return '회';
    if (label.indexOf('개') >= 0) return '개';
    return '';
  }
  // 지금까지 해낸 총량 = 완료한 회차 × 목표 단계 + 이번 회차 진행도
  // (완료 상태에서는 진행도가 이미 그 회차에 포함되므로 0으로 더해요)
  function projectTotal(p) {
    var t = Math.max(1, parseInt(p.target, 10) || 1);
    var inCycle = isProjectDone(p) ? 0 : Math.max(0, parseInt(p.progress, 10) || 0);
    return projectCount(p) * t + inCycle;
  }
  // 카드에 보여 줄 누적 배지 문구
  //   target 1  → 🏆 누적 2권 완료 (단위 없으면 2회)
  //   target N  → 🏆 누적 123권 · 1회 완료 (단위 없으면 123단계)
  function projectCountLabel(p) {
    var unit = projectUnit(p);
    var c = projectCount(p);
    var t = Math.max(1, parseInt(p.target, 10) || 1);
    if (t > 1) return '🏆 누적 ' + projectTotal(p) + (unit || '단계') + ' · ' + c + '회 완료';
    return '🏆 누적 ' + c + (unit || '회') + ' 완료';
  }

  // 달성 적립 — 별·용돈·지갑 내역을 딱 한 번만 남기고 누적 완료 횟수를 1 늘려요.
  function awardProject(p) {
    p.progress = p.target;
    p.completedCount = clamp(projectCount(p) + 1, 0, 9999);
    p.lastCompletedAt = todayKey();
    addLog(p.stars, 'project', todayKey(), p.id, p.label, p.stars * state.wonPerStar, state.wonPerStar, 0);
  }

  function refreshProjectViews(skipParent) {
    renderBalance();
    renderToday();
    renderWeek();
    renderWallet();
    if (unlocked && !skipParent) renderParent();
  }

  // '달성하기' / 부모님의 '지금 완료' — 진행도와 상관없이 한 번에 완료
  function finishProject(id) {
    var p = findProject(id);
    if (!p || isProjectDone(p)) return false;
    awardProject(p);
    save();
    refreshProjectViews();
    return true;
  }

  // '+1 진행' / '−1' — 목표 단계를 채우면 그 자리에서 달성 처리
  function stepProject(id, delta) {
    var p = findProject(id);
    if (!p || isProjectDone(p)) return null;
    p.progress = clamp((parseInt(p.progress, 10) || 0) + delta, 0, p.target);
    var done = isProjectDone(p);
    if (done) awardProject(p);
    save();
    refreshProjectViews();
    return done ? 'done' : 'step';
  }

  // 완료를 되돌리기 — 가장 최근 적립 내역 한 건을 지우고 진행도를 한 칸 모자라게 되돌림
  function undoProject(id) {
    var p = findProject(id);
    if (!p) return false;
    var idx = -1, ts = -1;
    state.log.forEach(function (e, i) {
      if (e.reason === 'project' && e.ref === p.id && (Number(e.ts) || 0) >= ts) {
        ts = Number(e.ts) || 0;
        idx = i;
      }
    });
    if (idx >= 0) state.log.splice(idx, 1);
    // 이번 회차 완료로 올라갔던 누적 완료 횟수도 함께 되돌려요.
    p.completedCount = Math.max(0, projectCount(p) - 1);
    p.progress = Math.max(0, p.target - 1);
    var last = '';
    state.log.forEach(function (e) { if (e.reason === 'project' && e.ref === p.id) last = e.date || last; });
    p.lastCompletedAt = last;
    save();
    refreshProjectViews();
    return true;
  }

  function projectBtn(cls, text, attr, val, aria) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    b.setAttribute('data-' + attr, val);
    if (aria) b.setAttribute('aria-label', aria);
    return b;
  }

  function renderProjects() {
    var list = $('projectList');
    if (!list) return;
    list.textContent = '';

    state.projects.forEach(function (p) {
      var done = isProjectDone(p);
      var unit = projectUnit(p);

      var card = document.createElement('div');
      card.className = 'project-card' + (done ? ' is-done' : '');
      card.dataset.id = p.id;

      var emoji = document.createElement('div');
      emoji.className = 'p-emoji';
      emoji.textContent = p.emoji;

      var body = document.createElement('div');
      body.className = 'p-body';

      var top = document.createElement('div');
      top.className = 'p-top';

      var label = document.createElement('span');
      label.className = 'p-label';
      label.textContent = p.label;

      var reward = document.createElement('span');
      reward.className = 'p-reward';
      reward.textContent = '⭐ ' + p.stars + '개 · 약 ' + wonText(projectWon(p));

      top.appendChild(label);
      top.appendChild(reward);
      body.appendChild(top);

      var meta = document.createElement('div');
      meta.className = 'p-meta';
      if (done) {
        var badge = document.createElement('span');
        badge.className = 'p-badge';
        badge.textContent = '✅ 완료!';
        meta.appendChild(badge);
      } else if (p.target > 1) {
        var cnt = document.createElement('span');
        cnt.className = 'p-count';
        cnt.textContent = p.progress + ' / ' + p.target + (unit ? unit : '');
        meta.appendChild(cnt);
      } else {
        var once = document.createElement('span');
        once.className = 'p-count';
        once.textContent = '한 번에 달성하는 목표';
        meta.appendChild(once);
      }
      body.appendChild(meta);

      // 누적 완료 배지 — 다시 도전해도 계속 쌓여요.
      var total = document.createElement('div');
      total.className = 'p-total';
      total.textContent = projectCountLabel(p);
      body.appendChild(total);

      if (p.target > 1) {
        var bar = document.createElement('div');
        bar.className = 'p-bar';
        var fill = document.createElement('i');
        fill.style.width = Math.round((p.progress / p.target) * 100) + '%';
        bar.appendChild(fill);
        body.appendChild(bar);
      }

      var actions = document.createElement('div');
      actions.className = 'p-actions';
      if (done) {
        actions.appendChild(projectBtn('p-btn', '🔄 다시 도전하기', 'predo', p.id, p.label + ' 다시 도전하기 (누적 완료 기록 유지)'));
        if (p.lastCompletedAt === todayKey()) {
          actions.appendChild(projectBtn('p-btn p-btn-ghost', '방금 완료 취소', 'pundo', p.id, p.label + ' 방금 받은 별 되돌리기'));
        }
      } else if (p.target > 1) { 
        actions.appendChild(projectBtn('p-btn p-btn-main', '+1 진행', 'padd', p.id, p.label + ' 한 단계 진행'));
        var sub = projectBtn('p-sub', '−1', 'psub', p.id, p.label + ' 한 단계 되돌리기');
        if (!(p.progress > 0)) sub.disabled = true;
        actions.appendChild(sub);
      } else {
        actions.appendChild(projectBtn('p-btn p-btn-main', '달성하기 ⭐' + p.stars, 'pdone', p.id, p.label + ' 달성 (+' + p.stars + '별)'));
      }
      body.appendChild(actions);

      if (done) {
        var keep = document.createElement('p');
        keep.className = 'p-keep-note';
        keep.textContent = '🔄 다시 도전해도 누적 완료 기록은 그대로 유지됩니다';
        body.appendChild(keep);
      }

      card.appendChild(emoji);
      card.appendChild(body);
      list.appendChild(card);
    });

    var emptyEl = $('projectEmpty');
    if (emptyEl) emptyEl.hidden = state.projects.length > 0;
  }

  function onProjectDone(id) {
    var p = findProject(id);
    if (!p) return;
    if (!finishProject(id)) return;
    confetti(40);
    burst(window.innerWidth / 2, 170, 12);
    chime();
    toast(p.emoji + ' ' + p.label + ' 달성! +' + p.stars + '⭐ (+' + wonText(projectWon(p)) + ')');
  }

  function onProjectStep(id, delta) {
    var p = findProject(id);
    if (!p) return;
    var r = stepProject(id, delta);
    if (r === 'done') {
      confetti(40);
      chime();
      toast(p.emoji + ' ' + p.label + ' 목표 달성! +' + p.stars + '⭐ (+' + wonText(projectWon(p)) + ')');
    } else if (r === 'step' && delta > 0) {
      toast(p.emoji + ' ' + p.label + ' ' + p.progress + ' / ' + p.target + ' 단계!');
    }
  }

  function onProjectRedo(id) {
    var p = findProject(id);
    if (!p) return;
    var count = projectCount(p);
    var unit = projectUnit(p);
    var keepLine = p.target > 1
      ? '🏆 지금까지 누적 ' + projectTotal(p) + (unit || '단계') + ' (' + count + '회 완료) 기록은 그대로 유지되고,'
      : '🏆 지금까지 ' + count + (unit || '회') + ' 완료한 기록은 그대로 유지되고,';
    confirmDialog({
      title: '다시 도전할까요?',
      body: '“' + p.label + '”\n진행도를 0으로 돌리고 다음 권·다음 회차를 시작해요.\n' + keepLine + '\n받은 별·용돈도 그대로예요. 누적 완료 기록은 유지됩니다.',
      okText: '다시 도전'
    }).then(function (ok) {
      if (!ok) return;
      // 완료 상태인데 누적 횟수가 비어 있던 구데이터는 초기화 전에 1회로 챙겨 둬요.
      if (isProjectDone(p) && projectCount(p) === 0) p.completedCount = 1;
      p.progress = 0;
      save();
      refreshProjectViews();
      toast('다시 도전! 0부터 다시 채워요. 누적 완료 기록은 그대로예요.');
    });
  }

  function onProjectUndo(id) {
    var p = findProject(id);
    if (!p) return;
    confirmDialog({
      title: '완료를 되돌릴까요?',
      body: '“' + p.label + '”\n방금 받은 +' + p.stars + '⭐(' + wonText(projectWon(p)) + ')와 지갑 내역이 사라지고,\n진행도는 ' + Math.max(0, p.target - 1) + ' / ' + p.target + '로 돌아가요.\n🏆 누적 완료 횟수도 1회 줄어들어요.',
      okText: '되돌리기', danger: true
    }).then(function (ok) {
      if (!ok) return;
      undoProject(id);
      toast('완료를 되돌렸어요.');
    });
  }

  function findMission(id) {
    var m = null;
    state.missions.forEach(function (x) { if (x.id === id) m = x; });
    return m;
  }

  function ensureDay(k) {
    var rec = state.days[k];
    if (!rec) rec = state.days[k] = { total: missionCount(), done: {}, perfect: false };
    rec.total = missionCount();
    return rec;
  }

  function toggleMission(id) {
    var m = findMission(id);
    if (!m) return;

    var k = todayKey();
    var rec = ensureDay(k);
    var wasDone = countOf(k, id) > 0;

    if (wasDone) {
      delete rec.done[id];
      // 그날 이 미션의 기본·추가 기록을 함께 지워요.
      state.log = state.log.filter(function (e) {
        return !((e.reason === 'mission' || e.reason === 'mission-extra') && e.date === k && e.ref === id);
      });
    } else {
      rec.done[id] = 1;
      // 그때의 별 단가로 원 금액을 계산해 함께 저장해요. 나중에 단가를 바꾸거나 체크를 풀어도 정확히 되돌아갑니다.
      addLog(m.stars, 'mission', k, id, m.label, m.stars * state.wonPerStar, state.wonPerStar, 0);
    }

    var perfectBefore = rec.perfect;
    var change = syncPerfect(k);
    save();

    renderToday();
    renderBalance();
    renderWeek();

    var fresh = null;
    var nodes = $('missionList').children;
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].dataset.id === id) fresh = nodes[i].querySelector('.mission');
    }
    if (!wasDone && fresh) {
      fresh.classList.add('just-done');
      var r = fresh.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2, 9);
      if (change === 'earned' || (perfectBefore === false && rec.perfect)) {
        confetti(34);
      }
    }
    var cheer = $('todayCheer');
    cheer.classList.remove('bump');
    void cheer.offsetWidth;
    cheer.classList.add('bump');
  }

  // 같은 날 한 번 더 — 책 2권째, 독서감상문 2번째처럼 기본 미션을 넘겨서 한 일을 바로 기록해요.
  function addExtra(id) {
    var m = findMission(id);
    if (!m) return;

    var k = todayKey();
    var cnt = countOf(k, id);
    if (cnt <= 0) { toggleMission(id); return; }

    ensureDay(k).done[id] = clamp(cnt + 1, 1, 99);
    // 몇 번째 추가인지(extra)까지 남겨서 지갑 내역에 “책 읽기 (추가 1회)”로 보여요.
    // reason 은 기존과 같은 'mission' 으로 두어 예전 화면(캐시된 app.js)에서도 똑같이 계산·취소돼요.
    addLog(m.stars, 'mission', k, id, m.label, m.stars * state.wonPerStar, state.wonPerStar, cnt);
    syncPerfect(k);
    save();

    renderToday();
    renderBalance();
    renderWeek();

    var anchor = null;
    var nodes = $('missionList').children;
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].dataset.id === id) anchor = nodes[i].querySelector('.m-add');
    }
    if (anchor) {
      var r = anchor.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2, 8);
    }
    toast(m.emoji + ' ' + m.label + ' 한 번 더! +' + m.stars + '⭐ (+' + wonText(m.stars * state.wonPerStar) + ')');
  }

  // 추가 기록 하나만 취소해요. (기본 1회는 카드를 다시 눌러 취소)
  function removeExtra(id) {
    var m = findMission(id);
    if (!m) return;

    var k = todayKey();
    var rec = state.days[k];
    var cnt = countOf(k, id);
    if (!rec || cnt < 2) return;

    rec.done[id] = cnt - 1;
    var extras = state.log.filter(function (e) {
      return (e.reason === 'mission' || e.reason === 'mission-extra') && e.date === k && e.ref === id && (e.extra || 0) > 0;
    }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    if (extras.length) {
      var gone = extras[0];
      state.log = state.log.filter(function (e) { return e !== gone; });
      // 남은 추가 기록의 번호를 1, 2, 3… 으로 다시 매겨요.
      state.log.filter(function (e) {
        return (e.reason === 'mission' || e.reason === 'mission-extra') && e.date === k && e.ref === id && (e.extra || 0) > 0;
      }).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); })
        .forEach(function (e, i) { e.extra = i + 1; });
    }

    syncPerfect(k);
    save();

    renderToday();
    renderBalance();
    renderWeek();
    toast(m.emoji + ' ' + m.label + ' 추가 1회를 취소했어요.');
  }

  /* ---------------- render: week / month / year ---------------- */
  var weekOffset = 0;
  var periodView = 'week';
  var monthCursor = null;
  var yearCursor = null;
  var selectedDay = '';
  var MONTH_BACK = 24;
  var MONTH_FORWARD = 24;
  var YEAR_BACK = 5;
  var YEAR_FORWARD = 5;

  function renderWeek() {
    renderWeekGrid();
    if (periodView === 'month') renderMonth();
    else if (periodView === 'year') renderYear();
  }

  function renderWeekGrid() {
    var base = addDays(startOfWeek(new Date()), weekOffset * 7);
    var days = [];
    for (var i = 0; i < 7; i++) days.push(addDays(base, i));
    var last = days[6];

    $('weekRange').textContent =
      (base.getMonth() + 1) + '월 ' + base.getDate() + '일 ~ ' +
      (last.getMonth() + 1) + '월 ' + last.getDate() + '일';

    $('weekNext').disabled = weekOffset >= 0;

    var grid = $('weekGrid');
    grid.textContent = '';

    var tk = todayKey();
    var weekStars = 0;
    var perfectDays = 0;

    days.forEach(function (d) {
      var k = keyOf(d);
      var total = totalOf(k);
      var done = doneCountOf(k);
      var perfect = isPerfect(k);
      var future = k > tk;
      var restDay = !future && isRestDay(k);

      var cell = document.createElement('div');
      cell.className = 'day-cell';
      if (perfect) cell.classList.add('perfect');
      else if (done > 0) cell.classList.add('partial');
      if (restDay) cell.classList.add('is-rest');
      if (k === tk) cell.classList.add('is-today');
      if (future) cell.classList.add('is-future');

      var dow = document.createElement('span');
      dow.className = 'dow';
      dow.textContent = DOW[d.getDay()];

      var sticker = document.createElement('span');
      sticker.className = 'd-sticker';
      sticker.dataset.state = perfect ? 'done' : (done > 0 ? 'part' : (future ? 'future' : 'empty'));

      var count = document.createElement('span');
      count.className = 'd-count';
      count.textContent = future ? '' : (restDay ? '쉼' : (done + '/' + total));

      cell.appendChild(dow);
      cell.appendChild(sticker);
      cell.appendChild(count);
      grid.appendChild(cell);

      if (perfect) perfectDays++;
      state.log.forEach(function (e) {
        if (e.date === k && isStudyReason(e.reason) && e.delta > 0) {
          weekStars += e.delta;
        }
      });
    });

    $('weekStars').textContent = weekStars;
    $('weekPerfect').textContent = perfectDays;

    var streak = calcStreak();
    $('streakNumber').textContent = streak;
    $('streakMsg').textContent = streak > 0
      ? '대단해요! ' + streak + '일 연속으로 모든 미션을 해냈어요.'
      : '오늘 모든 미션을 해내면 연속 기록이 시작돼요!';

    $('weekPrev').disabled = weekOffset <= -12;
  }

  function setPeriod(name) {
    if (name !== 'week' && name !== 'month' && name !== 'year') return;
    periodView = name;
    $('periodWeek').hidden = name !== 'week';
    $('periodMonth').hidden = name !== 'month';
    $('periodYear').hidden = name !== 'year';
    document.querySelectorAll('#periodSeg .seg-btn').forEach(function (b) {
      var on = b.dataset.period === name;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (name === 'week') renderWeekGrid();
    else if (name === 'month') renderMonth();
    else renderYear();
  }

  /* ---------------- render: month ---------------- */
  function renderMonth() {
    var today = new Date();
    if (!monthCursor) monthCursor = { y: today.getFullYear(), m: today.getMonth() };
    var y = monthCursor.y;
    var m = monthCursor.m;
    var stats = monthStats(y, m);
    var prefix = y + '-' + pad2(m + 1);
    var tk = todayKey();

    $('monthTitle').textContent = y + '년 ' + (m + 1) + '월';

    var behind = (today.getFullYear() - y) * 12 + (today.getMonth() - m);
    $('monthPrev').disabled = behind >= MONTH_BACK;
    $('monthNext').disabled = behind <= -MONTH_FORWARD;

    // 이 달을 열면 오늘(또는 그달 마지막으로 학습한 날)을 먼저 보여 줘요.
    if (!selectedDay || selectedDay.slice(0, 7) !== prefix) {
      selectedDay = '';
      if (tk.slice(0, 7) === prefix) {
        selectedDay = tk;
      } else {
        for (var bd = daysInMonth(y, m); bd >= 1; bd--) {
          var bk = keyOf(new Date(y, m, bd));
          if (stats.days[bk] && stats.days[bk].done > 0) { selectedDay = bk; break; }
        }
        if (!selectedDay) selectedDay = prefix + '-01';
      }
    }

    var grid = $('calGrid');
    grid.textContent = '';

    var lead = (new Date(y, m, 1).getDay() + 6) % 7;
    for (var i = 0; i < lead; i++) {
      var pad = document.createElement('span');
      pad.className = 'cal-pad';
      grid.appendChild(pad);
    }

    var lastDate = daysInMonth(y, m);
    for (var d = 1; d <= lastDate; d++) {
      var k = keyOf(new Date(y, m, d));
      var s = stats.days[k] || { stars: 0, won: 0, done: 0, total: missionCount(), perfect: false };
      var restDay = k <= tk && isRestDay(k);

      var cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cal-cell';
      if (s.perfect) cell.classList.add('perfect');
      else if (s.done > 0) cell.classList.add('partial');
      else if (restDay) cell.classList.add('is-rest');
      if (k === tk) cell.classList.add('is-today');
      if (k > tk) cell.classList.add('is-future');
      if (k === selectedDay) cell.classList.add('is-selected');
      cell.dataset.day = k;
      cell.setAttribute('aria-label', (m + 1) + '월 ' + d + '일' +
        (restDay ? ' · 쉬는 날' : (s.stars > 0 ? ' · 별 ' + s.stars + '개' : (s.done > 0 ? ' · ' + s.done + '개 완료' : ' · 기록 없음'))));

      var num = document.createElement('span');
      num.className = 'd-num';
      num.textContent = String(d);

      var sticker = document.createElement('span');
      sticker.className = 'cal-sticker';
      sticker.dataset.state = s.perfect ? 'done' : (s.done > 0 ? 'part' : 'empty');

      var st = document.createElement('span');
      st.className = 'cal-stars';
      st.textContent = s.stars > 0 ? '⭐' + s.stars : (restDay ? '🌙' : '');

      cell.appendChild(num);
      cell.appendChild(sticker);
      cell.appendChild(st);
      grid.appendChild(cell);
    }

    $('monthStars').textContent = fmtNum(stats.stars);
    $('monthWon').textContent = fmtNum(stats.won);
    $('monthPerfect').textContent = stats.perfectDays;
    $('monthStudy').textContent = stats.studyDays;

    renderDayDetail();
  }

  function timeLabel(ts) {
    var d = new Date(Number(ts) || Date.now());
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  // 달력에서 고른 날의 완료 미션·추가 학습 요약
  function renderDayDetail() {
    var title = $('dayDetailTitle');
    var sum = $('dayDetailSum');
    var list = $('dayDetailList');
    var empty = $('dayDetailEmpty');
    var k = selectedDay;

    list.textContent = '';

    if (!k) {
      title.textContent = '날짜를 눌러 보세요';
      sum.textContent = '';
      empty.hidden = false;
      empty.textContent = '달력에서 날짜를 누르면 그날 한 일이 보여요.';
      return;
    }

    var d = parseKey(k);
    title.textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DOW[d.getDay()] + ')';

    var s = dayStats(k);
    sum.textContent = s.stars > 0 ? '⭐ ' + s.stars + ' · ' + wonText(s.won) : '';

    var ents = state.log.filter(function (e) {
      return e.date === k && isStudyReason(e.reason) && e.delta > 0;
    }).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });

    ents.forEach(function (e) {
      var li = document.createElement('li');

      var ico = document.createElement('span');
      ico.className = 'h-emoji';

      var main = document.createElement('span');
      main.className = 'h-main';

      var what = document.createElement('span');
      what.className = 'd-what';

      var sub = document.createElement('span');
      sub.className = 'd-sub';

      var amt = document.createElement('span');
      amt.className = 'd-amt';

      if (e.reason === 'perfect') {
        ico.textContent = '🎉';
        what.textContent = '모든 미션 완료 보너스';
        sub.textContent = '보너스 · ' + timeLabel(e.ts);
      } else if (e.reason === 'project') {
        ico.textContent = '🎯';
        what.textContent = '🎯 ' + (e.label || '프로젝트 달성');
        sub.textContent = '프로젝트 달성 · ' + timeLabel(e.ts);
      } else {
        var mm = findMission(e.ref);
        var ex = e.extra || 0;
        ico.textContent = mm ? mm.emoji : '📋';
        what.textContent = (e.label || '미션') +
          (ex > 0 ? ' (추가 ' + ex + '회)' : '');
        sub.textContent = (ex > 0 ? '추가 학습' : '기본 미션') + ' · ' + timeLabel(e.ts);
      }

      amt.textContent = '+' + e.delta + '⭐';

      main.appendChild(what);
      main.appendChild(sub);
      li.appendChild(ico);
      li.appendChild(main);
      li.appendChild(amt);
      list.appendChild(li);
    });

    empty.hidden = ents.length > 0;
    if (!ents.length) {
      empty.textContent = s.done > 0 ? '미션은 했지만 별 내역이 없어요.' : '이 날은 아직 기록이 없어요.';
    }
  }

  /* ---------------- render: year ---------------- */
  function renderYear() {
    var today = new Date();
    if (!yearCursor) yearCursor = today.getFullYear();
    var y = yearCursor;

    $('yearTitle').textContent = y + '년';
    $('yearNext').disabled = y >= today.getFullYear() + YEAR_FORWARD;
    $('yearPrev').disabled = y <= today.getFullYear() - YEAR_BACK;

    var box = $('yearList');
    box.textContent = '';

    var tot = { stars: 0, won: 0, perfectDays: 0, studyDays: 0 };

    for (var m = 0; m < 12; m++) {
      var s = monthStats(y, m);
      tot.stars += s.stars;
      tot.won += s.won;
      tot.perfectDays += s.perfectDays;
      tot.studyDays += s.studyDays;

      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'ym-row' + (y === today.getFullYear() && m === today.getMonth() ? ' is-now' : '');
      row.dataset.month = String(m);
      row.setAttribute('aria-label', (m + 1) + '월 기록 보기');

      var name = document.createElement('span');
      name.className = 'ym-name';
      name.textContent = (m + 1) + '월';

      var body = document.createElement('span');
      body.className = 'ym-body';

      var bar = document.createElement('span');
      bar.className = 'ym-bar';
      var fill = document.createElement('i');
      fill.style.width = Math.round((s.studyDays / daysInMonth(y, m)) * 100) + '%';
      bar.appendChild(fill);

      var sub = document.createElement('span');
      sub.className = 'ym-sub';
      sub.textContent = '학습 ' + s.studyDays + '일 · 모두 완료 ' + s.perfectDays + '일' +
        (s.won > 0 ? ' · ' + wonText(s.won) : '');

      body.appendChild(bar);
      body.appendChild(sub);

      var stars = document.createElement('span');
      stars.className = 'ym-stars';
      stars.textContent = '⭐ ' + s.stars;

      row.appendChild(name);
      row.appendChild(body);
      row.appendChild(stars);
      box.appendChild(row);
    }

    $('yearStars').textContent = fmtNum(tot.stars);
    $('yearWon').textContent = fmtNum(tot.won);
    $('yearPerfect').textContent = tot.perfectDays;
    $('yearStudy').textContent = tot.studyDays;
  }

  /* ---------------- render: wallet ---------------- */
  var HISTORY_LIMIT = 40;

  function dateLabelOf(k) {
    var d = parseKey(k);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DOW[d.getDay()] + ')';
  }

  function renderWallet() {
    var rate = state.wonPerStar;
    renderBalance();
    $('walletWon').textContent = fmtNum(wonBalance());
    $('walletStars').textContent = spendable();
    $('walletRate').textContent = '별 1개 = ' + wonText(rate) + ' · 새 별부터';
    $('settleHint').textContent = '현금으로 준 만큼 지금 모은 용돈에서 빠져요.';
    renderWishes();
    renderQuickAmounts();
    updateSettlePreview();
    renderWalletHistory();
  }

  /* 소원 보상 — 돈 말고 아이가 갖고 싶은 것. 가격은 원(₩)으로 고정이에요. */
  function renderWishes() {
    var bal = wonBalance();
    var grid = $('wishGrid');
    grid.textContent = '';

    state.rewards.forEach(function (r) {
      var price = Math.round(Number(r.won) || 0);
      var affordable = bal >= price;

      var card = document.createElement('div');
      card.className = 'wish' + (affordable ? '' : ' need');

      var emoji = document.createElement('div');
      emoji.className = 'w-emoji';
      emoji.textContent = r.emoji;

      var label = document.createElement('div');
      label.className = 'w-label';
      label.textContent = r.label;

      var priceEl = document.createElement('div');
      priceEl.className = 'w-price';
      priceEl.textContent = wonText(price);

      var starsEl = document.createElement('div');
      starsEl.className = 'w-stars';
      starsEl.textContent = '지금 단가로 ⭐ ' + starsAtRate(price) + '개';

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'w-btn';
      btn.dataset.id = r.id;
      if (affordable) {
        btn.textContent = '사용하기';
      } else {
        btn.textContent = wonText(price - bal) + ' 더 모으면!';
        btn.disabled = true;
      }

      card.appendChild(emoji);
      card.appendChild(label);
      card.appendChild(priceEl);
      card.appendChild(starsEl);
      card.appendChild(btn);
      grid.appendChild(card);
    });

    $('wishEmpty').hidden = state.rewards.length > 0;
  }

  function redeemReward(id) {
    var r = null;
    state.rewards.forEach(function (x) { if (x.id === id) r = x; });
    if (!r) return;

    var rate = state.wonPerStar;
    var price = Math.round(Number(r.won) || 0);
    if (wonBalance() < price) {
      toast('용돈이 ' + wonText(price - wonBalance()) + ' 더 모이면 쓸 수 있어요!');
      return;
    }

    confirmDialog({
      title: '소원 보상을 사용할까요?',
      body: r.emoji + ' ' + r.label + '\n' + wonText(price) + '를 써요.\n남는 용돈은 ' + wonText(wonBalance() - price) + '이에요.',
      okText: '사용하기'
    }).then(function (ok) {
      if (!ok) return;
      if (wonBalance() < price) {
        toast('용돈이 조금 부족해요.');
        return;
      }
      var stars = starsForWon(price);
      addLog(-stars, 'reward', todayKey(), r.id, r.label, -price, rate);
      save();
      renderWallet();
      confetti(26);
      toast(r.emoji + ' ' + r.label + ' 사용 완료! 부모님께 보여 주세요 🎉');
    });
  }

  /* 용돈 정산 — 현금으로 준 만큼 차감 */
  function makeQuickBtn(amount, rate, isFull) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'quick-amt' + (isFull ? ' is-full' : '');
    b.dataset.amount = String(amount);

    var a = document.createElement('b');
    a.textContent = wonText(amount);

    b.appendChild(a);
    if (isFull) {
      var s = document.createElement('span');
      s.textContent = '전액';
      b.appendChild(s);
    }
    return b;
  }

  function renderQuickAmounts() {
    var rate = state.wonPerStar;
    var bal = wonBalance();
    var box = $('settleQuick');
    box.textContent = '';
    if (bal <= 0) return;

    var made = [];
    [2, 5, 10].forEach(function (n) {
      var amt = rate * n;
      if (amt > bal || made.indexOf(amt) !== -1) return;
      made.push(amt);
      box.appendChild(makeQuickBtn(amt, rate, false));
    });
    if (made.indexOf(bal) === -1) box.appendChild(makeQuickBtn(bal, rate, true));
  }

  function updateSettlePreview() {
    var amt = Math.floor(Number($('settleAmount').value) || 0);
    var pv = $('settlePreview');
    var bal = wonBalance();

    if (amt <= 0) {
      pv.className = 'settle-preview';
      pv.textContent = '금액을 적으면 남는 용돈을 알려 드려요.';
      return;
    }
    if (amt > bal) {
      pv.className = 'settle-preview is-warn';
      pv.textContent = '지금 지갑 용돈은 ' + wonText(bal) + '이라 그만큼은 정산할 수 없어요.';
      return;
    }
    pv.className = 'settle-preview';
    pv.textContent = wonText(amt) + '을 정산해요. 남는 용돈은 ' + wonText(bal - amt) + '.';
  }

  function doSettle() {
    var rate = state.wonPerStar;
    var amt = Math.floor(Number($('settleAmount').value) || 0);
    var memo = $('settleMemo').value.trim();
    var bal = wonBalance();

    if (amt <= 0) {
      toast('정산할 금액을 적어 주세요.');
      $('settleAmount').focus();
      return;
    }
    if (amt > bal) {
      toast('지금 지갑 용돈은 ' + wonText(bal) + '이에요.');
      return;
    }

    var stars = starsForWon(amt);

    confirmDialog({
      title: '용돈을 정산할까요?',
      body: wonText(amt) + '을 정산해요.\n남는 용돈은 ' + wonText(bal - amt) + '이에요.\n(메모: ' + (memo || DEFAULT_SETTLE_LABEL) + ')',
      okText: '정산하기'
    }).then(function (ok) {
      if (!ok) return;
      addLog(-stars, 'settle', todayKey(), '', memo || DEFAULT_SETTLE_LABEL, -amt, rate);
      save();
      $('settleAmount').value = '';
      $('settleMemo').value = '';
      renderWallet();
      toast('정산했어요! 남은 용돈은 ' + wonText(wonBalance()) + '이에요.');
    });
  }

  function historyMeta(e) {
    if (e.reason === 'mission' || e.reason === 'mission-extra') {
      var m = null;
      state.missions.forEach(function (x) { if (x.id === e.ref) m = x; });
      var n = e.extra || 0;
      if (n > 0) {
        return {
          emoji: m ? m.emoji : '📋',
          title: (e.label || '미션') + ' (추가 ' + n + '회)',
          tag: '추가 학습'
        };
      }
      return { emoji: m ? m.emoji : '📋', title: e.label || '미션 완료', tag: '미션 적립' };
    }
    if (e.reason === 'perfect') return { emoji: '🎉', title: '모든 미션 완료 보너스', tag: '보너스 적립' };
    if (e.reason === 'project') return { emoji: '🎯', title: '🎯 ' + (e.label || '프로젝트 달성'), tag: '프로젝트 달성' };
    if (e.reason === 'manual') {
      var minus = (Number(e.delta) || 0) < 0;
      var hasReason = !!(e.label && e.label !== '부모님 지급');
      return {
        emoji: minus ? '📉' : '🙌',
        title: hasReason ? e.label : (minus ? '부모님 차감' : '부모님 지급'),
        tag: minus ? '부모님 차감' : '부모님 지급'
      };
    }
    if (e.reason === 'settle') {
      return {
        emoji: '💰',
        title: e.label && e.label !== DEFAULT_SETTLE_LABEL ? '용돈 정산 · ' + e.label : DEFAULT_SETTLE_LABEL,
        tag: '현금 정산'
      };
    }
    if (e.reason === 'reward' || e.reason === 'exchange') {
      return { emoji: '🎁', title: (e.label || '소원 보상') + ' 사용', tag: '소원 보상' };
    }
    return { emoji: '⭐', title: e.label || '별 조정', tag: '기록' };
  }

  function renderWalletHistory() {
    var rate = state.wonPerStar;
    var list = $('walletHistory');
    list.textContent = '';

    var items = state.log.slice().sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    items.slice(0, HISTORY_LIMIT).forEach(function (e) {
      var meta = historyMeta(e);
      var money = Math.abs(Number(e.won) || 0);

      var li = document.createElement('li');
      li.className = (Number(e.won) || 0) >= 0 ? 'is-plus' : 'is-minus';

      var ico = document.createElement('span');
      ico.className = 'h-emoji';
      ico.textContent = meta.emoji;

      var main = document.createElement('span');
      main.className = 'h-main';

      var what = document.createElement('span');
      what.className = 'h-what';
      what.textContent = meta.title;

      var date = document.createElement('span');
      date.className = 'h-date';
      date.textContent = dateLabelOf(e.date) + ' · ' + meta.tag +
        (e.delta ? ' · 별 ' + (e.delta > 0 ? '+' : '−') + Math.abs(e.delta) + '개' : '');

      var amt = document.createElement('span');
      amt.className = 'h-amt';
      amt.textContent = ((Number(e.won) || 0) >= 0 ? '+' : '−') + wonText(money);

      main.appendChild(what);
      main.appendChild(date);
      li.appendChild(ico);
      li.appendChild(main);
      li.appendChild(amt);
      list.appendChild(li);
    });

    $('walletHistoryEmpty').hidden = items.length > 0;
  }

  /* ---------------- timer ---------------- */
  var timer = {
    minutes: 10,
    remainingMs: 10 * 60 * 1000,
    totalMs: 10 * 60 * 1000,
    running: false,
    endAt: 0,
    interval: null,
    label: TIMER_LABELS[0],
    finished: false
  };
  var RING_C = 2 * Math.PI * 104;

  function fmtTime(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(s / 60);
    var ss = s % 60;
    return pad2(m) + ':' + pad2(ss);
  }

  function renderTimer() {
    var dial = document.querySelector('.timer-dial');
    var ring = $('timerRing');
    var ratio = timer.totalMs > 0 ? clamp(timer.remainingMs / timer.totalMs, 0, 1) : 0;
    ring.style.strokeDasharray = RING_C.toFixed(2);
    ring.style.strokeDashoffset = (RING_C * (1 - ratio)).toFixed(2);
    $('timerTime').textContent = fmtTime(timer.remainingMs);

    dial.classList.toggle('warn', timer.running && ratio <= 0.2 && ratio > 0);
    dial.classList.toggle('done', timer.remainingMs <= 0);

    var cap;
    if (timer.remainingMs <= 0) cap = '다 했어요! 🎉';
    else if (timer.running) cap = timer.label + ' 집중 중…';
    else if (timer.remainingMs < timer.totalMs) cap = '잠깐 쉬는 중';
    else cap = '준비됐어요!';
    $('timerCaption').textContent = cap;

    $('timerStart').textContent = timer.running ? '일시정지' : (timer.remainingMs <= 0 ? '다시 시작' : '시작');
  }

  function timerTick() {
    var left = timer.endAt - Date.now();
    if (left <= 0) {
      timer.remainingMs = 0;
      finishTimer();
      return;
    }
    timer.remainingMs = left;
    renderTimer();
  }

  function startTimer() {
    if (timer.running) {
      timer.remainingMs = Math.max(0, timer.endAt - Date.now());
      timer.running = false;
      clearInterval(timer.interval);
      renderTimer();
      return;
    }
    if (timer.remainingMs <= 0 || timer.finished) {
      timer.remainingMs = timer.totalMs;
      timer.finished = false;
    }
    timer.running = true;
    timer.endAt = Date.now() + timer.remainingMs;
    clearInterval(timer.interval);
    timer.interval = setInterval(timerTick, 200);
    chimeSoft();
    renderTimer();
  }

  function chimeSoft() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.value = 880;
      var t = audioCtx.currentTime;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(t);
      o.stop(t + 0.22);
    } catch (e) { /* ignore */ }
  }

  function finishTimer() {
    timer.running = false;
    timer.finished = true;
    clearInterval(timer.interval);
    renderTimer();
    var dial = document.querySelector('.timer-dial');
    dial.classList.remove('finished');
    void dial.offsetWidth;
    dial.classList.add('finished');

    chime();
    confetti(46);
    var r = dial.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, 12);
    toast('집중 완료! 정말 잘했어요 🎉');
  }

  function resetTimer() {
    clearInterval(timer.interval);
    timer.running = false;
    timer.finished = false;
    timer.totalMs = timer.minutes * 60 * 1000;
    timer.remainingMs = timer.totalMs;
    renderTimer();
  }

  function setTimerMinutes(min) {
    timer.minutes = min;
    document.querySelectorAll('.preset').forEach(function (b) {
      b.classList.toggle('is-active', Number(b.dataset.min) === min);
    });
    resetTimer();
  }

  function renderTimerLabels() {
    var wrap = $('timerLabels');
    wrap.textContent = '';
    TIMER_LABELS.forEach(function (lbl) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'label-chip' + (timer.label === lbl ? ' is-active' : '');
      b.textContent = lbl;
      b.dataset.label = lbl;
      wrap.appendChild(b);
    });
  }

  /* ---------------- parent ---------------- */
  var unlocked = false;
  var pinBuffer = '';

  function renderPin() {
    var dots = $('pinDots').children;
    for (var i = 0; i < dots.length; i++) {
      dots[i].classList.toggle('on', i < pinBuffer.length);
    }
  }

  function tryPin() {
    if (pinBuffer.length < 4) {
      $('pinMsg').textContent = '숫자 4자리를 눌러 주세요.';
      return;
    }
    if (pinBuffer === state.pin) {
      unlocked = true;
      pinBuffer = '';
      renderPin();
      $('pinMsg').textContent = '\u00A0';
      $('lockCard').hidden = true;
      $('parentPanel').hidden = false;
      renderParent();
      toast('부모님 모드로 들어왔어요.');
    } else {
      pinBuffer = '';
      renderPin();
      $('pinMsg').textContent = 'PIN이 맞지 않아요. 다시 눌러 주세요.';
      var dots = $('pinDots');
      dots.classList.remove('shake');
      void dots.offsetWidth;
      dots.classList.add('shake');
    }
  }

  function lockParent() {
    unlocked = false;
    pinBuffer = '';
    renderPin();
    $('parentPanel').hidden = true;
    $('lockCard').hidden = false;
    $('pinMsg').textContent = '\u00A0';
    toast('부모님 모드를 잠갔어요.');
  }

  function saveWonPerStar() {
    var raw = Math.floor(Number($('wonPerStarInput').value));
    if (!raw || raw < MIN_WON_PER_STAR || raw > MAX_WON_PER_STAR) {
      toast('별 1개당 ' + wonText(MIN_WON_PER_STAR) + ' ~ ' + wonText(MAX_WON_PER_STAR) + ' 사이로 정해 주세요.');
      return;
    }
    if (raw === state.wonPerStar) {
      toast('이미 별 1개 = ' + wonText(raw) + '이에요.');
      return;
    }

    // 이미 모은 용돈은 그대로 두고, 앞으로 모으는 별부터 새 단가로 계산해요.
    var kept = wonBalance();
    state.wonPerStar = raw;
    save();
    renderAll();
    toast('별 1개 = ' + wonText(raw) + '으로 바꿨어요.' + (kept > 0 ? ' 모은 용돈 ' + wonText(kept) + '은 그대로예요.' : ''));
  }

  // 부모님이 별·용돈을 직접 주거나 뺄 때 — 사유를 적으면 그대로 내역에 남아요.
  function grantStars(v) {
    if (!v) return;
    var el = $('grantReason');
    var reason = el ? el.value.trim().slice(0, 30) : '';
    addLog(v, 'manual', todayKey(), '', reason || '부모님 지급', v * state.wonPerStar, state.wonPerStar, 0);
    if (el) el.value = '';
    save();
    renderBalance();
    renderWallet();
    renderParent();
    var money = wonText(Math.abs(v) * state.wonPerStar);
    toast((v > 0 ? '별 ' + v + '개(' + money + ')를 주었어요.' : '별 ' + Math.abs(v) + '개(' + money + ')를 뺐어요.') +
      (reason ? ' 사유: ' + reason : ''));
  }

  function fieldRow(opts) {
    // opts: {emoji, label, num, onSave, onDelete, numLabel}
    var row = document.createElement('div');
    row.className = 'edit-row';

    var e = document.createElement('input');
    e.className = 'in in-emoji';
    e.type = 'text';
    e.maxLength = 4;
    e.value = opts.emoji;
    e.setAttribute('aria-label', '이모지');

    var l = document.createElement('input');
    l.className = 'in';
    l.type = 'text';
    l.maxLength = 40;
    l.value = opts.label;
    l.setAttribute('aria-label', '내용');

    var n = document.createElement('input');
    n.className = 'in in-num';
    n.type = 'number';
    n.min = '1';
    n.max = opts.numMax || '99';
    n.value = opts.num;
    n.setAttribute('aria-label', opts.numLabel);
    if (typeof opts.onNum === 'function') opts.onNum(n);

    var s = document.createElement('button');
    s.type = 'button';
    s.className = 'btn btn-primary btn-sm';
    s.textContent = '저장';
    s.addEventListener('click', function () {
      opts.onSave(e.value.trim(), l.value.trim(), n.value);
    });

    var d = document.createElement('button');
    d.type = 'button';
    d.className = 'btn btn-ghost btn-sm';
    d.textContent = '삭제';
    d.addEventListener('click', opts.onDelete);

    row.appendChild(e);
    row.appendChild(l);
    row.appendChild(n);
    row.appendChild(s);
    row.appendChild(d);
    return row;
  }

  function projectEditRow(p) {
    var block = document.createElement('div');
    block.className = 'edit-block project-edit';
    block.dataset.id = p.id;

    // 1줄: 이모지 · 목표 이름
    var row1 = document.createElement('div');
    row1.className = 'edit-row';

    var e = document.createElement('input');
    e.className = 'in in-emoji';
    e.type = 'text';
    e.maxLength = 4;
    e.value = p.emoji;
    e.setAttribute('aria-label', '프로젝트 이모지');

    var l = document.createElement('input');
    l.className = 'in';
    l.type = 'text';
    l.maxLength = 40;
    l.value = p.label;
    l.setAttribute('aria-label', '프로젝트 목표 이름');

    row1.appendChild(e);
    row1.appendChild(l);

    // 2줄: 보상 별 · 목표 단계 · 저장 · 삭제
    var row2 = document.createElement('div');
    row2.className = 'edit-row p-edit-row';

    var sLbl = document.createElement('span');
    sLbl.className = 'p-edit-lbl';
    sLbl.textContent = '보상';

    var s = document.createElement('input');
    s.className = 'in in-num';
    s.type = 'number';
    s.min = String(MIN_PROJECT_STARS);
    s.max = String(MAX_PROJECT_STARS);
    s.step = '1';
    s.value = p.stars;
    s.setAttribute('aria-label', '보상 별 개수');

    var sUnit = document.createElement('span');
    sUnit.className = 'p-edit-lbl';
    sUnit.textContent = '⭐';

    var tLbl = document.createElement('span');
    tLbl.className = 'p-edit-lbl';
    tLbl.textContent = '목표';

    var t = document.createElement('input');
    t.className = 'in in-num';
    t.type = 'number';
    t.min = String(MIN_PROJECT_TARGET);
    t.max = String(MAX_PROJECT_TARGET);
    t.step = '1';
    t.value = p.target;
    t.setAttribute('aria-label', '목표 단계 수');

    var tUnit = document.createElement('span');
    tUnit.className = 'p-edit-lbl';
    tUnit.textContent = '단계';

    var saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-primary btn-sm';
    saveBtn.textContent = '저장';

    var delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-ghost btn-sm';
    delBtn.textContent = '삭제';

    row2.appendChild(sLbl);
    row2.appendChild(s);
    row2.appendChild(sUnit);
    row2.appendChild(tLbl);
    row2.appendChild(t);
    row2.appendChild(tUnit);
    row2.appendChild(saveBtn);
    row2.appendChild(delBtn);

    // 3줄: 누적 완료 횟수 (부모님이 직접 확인·수정) + 단위
    var rowCnt = document.createElement('div');
    rowCnt.className = 'edit-row p-count-row';

    var cLbl = document.createElement('span');
    cLbl.className = 'p-edit-lbl';
    cLbl.textContent = '🏆 누적 완료';

    var cMinus = document.createElement('button');
    cMinus.type = 'button';
    cMinus.className = 'p-cnt-step';
    cMinus.textContent = '−';
    cMinus.setAttribute('aria-label', p.label + ' 누적 완료 1회 줄이기');

    var cInput = document.createElement('input');
    cInput.className = 'in in-num p-cnt-input';
    cInput.type = 'number';
    cInput.min = '0';
    cInput.max = '9999';
    cInput.step = '1';
    cInput.value = String(projectCount(p));
    cInput.setAttribute('aria-label', '누적 완료 횟수');

    var cPlus = document.createElement('button');
    cPlus.type = 'button';
    cPlus.className = 'p-cnt-step';
    cPlus.textContent = '+';
    cPlus.setAttribute('aria-label', p.label + ' 누적 완료 1회 늘리기');

    var cUnitTxt = document.createElement('span');
    cUnitTxt.className = 'p-edit-lbl';
    cUnitTxt.textContent = '회';

    var uInput = document.createElement('input');
    uInput.className = 'in in-unit p-unit-input';
    uInput.type = 'text';
    uInput.maxLength = 6;
    uInput.value = p.unit || '';
    uInput.placeholder = '단위(' + (projectUnit(p) || '회') + ')';
    uInput.setAttribute('aria-label', '누적 단위 (예: 권)');

    rowCnt.appendChild(cLbl);
    rowCnt.appendChild(cMinus);
    rowCnt.appendChild(cInput);
    rowCnt.appendChild(cPlus);
    rowCnt.appendChild(cUnitTxt);
    rowCnt.appendChild(uInput);

    // 4줄: 지금 상태 + 부모님용 완료/취소 버튼
    var row3 = document.createElement('div');
    row3.className = 'edit-row p-status-row';

    var done = isProjectDone(p);
    var status = document.createElement('span');
    status.className = 'p-edit-status';
    status.textContent = (done ? '✅ 완료' : '진행 ' + p.progress + ' / ' + p.target + (projectUnit(p) || '')) +
      ' · ' + projectCountLabel(p);
    row3.appendChild(status);

    // 누적 완료 횟수·단위를 바로 저장 (부모님이 이미 푼 권수를 맞출 수 있어요)
    var applyCount = function (next) {
      var n = clamp(parseInt(next, 10) || 0, 0, 9999);
      p.completedCount = n;
      p.unit = String(uInput.value || '').trim().slice(0, 6);
      cInput.value = String(n);
      uInput.placeholder = '단위(' + (projectUnit(p) || '회') + ')';
      save();
      refreshProjectViews(true);
      status.textContent = (isProjectDone(p) ? '✅ 완료' : '진행 ' + p.progress + ' / ' + p.target + (projectUnit(p) || '')) +
        ' · ' + projectCountLabel(p);
      var bo = $('backupOut');
      if (bo) bo.value = makeBackupCode();
      var u = projectUnit(p) || '회';
      var lastCode = u.charCodeAt(u.length - 1);
      var particle = (lastCode >= 0xAC00 && lastCode <= 0xD7A3 && (lastCode - 0xAC00) % 28 === 0) ? '로' : '으로';
      toast('🏆 누적 완료를 ' + n + u + particle + ' 저장했어요.');
    };
    cMinus.addEventListener('click', function () { applyCount(projectCount(p) - 1); });
    cPlus.addEventListener('click', function () { applyCount(projectCount(p) + 1); });
    cInput.addEventListener('change', function () {
      var n = parseInt(cInput.value, 10);
      if (isNaN(n) || n < 0) n = projectCount(p);
      applyCount(n);
    });
    uInput.addEventListener('change', function () { applyCount(projectCount(p)); });

    if (done) {
      var undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'btn btn-ghost btn-sm';
      undoBtn.textContent = '완료 취소';
      undoBtn.addEventListener('click', function () { onProjectUndo(p.id); });
      row3.appendChild(undoBtn);
    } else {
      var nowBtn = document.createElement('button');
      nowBtn.type = 'button';
      nowBtn.className = 'btn btn-soft btn-sm';
      nowBtn.textContent = '지금 완료 (⭐' + p.stars + ' 주기)';
      nowBtn.addEventListener('click', function () {
        confirmDialog({
          title: '지금 완료로 별을 줄까요?',
          body: '“' + p.label + '”\n별 ' + p.stars + '개와 용돈 ' + wonText(projectWon(p)) + '이 적립돼요.' +
            (p.target > 1 ? '\n(진행도 ' + p.progress + ' / ' + p.target + ' → ' + p.target + ' / ' + p.target + ')' : ''),
          okText: '완료하고 주기'
        }).then(function (ok) {
          if (!ok) return;
          if (!finishProject(p.id)) return;
          toast(p.emoji + ' ' + p.label + ' 완료! +' + p.stars + '⭐ (+' + wonText(projectWon(p)) + ')');
        });
      });
      row3.appendChild(nowBtn);
    }

    saveBtn.addEventListener('click', function () {
      var label = l.value.trim();
      if (!label) { toast('목표 이름을 적어 주세요.'); return; }
      var stars = parseInt(s.value, 10);
      if (!(stars > 0)) { toast('보상 별을 1개 이상으로 적어 주세요.'); return; }
      var target = parseInt(t.value, 10);
      if (!(target > 0)) { toast('목표 단계를 1 이상으로 적어 주세요.'); return; }

      var wasDone = isProjectDone(p);
      p.emoji = e.value.trim() || '🎯';
      p.label = label.slice(0, 40);
      p.stars = clamp(stars, MIN_PROJECT_STARS, MAX_PROJECT_STARS);
      p.target = clamp(target, MIN_PROJECT_TARGET, MAX_PROJECT_TARGET);
      // 목표 단계를 줄여도 이미 받은 별을 두 번 주지 않도록, 아직 완료 전이면 한 칸 모자라게 맞춰요.
      p.progress = wasDone ? p.target : clamp(parseInt(p.progress, 10) || 0, 0, Math.max(0, p.target - 1));
      save();
      renderParent();
      renderToday();
      renderWallet();
      toast('프로젝트 목표를 저장했어요.');
    });

    delBtn.addEventListener('click', function () {
      confirmDialog({
        title: '이 프로젝트 목표를 지울까요?',
        body: '“' + p.label + '”\n이미 받은 별·용돈과 지갑 내역은 그대로 남아요.',
        okText: '지우기', danger: true
      }).then(function (ok) {
        if (!ok) return;
        state.projects = state.projects.filter(function (x) { return x.id !== p.id; });
        save();
        renderParent();
        renderToday();
        renderWallet();
        toast('프로젝트 목표를 지웠어요.');
      });
    });

    block.appendChild(row1);
    block.appendChild(row2);
    block.appendChild(rowCnt);
    block.appendChild(row3);
    return block;
  }

  /* ---------------- 부모님: 날짜별 미션 활성화/비활성화 ---------------- */
  var dayToggleKey = '';
  function toggleDateKey() { return dayToggleKey || todayKey(); }

  function dayRelLabel(k) {
    var d = parseKey(k);
    var base = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DOW[d.getDay()] + ')';
    var now = new Date();
    if (k === todayKey()) return '오늘 · ' + base;
    if (k === keyOf(addDays(now, 1))) return '내일 · ' + base;
    if (k === keyOf(addDays(now, -1))) return '어제 · ' + base;
    return base;
  }

  function renderDayToggle() {
    var list = $('dayToggleList');
    if (!list) return;
    var k = toggleDateKey();
    var today = todayKey();
    var input = $('dayToggleDate');
    if (input) input.value = k;
    var rel = $('dayToggleRel');
    if (rel) rel.textContent = dayRelLabel(k);

    var offCount = offCountOf(k);
    var badge = $('dayToggleBadge');
    if (badge) {
      badge.hidden = offCount <= 0;
      badge.textContent = offCount + '개 쉼';
    }

    list.textContent = '';
    if (!state.missions.length) {
      var empty = document.createElement('p');
      empty.className = 'muted small';
      empty.textContent = '미션이 없어요. 위의 오늘의 미션 관리에서 먼저 추가해 주세요.';
      list.appendChild(empty);
    }

    state.missions.forEach(function (m) {
      var on = !isOff(k, m.id);
      var done = countOf(k, m.id) > 0;

      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'dt-row' + (on ? '' : ' is-off');
      row.setAttribute('role', 'switch');
      row.setAttribute('aria-checked', on ? 'true' : 'false');
      row.setAttribute('data-toggle-mission', m.id);
      row.setAttribute('aria-label', m.label + ' ' + (on ? '켜짐' : '꺼짐') + ' — 눌러서 바꾸기');

      var emoji = document.createElement('span');
      emoji.className = 'dt-emoji';
      emoji.textContent = m.emoji;

      var label = document.createElement('span');
      label.className = 'dt-label';
      label.textContent = m.label;

      row.appendChild(emoji);
      row.appendChild(label);

      if (done) {
        var chip = document.createElement('span');
        chip.className = 'dt-done';
        chip.textContent = '✓ 완료';
        row.appendChild(chip);
      }

      var stateTxt = document.createElement('span');
      stateTxt.className = 'dt-state';
      stateTxt.textContent = on ? '켜짐' : '꺼짐';
      row.appendChild(stateTxt);

      var sw = document.createElement('span');
      sw.className = 'switch';
      sw.setAttribute('aria-hidden', 'true');
      sw.appendChild(document.createElement('i'));
      row.appendChild(sw);

      list.appendChild(row);
    });

    var allOff = $('dayToggleAllOff');
    if (allOff) allOff.disabled = !state.missions.length || offCount >= state.missions.length;
    var allOn = $('dayToggleAllOn');
    if (allOn) allOn.disabled = offCount <= 0;
  }

  function afterDayToggleChange() {
    save();
    renderToday();
    renderWeek();
    renderBalance();
    renderDayToggle();
    var bo = $('backupOut');
    if (bo && unlocked) bo.value = makeBackupCode();
  }

  function setMissionActive(k, id, on) {
    var m = findMission(id);
    if (!m) return;
    if (!isOff(k, id) === on) return;
    if (on) {
      if (state.offDays[k]) {
        delete state.offDays[k][id];
        if (!Object.keys(state.offDays[k]).length) delete state.offDays[k];
      }
    } else {
      if (!state.offDays[k]) state.offDays[k] = {};
      state.offDays[k][id] = true;
    }
    // 오늘이면 진행률·모두 완료 보너스를 새 분모에 맞춰 계산해요. (지난 날의 별·완료 기록은 건드리지 않아요)
    if (k === todayKey()) syncPerfect(k);
    afterDayToggleChange();
    toast(m.emoji + ' ' + m.label + ' · ' + (k === todayKey() ? '오늘' : dayRelLabel(k)) + (on ? ' 켜짐' : ' 꺼짐'));
  }

  function setAllMissionsActive(k, on) {
    if (on) {
      delete state.offDays[k];
    } else {
      if (!state.missions.length) return;
      state.offDays[k] = {};
      state.missions.forEach(function (m) { state.offDays[k][m.id] = true; });
    }
    if (k === todayKey()) syncPerfect(k);
    afterDayToggleChange();
    toast(on ? '기본대로 모든 미션을 켰어요.' : ((k === todayKey() ? '오늘' : dayRelLabel(k)) + '은 모두 쉬는 날로 했어요 🌙'));
  }

  function renderParent() {
    renderBalance();

    var mBox = $('missionEditor');
    mBox.textContent = '';
    state.missions.forEach(function (m) {
      mBox.appendChild(fieldRow({
        emoji: m.emoji, label: m.label, num: m.stars, numMax: '9', numLabel: '별 개수',
        onSave: function (emoji, label, stars) {
          if (!label) { toast('미션 내용을 적어 주세요.'); return; }
          m.emoji = emoji || '✨';
          m.label = label.slice(0, 40);
          m.stars = clamp(parseInt(stars, 10) || 1, 1, 9);
          save();
          renderParent();
          renderToday();
          renderWallet();
          toast('미션을 저장했어요.');
        },
        onDelete: function () {
          confirmDialog({
            title: '이 미션을 지울까요?',
            body: '“' + m.label + '”\n지우면 오늘 체크한 기록도 함께 사라져요.',
            okText: '지우기', danger: true
          }).then(function (ok) {
            if (!ok) return;
            state.missions = state.missions.filter(function (x) { return x.id !== m.id; });
            Object.keys(state.days).forEach(function (k) {
              if (state.days[k].done) delete state.days[k].done[m.id];
            });
            syncPerfect(todayKey());
            save();
            renderParent();
            renderToday();
            renderWeek();
            renderWallet();
            toast('미션을 지웠어요.');
          });
        }
      }));
    });
    if (!state.missions.length) {
      var empty = document.createElement('p');
      empty.className = 'muted small';
      empty.textContent = '미션이 없어요. 아래에서 추가해 주세요.';
      mBox.appendChild(empty);
    }

    var pBox = $('projectEditor');
    if (pBox) {
      pBox.textContent = '';
      state.projects.forEach(function (p) {
        pBox.appendChild(projectEditRow(p));
      });
      if (!state.projects.length) {
        var pempty = document.createElement('p');
        pempty.className = 'muted small';
        pempty.textContent = '프로젝트 목표가 없어요. 아래에서 추가해 주세요.';
        pBox.appendChild(pempty);
      }
    }

    var rBox = $('rewardEditor');
    rBox.textContent = '';
    state.rewards.forEach(function (r) {
      var block = document.createElement('div');
      block.className = 'edit-block';

      var note = document.createElement('p');
      note.className = 'edit-note';

      block.appendChild(fieldRow({
        emoji: r.emoji, label: r.label, num: r.won, numMax: String(MAX_REWARD_WON), numLabel: '가격(원)',
        onNum: function (input) {
          var upd = function () {
            var v = clamp(parseInt(input.value, 10) || 0, 0, MAX_REWARD_WON);
            note.textContent = v > 0 ? '지금 단가로 ⭐ ' + starsAtRate(v) + '개 값이에요.' : '가격을 1원 이상으로 적어 주세요.';
          };
          input.addEventListener('input', upd);
          upd();
        },
        onSave: function (emoji, label, won) {
          if (!label) { toast('소원 보상 내용을 적어 주세요.'); return; }
          var v = parseInt(won, 10);
          if (!(v > 0)) { toast('가격을 1원 이상으로 적어 주세요.'); return; }
          r.emoji = emoji || '🎁';
          r.label = label.slice(0, 30);
          r.won = clamp(v, MIN_REWARD_WON, MAX_REWARD_WON);
          save();
          renderParent();
          renderWallet();
          toast('소원 보상을 저장했어요. (' + wonText(r.won) + ')');
        },
        onDelete: function () {
          confirmDialog({
            title: '이 소원 보상을 지울까요?',
            body: '“' + r.label + '”',
            okText: '지우기', danger: true
          }).then(function (ok) {
            if (!ok) return;
            state.rewards = state.rewards.filter(function (x) { return x.id !== r.id; });
            save();
            renderParent();
            renderWallet();
            toast('소원 보상을 지웠어요.');
          });
        }
      }));
      block.appendChild(note);
      rBox.appendChild(block);
    });
    if (!state.rewards.length) {
      var rempty = document.createElement('p');
      rempty.className = 'muted small';
      rempty.textContent = '소원 보상이 없어요. 아래에서 추가해 주세요.';
      rBox.appendChild(rempty);
    }

    $('wonPerStarInput').value = state.wonPerStar;
    var wishNote = $('newWishNote');
    if (wishNote) {
      var nv = parseInt($('newRewardCost').value, 10) || 0;
      wishNote.textContent = nv > 0 ? '지금 단가로 ⭐ ' + starsAtRate(nv) + '개 값이에요.' : '가격을 원(₩)으로 적어 주세요.';
    }

    renderCharSlots();
    renderDayToggle();
    $('backupOut').value = makeBackupCode();
    setSyncStatus(sync.status === 'off' ? 'connecting' : sync.status);
  }

  function makeBackupCode() {
    var payload = {
      v: 2,
      createdAt: state.createdAt,
      missions: state.missions,
      rewards: state.rewards,
      projects: state.projects,
      days: state.days,
      offDays: state.offDays,
      log: state.log,
      pin: state.pin,
      wonPerStar: state.wonPerStar,
      wonBalance: wonBalance()
    };
    var json = JSON.stringify(payload);
    var b64;
    try {
      b64 = btoa(unescape(encodeURIComponent(json)));
    } catch (e) {
      b64 = btoa(json);
    }
    return 'PLANNER1.' + b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function readBackupCode(code) {
    var s = String(code || '').trim();
    if (s.indexOf('PLANNER1.') === 0) s = s.slice('PLANNER1.'.length);
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var json;
    try {
      json = decodeURIComponent(escape(atob(s)));
    } catch (e) {
      try { json = atob(s); } catch (e2) { return null; }
    }
    try { return JSON.parse(json); } catch (e) { return null; }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('백업 코드를 복사했어요. 다른 기기에 붙여넣으세요!');
      }).catch(function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }
  function fallbackCopy(text) {
    var ta = $('backupOut');
    ta.focus();
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    if (ok) toast('백업 코드를 복사했어요.');
    else toast('코드를 길게 눌러 직접 복사해 주세요.');
  }

  /* ---------------- views ---------------- */
  function showView(name) {
    document.querySelectorAll('.view').forEach(function (v) {
      var on = v.id === 'view-' + name;
      v.hidden = !on;
      v.classList.toggle('is-active', on);
    });
    document.querySelectorAll('.tab').forEach(function (t) {
      var on = t.dataset.view === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    if (name === 'today') renderToday();
    if (name === 'week') renderWeek();
    if (name === 'timer') renderTimer();
    if (name === 'wallet') renderWallet();
    if (name === 'parent') {
      if (unlocked) { $('lockCard').hidden = true; $('parentPanel').hidden = false; renderParent(); }
      else { $('lockCard').hidden = false; $('parentPanel').hidden = true; renderPin(); }
    }
    renderBalance();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderAll() {
    renderHeader();
    renderToday();
    renderWeek();
    renderTimer();
    renderWallet();
    if (unlocked) renderParent();
  }

  /* ---------------- events ---------------- */
  function bind() {
    document.querySelectorAll('.tab').forEach(function (t) {
      t.addEventListener('click', function () { showView(t.dataset.view); });
    });

    $('missionList').addEventListener('click', function (ev) {
      var add = ev.target.closest('.m-add');
      if (add) { addExtra(add.dataset.add); return; }
      var sub = ev.target.closest('.m-sub');
      if (sub) { removeExtra(sub.dataset.sub); return; }
      var btn = ev.target.closest('.mission');
      if (!btn) return;
      toggleMission(btn.dataset.id);
    });

    $('projectList').addEventListener('click', function (ev) {
      var done = ev.target.closest('[data-pdone]');
      if (done) { onProjectDone(done.dataset.pdone); return; }
      var add = ev.target.closest('[data-padd]');
      if (add) { onProjectStep(add.dataset.padd, 1); return; }
      var sub = ev.target.closest('[data-psub]');
      if (sub) { if (!sub.disabled) onProjectStep(sub.dataset.psub, -1); return; }
      var redo = ev.target.closest('[data-predo]');
      if (redo) { onProjectRedo(redo.dataset.predo); return; }
      var undo = ev.target.closest('[data-pundo]');
      if (undo) { onProjectUndo(undo.dataset.pundo); return; }
    });

    $('periodSeg').addEventListener('click', function (ev) {
      var b = ev.target.closest('.seg-btn');
      if (!b) return;
      setPeriod(b.dataset.period);
    });
    $('monthPrev').addEventListener('click', function () {
      if ($('monthPrev').disabled) return;
      var m = monthCursor.m - 1, y = monthCursor.y;
      if (m < 0) { m = 11; y--; }
      monthCursor = { y: y, m: m };
      selectedDay = '';
      renderMonth();
    });
    $('monthNext').addEventListener('click', function () {
      if ($('monthNext').disabled) return;
      var m = monthCursor.m + 1, y = monthCursor.y;
      if (m > 11) { m = 0; y++; }
      monthCursor = { y: y, m: m };
      selectedDay = '';
      renderMonth();
    });
    $('calGrid').addEventListener('click', function (ev) {
      var cell = ev.target.closest('.cal-cell');
      if (!cell) return;
      selectedDay = cell.dataset.day;
      renderMonth();
    });
    $('yearPrev').addEventListener('click', function () {
      if ($('yearPrev').disabled) return;
      yearCursor--;
      renderYear();
    });
    $('yearNext').addEventListener('click', function () {
      if ($('yearNext').disabled) return;
      yearCursor++;
      renderYear();
    });
    $('yearList').addEventListener('click', function (ev) {
      var row = ev.target.closest('.ym-row');
      if (!row) return;
      monthCursor = { y: yearCursor, m: parseInt(row.dataset.month, 10) || 0 };
      selectedDay = '';
      setPeriod('month');
    });

    $('weekPrev').addEventListener('click', function () {
      if (weekOffset <= -12) return;
      weekOffset--;
      renderWeek();
    });
    $('weekNext').addEventListener('click', function () {
      if (weekOffset >= 0) return;
      weekOffset++;
      renderWeek();
    });

    $('wishGrid').addEventListener('click', function (ev) {
      var btn = ev.target.closest('.w-btn');
      if (!btn || btn.disabled) return;
      redeemReward(btn.dataset.id);
    });

    $('settleQuick').addEventListener('click', function (ev) {
      var b = ev.target.closest('.quick-amt');
      if (!b) return;
      $('settleAmount').value = b.dataset.amount;
      updateSettlePreview();
    });
    $('settleAmount').addEventListener('input', updateSettlePreview);
    $('settleBtn').addEventListener('click', doSettle);

    $('saveWonPerStar').addEventListener('click', saveWonPerStar);
    $('newRewardCost').addEventListener('input', function () {
      var v = parseInt($('newRewardCost').value, 10) || 0;
      var note = $('newWishNote');
      if (note) note.textContent = v > 0 ? '지금 단가로 ⭐ ' + starsAtRate(v) + '개 값이에요.' : '가격을 원(₩)으로 적어 주세요.';
    });

    $('timerLabels').addEventListener('click', function (ev) {
      var b = ev.target.closest('.label-chip');
      if (!b) return;
      timer.label = b.dataset.label;
      renderTimerLabels();
      renderTimer();
    });

    document.querySelectorAll('.preset').forEach(function (p) {
      p.addEventListener('click', function () { setTimerMinutes(Number(p.dataset.min)); });
    });
    $('timerStart').addEventListener('click', startTimer);
    $('timerReset').addEventListener('click', resetTimer);

    $('keypad').addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (!b) return;
      var key = b.dataset.key;
      if (key === 'back') {
        pinBuffer = pinBuffer.slice(0, -1);
        renderPin();
        $('pinMsg').textContent = '\u00A0';
        return;
      }
      if (key === 'ok') { tryPin(); return; }
      if (!/^\d$/.test(key)) return;
      if (pinBuffer.length >= 4) return;
      pinBuffer += key;
      renderPin();
      $('pinMsg').textContent = '\u00A0';
      if (pinBuffer.length === 4) setTimeout(tryPin, 120);
    });

    $('lockNow').addEventListener('click', lockParent);

    // --- 날짜별 미션 활성화/비활성화 ---
    $('dayTogglePrev').addEventListener('click', function () {
      dayToggleKey = keyOf(addDays(parseKey(toggleDateKey()), -1));
      renderDayToggle();
    });
    $('dayToggleNext').addEventListener('click', function () {
      dayToggleKey = keyOf(addDays(parseKey(toggleDateKey()), 1));
      renderDayToggle();
    });
    $('dayToggleToday').addEventListener('click', function () {
      dayToggleKey = todayKey();
      renderDayToggle();
    });
    $('dayToggleDate').addEventListener('change', function () {
      var v = $('dayToggleDate').value;
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) dayToggleKey = v;
      else dayToggleKey = todayKey();
      renderDayToggle();
    });
    $('dayToggleList').addEventListener('click', function (ev) {
      var row = ev.target.closest('[data-toggle-mission]');
      if (!row) return;
      var on = row.getAttribute('aria-checked') === 'true';
      setMissionActive(toggleDateKey(), row.getAttribute('data-toggle-mission'), !on);
    });
    $('dayToggleAllOff').addEventListener('click', function () {
      if (this.disabled) return;
      setAllMissionsActive(toggleDateKey(), false);
    });
    $('dayToggleAllOn').addEventListener('click', function () {
      if (this.disabled) return;
      setAllMissionsActive(toggleDateKey(), true);
    });

    var charSlotsBox = $('charSlots');
    if (charSlotsBox) {
      charSlotsBox.addEventListener('click', function (ev) {
        var pick = ev.target.closest('[data-char-pick]');
        if (pick) {
          var slotId = pick.getAttribute('data-char-pick');
          var input = charSlotsBox.querySelector('[data-char-file="' + slotId + '"]');
          if (input) { input.value = ''; input.click(); }
          return;
        }
        var dflt = ev.target.closest('[data-char-default]');
        if (dflt) { if (!dflt.disabled) setCharState(dflt.getAttribute('data-char-default'), 'default'); return; }
        var hide = ev.target.closest('[data-char-hide]');
        if (hide) { if (!hide.disabled) setCharState(hide.getAttribute('data-char-hide'), 'hidden'); return; }
      });
      charSlotsBox.addEventListener('change', function (ev) {
        var input = ev.target && ev.target.closest ? ev.target.closest('[data-char-file]') : null;
        if (!input) return;
        var slotId = input.getAttribute('data-char-file');
        var file = input.files && input.files[0];
        input.value = '';
        if (file) handleCharFile(slotId, file);
      });
    }

    $('addMission').addEventListener('click', function () {
      var label = $('newMissionLabel').value.trim();
      if (!label) { toast('미션 내용을 적어 주세요.'); $('newMissionLabel').focus(); return; }
      var emoji = $('newMissionEmoji').value.trim() || '✨';
      var stars = clamp(parseInt($('newMissionStars').value, 10) || 1, 1, 9);
      state.missions.push({ id: 'm' + uid(), emoji: emoji, label: label.slice(0, 40), stars: stars });
      var k = todayKey();
      if (state.days[k]) state.days[k].total = state.missions.length;
      syncPerfect(k);
      save();
      $('newMissionLabel').value = '';
      $('newMissionEmoji').value = '✨';
      $('newMissionStars').value = '1';
      renderParent();
      renderToday();
      renderWeek();
      toast('미션을 추가했어요.');
    });

    $('addProject').addEventListener('click', function () {
      var label = $('newProjectLabel').value.trim();
      if (!label) { toast('목표 이름을 적어 주세요.'); $('newProjectLabel').focus(); return; }
      var stars = parseInt($('newProjectStars').value, 10);
      if (!(stars > 0)) { toast('보상 별을 1개 이상으로 적어 주세요.'); $('newProjectStars').focus(); return; }
      var target = parseInt($('newProjectTarget').value, 10);
      if (!(target > 0)) { toast('목표 단계를 1 이상으로 적어 주세요.'); $('newProjectTarget').focus(); return; }
      state.projects.push({
        id: 'p' + uid(),
        emoji: $('newProjectEmoji').value.trim() || '🎯',
        label: label.slice(0, 40),
        stars: clamp(stars, MIN_PROJECT_STARS, MAX_PROJECT_STARS),
        target: clamp(target, MIN_PROJECT_TARGET, MAX_PROJECT_TARGET),
        progress: 0,
        completedCount: 0,
        unit: '',
        lastCompletedAt: ''
      });
      save();
      $('newProjectLabel').value = '';
      $('newProjectEmoji').value = '🎯';
      $('newProjectStars').value = '5';
      $('newProjectTarget').value = '1';
      renderParent();
      renderToday();
      toast('프로젝트 목표를 추가했어요.');
    });

    $('addReward').addEventListener('click', function () {
      var label = $('newRewardLabel').value.trim();
      if (!label) { toast('소원 보상 내용을 적어 주세요.'); $('newRewardLabel').focus(); return; }
      var emoji = $('newRewardEmoji').value.trim() || '🎁';
      var won = parseInt($('newRewardCost').value, 10);
      if (!(won > 0)) { toast('가격을 1원 이상으로 적어 주세요.'); $('newRewardCost').focus(); return; }
      state.rewards.push({ id: 'r' + uid(), emoji: emoji, label: label.slice(0, 30), won: clamp(won, MIN_REWARD_WON, MAX_REWARD_WON) });
      save();
      $('newRewardLabel').value = '';
      $('newRewardEmoji').value = '🎁';
      $('newRewardCost').value = '300';
      renderParent();
      renderWallet();
      toast('소원 보상을 추가했어요.');
    });

    document.querySelectorAll('[data-grant]').forEach(function (b) {
      b.addEventListener('click', function () {
        grantStars(parseInt(b.dataset.grant, 10) || 0);
      });
    });

    $('grantCustom').addEventListener('click', function () {
      var v = parseInt($('customGrant').value, 10);
      if (!v) { toast('지급할 별 개수를 적어 주세요.'); return; }
      $('customGrant').value = '';
      grantStars(v);
    });

    $('resetToday').addEventListener('click', function () {
      confirmDialog({
        title: '오늘 기록을 지울까요?',
        body: '오늘 체크한 미션과 오늘 받은 별·용돈이 모두 사라져요.',
        okText: '오늘 기록 지우기', danger: true
      }).then(function (ok) {
        if (!ok) return;
        var k = todayKey();
        delete state.days[k];
        state.log = state.log.filter(function (e) { return e.date !== k; });
        save();
        renderAll();
        toast('오늘 기록을 지웠어요.');
      });
    });

    $('resetStars').addEventListener('click', function () {
      confirmDialog({
        title: '별·용돈 기록을 모두 지울까요?',
        body: '지금까지 모은 별과 용돈, 정산·보상 내역이 사라져요. (미션과 소원 보상 목록은 그대로예요.)',
        okText: '별·용돈 기록 지우기', danger: true
      }).then(function (ok) {
        if (!ok) return;
        state.log = [];
        Object.keys(state.days).forEach(function (k) { state.days[k].perfect = false; });
        save();
        renderAll();
        toast('별 기록을 지웠어요.');
      });
    });

    $('resetAll').addEventListener('click', function () {
      confirmDialog({
        title: '처음 상태로 되돌릴까요?',
        body: '미션·소원 보상 목록과 모든 기록이 기본값으로 돌아가요.',
        okText: '되돌리기', danger: true
      }).then(function (ok) {
        if (!ok) return;
        state = defaults();
        save();
        weekOffset = 0;
        renderAll();
        toast('처음 상태로 되돌렸어요.');
      });
    });

    $('savePin').addEventListener('click', function () {
      var v = $('newPin').value.trim();
      if (!/^\d{4}$/.test(v)) { toast('숫자 4자리로 정해 주세요.'); return; }
      state.pin = v;
      $('newPin').value = '';
      save();
      toast('PIN을 바꿨어요.');
    });

    $('copyBackup').addEventListener('click', function () { copyText($('backupOut').value); });

    // --- 실시간 동기화 & 백업 카드 ---
    $('copyPcLink').addEventListener('click', function () {
      copyAny(pageLinkFor(sync.familyId || DEFAULT_FAMILY), '링크를 복사했어요. 다른 기기 브라우저 주소창에 붙여넣으세요!');
    });
    $('syncNow').addEventListener('click', function () {
      if (!sync.ref) { toast('지금은 실시간 연결을 쓸 수 없어요. (오프라인)'); return; }
      pushNow();
      toast('이 기기의 기록을 방에 보냈어요.');
    });
    $('joinFamily').addEventListener('click', function () {
      var id = cleanFamilyId($('familyInput').value);
      if (id.length < 8) { toast('방 코드를 8자 이상으로 적어 주세요.'); $('familyInput').focus(); return; }
      if (id === sync.familyId) { toast('이미 이 방에 연결되어 있어요.'); return; }
      confirmDialog({
        title: '이 방으로 연결할까요?',
        body: '방 코드 ' + id + '\n이 기기는 그 방에 저장된 기록을 불러옵니다.\n지금 기록은 비상용 백업 코드로 먼저 남겨 두세요.',
        okText: '연결하기'
      }).then(function (ok) { if (ok) goToFamily(id); });
    });
    $('newFamily').addEventListener('click', function () {
      var id = makeFamilyId();
      confirmDialog({
        title: '새 방을 만들까요?',
        body: '새 방 코드: ' + id + '\n지금 이 기기의 기록을 새 방에 올리고, 그 방 코드로 다시 열게요.',
        okText: '새 방 만들기'
      }).then(function (ok) { if (ok) goToFamily(id); });
    });
    $('syncBadge').addEventListener('click', function () {
      var ui = STATUS_UI[sync.status] || STATUS_UI.offline;
      toast('동기화 ' + ui.text + ' · 방 코드 ' + (sync.familyId || DEFAULT_FAMILY));
    });

    $('importBackup').addEventListener('click', function () {
      var raw = $('backupIn').value;
      if (!raw.trim()) { toast('백업 코드를 붙여넣어 주세요.'); return; }
      var parsed = readBackupCode(raw);
      if (!parsed) { toast('백업 코드를 읽을 수 없어요. 다시 확인해 주세요.'); return; }
      confirmDialog({
        title: '이 기기에 불러올까요?',
        body: '지금 이 브라우저에 있는 기록은 백업 코드의 내용으로 바뀝니다.',
        okText: '불러오기', danger: true
      }).then(function (ok) {
        if (!ok) return;
        state = normalize(parsed);
        save();
        weekOffset = 0;
        $('backupIn').value = '';
        renderAll();
        toast('백업을 불러왔어요!');
      });
    });

    $('modalOk').addEventListener('click', function () { closeModal(true); });
    $('modalCancel').addEventListener('click', function () { closeModal(false); });
    $('modal').addEventListener('click', function (ev) {
      if (ev.target.hasAttribute('data-modal-cancel')) closeModal(false);
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !$('modal').hidden) closeModal(false);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        renderHeader();
        renderToday();
        renderWeek();
        renderWallet();
        if (unlocked) renderParent();
      }
    });
  }

  /* ---------------- init ---------------- */
  function init() {
    state = loadState();
    customChars = loadCustomChars();
    bind();
    renderTimerLabels();
    setTimerMinutes(10);
    renderAll();
    applyCustomChars();
    showView('today');
    startSync();
    // 날짜가 바뀌면 오늘 화면을 새로 그려요
    setInterval(function () {
      var k = todayKey();
      if (k !== init.dayKey) {
        init.dayKey = k;
        renderHeader();
        renderToday();
        renderWeek();
        renderWallet();
      }
    }, 60000);
    init.dayKey = todayKey();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
