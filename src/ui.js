// Small UI helpers: modal prompt, toast, icons.

export const icons = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  warm: '<svg viewBox="0 0 24 24"><path d="M12 3c2.5 3 4.5 5.6 4.5 9a4.5 4.5 0 01-9 0c0-1.7.7-3.1 1.8-4.5.4 1.3 1.2 2 2.2 2.3C11.2 7.6 11.4 5.2 12 3z"/></svg>',
  soundOn: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12"/></svg>',
  soundOff: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
  fullscreen: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M3 5.5C5.5 4 9 4 12 6c3-2 6.5-2 9-.5V19c-2.5-1.5-6-1.5-9 .5-3-2-6.5-2-9-.5z"/><path d="M12 6v13.5"/></svg>',
};

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Resolves to the entered string, or null when cancelled. */
export function promptModal({ title, message = '', type = 'text', placeholder = '', okLabel = 'OK', value = '', min, max }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <form class="modal" autocomplete="off">
        <h2>${escapeHtml(title)}</h2>
        ${message ? `<p>${escapeHtml(message)}</p>` : ''}
        <input name="v" type="${type}" placeholder="${escapeHtml(placeholder)}" value="${escapeHtml(value)}"
          ${min != null ? `min="${min}"` : ''} ${max != null ? `max="${max}"` : ''} />
        <div class="modal-actions">
          <button type="button" class="btn ghost" data-cancel>Cancel</button>
          <button type="submit" class="btn primary">${escapeHtml(okLabel)}</button>
        </div>
      </form>`;
    document.body.appendChild(wrap);
    const input = wrap.querySelector('input');
    const done = (v) => {
      wrap.remove();
      resolve(v);
    };
    wrap.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      done(input.value);
    });
    wrap.querySelector('[data-cancel]').addEventListener('click', () => done(null));
    wrap.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') done(null);
    });
    wrap.addEventListener('pointerdown', (e) => e.target === wrap && done(null));
    requestAnimationFrame(() => {
      input.focus();
      input.select();
    });
  });
}

let toastTimer = 0;
export function toast(msg, ms = 3200) {
  let t = document.querySelector('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
