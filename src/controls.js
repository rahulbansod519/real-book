// Reader controls: a thin top bar and a page scrubber that fade in near the
// screen edges and fade out after 2 s without mouse movement.
import { icons } from './ui.js';
import { TONES } from './book/tone.js';

const HIDE_MS = 2000;
const EDGE = 90;

export class Controls {
  constructor(root, h) {
    this.root = root;
    this.h = h;
    const top = document.createElement('div');
    top.className = 'chrome top';
    top.innerHTML = `
      <button class="btn back" title="Bookshelf (⌘L)">${icons.back}<span>Bookshelf</span></button>
      <div class="title"></div>
      <div class="tools">
        <div class="tones" role="radiogroup" aria-label="Paper">
          ${Object.entries(TONES)
            .map(([k, t]) => `<button class="tone" data-tone="${k}" title="${t.label} paper" style="--c:${t.paper};--i:${t.ink}"><i>Aa</i></button>`)
            .join('')}
        </div>
        <label class="slider" title="Warmth (less blue light)">${icons.warm}<input type="range" data-k="warmth" min="0" max="1" step="0.01" /></label>
        <label class="slider" title="Brightness">${icons.sun}<input type="range" data-k="brightness" min="0.4" max="1" step="0.01" /></label>
        <button class="btn icon sound" title="Page sound (M)"></button>
        <button class="btn icon fs" title="Full screen">${icons.fullscreen}</button>
      </div>`;
    const bottom = document.createElement('div');
    bottom.className = 'chrome bottom';
    bottom.innerHTML = `<span class="pages"></span><input type="range" class="scrub" min="1" value="1" step="1" /><span class="of"></span>`;
    root.append(top, bottom);
    this.top = top;
    this.bottom = bottom;
    this.titleEl = top.querySelector('.title');
    this.scrub = bottom.querySelector('.scrub');
    this.pagesEl = bottom.querySelector('.pages');
    this.ofEl = bottom.querySelector('.of');
    this.soundBtn = top.querySelector('.sound');

    top.querySelector('.back').onclick = () => h.onShelf();
    top.querySelector('.fs').onclick = () => h.onFullscreen();
    this.soundBtn.onclick = () => h.onSound();
    top.querySelectorAll('.tone').forEach((b) => (b.onclick = () => h.onTone(b.dataset.tone)));
    top.querySelectorAll('.slider input').forEach((inp) => (inp.oninput = () => h.onSetting(inp.dataset.k, Number(inp.value))));
    this.scrub.oninput = () => (this.pagesEl.textContent = h.labelFor(Number(this.scrub.value)));
    this.scrub.onchange = () => h.onScrub(Number(this.scrub.value));

    // give keyboard focus back to the book, so arrows / Space turn pages again
    top.addEventListener('click', (e) => e.target.closest('button')?.blur());
    for (const inp of root.querySelectorAll('.chrome input[type=range]')) inp.addEventListener('change', () => inp.blur());

    this.hover = false;
    for (const c of [top, bottom]) {
      c.addEventListener('pointerenter', () => (this.hover = true));
      c.addEventListener('pointerleave', () => (this.hover = false));
    }
    this.onMove = (e) => this.moved(e);
  }

  activate() {
    window.addEventListener('pointermove', this.onMove);
    this.show(true);
  }

  deactivate() {
    window.removeEventListener('pointermove', this.onMove);
    clearTimeout(this.timer);
    document.body.classList.remove('idle');
    this.root.classList.remove('chrome-on');
  }

  moved(e) {
    document.body.classList.remove('idle');
    const nearEdge = e.clientY < EDGE || e.clientY > window.innerHeight - EDGE;
    if (nearEdge || this.hover) this.show();
    this.armHide();
  }

  show(briefly = false) {
    this.root.classList.add('chrome-on');
    if (briefly) this.armHide(HIDE_MS + 1200);
  }

  armHide(ms = HIDE_MS) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.hover || document.activeElement?.closest?.('.chrome')) return this.armHide();
      this.root.classList.remove('chrome-on');
      document.body.classList.add('idle');
    }, ms);
  }

  update({ title, page, numPages, label, settings }) {
    if (title != null) this.titleEl.textContent = title;
    if (numPages != null) {
      this.scrub.max = String(numPages);
      this.ofEl.textContent = `of ${numPages}`;
    }
    if (page != null && document.activeElement !== this.scrub) this.scrub.value = String(page);
    if (label != null) this.pagesEl.textContent = label;
    if (settings) {
      this.top.querySelectorAll('.tone').forEach((b) => b.classList.toggle('on', b.dataset.tone === settings.tone));
      this.top.querySelectorAll('.slider input').forEach((inp) => {
        if (document.activeElement !== inp) inp.value = String(settings[inp.dataset.k]);
      });
      this.soundBtn.innerHTML = settings.sound ? icons.soundOn : icons.soundOff;
      this.soundBtn.classList.toggle('off', !settings.sound);
    }
  }
}
