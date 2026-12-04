/* Ecological simulation for a 1.5 m plot of sunny clay grassland in San Francisco.
 *
 * Time runs on a "water year" starting October 1 (day 0). Units: cm, days.
 * Each plant is an individual with a normalized size s (0..1) relative to its
 * species' maximum. Canopy radius = rmax * sqrt(s).
 *
 * Plants compete two ways:
 *   - shade: taller neighbours overlapping a plant cut its light
 *   - crowding: any overlapping neighbour takes soil space / water, weighted by
 *     its relative size and root vigour
 * Seeds and bulbils go into a gridded soil bank and germinate with the rains,
 * only where light reaches the ground.
 */
(function (root) {
  'use strict';

  const PLOT = 150;            // plot is 150 x 150 cm
  const CELL = 10;             // seed bank cell size
  const G = PLOT / CELL;       // 15 x 15 cells
  const BIN = 30;              // neighbour lookup bin (>= 2 * max radius)
  const NB = Math.ceil(PLOT / BIN);
  const MAX_PLANTS = 1000;
  const CELL_CAP = 7;

  // Water-year months, starting October.
  const MLEN = [31, 30, 31, 31, 28, 31, 30, 31, 30, 31, 31, 30];
  const MNAMES = ['October', 'November', 'December', 'January', 'February', 'March',
    'April', 'May', 'June', 'July', 'August', 'September'];
  // San Francisco: wet winters, dry foggy summers.
  const RAINP = [0.07, 0.17, 0.27, 0.29, 0.27, 0.22, 0.12, 0.05, 0.02, 0.01, 0.01, 0.03];
  const ET    = [0.030, 0.020, 0.012, 0.012, 0.015, 0.020, 0.028, 0.035, 0.040, 0.040, 0.040, 0.038];
  const FOGP  = [0.12, 0.05, 0.05, 0.05, 0.05, 0.06, 0.10, 0.25, 0.45, 0.55, 0.50, 0.30];

  const R = Math.random;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function calendar(day) {
    const year = Math.floor(day / 365);
    let d = day - year * 365;
    let m = 0;
    while (m < 11 && d >= MLEN[m]) { d -= MLEN[m]; m++; }
    return { year, wm: m, dom: d, mpos: m + d / MLEN[m] };
  }

  /* Species. mpos values are "water months": 0 = Oct 1, 3 = Jan 1, 6 = Apr 1, 8 = Jun 1. */
  const SPECIES = {
    oxalis: {
      key: 'oxalis', name: 'Bermuda buttercup', sci: 'Oxalis pes-caprae', native: false,
      life: 'geophyte',
      rmax: 11, hmax: 18, opacity: 0.85, tol: 0.45, rate: 0.075, maint: 0.03, root: 0.6,
      drought: 0, need: 0.3, s0: 0.06,
      germ: [0.6, 3.2, 0.07], bankDecay: 0.3,      // bulbils sprouting window and rate
      emerge: [0.6, 3.5], flower: [2.0, 6.8, 0.18], dormancy: 7.0,
      bulbilK: 12, disp: [3, 16],
      pullKeepsBulb: 0.8,
      note: 'South African geophyte. In California it sets no seed — it spreads by tiny bulbils that form underground from mid-winter. Pulling usually snaps the stem and leaves the bulb, which resprouts weaker. Pull early and often, before the bulbils form.'
    },
    catsear: {
      key: 'catsear', name: "Cat's ear", sci: 'Hypochaeris radicata', native: false,
      life: 'rosette',
      rmax: 15, hmax: 6, opacity: 0.95, tol: 0.3, rate: 0.03, maint: 0.02, root: 0.9,
      drought: 0.55, need: 0.3, s0: 0.03,
      germ: [0.5, 5.5, 0.02], bankDecay: 0.5,
      flower: [6.0, 11.5, 0.4], minAge: 150, seedRate: 0.22, floor: 0.18,
      resprout: [0.08, 0.5], // base + extra when soil is dry
      note: 'European perennial with a flat rosette that smothers the ground and a deep taproot. Dandelion-like heads from spring into autumn; seeds float in on the wind. In dry clay the taproot snaps — pull after rain.'
    },
    plantain: {
      key: 'plantain', name: 'Ribwort plantain', sci: 'Plantago lanceolata', native: false,
      life: 'rosette',
      rmax: 14, hmax: 14, opacity: 0.7, tol: 0.4, rate: 0.032, maint: 0.02, root: 0.8,
      drought: 0.45, need: 0.3, s0: 0.03,
      germ: [0.8, 6.5, 0.012], bankDecay: 0.15,
      flower: [6.0, 10.5, 0.35], minAge: 150, seedRate: 0.2, floor: 0.15, disp: [3, 25],
      resprout: [0.08, 0.2],
      note: 'European perennial with upright ribbed leaves and cone-headed spikes ringed in pale anthers. Seeds drop close by and persist for years in the soil.'
    },
    goldfields: {
      key: 'goldfields', name: 'California goldfields', sci: 'Lasthenia californica', native: true,
      life: 'annual',
      rmax: 5, hmax: 10, opacity: 0.5, tol: 0.15, rate: 0.05, maint: 0.03, root: 0.35,
      drought: 0, need: 0.25, s0: 0.03,
      germ: [1.0, 3.5, 0.05], bankDecay: 0.35,
      flowerStart: 4.5, forceFlower: 5.6, minAge: 55, flowerDur: 62, fruitDur: 12, lateCut: 8.0,
      seedMax: 22, disp: [0, 12],
      note: 'Tiny native annual. Germinates with the first winter rains, carpets open ground gold in early spring, sets seed and is gone by June. Needs bare, sunny gaps to establish.'
    },
    footsteps: {
      key: 'footsteps', name: 'Footsteps of spring', sci: 'Sanicula arctopoides', native: true,
      life: 'perennial',
      rmax: 13, hmax: 4, opacity: 0.9, tol: 0.3, rate: 0.025, maint: 0.02, root: 0.7,
      drought: 0.2, need: 0.3, s0: 0.025,
      germ: [1.5, 4.0, 0.012], bankDecay: 0.5, establish: 0.5,
      emerge: [0.9, 3.5], flower: [4.0, 6.4, 0.3], dormancy: 7.6,
      seedMax: 10, disp: [2, 18],
      pullKeepsRoot: 0.35,
      note: 'Native perennial of coastal bluffs and grassland. Flat yellow-green rosettes appear in winter, bloom in late winter, then vanish into a taproot for the dry season. Slow to establish; lives many years.'
    },
    lupine: {
      key: 'lupine', name: 'Sky lupine', sci: 'Lupinus nanus', native: true,
      life: 'annual',
      rmax: 9, hmax: 25, opacity: 0.6, tol: 0.2, rate: 0.045, maint: 0.03, root: 0.5,
      drought: 0, need: 0.25, s0: 0.04,
      germ: [1.0, 3.5, 0.015], bankDecay: 0.12,
      flowerStart: 5.0, forceFlower: 6.2, minAge: 80, flowerDur: 45, fruitDur: 20, lateCut: 8.3,
      seedMax: 14, disp: [15, 90],
      note: 'Native annual lupine. Blue-violet whorls in spring; pods dry and snap open, flinging seeds up to a metre. Hard-coated seeds wait in the soil for years, only a few sprouting each winter.'
    }
  };
  const KEYS = Object.keys(SPECIES);

  function circleOverlap(r1, r2, d) {
    if (d >= r1 + r2) return 0;
    if (d <= Math.abs(r1 - r2)) { const r = Math.min(r1, r2); return Math.PI * r * r; }
    const r1s = r1 * r1, r2s = r2 * r2;
    const a = r1s * Math.acos(clamp((d * d + r1s - r2s) / (2 * d * r1), -1, 1));
    const b = r2s * Math.acos(clamp((d * d + r2s - r1s) / (2 * d * r2), -1, 1));
    const c = 0.5 * Math.sqrt(Math.max(0, (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2)));
    return a + b - c;
  }

  class Sim {
    constructor(state) {
      if (state) Object.assign(this, Sim.revive(state));
      else this.reset();
    }

    reset() {
      this.day = 0;
      this.moist = 0.08;
      this.rainToday = false;
      this.fogToday = false;
      this.rainedYesterday = false;
      this.nextId = 1;
      this.plants = [];
      this.bank = {};
      for (const k of KEYS) this.bank[k] = new Float32Array(G * G);
      this.marks = [];          // disturbed soil from pulling
      this.events = [];
      this.cover = { native: 0, invasive: 0 };
      this.yearPeak = { native: 0, invasive: 0 };
      this.history = [];
      this.pulled = 0;
      this.seed();
      this.measureCover(this.buildBins());
    }

    /* A degraded starting plot: established invasive rosettes, oxalis bulbs
       waiting underground, a few native remnants and seeds. */
    seed() {
      const rp = () => [4 + R() * (PLOT - 8), 4 + R() * (PLOT - 8)];
      const gauss = (cx, cy, sd) => {
        const a = R() * TAU, d = Math.sqrt(-2 * Math.log(R() + 1e-9)) * sd;
        return [clamp(cx + Math.cos(a) * d, 2, PLOT - 2), clamp(cy + Math.sin(a) * d, 2, PLOT - 2)];
      };
      for (let i = 0; i < 14; i++) {
        const [x, y] = rp();
        this.add('catsear', x, y, { s: 0.25 + R() * 0.55, age: 300 + R() * 600, sen: 0.4 });
      }
      for (let i = 0; i < 10; i++) {
        const [x, y] = rp();
        this.add('plantain', x, y, { s: 0.2 + R() * 0.5, age: 300 + R() * 600, sen: 0.4 });
      }
      const ox = [[30 + R() * 30, 30 + R() * 30], [90 + R() * 35, 80 + R() * 40]];
      for (let i = 0; i < 46; i++) {
        const c = ox[i % 2];
        const [x, y] = gauss(c[0], c[1], 17);
        this.add('oxalis', x, y, { stage: 'dormant', reserve: 0.3 + R() * 0.7, age: 400 });
      }
      for (let i = 0; i < 3; i++) {
        const [x, y] = rp();
        this.add('footsteps', x, y, { stage: 'dormant', reserve: 0.5 + R() * 0.3, years: 3, age: 1000 });
        this.addSeed('footsteps', x + (R() - 0.5) * 20, y + (R() - 0.5) * 20, 1);
      }
      for (let c = 0; c < G * G; c++) {
        this.bank.catsear[c] = R() * 1.2;
        this.bank.plantain[c] = R() * 0.8;
      }
      for (const c of ox) for (let i = 0; i < 25; i++) { const [x, y] = gauss(c[0], c[1], 22); this.addSeed('oxalis', x, y, 1); }
      const gf = [20 + R() * 110, 20 + R() * 110];
      for (let i = 0; i < 70; i++) { const [x, y] = gauss(gf[0], gf[1], 16); this.addSeed('goldfields', x, y, 1); }
      for (let i = 0; i < 2; i++) {
        const [cx, cy] = rp();
        for (let j = 0; j < 4; j++) { const [x, y] = gauss(cx, cy, 10); this.addSeed('lupine', x, y, 1); }
      }
    }

    add(sp, x, y, o) {
      const def = SPECIES[sp];
      const p = Object.assign({
        id: this.nextId++, sp, x, y,
        s: def.s0, age: 0, stage: 'active', phase: 'veg',
        bloom: 0, fruit: 0, sen: 0, timer: 0, reserve: 0, acc: 0, vigor: 0.8, years: 0,
        seed: (R() * 4294967296) >>> 0,
        r: 0, h: 0
      }, o || {});
      p.r = def.rmax * Math.sqrt(p.s);
      p.h = def.hmax * (0.3 + 0.7 * p.s);
      this.plants.push(p);
      return p;
    }

    cellOf(x, y) {
      const cx = clamp(Math.floor(x / CELL), 0, G - 1), cy = clamp(Math.floor(y / CELL), 0, G - 1);
      return cy * G + cx;
    }

    addSeed(sp, x, y, n) {
      if (x < 0 || y < 0 || x >= PLOT || y >= PLOT) return false; // left the plot
      this.bank[sp][this.cellOf(x, y)] += n;
      return true;
    }

    disperse(p, n) {
      const def = SPECIES[p.sp];
      for (let i = 0; i < n; i++) {
        const a = R() * TAU;
        let d;
        if (p.sp === 'catsear') { if (R() < 0.3) continue; d = -Math.log(R() + 1e-9) * 40; }
        else d = def.disp[0] + R() * (def.disp[1] - def.disp[0]);
        this.addSeed(p.sp, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 1);
      }
    }

    get cal() { return calendar(this.day); }

    isVisible(p) { return p.stage === 'active' || p.stage === 'dry'; }

    /* ---------------- main step ---------------- */
    step(dt) {
      const before = Math.floor(this.day);
      this.day += dt;
      const after = Math.floor(this.day);
      for (let d = before + 1; d <= after; d++) this.daily(d);
      this.grow(dt);
    }

    buildBins() {
      const bins = new Array(NB * NB);
      for (let i = 0; i < bins.length; i++) bins[i] = [];
      for (const p of this.plants) {
        if (!this.isVisible(p)) continue;
        const bx = clamp(Math.floor(p.x / BIN), 0, NB - 1), by = clamp(Math.floor(p.y / BIN), 0, NB - 1);
        bins[by * NB + bx].push(p);
      }
      return bins;
    }

    forNeighbours(bins, x, y, fn) {
      const bx = clamp(Math.floor(x / BIN), 0, NB - 1), by = clamp(Math.floor(y / BIN), 0, NB - 1);
      for (let j = Math.max(0, by - 1); j <= Math.min(NB - 1, by + 1); j++)
        for (let i = Math.max(0, bx - 1); i <= Math.min(NB - 1, bx + 1); i++)
          for (const q of bins[j * NB + i]) fn(q);
    }

    grow(dt) {
      const cal = this.cal;
      const m = this.moist;
      for (const p of this.plants) {
        const def = SPECIES[p.sp];
        if (p.stage === 'active') {
          p.r = def.rmax * Math.sqrt(p.s);
          p.h = def.hmax * (0.3 + 0.7 * p.s) * (p.phase === 'flower' || p.phase === 'fruit' ? 1.15 : 1);
        }
      }
      const bins = this.buildBins();
      const dead = [];

      for (const p of this.plants) {
        const def = SPECIES[p.sp];
        p.age += dt;

        if (p.stage === 'dry') {
          p.timer -= dt;
          if (p.timer <= 0) dead.push(p);
          continue;
        }
        if (p.stage === 'regrow') { this.regrow(p, def, cal, dt); continue; }
        if (p.stage !== 'active') continue;

        // --- competition ---
        let shade = 0, crowd = 0;
        const area = Math.PI * p.r * p.r + 1e-6;
        this.forNeighbours(bins, p.x, p.y, (q) => {
          if (q === p) return;
          const dx = q.x - p.x, dy = q.y - p.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d >= p.r + q.r) return;
          const frac = circleOverlap(p.r, q.r, d) / area;
          if (q.stage === 'dry') { shade += frac * 0.15; return; }
          const qd = SPECIES[q.sp];
          if (q.h > p.h) shade += frac * qd.opacity * (0.5 + 0.5 * Math.min(1, q.s * 2));
          crowd += frac * qd.root * (q.s / (q.s + p.s + 1e-6));
        });
        const light = Math.max(0, 1 - shade);
        const lightEff = def.tol + (1 - def.tol) * light;
        const crowdEff = 1 / (1 + 1.2 * crowd);
        const wRaw = clamp(m / def.need, 0, 1);
        const water = def.drought + (1 - def.drought) * wRaw;
        const env = water * lightEff * crowdEff;
        p.env = env;
        p.vigor += (env - p.vigor) * Math.min(1, dt * 0.03);

        const growing = p.phase === 'veg' || p.phase === 'flower';
        if (growing) {
          const rate = def.rate * (p.phase === 'flower' ? 0.5 : 1);
          let ds = p.s * (rate * env * (1 - p.s) - def.maint * (1 - env)) * dt;
          if (def.life === 'rosette' && ds < 0 && wRaw < 1 && p.age > 90 && p.s <= def.floor && light > 0.5) ds = 0;
          p.s = clamp(p.s + ds, 0, 1);
        }

        if (def.life === 'annual') this.annual(p, def, cal, m, dt);
        else if (def.life === 'geophyte') this.geophyte(p, def, cal, m, env, dt);
        else if (def.life === 'rosette') this.rosette(p, def, cal, m, dt);
        else this.perennial(p, def, cal, m, dt);

        if (p.stage === 'active' && p.s < def.s0 * 0.4) {
          // starved
          if (def.life === 'geophyte' && p.reserve > 0.1) { p.stage = 'dormant'; p.reserve *= 0.5; p.s = 0; }
          else if (def.life === 'perennial' && p.years > 0) { p.stage = 'dormant'; p.reserve *= 0.5; p.s = 0; }
          else dead.push(p);
        }
        if (p.stage === 'active') p.r = def.rmax * Math.sqrt(p.s);
      }
      if (dead.length) {
        const set = new Set(dead);
        this.plants = this.plants.filter((p) => !set.has(p));
      }
    }

    annual(p, def, cal, m, dt) {
      const mp = cal.mpos;
      switch (p.phase) {
        case 'veg':
          if ((mp >= def.flowerStart && p.age >= def.minAge && p.s >= 0.12) ||
              (mp >= def.forceFlower && p.s >= 0.05 && mp < def.lateCut)) {
            p.phase = 'flower'; p.timer = def.flowerDur * (0.8 + 0.4 * R());
          } else if (mp >= def.lateCut && mp < 11.5) { p.phase = 'senesce'; p.timer = 10; }
          break;
        case 'flower':
          p.bloom = Math.min(1, p.bloom + dt / 10);
          p.timer -= dt * (m < 0.12 ? 3 : 1);
          if (mp >= def.lateCut) p.timer = 0;
          if (p.timer <= 0) { p.phase = 'fruit'; p.timer = def.fruitDur; }
          break;
        case 'fruit':
          p.bloom = Math.max(0, p.bloom - dt / 6);
          p.fruit = Math.min(1, p.fruit + dt / 8);
          p.timer -= dt;
          if (p.timer <= 0) {
            this.disperse(p, Math.round(def.seedMax * p.s * (0.4 + 0.6 * p.vigor) + R() * 0.8));
            p.phase = 'senesce'; p.timer = 12;
          }
          break;
        case 'senesce':
          p.bloom = Math.max(0, p.bloom - dt / 5);
          p.sen = Math.min(1, p.sen + dt / 12);
          p.timer -= dt;
          if (p.timer <= 0) { p.stage = 'dry'; p.timer = 40; }
          break;
      }
    }

    geophyte(p, def, cal, m, env, dt) {
      const mp = cal.mpos;
      if (p.phase === 'senesce') {
        p.sen = Math.min(1, p.sen + dt / 14);
        p.bloom = Math.max(0, p.bloom - dt / 4);
        p.timer -= dt;
        if (p.timer <= 0) {
          const n = Math.round(p.acc * def.bulbilK);
          this.disperse(p, n);
          p.reserve = clamp(0.3 + 0.7 * p.s, 0, 1);
          p.stage = 'dormant'; p.phase = 'veg'; p.s = 0; p.acc = 0; p.sen = 0; p.bloom = 0;
        }
        return;
      }
      if (mp >= 3.3 && mp < def.dormancy) p.acc += dt * p.s * 0.012 * env;
      const inFlower = mp >= def.flower[0] && mp < def.flower[1];
      if (inFlower && p.s >= def.flower[2]) { p.phase = 'flower'; p.bloom = Math.min(1, p.bloom + dt / 8); }
      else { if (p.phase === 'flower') p.phase = 'veg'; p.bloom = Math.max(0, p.bloom - dt / 6); }
      if ((mp >= def.dormancy && mp < 11.9) || (mp >= 5 && m < 0.08)) { p.phase = 'senesce'; p.timer = 14; }
    }

    rosette(p, def, cal, m, dt) {
      const mp = cal.mpos;
      const inWin = mp >= def.flower[0] && mp < def.flower[1];
      if (inWin && p.s >= def.flower[2] && p.age >= def.minAge) {
        p.phase = 'flower';
        p.bloom = Math.min(1, p.bloom + dt / 12);
        if (p.sp === 'catsear') p.fruit = Math.min(1, p.fruit + dt / 25);
        p.acc += dt * p.s * def.seedRate * p.bloom;
        while (p.acc >= 1) { p.acc -= 1; this.disperse(p, 1); }
      } else {
        if (p.phase === 'flower') p.phase = 'veg';
        p.bloom = Math.max(0, p.bloom - dt / 10);
        p.fruit = Math.max(0, p.fruit - dt / 15);
      }
      const target = clamp((def.need - m) / def.need, 0, 1) * 0.65;
      p.sen += (target - p.sen) * Math.min(1, dt * 0.05);
    }

    perennial(p, def, cal, m, dt) {
      const mp = cal.mpos;
      if (p.phase === 'senesce') {
        p.sen = Math.min(1, p.sen + dt / 14);
        p.bloom = Math.max(0, p.bloom - dt / 4);
        p.timer -= dt;
        if (p.timer <= 0) {
          if (p.years === 0 && p.s < 0.04) { p.s = 0; p.stage = 'gone'; return; }
          p.reserve = Math.max(0.15, p.s, p.reserve * 0.6);
          p.years += 1;
          p.stage = 'dormant'; p.phase = 'veg'; p.s = 0; p.sen = 0; p.bloom = 0; p.fruit = 0;
        }
        return;
      }
      if (p.phase === 'fruit') {
        p.bloom = Math.max(0, p.bloom - dt / 6);
        p.fruit = Math.min(1, p.fruit + dt / 8);
        p.timer -= dt;
        if (p.timer <= 0) { this.disperse(p, Math.round(def.seedMax * p.s * p.vigor + R() * 0.8)); p.phase = 'veg'; p.fruit = 0; }
      } else if (mp >= def.flower[0] && mp < def.flower[1] && p.s >= def.flower[2] && p.years >= 1) {
        p.phase = 'flower'; p.bloom = Math.min(1, p.bloom + dt / 10);
      } else if (p.phase === 'flower') { p.phase = 'fruit'; p.timer = 18; }
      if ((mp >= def.dormancy && mp < 11.9) || (mp >= 6 && m < 0.08)) {
        if (p.phase === 'flower' || p.phase === 'fruit') this.disperse(p, Math.round(def.seedMax * p.s * 0.5));
        p.phase = 'senesce'; p.timer = 14;
      }
    }

    regrow(p, def, cal, dt) {
      p.timer -= dt;
      if (p.timer > 0) return;
      const mp = cal.mpos, m = this.moist;
      if (def.life === 'geophyte' || def.life === 'perennial') {
        const late = def.life === 'geophyte' ? 5.5 : 6.0;
        if (mp >= def.emerge[0] && mp < late && m > 0.2) {
          p.stage = 'active'; p.phase = 'veg'; p.s = def.s0 * 0.6 + 0.15 * p.reserve; p.sen = 0; p.bloom = 0; p.acc = 0;
        } else if (mp >= late || mp < def.emerge[0]) { p.stage = 'dormant'; }
      } else {
        if (m > 0.15) {
          p.stage = 'active'; p.phase = 'veg'; p.s = def.s0 + 0.12 * p.reserve; p.sen = 0; p.bloom = 0; p.fruit = 0; p.acc = 0;
        } else if (R() < 0.006 * dt) p.stage = 'gone';
      }
    }

    /* ---------------- once per day ---------------- */
    daily(day) {
      const cal = calendar(day);
      const wm = cal.wm;

      if (cal.wm === 0 && cal.dom === 0 && day > 0) {
        this.history.push({ year: cal.year, native: this.yearPeak.native, invasive: this.yearPeak.invasive });
        this.events.push({ type: 'year', year: cal.year, native: this.yearPeak.native, invasive: this.yearPeak.invasive });
        this.yearPeak = { native: 0, invasive: 0 };
      }

      // weather
      const p = this.rainedYesterday ? Math.min(0.7, RAINP[wm] * 2.2) : RAINP[wm] * 0.8;
      this.rainToday = R() < p;
      this.fogToday = !this.rainToday && R() < FOGP[wm];
      if (this.rainToday) this.moist = Math.min(1, this.moist + 0.25 + R() * 0.35);
      this.moist -= ET[wm] * (0.4 + 0.8 * this.moist);
      if (this.fogToday) this.moist += 0.008;
      this.moist = clamp(this.moist, 0, 1);
      this.rainedYesterday = this.rainToday;

      // seed bank decay
      for (const k of KEYS) {
        const keep = Math.pow(1 - SPECIES[k].bankDecay, 1 / 365);
        const b = this.bank[k];
        for (let c = 0; c < b.length; c++) b[c] *= keep;
      }

      // outside seed rain: the plot sits in a weedy matrix
      if (wm >= 8 && R() < 0.2) this.addSeed('catsear', R() * PLOT, R() * PLOT, 1);
      if (wm >= 6 && wm <= 11 && R() < 0.04) this.addSeedEdge('plantain');
      if ((wm >= 1 && wm <= 4) && R() < 0.01) this.addSeedEdge('oxalis');
      if (wm >= 7 && wm <= 8 && R() < 0.004) this.addSeed('goldfields', R() * PLOT, R() * PLOT, 1);

      const bins = this.buildBins();
      this.germinate(cal, bins);
      this.emerge(cal);

      // dormant mortality, disturbed soil fading
      for (const q of this.plants) if (q.stage === 'dormant' && R() < 0.12 / 365) q.stage = 'gone';
      this.plants = this.plants.filter((q) => q.stage !== 'gone');
      for (const mk of this.marks) mk.age += 1;
      this.marks = this.marks.filter((mk) => mk.age < 30);

      this.measureCover(bins);
    }

    addSeedEdge(sp) {
      const t = R() * PLOT, side = Math.floor(R() * 4), e = R() * 8;
      const xy = side === 0 ? [t, e] : side === 1 ? [t, PLOT - e - 0.01] : side === 2 ? [e, t] : [PLOT - e - 0.01, t];
      this.addSeed(sp, xy[0], xy[1], 1);
    }

    lightAt(bins, x, y) {
      let l = 1;
      this.forNeighbours(bins, x, y, (q) => {
        const dx = q.x - x, dy = q.y - y;
        if (dx * dx + dy * dy < q.r * q.r) l *= 1 - (q.stage === 'dry' ? 0.3 : SPECIES[q.sp].opacity);
      });
      return l;
    }

    germinate(cal, bins) {
      if (this.moist < 0.35) return;
      const mp = cal.mpos;
      const counts = new Uint8Array(G * G);
      for (const q of this.plants) { const c = this.cellOf(q.x, q.y); if (counts[c] < 255) counts[c]++; }
      let total = this.plants.length;
      for (const k of KEYS) {
        const def = SPECIES[k];
        if (mp < def.germ[0] || mp >= def.germ[1]) continue;
        const b = this.bank[k];
        for (let c = 0; c < b.length; c++) {
          if (b[c] <= 0.001) continue;
          const want = b[c] * def.germ[2];
          let n = Math.floor(want) + (R() < want - Math.floor(want) ? 1 : 0);
          n = Math.min(n, 3, Math.floor(b[c] + 0.999));
          if (!n) continue;
          b[c] = Math.max(0, b[c] - n);
          const cx = (c % G) * CELL, cy = Math.floor(c / G) * CELL;
          for (let i = 0; i < n; i++) {
            if (counts[c] >= CELL_CAP || total >= MAX_PLANTS) break;
            const x = cx + R() * CELL, y = cy + R() * CELL;
            const l = this.lightAt(bins, x, y);
            const est = (def.establish || 1) * l * l;
            if (R() < est) {
              this.add(k, x, y, { s: def.s0 * (0.8 + 0.4 * R()), age: 0 });
              counts[c]++; total++;
            }
          }
        }
      }
    }

    emerge(cal) {
      const mp = cal.mpos;
      for (const p of this.plants) {
        if (p.stage !== 'dormant') continue;
        const def = SPECIES[p.sp];
        if (!def.emerge) continue;
        if (mp >= def.emerge[0] && mp < def.emerge[1] && this.moist > 0.3 && R() < 0.06) {
          p.stage = 'active'; p.phase = 'veg'; p.sen = 0; p.bloom = 0; p.fruit = 0; p.acc = 0;
          p.s = def.life === 'geophyte'
            ? def.s0 + 0.12 * p.reserve
            : def.s0 + 0.45 * p.reserve * Math.min(1, (p.years + 1) / 3);
        }
      }
    }

    measureCover(bins) {
      const N = 30, step = PLOT / N;
      let nat = 0, inv = 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = (i + 0.5) * step, y = (j + 0.5) * step;
        let top = null;
        this.forNeighbours(bins, x, y, (q) => {
          if (q.stage !== 'active') return;
          const dx = q.x - x, dy = q.y - y;
          if (dx * dx + dy * dy < q.r * q.r && (!top || q.h > top.h)) top = q;
        });
        if (top) { if (SPECIES[top.sp].native) nat++; else inv++; }
      }
      this.cover = { native: nat / (N * N), invasive: inv / (N * N) };
      this.yearPeak.native = Math.max(this.yearPeak.native, this.cover.native);
      this.yearPeak.invasive = Math.max(this.yearPeak.invasive, this.cover.invasive);
    }

    /* ---------------- player interaction ---------------- */
    hitTest(x, y) {
      let best = null, bestScore = Infinity;
      for (const p of this.plants) {
        if (!this.isVisible(p) || p.plucking) continue;
        const r = Math.max(p.r, 2.2);
        const dx = p.x - x, dy = p.y - y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > r) continue;
        const score = d / r - (p.stage === 'dry' ? 0 : 0.05);
        if (score < bestScore) { bestScore = score; best = p; }
      }
      return best;
    }

    /* seconds of holding needed; bigger plants and dry clay take longer */
    pluckTime(p) {
      if (p.stage === 'dry') return 0.3 + 0.4 * Math.min(1, p.r / 10);
      const size = Math.min(1, p.r / 14);
      const soil = 1 + 0.7 * (1 - this.moist);
      return Math.min(5, (0.35 + 2.4 * size) * soil);
    }

    pluckStrength(p) { return clamp(p.r / 14, 0.05, 1); }

    pull(p) {
      const def = SPECIES[p.sp];
      const m = this.moist;
      const out = { sp: p.sp, left: null };
      this.pulled++;
      this.marks.push({ x: p.x, y: p.y, r: Math.max(1.5, p.r * 0.5), age: 0 });
      const remove = () => { p.stage = 'gone'; this.plants = this.plants.filter((q) => q !== p); };
      if (p.stage === 'dry') { remove(); return out; }

      if (def.life === 'geophyte') {
        // ripe bulbils on the stem fall back into the soil
        const drop = Math.floor(p.acc * def.bulbilK * 0.6);
        for (let i = 0; i < drop; i++) this.addSeed(p.sp, p.x + (R() - 0.5) * 8, p.y + (R() - 0.5) * 8, 1);
        p.reserve *= 0.5;
        if (R() < def.pullKeepsBulb && p.reserve > 0.06) {
          Object.assign(p, { stage: 'regrow', timer: 20 + R() * 15, s: 0, acc: 0, bloom: 0, sen: 0, phase: 'veg' });
          out.left = 'bulb';
        } else remove();
      } else if (def.life === 'rosette') {
        const chance = p.age > 60 ? def.resprout[0] + def.resprout[1] * (1 - m) : 0.02;
        if (p.sp === 'catsear' && p.fruit > 0.3) this.disperse(p, Math.round(3 * p.s)); // ripe heads shatter
        if (R() < chance) {
          Object.assign(p, { stage: 'regrow', timer: 18 + R() * 12, reserve: 0.3, s: 0, bloom: 0, fruit: 0, acc: 0, phase: 'veg' });
          out.left = 'root';
        } else remove();
      } else if (def.life === 'perennial') {
        if (p.years > 0 && R() < def.pullKeepsRoot) {
          p.reserve *= 0.5;
          Object.assign(p, { stage: 'regrow', timer: 25, s: 0, bloom: 0, fruit: 0, phase: 'veg' });
          out.left = 'root';
        } else remove();
      } else {
        if (p.phase === 'fruit') this.disperse(p, Math.round(def.seedMax * p.s * 0.5 * p.fruit));
        remove();
      }
      return out;
    }

    status(p) {
      if (p.stage === 'dry') return 'dried, seeds shed';
      if (p.phase === 'senesce') return SPECIES[p.sp].life === 'annual' ? 'withering' : 'going dormant';
      if (p.phase === 'fruit') return 'setting seed';
      if (p.phase === 'flower') return p.fruit > 0.4 ? 'flowering and seeding' : 'in bloom';
      if (p.age < 45 && p.s < 0.15) return 'seedling';
      if (p.sen > 0.3) return 'drought-stressed';
      return 'growing';
    }

    /* ---------------- persistence ---------------- */
    serialize() {
      const bank = {};
      for (const k of KEYS) bank[k] = Array.from(this.bank[k], (v) => Math.round(v * 100) / 100);
      return JSON.stringify({
        v: 1, day: this.day, moist: this.moist, rainToday: this.rainToday, fogToday: this.fogToday,
        rainedYesterday: this.rainedYesterday, nextId: this.nextId,
        plants: this.plants.map((p) => { const o = Object.assign({}, p); delete o.plucking; delete o.env; return o; }),
        bank, marks: this.marks, cover: this.cover, yearPeak: this.yearPeak, history: this.history, pulled: this.pulled
      });
    }

    static revive(json) {
      const o = typeof json === 'string' ? JSON.parse(json) : json;
      const bank = {};
      for (const k of KEYS) bank[k] = Float32Array.from(o.bank[k] || new Array(G * G).fill(0));
      return Object.assign(o, { bank, events: [] });
    }
  }

  const api = { Sim, SPECIES, KEYS, PLOT, MNAMES, MLEN, calendar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Eco = api;
})(this);
