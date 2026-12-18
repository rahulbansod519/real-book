# Real Book

Read any PDF as a real, open book on your Mac: two pages on a desk, paper texture,
a shadow at the spine, page edges that show how far you've read, and pages that
curl when you turn them.

## Run it

Needs macOS and Node.js 20 or newer.

```bash
git clone https://github.com/rahulbansod519/real-book.git
cd real-book
npm install
```

- **Run it:** `npm start` (or `npm start -- path/to/book.pdf`).
- **Build the Mac app:** `npm run build`, then drag `dist/mac-arm64/Real Book.app`
  into Applications. It isn't code-signed, so the first time, right-click it and
  choose **Open**.
- **In a browser:** `npm run web`, then open http://127.0.0.1:5178/.
- **Tests:** `npm test`.  A sample book is in `samples/sample-book.pdf`.

It opens full screen over the whole display. **Esc** or **⌃⌘F** leaves full screen.

## Reading

| Do this | To |
|---|---|
| Drag a page corner | Turn the page by hand (let go past halfway, or flick) |
| Click the outer edge of a page, → ← Space, or swipe on the trackpad | Turn a page |
| Hover a corner | Peek at the next page |
| Move the mouse to the top or bottom of the screen | Show the controls |
| ⌘O / drop a PDF on the window or the app icon | Open a book |
| ⌘L | Back to the bookshelf |
| ⌘G | Go to a page |
| ⌘+ ⌘− ⌘0, or pinch | Zoom (drag to move around while zoomed) |
| M | Page sound on or off |

The top bar holds the paper tone (White, Cream, Sepia, Night), warmth (less
blue light) and brightness. Your page in every book and your settings are
saved automatically. A book is recognised by its contents, so it keeps its place
even if you move the file.

## License

MIT. See [LICENSE](LICENSE).
