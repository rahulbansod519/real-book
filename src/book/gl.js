// WebGL2 renderer for the turning leaf and the shadow it casts.
// Static pages are DOM canvases underneath; this transparent canvas sits on top
// and is only drawn while a page is moving. Light comes from light.js: the leaf
// is shaded by it and its shadow is cast by it, so they always agree.
import { KEY_DIR, KEY, SKY, GROUND, TRANSMIT, shadowSamples } from './light.js';

const f = (x) => x.toFixed(6);

// The page-curl maths of curl.js (curlPoint), shared by the leaf and its shadow.
const CURL = `
uniform vec2 uSize;      // page W,H (css px)
uniform vec4 uFold;      // nx, ny, px, py
uniform float uR;
uniform float uWrap;     // how far round the cylinder the paper goes (π = lying flat on top)
uniform vec2 uOrigin;    // spine x, page top (css px)
uniform float uMirror;   // 1 = right page, -1 = left page
uniform vec2 uView;      // viewport (css px)
vec3 curl(vec2 p, out float d) {
  vec2 n = uFold.xy;
  d = dot(p - uFold.zw, n);
  if (d <= 0.0) return vec3(p, 0.0);
  vec2 b = p - n * d;
  if (uR > 0.0 && d < uWrap * uR) { float th = d / uR; return vec3(b + n * uR * sin(th), uR * (1.0 - cos(th))); }
  float s = d - uWrap * uR;   // straight on past the bend
  return vec3(b + n * (uR * sin(uWrap) + s * cos(uWrap)), uR * (1.0 - cos(uWrap)) + s * sin(uWrap));
}
vec2 toScreen(vec3 q) { return vec2(uOrigin.x + uMirror * q.x, uOrigin.y + q.y); }
vec4 toClip(vec2 s, float depth) { return vec4(s.x / uView.x * 2.0 - 1.0, 1.0 - s.y / uView.y * 2.0, depth, 1.0); }
`;

const LEAF_VS = `#version 300 es
in vec2 aUV;
${CURL}
uniform float uFocal;
uniform vec2 uCenter;   // perspective centre (book centre)
out vec2 vUV; out float vD;
void main() {
  float d;
  vec3 q = curl(aUV * uSize, d);
  vUV = aUV; vD = d;
  vec2 s = toScreen(q);
  s = uCenter + (s - uCenter) * (uFocal / (uFocal - q.z));   // gentle perspective
  gl_Position = toClip(s, clamp(0.5 - q.z * 0.0002, 0.0, 1.0));
}`;

const LEAF_FS = `#version 300 es
precision highp float;
in vec2 vUV; in float vD;
uniform float uR; uniform float uWrap; uniform vec2 uSize; uniform vec4 uFold;
uniform sampler2D uFront; uniform sampler2D uBack;
uniform float uMirror; uniform float uHasBack; uniform vec3 uPaper;
uniform float uAlpha; uniform float uProgress; uniform float uFrontCCW; uniform float uSee;
out vec4 o;
const vec3 KEY_DIR = vec3(${KEY_DIR.map(f).join(', ')});
const float KEY = ${f(KEY)}, SKY = ${f(SKY)}, GROUND = ${f(GROUND)}, TRANSMIT = ${f(TRANSMIT)};
const float FLAT = SKY + KEY * KEY_DIR.z;
float gutter(float s) { return 1.0 - 0.2 * exp(-s / 0.025) - 0.07 * exp(-s / 0.12); }
void main() {
  bool front = gl_FrontFacing == (uFrontCCW > 0.5);
  vec2 uvF = uMirror > 0.0 ? vUV : vec2(1.0 - vUV.x, vUV.y);
  vec2 uvB = uMirror > 0.0 ? vec2(1.0 - vUV.x, vUV.y) : vUV;

  // which way this bit of paper faces, worked out per pixel from how far round the bend it is
  float th = vD <= 0.0 ? 0.0 : (uR > 0.0 && vD < uWrap * uR ? vD / uR : uWrap);
  vec3 nrm = vec3(-sin(th) * uFold.x * uMirror, -sin(th) * uFold.y, cos(th));   // the front's normal, on screen
  if (!front) nrm = -nrm;

  // light.js paperLight(): lamp + room light (+ a little bounced off the book), and what gets through the sheet
  float lamp = dot(nrm, KEY_DIR);
  float direct = SKY * ((1.0 + nrm.z) * 0.5 + GROUND * (1.0 - nrm.z) * 0.5) + KEY * max(0.0, lamp);
  float through = TRANSMIT * (KEY * max(0.0, -lamp) + SKY * (1.0 - nrm.z) * 0.5);
  // light coming through the sheet takes on the paper's colour, so a backlit page glows a little warm
  vec3 tint = uPaper / max(max(uPaper.r, uPaper.g), max(uPaper.b, 0.001));
  vec3 light = (vec3(direct) + through * tint) / FLAT;
  float shade = 1.0;

  vec3 mine = front ? texture(uFront, uvF).rgb : (uHasBack > 0.5 ? texture(uBack, uvB).rgb : uPaper);
  vec3 other = front ? (uHasBack > 0.5 ? texture(uBack, uvB).rgb : uPaper) : texture(uFront, uvF).rgb;
  // the other side's ink shows through thin paper: always faintly, and more when light comes through from behind
  float thin = min(uSee / 0.09, 1.0);
  float see = (front ? 0.0 : uSee * (1.0 - smoothstep(0.8, 1.0, uProgress))) + thin * 0.6 * through / (direct + through);
  vec3 col = mix(mine, other, see);

  shade *= gutter(vUV.x);
  // the 2px binding crease the static spread draws (styles.css .crease), so nothing pops at the start or end of a turn
  float sp = vUV.x * uSize.x;   // css px from the spine
  if (sp < 1.0) {
    bool rightSide = front == (uMirror > 0.0);
    shade *= 1.0 - (rightSide ? 0.13 - 0.07 * sp : 0.13 + 0.07 * sp);
  }
  o = vec4(col * light * shade * uAlpha, uAlpha);
}`;

// One shadow pass: the leaf flattened onto the desk along one light direction.
// Each pass adds the share of light that direction carries wherever the leaf blocks it.
const SHADOW_VS = `#version 300 es
in vec2 aUV;
${CURL}
uniform vec2 uOff;   // where a point 1px up lands on the paper, along this light direction
out float vZ;
void main() {
  float d;
  vec3 q = curl(aUV * uSize, d);
  vZ = q.z;
  gl_Position = toClip(toScreen(q) + uOff * q.z, 0.5);
}`;

const SHADOW_FS = `#version 300 es
precision highp float;
uniform float uW;
in float vZ;
out vec4 o;
void main() {
  if (vZ < 0.5) discard;   // paper still lying on the page hides its own shadow; let it cast none
  o = vec4(uW * smoothstep(0.5, 3.0, vZ));
}`;

// Lays the gathered shadow over the static pages, lightly smoothed.
const COMPOSE_VS = `#version 300 es
in vec2 aUV;
out vec2 vUV;
void main() { vUV = aUV; gl_Position = vec4(aUV.x * 2.0 - 1.0, aUV.y * 2.0 - 1.0, 0.9, 1.0); }`;

const COMPOSE_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uShadowTex; uniform vec2 uTexel; uniform float uAlpha;
out vec4 o;
void main() {
  float s = 0.0;
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) {
    float w = (3.0 - abs(float(i))) * (3.0 - abs(float(j)));
    s += w * texture(uShadowTex, vUV + vec2(float(i), float(j)) * uTexel).r;
  }
  o = vec4(0.0, 0.0, 0.0, clamp(s / 81.0, 0.0, 1.0) * uAlpha);
}`;

function compile(gl, vs, fs) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(prog, sh);
  }
  gl.bindAttribLocation(prog, 0, 'aUV');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  const u = {};
  const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const name = gl.getActiveUniform(prog, i).name;
    u[name] = gl.getUniformLocation(prog, name);
  }
  return { prog, u };
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

function grid(gl, NX, NY) {
  const uv = new Float32Array((NX + 1) * (NY + 1) * 2);
  let k = 0;
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { uv[k++] = i / NX; uv[k++] = j / NY; }
  const idx = new Uint16Array(NX * NY * 6);
  k = 0;
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1;
      idx.set([a, b, c, b, d, c], k);
      k += 6;
    }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: idx.length };
}

export class CurlRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: true, depth: true });
    if (!gl) throw new Error('WebGL2 not available');
    this.gl = gl;
    this.leaf = compile(gl, LEAF_VS, LEAF_FS);
    this.shadow = compile(gl, SHADOW_VS, SHADOW_FS);
    this.compose = compile(gl, COMPOSE_VS, COMPOSE_FS);
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    this.floatTarget = !!gl.getExtension('EXT_color_buffer_float');
    this.samples = shadowSamples();

    this.leafMesh = grid(gl, 160, 90);
    this.shadowMesh = grid(gl, 48, 32); // shadows are soft: a coarser sheet is plenty
    this.quad = grid(gl, 1, 1);

    this.tex = [gl.createTexture(), gl.createTexture()];
    this.texSrc = [null, null];
    this.view = [1, 1];
    this.shadowFb = null;
  }

  resize(cssW, cssH, dpr) {
    const w = Math.round(cssW * dpr), h = Math.round(cssH * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.view = [cssW, cssH];
    this.makeShadowTarget(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
  }

  // half-resolution buffer the shadow passes add into, with a stencil so each pass counts a spot once
  makeShadowTarget(w, h) {
    const gl = this.gl;
    if (this.shadowFb && this.shadowSize[0] === w && this.shadowSize[1] === h) return;
    if (this.shadowFb) {
      gl.deleteFramebuffer(this.shadowFb);
      gl.deleteTexture(this.shadowTex);
      gl.deleteRenderbuffer(this.shadowRb);
    }
    this.shadowSize = [w, h];
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    if (this.floatTarget) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.shadowRb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.shadowRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, w, h);
    this.shadowFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, this.shadowRb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  upload(slot, source) {
    if (!source || this.texSrc[slot] === source) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex[slot]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    this.texSrc[slot] = source;
  }

  /** front/back: canvases (back may be null = blank paper). */
  setPages(front, back) {
    this.upload(0, front);
    if (back) this.upload(1, back);
    this.hasBack = !!back;
  }

  forget() {
    this.texSrc = [null, null];
  }

  clear() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  setCurl(u, s, m) {
    const gl = this.gl, fold = s.fold;
    gl.uniform2f(u.uSize, s.W, s.H);
    gl.uniform4f(u.uFold, fold.nx, fold.ny, fold.px, fold.py);
    gl.uniform1f(u.uR, fold.r);
    gl.uniform1f(u.uWrap, fold.a ?? Math.PI);
    gl.uniform2f(u.uOrigin, s.spineX, s.top);
    gl.uniform1f(u.uMirror, m);
    gl.uniform2f(u.uView, this.view[0], this.view[1]);
  }

  /**
   * s = { fold, W, H, spineX, top, mirror (bool), alpha, paper ('#rrggbb'), progress, seeThrough }
   */
  draw(s) {
    const gl = this.gl;
    const m = s.mirror ? -1 : 1;

    // 1. the shadow: the leaf flattened onto the paper along each light direction, light blocked adds up
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb);
    gl.viewport(0, 0, this.shadowSize[0], this.shadowSize[1]);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, 0, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); // where the sheet overlaps itself, count the spot once
    gl.useProgram(this.shadow.prog);
    let u = this.shadow.u;
    this.setCurl(u, s, m);
    gl.bindVertexArray(this.shadowMesh.vao);
    for (const smp of this.samples) {
      gl.clearStencil(0);
      gl.clear(gl.STENCIL_BUFFER_BIT);
      gl.uniform2f(u.uOff, smp.ox, smp.oy);
      gl.uniform1f(u.uW, smp.w);
      gl.drawElements(gl.TRIANGLES, this.shadowMesh.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.disable(gl.STENCIL_TEST);

    // 2. lay it over the static pages
    this.clear();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.compose.prog);
    u = this.compose.u;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(u.uShadowTex, 2);
    gl.uniform2f(u.uTexel, 1 / this.shadowSize[0], 1 / this.shadowSize[1]);
    gl.uniform1f(u.uAlpha, s.alpha);
    gl.bindVertexArray(this.quad.vao);
    gl.drawElements(gl.TRIANGLES, this.quad.count, gl.UNSIGNED_SHORT, 0);

    // 3. the leaf
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.useProgram(this.leaf.prog);
    u = this.leaf.u;
    this.setCurl(u, s, m);
    gl.uniform1f(u.uFocal, Math.max(2000, this.view[1] * 3.6)); // viewer ~3.6 screen-heights away
    gl.uniform2f(u.uCenter, s.spineX, s.top + s.H / 2);
    gl.uniform1f(u.uSee, s.seeThrough ?? 0.05);
    gl.uniform1f(u.uHasBack, this.hasBack ? 1 : 0);
    gl.uniform3fv(u.uPaper, hex(s.paper));
    gl.uniform1f(u.uAlpha, s.alpha);
    gl.uniform1f(u.uProgress, s.progress);
    gl.uniform1f(u.uFrontCCW, s.mirror ? 1 : 0);
    gl.uniform1i(u.uFront, 0);
    gl.uniform1i(u.uBack, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[0]);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[1]);
    gl.bindVertexArray(this.leafMesh.vao);
    gl.drawElements(gl.TRIANGLES, this.leafMesh.count, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }
}
