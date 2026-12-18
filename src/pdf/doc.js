// PDF loading and on-demand page rendering with a byte-budgeted LRU cache.
import * as pdfjs from '../../node_modules/pdfjs-dist/build/pdf.min.mjs';
import { drawToned } from '../book/tone.js';

const BASE = new URL('../../node_modules/pdfjs-dist/', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = BASE + 'build/pdf.worker.min.mjs';

const CACHE_BYTES = 260 * 1024 * 1024;
const MAX_SIDE = 8192;

export class Doc {
  static async open(bytes, { onPassword } = {}) {
    const task = pdfjs.getDocument({
      data: bytes,
      cMapUrl: BASE + 'cmaps/',
      cMapPacked: true,
      standardFontDataUrl: BASE + 'standard_fonts/',
      wasmUrl: BASE + 'wasm/',
      iccUrl: BASE + 'iccs/',
    });
    task.onPassword = (update, reason) => {
      Promise.resolve(onPassword ? onPassword(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD) : null).then((pw) => {
        if (pw == null) task.destroy();
        else update(pw);
      });
    };
    const pdf = await task.promise;
    const doc = new Doc(pdf);
    doc.task = task;
    const first = await pdf.getPage(1);
    const vp = first.getViewport({ scale: 1 });
    doc.aspect = vp.width / vp.height;
    try {
      const meta = await pdf.getMetadata();
      doc.title = (meta?.info?.Title || '').trim() || null;
    } catch {
      doc.title = null;
    }
    return doc;
  }

  constructor(pdf) {
    this.pdf = pdf;
    this.numPages = pdf.numPages;
    this.fingerprint = (pdf.fingerprints && pdf.fingerprints[0]) || String(pdf.numPages);
    this.cache = new Map(); // key -> {promise, bytes}
    this.bytes = 0;
    this.queue = [];
    this.busy = false;
    this.scratch = document.createElement('canvas');
  }

  key(n, w, h, tone) {
    return `${n}|${w}x${h}|${tone}`;
  }

  // Already rendered and ready? (for synchronous swaps)
  peek(n, w, h, tone) {
    const e = this.cache.get(this.key(n, w, h, tone));
    return e && e.canvas ? e.canvas : null;
  }

  /** Render page n onto a w×h (device pixel) sheet of paper, toned. */
  render(n, w, h, tone, { priority = false } = {}) {
    const k = this.key(n, w, h, tone);
    const hit = this.cache.get(k);
    if (hit) {
      this.cache.delete(k); // LRU touch
      this.cache.set(k, hit);
      return hit.promise;
    }
    const entry = { canvas: null, bytes: w * h * 4 };
    entry.promise = new Promise((resolve, reject) => {
      const job = { n, w, h, tone, k, resolve, reject, entry };
      if (priority) this.queue.unshift(job);
      else this.queue.push(job);
    });
    entry.promise.catch(() => this.cache.get(k) === entry && this.cache.delete(k));
    this.cache.set(k, entry);
    this.pump();
    return entry.promise;
  }

  /** Drop queued (not started) jobs that are no longer wanted, e.g. after a resize. */
  discardQueued(keep) {
    this.queue = this.queue.filter((j) => {
      if (keep(j)) return true;
      this.cache.delete(j.k);
      j.reject(new Error('stale'));
      return false;
    });
  }

  async pump() {
    if (this.busy) return;
    this.busy = true;
    while (this.queue.length) {
      const job = this.queue.shift();
      try {
        job.entry.canvas = await this.draw(job);
        this.bytes += job.entry.bytes;
        this.evict(job.k);
        job.resolve(job.entry.canvas);
      } catch (e) {
        job.reject(e);
      }
    }
    this.busy = false;
  }

  evict(keepKey) {
    for (const [k, e] of this.cache) {
      if (this.bytes <= CACHE_BYTES) break;
      if (k === keepKey || !e.canvas) continue;
      this.cache.delete(k);
      this.bytes -= e.bytes;
      e.canvas.width = e.canvas.height = 0; // release GPU memory now
    }
  }

  async draw({ n, w, h, tone }) {
    const page = await this.pdf.getPage(n);
    const vp1 = page.getViewport({ scale: 1 });
    // fit the page inside the sheet, centred (mixed page sizes / landscape pages)
    const scale = Math.min(w / vp1.width, h / vp1.height);
    const vp = page.getViewport({ scale });
    const s = this.scratch;
    if (s.width !== w || s.height !== h) {
      s.width = w;
      s.height = h;
    }
    const sctx = s.getContext('2d');
    sctx.fillStyle = '#fff';
    sctx.fillRect(0, 0, w, h);
    const ox = Math.round((w - vp.width) / 2), oy = Math.round((h - vp.height) / 2);
    await page.render({
      canvas: s,
      canvasContext: sctx,
      viewport: vp,
      transform: [1, 0, 0, 1, ox, oy],
      background: '#ffffff',
    }).promise;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    drawToned(out.getContext('2d'), s, w, h, tone);
    return out;
  }

  async thumbnail(width = 260) {
    const page = await this.pdf.getPage(1);
    const vp1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: width / vp1.width });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: vp }).promise;
    return c.toDataURL('image/jpeg', 0.82);
  }

  destroy() {
    this.queue.forEach((j) => j.reject(new Error('closed')));
    this.queue = [];
    for (const e of this.cache.values()) if (e.canvas) e.canvas.width = e.canvas.height = 0;
    this.cache.clear();
    // PDF.js frees the document (and its worker) through the loading task
    if (this.task) this.task.destroy();
    else this.pdf.destroy?.();
  }
}

/** Sheet size in device pixels for a page box of cssW×cssH, kept under GPU limits. */
export function sheetSize(cssW, cssH, dpr) {
  let s = dpr;
  const big = Math.max(cssW, cssH) * s;
  if (big > MAX_SIDE) s *= MAX_SIDE / big;
  return { w: Math.max(1, Math.round(cssW * s)), h: Math.max(1, Math.round(cssH * s)) };
}
