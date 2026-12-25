// Tests for lib/sources.mjs: slides folders, what is left when a run is stopped, PDFs, and decks drawn by LibreOffice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launch } from "../skills/bespoke/scripts/lib/chrome.mjs";
import { open } from "../skills/bespoke/scripts/lib/sources.mjs";
import { tmp } from "./tmp.mjs";

const scripts = fileURLToPath(new URL("../skills/bespoke/scripts/", import.meta.url)),
  load = createRequire(import.meta.url),
  Pptx = load(join(scripts, "vendor/pptxgen.cjs")),
  JSZip = load(join(scripts, "vendor/jszip.cjs")),
  dir = tmp("sources"),
  sleep = ms => new Promise(r => setTimeout(r, ms));

const deck = async (name, slides) => {
  const p = new Pptx(),
    f = join(dir, name);
  for (const [text, hidden] of slides) {
    const s = p.addSlide();
    s.addText(text, { x: 1, y: 1, w: 4, h: 1 });
    if (hidden) s.hidden = true;
  }
  await p.writeFile({ fileName: f });
  return f;
};

// A folder of slides as Claude Slides has it, from the files in it.
const slides = (name, files) => {
  const root = join(dir, name, "project");
  for (const [n, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, n)), { recursive: true });
    writeFileSync(join(root, n), text);
  }
  return join(dir, name);
};

test("a picture is looked for beside the slide that names it, and what deck.css names beside deck.css", async () => {
  const dot = side => `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><rect width="${side}" height="${side}" fill="red"/></svg>`,
    face = ["/System/Library/Fonts/Supplemental/Arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "C:/Windows/Fonts/arial.ttf"].find(existsSync),
    folder = slides("Food &copy; drink", {
      "deck.json": '{"title":"Shop","order":["a","b"]}',
      "deck.css": `@import "more.css"; @font-face{font-family:Own;src:url(faces/own.ttf)} h1{font-family:Own;color:red} section{background:url("img/ground.svg")} aside{display:block}`,
      "more.css": "h2{color:red}",
      "img/ground.svg": dot(30),
      "img/photo.svg": dot(20),
      "faces/none": "",
      "slides/near.svg": dot(10),
      "slides/a.html": `<section id="a"><h1>Shop</h1><h2>Hours</h2><img src="near.svg"><img src="../img/photo.svg"><aside>Say the price first.</aside></section>`,
      "slides/b.html": `<section id="b"><img src="img/photo.svg"><svg width="40" height="40"><defs><path id="p" d="M0 0h40v40z"/></defs><use href="#p"/></svg></section>`
    });
  if (face) copyFileSync(face, join(folder, "project/faces/own.ttf"));
  const source = await open(folder),
    browser = await launch();
  try {
    const page = await browser.newPage();
    await page.size(1920, 1080);
    await page.goto(source.url);
    assert.deepEqual(await page.eval("[...document.images].map(i => i.naturalWidth)"), [10, 20, 0]);
    assert.equal(page.problems.length, 1, JSON.stringify(page.problems));
    assert.match(page.problems[0].text, /ERR_FILE_NOT_FOUND, file:.*\/project\/slides\/img\/photo\.svg$/); // and it says where it was looked for
    assert.deepEqual(await page.eval(`["h1", "h2"].map(n => getComputedStyle(document.querySelector(n)).color)`), Array(2).fill("rgb(255, 0, 0)"));
    if (face) assert.equal(await page.eval("[...document.fonts][0].status"), "loaded");
    assert.equal(await page.eval(`document.querySelector("aside").getClientRects().length`), 0);
    // what a drawing takes from its own parts is still there
    assert.equal(await page.eval(`document.querySelector("use").getBoundingClientRect().width`), 40);
  } finally {
    await browser.close();
  }
});

test("what the speaker says goes along from a slides folder to PowerPoint", async () => {
  const said = ["Say the price out loud first. Then wait.", "Ask who has float: left, or two columns: they know."],
    out = join(dir, "notes.pptx"),
    folder = slides("notes", {
      "deck.json": '{"title":"Fares","order":["a","b","c"]}',
      "deck.css": "section{background:#fbf6e9;padding:128px}",
      "slides/a.html": `<section id="a"><h1>A crossing</h1><aside>${said[0]}</aside></section>`,
      "slides/b.html": `<section id="b"><h1>Three routes</h1><aside><p>${said[1]}</p></aside></section>`,
      "slides/c.html": `<section id="c"><h1>Thanks</h1></section>`
    });
  assert.deepEqual((await open(folder)).lost, [], "words for the speaker are no styles");
  writeFileSync(join(folder, "project/slides/c.html"), `<section id="c"><h1 style="float:left">Thanks</h1><aside>float</aside></section>`);
  assert.deepEqual((await open(folder)).lost, ["float"]);
  const r = await new Promise(ok =>
    execFile(process.execPath, [join(scripts, "to-pptx.mjs"), folder, out], (e, o, err) => ok({ code: e ? e.code : 0, out: o + err }))
  );
  assert.equal(r.code, 0, r.out);
  const zip = await JSZip.loadAsync(readFileSync(out)),
    words = async n => [...(await zip.file(n).async("string")).matchAll(/<a:t>([^<]*)/g)].map(m => m[1]).join("");
  for (const i of [0, 1]) {
    assert.ok((await words(`ppt/notesSlides/notesSlide${i + 1}.xml`)).includes(said[i]), `notes of slide ${i + 1}`);
    assert.doesNotMatch(await words(`ppt/slides/slide${i + 1}.xml`), /Say|Ask/);
  }
});

test("a run that is stopped before the browser opens takes its folder along", { skip: process.platform !== "darwin" }, async () => {
  const f = await deck("stopped.pptx", Array.from({ length: 6 }, (_, i) => [`Slide ${i}`])),
    home = mkdtempSync(join(dir, "t-")),
    env = { ...process.env, TMPDIR: home, TMP: home, TEMP: home },
    ours = () => readdirSync(home).filter(n => n.startsWith("bespoke-"));
  const run = spawn(process.execPath, [join(scripts, "snap.mjs"), f, "--out", join(home, "x.jpg")], { env, stdio: "ignore" }),
    over = new Promise(ok => run.on("exit", ok));
  for (let i = 0; i < 200 && !ours().length; i++) await sleep(20);
  assert.match(ours().join(), /bespoke-pptx-/);
  run.kill("SIGTERM");
  await over;
  assert.deepEqual(ours(), []);
});

test("a damaged PDF is called that, whatever draws it, and so is one that asks for a password", { skip: process.platform !== "darwin" }, async () => {
  const f = join(dir, "broken.pdf"),
    locked = join(dir, "locked.pdf");
  writeFileSync(f, "%PDF-1.4 this is not one");
  execFileSync("osascript", ["-l", "JavaScript", "-e", `ObjC.import("PDFKit"); function run([to]) {
    const d = $.PDFDocument.alloc.init, o = $.NSMutableDictionary.alloc.init;
    d.insertPageAtIndex($.PDFPage.alloc.init, 0);
    for (const k of [$.PDFDocumentUserPasswordOption, $.PDFDocumentOwnerPasswordOption]) o.setObjectForKey($("secret"), k);
    d.writeToFileWithOptions(to, o);
  }`, locked]);
  for (const PATH of [process.env.PATH, "/usr/bin:/bin:/usr/sbin:/sbin"]) {
    const was = process.env.PATH;
    try {
      process.env.PATH = PATH;
      await assert.rejects(open(locked), /locked\.pdf.*password/);
    } finally {
      process.env.PATH = was;
    }
    const r = await new Promise(ok =>
      execFile(process.execPath, [join(scripts, "snap.mjs"), f, "--out", join(dir, "x.jpg")], { env: { ...process.env, PATH } }, (e, out, err) =>
        ok({ code: e ? e.code : 0, out: out + err })
      )
    );
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /broken\.pdf.*damaged/);
  }
});

test("only the pages that are asked for are drawn, each under its own number, whatever draws them", { skip: process.platform !== "darwin" }, async () => {
  // Each page is a little wider than the one before.
  const at = [],
    f = join(dir, "twelve.pdf"),
    all = Array.from({ length: 12 }, (_, i) => i + 1);
  let text = "%PDF-1.4\n";
  for (const o of ["<</Type/Catalog/Pages 2 0 R>>", `<</Type/Pages/Count 12/Kids[${all.map(n => `${n + 2} 0 R`).join(" ")}]>>`, ...all.map(n => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${72 + 6 * n} 72]>>`)]) {
    at.push(text.length);
    text += `${at.length} 0 obj${o}endobj\n`;
  }
  writeFileSync(f, `${text}xref\n0 15\n0000000000 65535 f \n${at.map(a => `${String(a).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 15/Root 1 0 R>>\nstartxref\n${text.length}\n%%EOF\n`);
  const nth = p => Math.round((readFileSync(p).readUInt32BE(16) - 132) / 11),
    // what every Mac has gives no memory back before it ends, so it may only draw a few pages at a time
    bin = join(dir, "mac"),
    log = join(dir, "mac.log"),
    path = process.env.PATH;
  mkdirSync(bin);
  writeFileSync(join(bin, "osascript"), `#!/bin/sh\nfor a; do from=$to; to=$a; done\necho "$from $to" >> "${log}"\nexec /usr/bin/osascript "$@"\n`, { mode: 0o755 });
  try {
    for (const PATH of [path, `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`]) {
      process.env.PATH = PATH;
      const { pages: some } = await open(f, n => [2, 5, 6, 7, 12, 40].includes(n)),
        { pages: whole } = await open(f);
      assert.deepEqual(some.map(nth), [2, 5, 6, 7, 12]);
      assert.deepEqual([some.numbers, some.held, some.missing], [[2, 5, 6, 7, 12], 12, []]);
      assert.equal(readdirSync(dirname(some[0])).filter(n => n.endsWith(".png")).length, 5, "others were drawn as well");
      assert.deepEqual(whole.map(nth), all);
      assert.deepEqual([whole.held, whole.missing], [12, []]);
      const { pages: none } = await open(f, n => n > 12);
      assert.deepEqual([none.length, none.held, none.missing], [0, 12, []]);
    }
  } finally {
    process.env.PATH = path;
  }
  const spans = readFileSync(log, "utf8").trim().split("\n").map(l => l.split(" "));
  assert.ok(spans.every(([a, b]) => b - a < 5), spans.join(" | "));
});

test("LibreOffice is given the hidden slides as well, and they are named", { skip: process.platform === "win32" }, async () => {
  // Stands in for LibreOffice: keeps what it is given and hands back a PDF of one page.
  const bin = join(dir, "bin"),
    given = join(dir, "given.pptx"),
    pdf = join(dir, "one.pdf"),
    path = process.env.PATH;
  mkdirSync(bin);
  writeFileSync(pdf, "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 99 99]>>endobj\ntrailer<</Root 1 0 R>>");
  writeFileSync(join(bin, "qlmanage"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  writeFileSync(join(bin, "soffice"), `#!/bin/sh\nfor a; do last="$a"; done\ncp "$last" "${given}"\ncp "${pdf}" "$(dirname "$last")/deck.pdf"\n`, { mode: 0o755 });
  try {
    process.env.PATH = `${bin}:${path}`;
    const source = await open(await deck("office.pptx", [["One"], ["Two", true], ["Three"]]));
    assert.equal(source.type, "pdf");
    assert.deepEqual(source.hidden, [2]);
  } finally {
    process.env.PATH = path;
  }
  const zip = await JSZip.loadAsync(readFileSync(given));
  for (const n of [1, 2, 3]) assert.doesNotMatch(await zip.file(`ppt/slides/slide${n}.xml`).async("string"), /show="0"/);
});
