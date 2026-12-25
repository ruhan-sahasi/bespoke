#!/usr/bin/env node
// Takes pictures of a piece while it is being made: any part, at any size, after any press, several on one sheet.
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { launch, pressAll, runAgain } from "./lib/chrome.mjs";
import { scrolledPast } from "./lib/collect.mjs";
import { hideWords } from "./lib/pixels.mjs";
import { lendOfficeFonts } from "./lib/officefonts.mjs";
import { address, ensureDir, guess, open, scratch, spelled } from "./lib/sources.mjs";
import { drawing } from "./lib/stand.mjs";
import { longGrounds, lowerBars, openUp } from "./lib/whole.mjs";

const HELP = `node snap.mjs FILE [FILE ...] --out PICTURE.jpg [options]

  FILE              .html, .svg, .pptx, .pdf, a URL, a slides folder or a picture. Several files stand side by side
  --of SELECTOR     only what matches, each match as a picture of its own: "section", "#chart", ".card:nth-child(2)"
  --only 2,5-7      of those matches or pages, only these
  --crop X,Y,W,H    only this part of each of them, or of the page, counted from its first screen
  --size WxH        the window, 1440x900 when left out. Several stand side by side: 390x844,1440x900
  --full            the whole length of the page, and of what scrolls inside it, not only the first screen
  --zoom N          drawn N times as large, to see whether the details are clean
  --press "A ; B"   press first: CSS selectors with ; between them. "#play ; wait 5" looks 5 seconds after the press
  --no-words        without its words, to see what the picture does alone
  --dark            in the dark theme
  --print           as it prints
  --cols N          how many stand beside each other

Everything asked for comes on one sheet, at most 1600 px wide, so one look is enough. A name that ends in .png gives a PNG.`;

const args = process.argv.slice(2),
  opt = {},
  files = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (["--full", "--no-words", "--dark", "--print", "--help"].includes(a)) opt[a.slice(2)] = true;
  else if (a.startsWith("--")) opt[a.slice(2)] = args[++i];
  else files.push(a);
}

const stop = message => {
  const before = opt.out && existsSync(opt.out) ? `. ${opt.out} is still the picture from before` : "";
  console.error(`bespoke snap: ${message.replace(/\.$/, before && "")}${before}`);
  process.exit(2);
};

if (opt.help || !files.length) {
  console.log(HELP);
  process.exit(opt.help ? 0 : 2);
}
if (!opt.out) stop("--out says where the picture goes, like --out look.jpg");

const known = ["out", "of", "only", "crop", "size", "full", "zoom", "press", "no-words", "dark", "print", "cols", "help"],
  strange = Object.keys(opt).find(k => !known.includes(k));
if (strange) stop(`there is no --${strange}. See --help`);

const numbers = (text, n, what) => {
    const v = String(text).split(/[x,]/).map(Number);
    if (v.length !== n || v.some(x => !Number.isFinite(x))) stop(`${what} is not ${text}`);
    return v;
  },
  sizes = (opt.size || "1440x900").split(",").map(s => numbers(s, 2, "--size takes a width and a height, like 1440x900, so it")),
  crop = opt.crop && numbers(opt.crop, 4, "--crop takes four numbers, X,Y,W,H, so it"),
  zoom = opt.zoom ? numbers(opt.zoom, 1, "--zoom takes one number, so it")[0] : 0,
  presses = (opt.press || "").split(";").map(s => s.trim()).filter(Boolean),
  only = opt.only && new Set(String(opt.only).split(",").flatMap(s => {
    const [a, b = a] = s.split("-").map(Number);
    return Array.from({ length: Math.max(0, b - a) + 1 }, (_, i) => a + i);
  })),
  out = resolve(opt.out),
  format = /\.png$/i.test(out) ? "png" : "jpeg",
  WIDE = 1600,
  TALL = 3200,
  LONG = 12000; // as much of a page as fits into one picture

// A drawing or a picture is given a page to stand on.
function stand(source) {
  if (source.pages)
    return source.pages.map(p => `<img src="${typeof p === "string" ? pathToFileURL(resolve(p)).href : `data:image/png;base64,${Buffer.from(p.data || p).toString("base64")}`}">`);
  return source.type === "svg" ? [drawing(source.path).svg] : null;
}

// Where each picture lies on the page, and how far the page goes on from there: its whole length, or the window as it stands.
const window = full => `((full, root) => {
  const wide = Math.max(root.scrollWidth, innerWidth), high = Math.max(root.scrollHeight, document.body?.scrollHeight || 0),
    [x, y] = full ? [0, 0] : [scrollX, scrollY];
  return [{ at: [x, y, innerWidth, full ? high : innerHeight], room: [wide - x, high - y] }];
})(${!!full}, document.documentElement)`;

// The same for everything that matches, or only for one of them. What lies further down in an area that scrolls is brought
// into sight, and then only as much of it counts as shows there.
const matches = (selector, one = null) => `(async (what, one) => {
  let all = [];
  try { all = [...document.querySelectorAll(what)]; } catch { return []; }
  all = all.filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  const step = (from, to, start, length) => from >= start && to <= start + length ? 0 : to - from > length ? from - start : (from + to - length) / 2 - start,
    shown = e => new Promise(ok => {
      const watch = new IntersectionObserver(([x]) => { watch.disconnect(); ok(x.intersectionRect); }, { root: document, rootMargin: "999999px" });
      watch.observe(e);
      setTimeout(() => ok(e.getBoundingClientRect()), 2000);
    }),
    found = [];
  for (const e of one === null ? all : all.slice(one, one + 1)) {
    let areas = 0, moved = false, svg = e;
    while (svg.ownerSVGElement) svg = svg.ownerSVGElement;
    for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const c = getComputedStyle(p), a = p.getBoundingClientRect(), r = e.getBoundingClientRect();
      if (!/auto|scroll/.test(c.overflowX + c.overflowY) || (p.scrollHeight <= p.clientHeight && p.scrollWidth <= p.clientWidth)) continue;
      areas++;
      const by = { left: step(r.left, r.right, a.left + p.clientLeft, p.clientWidth), top: step(r.top, r.bottom, a.top + p.clientTop, p.clientHeight) };
      if (!by.left && !by.top) continue;
      p.scrollBy({ ...by, behavior: "instant" });
      moved = true;
    }
    const s = await shown(svg), r = e.getBoundingClientRect(),
      [l, t, right, b] = areas ? [Math.max(r.left, s.left), Math.max(r.top, s.top), Math.min(r.right, s.right), Math.min(r.bottom, s.bottom)] : [r.left, r.top, r.right, r.bottom],
      size = [right - l, b - t];
    found.push({ at: [l + scrollX, t + scrollY, ...size], room: size, whole: [r.width, r.height], areas, moved, gone: !(s.width * s.height > 0) || Math.min(...size) < 1 });
  }
  return found;
})(${JSON.stringify(selector)}, ${one})`;

const onlyThese = numbers => `--only ${spelled(numbers).replace(/ to /g, "-").replace(/, /g, ",")}`;

const pictures = [],
  said = new Set(),
  notes = new Set();
let browser;

try {
  const sources = [];
  for (const f of files) {
    const source = await open(f, only && !opt.of ? n => only.has(n) : undefined),
      { held, length, missing } = source.pages || {};
    if (held && !length) throw new Error(`--only ${opt.only} leaves nothing: ${f} has ${held} page${held > 1 ? "s" : ""}`);
    if (missing?.length) notes.add(`${missing.length} of the ${held} pages of ${f} could not be drawn: ${spelled(missing)}. ${onlyThese(missing)} tries again`);
    sources.push(source);
  }
  const flat = opt["no-words"] ? sources.findIndex(s => s.pages) : -1;
  if (flat >= 0) throw new Error(`${files[flat]} can only be shown as it is, so its words cannot be covered. Give the HTML it was made from`);
  browser = await launch();

  for (const source of sources) {
    const parts = stand(source);
    let { url } = source;
    if (parts) {
      const f = join(scratch("snap"), "stand.html");
      // What a drawing names lies beside the drawing, and not beside this page.
      writeFileSync(f, `<!doctype html><meta charset="utf-8"><base href="${address(source.path)}"><style>body{margin:0;background:#fff}figure{margin:0;width:max-content}img,svg{display:block}</style>${parts.map(p => `<figure>${p}</figure>`).join("")}`);
      url = pathToFileURL(f).href;
    }
    const selector = opt.of || (parts ? "figure > *" : source.selector);
    for (const n of source.hidden || []) notes.add(`slide ${n} is hidden when the deck is shown`);

    for (const [w, h] of sizes) {
      const page = await browser.newPage({ fresh: presses.length > 0 });
      await page.size(w, h, { mobile: w < 600 });
      await page.media({ scheme: opt.dark ? "dark" : "light", print: !!opt.print });
      await page.goto(url, { settle: 120 });
      const tone = opt.dark ? "dark" : "light"; // only when its rules know it: the page may have themes of its own
      if (new RegExp(`\\[data-theme\\s*[~|^$*]?=\\s*["']?${tone}\\b`).test(await page.rules()))
        await page.eval(`document.documentElement.hasAttribute("data-theme") && document.documentElement.setAttribute("data-theme", "${tone}")`);
      if (!parts && guess(source) === "slides") await lendOfficeFonts(page);
      if (!parts) await page.rest(5000);
      const lost = await pressAll(page, presses);
      if (lost) throw new Error(`nothing matches “${lost}”`);
      if (!parts && (opt.full || selector)) await page.eval(scrolledPast); // what is further down may come in with the scrolling
      if (opt.full && !selector) {
        for (const s of (await openUp(page, w, h, { mobile: w < 600 })) || []) notes.add(`${s}, stay out of sight`);
        await page.eval(longGrounds);
        await page.eval(lowerBars);
      }
      if (opt["no-words"]) await page.eval(hideWords);

      const measure = () => page.eval(selector ? matches(selector) : window(opt.full));
      let found = await measure();
      if (!found.length) throw new Error(`nothing matches “${selector}”`);
      if (found.some(p => p.moved)) {
        await page.rest(3000); // something may appear only now, or be fetched
        found = await measure();
      }
      const many = found.length > 1,
        called = n => (selector ? `“${selector}”${many ? ` ${n}` : ""}` : "the page");
      const numbers = opt.of ? [] : source.pages?.numbers || []; // a page keeps the number it has in its file
      found = found.map((p, i) => ({ ...p, n: numbers[i] || i + 1 })).filter(p => !only || only.has(p.n));
      if (!found.length) throw new Error(`--only ${opt.only} leaves nothing`);
      const away = found.filter(p => p.gone).map(p => `${called(p.n)} is out of sight: something around it cuts it off. --press what brings it up first`);
      found = found.filter(p => !p.gone);
      if (!found.length) throw new Error(away[0]);
      for (const a of away) notes.add(a);

      for (const { at, room, whole = room, areas, n } of found) {
        let [x, y, W, H] = at;
        for (const [i, side, long] of [[0, "width", "wide"], [1, "height", "high"]])
          if (whole[i] - room[i] > 1) {
            const more = [w, h];
            more[i] += Math.ceil(whole[i] - room[i]);
            notes.add(`${called(n)} is ${Math.round(whole[i])} px ${long} and only ${Math.round(room[i])} px of it show in the area it scrolls in. --size ${more.join("x")} shows all of it, if that area grows with the window`);
          }
        const below = Math.round(room[1] - H);
        if (!selector && !crop && !opt.full && below > 4) notes.add(`the page goes on for ${below} px below this. --full shows all of it`);
        if (crop) [x, y, W, H] = [x + crop[0], y + crop[1], Math.min(crop[2], room[0] - crop[0]), Math.min(crop[3], room[1] - crop[1])];
        if (W < 1 || H < 1) throw new Error(`--crop ${opt.crop} lies outside ${called(n)}`);
        if (H > LONG) {
          const [cx, cy] = crop || [0, 0];
          notes.add(`${crop ? "this part" : called(n)} is ${Math.round(H)} px long, and the picture shows the first ${LONG} px. --crop ${[cx, cy + LONG, Math.round(W), Math.round(H - LONG)]} shows the rest`);
          H = LONG;
        }
        const label = [
          files.length > 1 && source.name,
          sizes.length > 1 && `${w} x ${h}`,
          (selector && (found.length > 1 || only)) && `${n}`
        ].filter(Boolean).join(", ");
        pictures.push({ page, x, y, W, H, n, label, again: areas ? matches(selector, n - 1) : null });
      }
      for (const p of page.problems) said.add(`${p.kind}: ${p.text}`);
    }
  }

  // Alone it is taken as it is. Several are laid out first, so that each is drawn at the size it will have.
  const alone = pictures.length === 1,
    wide = pictures.reduce((s, p) => s + p.W / p.H, 0) / pictures.length > 1,
    n = pictures.length,
    cols = Math.min(n, +opt.cols || (wide ? (n <= 4 ? 2 : n <= 9 ? 3 : 4) : n <= 4 ? n : n <= 10 ? 5 : 7)),
    GAP = 14,
    cell = Math.floor((WIDE - GAP * (cols + 1)) / cols),
    widths = pictures.map(p => p.W),
    // Things of different widths, like a phone and a laptop, keep their true size beside each other.
    mixed = !opt.cols && Math.max(...widths) > Math.min(...widths) * 1.25,
    inOneRow = (WIDE - GAP * (n + 1)) / widths.reduce((a, b) => a + b, 0),
    area = pictures.reduce((sum, p) => sum + p.W * p.H, 0),
    shared = inOneRow > 0.45 ? inOneRow : Math.min((WIDE - 2 * GAP) / Math.max(...widths), Math.sqrt((WIDE * 1500) / area));

  for (const p of pictures) {
    const most = alone ? Math.min(2400 / p.W, TALL / p.H) : Math.min(mixed ? shared : cell / p.W, TALL / p.H);
    p.scale = Math.min(zoom || (alone ? 1 : most), alone ? most : zoom ? 2400 / p.W : most, 8);
    if (p.again) {
      // another one of them may have been scrolled to since
      const [{ at }] = await p.page.eval(p.again);
      [p.x, p.y] = [at[0] + (crop?.[0] || 0), at[1] + (crop?.[1] || 0)];
    }
    p.data = await p.page.shot({ clip: { x: p.x, y: p.y, width: p.W, height: p.H, scale: p.scale }, format, quality: 80 });
  }

  let data = pictures[0].data,
    size = [pictures[0].W * pictures[0].scale, pictures[0].H * pictures[0].scale],
    fit = n;
  if (!alone) {
    const page = await browser.newPage(),
      f = join(scratch("snap"), "sheet.html"),
      figures = pictures.map(p =>
        `<figure><img src="data:image/${format};base64,${p.data.toString("base64")}" style="width:${Math.min(mixed ? WIDE - 2 * GAP : cell, Math.round(p.W * p.scale))}px">${p.label ? `<figcaption>${p.label.replace(/[<&]/g, "")}</figcaption>` : ""}</figure>`);
    writeFileSync(f, `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#8b8b8b;color:#fff;font:13px/1.2 Arial,sans-serif}main{width:${mixed ? WIDE : cols * cell + GAP * (cols + 1)}px;box-sizing:border-box;padding:${GAP}px;display:${mixed ? "flex;flex-wrap:wrap" : `grid;grid-template-columns:repeat(${cols},${cell}px)`};gap:${GAP}px;align-items:start}figure{margin:0}img{display:block}figcaption{padding-top:4px}</style><main>${figures.join("")}</main>`);
    await page.size(WIDE, 900);
    await page.goto(pathToFileURL(f).href, { settle: 60 });
    // After the first row, one that goes beyond the end of the sheet is left out as a whole.
    size = await page.eval(`(main => {
      const all = [...main.children], over = all.find(f => f.offsetTop > all[0].offsetTop && f.offsetTop + f.offsetHeight > 6000),
        end = over ? over.offsetTop : main.offsetHeight;
      return [main.offsetWidth, Math.min(end, 6000), all.filter(f => f.offsetTop < end).length];
    })(document.querySelector("main"))`);
    fit = size.pop();
    const others = files.length > 1 || sizes.length > 1 ? "Give fewer files or sizes at once" : `${onlyThese(pictures.slice(fit).map(p => p.n))} shows the others`;
    if (fit < n) notes.add(`the sheet is full after ${fit} of the ${n} pictures. ${others}`);
    data = await page.shot({ clip: { x: 0, y: 0, width: size[0], height: size[1] }, format, quality: 80 });
  }

  ensureDir(dirname(out));
  writeFileSync(out, data);
  console.log(`${out}: ${fit === 1 ? "1 picture" : `${fit} pictures`}, ${size.map(Math.round).join(" x ")} px`);
  for (const s of notes) console.log(`  ${s}.`);
  for (const s of said) console.log(`  something went wrong in the page: ${s}`);
} catch (e) {
  await browser?.close();
  runAgain(e);
  stop(e.message);
}
await browser.close();
