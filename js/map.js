/* Xəzər Sürəti — xəritə: relyef və yol şəbəkəsi.
   x = şərq, z = cənub, y = yuxarı. Dəniz şərqdədir. */
'use strict';

const BOUNDS = { minX: -800, maxX: 560, minZ: -830, maxZ: 800 };
const GRID = [-360, -240, -120, 0, 120, 240, 360];   /* şəhər küçələri */
const STUNT = { x0: -260, x1: 120, z0: 460, z1: 730 };
const streetHalf = (v) => (v === 0 ? 11 : 7.5);
const streetLanes = (v) => (v === 0 ? 3 : 2);

/* tramplinlər: (x,z) başlanğıc, yaw istiqaməti */
const RAMPS = [
  { x: -60, z: 640, yaw: 0, len: 14, w: 7, h: 2.8 },
  { x: -60, z: 540, yaw: Math.PI, len: 14, w: 7, h: 2.8 },
  { x: -180, z: 590, yaw: Math.PI / 2, len: 16, w: 8, h: 3.6 },
  { x: 50, z: 670, yaw: -Math.PI / 2, len: 9, w: 5, h: 1.5 },
  { x: 470, z: 330, yaw: 0, len: 12, w: 6, h: 2.2 },
];

function rampHeight(x, z) {
  if (typeof Race !== 'undefined' && Race.active) return 0;
  for (const r of RAMPS) {
    const fx = Math.sin(r.yaw), fz = -Math.cos(r.yaw);
    const dx = x - r.x, dz = z - r.z;
    const along = dx * fx + dz * fz;
    if (along < 0 || along > r.len) continue;
    if (Math.abs(-dx * fz + dz * fx) > r.w / 2) continue;
    return (r.h * along) / r.len;
  }
  return 0;
}

function terrainHeight(x, z) {
  if (typeof Race !== 'undefined' && Race.active) return Track.y(Race.origin - z);
  let h = 34 * smoothstep(250, 30, Math.hypot(x + 440, z + 620));
  const rim = Math.max(smoothstep(-730, -890, x), smoothstep(-800, -930, z), smoothstep(780, 920, z));
  if (rim > 0) h += rim * (16 + fbm2(x * 0.012, z * 0.012) * 46);
  if (x > 548) h = lerp(h, -3.2, smoothstep(548, 586, x));
  return h;
}

/* şəhər məhəlləsinin daxilindəyiksə, səki 14 sm hündürdür */
function inBlock(x, z) {
  if (typeof Race !== 'undefined' && Race.active) return false;
  if (x <= GRID[0] || x >= GRID[6] || z <= GRID[0] || z >= GRID[6]) return false;
  const i = Math.floor((x - GRID[0]) / 120), j = Math.floor((z - GRID[0]) / 120);
  return x > GRID[i] + streetHalf(GRID[i]) && x < GRID[i + 1] - streetHalf(GRID[i + 1]) &&
    z > GRID[j] + streetHalf(GRID[j]) && z < GRID[j + 1] - streetHalf(GRID[j + 1]);
}

function groundHeight(x, z) {
  return terrainHeight(x, z) + (inBlock(x, z) ? 0.14 : 0) + rampHeight(x, z);
}

/* ---------- Yol şəbəkəsi ---------- */
const NODES = new Map();
const EDGES = [];

function addNode(id, x, z) {
  if (!NODES.has(id)) NODES.set(id, { id, x, z, edges: [], padX: 0, padZ: 0 });
  return NODES.get(id);
}

function catmullRom(points, step) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const u = k / n, u2 = u * u, u3 = u2 * u;
      out.push([0, 1].map((a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * u +
        (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * u2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * u3)));
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function addEdge(a, b, via, hw, lanes, opts = {}) {
  const A = NODES.get(a), B = NODES.get(b);
  let pts = [[A.x, A.z], ...via, [B.x, B.z]];
  if (via.length) pts = catmullRom(pts, 5);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const e = Object.assign({ a: A, b: B, pts, cum, len: cum[cum.length - 1], hw, lanes, signal: false }, opts);
  EDGES.push(e);
  A.edges.push(e);
  B.edges.push(e);
  return e;
}

/* yol boyu s məsafəsindəki nöqtə və istiqamət */
function edgePoint(e, s) {
  const c = e.cum;
  let lo = 0, hi = c.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (c[m] <= s) lo = m; else hi = m;
  }
  const p = e.pts[lo], q = e.pts[hi];
  const len = c[hi] - c[lo] || 1;
  const u = clamp((s - c[lo]) / len, 0, 1);
  return { x: lerp(p[0], q[0], u), z: lerp(p[1], q[1], u), tx: (q[0] - p[0]) / len, tz: (q[1] - p[1]) / len };
}

/* düyündə kəsişmə meydançası qədər yolu qısaldırıq */
function edgeTrim(e, node) {
  const t = edgePoint(e, e.a === node ? 0.1 : e.len - 0.1);
  return Math.abs(t.tx) > Math.abs(t.tz) ? node.padX : node.padZ;
}

(function buildNetwork() {
  const g = (i, j) => `g${i}_${j}`;
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) addNode(g(i, j), GRID[i], GRID[j]);
  for (let i = 0; i < 7; i++) {
    for (let j = 0; j < 6; j++) {
      addEdge(g(i, j), g(i, j + 1), [], streetHalf(GRID[i]), streetLanes(GRID[i]), { signal: true });
      addEdge(g(j, i), g(j + 1, i), [], streetHalf(GRID[i]), streetLanes(GRID[i]), { signal: true });
    }
  }
  /* sahil prospekti */
  const coast = [-700, -240, 0, 240, 700];
  coast.forEach((z, i) => addNode('c' + i, 520, z));
  for (let i = 0; i < 4; i++) addEdge('c' + i, 'c' + (i + 1), [], 11, 3);
  addEdge(g(6, 1), 'c1', [], 7.5, 2);
  addEdge(g(6, 3), 'c2', [], 11, 3);
  addEdge(g(6, 5), 'c3', [], 7.5, 2);
  /* şimal yolu və dağ yolu */
  addEdge('c0', g(3, 0), [[430, -765], [290, -760], [150, -690], [30, -560], [0, -460]], 7.5, 2);
  addNode('top', -420, -628);
  addEdge(g(0, 0), 'top', [[-430, -385], [-520, -455], [-590, -545], [-610, -650], [-540, -740], [-420, -765],
    [-310, -720], [-270, -630], [-310, -545], [-400, -515], [-500, -555], [-525, -635], [-480, -690], [-410, -690], [-385, -645]], 6, 1);
  /* qərb qəsəbəsi */
  addNode('w1', -520, 0);
  addNode('w2', -600, 330);
  addEdge(g(0, 3), 'w1', [], 7.5, 2);
  addEdge('w1', 'w2', [[-640, 50], [-700, 170], [-680, 280]], 6, 1);
  addEdge('w2', g(0, 5), [[-520, 350], [-430, 270]], 6, 1);
  /* cənub: stunt parkı */
  addNode('s0', 0, STUNT.z0);
  addNode('s1', STUNT.x0, 590);
  addNode('s2', STUNT.x1, 590);
  addEdge(g(3, 6), 's0', [], 11, 3);
  addEdge('w2', 's1', [[-580, 470], [-470, 570], [-360, 595]], 6, 1);
  addEdge('s2', 'c4', [[230, 600], [330, 680], [430, 725]], 7.5, 2);

  for (const n of NODES.values()) {
    for (const e of n.edges) {
      const t = edgePoint(e, e.a === n ? 0.1 : e.len - 0.1);
      if (Math.abs(t.tz) >= Math.abs(t.tx)) n.padX = Math.max(n.padX, e.hw);
      else n.padZ = Math.max(n.padZ, e.hw);
    }
  }
})();

/* yolların yaxınlığını sürətli yoxlamaq üçün şəbəkə */
const ROAD_HASH = new Map();
(function hashRoads() {
  for (const e of EDGES) {
    for (let s = 0; s <= e.len; s += 4) {
      const p = edgePoint(e, s);
      const key = Math.floor(p.x / 40) + ',' + Math.floor(p.z / 40);
      if (!ROAD_HASH.has(key)) ROAD_HASH.set(key, []);
      ROAD_HASH.get(key).push({ x: p.x, z: p.z, tx: p.tx, tz: p.tz, hw: e.hw });
    }
  }
})();

function nearRoad(x, z, margin) {
  const cx = Math.floor(x / 40), cz = Math.floor(z / 40);
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const list = ROAD_HASH.get(cx + i + ',' + (cz + j));
      if (!list) continue;
      for (const p of list) if (Math.hypot(p.x - x, p.z - z) < p.hw + margin) return true;
    }
  }
  return false;
}

/* ən yaxın yol nöqtəsi (maşını yola qaytarmaq üçün) */
function nearestRoadPoint(x, z) {
  let best = null, bd = Infinity;
  for (const list of ROAD_HASH.values()) {
    for (const p of list) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
  }
  return best;
}

/* işıqfor: ox 0 = şimal-cənub, 1 = şərq-qərb. Qaytarır 0 yaşıl, 1 sarı, 2 qırmızı */
function signalState(axis, time) {
  const tm = (time + (axis ? 10 : 0)) % 20;
  return tm < 8 ? 0 : tm < 10 ? 1 : 2;
}
