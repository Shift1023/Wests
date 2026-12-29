/* Xəzər Sürəti — şəhər və təbiət: binalar, ağaclar, işıqforlar, əşyalar */
'use strict';

const TILE = 120;
const COLL_CELL = 24;

const scenery = {
  builders: new Map(),
  tiles: [],
  colliders: new Map(),
  props: [],
  propHash: new Map(),
  parked: [],
};

function tileAt(x, z) {
  const key = Math.floor(x / TILE) + ',' + Math.floor(z / TILE);
  let b = scenery.builders.get(key);
  if (!b) scenery.builders.set(key, (b = new Builder()));
  return b;
}

function hashInsert(map, item, x0, x1, z0, z1) {
  for (let i = Math.floor(x0 / COLL_CELL); i <= Math.floor(x1 / COLL_CELL); i++) {
    for (let j = Math.floor(z0 / COLL_CELL); j <= Math.floor(z1 / COLL_CELL); j++) {
      const key = i + ',' + j;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }
  }
}

function hashQuery(map, x, z, r, out) {
  out.length = 0;
  for (let i = Math.floor((x - r) / COLL_CELL); i <= Math.floor((x + r) / COLL_CELL); i++) {
    for (let j = Math.floor((z - r) / COLL_CELL); j <= Math.floor((z + r) / COLL_CELL); j++) {
      const list = map.get(i + ',' + j);
      if (list) for (const item of list) if (!out.includes(item)) out.push(item);
    }
  }
  return out;
}

function solidBox(x0, x1, z0, z1, top) {
  if (scenery.noCollide) return;
  hashInsert(scenery.colliders, { box: true, x0, x1, z0, z1, top }, x0, x1, z0, z1);
}
function solidCircle(x, z, r, top = 3) {
  if (scenery.noCollide) return;
  hashInsert(scenery.colliders, { box: false, x, z, r, top }, x - r, x + r, z - r, z + r);
}

function addProp(type, x, z, yaw = 0) {
  const def = PROP_TYPES[type];
  const p = { type, x, z, y: groundHeight(x, z) + def.cy, yaw, r: def.r, standing: true };
  p.home = { x, z, y: p.y, yaw };
  scenery.props.push(p);
  hashInsert(scenery.propHash, p, x - def.r, x + def.r, z - def.r, z + def.r);
  return p;
}

/* ---------- Bitkilər ---------- */
function addPine(b, p, h, rng) {
  b.tube(p, [p[0], p[1] + h * 0.3, p[2]], h * 0.035, h * 0.025, 5, [0.09, 0.055, 0.035], MAT.GROUND);
  const tint = 0.8 + rng() * 0.5;
  for (let i = 0; i < 3; i++) {
    const base = p[1] + h * (0.18 + i * 0.22);
    b.tube([p[0], base, p[2]], [p[0], base + h * (0.42 - i * 0.04), p[2]], h * (0.23 - i * 0.05), 0, 7,
      [0.025 * tint, 0.085 * tint, 0.045 * tint], MAT.LEAF);
  }
  solidCircle(p[0], p[2], 0.35);
}

function addTree(b, p, h, rng) {
  b.tube(p, [p[0], p[1] + h * 0.55, p[2]], h * 0.045, h * 0.03, 5, [0.1, 0.065, 0.04], MAT.GROUND);
  const autumn = rng() < 0.12;
  const tint = 0.75 + rng() * 0.6;
  const col = autumn ? [0.28 * tint, 0.12 * tint, 0.015] : [0.05 * tint, 0.135 * tint, 0.028 * tint];
  b.blob([p[0], p[1] + h * 0.72, p[2]], h * 0.3, h * 0.28, h * 0.3, col, MAT.LEAF, rng, 0.26, 7, 5);
  b.blob([p[0] + h * 0.16, p[1] + h * 0.58, p[2] + h * 0.08], h * 0.2, h * 0.18, h * 0.2, col, MAT.LEAF, rng, 0.26, 6, 4);
  solidCircle(p[0], p[2], 0.35);
}

function addPalm(b, p, h, rng) {
  const lean = (rng() - 0.5) * 0.2, leanZ = (rng() - 0.5) * 0.16;
  let prev = p;
  for (let i = 1; i <= 5; i++) {
    const u = i / 5;
    const next = [p[0] + lean * h * u * u, p[1] + h * u, p[2] + leanZ * h * u * u];
    b.tube(prev, next, 0.25 - u * 0.09, 0.23 - u * 0.09, 6, [0.16, 0.105, 0.055], MAT.GROUND);
    prev = next;
  }
  const top = prev;
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + rng() * 0.5;
    const dir = [Math.cos(a), 0, Math.sin(a)];
    const side = [-dir[2], 0, dir[0]];
    const len = h * (0.34 + rng() * 0.12);
    const up = 0.45 + rng() * 0.45;
    let last = top, lastW = 0.12;
    for (let i = 1; i <= 4; i++) {
      const u = i / 4;
      const cur = [top[0] + dir[0] * len * u, top[1] + len * (up * u - 0.9 * u * u), top[2] + dir[2] * len * u];
      const w = i === 4 ? 0.02 : 0.55 * Math.sin(u * 2.6) + 0.12;
      for (const s of [-1, 1]) {
        const a0 = V.add(last, V.mul(side, lastW * s)), a1 = V.add(cur, V.mul(side, w * s));
        a0[1] -= lastW * 0.35; a1[1] -= w * 0.35;
        b.quad(last, a0, a1, cur, [0.045, 0.15 + 0.03 * (i % 2), 0.035], MAT.LEAF, [0, 1, 0]);
      }
      last = cur; lastW = w;
    }
  }
  b.blob([top[0], top[1] - 0.15, top[2]], 0.3, 0.28, 0.3, [0.14, 0.07, 0.02], MAT.GROUND, rng, 0.1, 6, 4);
  solidCircle(p[0], p[2], 0.35);
}

/* ---------- Binalar ---------- */
const NEON = [[0.1, 0.8, 1.0], [1.0, 0.2, 0.55], [1.0, 0.55, 0.05], [0.45, 0.3, 1.0], [0.15, 1.0, 0.55]];
const pick = (list, rng) => list[Math.floor(rng() * list.length)];

function glassTower(b, x, z, w, d, h, rng) {
  const tint = pick([[0.03, 0.09, 0.14], [0.04, 0.12, 0.11], [0.1, 0.09, 0.07], [0.05, 0.06, 0.12], [0.12, 0.12, 0.14]], rng);
  const frame = pick([[0.5, 0.52, 0.55], [0.14, 0.15, 0.17], [0.6, 0.5, 0.3]], rng);
  const neon = pick(NEON, rng);
  b.box(x, 2.6, z, w + 1.2, 5.2, d + 1.2, [0.55, 0.52, 0.46], MAT.SHOP);
  b.box(x, 5.4, z, w + 2.4, 0.4, d + 2.4, frame, MAT.METAL);
  const tiers = h > 60 ? 3 : h > 35 ? 2 : 1;
  let y = 5.6, tw = w, td = d;
  for (let i = 0; i < tiers; i++) {
    const th = (h - 5.6) * (tiers === 1 ? 1 : [0.55, 0.3, 0.15][i] / (tiers === 2 ? 0.85 : 1));
    b.box(x, y + th / 2, z, tw, th, td, tint, MAT.TOWER);
    y += th;
    b.box(x, y + 0.15, z, tw + 0.3, 0.35, td + 0.3, frame, MAT.METAL);
    for (const s of [-1, 1]) {
      b.box(x, y + 0.38, z + (s * td) / 2, tw + 0.1, 0.14, 0.14, neon, MAT.SIGN);
      b.box(x + (s * tw) / 2, y + 0.38, z, 0.14, 0.14, td + 0.1, neon, MAT.SIGN);
    }
    tw *= 0.72; td *= 0.72;
  }
  if (rng() < 0.6) {
    b.tube([x, y, z], [x, y + 12, z], 0.35, 0.05, 6, [0.5, 0.52, 0.55], MAT.METAL);
    b.box(x, y + 12, z, 0.4, 0.4, 0.4, [1.0, 0.05, 0.03], MAT.LAMP);
  } else {
    b.box(x, y + 1, z, tw * 0.7, 2, td * 0.7, [0.3, 0.32, 0.35], MAT.METAL);
  }
  solidBox(x - w / 2 - 0.6, x + w / 2 + 0.6, z - d / 2 - 0.6, z + d / 2 + 0.6, h);
}

function apartment(b, x, z, w, d, h, rng) {
  const col = pick([[0.62, 0.52, 0.34], [0.7, 0.66, 0.58], [0.36, 0.42, 0.5], [0.5, 0.22, 0.13], [0.66, 0.56, 0.42], [0.3, 0.45, 0.4]], rng)
    .map((c) => c * (0.85 + rng() * 0.25));
  b.box(x, h / 2, z, w, h, d, col, MAT.BUILDING);
  b.box(x, h + 0.25, z, w + 0.6, 0.55, d + 0.6, V.mul(col, 0.65), MAT.GROUND);
  const front = rng() < 0.5 ? -1 : 1;
  for (let y = 6.4; y < h - 2; y += 3.2) {
    b.box(x, y, z + (front * (d / 2 + 0.45)), w * 0.86, 0.14, 0.9, [0.55, 0.55, 0.55], MAT.GROUND);
    b.box(x, y + 0.55, z + (front * (d / 2 + 0.88)), w * 0.86, 0.9, 0.05, [0.08, 0.14, 0.2], MAT.GLASS);
  }
  for (let i = 0; i < 3; i++) {
    b.box(x + (rng() - 0.5) * w * 0.6, h + 1.1, z + (rng() - 0.5) * d * 0.6, 1.6 + rng() * 2, 1.1, 1.6 + rng(), [0.36, 0.37, 0.39], MAT.METAL);
  }
  solidBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h);
}

function shopRow(b, x, z, w, d, rng) {
  const col = pick([[0.72, 0.68, 0.6], [0.25, 0.27, 0.3], [0.55, 0.3, 0.2], [0.8, 0.8, 0.82]], rng);
  const h = 5 + rng() * 4;
  b.box(x, h / 2, z, w, h, d, col, MAT.GROUND);
  b.box(x, 1.8, z, w + 0.12, 3, d + 0.12, col, MAT.SHOP);
  b.box(x, h + 0.2, z, w + 0.4, 0.4, d + 0.4, V.mul(col, 0.6), MAT.GROUND);
  const n = Math.max(1, Math.floor(w / 9));
  for (let i = 0; i < n; i++) {
    const sx = x - w / 2 + ((i + 0.5) * w) / n;
    const awning = pick([[0.6, 0.05, 0.04], [0.04, 0.3, 0.5], [0.1, 0.35, 0.12], [0.85, 0.5, 0.03]], rng);
    for (const s of [-1, 1]) {
      b.box(sx, 3.5, z + s * (d / 2 + 0.7), (w / n) * 0.8, 0.18, 1.4, awning, MAT.GROUND);
      b.box(sx, 4.25, z + s * (d / 2 + 0.1), (w / n) * 0.62, 0.8, 0.12, pick(NEON, rng), MAT.SIGN);
    }
  }
  solidBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h);
}

function house(b, x, z, y, rng) {
  const w = 7 + rng() * 4, d = 6 + rng() * 3, h = 3.2 + rng() * 2.4;
  const col = pick([[0.75, 0.68, 0.52], [0.8, 0.8, 0.76], [0.6, 0.4, 0.26], [0.46, 0.56, 0.62]], rng);
  const roof = pick([[0.45, 0.09, 0.05], [0.12, 0.14, 0.18], [0.36, 0.18, 0.08]], rng);
  b.box(x, y + h / 2 - 0.6, z, w, h + 1.2, d, col, MAT.BUILDING);
  const top = y + h, rise = 2.1, hw = w / 2 + 0.45, hd = d / 2 + 0.45;
  const a = [x - hw, top, z - hd], bb = [x + hw, top, z - hd], c = [x + hw, top, z + hd], dd = [x - hw, top, z + hd];
  const r1 = [x - hw, top + rise, z], r2 = [x + hw, top + rise, z];
  b.quad(a, bb, r2, r1, roof, MAT.GROUND, V.norm([0, hd, -rise]));
  b.quad(dd, c, r2, r1, roof, MAT.GROUND, V.norm([0, hd, rise]));
  b.tri(a, r1, dd, col, MAT.GROUND, [-1, 0, 0]);
  b.tri(bb, c, r2, col, MAT.GROUND, [1, 0, 0]);
  b.box(x + w * 0.2, top + 1.7, z - d * 0.2, 0.6, 1.4, 0.6, [0.4, 0.18, 0.1], MAT.GROUND);
  solidBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h + rise);
}

/* ---------- Şəhər məhəllələri ---------- */
function blockRect(i, j) {
  return {
    x0: GRID[i] + streetHalf(GRID[i]), x1: GRID[i + 1] - streetHalf(GRID[i + 1]),
    z0: GRID[j] + streetHalf(GRID[j]), z1: GRID[j + 1] - streetHalf(GRID[j + 1]),
  };
}

function buildBlock(i, j, rng) {
  const r = blockRect(i, j);
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
  const b = tileAt(cx, cz);
  const Y = 0.14;
  const ring = Math.max(Math.abs((i - 2.5) * 120), Math.abs((j - 2.5) * 120));
  const park = i === 3 && j === 2;
  const lot = i === 0 && j === 5;

  /* səki və bordür */
  const top = (x0, x1, z0, z1, color, mat, y) =>
    b.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], color, mat, [0, 1, 0]);
  if (park) {
    top(r.x0, r.x1, r.z0, r.z1, [0.3, 0.29, 0.27], MAT.PAVE, Y);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = cx + sx * 27, z = cz + sz * 27;
      top(x - 19, x + 19, z - 19, z + 19, [0.05, 0.14, 0.025], MAT.GROUND, Y + 0.02);
    }
  } else {
    top(r.x0, r.x1, r.z0, r.z1, lot ? [0.07, 0.072, 0.08] : [0.34, 0.33, 0.31], lot ? MAT.GROUND : MAT.PAVE, Y);
  }
  const curb = [0.5, 0.5, 0.48];
  b.box((r.x0 + r.x1) / 2, Y / 2, r.z0 + 0.15, r.x1 - r.x0, Y + 0.02, 0.3, curb, MAT.GROUND);
  b.box((r.x0 + r.x1) / 2, Y / 2, r.z1 - 0.15, r.x1 - r.x0, Y + 0.02, 0.3, curb, MAT.GROUND);
  b.box(r.x0 + 0.15, Y / 2, cz, 0.3, Y + 0.02, r.z1 - r.z0, curb, MAT.GROUND);
  b.box(r.x1 - 0.15, Y / 2, cz, 0.3, Y + 0.02, r.z1 - r.z0, curb, MAT.GROUND);

  if (park) {
    /* fəvvarə */
    b.tube([cx, Y, cz], [cx, Y + 0.8, cz], 9, 9, 28, [0.6, 0.58, 0.52], MAT.GROUND);
    b.tube([cx, Y + 0.6, cz], [cx, Y + 0.62, cz], 8.6, 0.1, 28, [0.02, 0.12, 0.18], MAT.GLASS);
    b.tube([cx, Y, cz], [cx, Y + 3.2, cz], 0.9, 0.5, 12, [0.6, 0.58, 0.52], MAT.GROUND);
    b.tube([cx, Y + 3.2, cz], [cx, Y + 3.5, cz], 2.2, 2.4, 16, [0.6, 0.58, 0.52], MAT.GROUND, true);
    b.tube([cx, Y + 3.5, cz], [cx, Y + 6.5, cz], 0.35, 0.02, 8, [0.5, 0.8, 1.0], MAT.SIGN);
    solidCircle(cx, cz, 9.2, 1);
    for (let k = 0; k < 34; k++) {
      const sx = rng() < 0.5 ? -1 : 1, sz = rng() < 0.5 ? -1 : 1;
      addTree(b, [cx + sx * (10 + rng() * 34), Y, cz + sz * (10 + rng() * 34)], 4 + rng() * 3, rng);
    }
    for (let k = -1; k <= 1; k += 2) {
      addProp('bench', cx + k * 14, cz - 4, k > 0 ? Math.PI / 2 : -Math.PI / 2);
      addProp('bench', cx + k * 14, cz + 4, k > 0 ? Math.PI / 2 : -Math.PI / 2);
      addProp('bin', cx + k * 14, cz);
    }
    return;
  }

  if (lot) {
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 14; k++) {
        const x = r.x0 + 10 + k * 6.4, z = r.z0 + 20 + row * 30;
        b.box(x - 3.2, Y + 0.02, z, 0.15, 0.02, 6, [0.75, 0.75, 0.75], MAT.GROUND);
        if (rng() < 0.6) scenery.parked.push({ x, z, yaw: rng() < 0.5 ? 0 : Math.PI });
      }
    }
    return;
  }

  /* dörd sahə */
  const half = (r.x1 - r.x0) / 2 - 7, halfZ = (r.z1 - r.z0) / 2 - 7;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = cx + sx * (half / 2 + 1.2), z = cz + sz * (halfZ / 2 + 1.2);
    const w = half - 5 - rng() * 7, d = halfZ - 5 - rng() * 7;
    const roll = rng();
    if (ring <= 70) glassTower(b, x, z, w * 0.82, d * 0.82, 45 + rng() * 75, rng);
    else if (ring <= 190) {
      if (roll < 0.45) glassTower(b, x, z, w * 0.75, d * 0.75, 24 + rng() * 38, rng);
      else if (roll < 0.85) apartment(b, x, z, w, d * 0.75, 15 + rng() * 20, rng);
      else shopRow(b, x, z, w, d * 0.6, rng);
    } else if (roll < 0.5) apartment(b, x, z, w, d * 0.7, 9 + rng() * 14, rng);
    else if (roll < 0.86) shopRow(b, x, z, w, d * 0.55, rng);
    else {
      top(x - w / 2, x + w / 2, z - d / 2, z + d / 2, [0.05, 0.14, 0.025], MAT.GROUND, Y + 0.02);
      for (let k = 0; k < 7; k++) addTree(b, [x + (rng() - 0.5) * w * 0.85, Y, z + (rng() - 0.5) * d * 0.85], 4 + rng() * 3, rng);
    }
  }

  /* səkidəki ağaclar və əşyalar */
  for (let k = 0; k < 6; k++) {
    const u = 12 + k * ((r.x1 - r.x0 - 24) / 5);
    if (k % 2 === 0) {
      addTree(b, [r.x0 + u, Y, r.z0 + 3], 3.8 + rng(), rng);
      addTree(b, [r.x0 + u, Y, r.z1 - 3], 3.8 + rng(), rng);
      addTree(b, [r.x0 + 3, Y, r.z0 + u], 3.8 + rng(), rng);
      addTree(b, [r.x1 - 3, Y, r.z0 + u], 3.8 + rng(), rng);
    } else {
      if (rng() < 0.6) addProp('bin', r.x0 + u, r.z0 + 2);
      if (rng() < 0.6) addProp('hydrant', r.x0 + 2, r.z0 + u);
      if (rng() < 0.6) addProp('bench', r.x0 + u, r.z1 - 2.4, 0);
      if (rng() < 0.4) addProp('bin', r.x1 - 2, r.z0 + u);
    }
  }
}

/* ---------- Yollar ---------- */
function buildRoads() {
  const lift = 0.07;
  for (const e of EDGES) {
    const from = edgeTrim(e, e.a), to = e.len - edgeTrim(e, e.b);
    const step = 4;
    const n = Math.max(1, Math.ceil((to - from) / step));
    const color = [e.hw, e.lanes, 0];
    const cols = [-1, -0.5, 0, 0.5, 1];
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const s = from + ((to - from) * i) / n;
      const p = edgePoint(e, clamp(s, 0.01, e.len - 0.01));
      /* qonşu istiqamətlərin ortası — döngələrdə yarıq qalmasın */
      const q = edgePoint(e, clamp(s - 2, 0, e.len)), r = edgePoint(e, clamp(s + 2, 0, e.len));
      let tx = r.x - q.x, tz = r.z - q.z;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l; tz /= l;
      const row = cols.map((c) => {
        const d = c * e.hw;
        const x = p.x - tz * d, z = p.z + tx * d;
        return { p: [x, terrainHeight(x, z) + lift, z], d, s };
      });
      if (prev) {
        const b = tileAt(p.x, p.z);
        for (let c = 0; c < cols.length - 1; c++) {
          for (const v of [prev[c], prev[c + 1], row[c + 1], prev[c], row[c + 1], row[c]]) {
            b.vert(v.p, [0, 1, 0], color, MAT.ROAD, v.d, v.s);
          }
        }
      }
      prev = row;
    }
  }

  /* kəsişmələr, piyada keçidləri, işıqforlar */
  const white = [0.7, 0.7, 0.68];
  for (const node of NODES.values()) {
    const px = node.padX || node.padZ, pz = node.padZ || node.padX;
    const b = tileAt(node.x, node.z);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const corner = (a, c) => {
          const x = node.x - px + (a * px) / 2, z = node.z - pz + (c * pz) / 2;
          return [x, terrainHeight(x, z) + lift + 0.004, z];
        };
        for (const v of [corner(i, j), corner(i, j + 1), corner(i + 1, j + 1), corner(i, j), corner(i + 1, j + 1), corner(i + 1, j)]) {
          b.vert(v, [0, 1, 0], [0, 0, 0], MAT.ROAD, v[0], v[2]);
        }
      }
    }
    if (node.id[0] !== 'g') continue;
    for (const e of node.edges) {
      if (!e.signal) continue;
      const other = e.a === node ? e.b : e.a;
      const dx = Math.sign(other.x - node.x), dz = Math.sign(other.z - node.z);
      const dist = (dx ? px : pz) + 2.2;
      for (let k = -e.hw + 1; k < e.hw - 0.8; k += 1.5) {
        const x = node.x + dx * dist + (dz ? k : 0), z = node.z + dz * dist + (dx ? k : 0);
        b.box(x, lift + 0.006, z, dx ? 2.6 : 0.7, 0.012, dx ? 0.7 : 2.6, white, MAT.GROUND);
      }
    }
    /* dörd küncdə işıqfor */
    for (const [sx, sz, axis] of [[1, 1, 0], [-1, -1, 0], [-1, 1, 1], [1, -1, 1]]) {
      const x = node.x + sx * (px + 1.1), z = node.z + sz * (pz + 1.1);
      if (Math.abs(x) > 372 || Math.abs(z) > 372) continue;
      const dark = [0.07, 0.08, 0.1];
      b.tube([x, 0, z], [x, 4.6, z], 0.12, 0.1, 7, dark, MAT.METAL);
      b.box(x, 5.2, z, 0.5, 1.45, 0.5, dark, MAT.METAL);
      const lamps = [[1, 0.04, 0.02], [1, 0.55, 0.02], [0.05, 1, 0.3]];
      [2, 1, 0].forEach((state, k) => {
        const y = 5.65 - k * 0.45;
        const col = lamps[state === 2 ? 0 : state === 1 ? 1 : 2];
        const face = axis === 0 ? [[0, sz * 0.27], [0.26, 0.26, 0.05]] : [[sx * 0.27, 0], [0.05, 0.26, 0.26]];
        const v0 = b.v.length;
        b.box(x + face[0][0], y, z + face[0][1], face[1][0], face[1][1], face[1][2], col, MAT.SIGNAL);
        for (let q = v0; q < b.v.length; q += STRIDE) { b.v[q + 10] = axis; b.v[q + 11] = state; }
      });
      solidCircle(x, z, 0.22, 5);
    }
  }

  /* küçə lampaları (yıxıla bilər) */
  for (const e of EDGES) {
    let side = 1;
    for (let s = 24; s < e.len - 18; s += 38) {
      const p = edgePoint(e, s);
      const off = (e.hw + 1.1) * side;
      const x = p.x - p.tz * off, z = p.z + p.tx * off;
      /* lampanın qolu yola baxsın */
      const toRoadX = p.x - x, toRoadZ = p.z - z;
      addProp('lamp', x, z, Math.atan2(-toRoadX, -toRoadZ));
      side = -side;
    }
  }
}

/* ---------- Relyef ---------- */
function buildTerrain(rng) {
  const cell = 12;
  const inCity = (x, z) => Math.abs(x) <= 367 && Math.abs(z) <= 367;
  for (let x = -936; x < 600; x += cell) {
    for (let z = -948; z < 936; z += cell) {
      if (inCity(x, z) && inCity(x + cell, z + cell)) continue;
      const pts = [[x, z], [x, z + cell], [x + cell, z + cell], [x + cell, z]].map(([a, c]) =>
        [a, terrainHeight(a, c) - (a > -900 ? 0.08 : 0), c]);
      let n = V.norm(V.cross(V.sub(pts[2], pts[0]), V.sub(pts[3], pts[1])));
      if (n[1] < 0) n = V.mul(n, -1);
      const shade = 0.8 + fbm2(x * 0.03, z * 0.03) * 0.45;
      let col = [0.06, 0.125, 0.026], mat = MAT.GROUND;
      if (x > 536) { col = [0.45, 0.33, 0.18]; mat = MAT.SAND; }
      else if (n[1] < 0.9) col = [0.2, 0.13, 0.075];
      else if (noise2(x * 0.012, z * 0.012) > 0.62) col = [0.2, 0.15, 0.05];
      tileAt(x + cell / 2, z + cell / 2).quad(pts[0], pts[1], pts[2], pts[3], V.mul(col, shade), mat, n);
    }
  }
}

function buildCountryside(rng) {
  const free = (x, z, m) =>
    !nearRoad(x, z, m) && !(Math.abs(x) < 385 && Math.abs(z) < 385) &&
    !(x > STUNT.x0 - 8 && x < STUNT.x1 + 8 && z > STUNT.z0 - 8 && z < STUNT.z1 + 8) && x < 500;

  /* qəsəbə evləri yol kənarında */
  const houses = [];
  for (const e of EDGES) {
    const mid = edgePoint(e, e.len / 2);
    if (!(mid.x < -370 && mid.z > -100 && mid.z < 560)) continue;
    for (let s = 16; s < e.len - 16; s += 17) {
      for (const side of [-1, 1]) {
        const p = edgePoint(e, s);
        const off = (e.hw + 11 + rng() * 6) * side;
        const x = p.x - p.tz * off, z = p.z + p.tx * off;
        if (!free(x, z, 7.5) || houses.some((h) => Math.hypot(h[0] - x, h[1] - z) < 15) || rng() < 0.2) continue;
        houses.push([x, z]);
        house(tileAt(x, z), x, z, terrainHeight(x, z), rng);
      }
    }
  }

  /* meşə və qayalar */
  let placed = 0;
  for (let attempt = 0; attempt < 5200 && placed < 1500; attempt++) {
    const x = -860 + rng() * 1360, z = -880 + rng() * 1740;
    if (!free(x, z, 4.5) || houses.some((h) => Math.hypot(h[0] - x, h[1] - z) < 8)) continue;
    if (noise2(x * 0.011 + 3, z * 0.011) < 0.42 && rng() < 0.75) continue;
    const y = terrainHeight(x, z) - 0.25;
    const b = tileAt(x, z);
    if (rng() < 0.55) addPine(b, [x, y, z], 4.5 + rng() * 5.5, rng);
    else addTree(b, [x, y, z], 4 + rng() * 4, rng);
    placed++;
  }
  for (let k = 0; k < 130; k++) {
    const x = -720 + rng() * 520, z = -820 + rng() * 450;
    if (!free(x, z, 5)) continue;
    const r = 0.8 + rng() * rng() * 4;
    const y = terrainHeight(x, z);
    tileAt(x, z).blob([x, y, z], r, r * 0.8, r, [0.22, 0.15, 0.09], MAT.GROUND, rng, 0.35, 7, 5, false);
    solidCircle(x, z, r * 0.85, 2);
  }

  /* dağ başında televiziya qülləsi */
  {
    const x = -396, z = -600, y = terrainHeight(x, z);
    const b = tileAt(x, z);
    b.tube([x, y - 1, z], [x, y + 46, z], 3, 1.2, 10, [0.6, 0.62, 0.66], MAT.METAL);
    b.tube([x, y + 46, z], [x, y + 52, z], 4.6, 4.6, 16, [0.05, 0.09, 0.14], MAT.TOWER, true);
    b.tube([x, y + 52, z], [x, y + 80, z], 0.8, 0.1, 8, [0.7, 0.15, 0.1], MAT.METAL);
    for (const h of [52, 66, 80]) b.box(x, y + h, z, 1, 1, 1, [1.0, 0.06, 0.03], MAT.LAMP);
    solidCircle(x, z, 3.2, 80);
  }
}

/* ---------- Sahil ---------- */
function buildCoast(rng) {
  for (let z = -690; z < 700; z += 18) {
    const b = tileAt(540, z);
    if (!nearRoad(534.5, z, 0.5)) addPalm(b, [534.5, terrainHeight(534.5, z) - 0.1, z], 6 + rng() * 3, rng);
    if (z % 72 === 0 || Math.floor(z / 18) % 4 === 0) addProp('bench', 540, z + 9, -Math.PI / 2);
  }
  /* sahil məhəccəri (tikililər dənizə düşməsin) */
  for (let z = -700; z < 720; z += 4) {
    const b = tileAt(547, z);
    b.box(547, 0.55, z, 0.14, 1.1, 0.14, [0.35, 0.37, 0.4], MAT.METAL);
    b.box(547, 1.08, z + 2, 0.1, 0.1, 4, [0.7, 0.72, 0.75], MAT.METAL);
    b.box(547, 0.65, z + 2, 0.06, 0.06, 4, [0.7, 0.72, 0.75], MAT.METAL);
  }
  solidBox(546.6, 548, -830, 800, 1.2);

  /* sahil ilə şəhər arasındakı park */
  for (let k = 0; k < 150; k++) {
    const x = 385 + rng() * 115, z = -560 + rng() * 1120;
    if (nearRoad(x, z, 5) || (z > 300 && z < 360) || Math.hypot(x - 440, z + 120) < 40) continue;
    if (rng() < 0.55) addPalm(tileAt(x, z), [x, terrainHeight(x, z) - 0.15, z], 5 + rng() * 4, rng);
    else addTree(tileAt(x, z), [x, terrainHeight(x, z) - 0.2, z], 4 + rng() * 3, rng);
  }

  /* fırlanan çarxın dayaqları */
  const b = tileAt(440, -120);
  for (const s of [-1, 1]) {
    for (const dx of [-13, 13]) b.tube([440 + dx, 0, -120 + s * 4], [440, 30, -120 + s * 2.2], 0.7, 0.5, 8, [0.75, 0.77, 0.8], MAT.METAL);
  }
  solidBox(426, 454, -125, -115, 3);

  /* mayak qülləsi */
  const lx = 556, lz = 460;
  const lb = tileAt(lx, lz);
  for (let i = 0; i < 6; i++) {
    lb.tube([lx, -3 + i * 4, lz], [lx, 1 + i * 4, lz], 2.6 - i * 0.22, 2.38 - i * 0.22, 14, i % 2 ? [0.65, 0.05, 0.03] : [0.8, 0.8, 0.8], MAT.GROUND);
  }
  lb.tube([lx, 21, lz], [lx, 23.4, lz], 1.3, 1.3, 10, [1.0, 0.85, 0.45], MAT.LAMP);
  lb.tube([lx, 23.4, lz], [lx, 25.4, lz], 1.9, 0.1, 10, [0.5, 0.06, 0.04], MAT.METAL);

  /* yaxtalar */
  for (let k = 0; k < 16; k++) {
    const x = 620 + rng() * 220, z = -700 + rng() * 1400, yaw = rng() * Math.PI;
    const t2 = tileAt(x, z);
    t2.box(x, -0.3, z, 3.2, 1.3, 11, [0.8, 0.82, 0.85], MAT.METAL, yaw);
    t2.box(x, 0.85, z, 2.3, 1.1, 4.5, [0.8, 0.82, 0.85], MAT.METAL, yaw);
    t2.box(x, 0.95, z, 2.34, 0.4, 4.2, [0.02, 0.04, 0.07], MAT.GLASS, yaw);
    t2.tube([x, 1.3, z], [x, 6, z], 0.09, 0.05, 5, [0.8, 0.8, 0.8], MAT.METAL);
    t2.box(x, 6.1, z, 0.35, 0.35, 0.35, [1.0, 0.85, 0.5], MAT.LAMP);
  }
}

/* ---------- Stunt parkı ---------- */
function buildStuntPark(rng) {
  for (let x = STUNT.x0; x < STUNT.x1; x += 19) {
    for (let z = STUNT.z0; z < STUNT.z1; z += 15) {
      const b = tileAt(x + 9, z + 7);
      for (const v of [[x, z], [x, z + 15], [x + 19, z + 15], [x, z], [x + 19, z + 15], [x + 19, z]]) {
        b.vert([v[0], 0.05, v[1]], [0, 1, 0], [0, 0, 0], MAT.ROAD, v[0], v[1]);
      }
    }
  }
  /* boyalı drift dairələri */
  for (const [x, z, R] of [[-180, 520, 26], [-180, 670, 30], [60, 530, 20]]) {
    const b = tileAt(x, z);
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2, a2 = ((i + 1) / 64) * Math.PI * 2;
      const P = (ang, r) => [x + Math.cos(ang) * r, 0.09, z + Math.sin(ang) * r];
      b.quad(P(a, R), P(a2, R), P(a2, R - 0.5), P(a, R - 0.5), i % 2 ? [0.8, 0.8, 0.8] : [0.7, 0.05, 0.03], MAT.GROUND, [0, 1, 0]);
    }
    addProp('barrel', x, z);
  }
  /* tramplinlər */
  for (const r of RAMPS) {
    const fx = Math.sin(r.yaw), fz = -Math.cos(r.yaw), rx = -fz, rz = fx;
    const P = (along, side, y) => [r.x + fx * along + rx * side, terrainHeight(r.x, r.z) + y, r.z + fz * along + rz * side];
    const b = tileAt(r.x, r.z);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * r.len, a1 = ((i + 1) / n) * r.len;
      const col = i % 2 ? [0.85, 0.55, 0.02] : [0.05, 0.05, 0.06];
      b.quad(P(a0, -r.w / 2, (r.h * a0) / r.len + 0.08), P(a0, r.w / 2, (r.h * a0) / r.len + 0.08),
        P(a1, r.w / 2, (r.h * a1) / r.len + 0.08), P(a1, -r.w / 2, (r.h * a1) / r.len + 0.08), col, MAT.METAL,
        V.norm([-fx * r.h, r.len, -fz * r.h]));
      for (const s of [-1, 1]) {
        b.quad(P(a0, (s * r.w) / 2, 0), P(a1, (s * r.w) / 2, 0), P(a1, (s * r.w) / 2, (r.h * a1) / r.len),
          P(a0, (s * r.w) / 2, (r.h * a0) / r.len), [0.2, 0.22, 0.26], MAT.METAL, [rx * s, 0, rz * s]);
      }
    }
    b.quad(P(r.len, -r.w / 2, 0), P(r.len, r.w / 2, 0), P(r.len, r.w / 2, r.h), P(r.len, -r.w / 2, r.h), [0.14, 0.15, 0.18], MAT.METAL, [fx, 0, fz]);
  }
  /* konus cığırı, çəlləklər, yeşiklər */
  for (let k = 0; k < 16; k++) addProp('cone', -230 + k * 11, 615 + (k % 2) * 7);
  for (let k = 0; k < 12; k++) addProp('cone', 85, 480 + k * 7);
  for (let k = 0; k < 14; k++) addProp('barrel', -60 + (k % 7) * 1.2 - 3.6, 488 + Math.floor(k / 7) * 1.2);
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 3; j++) addProp('crate', 20 + i * 1.3, 620 + j * 1.3);
  }
  /* konteynerlər */
  const cols = [[0.55, 0.06, 0.03], [0.02, 0.2, 0.45], [0.7, 0.4, 0.02], [0.05, 0.3, 0.2]];
  [[-240, 710], [-226, 710], [-212, 710], [100, 712], [86, 712], [-245, 480], [-245, 494]].forEach(([x, z], k) => {
    const b = tileAt(x, z);
    b.box(x, 1.3, z, 12, 2.6, 2.6, cols[k % 4], MAT.METAL);
    for (let i = -5; i <= 5; i++) b.box(x + i, 1.3, z, 0.18, 2.5, 2.68, V.mul(cols[k % 4], 0.7), MAT.METAL);
    solidBox(x - 6, x + 6, z - 1.34, z + 1.34, 2.6);
  });
}

function buildScenery(gl) {
  const rng = makeRng(20261227);
  buildTerrain(rng);
  buildRoads();
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) buildBlock(i, j, rng);
  buildCountryside(rng);
  buildCoast(rng);
  buildStuntPark(rng);
  for (const [key, b] of scenery.builders) {
    if (!b.v.length) continue;
    const data = b.array();
    let maxY = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < data.length; i += STRIDE) {
      x0 = Math.min(x0, data[i]); x1 = Math.max(x1, data[i]);
      z0 = Math.min(z0, data[i + 2]); z1 = Math.max(z1, data[i + 2]);
      maxY = Math.max(maxY, data[i + 1]);
    }
    const center = [(x0 + x1) / 2, maxY / 2, (z0 + z1) / 2];
    scenery.tiles.push({ key, mesh: new Mesh(gl, data), center, radius: Math.hypot(x1 - x0, maxY, z1 - z0) / 2 });
  }
  scenery.builders.clear();
  return scenery;
}
