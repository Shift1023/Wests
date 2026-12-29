/* Xəzər Sürəti — WebGL2 render mühərriki */
'use strict';

const STRIDE = 12; /* mövqe 3, normal 3, rəng 3, material 1, uv 2 */

class Mesh {
  constructor(gl, data, dynamic = false) {
    this.gl = gl;
    this.count = data.length / STRIDE;
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    const bytes = STRIDE * 4;
    const layout = [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 1, 9], [4, 2, 10]];
    for (const [loc, size, offset] of layout) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, bytes, offset * 4);
    }
    gl.bindVertexArray(null);
  }
  update(data) {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.vbo);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, data);
  }
  draw() {
    this.gl.bindVertexArray(this.vao);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, this.count);
  }
  dispose() {
    this.gl.deleteBuffer(this.vbo);
    this.gl.deleteVertexArray(this.vao);
  }
}

class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 dəstəklənmir');
    this.gl = gl;
    this.canvas = canvas;
    this.floatOK = !!gl.getExtension('EXT_color_buffer_float');
    this.programs = {};
    this.scale = 1;
    this.samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    this.width = 0;
    this.height = 0;

    const P = (name, vs, fs) => { this.programs[name] = this.compile(vs, fs, name); };
    P('scene', SHADERS.sceneVS, SHADERS.sceneFS);
    P('shadow', SHADERS.shadowVS, SHADERS.shadowFS);
    P('sky', SHADERS.quadVS, SHADERS.skyFS);
    P('sea', SHADERS.seaVS, SHADERS.seaFS);
    P('part', SHADERS.partVS, SHADERS.partFS);
    P('rain', SHADERS.rainVS, SHADERS.rainFS);
    P('down', SHADERS.quadVS, SHADERS.downFS);
    P('up', SHADERS.quadVS, SHADERS.upFS);
    P('final', SHADERS.quadVS, SHADERS.finalFS);

    this.emptyVao = gl.createVertexArray();
    this.initShadow(2048);
    this.initSea();
    this.initParticles(2200);
    this.initRain(2000);
  }

  compile(vsSrc, fsSrc, name) {
    const gl = this.gl;
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error(name + ' şeyderi: ' + gl.getShaderInfoLog(s));
      }
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, make(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, make(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(name + ' proqramı: ' + gl.getProgramInfoLog(prog));
    }
    const u = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      const key = info.name.replace('[0]', '');
      u[key] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, u };
  }

  use(name, values) {
    const gl = this.gl;
    const p = this.programs[name];
    gl.useProgram(p.prog);
    if (values) this.set(p, values);
    return p;
  }

  set(p, values) {
    const gl = this.gl;
    for (const key in values) {
      const loc = p.u[key];
      if (loc === undefined) continue;
      const v = values[key];
      if (typeof v === 'number') gl.uniform1f(loc, v);
      else if (v.length === 16) gl.uniformMatrix4fv(loc, false, v);
      else if (key === 'uLamp') gl.uniform3fv(loc, v);
      else if (v.length === 3) gl.uniform3f(loc, v[0], v[1], v[2]);
      else if (v.length === 2) gl.uniform2f(loc, v[0], v[1]);
    }
  }

  initShadow(size) {
    const gl = this.gl;
    this.shadowSize = size;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  initSea() {
    const gl = this.gl;
    const R = 6000, L = 556, Y = -0.9;
    /* dəniz yalnız şərqdədir: sahildən üfüqə qədər */
    const verts = new Float32Array([L, Y, -R, R, Y, -R, R, Y, R, L, Y, -R, R, Y, R, L, Y, R]);
    this.seaVao = gl.createVertexArray();
    gl.bindVertexArray(this.seaVao);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  initParticles(max) {
    const gl = this.gl;
    this.maxParticles = max;
    this.partData = new Float32Array(max * 6 * 9);
    this.partVao = gl.createVertexArray();
    this.partBuf = gl.createBuffer();
    gl.bindVertexArray(this.partVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.partData.byteLength, gl.DYNAMIC_DRAW);
    const layout = [[0, 3, 0], [1, 2, 3], [2, 4, 5]];
    for (const [loc, size, off] of layout) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 36, off * 4);
    }
    gl.bindVertexArray(null);
  }

  initRain(count) {
    const gl = this.gl;
    const data = new Float32Array(count * 8);
    const rng = makeRng(77);
    for (let i = 0; i < count; i++) {
      const x = rng(), y = rng(), z = rng();
      data.set([x, y, z, 0, x, y, z, 1], i * 8);
    }
    this.rainCount = count * 2;
    this.rainVao = gl.createVertexArray();
    gl.bindVertexArray(this.rainVao);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  makeTarget(w, h) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.floatOK ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }

  resize(force) {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    const cw = Math.max(2, Math.round(this.canvas.clientWidth * dpr * this.scale));
    const ch = Math.max(2, Math.round(this.canvas.clientHeight * dpr * this.scale));
    if (!force && cw === this.width && ch === this.height) return;
    this.width = this.canvas.width = cw;
    this.height = this.canvas.height = ch;

    if (this.msFbo) {
      gl.deleteFramebuffer(this.msFbo);
      gl.deleteRenderbuffer(this.msColor);
      gl.deleteRenderbuffer(this.msDepth);
      for (const t of [this.sceneTarget, ...this.bloom]) {
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fbo);
      }
    }
    const format = this.floatOK ? gl.RGBA16F : gl.RGBA8;
    this.msFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFbo);
    this.msColor = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.msColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, format, cw, ch);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.msColor);
    this.msDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.msDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.DEPTH_COMPONENT24, cw, ch);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.msDepth);

    this.sceneTarget = this.makeTarget(cw, ch);
    this.bloom = [];
    let w = cw, h = ch;
    for (let i = 0; i < 5; i++) {
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
      this.bloom.push(this.makeTarget(w, h));
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  beginShadow() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
  }

  beginScene() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
  }

  drawSea(values) {
    const gl = this.gl;
    this.use('sea', values);
    gl.bindVertexArray(this.seaVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  drawSky(values) {
    const gl = this.gl;
    this.use('sky', values);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
  }

  /* hissəciklər kameraya baxan kvadratlar kimi çəkilir */
  drawParticles(list, viewProj, camRight, camUp) {
    const gl = this.gl;
    const d = this.partData;
    let o = 0;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    const n = Math.min(list.length, this.maxParticles);
    for (let i = 0; i < n; i++) {
      const p = list[i];
      const t = p.life / p.max;
      const size = lerp(p.size1, p.size0, t);
      const a = p.alpha * Math.min(1, t * 2.2) * (p.add ? -1 : 1);
      for (const [cx, cy] of corners) {
        d[o++] = p.pos[0] + (camRight[0] * cx + camUp[0] * cy) * size;
        d[o++] = p.pos[1] + (camRight[1] * cx + camUp[1] * cy) * size;
        d[o++] = p.pos[2] + (camRight[2] * cx + camUp[2] * cy) * size;
        d[o++] = cx;
        d[o++] = cy;
        d[o++] = p.color[0];
        d[o++] = p.color[1];
        d[o++] = p.color[2];
        d[o++] = a;
      }
    }
    if (!o) return;
    this.use('part', { uViewProj: viewProj });
    gl.bindVertexArray(this.partVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, o);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, o / 9);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  drawRain(values) {
    const gl = this.gl;
    this.use('rain', values);
    gl.bindVertexArray(this.rainVao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.LINES, 0, this.rainCount);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  /* MSAA görüntüsünü həll et, parıltı əlavə et, ekrana çıxar */
  finish(fx) {
    const gl = this.gl;
    const W = this.width, H = this.height;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msFbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.sceneTarget.fbo);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.emptyVao);
    gl.activeTexture(gl.TEXTURE1);

    const down = this.use('down');
    gl.uniform1i(down.u.uTex, 1);
    let src = this.sceneTarget;
    this.bloom.forEach((t, i) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(0, 0, t.w, t.h);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      this.set(down, { uTexel: [1 / src.w, 1 / src.h], uThreshold: i === 0 ? (this.floatOK ? 1.15 : 0.82) : 0 });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      src = t;
    });

    const up = this.use('up');
    gl.uniform1i(up.u.uTex, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.bloom.length - 1; i > 0; i--) {
      const from = this.bloom[i], to = this.bloom[i - 1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo);
      gl.viewport(0, 0, to.w, to.h);
      gl.bindTexture(gl.TEXTURE_2D, from.tex);
      this.set(up, { uTexel: [1 / from.w, 1 / from.h] });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    const fin = this.use('final', fx);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTarget.tex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.bloom[0].tex);
    gl.uniform1i(fin.u.uScene, 1);
    gl.uniform1i(fin.u.uBloom, 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
  }
}
