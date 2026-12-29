/* Xəzər Sürəti — bütün 3D modellər kodla qurulur (heç bir hazır fayl yoxdur) */
'use strict';

const MAT = {
  ROAD: 0, GROUND: 1, LEAF: 2, METAL: 3, BUILDING: 4, LAMP: 5, SAND: 6,
  PAINT: 7, GLASS: 8, RUBBER: 9, HEAD: 10, TAIL: 11, CHROME: 12, GLOW: 13,
  TOWER: 14, SHOP: 15, SIGN: 16, SIGNAL: 17, CRACK: 18, PAVE: 19,
};

class Builder {
  constructor() { this.v = []; }

  vert(p, n, c, m, u = 0, w = 0) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], m, u, w);
  }

  tri(a, b, c, color, mat, normal) {
    const n = normal || V.norm(V.cross(V.sub(b, a), V.sub(c, a)));
    this.vert(a, n, color, mat);
    this.vert(b, n, color, mat);
    this.vert(c, n, color, mat);
  }

  quad(a, b, c, d, color, mat, normal) {
    const n = normal || V.norm(V.cross(V.sub(b, a), V.sub(d, a)));
    this.tri(a, b, c, color, mat, n);
    this.tri(a, c, d, color, mat, n);
  }

  /* mərkəzi (x,y,z), ölçüləri (sx,sy,sz), Y oxu ətrafında yaw */
  box(x, y, z, sx, sy, sz, color, mat, yaw = 0) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (dx, dy, dz) => [x + dx * c + dz * s, y + dy, z - dx * s + dz * c];
    const N = (nx, ny, nz) => [nx * c + nz * s, ny, -nx * s + nz * c];
    const faces = [
      [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], sz],
      [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], sz],
      [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], sx],
      [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]], sx],
      [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], sx],
      [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], sx],
    ];
    for (const [n, corners, width] of faces) {
      const pts = corners.map(([a, b, d]) => P(a * hx, b * hy, d * hz));
      const nn = N(...n);
      /* uv = divar üzrə metrlə mövqe (pəncərələr üçün) */
      const uv = [[0, 0], [width, 0], [width, sy], [0, sy]];
      for (const i of [0, 1, 2, 0, 2, 3]) this.vert(pts[i], nn, color, mat, uv[i][0], uv[i][1]);
    }
  }

  /* silindr / konus: a nöqtəsindən b nöqtəsinə */
  tube(a, b, r0, r1, seg, color, mat, caps = false) {
    const axis = V.norm(V.sub(b, a));
    const helper = Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = V.norm(V.cross(axis, helper));
    const w = V.cross(axis, u);
    const slope = (r0 - r1) / (V.len(V.sub(b, a)) || 1);
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const d0 = V.add(V.mul(u, Math.cos(a0)), V.mul(w, Math.sin(a0)));
      const d1 = V.add(V.mul(u, Math.cos(a1)), V.mul(w, Math.sin(a1)));
      const p0 = V.add(a, V.mul(d0, r0)), p1 = V.add(a, V.mul(d1, r0));
      const q0 = V.add(b, V.mul(d0, r1)), q1 = V.add(b, V.mul(d1, r1));
      const n0 = V.norm(V.add(d0, V.mul(axis, slope)));
      const n1 = V.norm(V.add(d1, V.mul(axis, slope)));
      this.vert(p0, n0, color, mat); this.vert(p1, n1, color, mat); this.vert(q1, n1, color, mat);
      this.vert(p0, n0, color, mat); this.vert(q1, n1, color, mat); this.vert(q0, n0, color, mat);
      if (caps) {
        this.tri(a, p1, p0, color, mat, V.mul(axis, -1));
        this.tri(b, q0, q1, color, mat, axis);
      }
    }
  }

  /* kələ-kötür kürə: ağac tacı, qaya */
  blob(center, rx, ry, rz, color, mat, rng, jitter = 0.25, seg = 7, rings = 5, smooth = true) {
    const grid = [];
    for (let j = 0; j <= rings; j++) {
      const phi = (j / rings) * Math.PI;
      const row = [];
      for (let i = 0; i < seg; i++) {
        const th = (i / seg) * Math.PI * 2;
        const k = j === 0 || j === rings ? 1 : 1 + (rng() - 0.5) * jitter * 2;
        const d = [Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th)];
        row.push({ p: [center[0] + d[0] * rx * k, center[1] + d[1] * ry * k, center[2] + d[2] * rz * k], n: d });
      }
      grid.push(row);
    }
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < seg; i++) {
        const a = grid[j][i], b = grid[j][(i + 1) % seg];
        const c = grid[j + 1][(i + 1) % seg], d = grid[j + 1][i];
        if (smooth) {
          for (const q of [a, b, c, a, c, d]) this.vert(q.p, q.n, color, mat);
        } else {
          let n = V.norm(V.cross(V.sub(c.p, a.p), V.sub(d.p, b.p)));
          if (V.dot(n, a.n) < 0) n = V.mul(n, -1);
          for (const q of [a, b, c, a, c, d]) this.vert(q.p, n, color, mat);
        }
      }
    }
  }

  /* ardıcıl kəsikləri birləşdirərək hamar gövdə yaradır (maşın formaları) */
  loft(rings, matFn, color, caps = true) {
    const n = rings[0].length;
    const centers = rings.map((r) => V.mul(r.reduce((acc, p) => V.add(acc, p), [0, 0, 0]), 1 / r.length));
    const faceN = [];
    for (let i = 0; i < rings.length - 1; i++) {
      faceN.push([]);
      const cm = V.mul(V.add(centers[i], centers[i + 1]), 0.5);
      for (let j = 0; j < n; j++) {
        const a = rings[i][j], b = rings[i][(j + 1) % n];
        const c = rings[i + 1][(j + 1) % n], d = rings[i + 1][j];
        let f = V.norm(V.cross(V.sub(c, a), V.sub(d, b)));
        const mid = V.mul(V.add(V.add(a, b), V.add(c, d)), 0.25);
        if (V.dot(f, V.sub(mid, cm)) < 0) f = V.mul(f, -1);
        faceN[i].push(f);
      }
    }
    const vertexNormal = (i, j, face) => {
      let s = [0, 0, 0];
      for (const fi of [i - 1, i]) {
        for (const fj of [(j + n - 1) % n, j]) {
          if (fi >= 0 && fi < faceN.length && V.dot(faceN[fi][fj], face) > 0.55) s = V.add(s, faceN[fi][fj]);
        }
      }
      return V.len(s) > 0 ? V.norm(s) : face;
    };
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < n; j++) {
        const j1 = (j + 1) % n;
        const f = faceN[i][j];
        const mat = matFn(i, j);
        if (mat < 0) continue;
        const pts = [
          [rings[i][j], vertexNormal(i, j, f)],
          [rings[i][j1], vertexNormal(i, j1, f)],
          [rings[i + 1][j1], vertexNormal(i + 1, j1, f)],
          [rings[i + 1][j], vertexNormal(i + 1, j, f)],
        ];
        for (const k of [0, 1, 2, 0, 2, 3]) this.vert(pts[k][0], pts[k][1], color, mat);
      }
    }
    if (caps) {
      for (const [ri, dir] of [[0, -1], [rings.length - 1, 1]]) {
        const r = rings[ri], c = centers[ri];
        for (let j = 0; j < n; j++) {
          /* əzilmə üçün qapaq da xırda üçbucaqlara bölünür */
          const a = r[j], b = r[(j + 1) % n];
          const ma = V.lerp(c, a, 0.5), mb = V.lerp(c, b, 0.5);
          const nn = [0, 0, dir];
          this.tri(c, ma, mb, color, MAT.PAINT, nn);
          this.tri(ma, a, b, color, MAT.PAINT, nn);
          this.tri(ma, b, mb, color, MAT.PAINT, nn);
        }
      }
    }
  }

  array() { return new Float32Array(this.v); }
}

/* kəsikləri sıxlaşdır: əzilmə hamar görünsün deyə daha çox nöqtə lazımdır */
function refine(rings, k) {
  const dense = rings.map((r) => {
    const out = [];
    for (let j = 0; j < r.length; j++) out.push(r[j], V.lerp(r[j], r[(j + 1) % r.length], 0.5));
    return out;
  });
  const res = [];
  for (let i = 0; i < dense.length - 1; i++) {
    for (let s = 0; s < k; s++) res.push(dense[i].map((p, j) => V.lerp(p, dense[i + 1][j], s / k)));
  }
  res.push(dense[dense.length - 1]);
  return res;
}

/* ---------- Avtomobillər (hamısı öz dizaynımızdır) ---------- */
const DARK = [0.022, 0.024, 0.03];
const CHROME = [0.55, 0.57, 0.6];
const WHITE = [1, 1, 1];

function bodyRing([z, w, yb, yt]) {
  const h = yt - yb;
  return [
    [-w * 0.8, yb, z], [-w, yb + h * 0.25, z], [-w * 1.01, yb + h * 0.66, z], [-w * 0.9, yt - h * 0.06, z],
    [-w * 0.45, yt, z], [w * 0.45, yt, z],
    [w * 0.9, yt - h * 0.06, z], [w * 1.01, yb + h * 0.66, z], [w, yb + h * 0.25, z], [w * 0.8, yb, z],
  ];
}

function cabinRing([z, wb, wt, yb, yt]) {
  return [[-wb, yb, z], [-wt, yt - 0.04, z], [-wt * 0.8, yt, z], [wt * 0.8, yt, z], [wt, yt - 0.04, z], [wb, yb, z]];
}

function buildPassenger(spec) {
  const b = new Builder();
  const K = 4;
  b.loft(refine(spec.body.map(bodyRing), K), (i, j) => (Math.floor(j / 2) === 9 ? MAT.RUBBER : MAT.PAINT), WHITE);
  const last = spec.cabin.length - 2;
  b.loft(
    refine(spec.cabin.map(cabinRing), K),
    (i, j) => {
      const si = Math.floor(i / K), sj = Math.floor(j / 2);
      if (sj === 5) return -1;
      if (si === 0 || (si >= last && !spec.boxRear)) return MAT.GLASS;
      return sj >= 1 && sj <= 3 ? MAT.PAINT : MAT.GLASS;
    },
    WHITE,
    false
  );
  if (spec.boxRear) {
    const e = spec.cabin[spec.cabin.length - 1];
    b.box(0, (e[3] + e[4]) / 2, e[0] + 0.01, e[2] * 1.7, (e[4] - e[3]) * 0.7, 0.04, WHITE, MAT.GLASS);
    b.box(0, e[3] + 0.04, e[0], e[1] * 1.95, 0.1, 0.04, WHITE, MAT.PAINT);
  }
  /* sütunlar */
  for (let i = 1; i < spec.cabin.length - 1; i++) {
    if (i !== Math.floor(spec.cabin.length / 2) && !(spec.boxRear && i === spec.cabin.length - 2)) continue;
    const c = spec.cabin[i];
    for (const side of [-1, 1]) {
      b.tube([side * c[1], c[3], c[0]], [side * c[2] * 1.01, c[4] - 0.04, c[0]], 0.04, 0.04, 5, DARK, MAT.RUBBER);
    }
  }
  const nose = spec.body[0], tail = spec.body[spec.body.length - 1];
  const front = nose[0], back = tail[0];
  for (const side of [-1, 1]) {
    b.box(side * nose[1] * 0.66, nose[3] - 0.07, front - 0.01, nose[1] * (spec.lightBar ? 0.5 : 0.4), spec.lightBar ? 0.05 : 0.1, 0.05, WHITE, MAT.HEAD);
    b.box(side * tail[1] * 0.62, tail[3] - 0.1, back + 0.015, tail[1] * 0.54, 0.09, 0.035, WHITE, MAT.TAIL);
    /* güzgülər */
    const m = spec.cabin[0];
    b.box(side * (m[1] + 0.2), m[3] + 0.1, m[0] + 0.24, 0.2, 0.12, 0.16, WHITE, MAT.PAINT);
    b.box(side * (m[1] + 0.08), m[3] + 0.05, m[0] + 0.26, 0.14, 0.03, 0.06, DARK, MAT.RUBBER);
    /* yan ətəklər və ya pillələr */
    if (spec.steps) b.box(side * spec.width * 0.5, spec.body[2][2] - 0.04, 0, 0.16, 0.07, spec.length * 0.5, CHROME, MAT.CHROME);
    else for (let z = -spec.length * 0.24; z <= spec.length * 0.25; z += spec.length * 0.12) {
      b.box(side * spec.width * 0.485, spec.body[2][2] + 0.05, z, 0.06, 0.12, spec.length * 0.121, DARK, MAT.RUBBER);
    }
    /* qapı tutacaqları */
    b.box(side * (spec.width * 0.497), spec.cabin[0][3] - 0.1, 0.1, 0.025, 0.04, 0.2, CHROME, MAT.CHROME);
    if (!spec.electric) b.tube([side * 0.45, tail[2] + 0.02, back - 0.1], [side * 0.45, tail[2] + 0.02, back + 0.07], 0.085, 0.09, 10, CHROME, MAT.CHROME);
  }
  if (spec.lightBar) {
    b.box(0, nose[3] - 0.07, front - 0.012, nose[1] * 0.6, 0.025, 0.04, WHITE, MAT.HEAD);
    b.box(0, tail[3] - 0.1, back + 0.02, tail[1] * 0.75, 0.035, 0.035, WHITE, MAT.TAIL);
  }
  /* radiator barmaqlığı və bamperlər (hissələrlə) */
  const grillH = spec.bigGrill ? 0.3 : 0.15;
  for (let k = -2; k <= 2; k++) {
    b.box(k * nose[1] * 0.2, nose[2] + grillH / 2 + 0.03, front - 0.012, nose[1] * 0.19, grillH, 0.035, DARK, MAT.RUBBER);
    b.box(k * tail[1] * 0.3, tail[2] + 0.05, back - 0.01, tail[1] * 0.3, 0.15, 0.1, DARK, MAT.RUBBER);
    if (spec.bigGrill) b.box(k * nose[1] * 0.2, nose[2] + 0.18, front - 0.035, 0.03, grillH * 0.8, 0.02, CHROME, MAT.CHROME);
  }
  b.box(0, tail[2] + 0.3, back + 0.02, 0.42, 0.13, 0.02, [0.8, 0.8, 0.8], MAT.METAL);
  if (spec.spoiler) {
    for (let k = -2; k <= 2; k++) b.box(k * spec.width * 0.184, tail[3] + spec.spoiler, back - 0.2, spec.width * 0.185, 0.045, 0.36, WHITE, MAT.PAINT);
    for (const side of [-1, 1]) {
      b.box(side * 0.55, tail[3] + spec.spoiler / 2, back - 0.22, 0.05, spec.spoiler, 0.16, DARK, MAT.RUBBER);
      b.box(side * spec.width * 0.47, tail[3] + spec.spoiler, back - 0.2, 0.035, 0.13, 0.42, DARK, MAT.RUBBER);
    }
  }
  if (spec.rack) {
    const c1 = spec.cabin[1], c2 = spec.cabin[spec.cabin.length - 2];
    for (const side of [-1, 1]) {
      b.tube([side * c1[2] * 0.82, c1[4] + 0.1, c1[0]], [side * c2[2] * 0.82, c2[4] + 0.1, c2[0]], 0.035, 0.035, 6, DARK, MAT.METAL);
    }
    for (let z = c1[0]; z <= c2[0]; z += (c2[0] - c1[0]) / 3) b.box(0, c1[4] + 0.11, z, c1[2] * 1.75, 0.035, 0.09, DARK, MAT.METAL);
    for (let k = -2; k <= 2; k++) b.box(k * 0.22, c1[4] + 0.19, c1[0] - 0.02, 0.1, 0.05, 0.08, WHITE, MAT.HEAD);
  }
  if (spec.bed) {
    const [z0, z1, y0] = spec.bed;
    const w = spec.width / 2 - 0.05;
    const n = 5;
    for (let k = 0; k < n; k++) {
      const z = z0 + ((k + 0.5) * (z1 - z0)) / n;
      for (const side of [-1, 1]) b.box(side * w, y0 + 0.24, z, 0.09, 0.48, (z1 - z0) / n, WHITE, MAT.PAINT);
      b.box(-w + ((k + 0.5) * 2 * w) / n, y0 + 0.24, z1, (2 * w) / n, 0.48, 0.09, WHITE, MAT.PAINT);
    }
    b.box(0, y0 + 0.02, (z0 + z1) / 2, w * 2, 0.05, z1 - z0, DARK, MAT.METAL);
  }
  return { data: b.array(), length: spec.length, width: spec.width, radius: spec.radius, wheels: spec.wheels, height: spec.cabin[2][4] };
}

const wheelSet = (x, zf, zr) => [[-x, zf, true], [x, zf, true], [-x, zr, false], [x, zr, false]];

const CAR_SPECS = {
  vortex: {
    length: 4.5, width: 1.96, radius: 0.37, spoiler: 0.2, wheels: wheelSet(0.89, -1.45, 1.45),
    body: [[-2.25, 0.68, 0.3, 0.52], [-2.1, 0.86, 0.23, 0.64], [-1.55, 0.98, 0.23, 0.78], [-0.85, 0.93, 0.23, 0.84],
      [0.1, 0.9, 0.23, 0.88], [1.0, 0.98, 0.23, 0.95], [1.75, 1.0, 0.27, 0.96], [2.15, 0.93, 0.33, 0.93], [2.25, 0.85, 0.42, 0.87]],
    cabin: [[-0.85, 0.82, 0.74, 0.8, 0.86], [-0.15, 0.82, 0.62, 0.84, 1.24], [0.35, 0.83, 0.64, 0.86, 1.29],
      [0.85, 0.83, 0.62, 0.9, 1.24], [1.65, 0.76, 0.66, 0.92, 0.97]],
  },
  sahin: {
    length: 4.55, width: 2.1, radius: 0.36, spoiler: 0.3, lightBar: true, wheels: wheelSet(0.96, -1.45, 1.42),
    body: [[-2.3, 0.62, 0.2, 0.34], [-2.0, 0.96, 0.17, 0.46], [-1.45, 1.06, 0.17, 0.72], [-0.8, 0.94, 0.17, 0.66],
      [0.2, 0.9, 0.17, 0.72], [1.1, 1.07, 0.18, 0.93], [1.85, 1.06, 0.24, 0.92], [2.25, 0.96, 0.34, 0.86]],
    cabin: [[-1.1, 0.74, 0.62, 0.62, 0.68], [-0.35, 0.76, 0.54, 0.66, 1.08], [0.15, 0.78, 0.56, 0.68, 1.13],
      [0.65, 0.78, 0.52, 0.76, 1.08], [1.75, 0.66, 0.54, 0.86, 0.9]],
  },
  atlas: {
    length: 4.95, width: 2.12, radius: 0.47, rack: true, steps: true, boxRear: true, bigGrill: true,
    wheels: wheelSet(0.97, -1.56, 1.52),
    body: [[-2.48, 0.86, 0.6, 1.04], [-2.3, 1.02, 0.46, 1.22], [-1.4, 1.07, 0.46, 1.32], [0.3, 1.07, 0.46, 1.34],
      [1.9, 1.07, 0.47, 1.34], [2.42, 1.03, 0.56, 1.32], [2.47, 0.98, 0.66, 1.28]],
    cabin: [[-1.12, 0.98, 0.9, 1.26, 1.33], [-0.72, 0.99, 0.87, 1.28, 2.04], [0.55, 0.99, 0.88, 1.3, 2.1],
      [1.9, 0.99, 0.88, 1.3, 2.08], [2.4, 0.98, 0.87, 1.3, 2.02]],
  },
  aurora: {
    length: 5.2, width: 1.98, radius: 0.39, bigGrill: true, lightBar: true, wheels: wheelSet(0.89, -1.7, 1.65),
    body: [[-2.6, 0.78, 0.34, 0.72], [-2.42, 0.94, 0.27, 0.84], [-1.35, 0.99, 0.27, 0.93], [0.1, 0.99, 0.27, 0.98],
      [1.7, 0.99, 0.28, 1.02], [2.45, 0.94, 0.36, 1.0], [2.6, 0.86, 0.48, 0.93]],
    cabin: [[-1.0, 0.88, 0.77, 0.9, 0.95], [-0.2, 0.89, 0.69, 0.94, 1.43], [0.55, 0.89, 0.71, 0.96, 1.47],
      [1.2, 0.89, 0.69, 0.98, 1.41], [2.0, 0.83, 0.72, 1.0, 1.05]],
  },
  tufan: {
    length: 5.4, width: 2.1, radius: 0.47, steps: true, bigGrill: true, boxRear: true, wheels: wheelSet(0.96, -1.75, 1.75),
    bed: [0.55, 2.66, 1.02],
    body: [[-2.7, 0.86, 0.58, 1.02], [-2.52, 1.02, 0.46, 1.2], [-1.5, 1.06, 0.46, 1.3], [0.0, 1.06, 0.46, 1.3],
      [0.55, 1.06, 0.46, 1.04], [1.8, 1.06, 0.48, 1.04], [2.7, 1.0, 0.56, 1.02]],
    cabin: [[-1.35, 0.96, 0.88, 1.24, 1.31], [-0.9, 0.97, 0.83, 1.26, 1.93], [-0.35, 0.97, 0.84, 1.28, 1.99],
      [0.1, 0.97, 0.84, 1.28, 1.98], [0.5, 0.96, 0.83, 1.28, 1.92]],
  },
  volt: {
    length: 4.6, width: 1.98, radius: 0.4, lightBar: true, electric: true, spoiler: 0.12, wheels: wheelSet(0.89, -1.5, 1.48),
    body: [[-2.3, 0.72, 0.36, 0.68], [-2.08, 0.93, 0.3, 0.86], [-1.25, 0.99, 0.3, 1.0], [0.2, 0.97, 0.3, 1.05],
      [1.5, 1.0, 0.31, 1.12], [2.15, 0.96, 0.38, 1.12], [2.3, 0.86, 0.5, 1.02]],
    cabin: [[-1.35, 0.86, 0.76, 0.92, 0.98], [-0.45, 0.89, 0.66, 1.0, 1.56], [0.35, 0.89, 0.68, 1.04, 1.62],
      [1.25, 0.88, 0.66, 1.08, 1.54], [2.1, 0.8, 0.7, 1.08, 1.14]],
  },
};

/* oyunçunun seçə bildiyi maşınlar */
const GARAGE = [
  { id: 'vortex', name: 'Vortex GT', top: 72, accel: 17, grip: 8.5, mass: 1350, tough: 110, turn: 2.3 },
  { id: 'sahin', name: 'Şahin R', top: 90, accel: 22, grip: 9.5, mass: 1300, tough: 90, turn: 2.45 },
  { id: 'atlas', name: 'Atlas 4x4', top: 58, accel: 14, grip: 7.2, mass: 2600, tough: 210, turn: 1.95 },
  { id: 'aurora', name: 'Aurora Lux', top: 70, accel: 15, grip: 8, mass: 2000, tough: 140, turn: 2.0 },
  { id: 'tufan', name: 'Tufan Pickup', top: 56, accel: 14, grip: 6.8, mass: 2300, tough: 180, turn: 1.95 },
  { id: 'volt', name: 'Volt E', top: 64, accel: 23, grip: 8.4, mass: 1900, tough: 125, turn: 2.2 },
];

function buildTruck() {
  const b = new Builder();
  const ring = ([z, w, yb, yt]) => [
    [-w * 0.94, yb, z], [-w, yb + 0.15, z], [-w, yt - 0.25, z], [-w * 0.86, yt, z],
    [w * 0.86, yt, z], [w, yt - 0.25, z], [w, yb + 0.15, z], [w * 0.94, yb, z],
  ];
  b.loft(refine([[-5.4, 1.1, 0.75, 2.4], [-5.2, 1.22, 0.65, 2.95], [-3.4, 1.22, 0.65, 3.1]].map(ring), 3), () => MAT.PAINT, WHITE);
  b.box(0, 2.38, -5.34, 2.05, 0.78, 0.1, WHITE, MAT.GLASS);
  for (const s of [-1, 1]) {
    b.box(s * 1.235, 2.35, -4.55, 0.03, 0.7, 0.9, WHITE, MAT.GLASS);
    b.box(s * 0.82, 0.98, -5.44, 0.38, 0.18, 0.05, WHITE, MAT.HEAD);
    b.box(s * 0.9, 1.05, 5.52, 0.42, 0.16, 0.04, WHITE, MAT.TAIL);
  }
  b.box(0, 0.7, -5.43, 2.4, 0.3, 0.12, DARK, MAT.RUBBER);
  for (let k = 0; k < 8; k++) b.box(0, 2.35, -2.52 + k * 1.063, 2.5, 2.55, 1.063, [0.62, 0.64, 0.68], MAT.METAL);
  for (let z = -2.6; z <= 5.2; z += 0.62) {
    for (const s of [-1, 1]) b.box(s * 1.262, 2.35, z, 0.03, 2.4, 0.09, [0.45, 0.47, 0.52], MAT.METAL);
  }
  b.box(0, 0.88, 0.3, 1.6, 0.35, 10.0, DARK, MAT.RUBBER);
  b.box(0, 0.8, 5.45, 2.4, 0.22, 0.12, [0.7, 0.1, 0.05], MAT.METAL);
  return {
    data: b.array(), length: 11.0, width: 2.55, radius: 0.55, height: 3.6,
    wheels: [[-1.08, -4.4, true], [1.08, -4.4, true], [-1.08, -2.4, false], [1.08, -2.4, false],
      [-1.08, 3.2, false], [1.08, 3.2, false], [-1.08, 4.5, false], [1.08, 4.5, false]],
  };
}

function buildBus() {
  const b = new Builder();
  const ring = ([z, w, yb, yt]) => [
    [-w * 0.94, yb, z], [-w, yb + 0.2, z], [-w, yt - 0.3, z], [-w * 0.84, yt, z],
    [w * 0.84, yt, z], [w, yt - 0.3, z], [w, yb + 0.2, z], [w * 0.94, yb, z],
  ];
  b.loft(refine([[-5.6, 1.16, 0.55, 2.9], [-5.4, 1.26, 0.45, 3.15], [5.4, 1.26, 0.45, 3.15], [5.6, 1.18, 0.55, 3.0]].map(ring), 6), () => MAT.PAINT, WHITE);
  for (const s of [-1, 1]) {
    for (let z = -4.5; z <= 4.6; z += 1.3) b.box(s * 1.268, 2.2, z, 0.02, 0.95, 1.12, WHITE, MAT.GLASS);
    b.box(s * 0.85, 0.95, -5.63, 0.36, 0.2, 0.05, WHITE, MAT.HEAD);
    b.box(s * 0.95, 1.1, 5.63, 0.2, 0.4, 0.04, WHITE, MAT.TAIL);
  }
  b.box(0, 2.15, -5.62, 2.15, 1.25, 0.04, WHITE, MAT.GLASS);
  b.box(0, 2.4, 5.62, 1.9, 0.8, 0.04, WHITE, MAT.GLASS);
  return {
    data: b.array(), length: 11.3, width: 2.6, radius: 0.52, height: 3.2,
    wheels: [[-1.12, -3.9, true], [1.12, -3.9, true], [-1.12, 3.4, false], [1.12, 3.4, false]],
  };
}

/* təkər radiusu 1-ə bərabər qurulur, sonra miqyaslanır */
function buildWheel() {
  const b = new Builder();
  const tyre = [0.018, 0.018, 0.02];
  const profile = [[-0.36, 0.8], [-0.34, 0.95], [-0.24, 1.0], [0.24, 1.0], [0.34, 0.95], [0.36, 0.8]];
  const seg = 20;
  for (let i = 0; i < profile.length - 1; i++) {
    b.tube([profile[i][0], 0, 0], [profile[i + 1][0], 0, 0], profile[i][1], profile[i + 1][1], seg, tyre, MAT.RUBBER);
  }
  for (const s of [-1, 1]) {
    b.tube([s * 0.36, 0, 0], [s * 0.3, 0, 0], 0.8, 0.64, seg, tyre, MAT.RUBBER);
    b.tube([s * 0.3, 0, 0], [s * 0.34, 0, 0], 0.66, 0.6, seg, CHROME, MAT.CHROME);
    b.tube([s * 0.14, 0, 0], [s * 0.15, 0, 0], 0.62, 0.62, seg, [0.04, 0.04, 0.045], MAT.METAL, true);
    b.tube([s * 0.3, 0, 0], [s * 0.37, 0, 0], 0.17, 0.12, 10, CHROME, MAT.CHROME, true);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      for (const off of [-0.11, 0.11]) {
        b.tube([s * 0.31, Math.cos(a) * 0.14, Math.sin(a) * 0.14], [s * 0.3, Math.cos(a + off) * 0.62, Math.sin(a + off) * 0.62],
          0.055, 0.04, 4, CHROME, MAT.CHROME);
      }
    }
  }
  return b.array();
}

/* ---------- Yıxılan əşyalar: hər biri öz mərkəzi ətrafında qurulur ---------- */
const PROP_TYPES = {
  lamp: { r: 0.35, cy: 3.6, mass: 180, damage: 9, deform: true },
  cone: { r: 0.3, cy: 0.38, mass: 4, damage: 0 },
  barrel: { r: 0.45, cy: 0.55, mass: 30, damage: 1 },
  hydrant: { r: 0.3, cy: 0.42, mass: 130, damage: 7, deform: true },
  bin: { r: 0.4, cy: 0.55, mass: 25, damage: 1 },
  bench: { r: 0.9, cy: 0.5, mass: 60, damage: 3 },
  crate: { r: 0.6, cy: 0.55, mass: 25, damage: 1 },
  debris: { r: 0.2, cy: 0.05, mass: 3, damage: 0 },
};

function buildProp(type) {
  const b = new Builder();
  if (type === 'lamp') {
    const c = [0.2, 0.22, 0.26];
    b.tube([0, -3.6, 0], [0, 3.3, 0], 0.14, 0.09, 8, c, MAT.METAL, true);
    b.tube([0, -3.6, 0], [0, -3.1, 0], 0.22, 0.18, 8, c, MAT.METAL, true);
    /* qol -Z istiqamətindədir (yola tərəf) */
    b.tube([0, 3.3, 0], [0, 3.6, -1.9], 0.08, 0.06, 6, c, MAT.METAL);
    b.box(0, 3.6, -2.1, 0.42, 0.18, 0.8, c, MAT.METAL);
    b.box(0, 3.48, -2.1, 0.32, 0.08, 0.62, [1.0, 0.72, 0.4], MAT.LAMP);
  } else if (type === 'cone') {
    const o = [0.9, 0.2, 0.01];
    b.box(0, -0.35, 0, 0.55, 0.06, 0.55, o, MAT.GROUND);
    b.tube([0, -0.33, 0], [0, -0.05, 0], 0.2, 0.14, 10, o, MAT.GROUND);
    b.tube([0, -0.05, 0], [0, 0.14, 0], 0.14, 0.095, 10, [0.85, 0.85, 0.85], MAT.GROUND);
    b.tube([0, 0.14, 0], [0, 0.4, 0], 0.095, 0.03, 10, o, MAT.GROUND, true);
  } else if (type === 'barrel') {
    for (let i = 0; i < 4; i++) {
      const col = i % 2 ? [0.8, 0.8, 0.8] : [0.6, 0.04, 0.02];
      b.tube([0, -0.55 + i * 0.275, 0], [0, -0.275 + i * 0.275, 0], 0.42, 0.42, 12, col, MAT.METAL, true);
    }
  } else if (type === 'hydrant') {
    const c = [0.65, 0.05, 0.02];
    b.tube([0, -0.42, 0], [0, 0.22, 0], 0.17, 0.17, 10, c, MAT.METAL, true);
    b.blob([0, 0.24, 0], 0.18, 0.15, 0.18, c, MAT.METAL, makeRng(3), 0, 10, 5);
    b.tube([-0.3, 0.02, 0], [0.3, 0.02, 0], 0.08, 0.08, 8, c, MAT.METAL, true);
    b.tube([0, 0.36, 0], [0, 0.44, 0], 0.05, 0.05, 6, CHROME, MAT.CHROME, true);
  } else if (type === 'bin') {
    b.tube([0, -0.55, 0], [0, 0.42, 0], 0.3, 0.36, 10, [0.02, 0.14, 0.09], MAT.METAL, true);
    b.tube([0, 0.42, 0], [0, 0.55, 0], 0.39, 0.3, 10, [0.05, 0.06, 0.07], MAT.METAL, true);
  } else if (type === 'bench') {
    const wood = [0.22, 0.11, 0.035];
    for (let i = 0; i < 3; i++) b.box(0, -0.06, -0.2 + i * 0.18, 1.8, 0.06, 0.15, wood, MAT.GROUND);
    for (let i = 0; i < 3; i++) b.box(0, 0.16 + i * 0.16, 0.3 + i * 0.03, 1.8, 0.13, 0.05, wood, MAT.GROUND);
    for (const x of [-0.75, 0.75]) {
      b.box(x, -0.29, 0, 0.09, 0.42, 0.5, [0.08, 0.09, 0.11], MAT.METAL);
      b.box(x, 0.18, 0.34, 0.07, 0.55, 0.07, [0.08, 0.09, 0.11], MAT.METAL);
    }
  } else if (type === 'crate') {
    b.box(0, 0, 0, 1.1, 1.1, 1.1, [0.34, 0.2, 0.08], MAT.GROUND);
    for (const y of [-0.5, 0.5]) b.box(0, y, 0, 1.16, 0.12, 1.16, [0.18, 0.1, 0.04], MAT.GROUND);
  } else if (type === 'debris') {
    b.box(0, 0, 0, 0.55, 0.06, 0.3, WHITE, MAT.PAINT);
    b.box(0.2, 0.05, 0.1, 0.22, 0.05, 0.18, DARK, MAT.RUBBER);
  }
  return b.array();
}

function buildPickup(kind) {
  const b = new Builder();
  if (kind === 'nitro') {
    const c = [0.1, 0.75, 1.0];
    b.tube([0, -0.45, 0], [0, 0.35, 0], 0.3, 0.3, 14, c, MAT.GLOW, true);
    b.tube([0, 0.35, 0], [0, 0.55, 0], 0.3, 0.09, 14, CHROME, MAT.CHROME);
    b.tube([0, 0.55, 0], [0, 0.68, 0], 0.09, 0.09, 8, CHROME, MAT.CHROME, true);
    b.tube([0, -0.1, 0], [0, 0.02, 0], 0.315, 0.315, 14, CHROME, MAT.CHROME);
  } else if (kind === 'repair') {
    const c = [0.15, 1.0, 0.35];
    b.box(0, 0, 0, 0.9, 0.3, 0.3, c, MAT.GLOW);
    b.box(0, 0, 0, 0.3, 0.9, 0.28, c, MAT.GLOW);
  } else {
    /* mayak: yerdə halqa və yuxarıda fırlanan romb */
    const c = [1.0, 0.45, 0.06];
    const n = 36;
    for (let i = 0; i < n; i++) {
      if (i % 3 === 2) continue;
      const a = (i / n) * Math.PI * 2, a2 = ((i + 1) / n) * Math.PI * 2;
      const P = (ang, r, y) => [Math.cos(ang) * r, y, Math.sin(ang) * r];
      b.quad(P(a, 6, 0.25), P(a2, 6, 0.25), P(a2, 6, 1.0), P(a, 6, 1.0), c, MAT.GLOW);
    }
    b.tube([0, 6, 0], [0, 8, 0], 0, 1.3, 4, c, MAT.GLOW);
    b.tube([0, 8, 0], [0, 10, 0], 1.3, 0, 4, c, MAT.GLOW);
  }
  return b.array();
}

/* böyük fırlanan çarx (sahildə) */
function buildWheelRide() {
  const b = new Builder();
  const R = 26, n = 24;
  const white = [0.7, 0.72, 0.76];
  const cabins = [[0.7, 0.05, 0.05], [0.05, 0.3, 0.7], [0.9, 0.55, 0.02], [0.05, 0.5, 0.25]];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, a2 = ((i + 1) / n) * Math.PI * 2;
    const P = (ang, r, z) => [Math.cos(ang) * r, Math.sin(ang) * r, z];
    for (const z of [-1.2, 1.2]) {
      b.tube(P(a, R, z), P(a2, R, z), 0.25, 0.25, 6, white, MAT.METAL);
      b.tube([0, 0, z], P(a, R, z), 0.12, 0.12, 5, white, MAT.METAL);
      const m = P((a + a2) / 2, R + 0.3, z);
      b.box(m[0], m[1], m[2], 0.5, 0.5, 0.3, cabins[i % 4].map((c) => c * 1.4), MAT.LAMP);
    }
    const c = P(a, R, 0);
    b.box(c[0], c[1] - 1.3, 0, 2.2, 1.8, 1.9, cabins[i % 4], MAT.METAL);
    b.box(c[0], c[1] - 1.1, 0, 2.24, 0.7, 1.94, [0.02, 0.04, 0.07], MAT.GLASS);
  }
  b.tube([0, 0, -1.8], [0, 0, 1.8], 1.1, 1.1, 12, white, MAT.METAL, true);
  return b.array();
}
