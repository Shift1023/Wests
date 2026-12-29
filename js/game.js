/* Xəzər Sürəti — oyunun özü: vəziyyət, kamera, xəritəcik, HUD, idarəetmə */
'use strict';

const $ = (id) => document.getElementById(id);

const COLORS = [
  { rgb: [0.52, 0.012, 0.012], css: '#d5202b' },
  { rgb: [0.012, 0.09, 0.45], css: '#1d62d6' },
  { rgb: [0.85, 0.47, 0.006], css: '#f2b311' },
  { rgb: [0.72, 0.74, 0.76], css: '#e8ebee' },
  { rgb: [0.012, 0.013, 0.018], css: '#20242c' },
  { rgb: [0.006, 0.26, 0.17], css: '#0f9a74' },
];
const HOURS = { sunset: 17.55, day: 11.5, night: 22.5 };
const TRAFFIC_COUNT = [8, 18, 30];

const settings = { game: 'open', lang: 'az', car: 0, color: 0, time: 'sunset', weather: 'clear', traffic: 1, sound: true, music: true };
let best = 0, bestRace = 0;
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('xezer.settings') || '{}'));
  best = Number(localStorage.getItem('xezer.best2')) || 0;
  bestRace = Number(localStorage.getItem('xezer.best')) || 0;
} catch (e) { /* yaddaş bağlıdırsa, standart dəyərlərlə davam edirik */ }
if (!GARAGE[settings.car]) settings.car = 0;
function save() {
  try {
    localStorage.setItem('xezer.settings', JSON.stringify(settings));
    localStorage.setItem('xezer.best2', String(best));
    localStorage.setItem('xezer.best', String(bestRace));
  } catch (e) { /* problem deyil */ }
}

const canvas = $('view');
const audio = new GameAudio();
audio.soundOn = settings.sound;
audio.musicOn = settings.music;

let renderer, models, wheelMesh, propMeshes, pickupMeshes, rideMesh;

/* ---------- Vəziyyət ---------- */
let mode = 'loading';
let time = 0;
let hours = HOURS[settings.time] || HOURS.sunset;
let cameraMode = 0;
const rng = makeRng(Date.now() & 0xfffff);

let player = null;
let stats = null;
let pickups = [];
let particles = [];
let target = null;
let pruneClock = 0;
const cam = { yaw: 0, fov: 1, pos: [0, 10, 10], target: [0, 0, 0], shake: 0 };

const spec = () => GARAGE[settings.car];
const record = () => (settings.game === 'race' ? bestRace : best);
function setRecord(score) {
  if (score <= record()) return false;
  if (settings.game === 'race') bestRace = score;
  else best = score;
  save();
  return true;
}

/* başlanğıc: şimal-cənub prospektinin sağ zolağı */
const START = { x: 1.9, z: 300, yaw: 0 };

function newStats() {
  return {
    score: 0, distance: 0, health: 100, nitro: 70, combo: 0, comboTime: 0, top: 0, targets: 0,
    crashes: 0, hitFx: 0, drift: 0, driftTime: 0, hitCooldown: 0, boosting: false, braking: false,
  };
}

function setPlayer(x, z, yaw) {
  const model = models[spec().id];
  if (player) player.body.dispose();
  player = makeVehicle(x, z, yaw, model, spec().mass);
  player.model = model;
  player.body = new CarBody(renderer.gl, model);
  cam.yaw = yaw;
}

function placePlayer() {
  if (Race.active) {
    Race.origin = 0;
    setPlayer(0, 0, 0);
    Race.initPlayer(player, 30, 0);
    cam.yaw = player.yaw;
    cam.d = player.d;
    Race.updateChunks(renderer.gl, player.s, 40);
  } else setPlayer(START.x, START.z, START.yaw);
}

function changeCar() {
  const old = player;
  setPlayer(old.x, old.z, old.yaw);
  if (Race.active) {
    Race.initPlayer(player, old.s, old.v);
    player.d = old.d;
  }
}

function resetWorld() {
  clearTraffic();
  particles = [];
  for (let i = flying.length - 1; i >= 0; i--) {
    const p = flying[i];
    if (!p.temp) { Object.assign(p, p.home); p.standing = true; p.rx = p.rz = 0; }
  }
  flying.length = 0;
  pickups = [];
  target = null;
  if (Race.active) {
    Race.nextPickup = player.s + 160;
    Race.resetTraffic(player);
  } else spawnTraffic(renderer.gl, models, player, TRAFFIC_COUNT[settings.traffic], 35);
}

/* ---------- Mayaklar və bonuslar ---------- */
function randomRoadSpot(minDist, maxDist) {
  for (let i = 0; i < 200; i++) {
    const e = EDGES[Math.floor(rng() * EDGES.length)];
    const p = edgePoint(e, e.len * (0.2 + rng() * 0.6));
    const d = Math.hypot(p.x - player.x, p.z - player.z);
    if (d > minDist && d < maxDist) return { x: p.x, z: p.z };
  }
  return { x: 0, z: 0 };
}

function newTarget() {
  target = randomRoadSpot(220, 620);
  target.reward = 1000 + Math.round(Math.hypot(target.x - player.x, target.z - player.z) * 2);
}

function collectPickups() {
  pickups = pickups.filter((p) => {
    if (Math.hypot(p.x - player.x, p.z - player.z) > 2.8) return true;
    if (p.kind === 'nitro') {
      stats.nitro = Math.min(100, stats.nitro + 35);
      popup(t('pickNitro'), 'cyan');
      audio.chime(660);
    } else {
      stats.health = Math.min(100, stats.health + 35);
      player.body.repair();
      popup(t('pickRepair'), 'green');
      audio.chime(523);
    }
    return false;
  });
}

function updateBonuses(dt) {
  pickups = pickups.filter((p) => Math.hypot(p.x - player.x, p.z - player.z) < 420);
  if (pickups.length < 9) {
    const spot = randomRoadSpot(70, 380);
    pickups.push({ x: spot.x, z: spot.z, kind: rng() < 0.72 ? 'nitro' : 'repair' });
  }
  if (mode !== 'play') return;
  collectPickups();
  if (!target) newTarget();
  if (Math.hypot(target.x - player.x, target.z - player.z) < 8) {
    stats.score += target.reward;
    stats.targets++;
    stats.nitro = Math.min(100, stats.nitro + 25);
    popup(t('reached', { n: target.reward }), 'orange');
    audio.chime(784);
    newTarget();
  }
}

/* ---------- Hissəciklər ---------- */
function emit(p) {
  if (particles.length < renderer.maxParticles) particles.push(Object.assign({ max: p.life, gravity: 0, add: false }, p));
}
function emitSmoke(x, y, z, dark, size = 1.7) {
  const g = dark ? 0.05 : 0.45;
  emit({
    pos: [x, y, z], vel: [(rng() - 0.5) * 2, 1 + rng() * 1.6, (rng() - 0.5) * 2],
    color: [g, g, g * 1.05], alpha: dark ? 0.6 : 0.3, size0: 0.25, size1: size, life: 0.7 + rng() * 0.6,
  });
}
function emitSparks(x, y, z, count) {
  for (let i = 0; i < count; i++) {
    emit({
      pos: [x, y + rng() * 0.5, z], vel: [(rng() - 0.5) * 12, rng() * 7, (rng() - 0.5) * 12],
      color: [9, 3.6 + rng() * 2, 0.6], alpha: 1, size0: 0.015, size1: 0.07, life: 0.25 + rng() * 0.4, gravity: 14, add: true,
    });
  }
}
function updateParticles(dt) {
  for (const p of particles) {
    p.life -= dt;
    p.vel[1] -= p.gravity * dt;
    p.pos[0] += p.vel[0] * dt;
    p.pos[1] += p.vel[1] * dt;
    p.pos[2] += p.vel[2] * dt;
  }
  particles = particles.filter((p) => p.life > 0);
}

/* maşının öz koordinatından dünya koordinatına */
function carPoint(v, lx, ly, lz) {
  const [fx, fz] = forwardOf(v.yaw);
  return [v.x - fz * lx - fx * lz, v.y + v.curb + ly - lz * v.pitch, v.z + fx * lx - fz * lz];
}

/* ---------- İdarəetmə ---------- */
const keys = {};
const touch = { left: false, right: false, brake: false, nitro: false, drift: false };
const isTouch = window.matchMedia('(pointer: coarse)').matches;

window.addEventListener('keydown', (e) => {
  const k = e.code;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k) && mode === 'play') e.preventDefault();
  keys[k] = true;
  if (e.repeat || mode === 'loading') return;
  if ((k === 'KeyP' || k === 'Escape') && (mode === 'play' || mode === 'pause')) togglePause();
  if (k === 'KeyC') cameraMode = (cameraMode + 1) % 3;
  if (k === 'KeyM') { settings.music = !settings.music; audio.setMusic(settings.music); syncUi(); save(); }
  if (k === 'KeyT' && mode === 'play') repairCar();
  if (k === 'KeyR' && mode === 'play' && !Race.active) backToRoad();
  if (k === 'Enter' && mode === 'menu' && e.target === document.body) startGame();
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && mode === 'play') e.preventDefault();
  keys[e.code] = false;
});
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') togglePause(); });

for (const name of Object.keys(touch)) {
  const el = $('t-' + name);
  const set = (v) => (e) => { e.preventDefault(); touch[name] = v; el.classList.toggle('held', v); };
  el.addEventListener('pointerdown', (e) => { try { el.setPointerCapture(e.pointerId); } catch (x) { /* */ } set(true)(e); });
  el.addEventListener('pointerup', set(false));
  el.addEventListener('pointercancel', set(false));
  el.addEventListener('lostpointercapture', set(false));
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

function readInput() {
  const left = keys.ArrowLeft || keys.KeyA || touch.left;
  const right = keys.ArrowRight || keys.KeyD || touch.right;
  const brake = !!(keys.ArrowDown || keys.KeyS || touch.brake);
  const boost = !!(keys.Space || keys.ShiftLeft || keys.ShiftRight || touch.nitro) && !brake && stats.nitro > 0.5;
  return {
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    gas: !!(keys.ArrowUp || keys.KeyW || boost || isTouch) && !brake,
    brake,
    boost,
    hand: !!(keys.KeyX || touch.drift),
  };
}

/* ---------- Zədə, təmir ---------- */
function damage(impact, factor = 1) {
  if (mode !== 'play') return;
  const amount = (impact * impact * 0.045 + impact * 0.35) * (100 / spec().tough) * factor;
  stats.health = Math.max(0, stats.health - amount);
  stats.hitFx = Math.min(1, stats.hitFx + amount / 35);
  if (stats.health <= 0) endGame();
}

function crashEffects(impact, x, z) {
  if (impact < 3.5) return;
  const y = player.y + player.curb + 0.8;
  emitSparks(x, y, z, Math.min(50, impact * 3));
  if (impact > 9) {
    for (let i = 0; i < 6; i++) emitSmoke(x, y, z, false);
    for (let i = 0; i < Math.min(7, impact / 4); i++) spawnDebris(x, y, z, player.vx * 0.5, player.vz * 0.5, COLORS[settings.color].rgb);
  }
  audio.crash(clamp(impact / 30, 0.15, 1));
  cam.shake = Math.max(cam.shake, Math.min(0.9, impact / 30));
  if (stats.hitCooldown <= 0 && impact > 6) { stats.crashes++; stats.combo = 0; stats.hitCooldown = 0.8; }
}

function hitPlayer(impact, x, z, nx, nz) {
  dentVehicle(player, player.body, impact, x, z, nx, nz, 130 / spec().tough + 0.25);
  crashEffects(impact, x, z);
  if (impact > 3.5) damage(impact - 2.5);
  else if (impact > 1.2 && rng() < 0.3) { emitSparks(x, player.y + 0.6, z, 4); audio.scrape(); }
}

function repairCar() {
  if (stats.nitro < 25) return;
  stats.nitro -= 25;
  stats.health = Math.min(100, stats.health + 50);
  player.body.repair();
  popup(t('repaired'), 'green');
  audio.chime(523);
}

function backToRoad() {
  const p = nearestRoadPoint(player.x, player.z);
  const yaw = Math.atan2(p.tx, -p.tz);
  const forward = forwardOf(player.yaw);
  Object.assign(player, {
    x: p.x, z: p.z, yaw: forward[0] * p.tx + forward[1] * p.tz < 0 ? yaw + Math.PI : yaw,
    y: terrainHeight(p.x, p.z), vx: 0, vz: 0, vy: 0, yawRate: 0, air: false,
  });
  cam.yaw = player.yaw;
  popup(t('reset'), 'cyan');
}

/* ---------- Simulyasiya ---------- */
function updatePlayer(dt) {
  const wet = settings.weather === 'rain';
  let inp = { steer: 0, gas: false, brake: false, boost: false, hand: false };
  if (mode === 'play') inp = readInput();
  else {
    player.vx *= Math.exp(-2 * dt);
    player.vz *= Math.exp(-2 * dt);
  }
  driveVehicle(player, inp, spec(), dt, wet);
  const hit = integrateVehicle(player, dt);
  stats.boosting = inp.boost && !player.air;
  stats.braking = inp.brake && player.vf > 0.5;
  stats.nitro = clamp(stats.nitro + (inp.boost ? -20 : 1.8) * dt, 0, 100);

  if (hit.wall > 3) {
    const [fx, fz] = forwardOf(player.yaw);
    hitPlayer(hit.wall, player.x + fx * 2.2, player.z + fz * 2.2, -fx, -fz);
  }
  if (hit.landing > 4) {
    cam.shake = Math.max(cam.shake, Math.min(0.6, hit.landing / 30));
    audio.crash(clamp(hit.landing / 40, 0.1, 0.5));
    for (let i = 0; i < 8; i++) emitSmoke(player.x + (rng() - 0.5) * 3, player.y + 0.1, player.z + (rng() - 0.5) * 3, false);
    if (hit.landing > 14) damage(hit.landing - 13);
    if (player.airTime > 0.6 && mode === 'play') {
      const points = Math.round(player.airTime * 500);
      stats.score += points;
      popup(t('jump', { n: points }), 'cyan');
    }
  }

  collideStatic(player, hitPlayer);
  collideProps(player, (p, speed, x, z, nx, nz) => {
    const def = PROP_TYPES[p.type];
    if (def.deform) dentVehicle(player, player.body, speed * 0.55, x, z, nx, nz, 130 / spec().tough + 0.25);
    if (def.damage && speed > 6) damage(def.damage * Math.min(1.6, speed / 20), 0.8);
    if (def.mass > 20) { emitSparks(x, p.y, z, 10); audio.crash(clamp(speed / 60, 0.1, 0.6)); cam.shake = Math.max(cam.shake, speed / 120); }
    else audio.scrape();
    if (mode === 'play' && speed > 5) {
      stats.score += 50;
      popup(t('smash', { n: 50 }), 'orange');
    }
  });
  if (player.x < BOUNDS.minX || player.x > BOUNDS.maxX) { player.x = clamp(player.x, BOUNDS.minX, BOUNDS.maxX); player.vx *= -0.3; }
  if (player.z < BOUNDS.minZ || player.z > BOUNDS.maxZ) { player.z = clamp(player.z, BOUNDS.minZ, BOUNDS.maxZ); player.vz *= -0.3; }

  for (const c of traffic) {
    const res = collideVehicles(player, c);
    if (!res) continue;
    if (c.state !== 'wreck') { c.state = 'wreck'; c.wreckTime = 0; }
    if (res.impact > 2) {
      dentVehicle(c, c.body, res.impact, res.x, res.z, -res.nx, -res.nz, c.type === 'truck' || c.type === 'bus' ? 0.45 : 1.3);
      c.health -= res.impact * 4;
      const share = clamp((2 * c.mass) / (c.mass + player.mass), 0.5, 1.6);
      hitPlayer(res.impact * share, res.x, res.z, res.nx, res.nz);
    }
  }
  /* sürüşən qəzalı maşın başqasına dəysə */
  for (const a of traffic) {
    if (a.state !== 'wreck' || Math.hypot(a.vx, a.vz) < 2) continue;
    for (const b of traffic) {
      if (a === b) continue;
      const res = collideVehicles(a, b);
      if (!res) continue;
      if (b.state !== 'wreck') { b.state = 'wreck'; b.wreckTime = 0; }
      if (res.impact > 3) {
        dentVehicle(a, a.body, res.impact, res.x, res.z, res.nx, res.nz, 1);
        dentVehicle(b, b.body, res.impact, res.x, res.z, -res.nx, -res.nz, 1);
      }
    }
  }

  const speed = Math.hypot(player.vx, player.vz);
  player.spin -= (player.vf * dt) / player.model.radius;
  if (player.slip > 3.5 && speed > 10 && !player.air) {
    for (const side of [-1, 1]) {
      if (rng() < dt * 30) { const p = carPoint(player, side * 0.9, 0.2, player.len * 0.33); emitSmoke(p[0], p[1], p[2], false, 1.2); }
    }
  }
  if (wet && speed > 14 && !player.air && rng() < dt * speed * 0.9) {
    const p = carPoint(player, rng() < 0.5 ? -0.9 : 0.9, 0.2, player.len * 0.5);
    emit({ pos: p, vel: [player.vx * 0.4 + rng() - 0.5, 1 + rng() * 1.5, player.vz * 0.4 + rng() - 0.5], color: [0.35, 0.4, 0.5], alpha: 0.2, size0: 0.15, size1: 0.9, life: 0.45 });
  }
  if (stats.boosting) {
    for (const side of [-0.45, 0.45]) {
      for (let i = 0; i < 3; i++) {
        emit({
          pos: carPoint(player, side, 0.45, player.len * 0.52 + rng() * 0.5),
          vel: [player.vx * 0.92, (rng() - 0.3) * 0.6, player.vz * 0.92],
          color: i ? [0.25, 1.3, 4.5] : [3.2, 1.2, 0.25], alpha: 0.75, size0: 0.02, size1: i ? 0.1 : 0.15,
          life: 0.07 + rng() * 0.06, add: true,
        });
      }
    }
  }
  if (mode === 'play' && stats.health < 45 && rng() < dt * (55 - stats.health) * 0.3) {
    const p = carPoint(player, 0, 0.9, -player.len * 0.36);
    emitSmoke(p[0], p[1], p[2], stats.health < 22);
  }
  for (const c of traffic) {
    if (c.state === 'wreck' && c.health < 75 && rng() < dt * 5) {
      const p = carPoint(c, 0, 1, -c.len * 0.35);
      emitSmoke(p[0], p[1], p[2], c.health < 30);
    }
    c.body.flush();
  }
  player.body.flush();

  if (mode !== 'play') return;
  stats.distance += speed * dt;
  stats.top = Math.max(stats.top, speed * 3.6);
  stats.score += speed * dt * (stats.boosting ? 0.6 : 0.3);
  stats.hitCooldown -= dt;
  stats.hitFx = Math.max(0, stats.hitFx - dt * 1.6);
  stats.comboTime -= dt;
  if (stats.comboTime <= 0) stats.combo = 0;

  /* drift xalı */
  if (player.slip > 4 && speed > 12 && !player.air) {
    stats.drift += player.slip * dt * 14;
    stats.driftTime = 0.5;
  } else if (stats.drift > 0) {
    stats.driftTime -= dt;
    if (stats.driftTime <= 0) {
      if (stats.drift > 40) {
        const n = Math.round(stats.drift);
        stats.score += n;
        stats.nitro = Math.min(100, stats.nitro + n / 30);
        popup(t('driftScore', { n }), 'cyan');
      }
      stats.drift = 0;
    }
  }

  /* yaxından keçmə */
  const [fx, fz] = forwardOf(player.yaw);
  for (const c of traffic) {
    const dx = c.x - player.x, dz = c.z - player.z;
    const ahead = dx * fx + dz * fz;
    const side = Math.abs(-dx * fz + dz * fx);
    if (c.rel > 0 && ahead <= 0 && ahead > -8 && c.state !== 'wreck' && c.state !== 'park' &&
      side < (c.wid + player.wid) / 2 + 1.3 && speed > 22) {
      stats.combo = Math.min(10, stats.combo + 1);
      stats.comboTime = 4;
      const points = 100 * stats.combo;
      stats.score += points;
      stats.nitro = Math.min(100, stats.nitro + 9);
      popup(t('nearMiss', { n: points }) + (stats.combo > 1 ? ` ×${stats.combo}` : ''), 'orange');
      audio.whoosh();
    }
    c.rel = ahead;
  }
}

function step(dt) {
  if (mode === 'pause' || mode === 'loading') return;
  time += dt;
  if (settings.time === 'cycle') hours = (hours + dt * 0.11) % 24;
  if (Race.active) {
    raceStep(dt);
    updateFlying(dt, player.x, player.z);
    updateParticles(dt);
    return;
  }
  updateTraffic(dt, time, player);
  updatePlayer(dt);
  updateFlying(dt, player.x, player.z);
  updateBonuses(dt);
  updateParticles(dt);
  pruneClock -= dt;
  if (pruneClock <= 0) {
    pruneClock = 0.5;
    pruneTraffic(renderer.gl, models, player, TRAFFIC_COUNT[settings.traffic]);
  }
}

/* ---------- Yarış rejimi ---------- */
function raceDamage(amount) {
  if (mode !== 'play') return;
  const amt = amount * [0.6, 1, 1.25][settings.traffic] * (120 / (spec().tough + 10));
  stats.health = Math.max(0, stats.health - amt);
  stats.hitFx = Math.min(1, stats.hitFx + amt / 40);
  if (stats.health <= 0) endGame();
}

function raceDriver(dt) {
  const p = player;
  if (mode !== 'play') {
    /* nümayiş: maşın özü gedir */
    const cruise = mode === 'menu' ? 17 : 0;
    p.v = damp(p.v, cruise, mode === 'menu' ? 1 : 1.4, dt);
    const blocked = (d) => traffic.some((c) => c.state !== 'wreck' && Math.abs(c.d - d) < 2.2 && c.s - p.s > -6 && c.s - p.s < 40);
    if (mode === 'menu') p.d = damp(p.d, blocked(1.8) ? 5.4 : 1.8, 1.6, dt);
    p.steer = 0; p.yawOff = damp(p.yawOff, 0, 3, dt); p.roll = 0; p.slip = 0;
    stats.boosting = false; stats.braking = false;
    stats.hitFx = Math.max(0, stats.hitFx - dt);
    p.spin -= (p.v * dt) / p.model.radius;
    Race.place(p, p.s + p.v * dt, p.d, p.yawOff);
    Race.sync(p);
    return;
  }
  const inp = readInput();
  const s = spec();
  const wet = settings.weather === 'rain';
  const boosting = inp.boost;
  const maxV = s.top * (boosting ? 1.25 : 0.95);
  let acc;
  if (inp.brake) acc = wet ? -26 : -34;
  else if (boosting) acc = s.accel * 1.75 * Math.max(0, 1 - Math.pow(p.v / maxV, 2));
  else if (inp.gas) acc = p.v > maxV ? -10 : s.accel * (1 - Math.pow(p.v / maxV, 2)) + 0.4;
  else acc = -2.2 - p.v * 0.05;
  p.v = clamp(p.v + acc * dt, 0, 120);
  stats.boosting = boosting;
  stats.braking = inp.brake && p.v > 0.5;
  stats.nitro = clamp(stats.nitro + (boosting ? -22 : 1.6) * dt, 0, 100);

  p.steer = damp(p.steer, inp.steer, inp.steer ? 9 : 14, dt);
  const agility = Math.min(11.5, 3 + p.v * 0.17) * smoothstep(0, 9, p.v) * (s.turn / 2.3);
  p.vd = damp(p.vd, p.steer * agility, wet ? 4.5 : 9, dt);
  const drift = -Track.ddx(p.s) * p.v * p.v * (wet ? 0.3 : 0.2);
  p.d += (p.vd + drift) * dt;

  /* çəpərə sürtünmə */
  const edge = 8.65 - p.wid / 2;
  if (Math.abs(p.d) > edge) {
    const side = Math.sign(p.d);
    const impact = Math.max(0, p.vd * side);
    p.d = edge * side;
    const rx = Math.cos(p.yaw), rz = Math.sin(p.yaw);
    const cx = p.x + rx * side * p.wid / 2, cz = p.z + rz * side * p.wid / 2;
    if (impact > 2.5) {
      dentVehicle(p, p.body, impact * 2, cx, cz, -rx * side, -rz * side, 1);
      raceDamage(impact * 0.9);
      audio.crash(clamp(impact / 14, 0.1, 0.6));
      p.v *= 1 - Math.min(0.14, impact * 0.012);
      p.vd = -side * impact * 0.35;
      cam.shake = Math.max(cam.shake, impact * 0.025);
    } else if (p.v > 8) p.vd = Math.min(0, p.vd * side) * side;
    if (p.v > 8) {
      p.v *= 1 - 0.16 * dt;
      if (rng() < dt * 24) { emitSparks(cx, p.y + 0.3, cz, 5); audio.scrape(); }
    }
  }

  p.slip = (stats.braking && p.v > 20) || Math.abs(p.vd - p.steer * agility) > 4 ? 4 : 0;
  if (p.slip && rng() < dt * 30) {
    for (const side of [-1, 1]) { const q = carPoint(p, side * 0.9, 0.2, p.len * 0.33); emitSmoke(q[0], q[1], q[2], false, 1.2); }
  }
  if (wet && p.v > 14 && rng() < dt * p.v * 0.9) {
    emit({ pos: carPoint(p, rng() < 0.5 ? -0.9 : 0.9, 0.2, p.len * 0.5), vel: [p.vx * 0.45 + rng() - 0.5, 1 + rng() * 1.5, p.vz * 0.45 + rng() - 0.5], color: [0.35, 0.4, 0.5], alpha: 0.2, size0: 0.15, size1: 0.9, life: 0.45 });
  }
  if (boosting) {
    for (const side of [-0.45, 0.45]) {
      for (let i = 0; i < 3; i++) {
        emit({
          pos: carPoint(p, side, 0.45, p.len * 0.52 + rng() * 0.5),
          vel: [p.vx * 0.93, (rng() - 0.3) * 0.6, p.vz * 0.93],
          color: i ? [0.25, 1.3, 4.5] : [3.2, 1.2, 0.25], alpha: 0.75, size0: 0.02, size1: i ? 0.1 : 0.15,
          life: 0.07 + rng() * 0.06, add: true,
        });
      }
    }
  }
  if (stats.health < 45 && rng() < dt * (55 - stats.health) * 0.3) {
    const q = carPoint(p, 0, 0.9, -p.len * 0.36);
    emitSmoke(q[0], q[1], q[2], stats.health < 22);
  }

  p.yawOff = damp(p.yawOff, Math.atan2(p.vd, Math.max(p.v, 14)) * 1.15, 12, dt);
  p.roll = damp(p.roll, p.steer * Math.min(p.v / 40, 1) * 0.045, 7, dt);
  p.spin -= (p.v * dt) / p.model.radius;
  Race.place(p, p.s + p.v * dt, p.d, p.yawOff);
  p.pitch += clamp(acc * 0.0011, -0.035, 0.022);
  Race.sync(p);

  const oncoming = p.d < -0.3 && p.v > 14;
  stats.oncoming = oncoming;
  stats.distance += p.v * dt;
  stats.top = Math.max(stats.top, p.v * 3.6);
  stats.score += p.v * dt * (oncoming ? 2 : 1) * (boosting ? 1.5 : 1);
  stats.comboTime -= dt;
  if (stats.comboTime <= 0) stats.combo = 0;
  stats.hitCooldown = Math.max(0, stats.hitCooldown - dt);
  stats.hitFx = Math.max(0, stats.hitFx - dt * 1.6);
  raceCollisions();
}

function raceCollisions() {
  const me = player;
  for (const c of traffic) {
    const ds = c.s - me.s, dd = c.d - me.d;
    const overS = (me.len + c.len) / 2 - 0.25;
    const overD = (me.wid + c.wid) / 2 - 0.12;
    if (Math.abs(ds) < overS && Math.abs(dd) < overD && stats.hitCooldown <= 0 && mode === 'play') {
      const rel = Math.abs(me.v - c.v);
      const side = dd >= 0 ? 1 : -1;
      const heavy = c.big;
      const x = (me.x + c.x) / 2, z = (me.z + c.z) / 2;
      const l = Math.hypot(me.x - c.x, me.z - c.z) || 1;
      const nx = (me.x - c.x) / l, nz = (me.z - c.z) / l;
      dentVehicle(me, me.body, rel * 0.6 + 6, x, z, nx, nz, 130 / spec().tough + 0.25);
      dentVehicle(c, c.body, rel * 0.6 + 6, x, z, -nx, -nz, heavy ? 0.45 : 1.3);
      c.state = 'wreck';
      c.wreckTime = 0;
      c.health -= rel * 2;
      c.vLat = side * (3 + rel * 0.13) * (heavy ? 0.35 : 1);
      c.turnRate = -side * (1.2 + rng() * 2.4) * (heavy ? 0.15 : 1) * Math.min(1, rel / 25) * c.dir;
      if (c.dir > 0) c.v = Math.max(c.v, me.v * (heavy ? 0.6 : 0.85));
      else c.v *= 0.45;
      me.v = c.dir > 0 ? Math.max(8, me.v * (heavy ? 0.45 : 0.62)) : me.v * 0.25;
      me.vd = -side * (4 + rel * 0.08);
      stats.hitCooldown = 1.3;
      stats.combo = 0;
      stats.crashes++;
      cam.shake = Math.min(0.9, 0.2 + rel / 80);
      emitSparks(x, me.y + 0.6, z, 45);
      for (let i = 0; i < 9; i++) emitSmoke(x, me.y + 0.8, z, false);
      for (let i = 0; i < Math.min(8, rel / 5); i++) spawnDebris(x, me.y + 0.8, z, me.vx * 0.6, me.vz * 0.6, COLORS[settings.color].rgb);
      audio.crash(clamp(rel / 60, 0.25, 1));
      raceDamage(clamp(rel * 0.55, 7, 48));
    } else if (c.rel > 0 && ds <= 0 && ds > -12 && c.state !== 'wreck' && Math.abs(dd) < overD + 1.7 && me.v > 27 && mode === 'play') {
      stats.combo = Math.min(10, stats.combo + 1);
      stats.comboTime = 4;
      const points = 100 * stats.combo * (c.dir < 0 ? 2 : 1);
      stats.score += points;
      stats.nitro = Math.min(100, stats.nitro + 12);
      popup(t('nearMiss', { n: points }) + (stats.combo > 1 ? ` ×${stats.combo}` : ''), 'orange');
      audio.whoosh();
    }
    c.rel = ds;
  }
}

function raceStep(dt) {
  Race.updateTraffic(dt, player);
  raceDriver(dt);
  Race.rebase(player);
  Race.updatePickups(player);
  pickups = pickups.filter((p) => p.s > player.s - 20);
  if (mode === 'play') collectPickups();
  for (const c of traffic) {
    if (c.state === 'wreck' && Math.abs(c.v) > 2 && rng() < dt * 14) emitSmoke(c.x, c.y + 0.8, c.z, false);
    c.body.flush();
  }
  player.body.flush();
}

/* ---------- İşıq və hava ---------- */
const SKY_KEYS = [
  { e: -0.2, zen: [0.003, 0.007, 0.024], hor: [0.02, 0.036, 0.085], glow: [0.02, 0.03, 0.07], sun: [0, 0, 0], sky: [0.045, 0.065, 0.125], gnd: [0.022, 0.02, 0.026], fog: 0.0017, exp: 1.3 },
  { e: -0.05, zen: [0.022, 0.04, 0.14], hor: [0.3, 0.11, 0.14], glow: [0.7, 0.2, 0.09], sun: [0.5, 0.18, 0.1], sky: [0.12, 0.11, 0.21], gnd: [0.05, 0.035, 0.042], fog: 0.0016, exp: 1.18 },
  { e: 0.09, zen: [0.075, 0.14, 0.38], hor: [0.86, 0.38, 0.17], glow: [1.2, 0.44, 0.12], sun: [3.3, 1.75, 0.76], sky: [0.34, 0.33, 0.5], gnd: [0.17, 0.11, 0.085], fog: 0.0013, exp: 1.02 },
  { e: 0.4, zen: [0.055, 0.2, 0.58], hor: [0.46, 0.64, 0.86], glow: [0.55, 0.46, 0.32], sun: [3.0, 2.8, 2.45], sky: [0.38, 0.48, 0.7], gnd: [0.2, 0.18, 0.14], fog: 0.001, exp: 0.92 },
];

function environment() {
  const e = Math.sin(((hours - 6) / 24) * Math.PI * 2) * 0.75;
  let i = 0;
  while (i < SKY_KEYS.length - 2 && e > SKY_KEYS[i + 1].e) i++;
  const a = SKY_KEYS[i], b = SKY_KEYS[i + 1];
  const u = clamp((e - a.e) / (b.e - a.e), 0, 1);
  const env = {};
  for (const key of ['zen', 'hor', 'glow', 'sun', 'sky', 'gnd']) env[key] = V.lerp(a[key], b[key], u);
  env.fog = lerp(a.fog, b.fog, u);
  env.exposure = lerp(a.exp, b.exp, u);
  env.night = smoothstep(0.13, -0.05, e);
  const flat = Math.sqrt(1 - e * e);
  env.sunDir = [0.8 * flat, e, -0.6 * flat];
  env.moonDir = V.norm([0.36, 0.42, -0.83]);
  if (e > 0.005) {
    env.lightDir = V.norm([env.sunDir[0], Math.max(e, 0.16), env.sunDir[2]]);
    env.light = V.mul(env.sun, smoothstep(0.005, 0.07, e));
  } else {
    env.lightDir = env.moonDir;
    env.light = V.mul([0.14, 0.2, 0.36], smoothstep(0.005, -0.08, e));
  }
  env.wet = settings.weather === 'rain' ? 1 : 0;
  if (env.wet) {
    const grey = (c, k) => {
      const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15;
      return V.mul(V.lerp(c, [l * 0.92, l, l * 1.12], 0.75), k);
    };
    env.zen = grey(env.zen, 0.75);
    env.hor = grey(env.hor, 0.62);
    env.glow = grey(env.glow, 0.18);
    env.light = grey(env.light, 0.28);
    env.sky = grey(env.sky, 1);
    env.fog *= 2.2;
    env.exposure *= 1 + env.night * 0.3;
  }
  env.lights = Math.max(env.night, env.wet * 0.55);
  return env;
}

/* ---------- Kamera ---------- */
function basisFrom(yaw, pitch, roll) {
  const c = Math.cos(pitch);
  const f = [Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c];
  let right = [Math.cos(yaw), 0, Math.sin(yaw)];
  let up = V.cross(right, f);
  if (roll) {
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const r2 = V.add(V.mul(right, cr), V.mul(up, sr));
    up = V.add(V.mul(up, cr), V.mul(right, -sr));
    right = r2;
  }
  return { f, right, up };
}

const camHits = [];
function insideBuilding(x, y, z) {
  hashQuery(scenery.colliders, x, z, 0.6, camHits);
  return camHits.some((c) => c.box && x > c.x0 - 0.5 && x < c.x1 + 0.5 && z > c.z0 - 0.5 && z < c.z1 + 0.5 && y < c.top + 0.5);
}

function updateCamera(dt) {
  const speed = Math.hypot(player.vx, player.vz);
  const speedF = Math.min(1, speed / 80);
  const aspect = renderer.width / renderer.height;
  let fov = 1.0 + speedF * 0.22 + (stats.boosting ? 0.13 : 0);
  if (aspect < 1) fov = Math.max(fov, 2 * Math.atan(Math.tan(0.56) / aspect));
  const base = [player.x, player.y + player.curb, player.z];
  let eye, look;

  if (mode === 'menu' || mode === 'over') {
    const a = player.yaw + Math.PI * 0.82 + Math.sin(time * 0.12) * 0.9;
    const r = aspect < 1 ? 11.5 : 8.6;
    eye = [base[0] + Math.sin(a) * r, base[1] + 2.2, base[2] - Math.cos(a) * r];
    look = V.add(base, [0, 0.9, 0]);
    fov = aspect < 1 ? 1.25 : 0.82;
  } else if (Race.active && cameraMode !== 1) {
    cam.d = damp(cam.d, player.d, 7, dt);
    cam.yaw = player.yaw;
    const long = Math.max(0, player.len - 4.5);
    const back = (cameraMode === 0 ? 6.6 + speedF * 0.6 : 12) + long;
    const height = (cameraMode === 0 ? 2.4 : 5) + (player.model.height - 1.3) * 0.6;
    eye = roadPoint(player.s - back, cam.d, height, Race.origin);
    look = roadPoint(player.s + 9, lerp(cam.d, player.d, 0.55), 0.85, Race.origin);
  } else {
    /* kamera drift zamanı hərəkət istiqamətinə baxır */
    let want = player.yaw;
    if (speed > 6 && player.vf > 0) want += angleDiff(player.yaw, Math.atan2(player.vx, -player.vz)) * 0.45;
    cam.yaw += angleDiff(cam.yaw, want) * (1 - Math.exp(-(player.air ? 2 : 6.5) * dt));
    const [fx, fz] = forwardOf(cam.yaw);
    if (cameraMode === 1) {
      const b = basisFrom(player.yaw, player.pitch, player.roll);
      const h = player.model.height;
      eye = V.add(base, V.add(V.mul(b.f, 0.55), V.mul(b.up, h * 0.93)));
      look = V.add(eye, V.add(V.mul(b.f, 10), V.mul(b.up, -0.85)));
      fov += 0.06;
    } else {
      const long = Math.max(0, player.len - 4.5);
      const back = (cameraMode === 0 ? 6.8 + speedF * 0.8 : 13) + long;
      const height = (cameraMode === 0 ? 2.5 : 6.4) + (player.model.height - 1.3) * 0.6;
      eye = [base[0] - fx * back, base[1] + height, base[2] - fz * back];
      eye[1] = Math.max(eye[1], groundHeight(eye[0], eye[2]) + 1.1);
      look = [base[0] + fx * 6, base[1] + 0.95, base[2] + fz * 6];
      /* kamera binanın içinə girməsin */
      let prev = look;
      for (let k = 1; k <= 10; k++) {
        const p = V.lerp(V.add(base, [0, 1.6, 0]), eye, k / 10);
        if (insideBuilding(p[0], p[1], p[2])) { eye = V.add(prev, [0, 0.9, 0]); break; }
        prev = p;
      }
    }
  }
  cam.shake = Math.max(0, cam.shake - dt * 1.4);
  const rough = mode === 'play' && !player.air ? Math.pow(speedF, 3) * 0.012 + (stats.boosting ? 0.014 : 0) : 0;
  const amp = cam.shake * 0.4 + rough;
  cam.pos = V.add(eye, [(Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp]);
  cam.target = look;
  cam.fov = fov;
}

/* ---------- Çəkiliş ---------- */
function frustumPlanes(m) {
  const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const w = row(3);
  const out = [];
  for (let i = 0; i < 3; i++) {
    const r = row(i);
    for (const s of [1, -1]) {
      const p = [w[0] + s * r[0], w[1] + s * r[1], w[2] + s * r[2], w[3] + s * r[3]];
      const l = Math.hypot(p[0], p[1], p[2]);
      out.push(p.map((v) => v / l));
    }
  }
  return out;
}
const visible = (planes, x, y, z, r) => planes.every((p) => p[0] * x + p[1] * y + p[2] * z + p[3] > -r);

function carMatrices(v) {
  const b = basisFrom(v.yaw, v.pitch, 0);
  const pos = [v.x, v.y + v.curb + 0.07, v.z];
  const base = M4.fromBasis(b.right, b.up, b.f, pos);
  return { base, body: M4.multiply(base, M4.rotationZ(-v.roll)) };
}

const IDENTITY = M4.identity();

function drawVehicle(prog, v, color, brake, shadowOnly, detail) {
  const gl = renderer.gl;
  const { base, body } = carMatrices(v);
  gl.uniformMatrix4fv(prog.u.uModel, false, body);
  if (!shadowOnly) {
    gl.uniform3fv(prog.u.uPaint, color);
    gl.uniform1f(prog.u.uBrake, brake);
  }
  v.body.mesh.draw();
  if (!detail) return;
  const m = v.model;
  m.wheels.forEach(([x, z, front], k) => {
    const bend = v.body.wheelBend[k];
    let w = M4.multiply(base, M4.translation(x, m.radius, z));
    if (front) w = M4.multiply(w, M4.rotationY(-v.steer * 0.42));
    if (bend) w = M4.multiply(w, M4.rotationZ(Math.sign(x) * bend));
    w = M4.multiply(w, M4.rotationX(v.spin));
    w = M4.multiply(w, M4.scaling(m.radius, m.radius, m.radius));
    gl.uniformMatrix4fv(prog.u.uModel, false, w);
    wheelMesh.draw();
  });
}

function propMatrix(p) {
  let m = M4.multiply(M4.translation(p.x, p.y, p.z), M4.rotationY(p.yaw));
  if (p.rx) m = M4.multiply(m, M4.rotationX(p.rx));
  if (p.rz) m = M4.multiply(m, M4.rotationZ(p.rz));
  return m;
}

const lampList = [];
function nearestLamps() {
  hashQuery(scenery.propHash, player.x, player.z, 62, lampList);
  const lamps = lampList.filter((p) => p.type === 'lamp' && p.standing)
    .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));
  const out = new Float32Array(24).fill(-9999);
  lamps.slice(0, 8).forEach((p, i) => {
    out.set([p.x - Math.sin(p.yaw) * 2.1, p.y + 3.3, p.z - Math.cos(p.yaw) * 2.1], i * 3);
  });
  return out;
}

function render(dt) {
  const gl = renderer.gl;
  /* ölçü kadrdan əvvəl dəyişir ki, ekran qara yanıb sönməsin */
  renderer.resize(resizePending);
  resizePending = false;
  const env = environment();
  updateCamera(dt);

  const aspect = renderer.width / renderer.height;
  const proj = M4.perspective(cam.fov, aspect, 0.3, 2600);
  if (mode === 'menu' || mode === 'over') {
    if (aspect > 1.15) proj[8] = -0.38; else proj[9] = -0.4;
  }
  const view = M4.lookAt(cam.pos, cam.target, [0, 1, 0]);
  const viewProj = M4.multiply(proj, view);
  const planes = frustumPlanes(viewProj);

  const [fx, fz] = forwardOf(player.yaw);
  const center = [player.x + fx * 18, player.y, player.z + fz * 18];
  const lightView = M4.lookAt(V.add(center, V.mul(env.lightDir, 130)), center, [0, 1, 0]);
  const lightVP = M4.multiply(M4.ortho(-52, 52, -52, 52, 1, 280), lightView);
  const texel = 2 / renderer.shadowSize;
  lightVP[12] += Math.round(lightVP[12] / texel) * texel - lightVP[12];
  lightVP[13] += Math.round(lightVP[13] / texel) * texel - lightVP[13];

  const color = COLORS[settings.color].rgb;
  const around = (o, r) => Math.hypot(o.x - center[0], o.z - center[2]) < r;
  const race = Race.active;
  const allProps = race ? [] : scenery.props.filter((p) => p.standing && Math.abs(p.x - player.x) < 230 && Math.abs(p.z - player.z) < 230);

  renderer.beginShadow();
  const sp = renderer.use('shadow', { uLightVP: lightVP });
  gl.uniformMatrix4fv(sp.u.uModel, false, IDENTITY);
  if (race) {
    for (const c of Race.chunks.values()) {
      if (c.s0 + CHUNK < player.s - 40 || c.s0 > player.s + 90) continue;
      gl.uniformMatrix4fv(sp.u.uModel, false, M4.translation(0, 0, -(c.s0 - Race.origin)));
      c.mesh.draw();
    }
  } else {
    for (const tile of scenery.tiles) {
      if (Math.hypot(tile.center[0] - center[0], tile.center[2] - center[2]) < tile.radius + 70) tile.mesh.draw();
    }
  }
  drawVehicle(sp, player, color, 0, true, true);
  for (const c of traffic) if (around(c, 65)) drawVehicle(sp, c, c.color, 0, true, true);
  for (const p of [...allProps, ...flying]) {
    if (!around(p, 55)) continue;
    gl.uniformMatrix4fv(sp.u.uModel, false, propMatrix(p));
    propMeshes[p.type].draw();
  }

  const headDir = V.norm([fx, -0.09 + player.pitch, fz]);
  const headPos = [player.x + fx * player.len * 0.5, player.y + player.curb + 0.8, player.z + fz * player.len * 0.5];

  renderer.beginScene();
  const skyVals = { uSunDir: env.sunDir, uZenith: env.zen, uHorizon: env.hor, uGlow: env.glow };
  const prog = renderer.use('scene', Object.assign({
    uViewProj: viewProj, uLightVP: lightVP, uCamPos: cam.pos, uLightDir: env.lightDir, uLightCol: env.light,
    uSkyAmb: env.sky, uGroundAmb: env.gnd, uLamp: race ? raceLamps() : nearestLamps(), uHeadPos: headPos, uHeadDir: headDir,
    uNight: env.night, uLights: env.lights, uWet: env.wet, uTime: time, uFog: env.fog,
    uPaint: [1, 1, 1], uBrake: 0, uModel: IDENTITY,
  }, skyVals));
  gl.uniform1i(prog.u.uShadowMap, 0);

  if (race) {
    for (const c of Race.chunks.values()) {
      if (c.s0 + CHUNK < player.s - 75) continue;
      gl.uniformMatrix4fv(prog.u.uModel, false, M4.translation(0, 0, -(c.s0 - Race.origin)));
      c.mesh.draw();
    }
  } else {
    for (const tile of scenery.tiles) {
      const d = Math.hypot(tile.center[0] - cam.pos[0], tile.center[2] - cam.pos[2]);
      if (d - tile.radius < 850 && visible(planes, ...tile.center, tile.radius)) tile.mesh.draw();
    }
  }
  if (!(cameraMode === 1 && mode === 'play' && player.model.height < 1)) drawVehicle(prog, player, color, stats.braking ? 1 : 0, false, true);
  for (const c of traffic) {
    const d = Math.hypot(c.x - cam.pos[0], c.z - cam.pos[2]);
    if (d > 420 || !visible(planes, c.x, c.y + 1, c.z, 7)) continue;
    drawVehicle(prog, c, c.color, c.state === 'wreck' || c.v < 1 ? 1 : 0, false, d < 150);
  }
  for (const p of allProps) {
    if (!visible(planes, p.x, p.y, p.z, 5)) continue;
    gl.uniformMatrix4fv(prog.u.uModel, false, propMatrix(p));
    propMeshes[p.type].draw();
  }
  for (const p of flying) {
    gl.uniformMatrix4fv(prog.u.uModel, false, propMatrix(p));
    if (p.color) gl.uniform3fv(prog.u.uPaint, p.color);
    propMeshes[p.type].draw();
  }
  for (const p of pickups) {
    if (!visible(planes, p.x, groundHeight(p.x, p.z) + 1, p.z, 2)) continue;
    const y = groundHeight(p.x, p.z) + 1.1 + Math.sin(time * 3 + p.x) * 0.15;
    gl.uniformMatrix4fv(prog.u.uModel, false, M4.multiply(M4.translation(p.x, y, p.z), M4.rotationY(time * 2.4)));
    pickupMeshes[p.kind].draw();
  }
  if (target && mode === 'play') {
    const m = M4.multiply(M4.translation(target.x, groundHeight(target.x, target.z), target.z), M4.rotationY(time * 0.9));
    gl.uniformMatrix4fv(prog.u.uModel, false, m);
    pickupMeshes.target.draw();
  }
  if (!race) {
    /* fırlanan çarx */
    gl.uniformMatrix4fv(prog.u.uModel, false, M4.multiply(M4.multiply(M4.translation(440, 30, -120), M4.rotationY(Math.PI / 2)), M4.rotationZ(time * 0.08)));
    rideMesh.draw();
  }

  renderer.drawSea(Object.assign({
    uViewProj: viewProj, uCamPos: cam.pos, uLightDir: env.lightDir, uLightCol: env.light,
    uTime: time, uTravel: race ? Race.origin % 6000 : 0, uFog: env.fog, uWet: env.wet,
    uShift: race ? RACE_SEA_SHIFT : [0, 0, 0],
  }, skyVals));
  renderer.drawSky(Object.assign({
    uInvViewProj: M4.invert(viewProj), uCamPos: cam.pos, uMoonDir: env.moonDir, uLightCol: env.light,
    uNight: env.night, uTime: time, uCloud: env.wet ? 0.95 : 0.12, uTravel: 0,
  }, skyVals));

  renderer.drawParticles(particles, viewProj, [view[0], view[4], view[8]], [view[1], view[5], view[9]]);
  const speed = Math.hypot(player.vx, player.vz);
  if (env.wet) {
    renderer.drawRain({
      uViewProj: viewProj, uCamPos: cam.pos, uTime: time % 600, uSpeed: speed * 0.6,
      uRainCol: V.add(V.mul(env.hor, 0.9), [0.25, 0.3, 0.4]),
    });
  }
  const playing = mode === 'play';
  renderer.finish({
    uSpeedFx: playing ? smoothstep(32, 85, speed) + (stats.boosting ? 0.45 : 0) : 0,
    uNitroFx: playing && stats.boosting ? 1 : 0,
    uHitFx: playing ? stats.hitFx : 0,
    uTime: time % 10,
    uExposure: env.exposure,
  });
}

function raceLamps() {
  const out = new Float32Array(24);
  const first = Math.floor((player.s - 40 - 17) / LAMP_GAP);
  for (let i = 0; i < 8; i++) {
    const { s, side } = lampInfo(first + i);
    out.set(roadPoint(s, side * 6.9, 7.2, Race.origin), i * 3);
  }
  return out;
}

/* ---------- HUD ---------- */
const dial = $('dial'), dctx = dial.getContext('2d');
const mapCanvas = $('minimap'), mctx = mapCanvas.getContext('2d');
const MAP_SCALE = 0.6, MAP_X = -860, MAP_Z = -880;
let mapImage = null;

function sizeCanvas(c, size) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  if (c.width !== size * ratio) c.width = c.height = size * ratio;
  const ctx = c.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, size, size);
}

function paintMap() {
  mapImage = document.createElement('canvas');
  mapImage.width = 1500 * MAP_SCALE;
  mapImage.height = 1760 * MAP_SCALE;
  const g = mapImage.getContext('2d');
  g.scale(MAP_SCALE, MAP_SCALE);
  g.translate(-MAP_X, -MAP_Z);
  g.fillStyle = '#1c2c24';
  g.fillRect(MAP_X, MAP_Z, 1500, 1760);
  g.fillStyle = '#12486a';
  g.fillRect(565, MAP_Z, 200, 1760);
  g.fillStyle = '#3a4152';
  g.fillRect(-367, -367, 734, 734);
  g.fillStyle = '#23402a';
  g.fillRect(11, -229, 98, 98);
  g.fillStyle = '#4a5064';
  g.fillRect(STUNT.x0, STUNT.z0, STUNT.x1 - STUNT.x0, STUNT.z1 - STUNT.z0);
  g.strokeStyle = '#c3cbdd';
  g.lineCap = 'round';
  for (const e of EDGES) {
    g.lineWidth = e.hw * 1.6;
    g.beginPath();
    e.pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.stroke();
  }
}

function drawMinimap() {
  const size = 180, c = size / 2, zoom = 0.62;
  sizeCanvas(mapCanvas, size);
  mctx.save();
  mctx.beginPath();
  mctx.arc(c, c, c - 3, 0, Math.PI * 2);
  mctx.fillStyle = 'rgba(8,12,24,0.8)';
  mctx.fill();
  mctx.clip();
  mctx.translate(c, c);
  mctx.rotate(-cam.yaw);
  mctx.scale(zoom, zoom);
  mctx.translate(-player.x, -player.z);
  mctx.globalAlpha = 0.9;
  mctx.drawImage(mapImage, MAP_X, MAP_Z, mapImage.width / MAP_SCALE, mapImage.height / MAP_SCALE);
  mctx.globalAlpha = 1;
  const dot = (x, z, r, color) => { mctx.fillStyle = color; mctx.beginPath(); mctx.arc(x, z, r / zoom, 0, Math.PI * 2); mctx.fill(); };
  for (const car of traffic) if (car.state !== 'park') dot(car.x, car.z, 2.4, '#ff6b6b');
  for (const p of pickups) dot(p.x, p.z, 2.6, p.kind === 'nitro' ? '#3de0ff' : '#52e08a');
  if (target) {
    const dx = target.x - player.x, dz = target.z - player.z, d = Math.hypot(dx, dz);
    const max = (c - 12) / zoom;
    const k = d > max ? max / d : 1;
    dot(player.x + dx * k, player.z + dz * k, 7, '#ff8a3d');
    dot(player.x + dx * k, player.z + dz * k, 3, '#fff');
  }
  mctx.restore();
  mctx.save();
  mctx.translate(c, c);
  mctx.rotate(angleDiff(cam.yaw, player.yaw));
  mctx.fillStyle = '#fff';
  mctx.strokeStyle = '#000';
  mctx.lineWidth = 1.5;
  mctx.beginPath();
  mctx.moveTo(0, -9); mctx.lineTo(6.5, 7); mctx.lineTo(0, 3.5); mctx.lineTo(-6.5, 7);
  mctx.closePath();
  mctx.fill();
  mctx.stroke();
  mctx.restore();
  mctx.strokeStyle = 'rgba(255,255,255,0.3)';
  mctx.lineWidth = 2;
  mctx.beginPath();
  mctx.arc(c, c, c - 3, 0, Math.PI * 2);
  mctx.stroke();
}

function drawDial() {
  sizeCanvas(dial, 200);
  const speed = Math.hypot(player.vx, player.vz);
  const kmh = speed * 3.6;
  const a0 = Math.PI * 0.75, span = Math.PI * 1.5;
  dctx.fillStyle = 'rgba(8,12,24,0.55)';
  dctx.beginPath(); dctx.arc(100, 100, 94, 0, Math.PI * 2); dctx.fill();
  dctx.lineCap = 'round';
  dctx.lineWidth = 9;
  dctx.strokeStyle = 'rgba(255,255,255,0.12)';
  dctx.beginPath(); dctx.arc(100, 100, 80, a0, a0 + span); dctx.stroke();
  dctx.strokeStyle = stats.boosting ? '#3de0ff' : '#ff8a3d';
  if (kmh > 1) { dctx.beginPath(); dctx.arc(100, 100, 80, a0, a0 + span * Math.min(kmh / 420, 1)); dctx.stroke(); }
  dctx.lineWidth = 2;
  dctx.strokeStyle = 'rgba(255,255,255,0.45)';
  for (let i = 0; i <= 14; i++) {
    const a = a0 + (span * i) / 14;
    dctx.beginPath();
    dctx.moveTo(100 + Math.cos(a) * 66, 100 + Math.sin(a) * 66);
    dctx.lineTo(100 + Math.cos(a) * 71, 100 + Math.sin(a) * 71);
    dctx.stroke();
  }
  dctx.fillStyle = '#fff';
  dctx.textAlign = 'center';
  dctx.font = "800 46px 'Exo 2', system-ui, sans-serif";
  dctx.fillText(Math.round(kmh), 100, 110);
  dctx.font = "600 13px 'Exo 2', system-ui, sans-serif";
  dctx.fillStyle = 'rgba(255,255,255,0.65)';
  dctx.fillText(t('unit'), 100, 130);
  let gear = 0;
  for (const limit of [0.5, 12, 23, 35, 47, 60]) if (speed > limit) gear++;
  dctx.font = "800 18px 'Exo 2', system-ui, sans-serif";
  dctx.fillStyle = '#ff8a3d';
  dctx.fillText((player.vf || 0) < -0.5 ? 'R' : gear || 'N', 100, 170);
}

let hudClock = 0;
function updateHud(dt) {
  hudClock -= dt;
  if (hudClock > 0) return;
  hudClock = 0.045;
  $('score').textContent = Math.floor(stats.score).toLocaleString('de-DE');
  $('dist').textContent = (stats.distance / 1000).toFixed(2) + ' km';
  $('hp-bar').style.width = stats.health + '%';
  $('hp-bar').classList.toggle('low', stats.health < 35);
  $('nitro-bar').style.width = stats.nitro + '%';
  $('targetinfo').textContent = target ? `◆ ${t('target')}: ${Math.round(Math.hypot(target.x - player.x, target.z - player.z))} m` : '';
  $('driftinfo').textContent = stats.drift > 25 ? `${t('drift')} ${Math.round(stats.drift)}` : '';
  if (Race.active) $('driftinfo').textContent = stats.oncoming ? t('oncoming') : '';
  drawDial();
  if (!Race.active) drawMinimap();
}

let popupTimer = 0;
function popup(text, tone) {
  const el = $('popup');
  el.textContent = text;
  el.className = 'show ' + tone;
  clearTimeout(popupTimer);
  popupTimer = setTimeout(() => (el.className = tone), 1200);
}

/* ---------- Menyu və rejimlər ---------- */
function setMode(next) {
  mode = next;
  $('menu').hidden = next !== 'menu';
  $('pause').hidden = next !== 'pause';
  $('over').hidden = next !== 'over';
  $('hud').hidden = next !== 'play' && next !== 'pause';
  if (next !== 'play') audio.horn(false);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

function startGame() {
  audio.start();
  stats = newStats();
  placePlayer();
  resetWorld();
  if (Race.active) { player.v = 14; Race.sync(player); }
  if (settings.time !== 'cycle') hours = HOURS[settings.time];
  setMode('play');
  popup(t(Race.active ? 'goRace' : 'go'), 'orange');
}

function endGame() {
  if (mode !== 'play') return;
  const score = Math.floor(stats.score);
  const isRecord = setRecord(score);
  setMode('over');
  audio.gameOver();
  $('over-score').textContent = score.toLocaleString('de-DE');
  $('over-record').textContent = isRecord ? t('newRecord') : `${t('record')}: ${record().toLocaleString('de-DE')}`;
  $('over-targets').parentElement.hidden = Race.active;
  $('over-dist').textContent = (stats.distance / 1000).toFixed(2) + ' km';
  $('over-top').textContent = Math.round(stats.top) + ' ' + t('unit');
  $('over-targets').textContent = stats.targets;
  $('over-crashes').textContent = stats.crashes;
  syncUi();
}

function repairAndContinue() {
  stats.health = 100;
  stats.nitro = 70;
  stats.hitFx = 0;
  player.body.repair();
  if (Race.active) {
    /* yaxınlıqdakı maşınları yığışdırıb yenidən yola çıxırıq */
    traffic = traffic.filter((c) => {
      const near = c.s > player.s - 30 && c.s < player.s + 70;
      if (near) c.body.dispose();
      return !near;
    });
    Object.assign(player, { v: 14, vd: 0, d: 1.8, yawOff: 0 });
    stats.hitCooldown = 1.5;
  } else backToRoad();
  setMode('play');
}

function toMenu() {
  setRecord(Math.floor(stats.score));
  stats = newStats();
  placePlayer();
  resetWorld();
  setMode('menu');
  syncUi();
}

function togglePause() {
  if (mode === 'play') setMode('pause');
  else if (mode === 'pause') { audio.start(); setMode('play'); }
}

function syncUi() {
  applyLanguage(settings.lang);
  document.querySelectorAll('[data-set]').forEach((btn) => {
    const [key, value] = btn.dataset.set.split(':');
    btn.setAttribute('aria-pressed', String(String(settings[key]) === value));
  });
  const race = settings.game === 'race';
  $('lead').textContent = t(race ? 'leadRace' : 'lead');
  document.querySelectorAll('[data-i18n="keys"]').forEach((el) => { el.textContent = t(race ? 'keysRace' : 'keys'); });
  $('best').textContent = record().toLocaleString('de-DE');
  $('minimap').hidden = race;
  $('b-road').hidden = race;
  $('t-drift').hidden = race;
  $('b-sound').setAttribute('aria-pressed', String(settings.sound));
  $('b-music').setAttribute('aria-pressed', String(settings.music));
  const s = spec();
  $('st-speed').style.width = (s.top / 90) * 100 + '%';
  $('st-strength').style.width = (s.tough / 210) * 100 + '%';
  $('st-handling').style.width = ((s.grip * s.turn) / (9.5 * 2.45)) * 100 + '%';
}

function buildUi() {
  GARAGE.forEach((g, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'car-' + i;
    b.textContent = g.name;
    b.dataset.set = 'car:' + i;
    $('cars').appendChild(b);
  });
  COLORS.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.id = 'color-' + i;
    b.style.background = c.css;
    b.setAttribute('aria-label', '#' + (i + 1));
    b.dataset.set = 'color:' + i;
    $('colors').appendChild(b);
  });
  document.querySelectorAll('[data-set]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [key, value] = btn.dataset.set.split(':');
      settings[key] = ['color', 'traffic', 'car'].includes(key) ? Number(value) : value;
      if (key === 'time' && value !== 'cycle') hours = HOURS[value];
      if (key === 'car') changeCar();
      if (key === 'traffic') {
        if (Race.active) Race.resetTraffic(player);
        else { clearTraffic(); spawnTraffic(renderer.gl, models, player, TRAFFIC_COUNT[settings.traffic], 35); }
      }
      if (key === 'game' && Race.active !== (value === 'race')) {
        clearTraffic();
        Race.active = value === 'race';
        stats = newStats();
        placePlayer();
        resetWorld();
      }
      syncUi();
      save();
    });
  });
  $('start').addEventListener('click', startGame);
  $('again').addEventListener('click', repairAndContinue);
  $('restart').addEventListener('click', startGame);
  $('resume').addEventListener('click', togglePause);
  $('to-menu').addEventListener('click', toMenu);
  $('to-menu2').addEventListener('click', toMenu);
  const tool = (id, fn) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); fn(); });
  tool('b-pause', togglePause);
  tool('b-cam', () => { cameraMode = (cameraMode + 1) % 3; });
  tool('b-road', () => { if (mode === 'play') backToRoad(); });
  tool('b-sound', () => { settings.sound = !settings.sound; audio.setSound(settings.sound); syncUi(); save(); });
  tool('b-music', () => { settings.music = !settings.music; audio.setMusic(settings.music); syncUi(); save(); });
  tool('b-full', () => {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => popup(t('noFull'), 'orange'));
    } catch (x) { popup(t('noFull'), 'orange'); }
  });
}

/* ---------- Əsas dövr ---------- */
let last = performance.now();
let frameSum = 0, frameCount = 0, resizePending = false;

function adaptQuality(raw) {
  frameSum += raw;
  frameCount++;
  if (frameSum < 2.5) return;
  const avg = frameSum / frameCount;
  frameSum = 0;
  frameCount = 0;
  if (avg > 0.03 && renderer.scale > 0.55) { renderer.scale -= 0.15; resizePending = true; }
  else if (avg > 0.036 && renderer.samples > 1) { renderer.samples = 1; resizePending = true; }
  else if (avg < 0.0175 && renderer.scale < 0.99) { renderer.scale = Math.min(1, renderer.scale + 0.1); resizePending = true; }
}

function frame(now) {
  const raw = Math.min(0.2, (now - last) / 1000);
  last = now;
  const dt = clamp(raw, 0.001, 1 / 20);
  if (Race.active) Race.updateChunks(renderer.gl, player.s, 2);
  /* zərbələr dəqiq olsun deyə fizika kiçik addımlarla hesablanır */
  const parts = Math.ceil(dt / (1 / 75));
  for (let i = 0; i < parts; i++) step(dt / parts);
  render(dt);
  if (mode === 'play') updateHud(dt);
  audio.horn(mode === 'play' && !!keys.KeyH);
  audio.update({
    speed: Math.hypot(player.vx, player.vz), gas: mode === 'play' && readInput().gas, nitro: stats.boosting,
    rain: settings.weather === 'rain' && mode !== 'pause', skid: player.slip > 3.5 ? 1 : 0, active: mode === 'play',
  });
  if (!document.hidden) adaptQuality(raw);
  requestAnimationFrame(frame);
}

function build(saved) {
  try {
    renderer = new Renderer(canvas);
    const gl = renderer.gl;
    models = {};
    for (const id in CAR_SPECS) models[id] = buildPassenger(CAR_SPECS[id]);
    models.truck = buildTruck();
    models.bus = buildBus();
    for (const id in models) models[id].mesh = new Mesh(gl, models[id].data);
    wheelMesh = new Mesh(gl, buildWheel());
    propMeshes = {};
    for (const type in PROP_TYPES) propMeshes[type] = new Mesh(gl, buildProp(type));
    pickupMeshes = {};
    for (const kind of ['nitro', 'repair', 'target']) pickupMeshes[kind] = new Mesh(gl, buildPickup(kind));
    rideMesh = new Mesh(gl, buildWheelRide());
    buildScenery(gl);
    paintMap();
  } catch (err) {
    $('loading').hidden = true;
    $('fail').hidden = false;
    $('fail-detail').textContent = err.message;
    throw err;
  }
  $('loading').hidden = true;
  const run = saved && saved.run;
  if (run) settings.game = run.game;
  Race.active = settings.game === 'race';
  stats = newStats();
  placePlayer();
  buildUi();
  if (run) {
    if (Race.active) Race.initPlayer(player, run.s, run.v);
    else setPlayer(run.x, run.z, run.yaw);
    Object.assign(stats, run.stats);
  }
  resetWorld();
  syncUi();
  setMode(run ? 'pause' : 'menu');
  if (isTouch) document.body.classList.add('touch');
  requestAnimationFrame((now) => { last = now; requestAnimationFrame(frame); });
}

function boot(saved) {
  applyLanguage(settings.lang);
  /* "yüklənir" yazısı görünsün, sonra şəhər qurulsun */
  requestAnimationFrame(() => setTimeout(() => build(saved), 30));
}

window.claude?.hot?.snapshot(() => ({
  run: player && (mode === 'play' || mode === 'pause')
    ? { game: settings.game, s: player.s, v: player.v, x: player.x, z: player.z, yaw: player.yaw, stats: { score: stats.score, health: stats.health, nitro: stats.nitro, distance: stats.distance, targets: stats.targets, crashes: stats.crashes, top: stats.top } }
    : null,
}));
if (window.claude?.hot?.ready) window.claude.hot.ready(boot);
else boot(window.claude?.hot?.data ?? {});
