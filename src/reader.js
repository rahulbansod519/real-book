// The open book: static pages in the DOM, the turning leaf in WebGL.
import { spreadFor, spreadStart, nextPage, prevPage, chooseMode, fitBook } from './book/layout.js';
import { computeFold, gutterGradient } from './book/curl.js';
import { CurlRenderer } from './book/gl.js';
import { sheetSize } from './pdf/doc.js';
import { toneOf } from './book/tone.js';
import { playPageTurn } from './sound.js';

const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOut = (k) => 1 - Math.pow(1 - k, 3);
const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3];

function el(tag, cls, parent) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
}

export class Reader {
  constructor(root, { onPageChange, getSettings }) {
    this.root = root;
    this.onPageChange = onPageChange;
    this.getSettings = getSettings;
    this.stage = el('div', 'stage', root);
    this.book = el('div', 'book', this.stage);
    this.board = el('div', 'board', this.book);
    this.edgeL = el('div', 'edges l', this.book);
    this.edgeR = el('div', 'edges r', this.book);
    this.pageEl = { l: el('div', 'page l', this.book), r: el('div', 'page r', this.book) };
    el('div', 'gutter', this.pageEl.l).style.background = gutterGradient('left');
    el('div', 'gutter', this.pageEl.r).style.background = gutterGradient('right');
    this.crease = el('div', 'crease', this.book);
    this.glCanvas = el('canvas', 'gl', root);
    this.gl = new CurlRenderer(this.glCanvas);

    this.doc = null;
    this.page = 1;
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.turn = null;
    this.queued = null;
    this.preparing = false;
    this.wheel = { acc: 0, last: 0, locked: false };

    this.onResize = () => this.handleResize();
    this.onKey = (e) => this.handleKey(e);
    root.addEventListener('pointerdown', (e) => this.pointerDown(e));
    root.addEventListener('pointermove', (e) => this.pointerMove(e));
    root.addEventListener('pointerup', (e) => this.pointerUp(e));
    root.addEventListener('pointercancel', () => this.pointerCancel());
    root.addEventListener('pointerleave', (e) => this.pointerMove(e, true));
    root.addEventListener('wheel', (e) => this.handleWheel(e), { passive: false });
    this.raf = (t) => this.tick(t);
  }

  // ---------- lifecycle ----------
  open(doc, page) {
    this.doc = doc;
    this.page = Math.min(Math.max(1, page || 1), doc.numPages);
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.turn = null;
    this.gl.forget();
    for (const side of ['l', 'r']) this.unmount(this.pageEl[side]);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKey);
    this.applyTone();
    this.layout();
  }

  close() {
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKey);
    this.turn = null;
    this.gl.clear();
    for (const side of ['l', 'r']) this.unmount(this.pageEl[side]);
    this.doc = null;
  }

  get tone() {
    return this.getSettings().tone;
  }

  applyTone() {
    const t = toneOf(this.tone);
    this.root.style.setProperty('--paper', t.paper);
    this.root.dataset.tone = this.tone;
  }

  setTone() {
    if (!this.doc) return;
    this.finishNow();
    this.applyTone();
    this.gl.forget();
    this.showSpread();
  }

  // ---------- geometry ----------
  layout() {
    if (!this.doc) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    this.vw = vw;
    this.vh = vh;
    this.dpr = window.devicePixelRatio || 1;
    this.mode = chooseMode(vw, vh, this.doc.aspect);
    this.fit = fitBook(vw, vh, this.doc.aspect, this.mode, this.zoom);
    this.clampPan();
    const { pageW: W, pageH: H } = this.fit;
    this.W = W;
    this.H = H;
    this.sheet = sheetSize(W, H, this.dpr);
    this.gl.resize(vw, vh, this.dpr);
    const count = this.mode === 'double' ? 2 : 1;
    Object.assign(this.book.style, { width: `${count * W}px`, height: `${H}px` });
    this.positionBook();
    const pl = this.pageEl.l.style, pr = this.pageEl.r.style;
    Object.assign(pl, { left: '0px', width: `${W}px`, height: `${H}px` });
    Object.assign(pr, { left: `${count === 2 ? W : 0}px`, width: `${W}px`, height: `${H}px` });
    this.root.dataset.mode = this.mode;
    this.doc.discardQueued((j) => j.w === this.sheet.w && j.h === this.sheet.h);
    this.showSpread();
  }

  positionBook() {
    this.bookX = this.fit.x + this.pan.x;
    this.bookY = this.fit.y + this.pan.y;
    this.book.style.transform = `translate(${this.bookX}px, ${this.bookY}px)`;
    this.spineX = this.mode === 'double' ? this.bookX + this.W : this.bookX;
  }

  clampPan() {
    const count = this.mode === 'double' ? 2 : 1;
    const bw = count * this.fit.pageW, bh = this.fit.pageH;
    const axis = (size, view, origin, p) => {
      if (size <= view) return 0;
      const x = Math.min(40, Math.max(view - size - 40, origin + p));
      return x - origin;
    };
    this.pan.x = axis(bw, this.vw, this.fit.x, this.pan.x);
    this.pan.y = axis(bh, this.vh, this.fit.y, this.pan.y);
  }

  handleResize() {
    this.finishNow();
    this.layout();
  }

  // ---------- static pages ----------
  unmount(pageDiv) {
    if (pageDiv._canvas && pageDiv._canvas.parentNode === pageDiv) pageDiv.removeChild(pageDiv._canvas);
    pageDiv._canvas = null;
    pageDiv._page = null;
  }

  mount(pageDiv, canvas, num) {
    if (pageDiv._canvas !== canvas) {
      if (pageDiv._canvas && pageDiv._canvas.parentNode === pageDiv) pageDiv.removeChild(pageDiv._canvas);
      // a canvas can live in only one place; take it from the other side if needed
      for (const other of Object.values(this.pageEl)) if (other !== pageDiv && other._canvas === canvas) this.unmount(other);
      pageDiv.insertBefore(canvas, pageDiv.firstChild);
      pageDiv._canvas = canvas;
    }
    pageDiv._page = num;
  }

  setSide(side, num) {
    const div = this.pageEl[side];
    if (num == null) {
      div.style.display = 'none';
      this.unmount(div);
      div._want = null;
      return;
    }
    div.style.display = 'block';
    div._want = num;
    const { w, h } = this.sheet;
    const ready = this.doc.peek(num, w, h, this.tone);
    if (ready) return this.mount(div, ready, num);
    if (div._page !== num) this.unmount(div); // show blank paper rather than the wrong page
    this.doc.render(num, w, h, this.tone, { priority: true }).then(
      (c) => {
        if (div._want === num && this.sheet.w === w && this.sheet.h === h) this.mount(div, c, num);
      },
      () => {},
    );
  }

  showSpread() {
    const s = spreadFor(this.page, this.doc.numPages, this.mode);
    this.setSide('l', this.mode === 'double' ? s.left : null);
    this.setSide('r', s.right);
    this.updateChrome(s);
    this.prefetch();
  }

  updateChrome(s) {
    const n = this.doc.numPages;
    const W = this.W, H = this.H;
    const start = spreadStart(this.page, this.mode);
    const read = n > 1 ? (start - 1) / (n - 1) : 0;
    const total = Math.min(16, 3 + n * 0.03) * Math.min(1.2, Math.max(0.6, W / 600));
    const hasL = this.mode === 'double' ? s.left != null : true;
    const hasR = s.right != null;
    const lT = this.mode === 'double' && !hasL ? 0 : Math.max(hasL ? 1.5 : 0, total * read);
    const rT = !hasR ? 0 : Math.max(1.5, total * (1 - read));
    const leftEdgeX = this.mode === 'double' ? (hasL ? 0 : W) : 0;
    const rightEdgeX = this.mode === 'double' ? (hasR ? 2 * W : W) : W;
    Object.assign(this.edgeL.style, { left: `${leftEdgeX - lT}px`, width: `${lT}px`, height: `${H}px`, display: lT ? 'block' : 'none' });
    Object.assign(this.edgeR.style, { left: `${rightEdgeX}px`, width: `${rT}px`, height: `${H}px`, display: rT ? 'block' : 'none' });
    const pad = 5;
    const bl = leftEdgeX - lT - pad, br = rightEdgeX + rT + pad;
    Object.assign(this.board.style, { left: `${bl}px`, width: `${br - bl}px`, top: `${-pad}px`, height: `${H + 2 * pad}px` });
    this.crease.style.display = this.mode === 'double' && hasL && hasR ? 'block' : 'none';
    Object.assign(this.crease.style, { left: `${W - 1}px`, height: `${H}px` });
  }

  prefetch() {
    const n = this.doc.numPages, mode = this.mode, { w, h } = this.sheet;
    const pages = [];
    let p = this.page;
    for (let i = 0; i < 2; i++) {
      p = nextPage(p, n, mode);
      if (p == null) break;
      const s = spreadFor(p, n, mode);
      pages.push(s.left, s.right);
    }
    const back = prevPage(this.page, n, mode);
    if (back != null) {
      const s = spreadFor(back, n, mode);
      pages.push(s.right, s.left);
    }
    for (const pg of pages) if (pg != null) this.doc.render(pg, w, h, this.tone).catch(() => {});
  }

  // ---------- navigation ----------
  labelFor(page = this.page) {
    const s = spreadFor(page, this.doc.numPages, this.mode);
    const a = s.left ?? s.right, b = s.right ?? s.left;
    return a === b ? `${a}` : `${a}–${b}`;
  }

  goTo(page) {
    if (!this.doc) return;
    this.finishNow();
    const p = Math.min(Math.max(1, Math.round(page)), this.doc.numPages);
    if (spreadStart(p, this.mode) === spreadStart(this.page, this.mode)) return;
    this.page = p;
    this.showSpread();
    if (this.getSettings().sound) playPageTurn(400);
    this.onPageChange(this.page);
  }

  first() {
    this.goTo(1);
  }
  last() {
    this.goTo(this.doc.numPages);
  }

  zoomBy(dir) {
    const i = ZOOMS.indexOf(this.zoom);
    const next = dir === 0 ? 1 : ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (i < 0 ? 0 : i) + dir))];
    if (next === this.zoom) return;
    this.finishNow();
    const ratio = next / this.zoom;
    this.zoom = next;
    this.pan.x *= ratio;
    this.pan.y *= ratio;
    this.layout();
  }

  // ---------- turning ----------
  /** Build the description of a turn in `dir`, waiting until its pages are rendered. */
  async prepare(dir) {
    const doc = this.doc, n = doc.numPages, mode = this.mode;
    const cur = this.page;
    const target = dir === 'next' ? nextPage(cur, n, mode) : prevPage(cur, n, mode);
    if (target == null) return null;
    const a = spreadFor(cur, n, mode), b = spreadFor(target, n, mode);
    let t;
    if (mode === 'double') {
      t = dir === 'next'
        ? { front: a.right, back: b.left, under: { l: a.left, r: b.right }, mirror: false }
        : { front: a.left, back: b.right, under: { l: b.left, r: a.right }, mirror: true };
    } else {
      t = dir === 'next'
        ? { front: cur, back: null, under: { l: null, r: target }, mirror: false, fade: true }
        : { front: target, back: null, under: { l: null, r: cur }, mirror: false, fade: true, reverse: true };
    }
    const { w, h } = this.sheet;
    const want = [t.front, t.back, t.under.l, t.under.r].filter((p) => p != null);
    const canv = await Promise.all(want.map((p) => this.doc.render(p, w, h, this.tone, { priority: true })));
    if (this.doc !== doc || this.page !== cur || this.mode !== mode || this.sheet.w !== w) return null;
    const get = (p) => (p == null ? null : canv[want.indexOf(p)]);
    return { ...t, dir, target, frontC: get(t.front), backC: get(t.back) };
  }

  begin(t, cornerY, phase) {
    const W = this.W, H = this.H;
    t.corner = { x: W, y: cornerY === 'top' ? 0 : H };
    const flipped = { x: -W, y: t.corner.y };
    t.rest = t.reverse ? flipped : { ...t.corner };
    t.done = t.reverse ? { ...t.corner } : flipped;
    t.m = { ...t.rest };
    t.aim = { ...t.rest };
    t.phase = phase;
    this.turn = t;
    this.gl.setPages(t.frontC, t.backC);
    // swap in the pages that lie underneath, then draw the leaf in the same frame
    if (this.mode === 'double') this.setSide('l', t.under.l);
    this.setSide('r', t.under.r);
    this.root.classList.add('turning');
    this.drawTurn();
    requestAnimationFrame(this.raf);
  }

  animateTo(commit, { dur, ease, arc = 0 }) {
    const t = this.turn;
    t.phase = 'anim';
    t.anim = { from: { ...t.m }, to: commit ? t.done : t.rest, t0: performance.now(), dur, ease, arc, commit };
  }

  keyboardTurn(dir) {
    const t = this.turn;
    if (t && t.phase === 'drag') return;
    if (t && t.phase === 'anim') {
      this.finishNow();
      this.fast = true;
    }
    if (this.preparing) {
      this.queued = dir;
      return;
    }
    if (this.turn && this.turn.phase === 'peek') {
      if (this.turn.dir === dir) return this.commitAnimated(this.turn);
      this.end(false);
    }
    this.preparing = true;
    this.prepare(dir)
      .then((nt) => {
        this.preparing = false;
        if (!nt) return this.runQueued();
        this.begin(nt, 'bottom', 'anim');
        this.commitAnimated(nt);
      })
      .catch(() => (this.preparing = false));
  }

  commitAnimated(t) {
    const dur = this.fast ? 420 : 720;
    this.fast = false;
    if (this.getSettings().sound) playPageTurn(dur);
    const H = this.H;
    const lift = (t.corner.y === 0 ? 1 : -1) * 0.025 * H;
    this.animateTo(true, { dur, ease: easeInOut, arc: lift });
  }

  runQueued() {
    const q = this.queued;
    this.queued = null;
    if (q) this.keyboardTurn(q);
  }

  next() {
    this.keyboardTurn('next');
  }
  prev() {
    this.keyboardTurn('prev');
  }

  /** Jump any running animation to its end state. */
  finishNow() {
    const t = this.turn;
    if (!t) return;
    if (t.phase === 'anim' && t.anim) this.end(t.anim.commit);
    else this.end(false);
  }

  end(commit) {
    const t = this.turn;
    if (!t) return;
    this.turn = null;
    if (commit) this.page = t.target;
    this.showSpread();
    this.gl.clear();
    this.root.classList.remove('turning');
    if (commit) this.onPageChange(this.page);
    if (this.queued && !this.preparing) this.runQueued();
  }

  tick(now) {
    const t = this.turn;
    if (!t) return;
    if (t.phase === 'anim') {
      const a = t.anim;
      const k = Math.min(1, (now - a.t0) / a.dur);
      const e = a.ease(k);
      t.m = {
        x: a.from.x + (a.to.x - a.from.x) * e,
        y: a.from.y + (a.to.y - a.from.y) * e + a.arc * Math.sin(Math.PI * e),
      };
      if (k >= 1) return this.end(a.commit);
    } else {
      const s = t.phase === 'drag' ? 0.55 : 0.2;
      t.m.x += (t.aim.x - t.m.x) * s;
      t.m.y += (t.aim.y - t.m.y) * s;
      if (t.phase === 'peek' && t.leaving && Math.hypot(t.m.x - t.rest.x, t.m.y - t.rest.y) < 0.6) return this.end(false);
    }
    this.drawTurn();
    requestAnimationFrame(this.raf);
  }

  drawTurn() {
    const t = this.turn;
    const fold = computeFold(t.corner, t.m, this.W, this.H);
    const alpha = t.fade ? 1 - smooth(0.55, 0.97, fold.progress) : 1;
    this.gl.draw({
      fold,
      W: this.W,
      H: this.H,
      spineX: this.spineX,
      top: this.bookY,
      mirror: t.mirror,
      alpha,
      paper: toneOf(this.tone).paper,
      progress: fold.progress,
      // thin pages let a little ink show through; a cover is card, so none
      seeThrough: t.front === 1 || t.back === 1 ? 0 : t.backC ? 0.045 : 0.09,
    });
    t.fold = fold;
  }

  // ---------- pointer ----------
  local(t, x, y) {
    return { x: (x - this.spineX) * (t && t.mirror ? -1 : 1), y: y - this.bookY };
  }

  /** Which turn would a press at (x,y) start? */
  regionAt(x, y) {
    if (!this.doc || y < this.bookY || y > this.bookY + this.H) return null;
    const n = this.doc.numPages, s = spreadFor(this.page, n, this.mode);
    const W = this.W, rel = x - this.spineX;
    const cornerY = y - this.bookY > this.H / 2 ? 'bottom' : 'top';
    if (this.mode === 'double') {
      if (s.right != null && rel > W * 0.62 && rel < W + 12 && nextPage(this.page, n, this.mode)) return { dir: 'next', cornerY };
      if (s.left != null && rel < -W * 0.62 && rel > -W - 12 && prevPage(this.page, n, this.mode)) return { dir: 'prev', cornerY };
    } else {
      if (rel > W * 0.62 && rel < W + 12 && nextPage(this.page, n, this.mode)) return { dir: 'next', cornerY };
      if (rel >= -12 && rel < W * 0.3 && prevPage(this.page, n, this.mode)) return { dir: 'prev', cornerY };
    }
    return null;
  }

  cornerAt(x, y) {
    const r = this.regionAt(x, y);
    if (!r || (this.mode === 'single' && r.dir === 'prev')) return null;
    const size = Math.min(95, this.W * 0.18);
    const rel = Math.abs(x - this.spineX), ly = y - this.bookY;
    const nearX = rel > this.W - size;
    const nearY = r.cornerY === 'bottom' ? ly > this.H - size : ly < size;
    return nearX && nearY ? r : null;
  }

  peekTarget(t) {
    const dy = t.corner.y === 0 ? 1 : -1;
    return { x: t.rest.x - Math.min(70, this.W * 0.12), y: t.rest.y + dy * Math.min(46, this.H * 0.06) };
  }

  pointerDown(e) {
    if (!this.doc || e.button !== 0 || e.target.closest('.chrome, .modal')) return;
    try {
      this.root.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic or already-released pointer */
    }
    if (this.zoom > 1) {
      this.drag = { pan: true, x: e.clientX, y: e.clientY, px: this.pan.x, py: this.pan.y };
      this.root.classList.add('panning');
      return;
    }
    const t = this.turn;
    if (t && t.phase === 'anim') this.finishNow();
    const r = this.regionAt(e.clientX, e.clientY);
    if (!r) return;
    const g = { x: e.clientX, y: e.clientY, t0: performance.now(), moved: 0, hist: [], up: false };
    this.drag = g;
    const startDrag = (nt) => {
      if (this.drag !== g) return;
      nt.grab = this.local(nt, g.x, g.y);
      nt.base = { ...nt.m };
      nt.phase = 'drag';
      if (g.up) this.release(g);
    };
    if (this.turn && this.turn.phase === 'peek' && this.turn.dir === r.dir) {
      startDrag(this.turn);
      return;
    }
    if (this.turn) this.end(false);
    if (this.preparing) return;
    this.preparing = true;
    this.prepare(r.dir).then((nt) => {
      this.preparing = false;
      if (!nt || this.drag !== g) return;
      this.begin(nt, r.cornerY, 'drag');
      startDrag(nt);
    }, () => (this.preparing = false));
  }

  pointerMove(e, leaving = false) {
    if (!this.doc) return;
    const g = this.drag;
    if (g && g.pan) {
      this.pan.x = g.px + e.clientX - g.x;
      this.pan.y = g.py + e.clientY - g.y;
      this.clampPan();
      this.positionBook();
      return;
    }
    const t = this.turn;
    if (g) {
      g.moved = Math.max(g.moved, Math.hypot(e.clientX - g.x, e.clientY - g.y));
      g.hist.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      if (g.hist.length > 6) g.hist.shift();
      if (t && t.phase === 'drag' && t.grab) {
        const p = this.local(t, e.clientX, e.clientY);
        t.aim = { x: t.base.x + p.x - t.grab.x, y: t.base.y + p.y - t.grab.y };
      }
      return;
    }
    // hovering: peek at a corner
    if (this.zoom > 1 || this.preparing) return;
    const c = leaving ? null : this.cornerAt(e.clientX, e.clientY);
    if (t && t.phase === 'peek') {
      if (c && c.dir === t.dir && (c.cornerY === 'top') === (t.corner.y === 0)) {
        t.leaving = false;
        t.aim = this.peekTarget(t);
      } else {
        t.leaving = true;
        t.aim = { ...t.rest };
      }
    } else if (!t && c) {
      this.preparing = true;
      this.prepare(c.dir).then((nt) => {
        this.preparing = false;
        if (!nt || this.turn || this.drag) return;
        this.begin(nt, c.cornerY, 'peek');
        nt.aim = this.peekTarget(nt);
      }, () => (this.preparing = false));
    }
  }

  pointerUp(e) {
    const g = this.drag;
    if (!g) return;
    if (g.pan) {
      this.drag = null;
      this.root.classList.remove('panning');
      return;
    }
    g.up = true;
    g.upX = e.clientX;
    g.upT = performance.now();
    if (this.turn && this.turn.phase === 'drag') this.release(g);
  }

  release(g) {
    this.drag = null;
    const t = this.turn;
    if (!t) return;
    const click = g.moved < 6 && (g.upT ?? performance.now()) - g.t0 < 400;
    if (click) return this.commitAnimated(t);
    // velocity toward "done", in px per ms
    let v = 0;
    const h = g.hist;
    if (h.length >= 2) {
      const a = h[0], b = h[h.length - 1];
      const dt = Math.max(1, b.t - a.t);
      v = ((b.x - a.x) / dt) * (t.mirror ? -1 : 1) * (t.reverse ? 1 : -1);
      if (performance.now() - b.t > 120) v = 0;
    }
    const p = t.fold ? t.fold.progress : 0;
    const closeness = t.reverse ? 1 - p : p;
    const commit = closeness > 0.5 || (v > 0.3 && closeness > 0.04);
    const to = commit ? t.done : t.rest;
    const dist = Math.hypot(to.x - t.m.x, to.y - t.m.y);
    if (commit && this.getSettings().sound) playPageTurn(300);
    this.animateTo(commit, { dur: 160 + (420 * dist) / (2 * this.W), ease: easeOut });
  }

  pointerCancel() {
    if (this.drag && this.turn && this.turn.phase === 'drag') {
      this.drag = null;
      this.animateTo(false, { dur: 250, ease: easeOut });
    }
    this.drag = null;
  }

  // ---------- wheel / trackpad ----------
  handleWheel(e) {
    if (!this.doc || e.target.closest('.chrome, .modal')) return;
    e.preventDefault();
    if (e.ctrlKey) {
      // pinch
      this.wheel.pinch = (this.wheel.pinch || 0) - e.deltaY;
      if (Math.abs(this.wheel.pinch) > 40) {
        this.zoomBy(Math.sign(this.wheel.pinch));
        this.wheel.pinch = 0;
      }
      return;
    }
    if (this.zoom > 1) {
      this.pan.x -= e.deltaX;
      this.pan.y -= e.deltaY;
      this.clampPan();
      this.positionBook();
      return;
    }
    const w = this.wheel, now = performance.now();
    const gap = now - w.last;
    w.last = now;
    if (w.locked) {
      if (gap > 180) w.locked = false; // a new gesture has started
      else return;
    }
    const horiz = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    w.acc += horiz ? e.deltaX : e.deltaY * 0.6;
    if (gap > 300) w.acc = horiz ? e.deltaX : e.deltaY * 0.6;
    if (Math.abs(w.acc) > 60) {
      this.keyboardTurn(w.acc > 0 ? 'next' : 'prev');
      w.acc = 0;
      w.locked = true;
    }
  }

  // ---------- keyboard ----------
  handleKey(e) {
    if (!this.doc || e.target.closest?.('input, .modal') || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) this.next();
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || (k === ' ' && e.shiftKey)) this.prev();
    else if (k === 'Home') this.first();
    else if (k === 'End') this.last();
    else return;
    e.preventDefault();
  }
}

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
