// Settings + recent books, saved as one JSON file in the app's data folder.
import fs from 'node:fs';
import path from 'node:path';
import { defaultState, sanitizeState } from '../src/store-core.js';

export * from '../src/store-core.js';

export function loadState(file) {
  try {
    return sanitizeState(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return defaultState();
  }
}

export function saveState(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, file); // atomic replace so a crash never leaves half a file
}
