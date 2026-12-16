/* ============================================================
   반짝 학습 플래너 — app.js
   모든 기록은 이 브라우저의 localStorage 에만 저장됩니다.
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

  var DEFAULT_REWARDS = [
    { emoji: '📺', label: 'TV 보기', stars: 6 },
    { emoji: '🏡', label: '친구네 놀러가기', stars: 30 },
    { emoji: '✈️', label: '해외여행', stars: 200 }
  ];

  // 예전 '별 가게' 기본 보상 — 이 조합이 그대로 남아 있으면 새 소원 보상으로 바꿔 드려요.
  var LEGACY_REWARD_LABELS = ['좋아하는 간식', '보드게임 1판', '주말 나들이 메뉴 고르기'];

  var DEFAULT_WON_PER_STAR = 50;
  var MIN_WON_PER_STAR = 1;
  var MAX_WON_PER_STAR = 10000;
  var DEFAULT_SETTLE_LABEL = '용돈 정산';

  var TIMER_LABELS = ['📐 팩토연산', '📖 책 읽기', '✍️ 독후감', '🎧 영어 듣기'];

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
    var st = { v: 1, missions: [], rewards: [], days: {}, log: [], pin: '0000', wonPerStar: DEFAULT_WON_PER_STAR, createdAt: Date.now() };
    DEFAULT_MISSIONS.forEach(function (m, i) {
      st.missions.push({ id: 'm' + (i + 1), emoji: m.emoji, label: m.label, stars: m.stars });
    });
    DEFAULT_REWARDS.forEach(function (r, i) {
      st.rewards.push({ id: 'r' + (i + 1), emoji: r.emoji, label: r.label, stars: r.stars });
    });
    return st;
  }

  var state;

  function normalize(raw) {
    var st = raw && typeof raw === 'object' ? raw : {};
    var out = defaults();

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
      return {
        id: typeof r.id === 'string' && r.id ? r.id : 'r' + (i + 1) + uid(),
        emoji: typeof r.emoji === 'string' && r.emoji ? r.emoji : '🎁',
        label: String(r.label).slice(0, 30),
        stars: clamp(parseInt(r.stars, 10) || parseInt(r.cost, 10) || 1, 1, 9999)
      };
    }) : out.rewards;

    // 예전 별 가게의 기본 보상만 그대로 있던 기기는 새 소원 보상으로 바꿔요. (직접 고친 목록은 그대로 둡니다)
    var isLegacyRewards = out.rewards.length === LEGACY_REWARD_LABELS.length &&
      out.rewards.every(function (r, i) { return r.label === LEGACY_REWARD_LABELS[i]; });
    if (isLegacyRewards) out.rewards = defaults().rewards;

    out.days = {};
    if (st.days && typeof st.days === 'object') {
      Object.keys(st.days).forEach(function (k) {
        var d = st.days[k];
        if (!d || typeof d !== 'object') return;
        out.days[k] = {
          total: clamp(parseInt(d.total, 10) || 0, 0, 99),
          done: (d.done && typeof d.done === 'object') ? d.done : {},
          perfect: !!d.perfect
        };
      });
    }

    out.log = Array.isArray(st.log) ? st.log.filter(function (e) {
      return e && typeof e === 'object' && typeof e.delta === 'number';
    }).map(function (e) {
      return {
        id: typeof e.id === 'string' ? e.id : uid(),
        ts: Number(e.ts) || Date.now(),
        date: typeof e.date === 'string' ? e.date : todayKey(),
        delta: Number(e.delta) || 0,
        reason: typeof e.reason === 'string' ? e.reason : 'manual',
        ref: typeof e.ref === 'string' ? e.ref : '',
        label: typeof e.label === 'string' ? e.label : '',
        won: Number(e.won) || 0,
        rate: Number(e.rate) || 0
      };
    }) : [];

    out.pin = (typeof st.pin === 'string' && /^\d{4}$/.test(st.pin)) ? st.pin : '0000';
    out.wonPerStar = clamp(parseInt(st.wonPerStar, 10) || DEFAULT_WON_PER_STAR, MIN_WON_PER_STAR, MAX_WON_PER_STAR);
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
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      if (!saveWarned) {
        saveWarned = true;
        toast('이 브라우저에는 저장할 수 없어요. 시크릿 모드인지 확인해 주세요.');
      }
    }
  }

  /* ---------------- derived ---------------- */
  function missionCount() { return state.missions.length; }
  function doneCountOf(k) {
    var rec = state.days[k];
    if (!rec || !rec.done) return 0;
    var n = 0;
    state.missions.forEach(function (m) { if (rec.done[m.id]) n++; });
    return n;
  }
  function totalOf(k) {
    var rec = state.days[k];
    if (rec && rec.total > 0) return rec.total;
    return missionCount();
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

  // 돈은 별에서 바로 환산해요. 별 1개 = state.wonPerStar 원 → 잔액이 항상 정확히 맞아떨어집니다.
  function wonOf(stars) { return stars * state.wonPerStar; }
  function wonBalance() { return wonOf(spendable()); }
  function fmtNum(n) {
    var v = Math.round(Number(n) || 0);
    try { return v.toLocaleString('ko-KR'); } catch (e) { return String(v); }
  }
  function wonText(n) { return fmtNum(n) + '원'; }

  function addLog(delta, reason, date, ref, label, won, rate) {
    state.log.push({
      id: uid(), ts: Date.now(), date: date, delta: delta,
      reason: reason, ref: ref || '', label: label || '',
      won: Math.round(Number(won) || 0), rate: Math.round(Number(rate) || 0)
    });
  }

  function syncPerfect(k) {
    var rec = state.days[k];
    if (!rec) return false;
    var total = missionCount();
    rec.total = total;
    var done = doneCountOf(k);
    var nowPerfect = total > 0 && done >= total;
    var hadBonus = state.log.some(function (e) { return e.reason === 'perfect' && e.date === k; });
    if (nowPerfect && !hadBonus) {
      addLog(2, 'perfect', k, '', '모든 미션 완료 보너스');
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
    if (!isPerfect(todayKey())) d = addDays(d, -1);
    var n = 0;
    while (isPerfect(keyOf(d)) && n < 2000) {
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
    var icons = ['⭐', '✨', '🌟', '💫'];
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
    var colors = ['#FFCB37', '#59D3B0', '#55BEFF', '#FF8FB1', '#A98BFF', '#FF9F5A'];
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

  /* ---------------- render: header / tabs ---------------- */
  function renderHeader() {
    var now = new Date();
    var label;
    try {
      label = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' }).format(now);
    } catch (e) {
      label = (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + DOW[now.getDay()] + '요일';
    }
    $('todayDate').textContent = label + ' · 오늘도 반짝반짝!';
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
    if (pct >= 100) return '오늘 미션 모두 완료! 정말 멋져요 🎉 (+2⭐ 보너스)';
    if (pct >= 50) return '거의 다 왔어요! 조금만 더 힘내요 💪';
    if (pct > 0) return '하나씩 하고 있어요. 잘하고 있어요!';
    return '첫 미션을 골라 볼까요?';
  }

  function renderToday() {
    var k = todayKey();
    var total = missionCount();
    var done = doneCountOf(k);
    var pct = total ? Math.round((done / total) * 100) : 0;

    var badge = $('todayPct');
    badge.textContent = pct + '%';
    badge.classList.toggle('is-full', pct >= 100);

    var bar = $('todayBar');
    bar.style.width = pct + '%';
    $('todayProgress').setAttribute('aria-valuenow', String(pct));

    $('todaySummary').textContent = done + ' / ' + total + ' 완료';
    var streak = calcStreak();
    $('streakMini').textContent = '🔥 ' + streak + '일 연속';

    var cheer = $('todayCheer');
    var msg = cheerFor(pct);
    cheer.textContent = msg;
    cheer.classList.toggle('is-full', pct >= 100);

    var list = $('missionList');
    list.textContent = '';
    var rec = state.days[k];
    state.missions.forEach(function (m) {
      var isDone = !!(rec && rec.done && rec.done[m.id]);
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
      list.appendChild(btn);
    });

    $('missionEmpty').hidden = total > 0;
    $('todayKicker').textContent = total ? '오늘의 미션 · ' + state.missions.length + '개' : '오늘의 미션';
  }

  function toggleMission(id, btn) {
    var m = null;
    state.missions.forEach(function (x) { if (x.id === id) m = x; });
    if (!m) return;

    var k = todayKey();
    var rec = state.days[k];
    if (!rec) {
      rec = state.days[k] = { total: missionCount(), done: {}, perfect: false };
    }
    rec.total = missionCount();

    var wasDone = !!rec.done[id];
    if (wasDone) {
      delete rec.done[id];
      state.log = state.log.filter(function (e) {
        return !(e.reason === 'mission' && e.date === k && e.ref === id);
      });
    } else {
      rec.done[id] = 1;
      addLog(m.stars, 'mission', k, id, m.label);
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
      if (nodes[i].dataset.id === id) fresh = nodes[i];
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

  /* ---------------- render: week ---------------- */
  var weekOffset = 0;

  function renderWeek() {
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

      var cell = document.createElement('div');
      cell.className = 'day-cell';
      if (perfect) cell.classList.add('perfect');
      else if (done > 0) cell.classList.add('partial');
      if (k === tk) cell.classList.add('is-today');
      if (future) cell.classList.add('is-future');

      var dow = document.createElement('span');
      dow.className = 'dow';
      dow.textContent = DOW[d.getDay()];

      var sticker = document.createElement('span');
      sticker.className = 'd-sticker';
      sticker.textContent = perfect ? '⭐' : (done > 0 ? '🌱' : (future ? '·' : '☁️'));

      var count = document.createElement('span');
      count.className = 'd-count';
      count.textContent = future ? '' : (done + '/' + total);

      cell.appendChild(dow);
      cell.appendChild(sticker);
      cell.appendChild(count);
      grid.appendChild(cell);

      if (perfect) perfectDays++;
      state.log.forEach(function (e) {
        if (e.date === k && (e.reason === 'mission' || e.reason === 'perfect') && e.delta > 0) {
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
    $('walletRate').textContent = '별 1개 = ' + wonText(rate);
    $('settleHint').textContent = '현금으로 준 만큼 용돈에서 빠져요. (별 1개 = ' + wonText(rate) + ')';
    renderWishes();
    renderQuickAmounts();
    updateSettlePreview();
    renderWalletHistory();
  }

  /* 소원 보상 — 돈 말고 아이가 갖고 싶은 것 */
  function renderWishes() {
    var rate = state.wonPerStar;
    var bal = wonBalance();
    var grid = $('wishGrid');
    grid.textContent = '';

    state.rewards.forEach(function (r) {
      var price = wonOf(r.stars);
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
      starsEl.textContent = '⭐ ' + r.stars + '개';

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
    var price = wonOf(r.stars);
    if (wonBalance() < price) {
      toast('용돈이 ' + wonText(price - wonBalance()) + ' 더 모이면 쓸 수 있어요!');
      return;
    }

    confirmDialog({
      title: '소원 보상을 사용할까요?',
      body: r.emoji + ' ' + r.label + '\n' + wonText(price) + ' (별 ' + r.stars + '개)를 써요.\n남는 용돈은 ' + wonText(wonBalance() - price) + '이에요.',
      okText: '사용하기'
    }).then(function (ok) {
      if (!ok) return;
      if (wonBalance() < price) {
        toast('용돈이 조금 부족해요.');
        return;
      }
      addLog(-r.stars, 'reward', todayKey(), r.id, r.label, price, rate);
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

    var s = document.createElement('span');
    s.textContent = (isFull ? '전액 · 별 ' : '별 ') + (amount / rate) + '개';

    b.appendChild(a);
    b.appendChild(s);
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
    var rate = state.wonPerStar;
    var amt = Math.floor(Number($('settleAmount').value) || 0);
    var pv = $('settlePreview');

    if (amt <= 0) {
      pv.className = 'settle-preview';
      pv.textContent = '금액을 적으면 별 몇 개인지 알려 드려요.';
      return;
    }
    if (amt % rate !== 0) {
      var lo = Math.floor(amt / rate) * rate;
      var hi = lo + rate;
      pv.className = 'settle-preview is-warn';
      pv.textContent = '별 1개가 ' + wonText(rate) + '이라 ' + wonText(rate) + ' 단위로 정산해요. ' + wonText(lo) + ' 또는 ' + wonText(hi) + '은 어때요?';
      return;
    }
    var stars = amt / rate;
    if (stars > spendable()) {
      pv.className = 'settle-preview is-warn';
      pv.textContent = '모은 별이 모자라요. 지금은 ' + wonText(wonBalance()) + '까지 정산할 수 있어요.';
      return;
    }
    pv.className = 'settle-preview';
    pv.textContent = '별 ' + stars + '개를 쓰고 ' + wonText(amt) + '을 정산해요. 남는 용돈은 ' + wonText(wonBalance() - amt) + '.';
  }

  function doSettle() {
    var rate = state.wonPerStar;
    var amt = Math.floor(Number($('settleAmount').value) || 0);
    var memo = $('settleMemo').value.trim();

    if (amt <= 0) {
      toast('정산할 금액을 적어 주세요.');
      $('settleAmount').focus();
      return;
    }
    if (amt % rate !== 0) {
      toast('별 1개가 ' + wonText(rate) + '이라 ' + wonText(rate) + ' 단위로 정산할 수 있어요.');
      return;
    }
    var stars = amt / rate;
    if (stars > spendable()) {
      toast('모은 별이 모자라요. 지금은 ' + wonText(wonBalance()) + '까지 정산할 수 있어요.');
      return;
    }

    confirmDialog({
      title: '용돈을 정산할까요?',
      body: wonText(amt) + '을 정산해요.\n별 ' + stars + '개를 쓰고, 남는 용돈은 ' + wonText(wonBalance() - amt) + '이에요.\n(메모: ' + (memo || DEFAULT_SETTLE_LABEL) + ')',
      okText: '정산하기'
    }).then(function (ok) {
      if (!ok) return;
      addLog(-stars, 'settle', todayKey(), '', memo || DEFAULT_SETTLE_LABEL, amt, rate);
      save();
      $('settleAmount').value = '';
      $('settleMemo').value = '';
      renderWallet();
      toast('정산했어요! 남은 용돈은 ' + wonText(wonBalance()) + '이에요.');
    });
  }

  function historyMeta(e) {
    if (e.reason === 'mission') {
      var m = null;
      state.missions.forEach(function (x) { if (x.id === e.ref) m = x; });
      return { emoji: m ? m.emoji : '📋', title: e.label || '미션 완료', tag: '미션 적립' };
    }
    if (e.reason === 'perfect') return { emoji: '🎉', title: '모든 미션 완료 보너스', tag: '보너스 적립' };
    if (e.reason === 'manual') return { emoji: '🙌', title: e.label || '부모님 지급', tag: '부모님 지급' };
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
      var money = e.delta > 0 ? wonOf(e.delta) : (Math.abs(e.won) || Math.abs(wonOf(e.delta)));

      var li = document.createElement('li');
      li.className = e.delta > 0 ? 'is-plus' : 'is-minus';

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
      date.textContent = dateLabelOf(e.date) + ' · ' + meta.tag + ' · 별 ' +
        (e.delta > 0 ? '+' : '−') + Math.abs(e.delta) + '개';

      var amt = document.createElement('span');
      amt.className = 'h-amt';
      amt.textContent = (e.delta > 0 ? '+' : '−') + wonText(money);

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

    var stars = spendable();
    var before = wonBalance();
    var after = stars * raw;

    var apply = function () {
      state.wonPerStar = raw;
      save();
      renderAll();
      toast('별 1개 = ' + wonText(raw) + '으로 바꿨어요.' + (stars > 0 ? ' 용돈 ' + wonText(before) + ' → ' + wonText(after) : ''));
    };

    if (stars > 0) {
      confirmDialog({
        title: '별 값을 바꿀까요?',
        body: '지금 모은 별 ' + stars + '개의 용돈이\n' + wonText(before) + ' → ' + wonText(after) + '으로 다시 계산돼요.',
        okText: '바꾸기'
      }).then(function (ok) {
        if (ok) apply();
        else renderParent();
      });
    } else {
      apply();
    }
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

    var rBox = $('rewardEditor');
    rBox.textContent = '';
    state.rewards.forEach(function (r) {
      var block = document.createElement('div');
      block.className = 'edit-block';

      var note = document.createElement('p');
      note.className = 'edit-note';

      block.appendChild(fieldRow({
        emoji: r.emoji, label: r.label, num: r.stars, numMax: '9999', numLabel: '필요한 별',
        onNum: function (input) {
          var upd = function () {
            var v = clamp(parseInt(input.value, 10) || 0, 0, 9999);
            note.textContent = '지금 기준 ⭐ ' + v + '개 = ' + wonText(wonOf(v));
          };
          input.addEventListener('input', upd);
          upd();
        },
        onSave: function (emoji, label, stars) {
          if (!label) { toast('소원 보상 내용을 적어 주세요.'); return; }
          r.emoji = emoji || '🎁';
          r.label = label.slice(0, 30);
          r.stars = clamp(parseInt(stars, 10) || 1, 1, 9999);
          save();
          renderParent();
          renderWallet();
          toast('소원 보상을 저장했어요.');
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
      var nv = parseInt($('newRewardCost').value, 10) || 6;
      wishNote.textContent = '지금 기준 ⭐ ' + nv + '개 = ' + wonText(wonOf(nv));
    }

    $('backupOut').value = makeBackupCode();
  }

  function makeBackupCode() {
    var payload = {
      v: 1,
      createdAt: state.createdAt,
      missions: state.missions,
      rewards: state.rewards,
      days: state.days,
      log: state.log,
      pin: state.pin,
      wonPerStar: state.wonPerStar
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
      var btn = ev.target.closest('.mission');
      if (!btn) return;
      toggleMission(btn.dataset.id, btn);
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
      if (note) note.textContent = '지금 기준 ⭐ ' + v + '개 = ' + wonText(wonOf(v));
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

    $('addReward').addEventListener('click', function () {
      var label = $('newRewardLabel').value.trim();
      if (!label) { toast('소원 보상 내용을 적어 주세요.'); $('newRewardLabel').focus(); return; }
      var emoji = $('newRewardEmoji').value.trim() || '🎁';
      var stars = clamp(parseInt($('newRewardCost').value, 10) || 1, 1, 9999);
      state.rewards.push({ id: 'r' + uid(), emoji: emoji, label: label.slice(0, 30), stars: stars });
      save();
      $('newRewardLabel').value = '';
      $('newRewardEmoji').value = '🎁';
      $('newRewardCost').value = '6';
      renderParent();
      renderWallet();
      toast('소원 보상을 추가했어요.');
    });

    document.querySelectorAll('[data-grant]').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = parseInt(b.dataset.grant, 10);
        if (!v) return;
        addLog(v, 'manual', todayKey(), '', '부모님 지급');
        save();
        renderBalance();
        renderParent();
        toast(v > 0 ? '별 ' + v + '개를 주었어요.' : '별 ' + Math.abs(v) + '개를 뺐어요.');
      });
    });

    $('grantCustom').addEventListener('click', function () {
      var v = parseInt($('customGrant').value, 10);
      if (!v) { toast('지급할 별 개수를 적어 주세요.'); return; }
      addLog(v, 'manual', todayKey(), '', '부모님 지급');
      $('customGrant').value = '';
      save();
      renderBalance();
      renderParent();
      toast('별 ' + v + '개를 조정했어요.');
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
    bind();
    renderTimerLabels();
    setTimerMinutes(10);
    renderAll();
    showView('today');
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
