// ================================================================
//  CAPITALS QUIZ — PewPlay
//  @bg #2a2118
//  @accent #c8963e
//  @files art.js flags.js capitals.js
//  @dirs flags
//  Quiz sulle capitali su una vecchia carta geografica: scheda con la
//  bandiera appuntata e quattro cartellini da viaggio come risposte.
//  "Qual è la capitale di…?" oppure "Di quale paese è capitale…?".
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp, rand } = PP;
  const A = PP.art;
  const GAME_ID = 'capitals-quiz';
  const FL = window.FLAGS, CAP = window.CAPITALS;
  const REGIONS = ['World', 'Europe', 'Asia', 'Africa', 'Americas', 'Oceania'];
  const QN = 12, TIME = 12;
  const SERIF = "Georgia, 'Times New Roman', serif";

  let region = 0, dir = 0, frozen = false;
  let G = null, geo = {}, btns = [];

  function pool() { return region ? CAP.filter(c => c[1] === REGIONS[region]) : CAP; }
  function newGame() {
    const p = PP.shuffle(pool().slice());
    G = { qs: p.slice(0, QN), qi: 0, opts: [], picked: -1, answered: false, time: TIME, score: 0, correct: 0, streak: 0, bestStreak: 0, feedT: 0, missed: [], cardIn: 0, over: false };
    makeOpts();
  }
  function makeOpts() {
    const q = G.qs[G.qi];
    // distrattori: preferibilmente dallo stesso continente
    const same = PP.shuffle(CAP.filter(c => c !== q && c[1] === q[1])), other = PP.shuffle(CAP.filter(c => c !== q && c[1] !== q[1]));
    const opts = [q, ...same.slice(0, 3)]; while (opts.length < 4) opts.push(other.pop());
    G.opts = PP.shuffle(opts); G.picked = -1; G.answered = false; G.time = TIME; G.cardIn = 0; G.feedT = 0;
    G.tilt = rand(-0.035, 0.035); G.tagTilt = [0, 1, 2, 3].map(() => rand(-0.03, 0.03));
  }
  function prep() { newGame(); }
  function start() { prep(); store.set('played', store.get('played', 0) + 1); }

  function answer(i) {
    if (G.answered || G.over) return;
    G.answered = true; G.picked = i; G.feedT = 0;
    const q = G.qs[G.qi], ok = i >= 0 && G.opts[i] === q;
    if (ok) {
      G.correct++; G.streak++; G.bestStreak = Math.max(G.bestStreak, G.streak);
      const pts = 100 + Math.round(G.time / TIME * 100) + Math.min(5, G.streak - 1) * 20; G.score += pts; G.lastPts = pts;
      sfx.tone(660, 0.1, 'triangle', 0.12); sfx.tone(990, 0.15, 'triangle', 0.1);
    } else { G.streak = 0; G.missed.push(q); G.lastPts = 0; sfx.tone(180, 0.3, 'sawtooth', 0.08); }
  }
  function next() {
    G.qi++;
    if (G.qi >= G.qs.length) return finish();
    makeOpts();
  }
  function finish() {
    G.over = true;
    const k = `best${region}${dir}`, best = store.get(k, 0), rec = G.score > best; if (rec) store.set(k, G.score);
    if (G.correct === G.qs.length) store.set('perfect', store.get('perfect', 0) + 1);
    G.correct >= G.qs.length * 0.7 ? sfx.win() : sfx.lose();
    PP.game.overDelay = 200;
    const miss = G.missed.slice(0, 4).map(c => `${c[0]}: ${c[3]}`).join(' · ');
    PP.result({ title: G.correct === G.qs.length ? 'Perfect atlas!' : G.correct >= 9 ? 'Well travelled!' : 'Keep exploring', score: G.score, label: 'points', record: rec && best > 0, best: Math.max(best, G.score),
      stats: [{ label: 'Correct', value: `${G.correct}/${G.qs.length}` }, { label: 'Best streak', value: G.bestStreak }], text: miss ? `To remember: ${miss}` : '' });
  }

  function update(dt) {
    if (!G || frozen || G.over) return;
    G.cardIn = Math.min(1, G.cardIn + dt * 3);
    if (!G.answered) { G.time -= dt; if (G.time <= 0) { G.time = 0; answer(-1); } }
    else { G.feedT += dt; if (G.feedT > 1.5) next(); }
  }

  // ── DISEGNO ─────────────────────────────────────
  function layout() {
    const W = PP.W, H = PP.H, land = W > H * 1.1;
    if (land) {
      const cw = Math.min(W * 0.42, 460), ch = Math.min(H - 140, cw * 0.78);
      geo = { W, H, land, card: { x: W * 0.27 - cw / 2 + 20, y: 80 + (H - 100 - ch) / 2, w: cw, h: ch } };
      const tw = Math.min(W * 0.4, 400), th = Math.min(74, (H - 140) / 4 - 14), tx = W * 0.72 - tw / 2;
      geo.tags = [0, 1, 2, 3].map(i => ({ x: tx, y: 90 + i * (th + 16) + (H - 100 - 4 * (th + 16)) / 2, w: tw, h: th }));
    } else {
      const cw = Math.min(W - 40, 420), ch = Math.min(H * 0.38, cw * 0.82);
      geo = { W, H, land, card: { x: (W - cw) / 2, y: 88, w: cw, h: ch } };
      const tw = Math.min(W - 40, 420), th = Math.min(66, (H - ch - 130) / 4 - 12);
      geo.tags = [0, 1, 2, 3].map(i => ({ x: (W - tw) / 2, y: 88 + ch + 22 + i * (th + 12), w: tw, h: th }));
    }
  }
  function mapBg(ctx) {
    const { W, H } = geo;
    A.drawSprite(ctx, 'oldmap', 0, 0, W, H, (c, w, h) => {
      c.fillStyle = '#d9c49a'; c.fillRect(0, 0, w, h);
      c.fillStyle = A.pat(c, 'paper', { color: '#d4bd8e', scale: 1 }); c.fillRect(0, 0, w, h);
      // "terre" fatte con rumore: macchie più scure con contorno
      const r = A.rng(17), n = A.fbm(9, 3, 5);
      const S = 8, cols = Math.ceil(w / S), rows = Math.ceil(h / S), lo = A.canvas(cols, rows), lc = lo.getContext('2d'), id = lc.createImageData(cols, rows);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const v = n(x * S * 0.9, y * S * 0.9), k = (y * cols + x) * 4;
        const land = clamp((v - 0.55) * 14, 0, 1), coast = clamp(1 - Math.abs(v - 0.56) * 60, 0, 1);
        id.data[k] = 110; id.data[k + 1] = 78; id.data[k + 2] = 40; id.data[k + 3] = Math.round(land * 60 + coast * 90);
      }
      lc.putImageData(id, 0, 0); c.imageSmoothingEnabled = true; c.drawImage(lo, 0, 0, cols * S, rows * S);
      // reticolo di meridiani e paralleli
      c.strokeStyle = 'rgba(90,60,30,.22)'; c.lineWidth = 1;
      for (let x = 0; x < w; x += w / 12) { c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + 20, h * 0.3, x - 20, h * 0.7, x, h); c.stroke(); }
      for (let y = 0; y < h; y += h / 8) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
      // rosa dei venti
      const cx = w * 0.88, cy = h * 0.82, R = Math.min(w, h) * 0.1;
      c.strokeStyle = 'rgba(90,50,20,.5)'; c.lineWidth = 1.5; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke(); c.beginPath(); c.arc(cx, cy, R * 0.85, 0, 7); c.stroke();
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, L = k % 2 ? R * 0.6 : R * 1.05; c.fillStyle = k % 2 ? 'rgba(90,50,20,.35)' : 'rgba(120,40,30,.55)'; c.beginPath(); c.moveTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L); c.lineTo(cx + Math.cos(a + 0.5) * R * 0.15, cy + Math.sin(a + 0.5) * R * 0.15); c.lineTo(cx + Math.cos(a - 0.5) * R * 0.15, cy + Math.sin(a - 0.5) * R * 0.15); c.fill(); }
      c.fillStyle = 'rgba(90,50,20,.7)'; c.font = `700 ${R * 0.3}px ${SERIF}`; c.textAlign = 'center'; c.fillText('N', cx, cy - R * 1.15);
      // macchie e bordi bruciati
      for (let i = 0; i < 14; i++) { const x = r() * w, y = r() * h, s = 20 + r() * 80; const g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, 'rgba(120,80,30,.12)'); g.addColorStop(1, 'rgba(120,80,30,0)'); c.fillStyle = g; c.fillRect(x - s, y - s, s * 2, s * 2); }
      const v = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75); v.addColorStop(0, 'rgba(60,30,10,0)'); v.addColorStop(1, 'rgba(60,30,10,.55)'); c.fillStyle = v; c.fillRect(0, 0, w, h);
    });
  }
  function paperCard(ctx, x, y, w, h, rot, col = '#f6efdc') {
    ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(rot);
    ctx.shadowColor = 'rgba(40,20,5,.45)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
    ctx.fillStyle = col; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.shadowColor = 'transparent';
    ctx.fillStyle = A.pat(ctx, 'paper', { color: col, scale: 0.7 }); ctx.globalAlpha = 0.6; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.globalAlpha = 1;
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(120,90,50,.15)'); ctx.fillStyle = g; ctx.fillRect(-w / 2, -h / 2, w, h);
    return () => ctx.restore();
  }
  function pin(ctx, x, y, r, col) {
    A.shadow(ctx, x + r * 0.5, y + r * 0.7, r * 0.9, r * 0.5, 0.4);
    A.ball(ctx, x, y, r, col, { light: 0.5 });
  }
  function drawCard(ctx) {
    const c = geo.card, q = G.qs[G.qi], e = PP.easeOut(G.cardIn), dy = (1 - e) * -40;
    ctx.globalAlpha = e;
    const done = paperCard(ctx, c.x, c.y + dy, c.w, c.h, G.tilt);
    const w = c.w, h = c.h;
    // timbro e intestazione
    ctx.fillStyle = 'rgba(120,40,30,.75)'; ctx.font = `700 ${Math.min(14, w * 0.035)}px ${SERIF}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(`No. ${String(G.qi + 1).padStart(2, '0')} / ${G.qs.length}`, -w / 2 + 16, -h / 2 + 18);
    ctx.textAlign = 'right'; ctx.fillText(q[1].toUpperCase(), w / 2 - 16, -h / 2 + 18);
    ctx.strokeStyle = 'rgba(120,40,30,.3)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-w / 2 + 14, -h / 2 + 30); ctx.lineTo(w / 2 - 14, -h / 2 + 30); ctx.stroke();
    // bandiera appuntata
    const fw = Math.min(w * 0.5, (h - 130) * 1.33), fh = fw * 0.75, fx = -fw / 2, fy = -h / 2 + 44;
    ctx.save(); ctx.translate(0, fy + fh / 2); ctx.rotate(-G.tilt * 1.5);
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3; ctx.fillStyle = '#fff'; ctx.fillRect(fx - 5, -fh / 2 - 5, fw + 10, fh + 10); ctx.shadowColor = 'transparent';
    if (dir === 1 && !G.answered) {
      ctx.fillStyle = '#cbb88e'; ctx.fillRect(fx, -fh / 2, fw, fh);
      ctx.strokeStyle = 'rgba(90,60,30,.4)'; ctx.beginPath(); ctx.moveTo(fx, -fh / 2); ctx.lineTo(0, 0); ctx.lineTo(fx + fw, -fh / 2); ctx.stroke();
      ctx.fillStyle = '#8a2a1e'; ctx.beginPath(); ctx.arc(0, 0, fh * 0.14, 0, 7); ctx.fill();
      ctx.fillStyle = '#f0d8b0'; ctx.font = `700 ${fh * 0.16}px ${SERIF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', 0, 1);
    } else FL.draw(ctx, q, fx, -fh / 2, fw, fh);
    pin(ctx, 0, -fh / 2 - 2, Math.max(5, fw * 0.035), '#c8302a');
    ctx.restore();
    // domanda
    const qy = fy + fh + 22, big = Math.min(30, w * 0.075);
    ctx.textAlign = 'center'; ctx.fillStyle = '#5a4630'; ctx.font = `italic ${Math.min(16, w * 0.04)}px ${SERIF}`;
    ctx.fillText(dir === 0 ? 'What is the capital of' : 'Which country has this capital?', 0, qy);
    ctx.fillStyle = '#2a1e12'; ctx.font = `700 ${big}px ${SERIF}`;
    let t = dir === 0 ? q[0] : q[3]; ctx.fillText(fit(ctx, t, w - 30, big), 0, qy + big * 1.1);
    done(); ctx.globalAlpha = 1;
  }
  function fit(ctx, t, maxW, size) { let s = size; while (ctx.measureText(t).width > maxW && s > 10) { s -= 1; ctx.font = ctx.font.replace(/\d+(\.\d+)?px/, `${s}px`); } return t; }
  function drawTag(ctx, i) {
    const t = geo.tags[i], o = G.opts[i], q = G.qs[G.qi];
    const isRight = o === q, show = G.answered;
    let col = '#efe2c0';
    if (show && isRight) col = '#cfe8b0'; else if (show && i === G.picked) col = '#f0b8a8';
    const appear = clamp(G.cardIn * 1.4 - i * 0.12, 0, 1), dx = (1 - PP.easeOut(appear)) * 60;
    ctx.globalAlpha = appear;
    const done = paperCard(ctx, t.x + dx, t.y, t.w, t.h, G.tagTilt[i] + (show && i === G.picked && !isRight ? Math.sin(G.feedT * 30) * 0.02 * Math.max(0, 1 - G.feedT * 2) : 0), col);
    const w = t.w, h = t.h;
    // occhiello con spago
    ctx.fillStyle = '#b08a4a'; ctx.beginPath(); ctx.arc(-w / 2 + h * 0.42, 0, h * 0.17, 0, 7); ctx.fill();
    ctx.fillStyle = '#3a2a18'; ctx.beginPath(); ctx.arc(-w / 2 + h * 0.42, 0, h * 0.09, 0, 7); ctx.fill();
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-w / 2 + h * 0.42, 0); ctx.bezierCurveTo(-w / 2, -h * 0.2, -w / 2 - 20, h * 0.4, -w / 2 - 30, h * 0.2); ctx.stroke();
    ctx.strokeStyle = 'rgba(90,60,30,.35)'; ctx.setLineDash([4, 4]); ctx.strokeRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12); ctx.setLineDash([]);
    // lettera e testo
    ctx.fillStyle = 'rgba(120,40,30,.8)'; ctx.font = `700 ${h * 0.24}px ${SERIF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('ABCD'[i], -w / 2 + h * 0.95, 0);
    const label = dir === 0 ? o[3] : o[0], size = Math.min(24, h * 0.36);
    ctx.fillStyle = '#2a1e12'; ctx.font = `700 ${size}px ${SERIF}`; ctx.textAlign = 'left';
    fit(ctx, label, w - h * 1.35 - 50, size); ctx.fillText(label, -w / 2 + h * 1.25, 1);
    if (show && (isRight || i === G.picked)) {
      ctx.save(); ctx.translate(w / 2 - h * 0.55, 0); ctx.rotate(-0.25);
      ctx.strokeStyle = isRight ? 'rgba(40,110,40,.85)' : 'rgba(170,30,20,.85)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, h * 0.32, 0, 7); ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle; ctx.font = `900 ${h * 0.3}px ${SERIF}`; ctx.textAlign = 'center'; ctx.fillText(isRight ? '✓' : '✗', 0, 1);
      ctx.restore();
    }
    done(); ctx.globalAlpha = 1;
    return { x: t.x, y: t.y, w: t.w, h: t.h, i };
  }
  function hud(ctx) {
    const { W } = geo;
    // targhetta di ottone con punti e serie
    A.panel(ctx, 14, 12, 170, 48, 10, '#8a6a2a', { depth: 3 });
    const g = ctx.createLinearGradient(0, 12, 0, 60); g.addColorStop(0, 'rgba(255,240,190,.45)'); g.addColorStop(1, 'rgba(80,50,10,.2)'); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(14, 12, 170, 48, 10); ctx.fill();
    PP.text(`${G.score}`, 30, 36, 22, '#2a1a08', 'left', 900);
    PP.text(G.streak > 1 ? `×${G.streak} streak` : 'points', 172, 36, 12, '#3a2810', 'right', 800);
    // clessidra / barra del tempo
    const port = !geo.land && W - 330 < 80, bw = port ? W - 70 : Math.min(260, W - 330), bx = port ? 16 : W / 2 - bw / 2, by = port ? 64 : 28;
    ctx.save(); ctx.translate(0, by - 28);
    {
      ctx.fillStyle = 'rgba(60,35,15,.55)'; ctx.beginPath(); ctx.roundRect(bx, 28, bw, 14, 7); ctx.fill();
      const f = clamp(G.time / TIME, 0, 1); ctx.fillStyle = f < 0.3 ? '#b8382a' : '#c8963e'; ctx.beginPath(); ctx.roundRect(bx + 2, 30, (bw - 4) * f, 10, 5); ctx.fill();
      PP.text(`${Math.ceil(G.time)}s`, bx + bw + 18, 35, 13, '#3a2410', 'center', 900);
    }
    ctx.restore();
    if (G.answered && G.lastPts) { ctx.globalAlpha = clamp(1.5 - G.feedT, 0, 1); PP.text(`+${G.lastPts}`, 100, 78 - G.feedT * 10, 18, '#2a6a20', 'center', 900); ctx.globalAlpha = 1; }
  }
  function draw(ctx, W, H) {
    if (!G) prep();
    layout(); mapBg(ctx);
    if (G.over && !frozen) { hud(ctx); return; }
    drawCard(ctx);
    btns = [0, 1, 2, 3].map(i => drawTag(ctx, i));
    hud(ctx);
    if (G.answered && G.picked !== -2) {
      const q = G.qs[G.qi], ok = G.picked >= 0 && G.opts[G.picked] === q;
      if (!ok) { const c = geo.card; PP.text(G.picked < 0 ? `Time! ${q[3]} is the capital of ${q[0]}` : `${q[3]} is the capital of ${q[0]}`, W / 2, H - 16, 14, '#3a1a10', 'center', 800); void c; }
    }
  }

  // ── INPUT ───────────────────────────────────────
  function pointerDown(p) {
    if (!G || G.answered || frozen) return;
    for (const b of btns) if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { answer(b.i); return; }
  }
  function keyDown(code) {
    if (!G || frozen) return;
    const k = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, KeyA: 0, KeyB: 1, KeyC: 2, KeyD: 3 }[code];
    if (k !== undefined && !G.answered) answer(k);
    else if ((code === 'Enter' || code === 'Space') && G.answered) { G.feedT = 99; }
  }

  function demo(n) {
    dir = n === 2 ? 1 : 0; region = n === 3 ? 1 : 0; start(); frozen = false;
    const find = name => CAP.find(c => c[0] === name);
    const qs = { 1: 'Japan', 2: 'Canada', 3: 'Portugal' };
    const q = find(qs[n] || 'Japan'); G.qs[0] = q; makeOpts(); G.qi = n === 1 ? 4 : n === 2 ? 7 : 10; G.qs[G.qi] = q;
    G.score = [0, 820, 1450, 2140][n]; G.streak = [0, 3, 1, 6][n]; G.time = [0, 8.4, 5.1, 9.3][n]; G.cardIn = 1;
    if (n === 3) { const i = G.opts.indexOf(q); G.answered = true; G.picked = i; G.feedT = 0.3; G.lastPts = 280; }
    if (n === 2) { const wrong = G.opts.findIndex(o => o !== q); G.answered = true; G.picked = wrong; G.feedT = 0.4; }
    frozen = true;
  }
  function icon(c, S) {
    c.fillStyle = '#d9c49a'; c.fillRect(0, 0, S, S); c.fillStyle = A.pat(c, 'paper', { color: '#d4bd8e', scale: 1 }); c.fillRect(0, 0, S, S);
    c.strokeStyle = 'rgba(90,60,30,.3)'; for (let k = 1; k < 4; k++) { c.beginPath(); c.moveTo(0, k * S / 4); c.lineTo(S, k * S / 4); c.moveTo(k * S / 4, 0); c.lineTo(k * S / 4, S); c.stroke(); }
    // spillo sulla mappa con stella della capitale
    c.fillStyle = '#7a2a1e'; c.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, r = k % 2 ? S * 0.11 : S * 0.26; c.lineTo(S / 2 + Math.cos(a) * r, S * 0.58 + Math.sin(a) * r); } c.closePath(); c.fill();
    c.strokeStyle = '#555'; c.lineWidth = S * 0.03; c.beginPath(); c.moveTo(S * 0.5, S * 0.55); c.lineTo(S * 0.62, S * 0.22); c.stroke();
    A.ball(c, S * 0.64, S * 0.2, S * 0.1, '#c8302a', { light: 0.5 });
  }

  PP.run({
    id: GAME_ID,
    title: 'Capitals Quiz',
    intro: 'Twelve countries, four answers each, twelve seconds per card.\nAnswer quickly for bonus points and keep your streak alive.',
    stats: () => [{ label: 'Best', value: store.get(`best${region}${dir}`, 0), hi: true }, { label: 'Perfect rounds', value: store.get('perfect', 0) }, { label: 'Rounds', value: store.get('played', 0) }],
    choices: () => [
      { label: 'Question', style: 'cards', value: dir, onChange: i => { dir = i; PP.showMain(); }, options: [{ label: 'Find the capital', desc: 'See the country and its flag, pick the capital' }, { label: 'Find the country', desc: 'See the capital, pick the country it belongs to' }] },
      { label: 'Region', options: REGIONS, value: region, onChange: i => { region = i; PP.showMain(); } },
    ],
    playLabel: 'Start the tour',
    pauseText: () => `Card ${G.qi + 1} of ${G.qs.length} · ${G.score} points`,
    init() { region = store.get('region', 0); dir = store.get('dir', 0); },
    start() { frozen = false; store.set('region', region); store.set('dir', dir); start(); },
    update, draw, pointerDown, keyDown, demo, icon,
  });
})();
