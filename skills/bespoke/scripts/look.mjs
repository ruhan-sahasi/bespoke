#!/usr/bin/env node
// Draws a design the way its reader will see it, measures it, and says what to fix.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MARK, inWords, launch, pressAll, runAgain } from "./lib/chrome.mjs";
import { beforePress, measure, neverSeen, scrolledPast } from "./lib/collect.mjs";
import { findFrames, grab, owners, stack, turnThrough } from "./lib/deck.mjs";
import { inMm, mm, sheetsOf } from "./lib/paper.mjs";
import { decodePng, hex, hideWords, hueName, oklch, palette, parseHex, showWords } from "./lib/pixels.mjs";
import { craft, fontClass, sameness, signs, skeleton } from "./lib/judge.mjs";
import { film, sheets as filmSheets, told as filmTold, verdict } from "./lib/film.mjs";
import { lendOfficeFonts } from "./lib/officefonts.mjs";
import { moreToRead, reading } from "./lib/reading.mjs";
import { free, shelf } from "./lib/shelf.mjs";
import { ensureDir, guess, open, rasterPdf, scratch, spelled } from "./lib/sources.mjs";
import { stand } from "./lib/stand.mjs";
import { longGrounds, lowerBars, openUp, sample, windowsOf } from "./lib/whole.mjs";
import { partsOf } from "./lib/menu.mjs";
import * as ledger from "./lib/ledger.mjs";

const HELP = `node look.mjs <design> [options]

  <design>   .html or .svg file, http(s) URL, .pptx, .pdf, or a Claude Slides folder (project/)
  --as KIND  page | app | slides | print   (guessed when left out)
  --keep NAME "why"   accept one sign because the brief or brand asks for it (quote the words that ask), or one hint (·)
                    because it is right here, and say why in a few words. Of the faults (✗) at most two, and only
                    those of place, size or colour. NAME is what is printed, and what stands in brackets belongs to
                    it: --keep "low-contrast [wrong answer]" "why". Without them it covers the first view, and the
                    same words wherever they turn up again
  --hand ID         the hand it was dealt from (deal.mjs prints the whole command)
  --against FILE    the ordinary version of the same request (.html, .pptx, .pdf): two strangers compare it with yours, blind
  --beside FILE     the same words set plainly, to hold this against when there is no other version
  --request FILE    what the person asked for, in their words, for whoever checks a plain piece (the hand remembers it)
  --state NAME "WHAT TO PRESS"   look again after a press, on a page or an app: a CSS selector, or several with ; between them.
                    "#play ; wait 5" looks 5 seconds into what the press set going.
                    Repeat it for each thing that a press brings up (at most 8)
  --name TEXT       what to call it in the record of past designs
  --series NAME     part of a set that should match earlier pieces of the same set
  --theme light|dark   which theme the reader sees first (default: what this computer is set to)
  --out DIR         where to put the pictures (default: a temp folder). Files that others put there stay as they are
  --film            film a page in motion even while it has faults. Without faults it is filmed anyway
  --no-record       do not remember this design
  --json            machine-readable result

Exit code 0: ready to hand over. 1: something to fix, or a PDF or picture, which can only be looked at.
2: could not look.`;

const args = process.argv.slice(2),
  opt = { keep: {}, state: [] },
  rest = [],
  OPTION = /^--(as|hand|against|beside|request|name|series|theme|out|json|no-record|alone|parts|film|no-film|help)(?:=([^]*))?$/,
  stop = message => {
    console.error(`bespoke look: ${message}`);
    process.exit(2);
  };

for (let i = 0; i < args.length; i++) {
  const a = args[i],
    [, name, value] = OPTION.exec(a) || [];
  if (a === "--keep") {
    opt.keep[(args[++i] || "").replace(/ ×\d+/, "")] = args[++i] || "";
  } else if (a === "--state") {
    const what = args[++i] || "",
      presses = (args[++i] || "").split(";").map(s => s.trim()).filter(Boolean);
    opt.state.push({ name: what, presses });
  } else if (/^(json|no-record|alone|parts|film|no-film|help)$/.test(name)) opt[name] = true;
  else if (name) {
    if (value === undefined && (i + 1 >= args.length || OPTION.test(args[i + 1]))) stop(`--${name} needs something after it. See --help`);
    opt[name] = value ?? args[++i];
  } else if (/^--[a-z]/.test(a)) stop(`there is no ${a.split("=")[0]}. See --help`);
  else rest.push(a);
}

if (opt.help || !rest.length) {
  console.log(HELP);
  process.exit(opt.help ? 0 : 2);
}

const vague = opt.state.find(s => !s.presses.length);
if (vague) stop(`--state ${vague.name} needs a name and then what to press, like --state "wrong answer" "#choice-2"`);

// How much of a piece is looked at. What lies beyond is named in the result.
const MOST = 60, // slides or pages
  FAR = 70_000; // pixels down a page

const names = family => family.split(",").map(n => n.trim().replace(/^["']|["']$/g, "")),
  faceName = family => names(family)[0],
  GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|-apple-system|blinkmacsystemfont|ui-.*|inherit)$/i;

// Runs in the page. For every list of typefaces the element with the most letters in it, Latin letters and those of other
// scripts apart, because a list often names one typeface for the first and another for the second.
const WRITTEN = `(wanted => {
  const most = new Map(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const e = n.parentElement, all = n.nodeValue.match(/\\p{L}/gu)?.length || 0, latin = 2 * (n.nodeValue.match(/\\p{Script=Latin}/gu)?.length || 0) >= all;
    if (!all || !latin && all < 3 || !e.getClientRects().length) continue;
    const family = getComputedStyle(e).fontFamily, first = family.split(",")[0].trim().replace(/^["']|["']$/g, ""), key = latin ? first : family + "|";
    if (wanted.includes(first) && !(most.get(key)?.all >= all)) most.set(key, { e, family, latin, all });
  }
  return [...most.values()].sort((a, b) => b.latin - a.latin).map(({ e, family, latin }, i) => {
    e.setAttribute("data-bespoke-font", ((e.getAttribute("data-bespoke-font") || "") + " " + i).trim());
    return { family, latin, words: e.textContent.trim().replace(/\\s+/g, " ").slice(0, 26) };
  });
})`;

async function realFonts(page, view) {
  // Ask Chrome which typeface actually drew each family the design names.
  const wanted = [...new Set(view.texts.map(t => faceName(t.family)))].filter(n => !GENERIC.test(n)),
    bad = [],
    used = {},
    norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, ""),
    same = (a, b) => norm(a).includes(norm(b).slice(0, 12)) || norm(b).includes(norm(a).slice(0, 12));
  await page.cmd("DOM.enable");
  await page.cmd("CSS.enable");
  const { root } = await page.cmd("DOM.getDocument", { depth: 0 }),
    written = await page.eval(`${WRITTEN}(${JSON.stringify(wanted)})`);
  for (const [i, { family, latin, words }] of written.entries())
    try {
      const { nodeId } = await page.cmd("DOM.querySelector", { nodeId: root.nodeId, selector: `[data-bespoke-font~="${i}"]` });
      const { fonts } = await page.cmd("CSS.getPlatformFontsForNode", { nodeId });
      const top = fonts.sort((a, b) => b.glyphCount - a.glyphCount)[0],
        got = top?.familyName || "?",
        name = faceName(family);

      // a web font goes by the name the page gave it, not the one inside its file
      used[name] ??= top?.isCustomFont ? name : got;
      // Latin letters are meant for the first typeface of a list, those of another script for any that it names
      const meant = latin ? [name] : names(family).filter(n => !GENERIC.test(n));
      if (top?.isCustomFont || meant.some(n => same(got, n))) continue;
      const there = !latin && used[name] && same(used[name], name); // it draws the Latin letters of this very page
      bad.push(there ? `“${words}” is showing as ${got}: “${name}” has no such letters, so name a typeface after it that has them` : `“${name}” is showing as ${got}`);
    } catch {}
  await page.eval(
    `document.querySelectorAll("[data-bespoke-font]").forEach(e => e.removeAttribute("data-bespoke-font"))`
  );
  return { bad, used };
}

// `screen` is where the page is scrolled to, when only what is on the screen now is wanted. Words of the view that have
// a picture lying over them are covered when their place looks the same without them.
async function pixelsBehindText(page, w, h, { screen = null, view = null } = {}) {
  const scale = screen ? 1 : h > 5000 ? 0.4 : 0.6,
    doubtful = (view?.texts || []).filter(t => t.beneath).slice(0, 20),
    places = async () => {
      const list = [];
      for (const t of doubtful)
        list.push(decodePng(await page.shot({ format: "png", clip: { x: t.x, y: t.y, width: t.w, height: t.h, scale: 1 } })));
      return list;
    };
  await page.eval(hideWords);
  const img = screen ? decodePng(await page.shot({ format: "png" })) : await sample(page, { width: w, height: h, scale }),
    without = await places();
  await page.eval(showWords);
  for (const [i, p] of (await places()).entries()) {
    let same = p.w === without[i].w && p.h === without[i].h;
    for (let y = 0; same && y < p.h; y++)
      for (let x = 0; same && x < p.w; x++) {
        const [a, b] = [p.at(x, y), without[i].at(x, y)];
        same = Math.max(...[0, 1, 2].map(k => Math.abs(a[k] - b[k]))) < 10;
      }
    doubtful[i].covered = same;
  }
  if (!screen) return { img, scale };
  const [left, top] = screen;
  return {
    img: { w: img.w + left, h: img.h + top, at: (x, y) => img.at(x - left, y - top) },
    scale
  };
}

// The sheet holds every view, so one look is enough. It is no higher than a reader can take in.
const WIDE = 1500,
  HIGH = 3000;

// How high it becomes when its pictures stand in rows, each with a line of words under it.
const rowsHigh = cells => {
  let all = 28,
    x = 0,
    row = 0;
  for (const c of cells) {
    if (x && x + c.width > WIDE - 28) {
      all += row + 14;
      x = row = 0;
    }
    x += c.width + 14;
    row = Math.max(row, c.height + 20);
  }
  return all + row;
};

// As wide as something can be with so many beside each other.
const beside = n => Math.floor((WIDE - 28 - 14 * (n - 1)) / n);

// Slides or printed pages, `n` to a row, or as many more as it takes until all of them fit.
const inRows = (pages, n, others) => {
  for (; ; n++) {
    const width = beside(n),
      cells = pages.map(p => ({ label: `${p.n}`, data: p.data, width, height: Math.round(p.h * width / p.w) }));
    if (pages.length === 1 || n === 8 || rowsHigh([...cells, ...others]) <= HIGH) return cells;
  }
};

// The whole of a long page at a glance: columns between the other views, narrower the longer it is.
const overview = (data, w, h, ahead, behind, name = "whole page") => {
  for (let n = 3; ; n++) {
    const width = beside(n),
      all = h * width / w,
      cells = [...Array(Math.ceil(all / 900)).keys()].map(k => ({
        label: k ? "continued" : name,
        data,
        width,
        height: Math.min(900, Math.round(all - k * 900)),
        offset: k * 900
      }));
    if (n === 8 || rowsHigh([...ahead, ...cells, ...behind]) <= HIGH) return cells;
  }
};

async function sheet(browser, shots, title) {
  const page = await browser.newPage();
  const cells = shots
    .map(s => `<figure style="width:${s.width}px"><div style="height:${s.height}px"><img src="data:image/jpeg;base64,${s.data.toString("base64")}" style="width:100%;margin-top:${-(s.offset || 0)}px"></div><figcaption>${s.label}</figcaption></figure>`)
    .join("");
  const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;background:#8b8b8b;font:13px/1 -apple-system,Segoe UI,Arial;color:#fff}main{width:${WIDE}px;display:flex;flex-wrap:wrap;gap:14px;padding:14px;box-sizing:border-box;align-items:flex-start}figure{margin:0}figure div{overflow:hidden;background:#fff}figcaption{padding:5px 0 2px}</style><title>${title}</title><main>${cells}</main>`;
  const file = join(scratch("sheet"), "s.html");
  writeFileSync(file, html);
  await page.size(WIDE, 900);
  await page.goto(pathToFileURL(file).href, { settle: 80 });
  const H = await page.eval("document.querySelector('main').getBoundingClientRect().height");
  const data = await page.shot({ clip: { x: 0, y: 0, width: WIDE, height: Math.min(H, HIGH) }, quality: 84 });
  await page.close();
  return data;
}

// A picture of one page, brought to the width in which single views are kept.
const SINGLE = 1100;
async function drawnDown(page, src) {
  const file = join(scratch("one"), "p.html");
  writeFileSync(file, `<!doctype html><style>body{margin:0}img{display:block;width:${SINGLE}px}</style><img src="${src}">`);
  await page.size(SINGLE, 900);
  await page.goto(pathToFileURL(file).href, { settle: 40 });
  const h = await page.eval("document.images[0].getBoundingClientRect().height");
  return { data: await page.shot({ clip: { x: 0, y: 0, width: SINGLE, height: h } }), w: SINGLE, h };
}

// The page from one place down to another in parts of one height. A strip that is left over goes with the last of them.
async function strips(page, w, from, to, each) {
  const list = [];
  for (let y = from, h; y < to; y += h) {
    h = to - y > each + 40 ? each : to - y;
    list.push({ data: await page.shot({ clip: { x: 0, y, width: w, height: h } }), h });
  }
  return list;
}

// Windows of a page one under another, with a gap that tells them apart, `each` to a picture.
async function piled(browser, list, w, h, { each = 2, scale = 1 } = {}) {
  const page = await browser.newPage(),
    file = join(scratch("piled"), "p.html"),
    [across, down, gap] = [w, h, 20].map(n => Math.round(n * scale)),
    pictures = [];
  for (let i = 0; i < list.length; i += each) {
    const some = list.slice(i, i + each),
      tall = some.length * (down + gap) - gap;
    writeFileSync(file, `<!doctype html><style>body{margin:0;background:#8b8b8b}img{display:block;width:${across}px;height:${down}px;margin-bottom:${gap}px}</style>${some.map(d => `<img src="data:image/jpeg;base64,${d.toString("base64")}">`).join("")}`);
    await page.size(across, tall);
    await page.goto(pathToFileURL(file).href, { settle: 60 });
    pictures.push({ data: await page.shot(), h: tall });
  }
  await page.close();
  return pictures;
}

// A page many screens long: its strips as columns that stand side by side, `each` to a picture.
async function columns(browser, list, w, each = 5) {
  const page = await browser.newPage(),
    file = join(scratch("columns"), "c.html"),
    pictures = [];
  for (let i = 0; i < list.length; i += each) {
    const some = list.slice(i, i + each);
    writeFileSync(file, `<!doctype html><style>body{margin:0;background:#8b8b8b;display:flex;gap:20px;align-items:flex-start}img{width:${w}px;display:block}</style>${some.map(p => `<img src="data:image/jpeg;base64,${p.data.toString("base64")}">`).join("")}`);
    await page.size(some.length * (w + 20) - 20, Math.max(...some.map(p => p.h)));
    await page.goto(pathToFileURL(file).href, { settle: 60 });
    pictures.push(await page.shot());
  }
  await page.close();
  return pictures;
}

const started = Date.now();

const here = dirname(fileURLToPath(import.meta.url)),
  read = f => {
    try {
      return JSON.parse(readFileSync(f, "utf8"));
    } catch {
      return null;
    }
  };

const hand = opt.hand ? ledger.readHand(opt.hand) : null,
  remember = !!hand && !opt["no-record"]; // what was not dealt was not made here: a page to be made over, say
if (opt.hand && !hand)
  stop(`no hand called ${opt.hand}. To list the finished pieces with their hands: node "${join(here, "deal.mjs")}" past. Leave --hand out for something that was not dealt.`);
if (opt.request && !existsSync(opt.request)) stop(`there is no file ${opt.request}. Save what they asked for in it, word for word.`);
// A look takes a while, and the dealer may be at the hand meanwhile. So whatever is noted goes into its latest version.
const latest = () => ledger.readHand(hand.id) || hand;
if (hand && opt.request) ledger.saveHand({ ...latest(), request: (hand.request = ledger.ownWords(hand.id, opt.request)) });
const system = hand?.system
  ? (read(join(here, "..", "data", "systems.json")) || []).find(s => s.id === hand.system)
  : null;

// The typefaces it was told to use: those of the hand, or whichever ones the person's own brand names.
// The one for PowerPoint is a stand-in every computer has, so it was told only to slides.
const dealt = (system ? [system.type.display, system.type.text] : [])
    .flatMap(t => [t.web, (opt.as || hand.as) === "slides" && t.office, t.mac])
    .filter(Boolean)
    .map(s => s.toLowerCase()),
  voices = system && !hand.brand && system.type.display.web === system.type.text.web ? 1 : 2,
  told = view => {
    const brand = hand?.brand?.toLowerCase();
    return brand
      ? [...new Set(view.texts.map(t => faceName(t.family).toLowerCase()))].filter(f => f && brand.includes(f))
      : dealt;
  };

// How far apart two colours look: 0 is the same, and anything under 0.09 passes for the same.
const alike = (a, b) => {
  const p = oklch(a),
    q = oklch(b),
    r = Math.PI / 180;
  return Math.hypot(
    p.L - q.L,
    p.C * Math.cos(p.h * r) - q.C * Math.cos(q.h * r),
    p.C * Math.sin(p.h * r) - q.C * Math.sin(q.h * r)
  );
};

const past = ledger.read().filter(e => e.key !== (hand ? `hand:${hand.id}` : resolve(rest[0])));

// Most people never see the theme you designed in: they see the one their computer is set to.
const theme =
  opt.theme ||
  process.env.BESPOKE_THEME ||
  (() => {
    try {
      return process.platform === "darwin" &&
        /dark/i.test(
          execFileSync("defaults", ["read", "-g", "AppleInterfaceStyle"], { stdio: ["ignore", "pipe", "ignore"] })
            .toString()
        )
        ? "dark"
        : "light";
    } catch {
      return "light";
    }
  })();

// The themes that its rules know by the data-theme of the whole page. It may use the attribute for themes of its own, like
// day and night, or to mark parts of the page, and then it stays as it is.
const themesOf = async p => {
  const parts = await p.eval(`[...document.querySelectorAll("[data-theme]")].length && !document.querySelector("html[data-theme],body[data-theme]")`),
    rules = parts ? "" : await p.rules();
  return ["light", "dark"].filter(t => new RegExp(`\\[data-theme\\s*[~|^$*]?=\\s*["']?${t}\\b`).test(rules));
};

const setTheme = async (p, t) => {
  if (!(await themesOf(p)).includes(t)) return;
  await p.eval(`(on => { for (const e of on.length ? on : [document.documentElement, document.body]) e.setAttribute("data-theme", ${JSON.stringify(t)}); })(document.querySelectorAll("html[data-theme],body[data-theme]"))`);
  await new Promise(r => setTimeout(r, 200));
};

let source, browser;
try {
  source = await open(rest[0], n => n <= MOST);
  if (source.type === "svg") source = stand(source, scratch("drawing"));
} catch (e) {
  console.error(`bespoke look: ${e.message}`);
  process.exit(2);
}

const out = ensureDir(opt.out ? resolve(opt.out) : scratch("look", { stay: true })),
  made = shelf(out),
  put = made.put;
let result = null;
process.on("exit", () => made.close(result));

// What a place is about: its words, or failing them its element. The numbers beside them differ from view to view.
const about = hit =>
    hit.match(/“[^]*?”(?= \()/g)?.join() || hit.replace(/^\d+px too wide at \d+px: ([^,]*).*|^\d+×\d+ /, "$1"),
  known = (id, hit) =>
    found.craft.some(f => f.id === id && !/ theme$/.test(f.at) && f.hits.some(h => about(h) === about(hit))),
  // A fault that turns up in another view is one of its own, with the places that have not been named yet.
  alsoAt = (f, at) => {
    const hits = f.hits.filter(h => !known(f.id, h));
    if (hits.length) found.craft.push({ ...f, hits, count: hits.length, at });
  };

const found = { signs: [], craft: [] },
  pages = [], // the pictures of slides or printed pages, in their order
  unread = []; // what a limit, or an area that would not open, has kept from being looked at
let kind = opt.as || guess(source),
  shots = [],
  frames = null,
  info = {},
  main = null,
  opening = null,
  quiet = true,
  mainColours = null,
  unit = 1;

// The last designs, side by side with this one: sameness is easier to see than to compute.
const before = (opt.alone ? [] : past.slice(-8).reverse().filter(e => e.thumb && existsSync(e.thumb)))
  .map(e => ({ label: `earlier: ${e.name}`.slice(0, 34), data: readFileSync(e.thumb), width: 170, height: 120 }));

const one = () => (kind === "slides" ? "slide" : "page"),
  sheets = n => `${n} sheet${n > 1 ? "s" : ""}`,
  keepPage = p => {
    p.n ??= pages.length + 1;
    put(`${one()}-${p.n}.jpg`, p.data);
    pages.push(p);
  },
  // Pictures of pages that another program has drawn: the same single views that a piece in HTML gets.
  keepDrawn = async files => {
    const page = await browser.newPage(),
      { held = files.length, numbers = [], missing = [] } = files;
    for (const [i, f] of files.entries()) keepPage({ ...(await drawnDown(page, pathToFileURL(resolve(f)).href)), n: numbers[i] });
    await page.close();
    if (held > MOST) stopAt(held);
    if (!missing.length) return;
    info.short = { seen: files.length, held, late: true };
    unread.unshift(`${one()}${missing.length > 1 ? "s" : ""} ${spelled(missing)} (no time was left to draw them, so look again when the computer is less busy)`);
  },
  stopAt = all => {
    info.short = { seen: MOST, held: all };
    unread.push(all === MOST + 1 ? `${one()} ${all}` : `${one()}s ${MOST + 1} to ${all}`);
  },
  notPressed = () => {
    if (opt.state.length) unread.push(`${opt.state.map(s => `“${s.name}”`).join(", ")}, because --state only works on pages and apps`);
  };

// Looks at the slide of a deck that is on the screen now, before the next one takes its place.
const look = page => async at => {
  await page.eval(scrolledPast);
  const picture = { data: await grab(page, at, Math.min(1.4, SINGLE / at.w), "jpeg"), w: at.w, h: at.h },
    ground = decodePng(await grab(page, at, 0.15)),
    view = await measure(page),
    whose = await owners(page, "[data-bespoke-on]", true),
    fonts = await realFonts(page, view);
  for (const t of view.texts) t.own = whose(t) === 0;
  await page.eval(hideWords);
  const behind = decodePng(await grab(page, at, 0.4));
  await page.eval(showWords);
  return { picture, ground, view, fonts, behind };
};

try {
  browser = await launch();
  if (source.pages) {
    // Pictures only: nothing can be measured, but it is still worth seeing.
    kind = opt.as || (source.from === "pptx" ? "slides" : "print");
    if (kind === "print" && source.type === "pdf") info.pages = source.pages.held ?? source.pages.length;
    await keepDrawn(source.pages);
    notPressed();
  } else {
    const page = await browser.newPage();
    let framed = kind === "slides" || kind === "print",
      [vw, vh] = source.frame || (kind === "slides" ? [1920, 1080] : kind === "print" ? [1000, 1300] : [1440, 900]),
      turned = null, // the slides of a deck that shows one at a time
      first = null, // the first screen of a page, as it is before anything is opened
      windows = null, // a page in which a part stays on the screen while the rest scrolls, window after window
      fold = null,
      missing = null, // the words that never came up
      H = 0; // how far down it is looked at
    await page.size(vw, vh);
    await page.media({ scheme: framed ? "light" : theme, print: kind === "print" });
    await page.goto(source.url);
    if (!(await page.eval("!!document.body"))) stop(`there is no page at ${source.url}, only a drawing or data. Save a drawing as an .svg file and give that.`);
    if (!framed) await setTheme(page, theme);
    if (kind === "slides") { // speaker notes are not on the slide; Office typefaces are only known to Office
      await page.eval(`document.head.insertAdjacentHTML("beforeend", "<style>section>aside,.slide>aside{display:none!important}</style>")`);
      info.office = await lendOfficeFonts(page);
    }
    if (framed) {
      await page.eval(scrolledPast);
      if (source.selector) {
        await page.eval(`document.querySelectorAll(${JSON.stringify(source.selector)}).forEach((e, i) => e.setAttribute("data-bespoke-frame", i))`);
        frames = await page.eval(`[...document.querySelectorAll("[data-bespoke-frame]")].map(el => { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; })`);
      } else {
        const there = await findFrames(page, kind, [vw, vh]);
        ({ frames, vw } = there);
        if (kind === "slides" && !there.laid) turned = await turnThrough(page, MOST, look(page));
        if (turned?.held === 1 && !frames) turned = null; // a page that has nothing to do with slides
      }
      if (kind === "slides" && !frames && !turned) { // look at what is there as a page
        kind = "page";
        framed = false;
        [vw, vh] = [1440, 900];
        await page.size(vw, vh);
        await page.media({ scheme: theme });
        await page.goto(source.url);
        await setTheme(page, theme);
      }
      if (frames?.length > MOST && !turned) {
        stopAt(frames.length);
        frames = frames.slice(0, MOST);
        await page.eval(`document.querySelectorAll("[data-bespoke-frame]").forEach((e, i) => { if (i >= ${MOST}) e.style.setProperty("visibility", "hidden", "important"); })`);
      }
    }

    let seen, k, pixels, fonts;
    if (turned) {
      const all = stack(turned.slides);
      ({ view: main, frames } = all);
      seen = all.picture("ground", (k = 0.15));
      pixels = { img: all.picture("behind", 0.4), scale: 0.4 };
      fonts = { bad: [...new Set(turned.slides.flatMap(s => s.fonts.bad))], used: Object.assign({}, ...turned.slides.map(s => s.fonts.used)) };
      if (turned.held > frames.length)
        if (frames.length === MOST) stopAt(turned.held);
        else info.short = { seen: frames.length, held: turned.held };
    } else {
      // What moves is noted while it moves; everything else is looked at once the page has come to rest.
      if (!framed) {
        opening = await measure(page);
        quiet = await page.rest();
        await page.eval(scrolledPast);
        first = await page.shot();
        fold = decodePng(await page.shot({ clip: { x: 0, y: 0, width: vw, height: vh, scale: 0.25 }, format: "png" }));
        windows = await windowsOf(page, { quiet });
        const shut = await openUp(page, vw, vh);
        if (shut) await page.rest(quiet ? undefined : 900);
        missing = await neverSeen(page, vh);
        unread.push(...(shut || []));
      }
      if (kind !== "print") await page.eval(longGrounds); // print repeats them on every sheet by itself
      const long = await page.eval("Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)"),
        across = Math.ceil(Math.max(vw, ...(frames || []).map(f => f.x + f.w)));
      H = frames ? Math.ceil(Math.max(...frames.map(f => f.y + f.h))) : Math.min(long, FAR);
      if (!frames && long > FAR) unread.push(`everything below ${FAR}px: the page is ${long}px long`);
      main = { ...(await measure(page)), vh, missing }; // the window may have become as high as the page
      if (opening?.motion.length > main.motion.length) main.motion = opening.motion;
      if (frames) {
        const whose = await owners(page, "[data-bespoke-frame]", kind === "slides");
        for (const t of main.texts) if (!t.fixed) t.frame = whose(t);
      }
      seen = await sample(page, { width: across, height: H, scale: (k = H > 4000 ? 0.15 : 0.3) });
      pixels = await pixelsBehindText(page, across, H, { view: main });
      fonts = await realFonts(page, main);
    }

    // CSS pixels to a point: a slide counts as 540 points on its short side, print has 96 pixels to 72 points.
    if (kind === "print") unit = 96 / 72;
    else if (kind === "slides") unit = source.type === "pptx" ? 1 : Math.min(frames[0].w, frames[0].h) / 540;

    mainColours = palette(seen).filter(c => c.share > 0.002);
    if (frames?.length) { // sheet gaps between frames are not part of the design
      const parts = [],
        step = frames.length > 30 ? 3 : 2;
      for (const f of frames)
        for (let y = f.y * k; y < (f.y + f.h) * k && y < seen.h; y += step)
          for (let x = f.x * k; x < (f.x + f.w) * k; x += step) parts.push(seen.at(x, y));
      if (parts.length > 100) {
        const w = Math.floor(Math.sqrt(parts.length)),
          h = Math.floor(parts.length / w);
        mainColours = palette({ w, h, at: (x, y) => parts[y * w + x] }, { step: 1 }).filter(c => c.share > 0.002);
        main.ground = mainColours[0].rgb.concat(1);
      }
    }

    info = { ...info, fonts: fonts.used, frames: frames?.length, reading: reading(main, { frames, kind, vw, vh }) };
    const problems = page.problems.filter(p => p.kind !== "console" || source.type !== "url");
    main.frames = frames?.length || 0;
    main.pages = frames || [];
    if (fold) main.fold = palette(fold).filter(c => c.share > 0.002);

    // A ground that was dealt, or taken from the subject in its place, was chosen. One that merely turned up was not.
    main.dealtGround =
      !!system &&
      [mainColours[0], main.fold?.[0]].some(c => c && alike(c.rgb, parseHex(system.colour.ground.hex)) < 0.09);
    found.signs = signs(main, { kind, u: framed ? unit : 1, colours: mainColours, dealt: told(main), voices });
    if (main.dealtGround) found.signs = found.signs.filter(s => !/^(cool-paper|flat-field)$/.test(s.id));
    found.craft = craft(main, { kind, u: framed ? unit : 1, pixels, fonts: fonts.bad, problems });
    if (opt.as === "slides" && kind !== "slides")
      found.craft.push({
        level: "fail",
        id: "no-slides",
        count: 1,
        hits: ["nothing on the page has the shape of a slide, so it was looked at as a page"],
        what: "no slides found",
        fix: "make each slide its own <section> of the same fixed size (1920×1080), stacked in one page"
      });
    if (turned && info.short?.seen < MOST)
      found.craft.push({
        level: "fail",
        id: "slides-unseen",
        count: 1,
        hits: [`${info.short.seen} of ${info.short.held} slides came up with the right arrow key, Page Down, Space or a button that goes on`],
        what: "the other slides could not be looked at",
        fix: "let the right arrow key bring up the next slide, or lay all of them out one under another in the page"
      });
    if (frames) {
      // Words that run over the edge of their slide or page, and words less than 9 points away from it.
      const out = [],
        tight = [],
        large = f => f.w >= 420 && f.h >= 300, // a card or a label may stay as empty as it is, and has smaller margins
        shown = main.texts.filter(t => !t.hiddenFromReaders && !t.unseen && !t.covered && !t.offstage);
      for (const t of [...shown, ...(main.lost || [])]) {
        if (t.chars < 2 || !/[\p{L}\p{N}]/u.test(t.text)) continue;
        const cx = t.x + t.w / 2,
          cy = t.y + Math.min(t.h, t.size) / 2,
          f = t.frame ?? frames.findIndex(f => cx >= f.x - 40 && cx <= f.x + f.w + 40 && cy >= f.y - 4 && cy <= f.y + f.h + 4);
        if (f < 0) continue;
        const r = frames[f];
        if (t.x > r.x + 2 * r.w || t.x + t.w < r.x - r.w || t.y > r.y + 2 * r.h || t.y + t.h < r.y - r.h) continue; // put away as far as that on purpose
        const [first, last] = [t.lines[0], t.lines.at(-1)],
          upright = !t.vertical && !t.rotated && t.lines.length < 60,
          top = upright ? first.y + first.h * t.ink[0] : t.y,
          foot = upright ? last.y + last.h * t.ink[1] : t.y + t.h,
          past = Math.max(r.x - t.x, t.x + t.w - (r.x + r.w), r.y - top, foot - (r.y + r.h)),
          name = `“${t.text.slice(0, 34)}” on ${kind === "slides" ? "slide" : "page"} ${f + 1}`;
        if (past > 2 * unit) out.push(`${name}, ${Math.round(past / unit)}pt past the edge`);
        else if (past > -9 * unit && large(r)) tight.push(name);
      }

      if (out.length)
        found.craft.push({
          level: "fail",
          id: "off-the-edge",
          count: out.length,
          hits: out,
          what: "text runs off the edge",
          fix: "cut words or split it"
        });

      // How full is each one? Slides tend to hold too many words, printed pages tend to stop too early.
      const load = frames
        .map((f, i) => ({
          i,
          f,
          texts: shown.filter(t => (t.frame ?? i) === i && t.y >= f.y - 2 && t.y < f.y + f.h && t.x >= f.x - 2 && t.x < f.x + f.w)
        }))
        .filter(p => p.texts.length);
      if (kind === "slides") {
        const words = load.map(p => ({
            i: p.i,
            n: p.texts
              .filter(t => !t.svg && !t.cell)
              .reduce((n, t) => n + t.text.split(/\s+/).filter(Boolean).length, 0)
          })),
          many = words.filter(p => p.n > 70),
          packed = many.filter(p => p.n > 120);
        if (many.length)
          found.craft.push({
            level: packed.length ? "fail" : "warn",
            id: "too-many-words",
            count: many.length,
            hits: many
              .sort((a, b) => b.n - a.n)
              .slice(0, 4)
              .map(p => `${p.n} words on slide ${p.i + 1}`),
            what: "slides to be read, not watched",
            fix: "one claim and its exhibit; move the rest into the speaker notes"
          });
      } else {
        // Ruled rows and boxes are there to be filled in. The ground of the sheet and a frame around all of it are not.
        const drawn = main.boxes.filter(b => b.fill || b.gradient || b.bgImage || b.widths.some(w => w > 0)),
          ruled = b => /^repeating/.test(b.gradient) || /\dpx/.test(b.bgSize),
          fill = load.map(p => ({
            i: p.i,
            part: (Math.max(
              ...p.texts.map(t => t.y + t.h),
              ...[...main.shapes, ...drawn.filter(b => b.h < p.f.h * 0.75 || ruled(b))]
                .filter(s => s.y >= p.f.y && s.y + s.h <= p.f.y + p.f.h + 2)
                .map(s => s.y + s.h)
            ) - p.f.y) / p.f.h
          })),
          thin = fill.filter(p => large(frames[p.i]) && p.part < (p.i === frames.length - 1 ? 0.6 : 0.74));
        if (thin.length)
          found.craft.push({
            level: thin.some(p => p.part < 0.4) ? "fail" : "warn",
            id: "half-empty-page",
            count: thin.length,
            hits: thin.map(p => `page ${p.i + 1} stops ${Math.round(p.part * 100)}% of the way down`),
            what: "sheet not used",
            fix: "fit it on fewer pages, or give the content the room it is missing"
          });
      }

      if (tight.length)
        found.craft.push({
          level: "warn",
          id: "tight-margin",
          count: tight.length,
          hits: tight.slice(0, 3),
          what: "text almost touching the edge",
          fix: "keep a margin of at least 18pt"
        });
    }

    if (source.lost) for (const f of found.craft) if (f.id === "stranded-word") f.fix = "reword, or break the line with <br>";
    if (source.lost?.length)
      found.craft.push({
        level: "warn",
        id: "slides-drops",
        count: source.lost.length,
        hits: source.lost,
        what: "Claude Slides ignores this CSS",
        fix: "see its format reference for the replacement"
      });

    if (turned) for (const { picture } of turned.slides) keepPage(picture);
    else if (frames) {
      // Letters snap to whole pixels, so words that share a line on paper can stand one apart on a screen. A printed page
      // is therefore drawn twice as large and brought down.
      const aside = kind === "print" ? await browser.newPage() : null;
      for (const f of frames) {
        // half a pixel less at the foot, or a sliver of the next page shows there
        const shot = scale => page.shot({ clip: { x: f.x, y: f.y, width: f.w, height: f.h - 0.5, scale }, quality: aside ? 95 : undefined });
        keepPage(
          aside
            ? await drawnDown(aside, `data:image/jpeg;base64,${(await shot(2 * SINGLE / f.w)).toString("base64")}`)
            : { data: await shot(Math.min(1.4, SINGLE / f.w)), w: f.w, h: f.h }
        );
      }
      await aside?.close();
    }

    if (kind === "print" && /^(html|svg|url)$/.test(source.type)) {
      if (info.short) await page.eval(`document.querySelectorAll("[data-bespoke-frame]").forEach(e => e.style.removeProperty("visibility"))`);
      const pdf = await page.pdf(),
        sizes = sheetsOf(pdf),
        blocks = info.short?.held || frames?.length;
      info.pdf = put(`${source.name}.pdf`, pdf);
      info.pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
      // The blocks that are higher than their sheet, or hold something that hangs out below.
      const over = blocks === info.pages ? [] : (frames || []).flatMap(({ w, h, reach }, i) => {
        const [, down] = [...sizes].sort((a, b) => Math.abs(a[0] - w) - Math.abs(b[0] - w))[0] || [w, h];
        if (h - down > 1) return [`page ${i + 1} is ${mm(h)} high, ${mm(h - down)} more than its sheet`];
        return reach - down > 1 ? [`what stands on page ${i + 1} reaches ${mm(reach - down)} past its foot`] : [];
      });
      const wrong = !frames
        ? []
        : blocks !== info.pages
          ? [`${blocks} page block${blocks > 1 ? "s print" : " prints"} on ${sheets(info.pages)}`, ...over]
          : frames.flatMap(({ w, h }, i) => {
              const [across, down] = sizes[i] || [w, h];
              return w > across * 1.012 || h > down * 1.012 ? [`page ${i + 1} is ${inMm([w, h])} and comes out on a sheet of ${inMm([across, down])}`] : [];
            });
      if (wrong.length)
        found.craft.push({
          level: "fail",
          id: "page-breaks",
          count: over.length || wrong.length,
          hits: wrong,
          what: "pages do not break where they should",
          fix: over.length
            ? "give the block the height of its sheet, padding included (box-sizing: border-box), and cut words or set them closer until all of it fits. What is meant to run on over several sheets gets no height"
            : "@page { size: …; margin: 0 } matching the page block exactly, break-after: page on all but the last. Pages of another size need an @page with a name, and page: that name"
        });

      // A document without page blocks is shown as the sheets that come out of the printer.
      if (!frames) await keepDrawn(await rasterPdf(info.pdf, n => n <= MOST).catch(() => []));
    }

    const themes = !framed && (main.facts.twoThemes || (await themesOf(page)).length > 0),
      behind = []; // what stands after the whole page on the sheet
    let whole = null;
    if (!pages.length) {
      first ||= await page.shot();
      put("desktop.jpg", first);
      if (H > vh + 40) {
        await page.eval(lowerBars);
        // The rest of a long page, two screens to a picture, so that its words can be read.
        const rest = windows ? piled(browser, windows.slice(1), vw, vh) : strips(page, vw, vh, H, 2 * vh);
        for (const [i, part] of (await rest).entries()) put(`desktop-${i + 2}.jpg`, part.data);
      }
      const glance = all => Math.min(1, Math.max(7000 / all, 0.2));
      if (windows) {
        const all = windows.length * (vh + 20) - 20;
        whole = [(await piled(browser, windows, vw, vh, { each: windows.length, scale: glance(all) }))[0].data, vw, all];
      } else if (H > vh * 1.15) whole = [await page.shot({ clip: { x: 0, y: 0, width: vw, height: H, scale: glance(H) } }), vw, H];
      shots.push({
        label: `${vw} wide, first screen${themes ? `, ${theme} theme (what this computer shows)` : ""}`,
        data: first,
        width: 1080,
        height: Math.round(1080 * vh / vw)
      });
    }

    if (!framed && source.type !== "svg") { // a drawing has one size
      // Phone, the 720px pane that artifacts open in, and the other theme, each in its own tab at the same time.
      const other = async (w, h, { mobile = false, t = theme, tall = Infinity }) => {
        const p = await browser.newPage();
        await p.size(w, h, { mobile });
        await p.media({ scheme: t });
        await p.goto(source.url, { settle: 250 });
        await setTheme(p, t);
        await p.rest(quiet ? undefined : 900);
        await p.eval(scrolledPast);
        const r = { first: await p.shot(), windows: t === theme ? await windowsOf(p, { quiet, most: tall }) : null };
        r.shut = await openUp(p, w, h, { mobile });
        if (r.shut) await p.rest(quiet ? undefined : 900);
        const missing = await neverSeen(p, h);
        await p.eval(longGrounds);
        r.v = { ...(await measure(p)), vh: h, missing };
        const down = Math.min(r.v.sh, FAR);
        if (t !== theme) {
          r.pixels = await pixelsBehindText(p, w, down, { view: r.v });
          r.colours = palette(await sample(p, { width: w, height: down, scale: 0.2 })).filter(c => c.share > 0.002);
        } else {
          await p.eval(lowerBars);
          r.strips = r.windows ? await piled(browser, r.windows, w, h) : await strips(p, w, 0, Math.min(down, h * tall), 2 * h);
        }
        await p.close();
        return r;
      };

      // A layout tends to hold at the widths it was made for and to break somewhere between them.
      const between = async () => {
        const p = await browser.newPage(),
          broken = []; // each place that breaks, with the widths at which it does
        await p.size(1366, 900);
        await p.media({ scheme: theme });
        await p.goto(source.url, { settle: 200 });
        await setTheme(p, theme);
        await p.rest(quiet ? undefined : 900);
        for (const w of [1366, 1280, 1180, 1024, 900, 834, 600, 480, 320]) {
          await p.size(w, 900);
          await new Promise(r => setTimeout(r, 120));
          await p.eval(scrolledPast); // another width may bring other animations
          await openUp(p, w, 900);
          for (const f of craft({ ...(await measure(p)), vh: 900 }, { kind, u: 1, narrow: true, fonts: [] }))
            if (/^(sideways-scroll|clipped-text|overlapping-text)$/.test(f.id))
              for (const hit of f.hits) {
                const same = broken.find(b => b.f.id === f.id && about(b.hit) === about(hit));
                same ? same.widths.add(w) : broken.push({ f, hit, widths: new Set([w]) });
              }
        }
        await p.close();
        return broken;
      };

      const second = theme === "dark" ? "light" : "dark";
      const [phone, pane, night, gaps] = await Promise.all([
        other(390, 844, { mobile: true }),
        other(720, 900, { tall: 2 }),
        themes ? other(vw, vh, { t: second }) : null,
        between()
      ]);

      // The phone leaves out what the wide view has shown already; in the pane only sideways scrolling and words that never
      // appear count.
      const again = [
        "low-contrast", "straight-quotes", "placeholder", "too-many-sizes", "tight-leading", "centred-paragraph",
        "stretched-image", "broken-image"
      ];
      for (const [r, w] of [[phone, 390], [pane, 720]])
        for (const f of craft(r.v, { kind, u: 1, narrow: true, fonts: [] })) {
          if (w === 390 ? again.includes(f.id) : !/^(sideways-scroll|never-appears)$/.test(f.id)) continue;
          if (f.level === "fail") alsoAt(f, `${w}px wide`);
          else if (!found.craft.some(g => g.id === f.id && g.hits[0] === f.hits[0]))
            found.craft.push({ ...f, at: `${w}px wide` });
        }

      for (const id of new Set(gaps.map(g => g.f.id))) {
        const places = gaps.filter(g => g.f.id === id && !known(id, g.hit)),
          widths = [...new Set(places.flatMap(g => [...g.widths]))].sort((a, b) => b - a);
        if (places.length) alsoAt({ ...places[0].f, hits: places.map(g => g.hit) }, `${widths.join(", ")}px wide`);
      }

      if (phone.v.sh > FAR) unread.push(`everything below ${FAR}px on a phone: the page is ${phone.v.sh}px long there`);
      for (const part of phone.shut || []) unread.push(`${part}, on a phone`);
      for (const [i, data] of (await columns(browser, phone.strips, 390)).entries()) put(`phone${i ? `-${i + 1}` : ""}.jpg`, data);
      put("pane.jpg", pane.strips[0].data);
      shots.push(
        { label: "phone", data: phone.first, width: 310, height: Math.round(844 * 310 / 390) },
        { label: "720px pane", data: pane.strips[0].data, width: 540, height: Math.min(900, Math.round(pane.strips[0].h * 540 / 720)) }
      );

      if (night) {
        const poor = craft(night.v, { kind, u: 1, pixels: night.pixels, fonts: [] }).find(f => f.id === "low-contrast");
        if (poor) found.craft.push({ ...poor, at: `${second} theme` });
        for (const n of signs(night.v, { kind, u: 1, colours: night.colours, dealt: told(night.v), voices }))
          if (/^(near-black|cream-paper|gradient-wash)$/.test(n.id) && !found.signs.some(f => f.id === n.id))
            found.signs.push({ ...n, points: Math.min(n.points, 1), what: `${n.what} (${second} theme)` });
        put(`${second}.jpg`, night.first);
        behind.push({ label: `${second} theme`, data: night.first, width: 720, height: 450 });
      }

      // Much of a quiz or a tool is not there until something is pressed, so that is looked at too, on both sizes of screen.
      const pressed = async (presses, w, h, mobile) => {
        const p = await browser.newPage({ fresh: true });
        await p.size(w, h, { mobile });
        await p.media({ scheme: theme });
        await p.goto(source.url, { settle: 250 });
        await setTheme(p, theme);
        await p.rest(quiet ? undefined : 900);
        await p.eval(scrolledPast);
        // What the last press changes is brought into sight. It may be far below what was pressed.
        const last = Math.max(presses.findLastIndex(what => !/^wait\b/i.test(what)), 0),
          r = { lost: await pressAll(p, presses.slice(0, last)) };
        if (!r.lost) {
          const after = await beforePress(p, presses[last]);
          r.lost = await pressAll(p, presses.slice(last));
          if (!r.lost) {
            await p.eval(scrolledPast);
            Object.assign(r, await after());
          }
        }
        if (!r.lost) {
          const v = await measure(p),
            [x, y] = await p.eval("[scrollX, scrollY]"),
            near = t => t.y + t.h > y && t.y < y + h && t.x + t.w > x && t.x < x + w,
            [texts, fields] = [v.texts, v.fields || []].map(list => list.filter(near)),
            pixels = await pixelsBehindText(p, w, h, { screen: [x, y] });
          r.data = await p.shot();
          r.craft = craft({ ...v, texts, fields }, { kind, u: 1, pixels, fonts: [], narrow: mobile, problems: p.problems })
            .filter(f => !y || f.id !== "quiet-title"); // the title is further up
        }
        await p.close();
        return r;
      };

      for (const { name } of opt.state.slice(8)) unread.push(`“${name}”: only the first 8 states are looked at`);
      for (const [i, { name, presses }] of opt.state.slice(0, 8).entries()) {
        const [wide, small] = await Promise.all([pressed(presses, vw, vh, false), pressed(presses, 390, 844, true)]);
        for (const [r, on, w, file] of [[wide, "", 540, `state-${i + 1}`], [small, " on a phone", 156, `state-${i + 1}-phone`]]) {
          if (r.lost) {
            found.craft.push({
              level: "fail",
              id: "nothing-to-press",
              at: `${name}${on}`,
              count: 1,
              hits: [`nothing matches “${r.lost}”${presses.length > 1 ? " at that point" : ""}`],
              what: "could not get there",
              fix: "give the selector of something that shows at that moment"
            });
            continue;
          }
          if (r.same && (r === wide || !wide.same))
            found.craft.push({
              level: "warn",
              id: "no-change",
              at: `${name}${on}`,
              count: 1,
              hits: [`after “${presses.join(" ; ")}” everything looks as it did before`],
              what: "the press changes nothing that can be seen",
              fix: "let it answer. If the answer only comes later, wait for it: “SELECTOR ; wait 2”"
            });
          if (r === wide && r.more) unread.push(`“${name}”: what it brings up goes on for ${r.more}px below its picture`);
          for (const f of r.craft)
            if (f.level === "fail") alsoAt(f, `${name}${on}`);
            else if (!found.craft.some(g => g.id === f.id && g.level === f.level)) found.craft.push({ ...f, at: `${name}${on}` });
          put(`${file}.jpg`, r.data);
          shots.push({ label: on ? "on a phone" : `pressed: ${name}`, data: r.data, width: w, height: 338 });
        }
      }
      info.states = opt.state.length;

      // What a menu leads to, for somebody who compares two pages and cannot press anything: each part whole.
      if (opt.parts) {
        const open = async () => {
            const p = await browser.newPage({ fresh: true, reads: true });
            await p.size(vw, vh);
            await p.media({ scheme: theme });
            await p.goto(source.url, { settle: 250 });
            await setTheme(p, theme);
            await p.rest(quiet ? undefined : 900);
            return p;
          },
          parts = await partsOf(open, async p => {
            await p.rest(quiet ? undefined : 900);
            await p.eval(scrolledPast);
            await p.eval("scrollTo(0, 0)");
            const first = await p.shot(),
              seen = await windowsOf(p, { quiet, most: 8 }),
              all = await p.eval("Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)");
            return { first, columns: await columns(browser, seen ? await piled(browser, seen, vw, vh) : await strips(p, vw, 0, Math.min(all, 8 * vh), 2 * vh), vw, 2) };
          }).catch(() => []); // a page that breaks when it is pressed was pictured as it opens
        for (const [i, part] of parts.entries()) {
          for (const [j, data] of part.columns.entries()) put(`part-${i + 1}${j ? `-${j + 1}` : ""}.jpg`, data);
          shots.push({ label: `part: ${part.name}`, data: part.first, width: 540, height: 338 });
        }
        info.parts = parts.length;
      }
      info.windows = !!(windows || phone.windows);
      info.theme = themes ? theme : null;
    }
    if (whole) shots.push(...overview(...whole, shots, [...behind, ...before], windows ? "window after window" : undefined));
    shots.push(...behind);
    if (framed) notPressed();
    if (unread.length)
      found.craft.push({
        level: "warn",
        id: "unread",
        count: unread.length,
        hits: unread,
        what: "part of it was not looked at",
        fix: "look at that part yourself, or divide the piece"
      });
    await page.close();
  }

  if (pages.length) shots = inRows(pages, kind === "slides" || pages.length < 3 ? 2 : 3, before);
  const cover = shots[0];
  let thumb = null;
  info.earlier = before.length;
  info.sheet = put("sheet.jpg", await sheet(browser, [...shots, ...before], source.name));

  // Keep a small picture of it, to show beside the designs that come after.
  if (cover && remember)
    try {
      const p = await browser.newPage(),
        w = 510,
        h = 360,
        f = join(scratch("thumb"), "t.html");
      writeFileSync(f, `<!doctype html><style>body{margin:0;background:#ddd}img{width:${w}px;height:${h}px;object-fit:cover;object-position:top;display:block}</style><img src="data:image/jpeg;base64,${cover.data.toString("base64")}">`);
      await p.size(w, h);
      await p.goto(pathToFileURL(f).href, { settle: 40 });
      mkdirSync(join(ledger.home(), "shots"), { recursive: true });
      thumb = join(
        ledger.home(),
        "shots",
        `${hand?.id || createHash("sha1").update(resolve(rest[0])).digest("hex").slice(0, 16)}.jpg`
      );
      writeFileSync(thumb, await p.shot({ quality: 74 }));
      await p.close();
    } catch {
      thumb = null;
    }
  info.thumb = thumb;
} catch (e) {
  await browser?.close();
  made.close(); // before another try begins in the same folder
  runAgain(e);
  stop(inWords(e));
}

await browser.close();

// --- have we made this before? ---
const repeats = [];
let entry = null;
if (main) {
  const T = main.texts.filter(t => !t.code),
    name = faceName;
  const head = T.filter(t => t.chars > 1).sort((a, b) => b.size - a.size)[0],
    textFace = new Map();
  for (const t of T) textFace.set(name(t.family), (textFace.get(name(t.family)) || 0) + t.chars);
  const g = mainColours?.[0] || { rgb: main.ground, ...oklch(main.ground) },
    ground = `${g.L > 0.85 ? "light" : g.L < 0.32 ? "dark" : "mid"} ${hueName(g)}`;
  const accents = [
    ...new Set((mainColours || []).slice(1).filter(c => c.C > 0.07 && c.share > 0.003).map(hueName))
  ].slice(0, 3).sort();
  entry = {
    key: hand ? `hand:${hand.id}` : source.path || source.url,
    name: opt.name || hand?.about || main.title || source.name,
    hand: hand?.id || null,
    job: hand?.job || null,
    system: hand?.system || null,
    systemName: system?.name || null,
    thumb: info.thumb,
    file: source.path ? resolve(source.path) : source.url || null, // to find the hand again when somebody asks for a change
    when: new Date().toISOString().slice(0, 10),
    kind,
    form: hand?.form || null,
    series: opt.series || hand?.series || null,
    display: head ? name(head.family) : null,
    text: [...textFace].sort((a, b) => b[1] - a[1])[0]?.[0] || null,
    ground,
    groundHex: hex(g.rgb),
    accents,
    shape: skeleton(main, { u: kind === "page" || kind === "app" ? 1 : unit })
  };

  // An earlier design is a repeat when at least three of these five things are the same. Pieces of one set may match, and
  // the first piece of a set was often recorded before there was a set. A brand fixes letters and colours, so under one
  // only the other two can repeat.
  const mate = e => entry.series && (e.series === entry.series || e.hand === entry.series);
  for (const e of past.filter(e => !mate(e)).slice(-12).reverse()) {
    const same = [];
    if (!hand?.brand) {
      if (e.display && e.display === entry.display) same.push(`display face ${e.display}`);
      if (e.ground === entry.ground && ground !== "light white") same.push(`${ground} ground`);
      if (e.accents?.length && e.accents.join() === accents.join()) same.push(`${accents.join(" and ")} accents`);
    }
    if (e.form && entry.form && e.form.toLowerCase() === entry.form.toLowerCase()) same.push(`form (${e.form})`);
    if (e.kind === kind && sameness(e.shape || [], entry.shape) > 0.62) same.push("arrangement");
    if (same.length >= (hand?.brand ? 2 : 3)) repeats.push({ name: e.name, when: e.when, same });
  }
}

// --- verdict ---
// plain was the request
if (hand?.plain) found.signs = found.signs.filter(s => !/^(no-idea|one-voice|no-face)$/.test(s.id));

// A sign or a hint that was kept on purpose does not count, as long as a reason was given. A fault stays a fault, unless it
// rests on measuring: that can be wrong about a page nobody has thought of, though hardly in more than two ways at once.
// Kept is what goes by the name that was given, and the same words wherever they turn up again. The rest stays.
const MEASURED = /^(never-appears|clipped-text|hidden-text|scrolling-text|overlapping-text|low-contrast|tiny-text|tiny-target|sideways-scroll|off-the-edge|half-empty-page|page-breaks|dead-control|blank-view|unseen-words)$/,
  named = s => (s.at ? `${s.id} [${s.at}]` : s.id),
  given = Object.keys(opt.keep).filter(name => opt.keep[name].trim().length > 7),
  isFault = name => found.craft.some(f => named(f) === name && f.level === "fail" && MEASURED.test(f.id));
let faults = given.filter(isFault).slice(0, 2);
const first = found.craft.filter(f => !f.at),
  used = new Set(),
  kept = [],
  still = s => {
    const name = [named(s), s.id].find(n => given.includes(n) && (s.level !== "fail" || faults.includes(n))),
      covered = h => name === named(s) || first.some(f => f.id === s.id && f.hits.some(g => about(g) === about(h))),
      rest = name ? s.hits.filter(h => !covered(h)) : s.hits;
    if (!name || (rest.length && rest.length === s.hits.length)) return [s];
    used.add(name);
    kept.push({ ...s, hits: s.hits.filter(h => !rest.includes(h)), count: s.count - rest.length, why: opt.keep[name] });
    return rest.length ? [{ ...s, hits: rest, count: rest.length }] : [];
  },
  open_ = found.signs.flatMap(still);
found.craft = found.craft.flatMap(still);

const points = open_.reduce((n, s) => n + s.points, 0);

// --- in motion ---
// A page is scrolled and played with, and none of that is in a still picture. It is filmed once the rest is in order. When
// it is to be compared, it is filmed whatever is wrong with it, or one of the two would come without.
const motion = { told: [], open: [], sheets: [] };
if (kind === "page" && main && source.url && source.type !== "svg" && !hand?.plain && !opt["no-film"] && (hand || opt.film || opt.alone) &&
  (opt.film || opt.alone || (points < 2 && !repeats.length && !found.craft.some(f => f.level === "fail")))) {
  let camera;
  try {
    camera = await launch();
    const wide = await film(camera, source.url, { theme }),
      phone = await film(camera, source.url, { width: 390, height: 844, mobile: true, hands: false, theme });
    for (const f of [wide, phone]) {
      motion.told.push(...filmTold(f));
      for (const [name, data] of Object.entries(await filmSheets(camera, f))) {
        put(name, data);
        motion.sheets.push(name);
      }
    }
    const v = verdict(wide),
      sign = (id, what, fix) => ({ id, what, fix, hits: [], count: 1 }),
      missing = [
        !v.moves && sign("still", "nothing in the first view moves by itself or answers the pointer", "let its main picture turn, breathe or follow the pointer, in the way the real thing would"),
        !v.scrolls && sign("paper", "scrolling only slides the page past: nothing in it turns, opens, fills or travels", "hold the main picture in view with position: sticky and let the scrolling work it"),
        !v.works && sign("no-hand", "there is nothing on it that a visitor can turn, drag, press or set that changes a picture", "give the visitor the one thing they would want to try, and let the picture answer")
      ].filter(Boolean);
    // A page that was dealt a hand has all three. A scene would be in the way on one that people come back to for something,
    // and of a page that was not dealt it is only said.
    const again = /^(recall|look-up|code|monitor|track|transact)$/.test(hand?.job);
    for (const s of missing) motion.open.push(...still({ ...s, level: hand && !(again && s.id === "paper") ? "sign" : "warn" }));
    const fault = (id, hits, what, fix, at) => hits.length && { level: "fail", id, count: hits.length, hits, what, fix, ...(at ? { at } : {}) },
      px = y => `${y.toLocaleString("en-US")} px down`,
      more = [
        fault("dead-control", v.dead.map(h => `“${h.label}” ${h.did}`), "a control that changes nothing anywhere", "make it work, or take it out"),
        fault("blank-view", wide.blank.map(px), "scrolling comes to an empty view", "shorten that stretch, or let something happen in it"),
        fault("blank-view", phone.blank.map(px), "scrolling comes to an empty view", "shorten that stretch, or let something happen in it", "390px wide"),
        fault("unseen-words", wide.unseen.map(t => `“${t}”`), "words that never show, however far one scrolls", "let them come up when they reach the view, and stay"),
        fault("unseen-words", phone.unseen.filter(t => !wide.unseen.includes(t)).map(t => `“${t}”`), "words that never show, however far one scrolls", "let them come up when they reach the view, and stay", "390px wide")
      ].filter(Boolean);
    found.craft.push(...more);
    faults = [...faults, ...given.filter(isFault)].slice(0, 2);
    found.craft = [...found.craft.filter(f => !more.includes(f)), ...more.flatMap(still)];
    if (wide.slow) motion.open.push({ level: "warn", id: "slow", count: 1, hits: [], what: `${wide.slow} ms pass between two frames while it scrolls`, fix: "move things with transform and opacity only, and draw less at once" });
    info.film = { idle: wide.idle, pointer: wide.pointer, scroll: wide.scroll, hand: wide.hand, blank: wide.blank, unseen: wide.unseen, slow: wide.slow, phone: phone.scroll, sheets: motion.sheets };
  } catch (e) {
    motion.told.push(`It could not be filmed: ${inWords(e)}`);
    motion.open.push({ level: "sign", id: "not-filmed", count: 1, hits: [], what: "nobody has seen it in motion", fix: "look again" });
  }
  await camera?.close();
}

const lifeless = motion.open.filter(s => s.level === "sign"),
  fails = found.craft.filter(f => f.level === "fail"),
  warns = found.craft.filter(f => f.level === "warn");

const generic = points >= 2,
  sound = !source.pages && !generic && !fails.length && !repeats.length && !lifeless.length;

// Another file looked at the way this one was: what that look answers, or null when the file would not open.
const lookAt = (file, to, { light = false, states = [], parts = false, films = !light } = {}) => {
  // On a busy computer a file may not open the first time.
  for (let go = 0; go < 2; go++)
    try {
      return JSON.parse(
        spawnSync(
          process.execPath,
          [fileURLToPath(import.meta.url), file, "--as", kind, "--out", to, "--theme", light ? "light" : theme, "--alone", "--no-record", "--json",
            ...(parts ? ["--parts"] : []), ...(films ? [] : ["--no-film"]), ...states.flatMap(s => ["--state", s.name, s.presses.join(" ; ")])],
          { encoding: "utf8", maxBuffer: 1 << 26 }
        ).stdout
      );
    } catch {}
  return null;
};

const paired = !!hand && !hand.plain,
  twin = opt.beside && resolve(opt.beside),
  rival = opt.against && resolve(opt.against);

// A design has to win against somebody else's version of the same request. Both are pictured alike, and put in two folders
// that do not say whose is whose, so the answer cannot lean either way. They stand in a place of their own, because a reader
// who lists the folder would otherwise see our pictures beside them.
const at = `${out}-readers`;
// Once two readers have chosen it, or its rounds are over, nobody else is asked.
const rounds = hand?.rounds || [],
  settled = rounds.at(-1)?.won ? "won" : rounds.length >= ledger.roundsFor(rounds) ? "over" : "";
// What stands in that place, for the next look to clear away. It goes whatever comes of that look, or somebody would be sent
// to a version that is gone. A look that asks nobody leaves it alone, because it may still be read.
const left = (made.earlier.readers || []).filter(f => /^([0-9a-f]{6}|(look-)*reader-\d\.md)$/.test(f)),
  readers = rival ? [] : left;
if (rival) for (const f of left) rmSync(join(at, f), { recursive: true, force: true });

// As much to read as in somebody else’s version of the same request is the commonest reason to lose against it. That version
// is measured once, and again after it has changed. Before anybody is asked, the maker hears of it once.
let rivalSeen = null, // what a look at it answers, and where its pictures are
  tooMuch = null;
if (rival && hand && !settled && info.reading && existsSync(rival)) {
  const { size, mtimeMs } = statSync(rival),
    of = `${size} ${Math.round(mtimeMs)}`;
  if (hand.theirs?.of !== of) {
    const raw = scratch("pair");
    rivalSeen = { raw, ...lookAt(rival, raw, { parts: sound, films: sound }) }; // its film is only for the readers
    if (rivalSeen.info?.reading) hand.theirs = { ...hand.theirs, ...rivalSeen.info.reading, of };
  }
  const place = kind === "slides" ? "on a slide" : kind !== "print" ? "on the first screen" : info.frames > 1 ? "on a sheet" : "on the sheet",
    more = hand.theirs?.of === of && moreToRead(info.reading, hand.theirs, place);
  if (more && still(more).length) {
    found.craft.push(more);
    warns.push(more);
    if (sound && !hand.theirs.told) {
      tooMuch = more;
      hand.theirs.told = true;
    }
  }
  ledger.saveHand({ ...latest(), theirs: hand.theirs });
}

let pair = null,
  short = null; // the one of the two of which not every slide or page was seen
if (sound && rival && !settled && !tooMuch && existsSync(rival)) {
  const files = [source.path || rest[0], rival],
    first = randomInt(2);
  if (info.short) short = { file: files[0], ...info.short };
  let apart = false, // the pictures of one of the two go down it window after window
    parts = false; // one of the two has a menu, and what it leads to was pictured
  const dirs = [first, 1 - first].map(which => {
    const known = which && rivalSeen?.info ? rivalSeen : null,
      raw = known?.raw || scratch("pair"),
      name = randomBytes(3).toString("hex"),
      seen = !short && (known || lookAt(files[which], raw, { parts: true, states: which ? [] : opt.state, films: !!which }));
    if (!seen) return null;
    if (seen.info.short) {
      short = { file: files[which], ...seen.info.short };
      return null;
    }
    apart ||= !!seen.info.windows;
    parts ||= !!seen.info.parts;
    mkdirSync(join(at, name), { recursive: true });
    readers.push(name);
    if (!which) for (const f of motion.sheets) copyFileSync(join(out, f), join(raw, f)); // it was filmed just now
    for (const f of readdirSync(raw).filter(f => f.endsWith(".jpg"))) copyFileSync(join(raw, f), join(at, name, f));
    return join(at, name);
  });
  // Two readers, because one alone is too easily of another mind the next time. Each piece comes first once.
  if (dirs.every(Boolean)) pair = Object.assign([{ dirs, yours: first + 1 }, { dirs: [...dirs].reverse(), yours: 2 - first }], { apart, parts });
  if (!opt.out && existsSync(at)) writeFileSync(join(at, MARK), ""); // it goes with its neighbour
}

// Failing that, it has to be at least as quick to use as its own words set plainly.
let plainSheet = null;
if (sound && !pair && twin && existsSync(twin)) plainSheet = lookAt(twin, join(out, "plain"), { light: true })?.info.sheet || null;

// The first screen of a quiz or a tool is the smaller part of it.
const unpressed = paired && kind === "app" && !opt.state.length && main?.controls.some(c => c.tag !== "a");

// What goes in after the content was checked would reach its reader unchecked. So a copy of the checked version is kept for
// the day, and the words that are new since then are counted, those in scripts too, because a press brings them up.
const target = source.path || rest[0],
  checked = hand && /\.html?$/i.test(target) ? join(tmpdir(), "bespoke", `checked-${hand.id}.html`) : "",
  wordsIn = f => {
    const at = new Map(),
      s = readFileSync(f, "utf8").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/data:[^"')\s]+/g, " ").replace(/<[^>]*>/g, " ");
    for (const w of s.match(/[\p{L}\p{N}]+/gu) || []) at.set(w, (at.get(w) || 0) + 1);
    return at;
  },
  added = (() => {
    if (!checked || !settled || !existsSync(checked)) return 0;
    const before = wordsIn(checked);
    let n = 0;
    for (const [w, k] of wordsIn(target)) n += Math.max(0, k - (before.get(w) || 0));
    return n > 40 ? n : 0; // a sentence or two put right are the check's own doing
  })(),
  noteChecked = () => {
    if (checked)
      try {
        const folder = dirname(checked);
        mkdirSync(folder, { recursive: true });
        for (const f of readdirSync(folder).filter(f => /^checked-/.test(f)).map(f => join(folder, f)))
          if (Date.now() - statSync(f).mtimeMs > 864e5) rmSync(f, { force: true });
        copyFileSync(target, checked);
      } catch {} // then nothing can be said about what is new
  };

const ready = sound && !tooMuch && !(short && !plainSheet) && (!paired || !!settled || !!pair || !!plainSheet) && !unpressed;

if (entry && remember) ledger.save({ ...entry, ready, points });
result = {
  ready,
  kind,
  target: rest[0],
  points: +points.toFixed(1),
  signs: open_,
  motion: motion.open,
  kept,
  craft: found.craft,
  repeats,
  info,
  entry,
  readers,
  ms: Date.now() - started
};

if (opt.json) console.log(JSON.stringify(result));
else {
  const L = [],
    line = (mark, id, n, what, hits, fix, at) => {
      L.push(`  ${mark} ${id}${n > 1 ? ` ×${n}` : ""}${at ? ` [${at}]` : ""}: ${what}`);
      for (const h of mark === "kept" ? hits : hits.slice(0, 3)) L.push(`      ${h}`);
      if (fix) L.push(`      → ${fix}`);
    };

  L.push(`${source.name} as ${kind}${info.frames ? `, ${info.frames} ${one()}${info.frames > 1 ? "s" : ""}` : ""}${info.pages ? `, prints on ${sheets(info.pages)}` : ""}`);
  for (const n of source.hidden || []) L.push(`Slide ${n} is hidden when the deck is shown`);
  if (!source.pages) {
    L.push(`\nLOOKS LIKE A DEFAULT: ${generic ? "yes" : "no"} (${+points.toFixed(1)} points, under 2 passes)`);
    for (const s of open_.sort((a, b) => b.points - a.points))
      line(generic ? "✗" : "·", s.id, s.count, s.what, s.hits, s.instead);
    for (const k of kept.filter(k => k.level !== "fail")) L.push(`  kept ${named(k)}: ${k.why}`);
    L.push(`\nMADE BEFORE: ${repeats.length ? "yes" : "no"}`);
    for (const r of repeats.slice(0, 2))
      L.push(`  ✗ same ${r.same.join(", ")} as “${r.name}” (${r.when}). Change ${r.same.length < 3 ? "both" : "at least two of these"}.`);
    L.push(`\nWELL MADE: ${fails.length ? "no" : "yes"}${warns.length ? ` (${warns.length} to consider)` : ""}`);
    for (const f of fails) line("✗", f.id, f.count, f.what, f.hits, f.fix, f.at);
    for (const k of kept.filter(k => k.level === "fail")) line("kept", k.id, k.count, k.why, k.hits, "", k.at);
    const refused = given.filter(name => fails.some(f => named(f) === name));
    if (refused.length)
      L.push(`  --keep takes two faults at the most, and only those of place, size or colour, so ${refused.join(" and ")} ${refused.length > 1 ? "have" : "has"} to be mended`);
    for (const f of warns) line("·", f.id, f.count, f.what, f.hits, f.fix, f.at);
    if (motion.told.length) {
      L.push(`\nIN MOTION: ${lifeless.length ? "no" : "yes"}`);
      for (const t of motion.told) L.push(`  ${t}`);
      for (const s of motion.open) line(s.level === "sign" ? "✗" : "·", s.id, s.count, s.what, s.hits, s.fix);
      if (motion.sheets.length) L.push(`  Look at it in ${out}: ${motion.sheets.join(", ")}`);
    }
    for (const name of Object.keys(opt.keep))
      if (!given.includes(name)) L.push(`  --keep ${name} needs the reason after it, in a few words`);
      else if (!refused.includes(name) && !used.has(name)) {
        const called = found.craft.filter(f => f.id === name).map(f => `“${named(f)}”`);
        L.push(`  --keep ${name} changes nothing: ${called.length ? `what was found is called ${called.join(" and ")}` : "nothing of that name was found"}`);
      }
  }

  if (system) {
    const faces = Object.keys(info.fonts || {}).map(s => s.toLowerCase());
    if (!hand.brand && faces.length && !faces.some(f => dealt.some(d => f.startsWith(d) || d.startsWith(f))))
      L.push(`\nDRIFT: none of the dealt typefaces is on the page (it shows ${Object.keys(info.fonts).slice(0, 3).join(", ")}). Fine if you replaced them on purpose with something of the same build; otherwise this is the old habit coming back.`);
    const paper = kind === "print" && mainColours?.[0]?.rgb.every(v => v > 250);
    if (!hand.brand && mainColours?.[0] && !main.dealtGround && !paper)
      L.push(`DRIFT: the ground is ${hex(mainColours[0].rgb)}, dealt ${system.colour.ground.hex}. Fine if the subject asked for it.`);
  }

  L.push(
    source.pages
      ? `\nNOT CHECKED: this is only pictures, and nothing in them can be measured. Run it on the HTML it was made from${unread.length ? `. Not even drawn: ${unread.join(", ")}` : ""}`
      : `\n${!hand ? ready ? "NOTHING HAS TO BE MENDED" : "NOT READY" : ready ? hand.plain
            ? "READY. Look at the sheet yourself, then hand it over"
            : settled === "won"
              ? `READY. Two readers have chosen it already, so ask nobody else. Look at the sheet yourself, then ${added ? "have what is new in it checked" : "hand it over"}`
              : settled
                ? `READY. Its rounds with readers are over. Look at the sheet yourself, then ${added ? "have what is new in it checked, and " : ""}hand over the version that did best`
                : "READY for fresh eyes" : "NOT READY"}`
  );
  if (!hand && !source.pages)
    L.push(
      `This was a look without --hand, so nobody is asked about it. If you made it from a hand, add that and look again. If it is an older page to be made over, the list above is what gives it away. However short that is, go on to step 1.`
    );
  if (tooMuch)
    L.push(
      `BEFORE ANYBODY IS ASKED: ${tooMuch.hits[0]}. In testing, the piece with clearly less to read was the one that got sent, and changing that now is much quicker than a round with readers. ` +
        `Bring it down to about ${info.reading.words - tooMuch.count}: take out your own additions, what the drawing already says, what is said twice, and what none of the reader’s three things needs. What they asked for stays. Set the rest larger. Then look again. The readers’ prompts come next time, whatever you decided.`
    );
  if (sound && unpressed)
    L.push(`Only its first screen was looked at. Add --state "wrong answer" ".choice:nth-child(2)" for each thing that a press brings up: its name, then the selector of what to press.`);
  if (short)
    L.push(
      `Only ${short.seen} of ${short.held} ${one()}s in ${short.file} could be looked at, so nobody can compare the two. ` +
        (short.late
          ? "Look again when the computer is less busy."
          : short.seen < MOST
            ? "Give --against a version with all its slides one under another in the page, or a PDF of it."
            : "That is the most. Give both without the rest.")
    );
  const other = rival || twin;
  if (sound && paired && !settled && !pair && !plainSheet && !short && !tooMuch)
    L.push(
      other && !existsSync(other)
        ? `There is nothing at ${other}.`
        : other
          ? `${other} could not be opened.`
          : `It passes, but there is nothing to hold it against. Add --against and the ordinary version of this request. If there is none, add --beside plain.html: the same words set plainly, black on white, in the order and columns that serve the reader best.`
    );
  L.push(`Look at it now: ${info.sheet}`);
  const printed = `${source.name}.pdf`;
  if (info.pdf) L.push(`PDF: ${info.pdf}${opt.out ? (basename(info.pdf) === printed ? "" : `   (the ${printed} in that folder was not made by a look, so it stays as it is)`) : "   (this folder is emptied after a day: copy it to where they want it, under a name they would look for)"}`);
  const single = made.pictures().filter(f => f !== basename(info.sheet)); // in the order in which they belong together
  L.push(`Single views, large enough to read, in ${out}: ${single.join(", ")}`);
  const job = hand ? (read(join(here, "..", "data", "forms.json")) || {})[hand.job]?.see || "" : "",
    eyes = "Open only pictures, never the code or the notes beside them. Run nothing and measure nothing: what cannot be seen by looking does not count.",
    pressed = info.states
      ? ` Pictures marked “pressed” show it after something was pressed.${pair ? " When only one of the two has them, the other one was not pressed: that is no fault of its own." : ""}`
      : "",
    menu = pair?.parts ? " Pictures marked “part” show what else its menu leads to: each part whole, a long one in columns that go on from left to right." : "",
    going = (pair ? pair.apart : info.windows)
      ? " Where part of a page stays on the screen while the rest scrolls, its pictures go down it window after window, and that part is in every one of them."
      : "",
    slow = "a place where the eye had to search or jump, words that are small or slow to read, a code or symbol to work out first, something hidden",
    from = opt.request || hand?.request, // where the words of the request are
    asked = from && existsSync(from) && readFileSync(from, "utf8").trim(),
    wanted = asked
      ? `for this request:\n\n<request>\n${asked}\n</request>\n`
      : `for a request whose words are not known here${hand?.about ? `, only what it is about: ${hand.about}` : ""}.\n`;
  if (ready && hand && !settled && !asked)
    L.push(`\nWhoever checks this does not know what was asked for${hand?.about ? `, only that it is about “${hand.about}”` : ""}. Put the person’s words in a file, add --request SCRATCH/request.md, and look again before you ask anybody.`);

  // Whether it says and shows the right things is asked of somebody who does not judge how it looks. The prompt names our own
  // file, so it stays away from the two who must not know whose is whose.
  const proof = since => {
    const how = /\.html?$/i.test(target)
        ? " (HTML; leave out its data: URIs when you print any of it)"
        : /\.pptx$/i.test(target)
          ? " (read ppt/slides, ppt/charts and ppt/notesSlides with Python’s zipfile module, without unpacking it)"
          : "",
      used = main?.controls.some(c => c.tag !== "a"),
      excused = kept.filter(k => k.level === "fail");
    result.larger = free(out, "larger.jpg", n => n === made.earlier.larger); // the checker writes this one
    const steps = [
      `Write down everything the request gives or asks for, one line each. Is each of them in the piece, and right?`,
      `Count and measure what is drawn: units in rows, people, slices, squares, the length of a bar, a share of an area, a place on a scale, a clock or a map. Take the numbers from the code. Then make sure in the pictures that a reader sees the same, with nothing cut off, covered or run together. Does each agree with the number it stands for? In a diagram, is every line, sign, arrow and letter right, on the right thing, and clear at the size it is shown? Enlarge the small ones before you say so.`,
      `Take every figure, name, date, reason and quotation that the request did not give. Is it right, and said no more surely than it is known? Work every sum out again, and look up what you are not sure of. Where a rule or a formula stands beside an example, put the example into it: does exactly that come out, and is it the rule for the question it stands with? Where something is made up, can the reader see that it is an example? Do two places contradict each other?`,
      `Take every sentence that says which way something goes: up or down, left or right, more or less, higher or deeper, sooner or later, who pays, who gains. Take those that come up only after a press too. Does the picture beside it go the same way, and do the numbers?`,
      `Do what the piece tells its reader to do, one instruction after another, with what they would have in hand: a pen on the printed page, a thumb on the phone, the question or example it gives itself. Does each one work, and does it lead to the right answer?`,
      used &&
        `Follow in the code what each control does: on another day, after a reload, with the page left open overnight, with everything emptied, with the smallest and the largest values, and with a date or a figure typed in that lies beyond what the view shows. Then in another order: with only half of it done, and when something is added, changed or taken back after a result has been copied, paid, ticked off or handed in. Does it do what it says, and is what was done before still counted?`,
      used &&
        `If it asks its reader questions, take them one by one, as each stands there before an answer is given. Write down the right answer, then everything on the screen at that moment, the words and numbers in the picture beside it too, also when they come from an earlier press. Can the answer be read there?`,
      excused.length &&
        `These were measured as faults and kept on purpose. Look at each place, enlarged. Report it if a reader loses anything by it: a word, a figure, a part of the piece.\n${excused.map(k => `   ${k.id}${k.at ? ` (${k.at})` : ""}: ${k.hits.join("; ")}. The reason given: ${k.why}`).join("\n")}`
    ].filter(Boolean);
    const to = put(
      "check.md",
      [
        `A piece was made ${wanted}`,
        `Somebody else judges how it looks. You check only whether what it says, shows and does is right.\n`,
        `The piece: ${target}${how}`,
        `Pictures of it: ${info.sheet}, and the single views in the same folder${/\.html?$/i.test(target) ? `\nAny part of it, enlarged: node "${join(here, "snap.mjs")}" "${target}" --of "SELECTOR" --zoom 3 --out "${join(out, result.larger)}"` : ""}\n`,
        since && `It was checked before, as it stands in ${since}. Compare the two (diff, without the data: URIs) and make a list of what has been put in or changed since then. Check only that, and whether the rest still agrees with it.\n`,
        ...steps.map((s, i) => `${i + 1}. ${s}`),
        `\nReport only what is really wrong, the worst first, in at most 500 words: where, what it says or shows, what it should be, and how you know. Write MISLEADS where its reader would believe or do something wrong. Leave out what is right, and matters of taste, wording and emphasis. If nothing is wrong, say so.`,
        `You may run small scripts that only read these files. What they write goes into ${join(out, "check")}. Change nothing else.\n`
      ].filter(s => typeof s === "string").join("\n")
    );
    if (!since) noteChecked();
    return `Read ${to} and do what it says.`;
  };
  if (ready && pair) {
    // each reader has a code, so that nobody has to keep track of which piece was whose
    const pick = s => s[randomInt(s.length)],
      codes = [];
    while (codes.length < 2) {
      const c = pick("ABCDEFGHJKLMNPQRSTUVWXYZ") + pick("23456789") + pick("ABCDEFGHJKLMNPQRSTUVWXYZ");
      if (!codes.includes(c) && !hand?.readers?.[c]) codes.push(c);
    }
    const views = d =>
      readdirSync(d)
        .map(f => f.replace(/\.jpg$/, ""))
        .filter(f => f !== "sheet")
        .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
        .map(f => `${f}.jpg`);
    // One of the two may have nothing to work, and then it has no sheet for that.
    const films = [...new Set(pair[0].dirs.flatMap(d => readdirSync(d).filter(f => /^film-.*\.jpg$/.test(f))))].sort().reverse(),
      shown = { "film-scroll.jpg": "the page while it opens, under the pointer, and scrolled from top to bottom", "film-hand.jpg": "it before and after each thing a visitor can work (a folder without this one has nothing to work)", "film-phone.jpg": "it scrolled on a phone" },
      filmed = films.length
        ? ` Each folder also holds ${films.map(f => `${f}: ${shown[f]}`).join("; ")}. Judge the page as somebody who scrolls it and plays with it, not as a poster: count motion and interaction for a piece when they show or answer something, and against it when they are in the way.`
        : "";
    const briefs = pair.map(({ dirs }, n) => {
      const name = free(at, `reader-${n + 1}.md`),
        to = join(at, name);
      readers.push(name);
      writeFileSync(
        to,
        [
          `Two designers each made a finished piece ${wanted}`,
          `You are its reader, and a demanding art director.\n`,
          `1. Before you open anything, write down the three things you will really come to the finished piece for, each concrete enough to have a right answer or a clear end.${job ? ` For a piece like this one of them can be: ${job}` : ""}`,
          `2. Open both sheets, then the single views.${going}${menu}${pressed}${filmed} Open nothing else, run nothing and measure nothing: what cannot be seen by looking does not count.`,
          // They may have no way to list a folder.
          ...dirs.map((d, i) => `   Piece ${i + 1}: ${join(d, "sheet.jpg")}, then in the same folder ${views(d).join(", ")}`),
          // Asked before they have learnt their way around a piece. Later they forgive it for being full.
          `   First look, from arm’s length, before you read either: what do you see first, second and third in each? Which one looks quicker to use? Say what makes the other one look like more work: too much at once, words that are small, thin or pale, parts that crowd each other, an order the eye cannot guess, levels of words that run together.`,
          `3. Do your three things with each piece. For each of them write down what you got, and every place your eye went to before you had all of it (“title, left column, third row, back to the key”). With which piece were you done sooner, and rightly? Name what slowed you down in each: ${slow}. Would you use it again tomorrow, or the other one?`,
          `4. Seen as pictures (drawing, colour, lettering, composition, space), which one is more beautiful? Name the three worst things to look at in each.`,
          `5. Name anything wrong, missing or made up in the content of either.`,
          `6. What of each would you still see tomorrow with your eyes shut? Which one could only have been made for this request?`,
          `7. You must send one of them to the client today, who opens it cold: first with the first look of 2, then with the use of 3. Which one? Then say for both of them, each by itself, what would help it most, as four lists:`,
          // Asked for changes, readers ask for more of everything, and a piece that gets all it is asked for fills up. They
          // are asked about both, because the one they chose may have to win over somebody else yet.
          `   OUT: at least three things in it that you never needed, that say again what something else already says, or that crowd what you came for.`,
          `   MISSING: what the other piece lets its reader learn, try out or decide for this request and this one does not. Go through the other one part by part before you answer. At most two, the one that matters most first, or “nothing”.`,
          `   TOGETHER: what you had to collect from more than one place, and the one place where it should stand. Where the other piece got you there sooner, say in words how that one arranges it: what stands beside what, and in which order.`,
          `   BETTER: at most three things to make larger, clearer or more beautiful: where, and what to do there in that piece’s own style.`,
          `   Never ask one to look like the other.`,
          `Answer in at most 900 words. Finish with one line, the code at its end included: FIRST LOOK n, EASIER n, BEAUTIFUL n, MADE FOR THIS n, SEND n, ${codes[n]}\n`
        ].join("\n")
      );
      return to;
    });
    const now = hand && latest(),
      told = now && ledger.saveHand({
        ...now,
        readers: Object.fromEntries([...Object.entries(now.readers || {}), ...codes.map((c, n) => [c, { yours: pair[n].yours }])].slice(-12))
      });
    L.push(
      `\nFRESH EYES: you made it, so you cannot see it. Start three new subagents at the same time, with exactly these prompts:\n`,
      ...briefs.map(b => `  Read ${b} and do what it says.`),
      `  ${proof()}`,
      `\nThe first two choose. Yours is piece ${pair[0].yours} for the first and piece ${pair[1].yours} for the second. Leave the pictures of the other one closed, or you will drift towards it.`,
      told
        ? `When both have answered, give their last lines to the dealer. It says whether the piece has won, and what to do next:\n\n  node "${join(here, "deal.mjs")}" verdict ${hand.id} "FIRST LOOK …, ${codes[0]}" "FIRST LOOK …, ${codes[1]}"`
        : `It has won when both would send yours and find it the more beautiful, and at least one of them was done sooner with it. The first time at least one must also have thought so at the first look. Then ask nobody else. Until then take out what they name, put in what they found missing, bring together what they had to collect, make the rest better, and run this again with new subagents, three rounds at most.`,
      `\nThe third checks what yours says and shows. Look into each thing it reports, and correct what is really wrong, whatever the other two chose.`
    );
  } else if (ready && plainSheet && !settled)
    L.push(
      `\nFRESH EYES: you made it, so you cannot see it. Start a new subagent with this brief:\n`,
      `  You are seeing a finished piece for the first time, as its reader and as a demanding art director. It was made ${wanted}`,
      `  Look at ${info.sheet}, then at the single views in ${out}: ${single.join(", ")}. Then look at ${plainSheet}: the same words set plainly, to hold it against.${going}${pressed}${info.earlier ? " Small pictures at the bottom marked “earlier” are other pieces by the same maker." : ""} ${eyes}`,
      `  1. Look at the sheet from arm’s length. What do you see first, second and third on each page? Say where the levels of the words run together, and whether the thing this reader keeps looking for can be picked out at once.`,
      `  2. Do the reader’s job with both: ${job} If that does not fit this piece, do the three things its reader will come to it for. Name every point where the plain one was quicker or clearer, and what got in the way in the finished one: ${slow}.`,
      `  3. Name the three worst things to look at: where, what is wrong, and the change that fixes it. Overlaps, uneven gaps, weak drawing, empty or crowded areas and dull stretches all count.`,
      `  4. Name anything wrong, missing or made up in the content.`,
      `  5. What would you still see tomorrow with your eyes shut? If that is nothing, or only a colour, say so. And what have you seen many times that this looks like? Name the part that does it.${info.earlier ? " Does it look like one of the earlier pieces?" : ""}`,
      `  6. Score 1 to 10: quick to use, beautiful, made for exactly this, finished in its details. 8 means a good studio would send it.`,
      `  Answer in at most 600 words.\n`,
      `Fix first whatever the plain one did better, by making words larger, heavier, fewer, level or closer to what they describe. The picture keeps its room and the colours keep their share: if the picture is weak, draw it better. Then fix the rest. Look again. Two rounds are enough, but if the last one made you rebuild a part, show that part to one more new reader. Keep the best version.`,
      `\nStart another one at the same time with this: ${proof()} Look into each thing it reports, and correct what is really wrong.`
    );
  if (ready && added) {
    const before = checked.replace(/\.html$/, "-before.html"); // the next look counts from what is checked now
    copyFileSync(checked, before);
    L.push(
      `\n${added} words in it are new since its content was checked, and nobody has checked those yet. Start a new subagent with exactly this prompt, and correct what is really wrong:\n`,
      `  ${proof(before)}`
    );
    noteChecked();
  }
  if (ready && hand?.plain)
    L.push(
      `\nNobody compares a plain piece, but what it says has to be right. Start a new subagent with exactly this prompt, unless that has been done and no word or figure has changed since. Then correct what is really wrong:\n`,
      `  ${proof()}`
    );
  console.log(L.join("\n"));
}

process.exit(ready ? 0 : 1);
