// Generates samples/sample-book.pdf: an original 61-page book for testing
// (odd page count, a cover, chapters, an illustration and a landscape page).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../samples/sample-book.pdf');
const W = 432, H = 648; // 6 x 9 in

const paragraphs = [
  'The lighthouse at Merrow Point had not been lit for eleven years when Ada climbed its stairs with a lantern in one hand and a notebook in the other. The wind came through the broken panes in long, patient breaths, and the iron steps rang under her boots like the inside of a bell.',
  'She counted them as she went, because her grandfather had counted them, and because counting was a way of keeping fear in a box. One hundred and twelve. At the top, the great lens sat in its cradle, clouded with salt, still taller than she was.',
  'Below, the village was a scatter of yellow windows. Somewhere a dog barked twice and thought better of a third. The sea was doing what the sea always did at that hour, folding itself over and over, as if it were trying to remember something it had put down and lost.',
  'Ada opened the notebook. The first page held a drawing of the lens, labelled in a small, upright hand. The second held a list: oil, wick, cloth, patience. The third was blank except for a single sentence, underlined twice: A light is only useful if someone is looking for it.',
  'She sat with her back against the cold glass and read the sentence until it stopped being words. Then she took out the cloth and began, very slowly, to clean the lens, one prism at a time, the way you might comb the hair of someone who was asleep.',
  'By midnight her arms ached and the cloth was grey. By one, she could see her own lantern reflected in a hundred small curved mirrors, each holding a tiny flame, each flame leaning the same way, as though the whole room were listening to the same faint music.',
  'It was then that she noticed the boat. It sat far out beyond the reef, without a light of its own, turning slowly in a current that would, before morning, carry it onto the rocks that had given the point its name.',
  'There was no time to go down to the village, no time to wake anyone, no time for anything but the wick and the oil and the matches in her coat pocket, which she found, and dropped, and found again.',
];

const chapterTitles = ['One Hundred and Twelve Steps', 'The Notebook', 'Salt on the Glass', 'The Boat Without a Light', 'Morning'];

const doc = await PDFDocument.create();
doc.setTitle('The Quiet Lighthouse');
doc.setAuthor('Real Book sample');
const serif = await doc.embedFont(StandardFonts.TimesRoman);
const serifI = await doc.embedFont(StandardFonts.TimesRomanItalic);
const serifB = await doc.embedFont(StandardFonts.TimesRomanBold);
const ink = rgb(0.08, 0.07, 0.06);

function wrap(text, font, size, width) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(t, size) > width) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

// cover
{
  const p = doc.addPage([W, H]);
  p.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(0.11, 0.2, 0.3) });
  for (let i = 0; i < 9; i++) p.drawRectangle({ x: 0, y: 120 + i * 9, width: W, height: 3, color: rgb(0.16 + i * 0.012, 0.27, 0.38) });
  p.drawCircle({ x: W / 2, y: 380, size: 58, color: rgb(0.96, 0.82, 0.48) });
  p.drawRectangle({ x: W / 2 - 14, y: 160, width: 28, height: 190, color: rgb(0.93, 0.9, 0.84) });
  p.drawRectangle({ x: W / 2 - 18, y: 340, width: 36, height: 22, color: rgb(0.2, 0.15, 0.12) });
  const title = 'The Quiet Lighthouse';
  p.drawText(title, { x: (W - serifB.widthOfTextAtSize(title, 34)) / 2, y: 540, size: 34, font: serifB, color: rgb(0.97, 0.93, 0.85) });
  const sub = 'a short sample novel';
  p.drawText(sub, { x: (W - serifI.widthOfTextAtSize(sub, 16)) / 2, y: 510, size: 16, font: serifI, color: rgb(0.85, 0.82, 0.75) });
}

let pageNo = 1;
let para = 0;
const margin = 54, size = 11.5, lead = 16.5;
for (let ch = 0; ch < chapterTitles.length; ch++) {
  for (let k = 0; k < 12; k++) {
    pageNo++;
    if (pageNo === 31) {
      // a landscape illustration page
      const p = doc.addPage([H, W]);
      p.drawRectangle({ x: 40, y: 40, width: H - 80, height: W - 80, borderColor: ink, borderWidth: 1 });
      for (let i = 0; i < 14; i++) p.drawLine({ start: { x: 60, y: 120 + i * 4 * Math.sin(i) }, end: { x: H - 60, y: 120 + i * 6 }, thickness: 0.7, color: rgb(0.2, 0.3, 0.4) });
      p.drawCircle({ x: 480, y: 300, size: 40, color: rgb(0.95, 0.75, 0.35) });
      p.drawText('Fig. 1 — The reef at low tide (a landscape page)', { x: 60, y: 60, size: 12, font: serifI, color: ink });
      continue;
    }
    const p = doc.addPage([W, H]);
    let y = H - 70;
    if (k === 0) {
      p.drawText(`Chapter ${ch + 1}`, { x: margin, y: H - 130, size: 13, font: serifI, color: ink });
      p.drawText(chapterTitles[ch], { x: margin, y: H - 160, size: 24, font: serifB, color: ink });
      y = H - 210;
    }
    if (k === 5 && ch === 1) {
      p.drawRectangle({ x: margin, y: y - 190, width: W - 2 * margin, height: 180, color: rgb(0.86, 0.9, 0.93) });
      p.drawCircle({ x: W / 2, y: y - 100, size: 60, borderColor: rgb(0.2, 0.3, 0.45), borderWidth: 2 });
      p.drawText('The lens, from the notebook', { x: margin, y: y - 210, size: 10, font: serifI, color: ink });
      y -= 235;
    }
    while (y > 80) {
      const lines = wrap(paragraphs[para % paragraphs.length], serif, size, W - 2 * margin);
      if (y - lines.length * lead < 70) break;
      lines.forEach((ln, i) => {
        p.drawText(ln, { x: margin + (i === 0 ? 16 : 0), y, size, font: serif, color: ink });
        y -= lead;
      });
      y -= 6;
      para++;
    }
    const num = String(pageNo);
    p.drawText(num, { x: (W - serif.widthOfTextAtSize(num, 10)) / 2, y: 36, size: 10, font: serif, color: ink });
    p.drawText('THE QUIET LIGHTHOUSE', { x: (W - serif.widthOfTextAtSize('THE QUIET LIGHTHOUSE', 8)) / 2, y: H - 36, size: 8, font: serif, color: rgb(0.4, 0.38, 0.35) });
  }
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, await doc.save());
console.log(`wrote ${out} (${doc.getPageCount()} pages)`);
