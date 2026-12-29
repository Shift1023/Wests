/* Xəzər Sürəti — fizika: sürüş, toqquşma, əzilmə, uçan əşyalar */
'use strict';

const flying = [];
const nearby = [];

const forwardOf = (yaw) => [Math.sin(yaw), -Math.cos(yaw)];

function makeVehicle(x, z, yaw, model, mass) {
  return {
    x, z, yaw, y: terrainHeight(x, z) + rampHeight(x, z), curb: 0, vx: 0, vz: 0, vy: 0, yawRate: 0,
    mass, len: model.length, wid: model.width, air: false, airTime: 0, pitch: 0, roll: 0,
    spin: 0, steer: 0, slip: 0,
  };
}

/* maşın bir neçə dairə ilə təmsil olunur */
function circleOffsets(v) {
  const n = Math.max(3, Math.ceil(v.len / v.wid) + 1);
  const half = v.len / 2 - v.wid / 2;
  const out = [];
  for (let i = 0; i < n; i++) out.push(-half + (2 * half * i) / (n - 1));
  return out;
}

const inertia = (v) => (v.mass * (v.len * v.len + v.wid * v.wid)) / 12;

/* ---------- Sərbəst sürüş ---------- */
function driveVehicle(v, inp, spec, dt, wet) {
  let [fx, fz] = forwardOf(v.yaw);
  let rx = -fz, rz = fx;
  let vf = v.vx * fx + v.vz * fz;
  let vr = v.vx * rx + v.vz * rz;
  const speed = Math.hypot(v.vx, v.vz);

  v.steer = damp(v.steer, inp.steer, inp.steer ? 8 : 13, dt);

  if (!v.air) {
    const top = spec.top * (inp.boost ? 1.25 : 1);
    let acc = 0;
    if (inp.brake) {
      if (vf > 0.8) acc = wet ? -22 : -30;
      else if (vf > -13) acc = -8;
    } else if (inp.boost) acc = spec.accel * 1.75 * Math.max(0, 1 - Math.pow(Math.max(vf, 0) / top, 2));
    else if (inp.gas) acc = vf < -0.5 ? 24 : vf > top ? -9 : spec.accel * (1 - Math.pow(Math.max(vf, 0) / top, 2)) + 0.3;
    else acc = -Math.sign(vf) * (1.6 + 0.0032 * vf * vf);
    if (!inp.gas && !inp.brake && !inp.boost && Math.abs(vf) < 0.35) { vf = 0; acc = 0; }
    vf += acc * dt;
    if (inp.hand) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 7 * dt);

    const grip = inp.hand ? 1.3 : spec.grip * (wet ? 0.55 : 1);
    vr *= Math.exp(-grip * dt);

    const rate = (spec.turn * (inp.hand ? 1.45 : 1) * clamp(vf / 7, -1, 1)) / (1 + Math.abs(vf) / 42);
    v.yawRate = damp(v.yawRate, v.steer * rate, wet ? 5 : 8, dt);
    v.slip = Math.abs(vr);
    v.accel = acc;
  } else {
    v.yawRate *= Math.exp(-0.3 * dt);
    v.slip = 0;
    v.accel = 0;
  }
  /* sürət köhnə istiqamətlə yığılır, sonra sükan dönür: drift buradan yaranır */
  v.vx = fx * vf + rx * vr;
  v.vz = fz * vf + rz * vr;
  v.yaw += v.yawRate * dt;
  v.speed = speed;
  v.vf = vf;
}

/* hündürlük, tramplin, tullanma. Qaytarır: yerə dəymə sürəti */
function integrateVehicle(v, dt) {
  const nx = v.x + v.vx * dt, nz = v.z + v.vz * dt;
  const g = terrainHeight(nx, nz) + rampHeight(nx, nz);
  let landing = 0, wall = 0;
  if (g - v.y > 0.8) {
    /* tramplinin arxası divar kimidir */
    wall = Math.hypot(v.vx, v.vz);
    v.vx *= -0.3;
    v.vz *= -0.3;
  } else {
    v.x = nx;
    v.z = nz;
    if (v.air) {
      v.vy -= 20 * dt;
      v.y += v.vy * dt;
      v.airTime += dt;
      if (v.y <= g) {
        landing = -v.vy;
        v.y = g;
        v.vy = 0;
        v.air = false;
      }
    } else {
      const ballistic = v.y + v.vy * dt - 10 * dt * dt;
      if (g < ballistic - 0.035 && Math.hypot(v.vx, v.vz) > 7) {
        v.air = true;
        v.airTime = 0;
        v.y = ballistic;
        v.vy -= 20 * dt;
      } else {
        v.vy = damp(v.vy, clamp((g - v.y) / dt, -14, 14), 25, dt);
        v.y = g;
      }
    }
  }
  v.curb = damp(v.curb, inBlock(v.x, v.z) ? 0.14 : 0, 18, dt);

  const [fx, fz] = forwardOf(v.yaw);
  const h = (ox, oz) => terrainHeight(v.x + ox, v.z + oz) + rampHeight(v.x + ox, v.z + oz);
  if (v.air) {
    v.pitch = damp(v.pitch, Math.atan2(v.vy, Math.max(8, Math.hypot(v.vx, v.vz))) * 0.6, 3, dt);
    v.roll = damp(v.roll, 0, 2, dt);
  } else {
    const a = v.len * 0.32, w = v.wid * 0.45;
    const pitch = Math.atan2(h(fx * a, fz * a) - h(-fx * a, -fz * a), a * 2);
    const roll = Math.atan2(h(-fz * w, fx * w) - h(fz * w, -fx * w), w * 2);
    v.pitch = damp(v.pitch, clamp(pitch, -0.3, 0.3) + clamp((v.accel || 0) * 0.0011, -0.035, 0.022), 12, dt);
    v.roll = damp(v.roll, clamp(roll, -0.25, 0.25) + v.steer * Math.min(Math.abs(v.vf || 0) / 40, 1) * 0.04, 10, dt);
  }
  return { landing, wall };
}

/* ---------- Toqquşmalar ---------- */
function applyImpulse(v, rx, rz, jx, jz) {
  v.vx += jx / v.mass;
  v.vz += jz / v.mass;
  v.yawRate += (rx * jz - rz * jx) / inertia(v);
}

/* binalar, ağaclar, dirəklər. onHit(zərbə, x, z, nx, nz) */
function collideStatic(v, onHit) {
  const R = v.wid / 2;
  for (const off of circleOffsets(v)) {
    const [fx, fz] = forwardOf(v.yaw);
    let cx = v.x + fx * off, cz = v.z + fz * off;
    hashQuery(scenery.colliders, cx, cz, R + 1, nearby);
    for (const c of nearby) {
      if (v.air && v.y > terrainHeight(c.box ? cx : c.x, c.box ? cz : c.z) + c.top) continue;
      let nx, nz, pen;
      if (c.box) {
        const qx = clamp(cx, c.x0, c.x1), qz = clamp(cz, c.z0, c.z1);
        const dx = cx - qx, dz = cz - qz, d = Math.hypot(dx, dz);
        if (d >= R) continue;
        if (d > 1e-4) { nx = dx / d; nz = dz / d; pen = R - d; }
        else {
          const faces = [[cx - c.x0, -1, 0], [c.x1 - cx, 1, 0], [cz - c.z0, 0, -1], [c.z1 - cz, 0, 1]].sort((a, b) => a[0] - b[0]);
          [pen, nx, nz] = [faces[0][0] + R, faces[0][1], faces[0][2]];
        }
      } else {
        const dx = cx - c.x, dz = cz - c.z, d = Math.hypot(dx, dz);
        if (d >= R + c.r || d < 1e-4) continue;
        nx = dx / d; nz = dz / d; pen = R + c.r - d;
      }
      v.x += nx * pen;
      v.z += nz * pen;
      cx += nx * pen;
      cz += nz * pen;
      const rx = cx - nx * R - v.x, rz = cz - nz * R - v.z;
      const vn = (v.vx - v.yawRate * rz) * nx + (v.vz + v.yawRate * rx) * nz;
      if (vn >= 0) continue;
      const rn = rx * nz - rz * nx;
      const j = (-1.2 * vn) / (1 / v.mass + (rn * rn) / inertia(v));
      applyImpulse(v, rx, rz, nx * j, nz * j);
      const scrub = 1 - Math.min(0.08, -vn * 0.005);
      v.vx *= scrub;
      v.vz *= scrub;
      if (onHit) onHit(-vn, v.x + rx, v.z + rz, nx, nz);
    }
  }
}

/* yıxıla bilən əşyalar */
function collideProps(v, onHit) {
  const R = v.wid / 2;
  for (const off of circleOffsets(v)) {
    const [fx, fz] = forwardOf(v.yaw);
    const cx = v.x + fx * off, cz = v.z + fz * off;
    hashQuery(scenery.propHash, cx, cz, R + 1.2, nearby);
    for (const p of nearby) {
      if (!p.standing || (v.air && v.y > p.y + 2)) continue;
      const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d >= R + p.r) continue;
      const def = PROP_TYPES[p.type];
      const speed = Math.hypot(v.vx, v.vz);
      const nx = dx / (d || 1), nz = dz / (d || 1);
      const k = clamp(speed, 2.5, 60);
      launch(p, v.vx * 1.05 + nx * k * 0.3, 2.5 + k * (p.type === 'lamp' ? 0.06 : 0.16), v.vz * 1.05 + nz * k * 0.3, k * 0.22);
      const loss = 1 - (def.mass / (v.mass + def.mass)) * 0.9;
      v.vx *= loss;
      v.vz *= loss;
      if (onHit) onHit(p, speed, p.x - nx * p.r, p.z - nz * p.r, -nx, -nz);
    }
  }
}

function collideVehicles(a, b) {
  if (Math.hypot(a.x - b.x, a.z - b.z) > (a.len + b.len) / 2 + 0.6 || Math.abs(a.y - b.y) > 2.2) return null;
  const Ra = a.wid / 2, Rb = b.wid / 2;
  const [afx, afz] = forwardOf(a.yaw), [bfx, bfz] = forwardOf(b.yaw);
  let best = null;
  for (const oa of circleOffsets(a)) {
    for (const ob of circleOffsets(b)) {
      const ax = a.x + afx * oa, az = a.z + afz * oa, bx = b.x + bfx * ob, bz = b.z + bfz * ob;
      const d = Math.hypot(ax - bx, az - bz);
      const pen = Ra + Rb - d;
      if (pen > 0 && (!best || pen > best.pen)) best = { pen, nx: (ax - bx) / (d || 1), nz: (az - bz) / (d || 1), x: (ax + bx) / 2, z: (az + bz) / 2 };
    }
  }
  if (!best) return null;
  const { pen, nx, nz, x, z } = best;
  const wa = b.mass / (a.mass + b.mass);
  a.x += nx * pen * wa; a.z += nz * pen * wa;
  b.x -= nx * pen * (1 - wa); b.z -= nz * pen * (1 - wa);
  const rax = x - a.x, raz = z - a.z, rbx = x - b.x, rbz = z - b.z;
  const rel = (a.vx - a.yawRate * raz - (b.vx - b.yawRate * rbz)) * nx + (a.vz + a.yawRate * rax - (b.vz + b.yawRate * rbx)) * nz;
  best.impact = 0;
  if (rel < 0) {
    const an = rax * nz - raz * nx, bn = rbx * nz - rbz * nx;
    const j = (-1.15 * rel) / (1 / a.mass + 1 / b.mass + (an * an) / inertia(a) + (bn * bn) / inertia(b));
    applyImpulse(a, rax, raz, nx * j, nz * j);
    applyImpulse(b, rbx, rbz, -nx * j, -nz * j);
    best.impact = -rel;
  }
  return best;
}

/* ---------- Əzilən kuzov ---------- */
class CarBody {
  constructor(gl, model) {
    this.gl = gl;
    this.model = model;
    this.mesh = model.mesh;
    this.data = null;
    this.damaged = false;
    this.dirty = false;
    this.wheelBend = model.wheels.map(() => 0);
  }

  /* lx,ly,lz — maşının öz koordinatlarında zərbə nöqtəsi; dx,dz — içəri istiqamət */
  deform(lx, ly, lz, dx, dz, radius, depth) {
    const base = this.model.data;
    if (!this.data) {
      this.data = base.slice();
      this.mesh = new Mesh(this.gl, this.data, true);
    }
    const d = this.data;
    const touched = new Set();
    for (let i = 0; i < d.length; i += STRIDE) {
      const ex = d[i] - lx, ey = (d[i + 1] - ly) * 1.1, ez = d[i + 2] - lz;
      const dist2 = ex * ex + ey * ey + ez * ez;
      if (dist2 >= radius * radius) continue;
      const w = Math.pow(1 - Math.sqrt(dist2) / radius, 1.3);
      const h = hash3(base[i], base[i + 1], base[i + 2]);
      const h2 = hash3(base[i + 2], base[i], base[i + 1]);
      let ox = d[i] + dx * depth * w * (0.45 + 1.1 * h) - base[i];
      let oy = d[i + 1] + (h2 - 0.5) * depth * w * 0.8 - base[i + 1];
      let oz = d[i + 2] + dz * depth * w * (0.45 + 1.1 * h) - base[i + 2];
      const l = Math.hypot(ox, oy, oz);
      if (l > 0.75) { ox *= 0.75 / l; oy *= 0.75 / l; oz *= 0.75 / l; }
      d[i] = base[i] + ox;
      d[i + 1] = Math.max(0.16, base[i + 1] + oy);
      d[i + 2] = base[i + 2] + oz;
      const mat = d[i + 9], force = w * depth;
      if (mat === MAT.GLASS && force > 0.07) d[i + 9] = MAT.CRACK;
      else if ((mat === MAT.HEAD || mat === MAT.TAIL) && force > 0.14) {
        d[i + 9] = MAT.RUBBER; d[i + 6] = 0.05; d[i + 7] = 0.05; d[i + 8] = 0.05;
      } else if (mat === MAT.PAINT && h2 > 0.4) {
        const k = 1 - Math.min(0.5, force * 1.3);
        d[i + 6] = Math.max(0.22, d[i + 6] * k); d[i + 7] = Math.max(0.22, d[i + 7] * k); d[i + 8] = Math.max(0.22, d[i + 8] * k);
      }
      touched.add(i - (i % (STRIDE * 3)));
    }
    /* əzilən üçbucaqların normalları yenidən hesablanır */
    for (const t0 of touched) {
      const a = t0, b = t0 + STRIDE, c = t0 + STRIDE * 2;
      const ux = d[b] - d[a], uy = d[b + 1] - d[a + 1], uz = d[b + 2] - d[a + 2];
      const vx = d[c] - d[a], vy = d[c + 1] - d[a + 1], vz = d[c + 2] - d[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-6) continue;
      if (nx * base[a + 3] + ny * base[a + 4] + nz * base[a + 5] < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (const q of [a, b, c]) { d[q + 3] = nx / l; d[q + 4] = ny / l; d[q + 5] = nz / l; }
    }
    this.model.wheels.forEach(([wx, wz], k) => {
      const dist = Math.hypot(wx - lx, wz - lz);
      if (dist < 1.3 && depth > 0.2) this.wheelBend[k] = clamp(this.wheelBend[k] + depth * (1 - dist / 1.3) * 0.5, 0, 0.35);
    });
    this.damaged = true;
    this.dirty = true;
  }

  flush() {
    if (this.dirty) { this.mesh.update(this.data); this.dirty = false; }
  }

  repair() {
    if (this.data) {
      this.data.set(this.model.data);
      this.mesh.update(this.data);
    }
    this.wheelBend.fill(0);
    this.damaged = false;
    this.dirty = false;
  }

  dispose() {
    if (this.data) this.mesh.dispose();
    this.data = null;
    this.mesh = this.model.mesh;
  }
}

/* dünya nöqtəsini maşının koordinatlarına çevirib əzir */
function dentVehicle(v, body, impact, wx, wz, nx, nz, softness) {
  if (impact < 3) return;
  const [fx, fz] = forwardOf(v.yaw);
  const rx = -fz, rz = fx;
  const px = wx - v.x, pz = wz - v.z;
  const lx = clamp(px * rx + pz * rz, -v.wid / 2, v.wid / 2);
  const lz = clamp(-(px * fx + pz * fz), -v.len / 2, v.len / 2);
  const dx = nx * rx + nz * rz, dz = -(nx * fx + nz * fz);
  const depth = clamp((impact - 2) * 0.022 * softness, 0.03, 0.55);
  body.deform(lx, 0.75, lz, dx, dz, clamp(0.9 + impact * 0.035, 0.9, 2.1), depth);
}

/* ---------- Uçan əşyalar və qırıqlar ---------- */
function launch(p, vx, vy, vz, spin) {
  p.standing = false;
  p.vel = [vx, vy, vz];
  p.rx = p.rx || 0;
  p.rz = p.rz || 0;
  p.ang = [(Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin];
  if (p.type === 'lamp') {
    p.ang = [spin * 0.2, 0, (Math.random() - 0.5) * 2];
  }
  p.age = 0;
  if (!flying.includes(p)) flying.push(p);
}

function spawnDebris(x, y, z, vx, vz, color) {
  const p = { type: 'debris', x, y, z, yaw: Math.random() * 6, r: 0.2, color, temp: true };
  launch(p, vx + (Math.random() - 0.5) * 9, 3 + Math.random() * 6, vz + (Math.random() - 0.5) * 9, 18);
}

function updateFlying(dt, px, pz) {
  for (let i = flying.length - 1; i >= 0; i--) {
    const p = flying[i];
    p.age += dt;
    const far = Math.hypot(p.x - px, p.z - pz);
    if ((p.temp && (p.age > 14 || far > 160)) || (!p.temp && far > 220 && p.age > 3)) {
      if (!p.temp) {
        Object.assign(p, p.home);
        p.standing = true;
        p.rx = p.rz = 0;
      }
      flying.splice(i, 1);
      continue;
    }
    p.vel[1] -= 20 * dt;
    p.x += p.vel[0] * dt;
    p.y += p.vel[1] * dt;
    p.z += p.vel[2] * dt;
    p.rx += p.ang[0] * dt;
    p.yaw += p.ang[1] * dt;
    p.rz += p.ang[2] * dt;
    const floor = groundHeight(p.x, p.z) + (p.type === 'lamp' ? 0.2 : Math.min(PROP_TYPES[p.type].cy, 0.3));
    if (p.y <= floor) {
      p.y = floor;
      p.vel[1] = p.vel[1] < -3 ? -p.vel[1] * 0.3 : 0;
      const drag = Math.exp(-3.2 * dt);
      p.vel[0] *= drag;
      p.vel[2] *= drag;
      for (let k = 0; k < 3; k++) p.ang[k] *= Math.exp(-4 * dt);
      /* yerdə yan yatır */
      const half = Math.PI / 2;
      if (p.type === 'lamp' || p.type === 'cone' || p.type === 'bin') p.rx = damp(p.rx, Math.round(p.rx / half) * half || half, 7, dt);
      else p.rx = damp(p.rx, Math.round(p.rx / half) * half, 7, dt);
      p.rz = damp(p.rz, Math.round(p.rz / half) * half, 7, dt);
    }
  }
}
