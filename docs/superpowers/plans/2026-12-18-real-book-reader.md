# Real Book Reader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Electron Mac app that shows a PDF as a realistic open book with a WebGL page curl, paper tones and resume-where-you-left-off.

**Architecture:** Electron main process (window, menu, file IO, JSON store) talks to a renderer through a preload bridge (`window.bookApi`). The renderer is plain ES modules with no bundler, served over a privileged `app://` protocol. Static pages are pixel-exact 2D canvases in the DOM, so text stays sharp. A transparent WebGL canvas on top draws only the turning leaf and its shadows. The renderer also runs in a normal browser through a web shim of `bookApi` (the design's "option 2" and the browser test harness).

**Tech Stack:** Electron, pdfjs-dist, electron-builder, vitest, pdf-lib (dev only, to generate a sample book).

**Spec:** `docs/superpowers/specs/2026-12-18-real-book-reader-design.md`

## Global Constraints

- Offline only. Books never leave the computer.
- Text sharpness wins over effects: canvas backing size = CSS size × devicePixelRatio, positioned on whole pixels.
- Page turn runs at 60 fps: curl math in the vertex shader, no per-frame allocation.
- First spread of a 500-page PDF in about 2 s: render on demand, cache at most 12 page canvases (LRU).
- Cover alone on the right. Even pages on the left, odd on the right (double mode).
- Defaults: paper Cream, warmth 0.15, brightness 1, sound on, start full screen, dark wood desk.
- Controls fade after 2000 ms with no mouse movement. The cursor hides too.
- Electron security: contextIsolation true, nodeIntegration false, sandboxed preload.

## Review Focus

1. Odd page counts and 1-page PDFs: the last spread is a lone left page, and a 1-page PDF never turns → `layout.test.js`.
2. Rapid key presses during a turn: the current turn finishes instantly and the next one starts, and pages never desync → `reader` turn queue (manual check in the browser harness).
3. Dragging the corner past the spine or off the page: the fold stays attached at the spine (clamp) → `curl.test.js`.
4. A file that was moved and reopened: progress is found again by PDF fingerprint → `store.test.js`.
5. Window resize mid-read: the spread stays the same and pages re-render sharp after 150 ms → manual check.

---

### Task 1: Project, store, layout (pure logic + tests)

**Files:** `package.json`, `main/store.js`, `src/book/layout.js`, `test/store.test.js`, `test/layout.test.js`

**Produces:**
- `store.js`: `defaultState()`, `mergeSettings(saved)`, `upsertRecent(state, {id,path,title,numPages,cover}) → state` (dedupes by `id`, newest first, max 30 entries), `setProgress(state, id, page) → state`, `removeRecent(state, id) → state`, `loadState(file)`, `saveState(file, state)`.
- `layout.js`: `spreadFor(page, numPages, mode) → {left, right}` (null for an empty side); `spreadStart(page, mode)`; `nextPage(page, numPages, mode)` / `prevPage(page, numPages, mode)` (return null at the ends); `chooseMode(vw, vh, aspect) → 'double'|'single'`; `fitBook(vw, vh, aspect, mode, zoom) → {pageW, pageH, x, y}` (whole pixels).

Tests: `spreadFor(1,10,'double')` → `{left:null,right:1}`, `spreadFor(3,10,'double')` → `{left:2,right:3}`, `spreadFor(10,10,'double')` → `{left:10,right:null}`, `nextPage(1,1,'double')` → null, `chooseMode(800,1200,0.7)` → 'single', `upsertRecent` dedupes and keeps 30.

### Task 2: PDF rendering + paper tone

**Files:** `src/pdf/doc.js`, `src/book/tone.js`, `test/tone.test.js`

**Produces:** `openPdf(bytes, onPassword) → Doc` with `doc.numPages`, `doc.fingerprint`, `doc.title`, `doc.aspect(page)`, `doc.renderPage(page, cssW, dpr, tone) → Promise<HTMLCanvasElement>` (LRU of 12, cancels stale renders), `doc.thumbnail(width) → dataURL`. `tone.js`: `TONES` (white `#fbfaf6`, cream `#f3ead6`, sepia `#e6d2ad`, night: ink `#d6cdbd` on paper `#1d1b18`), `applyTone(ctx, w, h, tone, grain)` using canvas composite ops (multiply / invert+hue-rotate+screen).

### Task 3: WebGL curl

**Files:** `src/book/curl.js`, `src/book/gl.js`, `test/curl.test.js`

**Produces:** `computeFold(corner, mouse, W, H) → {nx, ny, px, py, r, progress}`. Fold line is the perpendicular bisector adjusted for the cylinder: `d0 = (D + πr)/2`, `r = rMax·sin(π·progress)`, `rMax = 0.09·W`, mouse clamped to within W of the spine point on the corner's row. `curlPoint(x, y, fold) → {x, y, z}` (the JS twin of the shader). `class CurlRenderer(canvas)`: `setTextures(front, back)`, `draw(fold, rect, mirrored)`, `clear()`.
Tests: a fold with progress 0 leaves points unchanged; a point beyond the cylinder lands at `z = 2r` mirrored; a mouse dragged far past the spine is clamped to the circle of radius W.

### Task 4: Reader, shelf, controls, sound, web shim

**Files:** `src/index.html`, `src/styles.css`, `src/app.js`, `src/reader.js`, `src/shelf.js`, `src/controls.js`, `src/sound.js`, `src/desk.js`, `src/api.js`

Reader: static left/right canvases plus edge stacks plus a gutter overlay. Turns by drag (outer 30% of a page), click, keys, wheel/swipe (threshold 60 px of deltaX or 100 px of deltaY, 350 ms lockout), and corner-peek on hover. Turn animation lasts 650 ms, ease-in-out. A new turn during an animation finishes the current one first. Progress is saved 400 ms after each turn.

### Task 5: Electron shell + packaging

**Files:** `main/main.js`, `main/preload.cjs`, `build/icon` (generated)

`app://` protocol, full-screen window, menu (Open ⌘O, Bookshelf ⌘L, Go to Page ⌘G, Zoom ⌘+/⌘−/⌘0), `open-file` and drag-drop, IPC `readFile`, `exists`, `state:get/set`, `openDialog`, `pathForFile`. `BOOK_OPEN` / `BOOK_CAPTURE` env variables for automated screenshots. electron-builder `--mac --dir` produces `Real Book.app` with the `.pdf` association.

### Task 6: Verify

Generate `samples/sample-book.pdf` (pdf-lib, 60 pages). Run unit tests. Drive the browser harness: open the book, turn with keys, drag the corner mid-curl and take a screenshot, check all 4 tones, zoom, single mode on a narrow window. Launch the real Electron app with capture. Build the .app.
