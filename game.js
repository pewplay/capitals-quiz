// ================================================================
//  Capitals Quiz — PewPlay
//  Solo quiz on capital cities, or a race between two players on the
//  same questions (same seed): vs the computer, two players on one
//  screen (each with their own answer buttons) or online. Online is
//  real time: pewplay-net.js carries the host's state and the answers,
//  your own answer shows in the same frame you tap it, and the host
//  referees by the time each player needed on their own screen.
//  Rifacimento: zero-bar atlas HUD (mode top-left, big scoreboard
//  top-centre, red fullscreen top-right also in the menu, mini ping
//  bottom-left online only), menu/panels in atlas paper, teal and
//  burnt orange. Plain script: works by opening index.html directly.
//  Copyright (c) 2026 PewPlay · MIT License
// ================================================================
(function () {
  'use strict';

  // ── what changes between Capitals Quiz and Flag Quiz ──
  const CFG = {
    id: 'capitals-quiz',
    title: 'Capitals Quiz',
    soloQ: 12, soloTime: 12,
    // countries in the quiz: drawn flag + known capital
    pool: window.FlagArt.countries.filter(c => window.CAPITALS[c[2]]).map(c => ({ name: c[0], region: c[1], code: c[2], cap: window.CAPITALS[c[2]] })),
    sameRegion: 3,
    // question kind: 'cap' = see the country, pick the capital; 'country' = see the capital, pick the country
    kind(qid, solo) { return solo ? (soloDir ? 'country' : 'cap') : (qid % 3 === 2 ? 'country' : 'cap'); },
    flagAnswers: () => false,
    prompt: k => (k === 'cap' ? 'What is the capital of' : 'Which country has this capital?'),
    subject: (k, q) => (k === 'cap' ? q.name : q.cap),
    showFlag: (k, revealed) => k === 'cap' || revealed,
    label: (k, o) => (k === 'cap' ? o.cap : o.name),
    explain: q => `${q.cap} is the capital of ${q.name}`,
    missed: q => `${q.name}: ${q.cap}`,
    soloKey: () => `best-${region}-${soloDir}`,
    soloTitle: (c, n) => (c === n ? 'Perfect atlas!' : c >= n * 0.75 ? 'Well travelled!' : 'Keep exploring'),
  };

  const GAME_ID = CFG.id;
  const REGIONS = ['World', 'Europe', 'Asia', 'Africa', 'Americas', 'Oceania'];
  const LEVELS = ['Easy', 'Normal', 'Hard'];
  const CPU = [
    { acc: 0.55, min: 4.2, max: 8.4 },
    { acc: 0.74, min: 2.8, max: 6.2 },
    { acc: 0.9, min: 1.7, max: 4.2 },
  ];
  const DUEL_TIME = 10, ROUND_Q = 5, WIN_ROUNDS = 2, MAX_ROUNDS = 5, MAX_TB = 3;
  const REVEAL = 1.7, COUNT_DUEL = 2.6, COUNT_SOLO = 1.2;
  const ONLINE_EXTRA = 0.6;                       // the host waits a little longer for answers already on the way
  const WAIT_AFTER = 4000, GIVE_UP_AFTER = 15000;   // silence from the rival: waiting panel, then the match ends
  const ALL = CFG.pool;

  const store = {
    get(k, d) { try { const v = localStorage.getItem(GAME_ID + ':' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(GAME_ID + ':' + k, JSON.stringify(v)); } catch (e) { /* blocked */ } },
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ── seeded random: both players build the same questions from the same seed ──
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, r) {
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  }
  const newSeed = () => (Math.random() * 4294967296) >>> 0;

  // ── DOM ──
  const $ = id => document.getElementById(id);
  const playEl = $('play'), hudEl = $('hud'), stageEl = $('stage');
  const timerFill = $('timer-fill'), promptEl = $('prompt'), flagEl = $('flagbox'), subjectEl = $('subject'), noteEl = $('note');
  const bannerEl = $('banner'), bannerSmall = $('banner-small'), bannerBig = $('banner-big');
  const pads = [$('pad0'), $('pad1')];
  const overlay = $('overlay'), ovTitle = $('ov-title'), ovText = $('ov-text'), ovPrimary = $('ov-primary'), ovSecondary = $('ov-secondary');
  const startEl = $('start'), recordEl = $('record'), srEl = $('sr');
  function announce(msg) { if (srEl) { srEl.textContent = ''; srEl.textContent = msg; } }
  const btnPause = $('btn-pause'), btnSound = $('btn-sound'), btnRegion = $('btn-region'), btnFs = $('btn-fullscreen');
  const hudModeEl = $('hud-mode'), hudModeName = $('hud-mode-name'), hudModeSub = $('hud-mode-sub');
  const lvBtns = Array.from(document.querySelectorAll('.seg-lv'));
  const dirBtns = Array.from(document.querySelectorAll('.seg-dir'));

  // ── settings ──
  const intSetting = (k, d, hi) => { const v = store.get(k, d); return Number.isInteger(v) && v >= 0 && v <= hi ? v : d; };
  let level = intSetting('level', 1, 2);
  let region = intSetting('region', 0, REGIONS.length - 1);
  let soloDir = intSetting('dir', 0, 1);
  let soundOn = store.get('sound', true) !== false;
  const numOr0 = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const bestOf = () => numOr0(store.get(CFG.soloKey(), 0));
  const statsOf = lv => { const st = store.get('stats-' + lv, null); return st && typeof st === 'object' ? { w: numOr0(st.w), l: numOr0(st.l) } : { w: 0, l: 0 }; };

  // ── state ──
  let mode = 'solo';             // solo | cpu | duo | online
  let state = 'menu';            // menu | playing | paused | over
  let G = null;                  // the match (on the host / local device it is the referee)
  let ovActions = {};
  let room = null, net = null, pnet = null;   // online (pnet = pewplay-net.js)
  let demoMode = false;   // ?demo=1..3: frozen scenes for screenshots, nothing is saved
  let shownQ = -1, shownPhase = '', shownKey = '';

  // ── audio (made in code) ──
  let ac = null;
  function audio() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } }
    if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
  }
  function tone(f, dur, type, vol, delay) {
    if (!soundOn || !ac) return;
    const t = ac.currentTime + (delay || 0);
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.1, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  const sfx = {
    click() { tone(620, 0.05, 'triangle', 0.06); },
    right() { tone(660, 0.1, 'triangle', 0.12); tone(990, 0.16, 'triangle', 0.1, 0.07); },
    wrong() { tone(196, 0.26, 'sawtooth', 0.06); },
    rival() { tone(440, 0.12, 'square', 0.04); },
    tick() { tone(880, 0.05, 'sine', 0.05); },
    go() { tone(1046, 0.18, 'triangle', 0.1); },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.11, i * 0.09)); },
    lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.32, 'triangle', 0.08, i * 0.11)); },
  };

  // ── questions ──
  function poolFor(solo) { return solo && region ? ALL.filter(c => c.region === REGIONS[region]) : ALL; }
  function makeDeck(seed, solo) { return shuffle(poolFor(solo).slice(), rng(seed)); }
  function question(qid) {
    const solo = G.solo, q = G.deck[qid % G.deck.length], r = rng((G.seed ^ Math.imul(qid + 1, 0x9E3779B1)) >>> 0);
    const twin = window.FlagArt.twins[q.code];
    const same = shuffle(ALL.filter(c => c !== q && c.region === q.region && c.code !== twin), r);
    const other = shuffle(ALL.filter(c => c.region !== q.region && c.code !== twin), r);
    const opts = [q].concat(same.slice(0, CFG.sameRegion));
    for (let i = 0; opts.length < 4; i++) opts.push(other[i]);
    return { q, opts: shuffle(opts, r), kind: CFG.kind(qid, solo), right: -1 };
  }
  function current() {
    if (!G || G.qid < 0) return null;
    if (!G.Q || G.Q.id !== G.qid) { G.Q = question(G.qid); G.Q.id = G.qid; G.Q.right = G.Q.opts.indexOf(G.Q.q); }
    return G.Q;
  }

  // ── the match (referee) ──
  function newMatch(seed) {
    const solo = mode === 'solo';
    G = {
      seed, solo, deck: null, qid: -1, Q: null, round: 1, qn: 0, phase: 'count', t: 0, dur: solo ? COUNT_SOLO : COUNT_DUEL,
      pts: [0, 0], wins: [0, 0], tot: [0, 0], ans: [null, null], lock: [false, false], winner: -1, gain: 0, tb: 0, mw: -1,
      score: 0, streak: 0, bestStreak: 0, correct: 0, missed: [], cpuAt: 0, pend: null, lastTick: 0,
    };
    G.deck = makeDeck(seed, solo);
    G.total = solo ? Math.min(CFG.soloQ, G.deck.length) : ROUND_Q;
    shownQ = -1; shownPhase = '';
  }
  function qTime() { return G.solo ? CFG.soloTime : DUEL_TIME; }
  function nextQuestion() {
    G.qid++; G.qn++;
    G.phase = 'q'; G.t = 0; G.dur = qTime() + (mode === 'online' ? ONLINE_EXTRA : 0);
    G.ans = [null, null]; G.lock = [false, false]; G.winner = -1; G.gain = 0; G.pend = null; G.lastTick = 0;
    current();
    if (mode === 'cpu') {
      const c = CPU[level];
      G.cpuAt = c.min + Math.random() * (c.max - c.min);
      G.cpuOk = Math.random() < c.acc;
    }
    changed();
  }
  function reveal() { G.phase = 'reveal'; G.t = 0; G.dur = REVEAL; G.pend = null; changed(); }
  // an answer reaches the referee. t = milliseconds since that player saw the question
  function answer(slot, i, t) {
    if (!G || G.phase !== 'q' || G.lock[slot] || G.ans[slot] && G.ans[slot].ok) return;
    const Q = current(), ok = i === Q.right;
    t = clamp(Number(t) || 0, 0, qTime() * 1000);
    G.ans[slot] = { i, ok, t };
    if (G.solo) {
      if (ok) {
        G.correct++; G.streak++; G.bestStreak = Math.max(G.bestStreak, G.streak);
        G.gain = 100 + Math.round((1 - t / (qTime() * 1000)) * 100) + Math.min(5, G.streak - 1) * 20;
        G.score += G.gain; G.winner = 0; sfx.right();
      } else { G.streak = 0; G.missed.push(Q.q); G.gain = 0; sfx.wrong(); }
      G.lock[0] = true;
      reveal();
      return;
    }
    if (!ok) {
      G.lock[slot] = true;
      if (isMine(slot)) sfx.wrong(); else sfx.rival();
      if (G.lock[0] && G.lock[1]) { reveal(); return; }
      changed();
      return;
    }
    // right answer: in the online match the host waits a moment, in case the rival answered first on their screen
    if (mode === 'online') {
      const other = 1 - slot;
      if (G.pend && G.pend.slot === other && G.pend.t <= t) { G.lock[slot] = true; changed(); return; }
      if (slot === 0) { G.pend = { slot, t, at: performance.now() }; changed(); return; }
      G.pend = null;
    }
    award(slot, t);
  }
  function award(slot, t) {
    G.winner = slot;
    G.gain = 50 + Math.round(50 * clamp(1 - t / (qTime() * 1000), 0, 1));
    G.pts[slot] += G.gain;
    if (isMine(slot) || mode === 'duo') sfx.right(); else sfx.rival();
    reveal();
  }
  function endRound() {
    const [a, b] = G.pts;
    if (a === b && G.tb < MAX_TB) { G.tb++; G.total++; nextQuestion(); return; }
    G.tot[0] += a; G.tot[1] += b;
    if (a !== b) G.wins[a > b ? 0 : 1]++;
    const done = G.wins[0] >= WIN_ROUNDS || G.wins[1] >= WIN_ROUNDS || G.round >= MAX_ROUNDS;
    if (done) {
      G.mw = G.wins[0] !== G.wins[1] ? (G.wins[0] > G.wins[1] ? 0 : 1) : G.tot[0] !== G.tot[1] ? (G.tot[0] > G.tot[1] ? 0 : 1) : 2;
      G.phase = 'over'; changed(); finish(); return;
    }
    G.lastRound = a === b ? -1 : a > b ? 0 : 1;
    G.round++; G.qn = 0; G.total = ROUND_Q; G.tb = 0; G.pts = [0, 0];
    G.phase = 'count'; G.t = 0; G.dur = COUNT_DUEL; changed();
  }
  function step(dt) {
    if (!G || G.phase === 'over') return;
    G.t += dt;
    if (G.phase === 'count') {
      const k = Math.ceil(G.dur - G.t);
      if (k !== G.lastTick && k > 0 && k <= 3) { G.lastTick = k; if (!G.solo) sfx.tick(); }
      if (G.t >= G.dur) { if (!G.solo) sfx.go(); nextQuestion(); }
    } else if (G.phase === 'q') {
      if (G.pend && performance.now() - G.pend.at >= grace()) { const p = G.pend; G.pend = null; award(p.slot, p.t); return; }
      if (mode === 'cpu' && !G.lock[1] && !G.ans[1] && G.t >= G.cpuAt) {
        const Q = current();
        let i = Q.right;
        if (!G.cpuOk) { const wrong = [0, 1, 2, 3].filter(k => k !== Q.right); i = wrong[Math.floor(Math.random() * 3)]; }
        answer(1, i, G.t * 1000);
        if (G.phase !== 'q') return;
      }
      if (G.t >= G.dur) {
        if (G.pend) { const p = G.pend; G.pend = null; award(p.slot, p.t); return; }
        if (G.solo) { G.streak = 0; G.missed.push(current().q); G.gain = 0; sfx.wrong(); }
        reveal();
      }
    } else if (G.phase === 'reveal') {
      if (G.t >= G.dur) {
        if (G.qn >= G.total) { if (G.solo) { G.phase = 'over'; finish(); } else endRound(); }
        else nextQuestion();
      }
    }
  }
  function grace() { return pnet ? clamp(pnet.stats().rtt / 2 + 150, 150, 700) : 0; }
  function changed() { /* online: the host's state streams out through pewplay-net.js (20/s direct, 10/s relay) */ }

  // ── who is who on this screen ──
  function me() { return mode === 'online' && net && !net.host ? 1 : 0; }
  function isMine(slot) { return mode === 'solo' || (mode === 'duo' ? true : slot === me()); }
  function names() {
    if (mode === 'cpu') return ['You', 'CPU'];
    if (mode === 'duo') return ['Player 1', 'Player 2'];
    if (mode === 'online') return me() === 0 ? ['You', 'Rival'] : ['Rival', 'You'];
    return ['You', ''];
  }
  // display order: "You" always first and teal; in 2 players Player 1 first
  function order() { return me() === 1 ? [1, 0] : [0, 1]; }

  // ── drawing the question ──
  const KEYS_SOLO = ['1', '2', '3', '4'], KEYS_P1 = ['1', '2', '3', '4'], KEYS_P2 = ['7', '8', '9', '0'];
  function buildQuestion() {
    const Q = current();
    if (!Q) return;
    const fa = CFG.flagAnswers(Q.kind);
    playEl.classList.toggle('flagans', fa);
    promptEl.textContent = CFG.prompt(Q.kind);
    subjectEl.textContent = CFG.subject(Q.kind, Q.q);
    shownKey = '';
    const slots = mode === 'duo' ? [0, 1] : [me()];
    pads.forEach(p => { p.innerHTML = ''; });
    slots.forEach((slot, k) => {
      const pad = mode === 'duo' ? pads[slot] : pads[0];
      pad.style.setProperty('--c', slot === 0 || mode !== 'duo' ? 'var(--p1)' : 'var(--p2)');
      if (mode === 'duo') {
        const h = document.createElement('div');
        h.className = 'pad-head'; h.innerHTML = slot === 0 ? '<span>Player 1<span class="keys"> · keys 1–4</span></span>' : '<span>Player 2<span class="keys"> · keys 7–0</span></span>';
        pad.appendChild(h);
      }
      const grid = document.createElement('div');
      grid.className = 'pad-grid';
      const keys = mode === 'duo' ? (slot === 0 ? KEYS_P1 : KEYS_P2) : KEYS_SOLO;
      Q.opts.forEach((o, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'ans';
        b.dataset.slot = slot; b.dataset.i = i;
        b.setAttribute('aria-label', (fa ? 'Flag of ' + o.name : CFG.label(Q.kind, o)) + ' (key ' + keys[i] + ')');
        b.innerHTML = `<span class="key">${keys[i]}</span>` + (fa ? `<span class="fl">${window.FlagArt.svg(o.code)}</span><span class="label"></span>` : `<span class="label"></span>`);
        if (!fa) b.querySelector('.label').textContent = CFG.label(Q.kind, o);
        grid.appendChild(b);
      });
      pad.appendChild(grid);
      void k;
    });
    drawFlag(false);
    const opts = Q.opts.map((o, i) => `${i + 1}: ${CFG.label(Q.kind, o)}`).join(', ');
    announce(`${CFG.prompt(Q.kind)} ${CFG.subject(Q.kind, Q.q)}? Options: ${opts}.`);
  }
  function drawFlag(revealed) {
    const Q = current();
    if (!Q || CFG.flagAnswers(Q.kind)) { flagEl.innerHTML = ''; return; }
    if (CFG.showFlag(Q.kind, revealed)) flagEl.innerHTML = window.FlagArt.svg(Q.q.code);
    else flagEl.innerHTML = '<div class="mystery" aria-hidden="true">?</div>';
    flagEl.dataset.rev = revealed ? '1' : '0';
  }
  const qinfoEl = $('qinfo'), pingEl = $('ping'), pingMsEl = $('ping-ms');
  const pingRaw = document.createElement('span');
  new MutationObserver(() => {
    const m = /Ping\s+(\d+)\s*ms/.exec(pingRaw.textContent || '');
    if (m) { pingMsEl.textContent = m[1] + ' ms'; pingEl.classList.remove('hidden'); }
    else if ((pingRaw.textContent || '').includes('…')) { pingMsEl.textContent = '– ms'; pingEl.classList.remove('hidden'); }
    else pingEl.classList.add('hidden');
    pingEl.dataset.level = pingRaw.dataset.level || '';
  }).observe(pingRaw, { childList: true, characterData: true, subtree: true, attributes: true });
  function hud() {
    if (!G) { hudEl.innerHTML = ''; return; }
    const info = mode === 'solo' ? `Card ${Math.max(1, G.qn)} of ${G.total} · ${REGIONS[region]}`
      : G.qn > ROUND_Q ? `Round ${G.round} · tiebreak` : `Round ${G.round} · question ${Math.max(1, G.qn)} of ${ROUND_Q}`;
    if (qinfoEl.textContent !== info) qinfoEl.textContent = info;
    const modeName = mode === 'solo' ? 'Solo' : mode === 'cpu' ? 'vs Computer' : mode === 'duo' ? '2 players' : 'Online';
    const modeSub = mode === 'solo' ? `${REGIONS[region]} · ${soloDir ? 'Find country' : 'Find capital'}`
      : mode === 'cpu' ? `${LEVELS[level]} · first to ${WIN_ROUNDS} rounds`
      : mode === 'duo' ? `One screen · first to ${WIN_ROUNDS} rounds`
      : `Race · first to ${WIN_ROUNDS} rounds`;
    if (hudModeName.textContent !== modeName) hudModeName.textContent = modeName;
    if (hudModeSub.textContent !== modeSub) hudModeSub.textContent = modeSub;
    let key;
    if (mode === 'solo') {
      key = `s|${G.score}|${G.streak}`;
      if (key === hudEl.dataset.k) return;
      hudEl.innerHTML = '<div class="sb-solo"><div class="sb-label">Score</div>' +
        `<div class="sb-score">${G.score}</div>` +
        `<div class="sb-sub">${G.streak > 1 ? '×' + G.streak + ' streak' : 'Fast answers score more'}</div></div>`;
    } else {
      const nm = names(), ord = order();
      key = `d|${mode}|${G.pts}|${G.wins}|${G.round}|${G.qn > ROUND_Q}`;
      if (key === hudEl.dataset.k) return;
      hudEl.innerHTML = '';
      const board = document.createElement('div');
      board.className = 'sb-duel';
      ord.forEach((slot, k) => {
        if (k === 1) {
          const mid = document.createElement('div');
          mid.className = 'sb-mid';
          mid.innerHTML = `<span>ROUND ${G.round}</span><span class="sb-mid-sub">${G.qn > ROUND_Q ? 'tiebreak' : 'first right answer scores'}</span>`;
          board.appendChild(mid);
        }
        const side = document.createElement('div');
        side.className = 'sb-side ' + (k === 0 ? 'left' : 'right');
        side.innerHTML = '<div class="sb-name"></div><div class="sb-score"></div><div class="sb-dots"></div>';
        side.querySelector('.sb-name').textContent = nm[slot];
        side.querySelector('.sb-score').textContent = G.pts[slot];
        const dots = side.querySelector('.sb-dots');
        dots.innerHTML = Array.from({ length: WIN_ROUNDS }, (_, j) => `<i class="${j < G.wins[slot] ? 'on' : ''}"></i>`).join('');
        dots.setAttribute('aria-label', G.wins[slot] + ' rounds won');
        board.appendChild(side);
      });
      hudEl.appendChild(board);
    }
    hudEl.dataset.k = key;
  }
  function render() {
    if (!G || state === 'menu') return;
    hud();
    if (G.phase === 'count' || (G.qid < 0 && G.phase !== 'over')) {
      bannerEl.classList.remove('hidden');
      const k = Math.max(1, Math.ceil(G.dur - G.t));
      if (G.solo) { bannerSmall.textContent = REGIONS[region]; bannerBig.textContent = 'Ready?'; }
      else if (G.phase !== 'count') { bannerSmall.textContent = 'Online'; bannerBig.textContent = 'Get ready'; }
      else {
        bannerSmall.textContent = G.round === 1 ? 'Round 1' : (G.lastRound === -1 ? 'Draw · ' : `${names()[G.lastRound]} took round ${G.round - 1} · `) + `Round ${G.round}`;
        bannerBig.textContent = String(k);
      }
      timerFill.style.transform = 'scaleX(1)';
      return;
    }
    bannerEl.classList.add('hidden');
    if (shownQ !== G.qid) { shownQ = G.qid; buildQuestion(); }
    const Q = current();
    if (!Q) return;
    const revealed = G.phase === 'reveal' || G.phase === 'over';
    if (revealed !== (flagEl.dataset.rev === '1')) drawFlag(revealed);
    // timer
    const T = qTime(), left = G.phase === 'q' ? clamp(T - G.t, 0, T) : 0;
    timerFill.style.transform = `scaleX(${(left / T).toFixed(3)})`;
    timerFill.classList.toggle('low', left < 3);
    // buttons
    const key = `${G.phase}|${JSON.stringify(G.ans)}|${G.lock}|${G.winner}|${!!G.pend}`;
    if (key !== shownKey) {
      shownKey = key;
      const fa = CFG.flagAnswers(Q.kind);
      const nm = names();
      document.querySelectorAll('.ans').forEach(b => {
        const slot = Number(b.dataset.slot), i = Number(b.dataset.i), a = G.ans[slot];
        const mine = a && a.i === i;
        b.classList.toggle('right', revealed && i === Q.right);
        b.classList.toggle('wrong', !!mine && !a.ok);
        b.classList.toggle('picked', !!mine && a.ok && !revealed);
        b.classList.toggle('dim', revealed && i !== Q.right && !mine);
        if (fa) b.querySelector('.label').textContent = revealed && (i === Q.right || mine) ? Q.opts[i].name : '';
        let m = b.querySelector('.mark');
        // in the 1-screen duels show where the rival answered
        const other = mode === 'cpu' || mode === 'online' ? 1 - me() : -1;
        const show = other >= 0 && G.ans[other] && G.ans[other].i === i && (revealed || !G.ans[other].ok);
        if (show) {
          if (!m) { m = document.createElement('span'); m.className = 'mark'; b.appendChild(m); }
          m.textContent = nm[other]; m.style.setProperty('--c', 'var(--p2)');
        } else if (m) m.remove();
      });
      pads.forEach((p, s) => p.classList.toggle('locked', mode === 'duo' ? G.lock[s] : G.lock[me()] || revealed));
      // what happened
      noteEl.className = 'note';
      if (G.phase === 'q') {
        const mySlot = me();
        if (mode !== 'duo' && mode !== 'solo' && G.ans[mySlot] && !G.ans[mySlot].ok) { noteEl.textContent = 'Wrong — locked for this question'; noteEl.classList.add('bad'); }
        else if (mode === 'duo' && (G.lock[0] || G.lock[1])) { noteEl.textContent = `${nm[G.lock[0] ? 0 : 1]} is locked out`; }
        else if (G.pend || (mode !== 'duo' && G.ans[mySlot] && G.ans[mySlot].ok)) noteEl.textContent = 'Checking…';
        else noteEl.textContent = '';
      } else if (revealed) {
        if (G.solo) {
          if (G.winner === 0) { noteEl.textContent = `Right! +${G.gain}`; noteEl.classList.add('ok'); }
          else { noteEl.textContent = (G.ans[0] ? '' : "Time's up! ") + CFG.explain(Q.q); noteEl.classList.add('bad'); }
        } else if (G.winner >= 0) {
          noteEl.textContent = `${nm[G.winner]} +${G.gain} · ${CFG.explain(Q.q)}`;
          noteEl.classList.add(mode === 'duo' || isMine(G.winner) ? 'ok' : 'bad');
        } else noteEl.textContent = `No points · ${CFG.explain(Q.q)}`;
      }
    }
  }

  // ── input ──
  function press(slot, i) {
    if (state !== 'playing' || !G || G.phase !== 'q' || G.t >= qTime()) return;
    if (mode === 'online' && net && !net.host) { guestAnswer(i); return; }
    answer(slot, i, (G.t) * 1000);
  }
  // each answer button reacts on its own pointer: two fingers on two buttons work together
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest('.ans');
    if (!b) return;
    e.preventDefault();
    audio();
    const slot = Number(b.dataset.slot);
    press(slot, Number(b.dataset.i));
  });
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.ans');
    if (!b) return;
    if (e.detail === 0) { audio(); press(Number(b.dataset.slot), Number(b.dataset.i)); }   // Enter/Space on a focused answer
    b.blur();
  });

  document.addEventListener('keydown', e => {
    if (document.querySelector('.ppl')) return;      // online lobby open
    if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) { setSound(!soundOn); announce(soundOn ? 'Sound on' : 'Sound off'); return; }
    const onButton = e.target && e.target.tagName === 'BUTTON';
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
      if (e.code === 'Escape' && fsElement()) return; // Esc exits fullscreen, no pause
      e.preventDefault();
      if (state === 'playing') pause(); else if (state === 'paused') resume();
      return;
    }
    if (!startEl.classList.contains('hidden')) return;
    if (!overlay.classList.contains('hidden')) {
      if ((e.code === 'Enter' || e.code === 'Space') && !onButton) { e.preventDefault(); if (ovActions.primary) ovActions.primary(); }
      return;
    }
    if (state !== 'playing') return;
    if (onButton && (e.code === 'Enter' || e.code === 'Space')) return;   // let the focused button click (answer / pause / sound)
    if (e.code === 'Space' || e.code === 'Enter' || e.code.startsWith('Arrow')) e.preventDefault();
    if (onButton) e.target.blur();
    if (e.repeat) return;
    audio();
    const d = e.code.match(/^(?:Digit|Numpad)(\d)$/);
    const n = d ? Number(d[1]) : -1;
    if (mode === 'duo') {
      const p1 = n >= 1 && n <= 4 ? n - 1 : ['KeyQ', 'KeyW', 'KeyE', 'KeyR'].indexOf(e.code);
      const p2 = n >= 7 && n <= 9 ? n - 7 : n === 0 ? 3 : ['KeyU', 'KeyI', 'KeyO', 'KeyP'].indexOf(e.code);
      if (p1 >= 0) press(0, p1);
      else if (p2 >= 0) press(1, p2);
      return;
    }
    let i = n >= 1 && n <= 4 ? n - 1 : ['KeyA', 'KeyB', 'KeyC', 'KeyD'].indexOf(e.code);
    if (i >= 0) press(me(), i);
    else if ((e.code === 'Enter' || e.code === 'Space') && G && G.solo && G.phase === 'reveal') G.t = G.dur;
  });

  // ── online: lobby comune, host arbitro, pewplay-net.js (latenza regola 4a) ──
  // Both screens build the same questions from the host's seed. The host streams the match
  // state through pewplay-net (20/s direct, 10/s relay, old messages dropped, true message
  // age, ping on screen); the guest's answer is an event carrying the time it took on the
  // guest's own screen, so network delay does not slow the guest down. The host waits a
  // grace of half the measured round trip (+150 ms, capped) before awarding its own right
  // answer, in case the rival answered faster on their screen. Rematch is an `again` event
  // from both players, then the host starts a new seed.
  function hostState() {
    if (!G) return { wait: 1 };
    return {
      seed: G.seed, qid: G.qid, round: G.round, qn: G.qn, total: G.total, tb: G.tb, ph: G.phase,
      left: Math.round(Math.max(0, G.dur - G.t) * 1000), dur: Math.round(G.dur * 1000),
      pts: G.pts, wins: G.wins, tot: G.tot, lock: G.lock, win: G.winner, gain: G.gain, mw: G.mw,
      lr: G.lastRound === undefined ? -1 : G.lastRound,
      ans: G.ans.map(a => (a ? [a.i, a.ok ? 1 : 0] : null)), pend: G.pend ? 1 : 0,
    };
  }
  function startOnline(r) {
    room = r;
    mode = 'online';
    net = { host: r.isHost, againMe: false, againPeer: false, waiting: false, resume: null };
    G = null;
    if (net.host) {
      r.markPlaying();
      newMatch(newSeed());
    } else {
      newMatch(0); G.qid = -1; G.phase = 'wait';
    }
    pnet = window.PewPlayNet.create(r, {
      rate: 20, rateRelay: 10,
      pingEl: pingRaw,
      getState: () => (net && net.host ? hostState() : { q: G ? G.qid : -1, lock: G && G.lock[1] ? 1 : 0 }),
      onState: (st, age) => { if (net && !net.host && st && typeof st.seed === 'number') guestState(st, age); },
      onEvent: (type, d) => {
        if (!net) return;
        if (type === 'a' && net.host && d && d.q === G.qid && Number.isInteger(d.i) && d.i >= 0 && d.i < 4) answer(1, d.i, d.t);
        else if (type === 'again') {
          net.againPeer = true;
          if (net.host && net.againMe) startRematch();
          else if (state === 'over') ovText.textContent = 'Your rival wants a rematch!';
        }
      },
    });
    // probes for tools/mp-test/lag-test.cjs, in game units, the same on both screens
    pnet.probe('p0', () => [G ? G.pts[0] : 0, G ? G.wins[0] : 0]);
    pnet.probe('p1', () => [G ? G.pts[1] : 0, G ? G.wins[1] : 0]);
    pnet.probe('ball', () => [G ? G.pts[0] - G.pts[1] : 0, G ? G.qid : -1]);
    r.on('player-left', () => leftAlone('Your rival left the match.'));
    r.on('closed', ev => { if (ev && ev.reason !== 'left') leftAlone('The match was closed.'); });
    state = 'playing';
    hideOverlay();
    showPlay();
  }
  function startRematch() {
    if (!net || !net.host) return;
    net.againMe = false; net.againPeer = false;
    newMatch(newSeed());
    state = 'playing';
    hideOverlay();
    showPlay();
  }
  // Firebase RTDB deletes null/empty values and stores arrays as numeric-keyed
  // objects: in relay ans [null, null] vanishes and [x, null] arrives sparse.
  // Normalize everything received, indices preserved, before touching it.
  function asArray(v) {
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') {
      const a = [];
      Object.keys(v).forEach(k => { const i = Number(k); if (Number.isInteger(i) && i >= 0) a[i] = v[k]; });
      return a;
    }
    return [];
  }
  const asPair = (v, d) => { const a = asArray(v); return [a[0] === undefined ? d : a[0], a[1] === undefined ? d : a[1]]; };
  const numOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  function guestState(s, age) {
    if (!net || !s) return;
    const fresh = !G || G.seed !== s.seed;
    if (fresh) { newMatch(s.seed); net.againMe = false; net.againPeer = false; }
    const newQ = s.qid !== G.qid;
    const myAns = G.ans[1];
    G.qid = numOr(s.qid, G.qid); G.round = numOr(s.round, 1); G.qn = numOr(s.qn, 0);
    G.total = numOr(s.total, ROUND_Q); G.tb = numOr(s.tb, 0);
    G.pts = asPair(s.pts, 0).map(v => numOr(v, 0));
    G.wins = asPair(s.wins, 0).map(v => numOr(v, 0));
    G.tot = asPair(s.tot, 0).map(v => numOr(v, 0));
    G.winner = numOr(s.win, -1); G.gain = numOr(s.gain, 0); G.mw = numOr(s.mw, -1); G.lastRound = numOr(s.lr, -1);
    G.lock = asPair(s.lock, false).map(v => !!v); G.pend = s.pend ? { slot: 0 } : null;
    const ans = asArray(s.ans);
    G.ans = [0, 1].map(slot => {
      const a = asArray(ans[slot]);
      return a.length && Number.isInteger(a[0]) && a[0] >= 0 && a[0] < 4 ? { i: a[0], ok: !!a[1] } : null;
    });
    // my answer may still be on its way: keep showing it (it was shown the frame I tapped)
    if (!newQ && myAns && !G.ans[1] && s.ph === 'q') { G.ans[1] = myAns; if (!myAns.ok) G.lock[1] = true; }
    const prevPhase = G.phase;
    G.phase = typeof s.ph === 'string' ? s.ph : G.phase;
    G.dur = numOr(s.dur, G.dur * 1000) / 1000;
    if (s.ph === 'q') { if (newQ) G.t = 0; }      // my clock starts when I see the question
    else G.t = Math.max(0, G.dur - numOr(s.left, 0) / 1000 + (age || 0) / 1000);   // countdown/reveal: true message age
    if (s.ph !== prevPhase || newQ) {
      if (s.ph === 'reveal' && G.winner >= 0) { if (G.winner === 1) sfx.right(); else sfx.rival(); }
      if (s.ph === 'q' && prevPhase === 'count') sfx.go();
    }
    if (s.ph === 'over') { if (state !== 'over') finish(); return; }
    if (state === 'over' && s.ph !== 'over') { state = 'playing'; hideOverlay(); showPlay(); }
  }
  function guestAnswer(i) {
    if (!G || G.phase !== 'q' || G.lock[1] || G.ans[1] || G.t >= qTime()) return;
    const Q = current(), ok = i === Q.right, t = Math.round(G.t * 1000);
    G.ans[1] = { i, ok, t };                       // shown this frame, confirmed by the host's state
    if (!ok) { G.lock[1] = true; sfx.wrong(); }
    if (pnet) pnet.event('a', { k: 'a', q: G.qid, i, t });
  }
  function watchdog() {
    if (!pnet || !net) return;
    const silent = pnet.silence();
    if (net.waiting && silent < WAIT_AFTER) {
      net.waiting = false;
      if (net.resume) net.resume(); else hideOverlay();
      net.resume = null;
      return;
    }
    if (silent > GIVE_UP_AFTER) { leftAlone('Your rival lost the connection or closed the game.'); return; }
    if (silent > WAIT_AFTER && !net.waiting) {
      net.waiting = true;
      const wasOpen = !overlay.classList.contains('hidden');
      const saved = wasOpen ? { t: ovTitle.textContent, x: ovText.textContent, a: ovActions, p: ovPrimary.textContent, s: ovSecondary.textContent } : null;
      net.resume = saved ? () => showActions(saved.t, saved.x, saved.p, saved.a.primary, saved.s, saved.a.secondary) : () => { if (state === 'paused') state = 'playing'; hideOverlay(); };
      showActions('Connection', 'Waiting for your rival…\nThe match ends if they do not come back.', 'Leave match', () => { leaveOnline(); openMenu(); }, null, null);
    }
  }
  function leftAlone(msg) {
    if (!net) return;
    leaveOnline();
    state = 'over';
    showActions('Match over', msg, 'Main menu', openMenu, null, null);
  }
  function leaveOnline() {
    const r = room;
    if (pnet) { try { pnet.destroy(); } catch (e) { /* already gone */ } pnet = null; }
    net = null; room = null;
    pingRaw.textContent = ''; pingEl.classList.add('hidden');
    if (r) r.leave().catch(() => {});
  }

  // ── flow ──
  function showPlay() {
    playEl.classList.remove('hidden');
    hudModeEl.classList.remove('hidden');
    playEl.classList.toggle('duo', mode === 'duo');
    shownQ = -1; shownKey = ''; hudEl.dataset.k = '';
    pads.forEach(p => { p.innerHTML = ''; });
    promptEl.textContent = ''; subjectEl.textContent = ''; noteEl.textContent = ''; flagEl.innerHTML = '';
  }
  function startLocal(m, seed) {
    leaveOnline();
    mode = m;
    newMatch(seed === undefined ? newSeed() : seed);
    if (m === 'solo' && !demoMode) store.set('played', numOr0(store.get('played', 0)) + 1);
    state = 'playing';
    hideOverlay();
    showPlay();
  }
  function finish() {
    state = 'over';
    if (G.solo) {
      const k = CFG.soloKey(), best = bestOf(), rec = G.score > best;
      if (rec && !demoMode) store.set(k, G.score);
      if (G.correct === G.total && !demoMode) store.set('perfect', numOr0(store.get('perfect', 0)) + 1);
      if (G.correct >= G.total * 0.7) sfx.win(); else sfx.lose();
      const miss = G.missed.slice(0, 4).map(CFG.missed).join('\n');
      const text = `${G.score} points · ${G.correct}/${G.total} right · best streak ${G.bestStreak}\n` +
        (rec && best > 0 ? 'New best score!' : `Best: ${Math.max(best, G.score)}`) + (miss ? `\nTo remember:\n${miss}` : '');
      showActions(CFG.soloTitle(G.correct, G.total), text, 'Play again', () => startLocal('solo'), 'Main menu', openMenu);
      return;
    }
    const nm = names(), w = G.mw;
    let title;
    if (w === 2) title = 'Draw!';
    else if (mode === 'duo') title = nm[w] + ' wins!';
    else title = isMine(w) ? 'You win!' : mode === 'cpu' ? 'The computer wins' : 'Your rival wins';
    const ord = order();
    let text = `Rounds ${G.wins[ord[0]]}–${G.wins[ord[1]]} · points ${G.tot[ord[0]]}–${G.tot[ord[1]]}`;
    if (mode === 'cpu') {
      const st = statsOf(level);
      if (w === 0) st.w++; else if (w === 1) st.l++;
      if (!demoMode) store.set('stats-' + level, st);
      text += `\n${LEVELS[level]}: ${st.w} wins · ${st.l} losses`;
    }
    if (w === 2 || mode === 'duo' || isMine(w)) sfx.win(); else sfx.lose();
    if (mode === 'online') {
      showActions(title, text, 'Rematch', () => {
        if (!room || !net || !pnet) return;
        net.againMe = true;
        pnet.event('again', { k: 'again' });
        if (net.host && net.againPeer) startRematch();
        else ovText.textContent = 'Waiting for your rival…';
      }, 'Leave', () => { leaveOnline(); openMenu(); });
    } else showActions(title, text, 'Play again', () => startLocal(mode), 'Main menu', openMenu);
  }
  function openMenu() {
    leaveOnline();
    state = 'menu';
    mode = 'solo';
    G = null;
    overlay.classList.add('hidden');
    playEl.classList.add('hidden');
    hudModeEl.classList.add('hidden');
    startEl.classList.remove('hidden');
    startEl.scrollTop = 0;
    paintSettings();
  }
  function paintSettings() {
    lvBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.level) === level)));
    dirBtns.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.dir) === soloDir)));
    btnRegion.textContent = 'Region: ' + REGIONS[region];
    btnRegion.setAttribute('aria-label', 'Region: ' + REGIONS[region] + ' (tap to change)');
    const best = bestOf(), st = statsOf(level);
    const parts = [];
    if (best) parts.push(`Best solo score (${REGIONS[region]}): ${best}`);
    if (st.w + st.l) parts.push(`${LEVELS[level]} CPU: ${st.w} wins · ${st.l} losses`);
    recordEl.textContent = parts.join(' · ');
  }
  function showActions(title, text, primary, onPrimary, secondary, onSecondary) {
    ovTitle.textContent = title;
    ovText.textContent = text;
    ovPrimary.textContent = primary;
    ovSecondary.textContent = secondary || '';
    ovSecondary.classList.toggle('hidden', !secondary);
    ovActions = { primary: onPrimary, secondary: onSecondary };
    overlay.classList.remove('hidden');
    startEl.classList.add('hidden');
    announce(title + '. ' + text.replace(/\n/g, ' '));
    setTimeout(() => { if (!overlay.classList.contains('hidden')) ovPrimary.focus({ preventScroll: true }); }, 0);
  }
  function hideOverlay() { overlay.classList.add('hidden'); startEl.classList.add('hidden'); }
  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    if (mode === 'online') {
      showActions('Online match', 'The match keeps running while this is open.', 'Back to the quiz', resume, 'Leave match', () => { leaveOnline(); openMenu(); });
    } else if (mode === 'solo') {
      showActions('Paused', `Card ${Math.max(1, G.qn)} of ${G.total} · ${G.score} points`, 'Resume', resume, 'Main menu', openMenu);
    } else {
      const ord = order(), nm = names();
      showActions('Paused', `Round ${G.round} · ${nm[ord[0]]} ${G.pts[ord[0]]} – ${G.pts[ord[1]]} ${nm[ord[1]]}`, 'Resume', resume, 'Main menu', openMenu);
    }
  }
  function resume() {
    if (state !== 'paused') return;
    state = 'playing';
    last = performance.now();
    hideOverlay();
  }
  function setSound(on) {
    soundOn = on; store.set('sound', on);
    btnSound.setAttribute('aria-pressed', String(on));
    btnSound.setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
  }

  // ── buttons ──
  function on(btn, fn) { btn.addEventListener('click', e => { audio(); sfx.click(); btn.blur(); fn(e); }); }
  lvBtns.forEach(b => on(b, () => { level = Number(b.dataset.level); store.set('level', level); paintSettings(); }));
  dirBtns.forEach(b => on(b, () => { soloDir = Number(b.dataset.dir); store.set('dir', soloDir); paintSettings(); }));
  on(btnRegion, () => { region = (region + 1) % REGIONS.length; store.set('region', region); paintSettings(); });
  on($('btn-solo'), () => startLocal('solo'));
  on($('btn-cpu'), () => startLocal('cpu'));
  on($('btn-duo'), () => startLocal('duo'));
  on($('btn-online'), () => {
    if (!window.PewPlayLobby) return;
    window.PewPlayLobby.open({ game: GAME_ID, max: 2, title: 'Play online', gameTitle: CFG.title, onReady: startOnline, onCancel: openMenu });
  });
  on(ovPrimary, () => ovActions.primary && ovActions.primary());
  on(ovSecondary, () => ovActions.secondary && ovActions.secondary());
  on(btnPause, () => { if (state === 'playing') pause(); else if (state === 'paused') resume(); });
  on(btnSound, () => setSound(!soundOn));
  // fullscreen: red button in the game, also in the menu; hidden when
  // unsupported (iPhone Safari) or refused (iframe without allowfullscreen)
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    const el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  on(btnFs, () => {
    try {
      let pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        const el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(() => btnFs.classList.add('hidden'));
    } catch (err) { btnFs.classList.add('hidden'); }
  });

  // online: whoever stays away too long leaves the match, so the other player is not stuck
  let awayTimer = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pause();
      if (room) awayTimer = setTimeout(() => {
        if (document.hidden && room) { leaveOnline(); state = 'over'; showActions('Match over', 'You were away too long and left the online match.', 'Main menu', openMenu, null, null); }
      }, GIVE_UP_AFTER);
    } else clearTimeout(awayTimer);
  });
  window.addEventListener('pagehide', () => leaveOnline());
  window.addEventListener('blur', () => { if (state === 'playing' && mode !== 'online' && !demoMode) pause(); });

  // ── loop ──
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (pnet) pnet.frame(dt);
    if (G) {
      const runs = !demoMode && (state === 'playing' || (mode === 'online' && state === 'paused'));
      if (runs) {
        if (mode === 'online' && net && !net.host) { if (G.phase !== 'over' && G.phase !== 'wait') G.t = Math.min(G.dur, G.t + dt); }
        else step(dt);
      }
      if (net) watchdog();
      render();
    }
    requestAnimationFrame(frame);
  }

  // ?demo=1..3 — frozen scenes for the store screenshots (fixed seeds, nothing saved):
  // 1 Solo card (Japan), 2 vs Computer reveal (France), 3 two players, reverse question (Paris)
  function startDemo(n) {
    demoMode = true;
    if (n === 1) {
      region = 0; soloDir = 0;
      startLocal('solo', 585);
      G.qid = 3; G.qn = 4; G.score = 640; G.streak = 3; G.bestStreak = 3; G.correct = 4;
      nextQuestion(); G.t = 2.4;
    } else if (n === 2) {
      startLocal('cpu', 71);
      G.qid = 3; G.qn = 4; G.pts = [180, 120]; G.wins = [1, 0];
      nextQuestion(); G.t = 3.1;
      answer(0, current().right, 3100);
    } else {
      startLocal('duo', 61);
      G.qid = 1; G.qn = 2; G.pts = [90, 90];
      nextQuestion(); G.t = 4.2;
      const wrong = [0, 1, 2, 3].find(i => i !== current().right);
      answer(1, wrong, 4200);
    }
    render();
  }
  setSound(soundOn);
  const demoN = Number(new URLSearchParams(location.search).get('demo'));
  if (demoN >= 1 && demoN <= 3) startDemo(demoN); else openMenu();
  requestAnimationFrame(t => { last = t; frame(t); });
})();
