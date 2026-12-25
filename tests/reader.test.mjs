// Opening a PowerPoint file that something else made. Quick Look, which draws it on a Mac, makes mistakes that would be
// blamed on the deck, so the reader mends them. What is expected here is what the file says. One unit is one point.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "../skills/bespoke/scripts/lib/chrome.mjs";
import { officeFonts } from "../skills/bespoke/scripts/lib/officefonts.mjs";
import { open } from "../skills/bespoke/scripts/lib/sources.mjs";
import { tmp } from "./tmp.mjs";

const skip = process.platform === "darwin" ? false : "only on a Mac",
  Pptx = createRequire(import.meta.url)(
    join(dirname(fileURLToPath(import.meta.url)), "../skills/bespoke/scripts/vendor/pptxgen.cjs")
  );

let browser, slides;

// The lines of every text, and every box, picture and table row, on each slide.
const read = `[...document.querySelectorAll("div.slide")].map(slide => {
  const o = slide.getBoundingClientRect(), at = r => ({ l: r.left - o.left, t: r.top - o.top, r: r.right - o.left, b: r.bottom - o.top, w: r.width, h: r.height }),
    words = [], walk = document.createTreeWalker(slide, 4);
  while (walk.nextNode()) {
    const n = walk.currentNode; if (!n.data.trim()) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    words.push({ text: n.data, ...at(range.getBoundingClientRect()), lines: [...range.getClientRects()].map(at), size: parseFloat(getComputedStyle(n.parentElement).fontSize) });
  }
  return { words, rows: [...slide.querySelectorAll("tr")].map(e => at(e.getBoundingClientRect())),
    boxes: [...slide.querySelectorAll("div")].map(e => ({ ...at(e.getBoundingClientRect()), line: parseFloat(getComputedStyle(e).borderTopWidth), colour: getComputedStyle(e).borderTopColor })).filter(b => b.line),
    pictures: [...slide.querySelectorAll("img")].map(e => { const f = e.parentElement === slide ? e : e.parentElement, s = getComputedStyle(f); return { img: at(e.getBoundingClientRect()), frame: at(f.getBoundingClientRect()), cut: s.overflow, radius: s.borderTopLeftRadius, opacity: getComputedStyle(e).opacity, turn: s.transform }; }) };
})`;

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, expected about ${b}`),
  word = (i, t) => slides[i].words.find(w => w.text.replace(/\s+/g, " ").includes(t)) || assert.fail(`no "${t}" among ${slides[i].words.map(w => w.text).join(" | ")}`),
  mid = r => [(r.l + r.r) / 2, (r.t + r.b) / 2];

before(async () => {
  if (skip) return;
  const p = new Pptx(),
    dir = tmp("reader"),
    out = join(dir, "deck.pptx"),
    // 20 by 10 red points, the left half blue
    svg = join(dir, "half.svg");
  writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#f00"/><rect width="100" height="100" fill="#00f"/></svg>');
  p.layout = "LAYOUT_WIDE";
  const say = (s, t, o) => s.addText(t, { fontSize: 12, fontFace: "Arial", margin: 0, ...o });

  // 0: margins. Boxes of 200 by 100 points; the library takes left, right, bottom, top.
  let s = p.addSlide();
  const margin = [10, 30, 6, 20],
    box = (i, j) => ({ x: (50 + i * 250) / 72, y: (20 + j * 130) / 72, w: 200 / 72, h: 100 / 72 });
  ["top", "middle", "bottom"].forEach((valign, i) =>
    ["left", "center", "right"].forEach((align, j) => say(s, `${valign} ${align}`, { ...box(i, j), valign, align, margin, fill: { color: "DDEEFF" } }))
  );

  // 1: more words than the box holds, and words that may not wrap
  s = p.addSlide();
  const many = "far too many words for a box as low as the one they were given to stand in";
  ["top", "middle", "bottom"].forEach((valign, i) => say(s, `${valign} ${many}`, { x: 1 + i * 4, y: 1.5, w: 2, h: 0.4, valign }));
  ["left", "center", "right"].forEach((align, i) => say(s, `${align} never wrapped`, { x: 1 + i * 4, y: 4, w: 0.7, h: 0.4, align, wrap: false }));

  // 2: marks and numbers before a line
  s = p.addSlide();
  const long = "goes on for long enough to need a second line";
  say(s, [{ text: `dotted ${long}`, options: { bullet: { indent: 20 }, breakLine: true } }, { text: "after", options: {} }], { x: 1, y: 1, w: 2.5, h: 2, valign: "top" });
  say(s, `counted ${long}`, { x: 5, y: 1, w: 2.5, h: 2, valign: "top", bullet: { type: "number", indent: 24 } });
  const from = (numberStartAt, style) => ({ bullet: { type: "number", indent: 30, style, numberStartAt }, breakLine: true });
  say(s, "second step", { x: 5, y: 4, w: 2.5, h: 0.5, valign: "top", ...from(2) });
  say(s, ["third step", "fourth step"].map(text => ({ text, options: from(3, "romanUcPeriod") })), { x: 5, y: 5, w: 2.5, h: 1, valign: "top" });

  // 3: outlines, one in a colour of the theme
  s = p.addSlide();
  s.addShape(p.ShapeType.rect, { x: 1, y: 1, w: 2, h: 1, fill: { color: "FFFFFF" }, line: { color: p.SchemeColor.accent2, width: 4 } });
  say(s, "framed", { x: 5, y: 1, w: 2, h: 1, valign: "middle", align: "center", line: { color: "0000FF", width: 2 } });

  // 4: turned words
  s = p.addSlide();
  say(s, "up the side", { x: 1, y: 3, w: 3, h: 0.5, rotate: 270, align: "center", valign: "middle" });
  say(s, "a little askew", { x: 5, y: 3, w: 3, h: 0.5, rotate: 10, align: "center", valign: "middle" });
  say(s, "written upwards", { x: 10, y: 2, w: 0.5, h: 3, vert: "vert270", align: "center", valign: "middle" });

  // 5: pictures cut, rounded, faded, turned
  s = p.addSlide();
  s.addImage({ path: svg, x: 1, y: 1, w: 2, h: 1, sizing: { type: "crop", x: 0, y: 0, w: 1, h: 1 } });
  s.addImage({ path: svg, x: 5, y: 1, w: 2, h: 1, rounding: true, transparency: 40 });
  s.addImage({ path: svg, x: 9, y: 1, w: 2, h: 1, rotate: 90 });

  // 6: a table whose rows are taller than its frame says, and raised letters
  s = p.addSlide();
  s.addTable([["one"], ["two"], ["three"]], { x: 1, y: 1, w: 4, rowH: [0.5, 0.5, 1.5], fontSize: 12 });
  say(s, [{ text: "10 m" }, { text: "2", options: { superscript: true } }, { text: " of CO" }, { text: "2", options: { subscript: true } }], { x: 7, y: 1, w: 4, h: 1, fontSize: 30 });

  await p.writeFile({ fileName: out });
  const source = await open(out);
  browser = await launch();
  const page = await browser.newPage();
  await page.size(1000, 900);
  await page.goto(source.url);
  slides = await page.eval(read);
});
after(() => browser?.close());

test("words keep the margins of their box", { skip }, () => {
  ["top", "middle", "bottom"].forEach((valign, i) =>
    ["left", "center", "right"].forEach((align, j) => {
      const w = word(0, `${valign} ${align}`),
        x = 50 + i * 250,
        y = 20 + j * 130,
        [cx, cy] = mid(w);
      if (align === "left") near(w.l, x + 10, 1.5, `left of ${w.text}`);
      if (align === "center") near(cx, x + 10 + 80, 1.5, `middle of ${w.text}`);
      if (align === "right") near(w.r, x + 200 - 30, 1.5, `right of ${w.text}`);
      if (valign === "top") near(w.t, y + 20, 2, `top of ${w.text}`);
      if (valign === "middle") near(cy, y + 20 + 37, 2, `middle of ${w.text}`);
      if (valign === "bottom") near(w.b, y + 100 - 6, 2, `foot of ${w.text}`);
    })
  );
});

test("words too many for their box spill out where the file has them spill", { skip }, () => {
  const [top, middle, bottom] = ["top", "middle", "bottom"].map(v => word(1, `${v} far`));
  assert.ok(middle.lines.length >= 3);
  near(top.t, 108, 2, "from the top down");
  near(mid(middle)[1], 108 + 14.4, 2, "evenly above and below");
  near(bottom.b, 108 + 28.8, 2, "from the foot up");
});

test("a list counts from where the file says", { skip }, () => {
  const { words } = slides[2],
    number = t => words[words.findIndex(w => w.text.includes(t)) - 1].text;
  assert.deepEqual(["counted", "second step", "third step", "fourth step"].map(number), ["1.", "2.", "III.", "IV."]);
});

test("words that may not wrap stay on one line and keep their side", { skip }, () => {
  const [left, center, right] = ["left", "center", "right"].map(v => word(1, `${v} never`));
  for (const w of [left, center, right]) assert.equal(w.lines.length, 1, w.text);
  near(left.l, 72, 1.5, "left");
  near(mid(center)[0], 360 + 25.2, 1.5, "centre");
  near(right.r, 648 + 50.4, 1.5, "right");
});

test("a dot or a number stands at the edge and the words one step in", { skip }, () => {
  for (const [mark, text, x, step] of [["•", "dotted", 72, 20], ["1.", "counted", 360, 24]]) {
    const w = word(2, text);
    near(word(2, mark).l, x, 1.5, `the mark ${mark}`);
    assert.ok(w.lines.length >= 2);
    for (const line of w.lines) near(line.l, x + step, 1.5, `a line of "${text}"`);
  }
});

test("outlines have their own colour and thickness and lie on the edge", { skip }, () => {
  const [thick, thin] = slides[3].boxes.sort((a, b) => a.l - b.l);
  assert.deepEqual([thick.line, thick.colour], [4, "rgb(237, 125, 49)"]);
  assert.deepEqual([thin.line, thin.colour], [2, "rgb(0, 0, 255)"]);
  near(thick.l, 72 - 2, 0.6, "left");
  near(thick.w, 144 + 4, 0.6, "width");
  near(mid(word(3, "framed"))[0], 432, 1.5, "words stay in the middle");
});

test("turned words are turned", { skip }, () => {
  const up = word(4, "up the side"),
    askew = word(4, "a little askew"),
    along = word(4, "written upwards");
  assert.equal(up.lines.length, 1);
  assert.ok(up.h > 3 * up.w, `${up.w} by ${up.h}`);
  near(mid(up)[0], 180, 2, "across");
  near(mid(up)[1], 234, 2, "down");
  assert.ok(askew.h > 20 && askew.h < 40, `${askew.w} by ${askew.h}`);
  assert.ok(along.h > 3 * along.w, `${along.w} by ${along.h}`);
  near(mid(along)[0], 738, 2, "across");
  near(mid(along)[1], 252, 2, "down");
});

test("pictures are cut, rounded, faded and turned as the file says", { skip }, () => {
  const [cut, faded, turned] = slides[5].pictures.sort((a, b) => a.frame.l - b.frame.l);
  near(cut.frame.w, 72, 1.5, "frame");
  near(cut.img.w / cut.img.h, 2, 0.05, "the picture keeps its shape");
  assert.equal(cut.cut, "hidden");
  assert.equal(faded.radius, "50%");
  near(+faded.opacity, 0.6, 0.01, "faded");
  assert.ok(turned.frame.h > 1.8 * turned.frame.w, "turned");
});

test("table rows are as tall as the file says", { skip }, () => {
  const [a, b, c] = slides[6].rows;
  near(a.h, 36, 2, "first");
  near(b.h, 36, 2, "second");
  near(c.h, 108, 3, "third");
});

test("raised and lowered letters are small and off the line", { skip }, () => {
  const [up, down] = slides[6].words.filter(w => w.text.trim() === "2"),
    base = word(6, "10 m");
  assert.ok(up.size < 21 && down.size < 21, `${up?.size} and ${down?.size}`);
  assert.ok(mid(up)[1] < mid(base)[1] - 3, "raised");
  assert.ok(mid(down)[1] > mid(base)[1] + 3, "lowered");
});

test("upright words stay upright when PowerPoint brings only the italics of a face", { skip: !officeFonts().size && "no PowerPoint here" }, () => {
  // macOS has the upright ones of these, so PowerPoint leaves them out of its own folder
  for (const [name, file] of [["arial narrow", "Arial Narrow"], ["trebuchet ms", "Trebuchet MS"], ["comic sans ms", "Comic Sans MS"]]) {
    const f = officeFonts().get(name);
    if (!f || !existsSync(`/System/Library/Fonts/Supplemental/${file}.ttf`)) continue;
    assert.ok(f.files.some(x => !x.italic && !x.bold), `${name}: ${f.files.map(x => x.path).join(", ")}`);
    assert.ok(f.files.some(x => !x.italic && x.bold), `${name}, bold: ${f.files.map(x => x.path).join(", ")}`);
  }
});

test("a hidden slide is drawn too, so that those after it keep their number and their repairs", { skip }, async () => {
  const dir = tmp("hidden"),
    deck = async hidden => {
      const p = new Pptx(),
        f = join(dir, `${hidden ? "with" : "without"}.pptx`);
      p.layout = "LAYOUT_WIDE";
      p.addSlide().addText("First", { x: 1, y: 1, w: 4, h: 1, fontSize: 20 });
      if (hidden) {
        const s = p.addSlide();
        s.addText("Kept back", { x: 1, y: 1, w: 4, h: 1, fontSize: 20 });
        s.hidden = true;
      }
      const s = p.addSlide();
      s.addText("Hours by month", { x: 1, y: 3, w: 4, h: 0.6, rotate: 270, fontSize: 18 });
      s.addTable([["a"], ["b"], ["c"]], { x: 6, y: 1, w: 4, rowH: [0.5, 0.5, 3] });
      s.addShape("rect", { x: 11, y: 1, w: 1, h: 1, line: { color: "D00000", width: 12 } });
      await p.writeFile({ fileName: f });
      const source = await open(f),
        page = await browser.newPage();
      await page.size(1400, 900);
      await page.goto(source.url);
      return { source, slides: await page.eval(read) };
    },
    [a, b] = [await deck(true), await deck(false)];
  assert.deepEqual([a.source.hidden, b.source.hidden], [[2], []]);
  assert.deepEqual([a.slides.length, b.slides.length], [3, 2]);
  assert.match(a.slides[1].words[0].text, /Kept back/);
  assert.deepEqual(a.slides[2], b.slides[1]);
  assert.ok(a.slides[2].rows[2].h > 200, "the third row is three inches tall");
});
