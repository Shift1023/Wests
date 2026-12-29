/* Xəzər Sürəti — yarış rejimi: sahil boyu sonsuz şose, sıx trafik */
'use strict';

const CHUNK = 40;          /* hər hissənin uzunluğu (m) */
const ROAD_HALF = 8.4;
const LAMP_GAP = 40;
const LANES = [-5.4, -1.8, 1.8, 5.4];
/* dəniz yolun sağında başlasın deyə su səthi sürüşdürülür */
const RACE_SEA_SHIFT = [-700, 0.9, 0];

/* Yolun forması: s = gedilən məsafə, d = mərkəzdən yana sürüşmə (sağ +) */
const Track = {
  x: (s) => 40 * Math.sin(s / 260) + 25 * Math.sin(s / 143 + 1.3) - 24,
  y: (s) => 7 + 2.6 * Math.sin(s / 190) + 1.7 * Math.sin(s / 97 + 2),
  dx: (s) => (40 / 260) * Math.cos(s / 260) + (25 / 143) * Math.cos(s / 143 + 1.3),
  dy: (s) => (2.6 / 190) * Math.cos(s / 190) + (1.7 / 97) * Math.cos(s / 97 + 2),
  ddx: (s) => -(40 / 67600) * Math.sin(s / 260) - (25 / 20449) * Math.sin(s / 143 + 1.3),
};

/* origin: rəqəmlər böyüməsin deyə dünyanın başlanğıc nöqtəsi vaxtaşırı sürüşür */
function roadPoint(s, d, height, origin) {
  const dx = Track.dx(s);
  const k = 1 / Math.hypot(1, dx);
  return [Track.x(s) + d * k, Track.y(s) + height, -(s - origin) + d * dx * k];
}

function biomeAt(s) {
  const zone = Math.floor((s + 200) / 560);
  if (zone <= 0) return 'forest';
  const order = ['city', 'rocks', 'forest', 'city', 'forest', 'rocks'];
  return order[(zone - 1) % order.length];
}

function leftHeight(s, d) {
  const off = -d - 11;
  const biome = biomeAt(s);
  const amp = biome === 'city' ? 0.12 : biome === 'rocks' ? 1.5 : 1;
  const rise = smoothstep(0, 75, off) * (5 + fbm2(s * 0.011, d * 0.022) * 30);
  const bumps = smoothstep(0, 10, off) * (fbm2(s * 0.09, d * 0.09) - 0.45) * 2.2;
  return Track.y(s) - 0.06 + (rise + bumps) * amp;
}

function rightHeight(s, d) {
  const u = smoothstep(10, 36, d);
  const bumps = smoothstep(9.5, 13, d) * (fbm2(s * 0.12, d * 0.12) - 0.5) * 0.9;
  return lerp(Track.y(s) - 0.08, -2.6, u) + bumps * (1 - u);
}

/* ---------- Tikililər ---------- */
function raceBuilding(b, p, rng, yaw) {
  const w = 8 + rng() * 9, depth = 8 + rng() * 9;
  const h = 9 + Math.pow(rng(), 1.7) * 46;
  const glass = rng() < 0.45;
  const palette = glass
    ? [[0.03, 0.09, 0.14], [0.04, 0.12, 0.11], [0.05, 0.06, 0.12]]
    : [[0.62, 0.52, 0.34], [0.52, 0.48, 0.4], [0.3, 0.4, 0.5], [0.5, 0.22, 0.13], [0.66, 0.56, 0.42]];
  const col = palette[Math.floor(rng() * palette.length)].map((c) => c * (0.85 + rng() * 0.3));
  b.box(p[0], p[1] + h / 2 - 1.5, p[2], w, h + 3, depth, col, glass ? MAT.TOWER : MAT.BUILDING, yaw);
  b.box(p[0], p[1] + h + 0.2, p[2], w + 0.5, 0.45, depth + 0.5, [0.2, 0.21, 0.23], MAT.METAL, yaw);
  if (h > 24) {
    const neon = NEON[Math.floor(rng() * NEON.length)];
    b.box(p[0], p[1] + h + 0.55, p[2], w + 0.3, 0.18, depth + 0.3, neon, MAT.SIGN, yaw);
    b.tube([p[0], p[1] + h, p[2]], [p[0], p[1] + h + 10, p[2]], 0.12, 0.04, 5, [0.4, 0.4, 0.42], MAT.METAL);
    b.box(p[0], p[1] + h + 10, p[2], 0.3, 0.3, 0.3, [1.0, 0.05, 0.03], MAT.LAMP);
  } else {
    b.box(p[0] + w * 0.2, p[1] + h + 1, p[2], w * 0.25, 1.2, depth * 0.3, [0.25, 0.26, 0.28], MAT.METAL, yaw);
  }
}

function addBoat(b, p, rng) {
  const white = [0.75, 0.77, 0.8];
  const yaw = rng() * Math.PI;
  b.box(p[0], 0.55, p[2], 3.2, 1.3, 11, white, MAT.METAL, yaw);
  b.box(p[0], 1.7, p[2], 2.3, 1.1, 4.5, white, MAT.METAL, yaw);
  b.box(p[0], 1.8, p[2], 2.34, 0.4, 4.2, [0.02, 0.04, 0.07], MAT.GLASS, yaw);
  b.tube([p[0], 2.2, p[2]], [p[0], 6.5, p[2]], 0.09, 0.05, 5, white, MAT.METAL);
  b.box(p[0], 6.6, p[2], 0.35, 0.35, 0.35, [1.0, 0.85, 0.5], MAT.LAMP);
}

function lampInfo(k) {
  return { s: k * LAMP_GAP + 17, side: k % 2 === 0 ? 1 : -1 };
}

/* ---------- Bir hissəni qurmaq ---------- */
function buildChunk(index) {
  const b = new Builder();
  const s0 = index * CHUNK;
  const rng = makeRng(index * 7919 + 1234);
  const P = (s, d, h) => roadPoint(s, d, h, s0);
  const ground = (s, d) => {
    const p = roadPoint(s, d, 0, s0);
    p[1] = d < 0 ? leftHeight(s, d) : rightHeight(s, d);
    return p;
  };
  const uvBase = ((s0 % 900) + 900) % 900;
  const road = [7.65, 2, 0];

  /* asfalt */
  const cols = [-ROAD_HALF, -4.2, 0, 4.2, ROAD_HALF];
  for (let i = 0; i < 20; i++) {
    const sa = s0 + i * 2, sb = sa + 2;
    for (let c = 0; c < cols.length - 1; c++) {
      const d0 = cols[c], d1 = cols[c + 1];
      for (const [s, d] of [[sa, d0], [sa, d1], [sb, d1], [sa, d0], [sb, d1], [sb, d0]]) {
        b.vert(P(s, d, 0.02), [0, 1, 0], road, MAT.ROAD, d, uvBase + (s - s0));
      }
    }
  }

  /* yer səthi: solda təpələr, sağda qumlu sahil */
  const leftCols = [-260, -190, -135, -95, -68, -48, -33, -23, -16, -12, -10, -ROAD_HALF];
  const rightCols = [ROAD_HALF, 9.4, 11, 13, 16, 20, 25, 31, 38, 46];
  const biome = biomeAt(s0 + CHUNK / 2);
  for (const list of [leftCols, rightCols]) {
    for (let i = 0; i < 8; i++) {
      const sa = s0 + i * 5, sb = sa + 5;
      for (let c = 0; c < list.length - 1; c++) {
        const d0 = list[c], d1 = list[c + 1];
        const pts = [ground(sa, d0), ground(sa, d1), ground(sb, d1), ground(sb, d0)];
        let n = V.norm(V.cross(V.sub(pts[2], pts[0]), V.sub(pts[3], pts[1])));
        if (n[1] < 0) n = V.mul(n, -1);
        const shade = 0.82 + hash2(Math.floor(sa / 5), Math.round(d0)) * 0.36;
        let col, mat = MAT.GROUND;
        if (d0 >= 10.5) { col = [0.42, 0.31, 0.17]; mat = MAT.SAND; }
        else if (d0 >= ROAD_HALF) col = [0.1, 0.13, 0.04];
        else if (d1 >= -10.5) col = [0.12, 0.11, 0.07];
        else if (biome === 'city') col = d0 > -18 ? [0.2, 0.19, 0.17] : [0.07, 0.1, 0.045];
        else if (biome === 'rocks') col = n[1] < 0.88 ? [0.2, 0.13, 0.08] : [0.26, 0.18, 0.08];
        else col = n[1] < 0.8 ? [0.11, 0.09, 0.05] : [0.055, 0.12, 0.025];
        b.quad(pts[0], pts[1], pts[2], pts[3], V.mul(col, shade), mat, n);
      }
    }
  }

  /* hər iki tərəfdə qoruyucu çəpər */
  const rail = [0.5, 0.52, 0.56];
  for (const side of [-1, 1]) {
    const d = side * 8.75;
    for (let i = 0; i < 8; i++) {
      const sa = s0 + i * 5, sb = sa + 5;
      const a = P(sa, d, 0), c = P(sb, d, 0);
      for (const h of [0.55, 0.82]) {
        b.quad(P(sa, d, h - 0.09), P(sb, d, h - 0.09), P(sb, d, h + 0.09), P(sa, d, h + 0.09), rail, MAT.METAL);
      }
      b.box(a[0], a[1] + 0.45, a[2], 0.1, 0.95, 0.14, [0.3, 0.32, 0.35], MAT.METAL);
      b.box((c[0] + a[0]) / 2, (a[1] + c[1]) / 2 + 0.94, (a[2] + c[2]) / 2, 0.11, 0.06, 0.3,
        side > 0 ? [1.0, 0.45, 0.05] : [0.6, 0.8, 1.0], MAT.LAMP);
    }
  }

  /* küçə lampaları */
  for (let k = Math.floor(s0 / LAMP_GAP) - 1; k <= Math.floor((s0 + CHUNK) / LAMP_GAP); k++) {
    const { s, side } = lampInfo(k);
    if (s < s0 || s >= s0 + CHUNK) continue;
    const pole = [0.22, 0.24, 0.27];
    const top = P(s, side * 9.3, 7.0), head = P(s, side * 6.9, 7.45);
    b.tube(P(s, side * 9.3, 0), top, 0.14, 0.09, 8, pole, MAT.METAL);
    b.tube(top, head, 0.08, 0.06, 6, pole, MAT.METAL);
    b.box(head[0], head[1], head[2], 0.8, 0.18, 0.42, pole, MAT.METAL);
    b.box(head[0], head[1] - 0.12, head[2], 0.62, 0.08, 0.32, [1.0, 0.7, 0.36], MAT.LAMP);
  }

  /* sol tərəfin təbiəti */
  if (biome === 'forest') {
    for (let i = 0; i < 44; i++) {
      const s = s0 + rng() * CHUNK;
      const p = ground(s, -(11.5 + Math.pow(rng(), 1.5) * 85));
      p[1] -= 0.25;
      if (rng() < 0.55) addPine(b, p, 4 + rng() * 6, rng);
      else addTree(b, p, 3.5 + rng() * 4.5, rng);
    }
  } else if (biome === 'city') {
    for (let i = 0; i < 2; i++) {
      const s = s0 + 10 + i * 20;
      const yaw = -Math.atan(Track.dx(s));
      raceBuilding(b, ground(s, -(25 + rng() * 6)), rng, yaw);
      raceBuilding(b, ground(s + 6, -(47 + rng() * 12)), rng, yaw);
      if (rng() < 0.7) raceBuilding(b, ground(s - 4, -(76 + rng() * 30)), rng, rng());
      addTree(b, ground(s - 6, -12.5), 3.6 + rng() * 1.6, rng);
      addTree(b, ground(s + 4, -12.5), 3.6 + rng() * 1.6, rng);
    }
  } else {
    for (let i = 0; i < 15; i++) {
      const s = s0 + rng() * CHUNK;
      const p = ground(s, -(13 + rng() * 60));
      const r = 0.6 + Math.pow(rng(), 2) * 4.2;
      const tint = 0.8 + rng() * 0.45;
      b.blob(p, r, r * (0.6 + rng() * 0.8), r, [0.24 * tint, 0.16 * tint, 0.095 * tint], MAT.GROUND, rng, 0.36, 7, 5, false);
    }
    for (let i = 0; i < 12; i++) {
      const s = s0 + rng() * CHUNK;
      addPine(b, ground(s, -(12 + rng() * 45)), 2.5 + rng() * 3.5, rng);
    }
  }

  /* yol kənarında kollar */
  for (let i = 0; i < 14; i++) {
    const s = s0 + rng() * CHUNK;
    const p = ground(s, rng() < 0.5 ? -(9.8 + rng() * 2.4) : 9.6 + rng() * 2);
    const r = 0.25 + rng() * 0.45;
    b.blob([p[0], p[1] + r * 0.4, p[2]], r, r * 0.75, r, [0.07, 0.13, 0.03], MAT.LEAF, rng, 0.35, 6, 4);
  }

  /* sahil: palmalar, qayalar, yaxtalar */
  for (let i = 0; i < 4; i++) {
    if (rng() < (biome === 'rocks' ? 0.3 : 0.75)) {
      const p = ground(s0 + i * 10 + rng() * 6, 10.8 + rng() * 5);
      p[1] -= 0.2;
      addPalm(b, p, 6 + rng() * 3.5, rng);
    }
  }
  for (let i = 0; i < 5; i++) {
    const p = ground(s0 + rng() * CHUNK, 26 + rng() * 9);
    const r = 0.5 + rng() * 1.6;
    b.blob([p[0], Math.max(p[1], -0.3), p[2]], r, r * 0.7, r, [0.14, 0.12, 0.1], MAT.GROUND, rng, 0.35, 7, 4, false);
  }
  if (rng() < 0.2) addBoat(b, P(s0 + rng() * CHUNK, 90 + rng() * 160, 0), rng);

  /* yol üstü tağ */
  if (index % 23 === 11) {
    const s = s0 + 20;
    const grey = [0.2, 0.22, 0.26];
    for (const side of [-1, 1]) {
      const a = P(s, side * 9.6, 0);
      b.box(a[0], a[1] + 3.4, a[2], 0.45, 6.8, 0.45, grey, MAT.METAL);
    }
    const c = P(s, 0, 6.6);
    const yaw = -Math.atan(Track.dx(s));
    b.box(c[0], c[1], c[2], 19.6, 0.55, 0.5, grey, MAT.METAL, yaw);
    b.box(c[0], c[1] - 0.33, c[2], 19.0, 0.08, 0.2, [0.15, 0.8, 1.0], MAT.SIGN, yaw);
    for (const d of [-4, 4]) {
      const sg = P(s, d, 5.55);
      b.box(sg[0], sg[1], sg[2], 5.4, 1.5, 0.12, [0.01, 0.16, 0.09], MAT.GROUND, yaw);
      const front = P(s - 0.09, d, 5.55);
      b.box(front[0], front[1] + 0.3, front[2], 3.8, 0.2, 0.02, [0.7, 0.72, 0.72], MAT.METAL, yaw);
      b.box(front[0] - 0.6, front[1] - 0.25, front[2], 2.6, 0.2, 0.02, [0.7, 0.72, 0.72], MAT.METAL, yaw);
    }
  }
  return b.array();
}

/* ---------- Yarışın öz gedişi ---------- */
const Race = {
  active: false,
  origin: 0,
  chunks: new Map(),
  nextPickup: 0,

  updateChunks(gl, s, budget) {
    const first = Math.floor((s - 80) / CHUNK);
    const last = Math.floor((s + 760) / CHUNK);
    for (const [i, c] of this.chunks) {
      if (i < first || i > last) {
        c.mesh.dispose();
        this.chunks.delete(i);
      }
    }
    let built = 0;
    /* şosenin ağacları şəhərin toqquşma siyahısına düşməsin */
    scenery.noCollide = true;
    for (let i = first; i <= last && built < budget; i++) {
      if (this.chunks.has(i)) continue;
      this.chunks.set(i, { mesh: new Mesh(gl, buildChunk(i)), s0: i * CHUNK });
      built++;
    }
    scenery.noCollide = false;
  },

  /* (s, d) koordinatından dünya mövqeyi və istiqaməti */
  place(car, s, d, yawOff, flip) {
    const p = roadPoint(s, d, 0, this.origin);
    car.s = s;
    car.d = d;
    car.x = p[0];
    car.y = p[1];
    car.z = p[2];
    car.curb = -0.05;
    car.yaw = Math.atan(Track.dx(s)) + yawOff + (flip ? Math.PI : 0);
    car.pitch = Math.atan(Track.dy(s)) * (flip ? -1 : 1);
  },

  initPlayer(car, s, v) {
    Object.assign(car, { v, vd: 0, yawOff: 0, slip: 0, air: false });
    this.place(car, s, 1.8, 0);
    this.sync(car);
  },

  sync(car) {
    const [fx, fz] = forwardOf(car.yaw);
    car.vx = fx * car.v;
    car.vz = fz * car.v;
    car.vf = car.v;
  },

  trafficCount() { return [9, 17, 26][settings.traffic]; },

  spawn(player, minAhead, maxAhead) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const s = player.s + minAhead + Traffic.rng() * (maxAhead - minAhead);
      const lane = Math.floor(Traffic.rng() * 4);
      let near = 0, clash = false;
      for (const o of traffic) {
        const gap = Math.abs(o.s - s);
        if (gap < 28) near++;
        if (gap < 22 && o.lane === lane) clash = true;
      }
      /* yolu tam bağlamırıq: yaxınlıqda ən çox iki maşın */
      if (clash || near >= 2) continue;
      const dir = lane < 2 ? -1 : 1;
      let type = Traffic.pickType();
      let big = type === 'truck' || type === 'bus';
      if (big && (lane === 1 || lane === 2)) { type = 'volt'; big = false; }
      const speed = big ? 16 + Traffic.rng() * 6 : 19 + Traffic.rng() * 13;
      const car = Traffic.create(renderer.gl, models, 0, 0, 0, type);
      Object.assign(car, {
        state: 'drive', lane, dir, v: speed * dir, cruise: speed * dir, big,
        change: 4 + Traffic.rng() * 10, vLat: 0, turnRate: 0, angle: 0,
      });
      this.place(car, s, LANES[lane], 0, dir < 0);
      traffic.push(car);
      return;
    }
  },

  resetTraffic(player) {
    clearTraffic();
    for (let i = 0; i < this.trafficCount(); i++) this.spawn(player, 55, 760);
  },

  updateTraffic(dt, player) {
    for (const c of traffic) {
      if (c.state === 'wreck') {
        c.d = clamp(c.d + c.vLat * dt, -8.0, 8.0);
        c.vLat *= Math.exp(-1.6 * dt);
        c.angle += c.turnRate * dt;
        c.turnRate *= Math.exp(-1.3 * dt);
        c.v = damp(c.v, 0, 1.2, dt);
        c.wreckTime += dt;
      } else {
        /* öndəki maşına çatanda sürəti azalt */
        let goal = c.cruise;
        for (const o of traffic) {
          if (o === c || Math.abs(o.d - c.d) > 2) continue;
          const gap = (o.s - c.s) * c.dir;
          if (gap > 0 && gap < 24 && Math.abs(o.v) < Math.abs(goal)) goal = Math.abs(o.v) * c.dir * (gap < 12 ? 0.8 : 1);
        }
        c.v = damp(c.v, goal, 1.6, dt);
        c.change -= dt;
        if (c.change <= 0 && c.dir > 0 && !c.big) {
          c.change = 6 + Traffic.rng() * 10;
          const next = c.lane === 2 ? 3 : 2;
          const free = !traffic.some((o) => o !== c && o.lane === next && Math.abs(o.s - c.s) < 26) && Math.abs(player.s - c.s) > 45;
          if (free) c.lane = next;
        }
        c.d += clamp(LANES[c.lane] - c.d, -1.8 * dt, 1.8 * dt);
      }
      c.spin -= (c.v * c.dir * dt) / c.model.radius;
      this.place(c, c.s + c.v * dt, c.d, c.angle, c.dir < 0);
      this.sync(c);
      c.vx *= c.dir;
      c.vz *= c.dir;
    }
    traffic = traffic.filter((c) => {
      const keep = c.s > player.s - 80 && c.s < player.s + 850;
      if (!keep) c.body.dispose();
      return keep;
    });
    if (traffic.length < this.trafficCount()) this.spawn(player, 330, 780);
  },

  /* bonuslar zolaqların üstündə düzülür */
  updatePickups(player) {
    if (player.s + 420 > this.nextPickup) {
      const kind = Traffic.rng() < 0.7 ? 'nitro' : 'repair';
      pickups.push({ s: this.nextPickup, d: LANES[Math.floor(Traffic.rng() * 4)], kind });
      this.nextPickup += 170 + Traffic.rng() * 190;
    }
    for (const p of pickups) {
      const at = roadPoint(p.s, p.d, 0, this.origin);
      p.x = at[0];
      p.z = at[2];
    }
  },

  /* uzaqlaşdıqca koordinat başlanğıcını yaxına çəkirik */
  rebase(player) {
    if (player.s - this.origin < 4000) return;
    const shift = player.s - this.origin;
    this.origin += shift;
    player.z += shift;
    for (const c of traffic) c.z += shift;
    for (const p of pickups) p.z += shift;
    for (const p of flying) p.z += shift;
    for (const p of particles) p.pos[2] += shift;
  },
};
