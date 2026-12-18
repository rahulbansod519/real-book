// Settings + recent books: pure state functions shared by the Electron main
// process and the browser version.

const TONES = ['white', 'cream', 'sepia', 'night'];
export const MAX_RECENTS = 30;

export function defaultState() {
  return { settings: { tone: 'cream', warmth: 0.15, brightness: 1, sound: true }, recents: [] };
}

const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function mergeSettings(saved = {}) {
  const d = defaultState().settings;
  return {
    tone: TONES.includes(saved.tone) ? saved.tone : d.tone,
    warmth: num(saved.warmth, 0, 1, d.warmth),
    brightness: num(saved.brightness, 0.4, 1, d.brightness),
    sound: typeof saved.sound === 'boolean' ? saved.sound : d.sound,
  };
}

// A book is identified by its PDF fingerprint, so a moved file keeps its place.
export function upsertRecent(state, book) {
  const old = state.recents.find((r) => r.id === book.id);
  const entry = { lastPage: 1, ...old, ...book, openedAt: Date.now() };
  if (old && book.lastPage == null) entry.lastPage = old.lastPage;
  return { ...state, recents: [entry, ...state.recents.filter((r) => r.id !== book.id)].slice(0, MAX_RECENTS) };
}

export function setProgress(state, id, page) {
  if (!Number.isInteger(page) || page < 1) return state;
  return { ...state, recents: state.recents.map((r) => (r.id === id ? { ...r, lastPage: page } : r)) };
}

export function removeRecent(state, id) {
  return { ...state, recents: state.recents.filter((r) => r.id !== id) };
}

export function sanitizeState(raw) {
  return {
    settings: mergeSettings(raw && raw.settings),
    recents: raw && Array.isArray(raw.recents)
      ? raw.recents
          .filter((r) => r && typeof r.id === 'string' && typeof r.path === 'string')
          .map((r) => ({ ...r, lastPage: Number.isInteger(r.lastPage) && r.lastPage > 0 ? r.lastPage : 1 }))
          .slice(0, MAX_RECENTS)
      : [],
  };
}
