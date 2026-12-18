// The bookshelf start screen.
import { icons, escapeHtml } from './ui.js';

export class Shelf {
  constructor(root, { onOpen, onOpenDialog, onRemove, onFind }) {
    this.root = root;
    root.innerHTML = `
      <header class="shelf-head">
        <h1>Your Bookshelf</h1>
        <p class="sub">Pick up where you left off, or open a new book.</p>
      </header>
      <div class="books"></div>
      <p class="shelf-hint">Tip: drop a PDF anywhere on this window to open it.</p>`;
    this.books = root.querySelector('.books');
    this.books.addEventListener('click', (e) => {
      const card = e.target.closest('[data-id], [data-add]');
      if (!card) return;
      if (card.dataset.add != null) return onOpenDialog();
      const rec = this.recents.find((r) => r.id === card.dataset.id);
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'remove') onRemove(rec);
      else if (act === 'find') onFind(rec);
      else if (!card.classList.contains('missing')) onOpen(rec);
    });
    this.recents = [];
  }

  render(recents, missing = new Set()) {
    this.recents = recents;
    this.root.classList.toggle('empty', recents.length === 0);
    const cards = recents.map((r) => {
      const gone = missing.has(r.id);
      const pct = r.numPages > 1 ? Math.round(((r.lastPage - 1) / (r.numPages - 1)) * 100) : 0;
      const cover = r.cover ? `<img src="${r.cover}" alt="" draggable="false" />` : `<div class="nocover">${escapeHtml(r.title)}</div>`;
      return `
        <div class="card${gone ? ' missing' : ''}" data-id="${escapeHtml(r.id)}" title="${escapeHtml(r.title)}">
          <div class="cover-wrap">
            <div class="cover">${cover}
              ${gone ? '<span class="badge">File missing</span>' : `<span class="ribbon" style="--p:${pct}%"></span>`}
              <button class="x" data-act="remove" title="Remove from shelf">${icons.close}</button>
            </div>
          </div>
          <div class="caption">
            <div class="t">${escapeHtml(r.title)}</div>
            ${gone
              ? '<div class="acts"><button class="link" data-act="find">Find…</button><button class="link" data-act="remove">Remove</button></div>'
              : `<div class="p">${r.lastPage > 1 ? `Page ${r.lastPage} of ${r.numPages}` : `${r.numPages} pages · not started`}</div>`}
          </div>
        </div>`;
    });
    cards.push(`
      <div class="card add" data-add>
        <div class="cover-wrap"><div class="cover"><span>${icons.plus}</span><em>Open a PDF…</em></div></div>
        <div class="caption"><div class="p">⌘O</div></div>
      </div>`);
    this.books.innerHTML = cards.join('');
  }
}
