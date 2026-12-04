/* Procedural top-down drawings of each species, the clay soil, and weather. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;

  function rng(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const rgb = (c, a) => a == null
    ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
    : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const STRAW = [186, 162, 112];
  const jitter = (c, R, amt) => { const j = (R() - 0.5) * amt; return [c[0] + j, c[1] + j, c[2] + j * 0.6]; };

  function tint(base, p) {
    const t = p.stage === 'dry' ? 1 : Math.min(1, p.sen || 0);
    return mix(base, STRAW, t);
  }

  function line(ctx, x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }

  /* Leaf outline along angle a, width profile peaking at t = 0.5^(1/pw). */
  function leafPath(ctx, x, y, a, L, W, pw, lobes, depth) {
    const ca = Math.cos(a), sa = Math.sin(a), N = 14;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      let w = W * Math.sin(Math.PI * Math.pow(t, pw));
      if (lobes) w *= 1 - depth * Math.abs(Math.sin(t * lobes * Math.PI));
      pts.push([t * L, w]);
    }
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (const [u, w] of pts) ctx.lineTo(x + ca * u - sa * w, y + sa * u + ca * w);
    for (let i = pts.length - 1; i >= 0; i--) { const [u, w] = pts[i]; ctx.lineTo(x + ca * u + sa * w, y + sa * u - ca * w); }
    ctx.closePath();
  }

  function heart(ctx, x, y, a, L) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.bezierCurveTo(0.2 * L, -0.55 * L, 0.95 * L, -0.72 * L, 1.0 * L, -0.25 * L);
    ctx.quadraticCurveTo(0.96 * L, -0.02 * L, 0.8 * L, 0);
    ctx.quadraticCurveTo(0.96 * L, 0.02 * L, 1.0 * L, 0.25 * L);
    ctx.bezierCurveTo(0.95 * L, 0.72 * L, 0.2 * L, 0.55 * L, 0, 0);
    ctx.fill();
    ctx.restore();
  }

  function flower5(ctx, x, y, fr, rot, col, eye) {
    ctx.fillStyle = rgb(col);
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = rot + i * TAU / 5;
      ctx.moveTo(x + Math.cos(a) * fr, y + Math.sin(a) * fr);
      ctx.ellipse(x + Math.cos(a) * fr * 0.55, y + Math.sin(a) * fr * 0.55, fr * 0.55, fr * 0.38, a, 0, TAU);
    }
    ctx.fill();
    ctx.fillStyle = rgb(eye);
    ctx.beginPath(); ctx.arc(x, y, fr * 0.28, 0, TAU); ctx.fill();
  }

  function daisy(ctx, x, y, fr, rays, ray, disk) {
    ctx.fillStyle = rgb(ray);
    ctx.beginPath();
    for (let i = 0; i < rays; i++) {
      const a = i * TAU / rays;
      ctx.moveTo(x, y);
      ctx.ellipse(x + Math.cos(a) * fr * 0.55, y + Math.sin(a) * fr * 0.55, fr * 0.5, fr * Math.min(0.26, 2.2 / rays), a, 0, TAU);
    }
    ctx.fill();
    ctx.fillStyle = rgb(disk);
    ctx.beginPath(); ctx.arc(x, y, fr * 0.38, 0, TAU); ctx.fill();
  }

  /* ---------------- species ---------------- */

  function oxalis(ctx, p, k, R, o) {
    const cx = p.x * k, cy = p.y * k, r = Math.max(1.2, p.r * k);
    const n = 3 + Math.floor(p.s * 14);
    const base = tint([116, 170, 60], p), dark = tint([88, 140, 46], p);
    ctx.lineCap = 'round';
    for (let i = 0; i < 17; i++) {
      const a = R() * TAU, len = 0.45 + 0.5 * R(), rot = R() * TAU, ls = 0.27 + 0.1 * R(), spot = R() < 0.35, v = R();
      if (i >= n) continue;
      const tx = cx + Math.cos(a) * len * r * 0.62, ty = cy + Math.sin(a) * len * r * 0.62;
      ctx.strokeStyle = rgb(dark); ctx.lineWidth = Math.max(0.5, r * 0.035);
      line(ctx, cx, cy, tx, ty);
      const L = r * ls;
      for (let j = 0; j < 3; j++) {
        ctx.fillStyle = rgb(mix(base, dark, j === 1 ? 0.4 * v : v * 0.2));
        heart(ctx, tx, ty, rot + j * TAU / 3, L);
      }
      if (spot && L > 3 && !p.sen) {
        ctx.fillStyle = 'rgba(110,40,60,0.35)';
        for (let j = 0; j < 3; j++) {
          const b = rot + j * TAU / 3;
          ctx.beginPath(); ctx.arc(tx + Math.cos(b) * L * 0.55, ty + Math.sin(b) * L * 0.55, L * 0.09, 0, TAU); ctx.fill();
        }
      }
    }
    if (o.noFlowers || p.bloom < 0.02) return;
    const nU = Math.round(p.bloom * (1 + p.s * 4));
    const fr = Math.max(1.3, 1.25 * k);
    for (let u = 0; u < 6; u++) {
      const ua = R() * TAU, ud = (0.2 + 0.85 * R()) * r, cnt = 2 + Math.floor(R() * 3);
      if (u >= nU) break;
      const ux = cx + Math.cos(ua) * ud, uy = cy + Math.sin(ua) * ud;
      for (let f = 0; f < cnt; f++) {
        const fa = R() * TAU, fd = R() * fr * 1.4;
        flower5(ctx, ux + Math.cos(fa) * fd, uy + Math.sin(fa) * fd, fr, R() * TAU,
          mix([250, 216, 50], STRAW, p.sen * 0.7), [228, 168, 28]);
      }
    }
  }

  function catsear(ctx, p, k, R, o) {
    const cx = p.x * k, cy = p.y * k, r = Math.max(1.2, p.r * k);
    const n = 5 + Math.floor(p.s * 10);
    const base = tint([104, 130, 62], p);
    const rib = tint([152, 168, 104], p);
    for (let i = 0; i < 15; i++) {
      const a = R() * TAU, L = (0.7 + 0.3 * R()) * r, v = R();
      if (i >= n) continue;
      ctx.fillStyle = rgb(jitter(base, () => v, 22));
      leafPath(ctx, cx, cy, a, L, L * 0.22, 1.6, 4, 0.38);
      ctx.fill();
      if (L > 7) {
        ctx.strokeStyle = 'rgba(225,232,200,0.22)'; ctx.lineWidth = 0.7; ctx.stroke();
        ctx.strokeStyle = rgb(rib, 0.7); ctx.lineWidth = Math.max(0.5, L * 0.03);
        line(ctx, cx, cy, cx + Math.cos(a) * L * 0.9, cy + Math.sin(a) * L * 0.9);
      }
    }
    if (o.noFlowers || (p.bloom < 0.02 && p.fruit < 0.02)) return;
    const nF = Math.round(Math.max(p.bloom, p.fruit * 0.8) * (1 + p.s * 6));
    const fr = Math.max(1.4, 1.4 * k);
    for (let f = 0; f < 8; f++) {
      const a = R() * TAU, d = r * (0.75 + 0.65 * R()), pv = R();
      if (f >= nF) break;
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      ctx.strokeStyle = 'rgba(96,120,64,0.8)'; ctx.lineWidth = Math.max(0.5, 0.15 * k);
      line(ctx, cx + Math.cos(a) * r * 0.2, cy + Math.sin(a) * r * 0.2, x, y);
      if (pv < p.fruit * 0.65) {
        // seed puff
        ctx.fillStyle = 'rgba(250,250,244,0.75)';
        ctx.beginPath(); ctx.arc(x, y, fr * 1.15, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 0.5;
        ctx.beginPath();
        for (let j = 0; j < 12; j++) { const b = j * TAU / 12; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(b) * fr * 1.5, y + Math.sin(b) * fr * 1.5); }
        ctx.stroke();
      } else if (pv < p.bloom) {
        daisy(ctx, x, y, fr, 16, [248, 204, 38], [232, 172, 30]);
      } else {
        ctx.fillStyle = 'rgba(120,130,70,0.9)';
        ctx.beginPath(); ctx.ellipse(x, y, fr * 0.4, fr * 0.6, a, 0, TAU); ctx.fill();
      }
    }
  }

  function plantain(ctx, p, k, R, o) {
    const cx = p.x * k, cy = p.y * k, r = Math.max(1.2, p.r * k);
    const n = 4 + Math.floor(p.s * 9);
    const base = tint([74, 118, 54], p), vein = tint([128, 166, 96], p);
    for (let i = 0; i < 13; i++) {
      const a = R() * TAU, L = (0.75 + 0.25 * R()) * r, v = R();
      if (i >= n) continue;
      ctx.fillStyle = rgb(jitter(base, () => v, 20));
      leafPath(ctx, cx, cy, a, L, L * 0.15, 0.75, 0, 0);
      ctx.fill();
      if (L > 8) {
        ctx.strokeStyle = rgb(vein, 0.55); ctx.lineWidth = 0.6;
        ctx.beginPath();
        for (const off of [-0.05, 0, 0.05]) {
          ctx.moveTo(cx, cy);
          ctx.quadraticCurveTo(cx + Math.cos(a + off * 2) * L * 0.5, cy + Math.sin(a + off * 2) * L * 0.5,
            cx + Math.cos(a) * L * 0.92, cy + Math.sin(a) * L * 0.92);
        }
        ctx.stroke();
      }
    }
    if (o.noFlowers || p.bloom < 0.02) return;
    const nS = Math.round(p.bloom * (1 + p.s * 6));
    const sl = Math.max(2, 1.3 * k), sw = Math.max(1, 0.45 * k);
    for (let f = 0; f < 7; f++) {
      const a = R() * TAU, d = r * (0.85 + 0.6 * R()), ring = R();
      if (f >= nS) break;
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      ctx.strokeStyle = 'rgba(92,110,62,0.75)'; ctx.lineWidth = Math.max(0.5, 0.12 * k);
      line(ctx, cx, cy, x, y);
      ctx.fillStyle = 'rgb(84,64,42)';
      ctx.beginPath(); ctx.ellipse(x, y, sl, sw, a, 0, TAU); ctx.fill();
      // anthers ring partway up the spike
      ctx.fillStyle = 'rgba(244,236,206,0.9)';
      const off = (ring - 0.5) * sl;
      for (let j = 0; j < 7; j++) {
        const b = j * TAU / 7;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * off + Math.cos(b) * sw * 1.3, y + Math.sin(a) * off + Math.sin(b) * sw * 1.3, Math.max(0.5, 0.14 * k), 0, TAU);
        ctx.fill();
      }
    }
  }

  function goldfields(ctx, p, k, R, o) {
    const cx = p.x * k, cy = p.y * k, r = Math.max(1, p.r * k);
    const nB = 2 + Math.floor(p.s * 4);
    const leaf = tint([142, 182, 74], p), stem = tint([140, 112, 64], p);
    const tips = [];
    ctx.lineCap = 'round';
    for (let b = 0; b < 6; b++) {
      const a = R() * TAU, len = (0.6 + 0.4 * R()) * r, bend = (R() - 0.5) * 0.6;
      if (b >= nB) continue;
      const ex = cx + Math.cos(a + bend) * len, ey = cy + Math.sin(a + bend) * len;
      tips.push([ex, ey]);
      ctx.strokeStyle = rgb(stem); ctx.lineWidth = Math.max(0.5, 0.15 * k);
      line(ctx, cx, cy, ex, ey);
      ctx.strokeStyle = rgb(leaf); ctx.lineWidth = Math.max(0.6, 0.2 * k);
      const ll = Math.max(1.2, Math.min(len * 0.6, 1.4 * k));
      ctx.beginPath();
      for (let j = 1; j <= 3; j++) {
        const t = j / 3.6, nx = cx + (ex - cx) * t, ny = cy + (ey - cy) * t;
        const na = a + bend + Math.PI / 2 + (j % 2) * 0.5;
        ctx.moveTo(nx - Math.cos(na) * ll, ny - Math.sin(na) * ll);
        ctx.lineTo(nx + Math.cos(na) * ll, ny + Math.sin(na) * ll);
      }
      ctx.stroke();
    }
    if (o.noFlowers) return;
    if (p.bloom > 0.02) {
      const nF = Math.round(p.bloom * (1 + p.s * 5));
      const fr = Math.max(1.6, 0.75 * k);
      for (let f = 0; f < Math.min(nF, tips.length + 2); f++) {
        const t = tips[f] || [cx + (R() - 0.5) * r * 0.6, cy + (R() - 0.5) * r * 0.6];
        daisy(ctx, t[0], t[1], fr, 10, mix([246, 192, 18], STRAW, p.sen), [222, 150, 20]);
      }
    } else if (p.fruit > 0.2) {
      ctx.fillStyle = rgb(mix([150, 120, 60], STRAW, 0.4));
      for (const t of tips) { ctx.beginPath(); ctx.arc(t[0], t[1], Math.max(1, 0.35 * k), 0, TAU); ctx.fill(); }
    }
  }

  function footsteps(ctx, p, k, R, o) {
    const cx = p.x * k, cy = p.y * k, r = Math.max(1.2, p.r * k);
    const n = 3 + Math.floor(p.s * 7);
    const base = tint([176, 198, 76], p), vein = tint([140, 162, 60], p);
    for (let i = 0; i < 10; i++) {
      const a = R() * TAU, d = (0.42 + 0.2 * R()) * r, lr = (0.32 + 0.12 * R()) * r, rot = R() * TAU, v = R();
      if (i >= n) continue;
      const lx = cx + Math.cos(a) * d, ly = cy + Math.sin(a) * d;
      ctx.strokeStyle = rgb(vein); ctx.lineWidth = Math.max(0.5, r * 0.03);
      line(ctx, cx, cy, lx, ly);
      ctx.fillStyle = rgb(jitter(base, () => v, 18));
      ctx.beginPath();
      for (let j = 0; j <= 40; j++) {
        const th = j / 40 * TAU;
        const rr = lr * (0.74 + 0.26 * Math.sqrt(Math.abs(Math.cos(1.5 * (th - rot))))) * (1 + 0.06 * Math.sin(22 * th));
        const x = lx + Math.cos(th) * rr, y = ly + Math.sin(th) * rr;
        if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.closePath(); ctx.fill();
      if (lr > 4) {
        ctx.strokeStyle = rgb(vein, 0.6); ctx.lineWidth = 0.6;
        ctx.beginPath();
        for (let j = 0; j < 3; j++) {
          const b = rot + j * TAU / 3;
          ctx.moveTo(lx, ly); ctx.lineTo(lx + Math.cos(b) * lr * 0.75, ly + Math.sin(b) * lr * 0.75);
        }
        ctx.stroke();
      }
    }
    if (o.noFlowers || (p.bloom < 0.02 && p.fruit < 0.1)) return;
    const nF = Math.round(Math.max(p.bloom, p.fruit) * (1 + p.s * 5));
    const fr = Math.max(1.5, 0.8 * k);
    for (let f = 0; f < 6; f++) {
      const a = R() * TAU, d = R() * r * 0.35;
      if (f >= nF) break;
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      ctx.fillStyle = rgb(mix([206, 214, 86], STRAW, p.sen));
      ctx.beginPath();
      for (let j = 0; j < 16; j++) {
        const b = j * TAU / 16, rr = j % 2 ? fr * 0.55 : fr;
        const xx = x + Math.cos(b) * rr, yy = y + Math.sin(b) * rr;
        if (j) ctx.lineTo(xx, yy); else ctx.moveTo(xx, yy);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = p.bloom > p.fruit ? 'rgb(244,212,40)' : 'rgb(150,150,70)';
      for (let j = 0; j < 7; j++) {
        const b = j * TAU / 7 + a;
        ctx.beginPath(); ctx.arc(x + Math.cos(b) * fr * 0.3 * (j ? 1 : 0), y + Math.sin(b) * fr * 0.3 * (j ? 1 : 0), Math.max(0.5, fr * 0.16), 0, TAU); ctx.fill();
      }
    }
  }

  function lupine(ctx, p, k, R, o) {
    const cx = p.x * k, cy = p.y * k, r = Math.max(1.2, p.r * k);
    const n = 3 + Math.floor(p.s * 7);
    const base = tint([92, 138, 104], p), edge = 'rgba(220,232,226,0.35)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const a = R() * TAU, d = (0.35 + 0.35 * R()) * r, lr = (0.24 + 0.08 * R()) * r, nl = 6 + Math.floor(R() * 3), rot = R(), v = R();
      if (i >= n) continue;
      const tx = cx + Math.cos(a) * d, ty = cy + Math.sin(a) * d;
      ctx.strokeStyle = rgb(base); ctx.lineWidth = Math.max(0.5, r * 0.025);
      line(ctx, cx, cy, tx, ty);
      ctx.fillStyle = rgb(jitter(base, () => v, 20));
      ctx.beginPath();
      for (let j = 0; j < nl; j++) {
        const b = rot * TAU + j * TAU / nl;
        ctx.moveTo(tx, ty);
        ctx.ellipse(tx + Math.cos(b) * lr * 0.5, ty + Math.sin(b) * lr * 0.5, lr * 0.5, lr * 0.13, b, 0, TAU);
      }
      ctx.fill();
      if (lr > 5) { ctx.strokeStyle = edge; ctx.lineWidth = 0.5; ctx.stroke(); }
    }
    if (o.noFlowers || (p.bloom < 0.02 && p.fruit < 0.05)) return;
    const nR = 1 + Math.floor(p.s * 2.5);
    for (let q = 0; q < 3; q++) {
      const a = R() * TAU, d = q === 0 ? 0 : (0.35 + 0.25 * R()) * r;
      if (q >= nR) break;
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      const rings = 3, rr0 = Math.max(2.4, 1.1 * k);
      if (p.fruit > 0.05) {
        ctx.fillStyle = p.stage === 'dry' ? 'rgb(112,92,62)' : rgb(mix([150, 160, 104], [128, 108, 70], p.sen));
        ctx.globalAlpha *= Math.min(1, p.fruit * 1.5);
        ctx.beginPath();
        for (let j = 0; j < 7; j++) {
          const b = j * TAU / 7 + a;
          ctx.moveTo(x, y);
          ctx.ellipse(x + Math.cos(b) * rr0 * 0.9, y + Math.sin(b) * rr0 * 0.9, rr0 * 0.6, Math.max(0.6, 0.22 * k), b, 0, TAU);
        }
        ctx.fill();
        ctx.globalAlpha /= Math.min(1, p.fruit * 1.5);
      }
      if (p.bloom > 0.02) {
        const show = Math.ceil(p.bloom * rings);
        for (let ring = rings - 1; ring >= rings - show; ring--) {
          const rr = rr0 * (0.35 + 0.65 * ring / (rings - 1));
          for (let j = 0; j < 5; j++) {
            const b = j * TAU / 5 + ring * 0.6 + a;
            const fx = x + Math.cos(b) * rr, fy = y + Math.sin(b) * rr;
            const fs = Math.max(0.9, 0.38 * k);
            ctx.fillStyle = rgb(mix([86, 98, 214], [120, 92, 170], ring === 0 ? 0.5 : 0));
            ctx.beginPath(); ctx.ellipse(fx, fy, fs, fs * 0.75, b, 0, TAU); ctx.fill();
            ctx.fillStyle = ring === 0 ? 'rgba(250,250,250,0.9)' : 'rgba(250,246,230,0.85)';
            ctx.beginPath(); ctx.arc(fx - Math.cos(b) * fs * 0.25, fy - Math.sin(b) * fs * 0.25, fs * 0.32, 0, TAU); ctx.fill();
          }
        }
      }
    }
  }

  const DRAW = { oxalis, catsear, plantain, goldfields, footsteps, lupine };

  function drawPlant(ctx, p, k, o) {
    o = o || {};
    const R = rng(p.seed);
    const a = ctx.globalAlpha;
    if (p.stage === 'dry') ctx.globalAlpha = a * Math.min(1, p.timer / 15) * 0.85;
    DRAW[p.sp](ctx, p, k, R, o);
    ctx.globalAlpha = a;
  }

  function drawShadows(ctx, plants, k) {
    ctx.fillStyle = 'rgba(48,30,16,0.11)';
    ctx.beginPath();
    for (const p of plants) {
      if (p.stage !== 'active' || p.plucking) continue;
      const r = p.r * k * 0.62;
      if (r < 1) continue;
      const x = (p.x + p.h * 0.1) * k, y = (p.y + p.h * 0.16) * k;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, TAU);
    }
    ctx.fill();
  }

  /* ---------------- soil ---------------- */
  function makeSoil(size, k) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d');
    const R = rng(7);
    g.fillStyle = 'rgb(132,106,80)'; g.fillRect(0, 0, size, size);
    // mottling
    for (let i = 0; i < 60; i++) {
      const x = R() * size, y = R() * size, rr = (8 + R() * 30) * k;
      const grd = g.createRadialGradient(x, y, 0, x, y, rr);
      const c1 = R() < 0.5 ? [112, 88, 66] : [150, 124, 94];
      grd.addColorStop(0, rgb(c1, 0.35)); grd.addColorStop(1, rgb(c1, 0));
      g.fillStyle = grd; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    // grains
    for (let i = 0; i < size * size / 40; i++) {
      const v = R();
      g.fillStyle = v < 0.5 ? 'rgba(90,66,48,0.35)' : 'rgba(176,150,120,0.3)';
      const s = Math.max(1, (0.1 + R() * 0.25) * k);
      g.fillRect(R() * size, R() * size, s, s);
    }
    // old thatch
    g.lineCap = 'round';
    for (let i = 0; i < 160; i++) {
      const x = R() * size, y = R() * size, a = R() * TAU, l = (2 + R() * 6) * k;
      g.strokeStyle = `rgba(${170 + R() * 30},${148 + R() * 20},${104 + R() * 20},${0.25 + R() * 0.3})`;
      g.lineWidth = Math.max(0.6, 0.18 * k);
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 0.3) * l * 0.5, y + Math.sin(a + 0.3) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    // pebbles
    for (let i = 0; i < 26; i++) {
      const x = R() * size, y = R() * size, rx = (0.3 + R() * 0.9) * k, ry = rx * (0.6 + R() * 0.4), a = R() * TAU;
      g.fillStyle = 'rgba(60,40,28,0.25)';
      g.beginPath(); g.ellipse(x + 0.2 * k, y + 0.3 * k, rx, ry, a, 0, TAU); g.fill();
      const t = 150 + R() * 50;
      g.fillStyle = `rgb(${t},${t - 8},${t - 18})`;
      g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill();
    }
    return c;
  }

  function makeCracks(size, k) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d');
    const R = rng(11);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const walk = (x, y, a, segs, w) => {
      g.lineWidth = w; g.beginPath(); g.moveTo(x, y);
      for (let i = 0; i < segs; i++) {
        a += (R() - 0.5) * 0.9;
        x += Math.cos(a) * (2 + R() * 3) * k; y += Math.sin(a) * (2 + R() * 3) * k;
        g.lineTo(x, y);
        if (R() < 0.12 && w > 0.6) { g.stroke(); walk(x, y, a + (R() < 0.5 ? 1.3 : -1.3), segs >> 1, w * 0.6); g.lineWidth = w; g.beginPath(); g.moveTo(x, y); }
      }
      g.stroke();
    };
    g.strokeStyle = 'rgba(52,34,22,0.75)';
    for (let i = 0; i < 28; i++) walk(R() * size, R() * size, R() * TAU, 10 + Math.floor(R() * 20), Math.max(0.8, (0.15 + R() * 0.25) * k));
    return c;
  }

  function drawMarks(ctx, marks, k) {
    for (const m of marks) {
      const a = 0.4 * (1 - m.age / 30);
      const R = rng((m.x * 1000 + m.y) | 0);
      ctx.fillStyle = `rgba(82,58,40,${a})`;
      ctx.beginPath(); ctx.arc(m.x * k, m.y * k, m.r * k, 0, TAU); ctx.fill();
      ctx.fillStyle = `rgba(160,130,100,${a})`;
      for (let i = 0; i < 6; i++) {
        const b = R() * TAU, d = R() * m.r * 1.3 * k;
        ctx.beginPath(); ctx.arc(m.x * k + Math.cos(b) * d, m.y * k + Math.sin(b) * d, Math.max(0.6, 0.25 * k), 0, TAU); ctx.fill();
      }
    }
  }

  root.Render = { drawPlant, drawShadows, makeSoil, makeCracks, drawMarks, rng, rgb, mix };
})(this);
