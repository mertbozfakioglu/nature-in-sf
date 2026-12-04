(function () {
  'use strict';
  const { Sim, SPECIES, KEYS, PLOT, MNAMES, calendar } = window.Eco;
  const { drawPlant, drawShadows, makeSoil, makeCracks, drawMarks } = window.Render;
  const TAU = Math.PI * 2;
  const $ = (id) => document.getElementById(id);

  const SAVE_KEY = 'footsteps-of-spring-v1';
  const SEC_PER_DAY = 1.6;           // at 1x a year takes ~10 minutes
  const SPEEDS = [1, 3, 8];
  const STEP = 0.25;                 // days per simulation step

  /* ---------------- state ---------------- */
  let sim = load() || new Sim();
  let speedIdx = 0;
  let paused = true;
  let simAcc = 0;

  const canvas = $('plot');
  const ctx = canvas.getContext('2d');
  let front = document.createElement('canvas'), back = document.createElement('canvas');
  let fctx = front.getContext('2d'), bctx = back.getContext('2d');
  let size = 0, k = 1, dpr = 1, soil = null, cracks = null;
  let staticDirty = true, lastStatic = -1e9;

  let pluck = null;       // active press
  let settles = [];       // plants easing back after a released press
  let uproots = [];       // plants flying out of the ground
  let particles = [];
  let drops = [], ripples = [];

  // The iOS app provides NativeStore (a file in Application Support); browsers use localStorage.
  const store = window.NativeStore || {
    get: (key) => localStorage.getItem(key),
    set: (key, v) => localStorage.setItem(key, v)
  };
  function load() {
    try { const s = store.get(SAVE_KEY); return s ? new Sim(s) : null; } catch (e) { return null; }
  }
  function save() { try { store.set(SAVE_KEY, sim.serialize()); } catch (e) { /* storage full or blocked */ } }
  window.__saveNow = save;
  setInterval(save, 5000);
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

  /* ---------------- layout ---------------- */
  function resize() {
    const st = $('stage').getBoundingClientRect();
    const css = Math.floor(Math.max(200, Math.min(st.width, st.height, 760)));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.style.width = canvas.style.height = css + 'px';
    const px = Math.round(css * dpr);
    if (px === size) return;
    size = px;
    canvas.width = canvas.height = front.width = front.height = back.width = back.height = size;
    k = size / PLOT;
    soil = makeSoil(size, k);
    cracks = makeCracks(size, k);
    job = null;
    renderNow();
    drops = [];
  }
  addEventListener('resize', resize);

  /* ---------------- audio ---------------- */
  const Snd = {
    ac: null, on: false, rain: null, wind: null, noise: null,
    init() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = this.ac = new AC();
      const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; d[i] = w; last = last * 0.98 + w * 0.02; }
      this.noise = buf;
      const loop = (filterType, f, q) => {
        const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
        const fl = ac.createBiquadFilter(); fl.type = filterType; fl.frequency.value = f; fl.Q.value = q;
        const g = ac.createGain(); g.gain.value = 0;
        src.connect(fl); fl.connect(g); g.connect(ac.destination); src.start();
        return g;
      };
      this.rain = loop('bandpass', 2200, 0.4);
      this.wind = loop('lowpass', 320, 0.7);
    },
    toggle() {
      if (!this.ac) this.init();
      if (!this.ac) return false;
      this.on = !this.on;
      if (this.on) this.ac.resume();
      return this.on;
    },
    tick(t) {
      if (!this.ac) return;
      const now = this.ac.currentTime;
      const rain = this.on && sim.rainToday && !paused ? 0.07 : 0;
      const wind = this.on ? 0.02 + 0.015 * Math.sin(t / 5300) + 0.01 * Math.sin(t / 1700) + (sim.fogToday ? 0.01 : 0) : 0;
      this.rain.gain.setTargetAtTime(rain, now, 0.8);
      this.wind.gain.setTargetAtTime(wind, now, 0.8);
    },
    pluck(st) {
      if (!this.on || !this.ac) return;
      const ac = this.ac, t = ac.currentTime;
      const src = ac.createBufferSource(); src.buffer = this.noise;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500 + 900 * (1 - st); bp.Q.value = 0.9;
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35 + 0.3 * st, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12 + 0.3 * st);
      src.connect(bp); bp.connect(g); g.connect(ac.destination);
      src.start(t, Math.random()); src.stop(t + 0.5);
      const o = ac.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(160 - 60 * st, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.18);
      const og = ac.createGain(); og.gain.setValueAtTime(0.25 + 0.25 * st, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(og); og.connect(ac.destination); o.start(t); o.stop(t + 0.25);
    }
  };

  /* ---------------- haptics ---------------- */
  // The iOS app provides NativeHaptics (Core Haptics); Android browsers get navigator.vibrate.
  const NH = window.NativeHaptics;
  const canVibrate = !NH && 'vibrate' in navigator;
  function vibeHold(durMs, st) {
    if (NH) { NH.hold(durMs, st); return; }
    if (!canVibrate) return;
    // pulse train: stronger plants -> longer pulses, shorter gaps; builds toward the end
    const pat = [];
    let t = 0;
    while (t < durMs) {
      const prog = t / durMs;
      const on = Math.round(5 + 22 * st + 25 * prog * (0.4 + st));
      const off = Math.round(Math.max(14, 95 - 55 * st - 40 * prog));
      pat.push(on, off);
      t += on + off;
    }
    navigator.vibrate(pat);
  }
  function vibeStop() { if (NH) NH.stop(); else if (canVibrate) navigator.vibrate(0); }
  function vibePop(st) { if (NH) NH.pop(st); else if (canVibrate) navigator.vibrate([Math.round(25 + 70 * st)]); }
  function vibeTick() { if (NH) NH.tap(); }

  /* ---------------- static layer ----------------
     Soil and plants are painted into a back buffer a few milliseconds per
     frame, then swapped in, so dense plots never stall the animation. */
  let job = null, gen = 0, frontGen = 0;

  function startStatic() {
    const g = bctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.drawImage(soil, 0, 0);
    const m = sim.moist;
    g.fillStyle = `rgba(52,32,20,${0.34 * m})`;
    g.fillRect(0, 0, size, size);
    const crack = Math.max(0, Math.min(1, (0.2 - m) / 0.16));
    if (crack > 0) { g.globalAlpha = crack * 0.85; g.drawImage(cracks, 0, 0); g.globalAlpha = 1; }
    drawMarks(g, sim.marks, k);
    const vis = sim.plants.filter((p) => (p.stage === 'active' || p.stage === 'dry') && !p.plucking);
    vis.sort((a, b) => (a.stage === 'dry') === (b.stage === 'dry') ? a.h - b.h : a.stage === 'dry' ? -1 : 1);
    drawShadows(g, vis, k);
    job = { list: vis, i: 0, gen: ++gen };
    staticDirty = false;
  }

  function continueStatic(budget) {
    const g = bctx, t0 = performance.now();
    while (job.i < job.list.length) {
      const p = job.list[job.i++];
      if (!p.plucking && p.stage !== 'gone') drawPlant(g, p, k);
      if ((job.i & 7) === 0 && performance.now() - t0 > budget) return;
    }
    // twine and stakes
    const inset = 1.2 * k;
    g.strokeStyle = 'rgba(232,220,190,0.75)'; g.lineWidth = Math.max(1, 0.25 * k);
    g.strokeRect(inset, inset, size - inset * 2, size - inset * 2);
    for (const [x, y] of [[inset, inset], [size - inset, inset], [inset, size - inset], [size - inset, size - inset]]) {
      const s = 1.6 * k;
      g.fillStyle = 'rgba(40,24,12,0.3)'; g.fillRect(x - s / 2 + 0.4 * k, y - s / 2 + 0.6 * k, s, s);
      g.fillStyle = '#9a7650'; g.fillRect(x - s / 2, y - s / 2, s, s);
      g.fillStyle = '#b58f64'; g.fillRect(x - s / 2, y - s / 2, s, s * 0.35);
    }
    [front, back] = [back, front];
    [fctx, bctx] = [bctx, fctx];
    frontGen = job.gen;
    job = null;
  }

  function renderNow() { startStatic(); continueStatic(Infinity); }

  /* ---------------- interaction ---------------- */
  const label = $('label');
  let labelTimer = 0;

  function toCm(e) {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * PLOT, (e.clientY - r.top) / r.height * PLOT];
  }
  function toScreen(x, y) {
    const r = canvas.getBoundingClientRect();
    return [r.left + x / PLOT * r.width, r.top + y / PLOT * r.height];
  }

  function describe(p) {
    const d = SPECIES[p.sp];
    return `<b>${d.name}</b><span class="tag ${d.native ? 'native' : 'invasive'}">${d.native ? 'native' : 'invasive'}</span><br>` +
      `<i>${d.sci}</i> · ${sim.status(p)}`;
  }

  function showLabel(html, x, y, ms) {
    label.innerHTML = html;
    label.classList.add('show');
    const w = label.offsetWidth, h = label.offsetHeight;
    label.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px';
    label.style.top = Math.max(8, y - h - 18) + 'px';
    clearTimeout(labelTimer);
    if (ms) labelTimer = setTimeout(hideLabel, ms);
  }
  function hideLabel() { label.classList.remove('show'); }

  let toastTimer = 0;
  function toast(msg, ms) {
    const t = $('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms || 4000);
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    if (pluck) return;
    const [x, y] = toCm(e);
    const p = sim.hitTest(x, y);
    if (!p) { hideLabel(); return; }
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const dur = sim.pluckTime(p) * 1000;
    const st = sim.pluckStrength(p);
    pluck = { p, t0: performance.now(), dur, st, id: e.pointerId, x, y, type: e.pointerType };
    p.plucking = true;
    renderNow();
    vibeHold(dur, st);
    hideLabel();
  });

  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = toCm(e);
    if (pluck) {
      if (e.pointerId !== pluck.id) return;
      const reach = Math.max(pluck.p.r, 3) * 1.6;
      if (Math.hypot(x - pluck.p.x, y - pluck.p.y) > reach) release(false);
      return;
    }
    if (e.pointerType === 'mouse') {
      const p = sim.hitTest(x, y);
      if (p) showLabel(describe(p), e.clientX, e.clientY - 6, 0); else hideLabel();
    }
  });

  const end = (e) => { if (pluck && e.pointerId === pluck.id) release(true); };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', (e) => { if (pluck && e.pointerId === pluck.id) release(false); });
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hideLabel(); });

  function pluckScale(prog) { return 1 + 0.38 * (1 - Math.pow(1 - prog, 2)); }

  function release(identify) {
    const pl = pluck; pluck = null;
    vibeStop();
    const held = performance.now() - pl.t0;
    const prog = Math.min(1, held / pl.dur);
    settles.push({ p: pl.p, from: pluckScale(prog), t0: performance.now() });
    if (identify && (held < 450 || pl.type !== 'mouse')) {
      const [sx, sy] = toScreen(pl.p.x, pl.p.y - pl.p.r);
      showLabel(describe(pl.p), sx, sy, 3200);
      vibeTick();
    }
  }

  const PULL_NOTES = {
    bulb: 'The stem snapped above the bulb. It will try again.',
    root: 'The root broke off below ground. It may resprout.'
  };

  function complete() {
    const pl = pluck; pluck = null;
    const p = pl.p;
    const snap = Object.assign({}, p, { plucking: false });
    const res = sim.pull(p);
    p.plucking = false;
    uproots.push({ p: snap, t0: performance.now(), st: pl.st, from: pluckScale(1), left: res.left });
    const n = Math.round(6 + 22 * pl.st);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = (0.02 + Math.random() * 0.09) * (0.6 + pl.st) * k;
      particles.push({
        x: snap.x * k, y: snap.y * k, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        z: 0, vz: (0.05 + Math.random() * 0.12) * k, life: 0, max: 500 + Math.random() * 500,
        s: (0.2 + Math.random() * 0.45) * k, c: Math.random() < 0.6 ? '#6b4c34' : '#9c7c5c'
      });
    }
    vibePop(pl.st);
    Snd.pluck(pl.st);
    job = null;
    staticDirty = true;
    const def = SPECIES[snap.sp];
    const [sx, sy] = toScreen(snap.x, snap.y - snap.r);
    let html = `Pulled <b>${def.name.toLowerCase()}</b>`;
    if (def.native) html += '<br><i>A native — it was helping.</i>';
    else if (res.left) html += `<br><i>${PULL_NOTES[res.left]}</i>`;
    if (snap.stage !== 'dry') showLabel(html, sx, sy, 2600);
    if (sim.pulled === 1) toast('Pulling is easier when the clay is wet. After a winter rain, roots come out whole.', 6000);
  }

  /* ---------------- frame ---------------- */
  const TINT = [ // by water month
    [230, 170, 110, 0.05], [200, 180, 170, 0.04], [140, 160, 190, 0.07], [130, 150, 190, 0.08],
    [170, 190, 200, 0.05], [255, 245, 210, 0.03], [255, 240, 190, 0.03], [255, 225, 160, 0.05],
    [255, 205, 130, 0.07], [255, 200, 120, 0.08], [250, 195, 120, 0.08], [240, 185, 120, 0.07]
  ];

  let last = performance.now();
  let hudTimer = 0;

  function frame(t) {
    const dt = Math.min(100, t - last); last = t;

    if (!paused) {
      simAcc += dt / 1000 * SPEEDS[speedIdx] / SEC_PER_DAY;
      let steps = 0;
      while (simAcc >= STEP && steps < 12) { sim.step(STEP); simAcc -= STEP; steps++; staticDirty = true; }
      if (steps >= 12) simAcc = 0;
      while (sim.events.length) handleEvent(sim.events.shift());
    }

    if (pluck && t - pluck.t0 >= pluck.dur) complete();
    if (!job && staticDirty && t - lastStatic > 150) { startStatic(); lastStatic = t; }
    if (job) continueStatic(6);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(front, 0, 0);

    drawSettles(t);
    if (pluck) drawPluck(t);
    drawUproots(t);
    drawParticles(dt);
    drawWeather(t, dt);

    const tn = TINT[calendar(sim.day).wm];
    ctx.fillStyle = `rgba(${tn[0]},${tn[1]},${tn[2]},${tn[3]})`;
    ctx.fillRect(0, 0, size, size);

    Snd.tick(t);
    if (t - hudTimer > 250) { hud(); hudTimer = t; }
    requestAnimationFrame(frame);
  }

  function drawPlantAt(p, sc, ox, oy, alpha) {
    const cx = p.x * k, cy = p.y * k;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx + ox, cy + oy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    drawPlant(ctx, p, k);
    ctx.restore();
  }

  function drawLiftShadow(p, sc, lift, alpha) {
    const r = Math.max(1, p.r * k * 0.85 * sc);
    ctx.fillStyle = `rgba(48,30,16,${0.2 * alpha})`;
    ctx.beginPath();
    ctx.arc((p.x + p.h * 0.1) * k + lift * 0.6, (p.y + p.h * 0.16) * k + lift, r, 0, TAU);
    ctx.fill();
  }

  function drawPluck(t) {
    const pl = pluck, p = pl.p;
    const prog = Math.min(1, (t - pl.t0) / pl.dur);
    const sc = pluckScale(prog);
    const amp = (0.4 + 1.6 * pl.st) * dpr * prog;
    const ox = Math.sin(t * 0.09) * amp, oy = Math.cos(t * 0.071) * amp;
    // loosened soil ring
    ctx.strokeStyle = `rgba(70,46,30,${0.25 * prog})`;
    ctx.lineWidth = Math.max(1, 0.5 * k * prog);
    ctx.beginPath(); ctx.arc(p.x * k, p.y * k, Math.max(2, p.r * k * 0.35), 0, TAU); ctx.stroke();
    drawLiftShadow(p, sc, prog * 2 * dpr, 1);
    drawPlantAt(p, sc, ox, oy, 1);
    // a faint progress ring
    ctx.strokeStyle = 'rgba(250,244,230,0.45)';
    ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath();
    ctx.arc(p.x * k, p.y * k, Math.max(4 * dpr, p.r * k * sc + 3 * dpr), -Math.PI / 2, -Math.PI / 2 + TAU * prog);
    ctx.stroke();
  }

  function drawSettles(t) {
    settles = settles.filter((s) => {
      const u = Math.min(1, (t - s.t0) / 220);
      if (s.p.stage === 'gone') { s.p.plucking = false; return false; }
      if (u >= 1 && !s.need) { s.p.plucking = false; staticDirty = true; s.need = gen + 1; }
      if (s.need && frontGen >= s.need) return false;
      const sc = s.from + (1 - s.from) * (1 - Math.pow(1 - u, 3));
      drawLiftShadow(s.p, sc, 0, 1);
      drawPlantAt(s.p, sc, 0, 0, 1);
      return true;
    });
  }

  function drawUproots(t) {
    uproots = uproots.filter((u) => {
      const a = (t - u.t0) / 750;
      if (a >= 1) return false;
      const e = 1 - Math.pow(1 - a, 2);
      const sc = u.from + 0.55 * e;
      const lift = e * 14 * dpr;
      const alpha = 1 - a;
      const p = u.p, cx = p.x * k, cy = p.y * k;
      drawLiftShadow(p, sc * (1 - 0.3 * e), lift * 2, alpha * 0.8);
      // roots and the clod of clay that comes with them
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(0, -lift);
      const R = window.Render.rng(p.seed + 1);
      ctx.strokeStyle = '#d8c6a4'; ctx.lineCap = 'round';
      const roots = p.sp === 'catsear' || p.sp === 'footsteps' ? 1 : 7;
      for (let i = 0; i < roots; i++) {
        const b = R() * TAU, l = (roots === 1 ? 0.5 : 0.35 + R() * 0.3) * Math.max(3, p.r) * k * sc;
        ctx.lineWidth = Math.max(1, (roots === 1 ? 0.6 : 0.15) * k);
        ctx.beginPath(); ctx.moveTo(cx, cy);
        ctx.quadraticCurveTo(cx + Math.cos(b + 0.5) * l * 0.5, cy + Math.sin(b + 0.5) * l * 0.5, cx + Math.cos(b) * l, cy + Math.sin(b) * l);
        ctx.stroke();
      }
      if (p.stage !== 'dry') {
        ctx.fillStyle = '#6e4f37';
        ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.5, (0.6 + p.r * 0.12) * k * sc), 0, TAU); ctx.fill();
      }
      ctx.restore();
      drawPlantAt(p, sc, 0, -lift, alpha);
      return true;
    });
  }

  function drawParticles(dt) {
    particles = particles.filter((q) => {
      q.life += dt;
      if (q.life > q.max) return false;
      const f = dt / 16;
      q.x += q.vx * f; q.y += q.vy * f; q.vx *= 0.92; q.vy *= 0.92;
      q.z = Math.max(0, q.z + q.vz * f); q.vz -= 0.02 * k * f;
      const a = 1 - q.life / q.max;
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(40,24,12,0.3)';
      ctx.fillRect(q.x + q.z * 0.3, q.y + q.z * 0.5, q.s, q.s);
      ctx.fillStyle = q.c;
      ctx.fillRect(q.x, q.y - q.z, q.s, q.s);
      ctx.globalAlpha = 1;
      return true;
    });
  }

  function drawWeather(t, dt) {
    const f = dt / 16;
    if (sim.rainToday) {
      while (drops.length < 70) drops.push({ x: Math.random() * size * 1.2, y: Math.random() * size - size, v: (6 + Math.random() * 5) * dpr });
      ctx.strokeStyle = 'rgba(215,225,238,0.32)'; ctx.lineWidth = Math.max(1, dpr * 0.8);
      ctx.beginPath();
      for (const d of drops) {
        const sp = paused ? 0.15 : 1;
        d.y += d.v * f * sp; d.x -= d.v * 0.25 * f * sp;
        if (d.y > size) {
          if (Math.random() < 0.5) ripples.push({ x: d.x, y: Math.random() * size, life: 0 });
          d.y = -Math.random() * 40; d.x = Math.random() * size * 1.2;
        }
        ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + 3 * dpr, d.y - 12 * dpr);
      }
      ctx.stroke();
    } else drops.length = 0;
    ripples = ripples.filter((r) => {
      r.life += dt;
      if (r.life > 500) return false;
      const u = r.life / 500;
      ctx.strokeStyle = `rgba(220,230,240,${0.35 * (1 - u)})`; ctx.lineWidth = dpr * 0.8;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, (1 + 5 * u) * dpr, (0.6 + 3 * u) * dpr, 0, 0, TAU); ctx.stroke();
      return true;
    });
    if (sim.fogToday) {
      for (let i = 0; i < 4; i++) {
        const x = ((t * 0.006 * (1 + i * 0.3) + i * size * 0.37) % (size * 1.6)) - size * 0.3;
        const y = size * (0.2 + 0.22 * i);
        const r = size * 0.55;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(240,240,236,0.22)'); g.addColorStop(1, 'rgba(240,240,236,0)');
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
  }

  /* ---------------- HUD ---------------- */
  function hud() {
    const c = calendar(sim.day);
    const part = c.dom < 10 ? 'early' : c.dom < 20 ? 'mid' : 'late';
    const m = sim.moist;
    const soilTxt = m > 0.7 ? 'soil soaked — roots slip out' : m > 0.45 ? 'soil moist' : m > 0.25 ? 'soil drying' : m > 0.1 ? 'clay dry and hard' : 'clay baked and cracked';
    const wx = sim.rainToday ? 'rain' : sim.fogToday ? 'fog' : (c.wm >= 2 && c.wm <= 5 ? 'clear and cool' : 'clear');
    $('when').firstChild.nodeValue = `Year ${c.year + 1} · ${part} ${MNAMES[c.wm]}`;
    $('weather').textContent = `${wx} · ${soilTxt}`;
    const n = Math.round(sim.cover.native * 100), i = Math.round(sim.cover.invasive * 100);
    $('barN').style.width = n + '%'; $('barI').style.width = i + '%';
    $('pctN').textContent = n + '%'; $('pctI').textContent = i + '%'; $('pctB').textContent = Math.max(0, 100 - n - i) + '%';
  }

  function handleEvent(ev) {
    if (ev.type === 'year') {
      const n = Math.round(ev.native * 100), i = Math.round(ev.invasive * 100);
      toast(`Year ${ev.year + 1} begins. At their peak last season, natives covered ${n}% of the plot and invasives ${i}%.`, 7000);
      save();
    }
  }

  /* ---------------- controls ---------------- */
  function setPaused(v) { paused = v; $('play').textContent = paused ? '▶' : '❚❚'; }
  $('play').onclick = () => setPaused(!paused);
  $('speed').onclick = () => { speedIdx = (speedIdx + 1) % SPEEDS.length; $('speed').textContent = SPEEDS[speedIdx] + '×'; };
  $('sound').onclick = () => { const on = Snd.toggle(); $('sound').classList.toggle('off', !on); };

  let wasPaused = false;
  function openGuide() {
    wasPaused = paused; setPaused(true);
    buildGuide();
    $('guideModal').classList.add('open');
  }
  $('guide').onclick = openGuide;
  $('closeGuide').onclick = () => { $('guideModal').classList.remove('open'); setPaused(wasPaused); };
  let resetArmed = 0;
  $('reset').onclick = () => {
    if (!resetArmed) {
      $('reset').textContent = 'Tap again — this plot will be lost';
      resetArmed = setTimeout(() => { resetArmed = 0; $('reset').textContent = 'Start a new plot'; }, 4000);
      return;
    }
    clearTimeout(resetArmed); resetArmed = 0; $('reset').textContent = 'Start a new plot';
    sim = new Sim(); save(); job = null; renderNow();
    $('guideModal').classList.remove('open'); setPaused(false);
  };
  $('begin').onclick = () => {
    $('intro').classList.remove('open');
    try { store.set(SAVE_KEY + '-intro', '1'); } catch (e) { /* ignore */ }
    setPaused(false);
  };

  let guideBuilt = false;
  function buildGuide() {
    if (guideBuilt) return;
    guideBuilt = true;
    const list = $('speciesList');
    const order = ['goldfields', 'lupine', 'footsteps', 'oxalis', 'catsear', 'plantain'];
    for (const key of order) {
      const d = SPECIES[key];
      const row = document.createElement('div'); row.className = 'species';
      const cv = document.createElement('canvas');
      const px = 76 * Math.min(2, devicePixelRatio || 1);
      cv.width = cv.height = px;
      const g = cv.getContext('2d');
      g.drawImage(makeSoil(px, px / 30), 0, 0);
      const s = 0.8, r = d.rmax * Math.sqrt(s);
      const kk = px / (r * 2.9);
      const p = { sp: key, x: px / 2 / kk, y: px / 2 / kk, s, r, h: d.hmax, stage: 'active', phase: 'flower',
        bloom: 1, fruit: key === 'catsear' ? 0.35 : 0, sen: 0, seed: 12345 + key.length * 977, timer: 0 };
      drawPlant(g, p, kk);
      const txt = document.createElement('div');
      txt.innerHTML = `<h3>${d.name} <span class="tag ${d.native ? 'native' : 'invasive'}">${d.native ? 'native' : 'invasive'}</span><br><i>${d.sci}</i></h3><p>${d.note}</p>`;
      row.append(cv, txt);
      list.append(row);
    }
  }

  /* ---------------- start ---------------- */
  resize();
  hud();
  let seen = false;
  try { seen = !!store.get(SAVE_KEY + '-intro'); } catch (e) { /* ignore */ }
  if (seen) setPaused(false); else $('intro').classList.add('open');
  requestAnimationFrame((t) => { last = t; frame(t); });
})();
