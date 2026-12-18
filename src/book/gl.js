// WebGL2 renderer for the turning leaf and the shadows it casts.
// Static pages are DOM canvases underneath; this transparent canvas sits on top
// and is only drawn while a page is moving.

const LEAF_VS = `#version 300 es
in vec2 aUV;
uniform vec2 uSize;      // page W,H (css px)
uniform vec4 uFold;      // nx, ny, px, py
uniform float uR;
uniform vec2 uOrigin;    // spine x, page top (css px)
uniform float uMirror;   // 1 = right page, -1 = left page
uniform vec2 uView;      // viewport (css px)
uniform float uFocal;
uniform vec2 uCenter;   // perspective centre (book centre)
uniform float uShadow;   // 1 = cast-shadow pass
uniform vec2 uShadowOff;
out vec2 vUV; out float vTheta; out float vZ;
const float PI = 3.14159265;
void main() {
  vec2 p = aUV * uSize;
  vec2 n = uFold.xy;
  float d = dot(p - uFold.zw, n);
  vec3 q = vec3(p, 0.0);
  float th = 0.0;
  if (d > 0.0) {
    vec2 b = p - n * d;
    if (uR > 0.0 && d < PI * uR) { th = d / uR; q = vec3(b + n * uR * sin(th), uR * (1.0 - cos(th))); }
    else { th = PI; q = vec3(b - n * (d - PI * uR), 2.0 * uR); }
  }
  vUV = aUV; vTheta = th; vZ = q.z;
  vec2 s = vec2(uOrigin.x + uMirror * q.x, uOrigin.y + q.y);
  float depth;
  if (uShadow > 0.5) {
    s += vec2(uShadowOff.x * uMirror, uShadowOff.y) * q.z;   // projected onto the paper
    depth = 0.5 - 0.0005;
  } else {
    s = uCenter + (s - uCenter) * (uFocal / (uFocal - q.z));             // gentle perspective
    depth = 0.5 - q.z * 0.001;
  }
  gl_Position = vec4(s.x / uView.x * 2.0 - 1.0, 1.0 - s.y / uView.y * 2.0, clamp(depth, 0.0, 1.0), 1.0);
}`;

const LEAF_FS = `#version 300 es
precision highp float;
in vec2 vUV; in float vTheta; in float vZ;
uniform sampler2D uFront; uniform sampler2D uBack;
uniform float uMirror; uniform float uHasBack; uniform vec3 uPaper;
uniform float uAlpha; uniform float uProgress; uniform float uShadow; uniform float uFrontCCW; uniform float uSee;
out vec4 o;
float gutter(float s) { return 1.0 - 0.2 * exp(-s / 0.025) - 0.07 * exp(-s / 0.12); }
void main() {
  if (uShadow > 0.5) {
    float soft = 0.02 + vZ * 0.0006;   // higher paper -> softer shadow
    float edge = smoothstep(0.0, soft * 2.0, vUV.x) * smoothstep(0.0, soft, 1.0 - vUV.x)
               * smoothstep(0.0, soft, vUV.y) * smoothstep(0.0, soft, 1.0 - vUV.y);
    float a = 0.34 * smoothstep(0.0, 14.0, vZ) * edge * uAlpha;
    o = vec4(0.0, 0.0, 0.0, a);
    return;
  }
  bool front = gl_FrontFacing == (uFrontCCW > 0.5);
  vec2 uvF = uMirror > 0.0 ? vUV : vec2(1.0 - vUV.x, vUV.y);
  vec2 uvB = uMirror > 0.0 ? vec2(1.0 - vUV.x, vUV.y) : vUV;
  vec3 col;
  float th = vTheta;
  float shade;
  if (front) {
    col = texture(uFront, uvF).rgb;
    float t = min(th, 1.5708);
    shade = 1.0 - 0.24 * (1.0 - cos(t)) + 0.07 * sin(2.0 * t);
  } else {
    vec3 seen = texture(uFront, uvF).rgb;   // ink showing through thin paper
    vec3 back = uHasBack > 0.5 ? texture(uBack, uvB).rgb : uPaper;
    col = mix(back, seen, uSee * (1.0 - smoothstep(0.8, 1.0, uProgress)));
    float base = mix(0.95, 1.0, smoothstep(0.85, 1.0, uProgress));
    shade = base - 0.25 * sin(th) + 0.09 * exp(-pow((th - 2.35) / 0.3, 2.0));
  }
  shade *= gutter(vUV.x);
  o = vec4(col * shade * uAlpha, uAlpha);
}`;

const UNDER_VS = `#version 300 es
in vec2 aUV;
uniform vec4 uRect; uniform vec2 uView;
out vec2 vPos;
void main() {
  vec2 s = uRect.xy + aUV * uRect.zw;
  vPos = s;
  gl_Position = vec4(s.x / uView.x * 2.0 - 1.0, 1.0 - s.y / uView.y * 2.0, 0.9, 1.0);
}`;

// Soft shadow on the page being uncovered, just beyond the curl.
const UNDER_FS = `#version 300 es
precision highp float;
in vec2 vPos;
uniform vec4 uFold; uniform float uR; uniform vec2 uOrigin; uniform float uMirror;
uniform float uStrength; uniform float uSpread;
out vec4 o;
void main() {
  vec2 p = vec2((vPos.x - uOrigin.x) * uMirror, vPos.y - uOrigin.y);
  float d = dot(p - uFold.zw, uFold.xy);
  if (d <= 0.0) discard;
  float a = uStrength * exp(-max(d - 1.0 * uR, 0.0) / uSpread);
  o = vec4(0.0, 0.0, 0.0, a);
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
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  const u = {};
  const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const name = gl.getActiveUniform(prog, i).name;
    u[name] = gl.getUniformLocation(prog, name);
  }
  return { prog, u, aUV: gl.getAttribLocation(prog, 'aUV') };
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export class CurlRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: true, depth: true });
    if (!gl) throw new Error('WebGL2 not available');
    this.gl = gl;
    this.leaf = compile(gl, LEAF_VS, LEAF_FS);
    this.under = compile(gl, UNDER_VS, UNDER_FS);
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');

    // leaf mesh
    const NX = 72, NY = 90;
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
    this.count = idx.length;
    this.leafVao = gl.createVertexArray();
    gl.bindVertexArray(this.leafVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(this.leaf.aUV);
    gl.vertexAttribPointer(this.leaf.aUV, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    this.quadVao = gl.createVertexArray();
    gl.bindVertexArray(this.quadVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(this.under.aUV);
    gl.vertexAttribPointer(this.under.aUV, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.tex = [gl.createTexture(), gl.createTexture()];
    this.texSrc = [null, null];
    this.view = [1, 1];
  }

  resize(cssW, cssH, dpr) {
    const w = Math.round(cssW * dpr), h = Math.round(cssH * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.view = [cssW, cssH];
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
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  /**
   * s = { fold, W, H, spineX, top, mirror (bool), alpha, paper ('#rrggbb'), progress, seeThrough }
   */
  draw(s) {
    const gl = this.gl;
    this.clear();
    const m = s.mirror ? -1 : 1;
    const f = s.fold;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 1. shadow on the page being uncovered
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.under.prog);
    let u = this.under.u;
    const rx = s.mirror ? s.spineX - s.W : s.spineX;
    gl.uniform4f(u.uRect, rx, s.top, s.W, s.H);
    gl.uniform2f(u.uView, this.view[0], this.view[1]);
    gl.uniform4f(u.uFold, f.nx, f.ny, f.px, f.py);
    gl.uniform1f(u.uR, f.r);
    gl.uniform2f(u.uOrigin, s.spineX, s.top);
    gl.uniform1f(u.uMirror, m);
    const p = f.progress;
    gl.uniform1f(u.uStrength, 0.3 * (1 - 0.4 * p) * (1 - smooth(0.88, 1, p)) * s.alpha);
    gl.uniform1f(u.uSpread, s.W * (0.035 + 0.16 * p));
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 2. the leaf
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.useProgram(this.leaf.prog);
    u = this.leaf.u;
    gl.uniform2f(u.uSize, s.W, s.H);
    gl.uniform4f(u.uFold, f.nx, f.ny, f.px, f.py);
    gl.uniform1f(u.uR, f.r);
    gl.uniform2f(u.uOrigin, s.spineX, s.top);
    gl.uniform1f(u.uMirror, m);
    gl.uniform2f(u.uView, this.view[0], this.view[1]);
    gl.uniform1f(u.uFocal, Math.max(2000, this.view[1] * 3.6)); // viewer ~3.6 screen-heights away
    gl.uniform2f(u.uCenter, s.spineX, s.top + s.H / 2);
    gl.uniform1f(u.uSee, s.seeThrough ?? 0.05);
    gl.uniform2f(u.uShadowOff, 0.1, 0.14);
    gl.uniform1f(u.uHasBack, this.hasBack ? 1 : 0);
    gl.uniform3fv(u.uPaper, hex(s.paper));
    gl.uniform1f(u.uAlpha, s.alpha);
    gl.uniform1f(u.uProgress, p);
    gl.uniform1f(u.uFrontCCW, s.mirror ? 1 : 0);
    gl.uniform1i(u.uFront, 0);
    gl.uniform1i(u.uBack, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[0]);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[1]);
    gl.bindVertexArray(this.leafVao);
    gl.uniform1f(u.uShadow, 0);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);

    // 3. shadow the lifted paper casts onto whatever lies beneath it
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.uniform1f(u.uShadow, 1);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }
}

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
