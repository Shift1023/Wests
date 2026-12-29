/* Xəzər Sürəti — şəhər trafiki: zolaqlar, döngələr, işıqforlar, qəzalar */
'use strict';

const TRAFFIC_COLORS = [[0.55, 0.57, 0.6], [0.05, 0.06, 0.08], [0.72, 0.73, 0.74], [0.32, 0.02, 0.02],
  [0.02, 0.1, 0.28], [0.03, 0.2, 0.12], [0.55, 0.24, 0.02], [0.18, 0.19, 0.22], [0.6, 0.45, 0.12]];
const TRAFFIC_MIX = [['aurora', 0.2], ['volt', 0.22], ['atlas', 0.17], ['tufan', 0.12], ['vortex', 0.1], ['sahin', 0.04], ['truck', 0.07], ['bus', 0.08]];
const MASS = { vortex: 1400, sahin: 1350, atlas: 2500, aurora: 1900, tufan: 2300, volt: 1800, truck: 9000, bus: 8000 };

let traffic = [];

class Traffic {
  static rng = makeRng(Date.now() & 0xffff);

  static pickType() {
    let r = Traffic.rng();
    for (const [type, share] of TRAFFIC_MIX) {
      if ((r -= share) <= 0) return type;
    }
    return 'volt';
  }

  static create(gl, models, x, z, yaw, type) {
    const model = models[type];
    const car = makeVehicle(x, z, yaw, model, MASS[type]);
    car.type = type;
    car.model = model;
    car.body = new CarBody(gl, model);
    car.color = TRAFFIC_COLORS[Math.floor(Traffic.rng() * TRAFFIC_COLORS.length)];
    car.health = 100;
    car.stuck = 0;
    car.ghost = 0;
    car.v = 0;
    car.rel = 0;
    car.wreckTime = 0;
    return car;
  }
}

/* zolaqdakı mövqe: dir = +1 (a→b) və ya -1, u = gedilən yol, lane 0 = mərkəzə yaxın */
function lanePose(e, dir, u, lane) {
  const p = edgePoint(e, dir > 0 ? u : e.len - u);
  const tx = p.tx * dir, tz = p.tz * dir;
  const off = ((lane + 0.5) * (e.hw - 0.45)) / e.lanes;
  return { x: p.x - tz * off, z: p.z + tx * off, tx, tz };
}

const endNode = (c) => (c.dir > 0 ? c.edge.b : c.edge.a);

function spawnTraffic(gl, models, player, count, minDist) {
  let attempts = 0;
  while (traffic.filter((c) => c.state !== 'park').length < count && attempts++ < 60) {
    const e = EDGES[Math.floor(Traffic.rng() * EDGES.length)];
    const dir = Traffic.rng() < 0.5 ? 1 : -1;
    const from = edgeTrim(e, dir > 0 ? e.a : e.b) + 3;
    const to = e.len - edgeTrim(e, dir > 0 ? e.b : e.a) - 12;
    if (to <= from) continue;
    const u = from + Traffic.rng() * (to - from);
    const lane = Math.floor(Traffic.rng() * e.lanes);
    const p = lanePose(e, dir, u, lane);
    const dist = Math.hypot(p.x - player.x, p.z - player.z);
    if (dist < minDist || dist > 310) continue;
    if (traffic.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 16)) continue;
    let type = Traffic.pickType();
    if ((type === 'truck' || type === 'bus') && e.hw < 7) type = 'volt';
    const car = Traffic.create(gl, models, p.x, p.z, Math.atan2(p.tx, -p.tz), type);
    const fast = e.a.id[0] !== 'g' || e.b.id[0] !== 'g';
    Object.assign(car, { state: 'drive', edge: e, dir, u, lane, cruise: (fast ? 14 : 9) + Traffic.rng() * 6 });
    car.v = car.cruise * 0.8;
    traffic.push(car);
  }
}

function startTurn(c) {
  const node = endNode(c);
  let options = node.edges.filter((e) => e !== c.edge);
  if (!options.length) options = [c.edge];
  const here = lanePose(c.edge, c.dir, c.u, c.lane);
  const weights = options.map((e) => {
    const d = e.a === node && e !== c.edge ? 1 : e === c.edge ? -c.dir : -1;
    const q = lanePose(e, d, edgeTrim(e, node) + 1, 0);
    const dot = q.tx * here.tx + q.tz * here.tz;
    return dot > 0.7 ? 3 : dot > -0.5 ? 1.2 : 0.05;
  });
  let r = Traffic.rng() * weights.reduce((a, b) => a + b, 0);
  let k = 0;
  while (k < options.length - 1 && (r -= weights[k]) > 0) k++;
  const next = options[k];
  const dir = next === c.edge ? -c.dir : next.a === node ? 1 : -1;
  const u = edgeTrim(next, node) + 0.5;
  const lane = Math.min(c.lane, next.lanes - 1);
  const to = lanePose(next, dir, u, lane);
  const cross = here.tx * to.tz - here.tz * to.tx;
  let cx, cz;
  if (next === c.edge) { cx = node.x + here.tx * 5; cz = node.z + here.tz * 5; }
  else if (Math.abs(cross) < 0.25) { cx = (here.x + to.x) / 2; cz = (here.z + to.z) / 2; }
  else {
    const a = ((to.x - here.x) * to.tz - (to.z - here.z) * to.tx) / cross;
    cx = here.x + here.tx * a;
    cz = here.z + here.tz * a;
  }
  const len = (Math.hypot(cx - here.x, cz - here.z) + Math.hypot(to.x - cx, to.z - cz) + Math.hypot(to.x - here.x, to.z - here.z)) / 2;
  c.turn = { p0: here, c: [cx, cz], p2: to, len: Math.max(len, 1), t: 0, next, dir, u, lane };
  c.state = 'turn';
}

function updateTraffic(dt, time, player) {
  for (const c of traffic) {
    if (c.state === 'park') continue;
    if (c.state === 'wreck') {
      c.wreckTime += dt;
      const drag = Math.exp(-(c.air ? 0.1 : 1.5) * dt);
      c.vx *= drag;
      c.vz *= drag;
      c.yawRate *= Math.exp(-2 * dt);
      c.yaw += c.yawRate * dt;
      integrateVehicle(c, dt);
      if (Math.hypot(c.vx, c.vz) > 0.4) {
        collideStatic(c, (impact, x, z, nx, nz) => dentVehicle(c, c.body, impact, x, z, nx, nz, 1));
        collideProps(c);
        c.spin -= (Math.hypot(c.vx, c.vz) * dt) / c.model.radius * 0.5;
      }
      continue;
    }

    /* maneə və işıqfor */
    let target = c.state === 'turn' ? Math.min(c.cruise, 7.5) : c.cruise;
    const [fx, fz] = forwardOf(c.yaw);
    c.ghost = Math.max(0, c.ghost - dt);
    if (!c.ghost) {
      const check = (o) => {
        const dx = o.x - c.x, dz = o.z - c.z;
        const ahead = dx * fx + dz * fz;
        if (ahead < 0.5 || ahead > 26) return;
        if (Math.abs(-dx * fz + dz * fx) > (c.wid + o.wid) / 2 + 0.35) return;
        target = Math.min(target, Math.max(0, (ahead - (c.len + o.len) / 2 - 2) * 1.1));
      };
      for (const o of traffic) if (o !== c) check(o);
      check(player);
    }
    let waiting = false;
    if (c.state === 'drive') {
      const node = endNode(c);
      const stopAt = c.edge.len - edgeTrim(c.edge, node) - c.len / 2 - 3.4;
      const dist = stopAt - c.u;
      if (c.edge.signal && dist > -0.8 && dist < 22) {
        const pose = lanePose(c.edge, c.dir, c.u, c.lane);
        const state = signalState(Math.abs(pose.tz) > Math.abs(pose.tx) ? 0 : 1, time);
        if (state === 2 || (state === 1 && dist > 7)) {
          target = Math.min(target, Math.max(0, dist * 0.8));
          waiting = true;
        }
      }
    }
    c.stuck = c.v < 0.4 && !waiting ? c.stuck + dt : 0;
    if (c.stuck > 6) { c.ghost = 2.5; c.stuck = 0; }
    c.v += clamp(target - c.v, -16 * dt, 5 * dt);
    c.v = Math.max(0, c.v);

    const oldX = c.x, oldZ = c.z, oldYaw = c.yaw;
    if (c.state === 'drive') {
      c.u += c.v * dt;
      const limit = c.edge.len - edgeTrim(c.edge, endNode(c));
      const p = lanePose(c.edge, c.dir, Math.min(c.u, limit), c.lane);
      c.x = p.x; c.z = p.z; c.yaw = Math.atan2(p.tx, -p.tz);
      if (c.u >= limit) { c.u = limit; startTurn(c); }
    } else {
      const tr = c.turn;
      tr.t = Math.min(1, tr.t + (c.v * dt) / tr.len);
      const u = tr.t, m = 1 - u;
      c.x = m * m * tr.p0.x + 2 * m * u * tr.c[0] + u * u * tr.p2.x;
      c.z = m * m * tr.p0.z + 2 * m * u * tr.c[1] + u * u * tr.p2.z;
      const dx = m * (tr.c[0] - tr.p0.x) + u * (tr.p2.x - tr.c[0]);
      const dz = m * (tr.c[1] - tr.p0.z) + u * (tr.p2.z - tr.c[1]);
      if (Math.hypot(dx, dz) > 0.01) c.yaw = Math.atan2(dx, -dz);
      if (tr.t >= 1) Object.assign(c, { state: 'drive', edge: tr.next, dir: tr.dir, u: tr.u, lane: tr.lane });
    }
    c.vx = (c.x - oldX) / dt;
    c.vz = (c.z - oldZ) / dt;
    c.yawRate = angleDiff(oldYaw, c.yaw) / dt;
    c.y = terrainHeight(c.x, c.z) + rampHeight(c.x, c.z);
    c.spin -= (c.v * dt) / c.model.radius;
  }
}

/* uzaqda qalanlar silinir, yenisi yaranır */
function pruneTraffic(gl, models, player, count) {
  traffic = traffic.filter((c) => {
    const d = Math.hypot(c.x - player.x, c.z - player.z);
    const gone = d > 390 || (c.state === 'wreck' && c.wreckTime > 18 && d > 120);
    if (gone) {
      c.body.dispose();
      if (c.spot) c.spot.car = null;
    }
    return !gone;
  });
  for (const spot of scenery.parked) {
    if (spot.car || Math.hypot(spot.x - player.x, spot.z - player.z) > 240 || Math.hypot(spot.x - player.x, spot.z - player.z) < 14) continue;
    const type = ['aurora', 'volt', 'atlas', 'tufan'][Math.floor(Traffic.rng() * 4)];
    const car = Traffic.create(gl, models, spot.x, spot.z, spot.yaw, type);
    car.state = 'park';
    car.spot = spot;
    spot.car = car;
    traffic.push(car);
  }
  spawnTraffic(gl, models, player, count, 90);
}

function clearTraffic() {
  for (const c of traffic) {
    c.body.dispose();
    if (c.spot) c.spot.car = null;
  }
  traffic = [];
}
