// Pure page-layout logic. Pages are 1-based.
// Double mode: the cover (page 1) sits alone on the right; after that even pages
// are on the left and odd pages on the right, like a printed book.

const clamp = (p, n) => Math.max(1, Math.min(n, Math.round(p) || 1));

export function spreadStart(page, mode) {
  if (mode === 'single' || page <= 1) return Math.max(1, page);
  return page % 2 === 0 ? page : page - 1;
}

export function spreadFor(page, numPages, mode) {
  const p = clamp(page, numPages);
  if (mode === 'single') return { left: null, right: p };
  if (p === 1) return { left: null, right: 1 };
  const left = spreadStart(p, mode);
  return { left, right: left + 1 <= numPages ? left + 1 : null };
}

export function nextPage(page, numPages, mode) {
  const p = clamp(page, numPages);
  if (mode === 'single') return p + 1 <= numPages ? p + 1 : null;
  const s = spreadStart(p, mode);
  const next = s === 1 ? 2 : s + 2;
  return next <= numPages ? next : null;
}

export function prevPage(page, numPages, mode) {
  const p = clamp(page, numPages);
  if (mode === 'single') return p > 1 ? p - 1 : null;
  const s = spreadStart(p, mode);
  if (s === 1) return null;
  return s === 2 ? 1 : s - 2;
}

const margins = (vw, vh) => ({ mx: Math.max(40, vw * 0.045), my: Math.max(28, vh * 0.05) });

export function chooseMode(vw, vh, aspect) {
  if (vw < 700 || vw < vh) return 'single';
  const { mx, my } = margins(vw, vh);
  const availW = vw - 2 * mx, availH = vh - 2 * my;
  const doubleH = Math.min(availH, availW / (2 * aspect));
  const singleH = Math.min(availH, availW / aspect);
  return doubleH >= singleH * 0.75 ? 'double' : 'single';
}

export function fitBook(vw, vh, aspect, mode, zoom = 1) {
  const count = mode === 'double' ? 2 : 1;
  const { mx, my } = margins(vw, vh);
  const availW = vw - 2 * mx, availH = vh - 2 * my;
  const h = Math.min(availH, availW / (count * aspect)) * zoom;
  const pageH = Math.round(h);
  const pageW = Math.round(h * aspect);
  return {
    pageW,
    pageH,
    x: Math.round((vw - count * pageW) / 2),
    y: Math.round((vh - pageH) / 2),
  };
}
