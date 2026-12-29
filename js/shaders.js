/* Xəzər Sürəti — GLSL şeyderləri (işıq, kölgə, səma, dəniz, parıltı) */
'use strict';

const GLSL_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;

/* Səmanın rəngi: həm göydə, həm əks olunmalarda, həm də dumanda istifadə olunur */
const GLSL_SKY = `
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow;

vec3 skyBase(vec3 d) {
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.48));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uGlow * (pow(sd, 6.0) * 0.28 + pow(sd, 48.0) * 0.55) * (1.0 - h * 0.7);
  return col;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x),
             mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}

float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return s;
}
`;

const SHADERS = {};

/* ---------- Əsas səhnə ---------- */
SHADERS.sceneVS = GLSL_HEAD + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aMat;
layout(location = 4) in vec2 aUV;

uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat4 uLightVP;

out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out vec2 vUV;
out vec4 vShadow;
flat out int vMat;

void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(uModel) * aNormal;
  vColor = aColor;
  vUV = aUV;
  vMat = int(aMat + 0.5);
  vShadow = uLightVP * vec4(world.xyz + normalize(vNormal) * 0.06, 1.0);
  gl_Position = uViewProj * world;
}
`;

SHADERS.sceneFS = GLSL_HEAD + GLSL_SKY + `
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in vec2 vUV;
in vec4 vShadow;
flat in int vMat;

uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform vec3 uSkyAmb;
uniform vec3 uGroundAmb;
uniform vec3 uPaint;
uniform vec3 uLamp[8];
uniform vec3 uHeadPos;
uniform vec3 uHeadDir;
uniform float uNight;
uniform float uLights;
uniform float uWet;
uniform float uBrake;
uniform float uTime;
uniform float uFog;
uniform sampler2DShadow uShadowMap;

out vec4 outColor;

float shadowAt() {
  vec3 p = vShadow.xyz / vShadow.w * 0.5 + 0.5;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z >= 1.0) return 1.0;
  float texel = 1.0 / float(textureSize(uShadowMap, 0).x);
  float s = 0.0;
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
      s += texture(uShadowMap, vec3(p.xy + vec2(x, y) * texel * 1.2, p.z - 0.0007));
  float edge = smoothstep(0.38, 0.5, max(abs(p.x - 0.5), abs(p.y - 0.5)));
  return mix(s / 9.0, 1.0, edge);
}

/* GGX parıltısı — metal, boya, şüşə və yaş asfalt üçün */
float ggx(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(V + L);
  float a = max(rough * rough, 0.012);
  float a2 = a * a;
  float nh = max(dot(N, H), 0.0);
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159 * d * d);
  return min(D * 0.25, 40.0);
}

float line(float x, float center, float halfW) {
  float w = fwidth(x) * 0.9;
  return 1.0 - smoothstep(halfW - w, halfW + w, abs(x - center));
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 toCam = uCamPos - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;

  vec3 albedo = vColor;
  float rough = 0.85;
  float metal = 0.0;
  float reflect_ = 0.0;
  vec3 emissive = vec3(0.0);
  float translucent = 0.0;

  if (vMat == 0) {                       /* asfalt və yol xətləri; vColor = (yarım en, zolaq sayı) */
    float d = vUV.x, s = vUV.y;
    float hw = vColor.r, lanes = max(vColor.g, 1.0);
    float grain = vnoise(vWorld.xz * 9.0);
    float blotch = vnoise(vWorld.xz * 0.11);
    float fade = smoothstep(120.0, 20.0, dist);
    albedo = vec3(0.052, 0.054, 0.060) * (0.82 + 0.36 * mix(0.5, grain, fade) + 0.3 * (blotch - 0.5));
    if (hw > 0.5) {
      float ad = abs(d);
      float lw = (hw - 0.45) / lanes;
      float idx = floor(ad / lw + 0.5);
      float inLane = mod(ad, lw);
      float tracks = line(inLane, lw * 0.28, 0.3) + line(inLane, lw * 0.72, 0.3);
      albedo *= 1.0 - 0.15 * clamp(tracks, 0.0, 1.0);
      float dash = step(fract(s / 9.0), 0.42);
      float inner = (idx >= 1.0 && idx < lanes) ? line(ad, idx * lw, 0.08) * dash : 0.0;
      float white = max(inner, line(ad, hw - 0.45, 0.09));
      float yellow = line(ad, 0.17, 0.065);
      albedo = mix(albedo, vec3(0.72), white * (0.8 + 0.2 * grain));
      albedo = mix(albedo, vec3(0.85, 0.52, 0.04), yellow * (0.8 + 0.2 * grain));
    }
    rough = 0.78;
    float puddle = smoothstep(0.35, 0.72, fbm(vWorld.xz * vec2(0.11, 0.09)));
    rough = mix(rough, mix(0.28, 0.06, puddle), uWet);
    albedo *= mix(1.0, 0.55, uWet);
    reflect_ = mix(0.04, mix(0.25, 0.85, puddle), uWet);
    N = normalize(vec3(N.x + (grain - 0.5) * 0.08 * (1.0 - uWet), N.y, N.z));
  } else if (vMat == 1 || vMat == 6) {   /* torpaq, ot, qum */
    float n = vnoise(vWorld.xz * 0.9) * 0.6 + vnoise(vWorld.xz * 4.0) * 0.4;
    albedo *= mix(1.0, 0.65 + 0.7 * n, smoothstep(180.0, 30.0, dist));
    rough = 0.95;
    if (vMat == 6 && vWorld.y < 0.45) { albedo *= 0.55; rough = 0.25; reflect_ = 0.15; }
  } else if (vMat == 2) {                /* yarpaqlar */
    if (dot(N, V) < 0.0) N = -N;
    albedo *= 0.8 + 0.4 * vnoise(vWorld.xy * 3.0 + vWorld.z);
    translucent = 0.6;
  } else if (vMat == 3) {                /* metal dirək və çəpər */
    rough = 0.38; metal = 0.8; reflect_ = 0.35;
  } else if (vMat == 4) {                /* bina divarları və pəncərələr */
    vec2 cell = floor(vUV / vec2(2.6, 3.2));
    vec2 f = fract(vUV / vec2(2.6, 3.2));
    float win = step(0.16, f.x) * step(f.x, 0.84) * step(0.22, f.y) * step(f.y, 0.82);
    win *= step(1.0, cell.y) * step(abs(N.y), 0.5);
    if (win > 0.5) {
      float h = hash12(cell + floor(vColor.rg * 97.0));
      albedo = vec3(0.04, 0.07, 0.10);
      rough = 0.08; reflect_ = 0.7; metal = 0.3;
      vec3 warm = mix(vec3(1.0, 0.66, 0.30), vec3(0.62, 0.80, 1.0), step(0.86, fract(h * 7.3)));
      emissive = warm * step(0.56, h) * uNight * (0.5 + 1.2 * fract(h * 13.7));
    }
  } else if (vMat == 5) {                /* küçə lampası */
    emissive = vColor * (0.15 + 7.0 * uNight);
  } else if (vMat == 7) {                /* avtomobil boyası (vColor cızıqları göstərir) */
    albedo = uPaint * vColor;
    rough = 0.22; metal = 0.45; reflect_ = 0.55;
  } else if (vMat == 8) {                /* şüşə */
    albedo = vec3(0.012, 0.018, 0.028);
    rough = 0.04; metal = 0.2; reflect_ = 1.0;
  } else if (vMat == 9) {                /* rezin */
    rough = 0.9;
  } else if (vMat == 10) {               /* ön faralar */
    albedo = vec3(0.35); rough = 0.1;
    emissive = vec3(1.0, 0.94, 0.82) * (0.25 + 6.0 * uLights);
  } else if (vMat == 11) {               /* arxa işıqlar */
    albedo = vec3(0.09, 0.002, 0.002); rough = 0.2;
    emissive = vec3(1.0, 0.03, 0.02) * (0.3 + 1.8 * uLights + 4.0 * uBrake);
  } else if (vMat == 12) {               /* xrom */
    rough = 0.16; metal = 1.0; reflect_ = 0.8;
  } else if (vMat == 13) {               /* işıldayan bonus */
    emissive = vColor * (2.6 + 1.4 * sin(uTime * 6.0));
  } else if (vMat == 14) {               /* şüşə qüllə */
    vec2 cell = floor(vUV / vec2(1.9, 3.6));
    vec2 f = fract(vUV / vec2(1.9, 3.6));
    float frame = max(step(f.x, 0.045), step(f.y, 0.08)) * step(abs(N.y), 0.5);
    frame = mix(0.12, frame, smoothstep(420.0, 160.0, dist));
    float h = hash12(cell + floor(vColor.rg * 211.0));
    albedo = mix(vColor * (0.85 + 0.3 * h), vec3(0.3, 0.32, 0.34), frame);
    rough = mix(0.04, 0.4, frame); metal = 0.55; reflect_ = mix(0.95, 0.2, frame);
    N = normalize(N + vec3(h - 0.5, 0.0, fract(h * 9.1) - 0.5) * 0.035);
    vec3 warm = mix(vec3(1.0, 0.7, 0.36), vec3(0.6, 0.82, 1.0), step(0.7, fract(h * 7.3)));
    emissive = warm * step(0.62, h) * (1.0 - frame) * uNight * (0.35 + fract(h * 13.7));
  } else if (vMat == 15) {               /* vitrin */
    float u = fract(vUV.x / 3.0);
    float frame = max(step(u, 0.06), step(2.7, vUV.y));
    albedo = mix(vec3(0.05, 0.08, 0.1), vColor * 0.5, frame);
    rough = mix(0.05, 0.6, frame); reflect_ = mix(0.7, 0.05, frame); metal = 0.3 * (1.0 - frame);
    float inside = 0.55 + 0.45 * vnoise(vec2(vUV.x * 1.7, vUV.y * 2.3));
    emissive = vec3(1.0, 0.76, 0.46) * inside * (1.0 - frame) * (0.04 + 1.15 * uNight);
  } else if (vMat == 16) {               /* neon lövhə */
    emissive = vColor * (0.18 + 2.6 * uNight);
    albedo = vColor * 0.5;
  } else if (vMat == 17) {               /* işıqfor: vUV = (ox, rəng) */
    float tm = mod(uTime + vUV.x * 10.0, 20.0);
    float state = tm < 8.0 ? 0.0 : (tm < 10.0 ? 1.0 : 2.0);
    float on = 1.0 - step(0.5, abs(state - vUV.y));
    albedo = vColor * 0.08;
    emissive = vColor * on * 3.2;
  } else if (vMat == 18) {               /* çatlamış şüşə */
    float n = vnoise(vWorld.xy * 17.0 + vWorld.z * 11.0);
    float cracks = 1.0 - smoothstep(0.0, 0.07, abs(n - 0.5));
    albedo = mix(vec3(0.06, 0.08, 0.1), vec3(0.65, 0.7, 0.75), cracks);
    rough = mix(0.15, 0.7, cracks); reflect_ = 0.5; metal = 0.1;
  } else if (vMat == 19) {               /* səki plitələri */
    vec2 g = fract(vWorld.xz / 1.2);
    float seam = max(step(g.x, 0.04), step(g.y, 0.04)) * smoothstep(90.0, 30.0, dist);
    float h = hash12(floor(vWorld.xz / 1.2));
    albedo *= (0.88 + 0.22 * h) * (1.0 - 0.35 * seam);
    rough = mix(0.85, 0.3, uWet); reflect_ = 0.2 * uWet;
    albedo *= mix(1.0, 0.65, uWet);
  }

  float shadow = shadowAt();
  float nl = max(dot(N, uLightDir), 0.0);
  vec3 F0 = mix(vec3(0.04), albedo * 0.8 + 0.2, metal);

  vec3 color = albedo * (1.0 - metal * 0.55) * uLightCol * nl * shadow;
  color += F0 * uLightCol * ggx(N, V, uLightDir, rough) * nl * shadow;
  color += albedo * mix(uGroundAmb, uSkyAmb, N.y * 0.5 + 0.5);

  if (translucent > 0.0) {
    float back = pow(max(dot(-V, uLightDir), 0.0), 3.0);
    color += albedo * uLightCol * back * translucent * shadow;
  }

  if (reflect_ > 0.0) {
    vec3 R = reflect(-V, N);
    vec3 env = R.y > 0.0 ? skyBase(R) : mix(skyBase(vec3(R.x, 0.0, R.z)) * 0.35, uGroundAmb, clamp(-R.y * 4.0, 0.0, 1.0));
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
    color += env * mix(F0, vec3(1.0), fres) * reflect_ * (1.0 - rough * 0.7);
  }

  /* küçə lampalarının işığı */
  if (uNight > 0.01) {
    for (int i = 0; i < 8; i++) {
      vec3 Lv = uLamp[i] - vWorld;
      float d2 = dot(Lv, Lv);
      if (d2 > 1600.0) continue;
      vec3 L = Lv * inversesqrt(d2);
      float cone = smoothstep(0.15, 0.85, L.y);
      float att = cone * 34.0 / (14.0 + d2) * smoothstep(1600.0, 600.0, d2);
      vec3 lampCol = vec3(1.0, 0.68, 0.36) * uNight;
      color += albedo * lampCol * max(dot(N, L), 0.0) * att;
      color += F0 * lampCol * ggx(N, V, L, max(rough, 0.12)) * att * 0.5;
    }
  }

  /* bizim maşının faraları */
  if (uLights > 0.01) {
    vec3 Lv = uHeadPos - vWorld;
    float d = length(Lv);
    vec3 L = Lv / d;
    float spot = smoothstep(0.86, 0.985, dot(-L, uHeadDir));
    float att = spot * uLights * 430.0 / (60.0 + d * d) * smoothstep(110.0, 40.0, d);
    float wrap = max(dot(N, L), 0.0) * 0.8 + (vMat == 0 ? 0.16 : 0.04);
    color += (albedo * wrap + F0 * ggx(N, V, L, max(rough, 0.2)) * 0.15) * vec3(1.0, 0.93, 0.8) * att;
  }

  color += emissive;

  vec3 fogDir = normalize(vec3(-V.x, max(-V.y, 0.015), -V.z));
  float fog = 1.0 - exp(-pow(dist * uFog, 1.6));
  color = mix(color, skyBase(fogDir), clamp(fog, 0.0, 1.0));

  outColor = vec4(color, 1.0);
}
`;

/* ---------- Kölgə xəritəsi ---------- */
SHADERS.shadowVS = GLSL_HEAD + `
layout(location = 0) in vec3 aPos;
uniform mat4 uModel;
uniform mat4 uLightVP;
void main() { gl_Position = uLightVP * uModel * vec4(aPos, 1.0); }
`;
SHADERS.shadowFS = GLSL_HEAD + `
out vec4 outColor;
void main() { outColor = vec4(1.0); }
`;

/* ---------- Tam ekran üçbucağı ---------- */
SHADERS.quadVS = GLSL_HEAD + `
out vec2 vUV;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
}
`;

/* ---------- Səma: günəş, ay, ulduzlar, buludlar, uzaq dağlar ---------- */
SHADERS.skyFS = GLSL_HEAD + GLSL_SKY + `
in vec2 vUV;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform vec3 uMoonDir;
uniform vec3 uLightCol;
uniform float uNight;
uniform float uTime;
uniform float uCloud;
uniform float uTravel;
out vec4 outColor;

void main() {
  vec4 far = uInvViewProj * vec4(vUV * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(far.xyz / far.w - uCamPos);
  vec3 col = skyBase(d);

  float sd = dot(d, uSunDir);
  col += uGlow * smoothstep(0.99930, 0.99965, sd) * 14.0 * (1.0 - uCloud);

  if (uNight > 0.01 && d.y > 0.0) {
    vec2 sp = vec2(atan(d.x, -d.z) * 160.0, d.y * 260.0);
    vec2 cell = floor(sp);
    float h = hash12(cell);
    if (h > 0.985) {
      vec2 o = vec2(hash12(cell + 3.1), hash12(cell + 7.7)) * 0.6 + 0.2;
      float star = smoothstep(0.22, 0.0, length(fract(sp) - o));
      float tw = 0.7 + 0.3 * sin(uTime * 2.0 + h * 300.0);
      col += vec3(0.8, 0.85, 1.0) * star * tw * uNight * (1.0 - uCloud) * 1.6;
    }
    float md = dot(d, uMoonDir);
    float disk = smoothstep(0.99955, 0.99972, md);
    float crater = 0.75 + 0.35 * fbm(d.xy * 260.0);
    col += vec3(0.9, 0.93, 1.0) * disk * crater * 2.2 * smoothstep(0.4, 1.0, uNight) * (1.0 - uCloud);
    col += vec3(0.12, 0.16, 0.28) * pow(max(md, 0.0), 120.0) * uNight;
  }

  if (d.y > 0.01) {
    vec2 p = d.xz / (d.y + 0.12) * 1.3 + vec2(uTime * 0.008, uTravel * 0.0004);
    float n = fbm(p);
    float cover = smoothstep(mix(0.54, 0.28, uCloud), mix(0.86, 0.66, uCloud), n);
    cover *= smoothstep(0.01, 0.16, d.y);
    float n2 = fbm(p + uSunDir.xz * 0.18);
    float lit = clamp((n - n2) * 4.0 + 0.45, 0.0, 1.0);
    vec3 shade = mix(uZenith, uHorizon, 0.6) * (0.75 - 0.3 * uCloud);
    vec3 bright = uHorizon * 0.55 + uLightCol * 0.28 + uGlow * pow(max(sd, 0.0), 5.0) * 0.8;
    vec3 cloudCol = mix(shade, bright, lit * (1.0 - 0.7 * uCloud));
    col = mix(col, cloudCol, cover * 0.92);
  }

  /* sol tərəfdəki uzaq dağ silsilələri */
  float az = atan(d.x, -d.z);
  float side = smoothstep(0.25, -0.35, d.x);
  float drift = uTravel * 0.00006;
  float h1 = (fbm(vec2(az * 4.0 + drift, 3.0)) * 0.19 - 0.02) * side;
  float h2 = (fbm(vec2(az * 7.0 + drift * 2.5, 11.0)) * 0.11 - 0.012) * side;
  if (d.y < h1) col = mix(skyBase(vec3(d.x, 0.02, d.z)), uZenith * 0.55, 0.42);
  if (d.y < h2) col = mix(skyBase(vec3(d.x, 0.02, d.z)), uZenith * 0.25, 0.62);

  outColor = vec4(col, 1.0);
}
`;

/* ---------- Xəzər dənizi ---------- */
SHADERS.seaVS = GLSL_HEAD + `
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj;
uniform vec3 uShift;
out vec3 vWorld;
void main() {
  vec3 p = aPos + uShift;
  vWorld = p;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;
SHADERS.seaFS = GLSL_HEAD + GLSL_SKY + `
in vec3 vWorld;
uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform float uTime;
uniform float uTravel;
uniform float uFog;
uniform float uWet;
out vec4 outColor;

void main() {
  vec3 toCam = uCamPos - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 p = vec2(vWorld.x, vWorld.z - uTravel);

  vec2 grad = vec2(0.0);
  vec2 dirs[5] = vec2[](vec2(0.9, 0.43), vec2(0.6, -0.8), vec2(-0.3, 0.95), vec2(0.99, -0.12), vec2(0.2, 0.98));
  float freq = 0.11, amp = 0.55;
  for (int i = 0; i < 5; i++) {
    float phase = dot(dirs[i], p) * freq + uTime * sqrt(9.8 * freq) + float(i) * 1.7;
    grad += dirs[i] * cos(phase) * amp * freq;
    freq *= 1.85; amp *= 0.55;
  }
  float e = 0.3;
  vec2 q = p * 0.9 + vec2(uTime * 0.8, uTime * 0.5);
  float n0 = vnoise(q);
  grad += vec2(vnoise(q + vec2(e, 0)) - n0, vnoise(q + vec2(0, e)) - n0) * (0.35 + 0.4 * uWet);
  grad *= mix(1.0, 0.25, smoothstep(60.0, 900.0, dist));

  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  float fres = 0.03 + 0.97 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
  vec3 deep = vec3(0.004, 0.045, 0.062) * (uLightCol * 0.6 + 0.25);
  vec3 col = mix(deep, skyBase(R), fres);

  float sp = max(dot(R, uLightDir), 0.0);
  col += uLightCol * (pow(sp, 420.0) * 9.0 + pow(sp, 60.0) * 0.12) * (1.0 - 0.8 * uWet);

  vec3 fogDir = normalize(vec3(-V.x, 0.015, -V.z));
  float fog = 1.0 - exp(-pow(dist * uFog * 0.8, 1.6));
  col = mix(col, skyBase(fogDir), clamp(fog, 0.0, 1.0));
  outColor = vec4(col, 1.0);
}
`;

/* ---------- Hissəciklər: qığılcım, tüstü, nitro alovu ---------- */
SHADERS.partVS = GLSL_HEAD + `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUV;
layout(location = 2) in vec4 aColor;
uniform mat4 uViewProj;
out vec2 vUV;
out vec4 vColor;
void main() { vUV = aUV; vColor = aColor; gl_Position = uViewProj * vec4(aPos, 1.0); }
`;
SHADERS.partFS = GLSL_HEAD + `
in vec2 vUV;
in vec4 vColor;
out vec4 outColor;
void main() {
  float r = length(vUV);
  float a = smoothstep(1.0, 0.15, r) * abs(vColor.a);
  /* mənfi alfa = işıq saçan hissəcik (qığılcım, alov) */
  outColor = vec4(vColor.rgb * a, vColor.a < 0.0 ? 0.0 : a);
}
`;

/* ---------- Yağış ---------- */
SHADERS.rainVS = GLSL_HEAD + `
layout(location = 0) in vec4 aSeed;
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uSpeed;
out float vA;
void main() {
  vec3 box = vec3(36.0, 18.0, 44.0);
  vec3 p = aSeed.xyz * box;
  p.y -= uTime * 24.0;
  p.z += uTime * uSpeed * 0.75;
  p = mod(p - uCamPos + box * 0.5, box) - box * 0.5 + uCamPos;
  vec3 vel = vec3(0.04, 1.0, -uSpeed * 0.032);
  p += vel * aSeed.w * (0.34 + uSpeed * 0.0022);
  vA = 1.0 - aSeed.w;
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;
SHADERS.rainFS = GLSL_HEAD + `
in float vA;
uniform vec3 uRainCol;
out vec4 outColor;
void main() { outColor = vec4(uRainCol, 0.07 + vA * 0.16); }
`;

/* ---------- Parıltı (bloom) və yekun görüntü ---------- */
SHADERS.downFS = GLSL_HEAD + `
in vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uThreshold;
out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUV).rgb * 0.25;
  c += texture(uTex, vUV + uTexel * vec2(-1, -1)).rgb * 0.1875;
  c += texture(uTex, vUV + uTexel * vec2(1, -1)).rgb * 0.1875;
  c += texture(uTex, vUV + uTexel * vec2(-1, 1)).rgb * 0.1875;
  c += texture(uTex, vUV + uTexel * vec2(1, 1)).rgb * 0.1875;
  if (uThreshold > 0.0) {
    float l = max(c.r, max(c.g, c.b));
    c *= max(l - uThreshold, 0.0) / max(l, 0.0001);
    c = min(c, vec3(12.0));
  }
  outColor = vec4(c, 1.0);
}
`;
SHADERS.upFS = GLSL_HEAD + `
in vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uTexel;
out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUV).rgb * 4.0;
  c += texture(uTex, vUV + uTexel * vec2(-1, 0)).rgb * 2.0;
  c += texture(uTex, vUV + uTexel * vec2(1, 0)).rgb * 2.0;
  c += texture(uTex, vUV + uTexel * vec2(0, -1)).rgb * 2.0;
  c += texture(uTex, vUV + uTexel * vec2(0, 1)).rgb * 2.0;
  c += texture(uTex, vUV + uTexel * vec2(-1, -1)).rgb;
  c += texture(uTex, vUV + uTexel * vec2(1, -1)).rgb;
  c += texture(uTex, vUV + uTexel * vec2(-1, 1)).rgb;
  c += texture(uTex, vUV + uTexel * vec2(1, 1)).rgb;
  outColor = vec4(c / 16.0, 1.0);
}
`;
SHADERS.finalFS = GLSL_HEAD + `
in vec2 vUV;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uSpeedFx;
uniform float uNitroFx;
uniform float uHitFx;
uniform float uTime;
uniform float uExposure;
out vec4 outColor;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 c = vUV - vec2(0.5, 0.52);
  float edge = smoothstep(0.18, 0.75, length(c));
  float blur = uSpeedFx * edge * 0.045;
  vec3 col = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float t = float(i) / 7.0;
    col += texture(uScene, vUV - c * blur * t).rgb;
  }
  col /= 8.0;
  float ca = uNitroFx * edge * 0.0035;
  col.r = mix(col.r, texture(uScene, vUV - c * ca).r, uNitroFx);
  col.b = mix(col.b, texture(uScene, vUV + c * ca).b, uNitroFx);

  col += texture(uBloom, vUV).rgb * 0.32;
  col = aces(col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));
  col *= 1.0 - 0.34 * pow(length(c) * 1.25, 2.4);
  col = mix(col, vec3(0.75, 0.02, 0.0), uHitFx * edge * 0.75);
  float grain = fract(sin(dot(vUV * 917.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453);
  col += (grain - 0.5) * 0.018;
  outColor = vec4(col, 1.0);
}
`;
