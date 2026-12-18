import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultState, mergeSettings, upsertRecent, setProgress, removeRecent, loadState, saveState } from '../main/store.js';

const book = (id, extra = {}) => ({ id, path: `/b/${id}.pdf`, title: id, numPages: 100, cover: '', ...extra });

describe('store', () => {
  it('has the design defaults', () => {
    expect(defaultState().settings).toEqual({ tone: 'cream', warmth: 0.15, brightness: 1, sound: true });
    expect(defaultState().recents).toEqual([]);
  });

  it('merges saved settings over defaults and drops junk', () => {
    const s = mergeSettings({ tone: 'night', bogus: 1, warmth: 'hot' });
    expect(s).toEqual({ tone: 'night', warmth: 0.15, brightness: 1, sound: true });
    expect(mergeSettings({ tone: 'purple' }).tone).toBe('cream');
  });

  it('puts a newly opened book first and keeps its progress when reopened (moved file)', () => {
    let st = defaultState();
    st = upsertRecent(st, book('a'));
    st = setProgress(st, 'a', 42);
    st = upsertRecent(st, book('b'));
    st = upsertRecent(st, book('a', { path: '/moved/a.pdf' }));
    expect(st.recents.map((r) => r.id)).toEqual(['a', 'b']);
    expect(st.recents[0].lastPage).toBe(42);
    expect(st.recents[0].path).toBe('/moved/a.pdf');
  });

  it('keeps at most 30 books', () => {
    let st = defaultState();
    for (let i = 0; i < 35; i++) st = upsertRecent(st, book(`b${i}`));
    expect(st.recents.length).toBe(30);
    expect(st.recents[0].id).toBe('b34');
  });

  it('ignores nonsense progress values and repairs them on load', () => {
    let st = upsertRecent(defaultState(), book('a'));
    st = setProgress(st, 'a', { x: 1 });
    expect(st.recents[0].lastPage).toBe(1);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-'));
    const file = path.join(dir, 'state.json');
    fs.writeFileSync(file, JSON.stringify({ recents: [{ id: 'a', path: '/a.pdf', lastPage: { x: 3 } }] }));
    expect(loadState(file).recents[0].lastPage).toBe(1);
  });

  it('removes a book', () => {
    let st = upsertRecent(defaultState(), book('a'));
    expect(removeRecent(st, 'a').recents).toEqual([]);
  });

  it('round-trips through disk and survives a corrupt file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-'));
    const file = path.join(dir, 'state.json');
    expect(loadState(file)).toEqual(defaultState());
    const st = setProgress(upsertRecent(defaultState(), book('a')), 'a', 7);
    saveState(file, st);
    expect(loadState(file).recents[0].lastPage).toBe(7);
    fs.writeFileSync(file, '{not json');
    expect(loadState(file)).toEqual(defaultState());
  });
});
