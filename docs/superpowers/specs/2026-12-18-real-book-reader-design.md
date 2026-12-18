# Real Book Reader — Design

Date: 2026-12-18
Status: Draft, waiting for approval

## Intent

A Mac app that turns the screen into a real, open book. You give it a PDF, and the
whole screen becomes a two-page book on a desk: paper texture, a shadow at the
spine, page edges that show how far through you are, and pages that curl when
you turn them.

Why: two things matter equally:
1. **The look and feel of a real book.**
2. **Reading comfort.** Less eye strain, and not feeling like you're at a computer.

Success: you open a book, the Mac disappears, and an hour later you're still
reading comfortably, then you reopen the app and you're back on the same page.

## Goals

- **Open a PDF** by dropping it on the window or app icon, or with ⌘O.
- **Bookshelf start screen:** shows recently opened books as covers (first-page
  thumbnails). Click one to resume where you stopped.
- **Two-page spread**, like an open book. Page 1 (the cover) shows alone on the
  right, as in a real book. Falls back to a single page when the window is narrow
  or portrait-shaped.
- **Realistic page turn:** drag a page corner and the page curls under your cursor
  with a moving shadow and a highlight on the bend. Let go past halfway and it
  turns. Let go earlier and it falls back.
- **Other ways to turn pages:** click the left or right edge, ←/→ or Space/⇧Space,
  or a two-finger trackpad swipe. All of them use the same curl animation.
- **Book body:** page-edge "stack" on each side that gets thicker or thinner with
  progress, a soft spine shadow, slight page curvature near the spine, a subtle
  paper grain, and a drop shadow onto the desk.
- **Desk background:** dim, warm and out of focus (dark wood by default) so the
  book is the only bright thing on screen.
- **Comfort controls:**
  - Paper tone: White / Cream (default) / Sepia / Night (dark paper, light text).
    Done by tinting the rendered page, so it works with any PDF.
  - Warmth slider (less blue light) and brightness slider.
  - Zoom: fit the book to the screen (default), plus zoom in/out (⌘+/⌘−).
- **Calm UI:** opens full screen. Controls (a thin top bar and a page scrubber at
  the bottom) appear only when the mouse moves near an edge, and fade after
  2 seconds of no movement. The cursor hides while you read.
- **Remembers:** last page per book, plus all settings, saved on the Mac.
- **Sharp text:** every visible page is rendered at the screen's real (Retina)
  resolution, and re-rendered when the window size or zoom changes.
- **Page-turn sound:** a soft paper sound on each turn, on by default, toggle with
  M.
- **Go to page:** drag the bottom scrubber, or ⌘G and type a page number.

## Non-goals (not in this version)

- EPUB or other formats. PDF only.
- Highlights, notes, bookmarks other than "last page".
- Cloud sync, accounts, an online store.
- Editing the PDF.
- Mac App Store distribution or code signing. It runs as a local app you build.

## Anti-goals (would count as failure even if it technically works)

- Blurry or soft text. Sharpness beats every effect.
- Stutter during a page turn. The curl must run at a smooth 60 fps on a normal
  MacBook, or it feels fake.
- UI clutter that keeps reminding you you're on a computer.
- Slow to open: a 500-page PDF should show its first spread in about 2 seconds,
  without loading the whole book first.

## Constraints

- This Mac: macOS 27, Node 22 and npm installed, no full Xcode.
- Everything runs offline. Books never leave the computer.
- Large PDFs (1000+ pages) must stay responsive: render pages on demand, and keep
  only a small cache of nearby pages.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **1. Electron app (web tech in a real Mac window)** | Best page-curl realism for the effort, sharp text with PDF.js at Retina scale. Large app (~150 MB). | **Chosen.** Best fit for "looks real" plus "comfortable", and works with the tools already on this Mac. |
| 2. Single web page, full screen in a browser | Nothing to install, but it lives in a browser tab and is weaker at remembering your place. | Not chosen. The book part is built so it would also work this way. |
| 3. Native Swift app (PDFKit) | Lightest, sharpest, best battery. Apple's built-in page curl looks flat, and a convincing one is a lot of custom work. Probably needs Xcode (10+ GB). | Not chosen. |

## How it's built (decided)

- **Shell:** Electron. One window, starts full screen, Dock icon, a `.pdf` file
  association so you can drop a PDF on the icon, and a minimal native menu
  (Open, Close Book, View, Window).
- **PDF rendering:** PDF.js (`pdfjs-dist`), run in a web worker. Pages are drawn
  to a canvas at `pageWidth × devicePixelRatio`.
- **Page curl:** a custom WebGL renderer. Each turning page is a mesh of triangles
  wrapped around a moving cylinder, which gives a true 3D curl with lighting.
  The front and back of the turning leaf are the two page images, so you see
  the next page appear under it and the back of the page you're turning.
  Shading: a darker inner fold, a highlight along the bend, and a shadow cast
  on the page below. The curl follows the cursor from whichever corner or edge
  you grab.
- **Storage:** a small JSON file in the app's data folder holds settings and the
  recent-books list (file path, title, last page, cover thumbnail).

Layout sketch (reading view, controls hidden):

```
┌──────────────────────────────────────────────────────────────┐
│  dim warm desk (blurred wood)                                │
│     ┌─────────────────────────┬─────────────────────────┐    │
│    ▐│                         ┃                         │▌   │
│    ▐│   left page             ┃   right page        ╱   │▌   │
│    ▐│   (cream paper,         ┃   (drag this     ╱      │▌   │
│    ▐│    PDF text)            ┃    corner to  ╱  curl   │▌   │
│    ▐│                         ┃    turn)    ╱           │▌   │
│     └─────────────────────────┴─────────────────────────┘    │
│      ▐ ▌ = page-edge stacks (thickness = progress)           │
│      ┃   = spine shadow                                      │
└──────────────────────────────────────────────────────────────┘
 Mouse near the top → thin bar: ← Shelf · Title · Paper tone · Sun · Sound
 Mouse near the bottom → page scrubber: "142–143 of 512"
```

## Edge cases (settled by me)

- **Scanned PDFs (pages that are only images):** handled the same way. Paper
  tones tint the image. Night mode inverts brightness but keeps the colors'
  hue, so photos don't turn into negatives.
- **Mixed page sizes or landscape pages:** each spread is sized to its larger
  page, and the smaller page is centered on blank paper.
- **A book on the shelf whose file was moved or deleted:** the cover shows a
  "file missing" badge, with options to find it again or remove it.
- **Password-protected PDFs:** ask for the password in a small dialog. It is
  never stored.
- **How you run it:** a build step produces `Real Book.app` that you drag into
  Applications. It isn't code-signed, so the first launch needs right-click →
  Open. `npm start` also runs it for development.

## Left to the builder

- Exact textures (paper grain, wood). Generate them in code or use small
  royalty-free images that ship with the app.
- Animation timing and easing for keyboard and click turns (around 600–800 ms
  feels natural).
- Render cache size and prefetch distance (at least ±2 spreads).
- How the cover thumbnails on the bookshelf are laid out.
- Electron security settings (context isolation on, no Node in the page, a
  preload bridge for file access).

## Your calls in this doc (please check)

These came from me, not from you, so correct anything that's wrong:
- A bookshelf start screen with recent books.
- Cream paper by default, with White, Sepia and Night options.
- Page-turn sound on by default.
- Opens full screen.
- PDF only for now: no EPUB, notes or highlights.
- Desk background is dark wood by default.
