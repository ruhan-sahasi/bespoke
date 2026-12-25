// The check as people run it: exit codes, the picture sheet, the PDF, the record it keeps.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome } from "../skills/bespoke/scripts/lib/chrome.mjs";
import { decodePng, oklch } from "../skills/bespoke/scripts/lib/pixels.mjs";
import { tmp } from "./tmp.mjs";

const scripts = join(dirname(fileURLToPath(import.meta.url)), "../skills/bespoke/scripts"),
  dir = tmp("look");

// A page that was dealt a hand has to be alive. These are notices, and stand still.
const STILL = ["--keep", "still", "a notice on a door", "--keep", "no-hand", "a notice on a door"];

let looks = 0;
const run = (script, args, home = join(dir, "home"), env = {}) =>
  new Promise(ok =>
    execFile(
      process.execPath,
      [join(scripts, script), ...args, ...(script === "look.mjs" && !args.includes("--out") && !env.TMPDIR ? ["--out", join(dir, `out-${++looks}`)] : [])],
      { env: { ...process.env, BESPOKE_HOME: home, BESPOKE_THEME: "light", ...env }, encoding: "utf8" },
      (e, out, err) => ok({ code: e ? e.code : 0, out: out + err, json: out })
    )
  );

const file = (name, html) => {
  const f = join(dir, name);
  writeFileSync(f, html);
  return f;
};

const P = "The town library opens at nine and the reading room fills by ten, mostly with people who come for the newspapers and stay for the warmth of the old radiators.";
const page = (body, css = "") => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Reading room</title><style>html,body{background:#fff}body{margin:40px;font:18px/1.55 Georgia,serif;color:#111}p{max-width:34em}h1{font:400 76px/1.05 "Rockwell","Georgia",serif;margin:0 0 24px;color:#7a1f2b}${css}@media (max-width:500px){h1{font-size:44px!important}}</style><body>${body}</body></html>`;

// A set of slides or printed pages, with a section for each.
const sheets = (kind, w, h, bodies, css = "") => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Set</title><style>@page{size:${w}px ${h}px;margin:0}html,body{margin:0;background:#fff}section{width:${w}px;height:${h}px;position:relative;overflow:hidden;break-after:page;box-sizing:border-box;padding:60px;font:${kind === "slides" ? "36px" : "14px"}/1.45 Georgia,serif;color:#111}section:last-child{break-after:auto}h2{font:400 ${kind === "slides" ? "84px" : "40px"}/1.1 Rockwell,Georgia,serif;margin:0 0 20px}${css}</style>${bodies.map(b => `<section class="page">${b}</section>`).join("")}</html>`;

describe("look", { concurrency: 4 }, () => {
  test("of a long PDF no more is drawn than can be looked at, and pages that were not drawn in time are named", { skip: process.platform === "win32" }, async () => {
    // Stands in for poppler. Page 41 takes so long that the time is over.
    const bin = join(dir, "poppler"),
      book = file("book.pdf", "%PDF-1.4"),
      log = join(bin, "drawn.log");
    mkdirSync(bin);
    writeFileSync(join(bin, "red.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAFUAAABuAQMAAABshs13AAAABlBMVEXQAAD///+354PyAAAAFElEQVR42mNgGAWjYBSMglGADwAABSgAAYo4vkYAAAAASUVORK5CYII=", "base64"));
    writeFileSync(join(bin, "pdfinfo"), "#!/bin/sh\necho 'Pages:           300'\n", { mode: 0o755 });
    writeFileSync(join(bin, "pdftoppm"), `#!/bin/sh
      i=1 end=300
      for a; do case "$last" in -f) i=$a;; -l) end=$a;; esac; last=$a; done
      echo "$i-$end" >> "${log}"
      while [ "$i" -le "$end" ]; do
        to=$last-$(printf %03d "$i").png
        if [ "$i" -eq 41 ]; then head -c 60 "${bin}/red.png" > "$to"; kill $$; fi
        cp "${bin}/red.png" "$to"
        i=$((i+1))
      done`, { mode: 0o755 });
    const r = await run("look.mjs", [book, "--no-record"], undefined, { PATH: `${bin}:${process.env.PATH}` });
    assert.match(r.out, /book as print, prints on 300 sheets/);
    assert.match(r.out, /Not even drawn: pages 41 to 60 \(no time was left[^)]*\), pages 61 to 300/);
    assert.ok(readFileSync(log, "utf8").trim().split("\n").every(l => +l.split("-")[1] <= 60), readFileSync(log, "utf8"));
  });

  test("what a speaker says is none of the words on a slide", async () => {
    const drawn = notes => sheets("slides", 1280, 720, ["#1f6f54", "#c8452b", "#2a4b8d"].map(ink =>
        `<svg width="700" height="420" style="position:absolute;left:290px;top:120px"><path d="M20 400L200 60L380 300L520 140L680 400Z" fill="${ink}"/></svg>${notes ? `<aside hidden>${P}</aside>` : ""}`
      ), "section{border-left:12px solid #dfeee6;background:#eef6f1}"),
      [bare, noted] = await Promise.all([false, true].map(n => run("look.mjs", [file(`notes-${n}.html`, drawn(n)), "--as", "slides", "--no-record", "--json"])));
    const found = r => JSON.parse(r.json).signs.map(s => s.id);
    assert.deepEqual(found(noted), found(bare));
  });

  test("a page that was never dealt gets a sheet and what was found, but no readers, and no record", async () => {
    const out = join(dir, "good"),
      r = await run(
        "look.mjs",
        [
          file("good.html", page(`<h1>The radiators come on at nine</h1><p>${P}</p><table style="margin-top:40px;border-spacing:0 8px"><tr><th align="left">Day</th><th align="right" style="padding-left:60px">Opens</th></tr><tr><td>Monday</td><td align="right">9.00</td></tr><tr><td>Sunday</td><td align="right">11.00</td></tr></table>`)),
          "--as", "page", "--out", out
        ],
        join(dir, "home-good")
      );
    assert.equal(r.code, 0, r.out);
    // whether it is ours, or an older one to be made over, only the one who called this knows
    assert.doesNotMatch(r.out, /READY|FRESH EYES|do what it says/);
    assert.match(r.out, /--hand[^]*step 1/);
    assert.ok(statSync(join(out, "sheet.jpg")).size > 5000);
    // somebody else's page, looked at before it is made over, is none of our designs
    assert.ok(!existsSync(join(dir, "home-good", "ledger.jsonl")));
    assert.ok(!existsSync(join(dir, "home-good", "shots")));
  });

  test("the usual look does not pass, and one sign can be kept for a reason", async () => {
    const f = file(
      "usual.html",
      page(
        `<p class="e">How it works</p><h1>Unlock your best mornings</h1><p>${P}</p><p class="e">Why us</p><h2>Built for people, not for metrics</h2><p>${P}</p><p class="e">Plans</p><h2>Simple prices</h2><p>${P}</p>`,
        "body{font-family:Inter,sans-serif;background:#faf7f0}.e{font-size:12px;letter-spacing:.12em;text-transform:uppercase;margin:40px 0 4px}h1,h2{font-family:Inter,sans-serif;margin:0 0 12px}"
      )
    );
    const [a, b, c] = await Promise.all([
      run("look.mjs", [f, "--as", "page", "--no-record"]),
      run("look.mjs", [f, "--as", "page", "--no-record", "--keep", "eyebrow", "their template has them"]),
      run("look.mjs", [f, "--as", "page", "--no-record", "--keep", "eyebrow", "brand", "--keep", "eyebrows", "the brand book asks for these labels"])
    ]);
    assert.equal(a.code, 1, a.out);
    assert.match(a.out, /✗ eyebrow/);
    assert.match(a.out, /NOT READY/);
    assert.doesNotMatch(b.out, /✗ eyebrow|--keep/);
    assert.match(c.out, /✗ eyebrow/);
    assert.match(c.out, /--keep eyebrow [^\n]*reason/);
    assert.match(c.out, /--keep eyebrows [^\n]*nothing/);
  });

  test("a page is looked at once its opening is over and once what shows on scrolling is there", async () => {
    const pair = (id, top) => `<div style="position:relative;height:70px;margin-top:${top}px"><span style="position:absolute;top:0;left:0">${id} until eight tonight</span><span id="${id}" style="position:absolute;top:44px;left:0">Closed on ${id} mornings</span></div>`,
      moves = `<script>
        setTimeout(() => { let n = 44; const t = setInterval(() => { early.style.top = (n -= 2) + "px"; if (n <= 8) clearInterval(t); }, 40); }, 700);
        new IntersectionObserver(([e]) => { if (e.isIntersecting) late.style.top = "6px"; }).observe(late);
      </script>`,
      f = file("opening.html", page(`<h1>Winter hours</h1>${pair("early", 20)}${`<p>${P}</p>`.repeat(4)}${pair("late", 1800)}${moves}`)),
      r = await run("look.mjs", [f, "--as", "page", "--no-record"]);
    assert.match(r.out, /overlapping-text ×2/);
    assert.match(r.out, /early until eight/);
    assert.match(r.out, /late until eight/);
  });

  test("what comes in with the scrolling is looked at as somebody sees it who has scrolled past, and what goes out with it as it was before", async () => {
    const out = join(dir, "scrolled"),
      ways = ["in", "in", "both", "pair", "in", "in"],
      room = (way, i) => `<section class="${way}"><div style="height:60px;background:hsl(${i * 50} 60% 45%)"></div><h2>Room ${i}</h2><p class="faint">Nobody can read about room ${i}.</p><p>${P}</p><p>${P}</p></section>`,
      f = file("scrolled.html", page(
        `<div class="out"><h1>Winter hours</h1><p class="faint">Nobody can read the opening.</p></div><p class="drift">Doors open at nine, all winter long.</p>${ways.map(room).join("")}`,
        `@keyframes in{from{opacity:0;transform:translateY(60px)}to{opacity:1;transform:none}}@keyframes out{to{opacity:0;transform:translateY(-200px)}}@keyframes drift{to{transform:translateY(700px)}}@keyframes both{30%,70%{opacity:1}}
        section{margin-top:100px}.in{animation:in linear both;animation-timeline:view();animation-range:entry 0% cover 30%}.out{animation:out linear both;animation-timeline:scroll();animation-range:0 600px}.drift{animation:drift linear both;animation-timeline:scroll()}
        .both{opacity:0;animation:both linear both;animation-timeline:view()}.pair{animation:in linear forwards,out linear forwards;animation-timeline:view();animation-range:entry,exit}.faint{color:#d8d8d8}`
      )),
      r = await run("look.mjs", [f, "--as", "page", "--no-record", "--state", "a press", "h1", "--out", out]);
    assert.match(r.out, /✗ low-contrast ×7/, r.out);
    assert.doesNotMatch(r.out, /overlapping-text|clipped-text|never-appears|unread/);
    const [first, last, phone] = await Promise.all(["desktop.jpg", "desktop-3.jpg", "phone.jpg"].map(n => picture(join(out, n)))),
      // each room has a colour of its own, so the pictures show which of them are there
      rooms = (img, from, step) => {
        const seen = new Set();
        for (let x = from; x < img.w; x += step)
          for (let y = 0; y < img.h; y += 6) {
            const c = oklch(img.at(x, y));
            if (c.C > 0.05) seen.add(Math.round(c.h / 20));
          }
        return seen.size;
      };
    assert.equal(rooms(phone, 200, 410), 6);
    assert.equal(rooms(last, 700, 9999), 1);
    let ink = 0;
    for (let y = 40; y < 130; y += 2) for (let x = 40; x < 500; x += 2) if (close(first.at(x, y), RED)) ink++;
    assert.ok(ink > 100, `the title is gone: ${ink}`);
  });

  test("a page whose words never come up on a phone does not pass, and one that shows them only for a while says so", async () => {
    const part = (i, n = 12) => `<section class="r"><h2>Room ${i}</h2>${`<p>${P}</p>`.repeat(n)}</section>`,
      watch = (threshold, does) => `<script>const o = new IntersectionObserver(all => all.forEach(e => ${does}), { threshold: ${threshold} }); document.querySelectorAll(".r").forEach(e => o.observe(e));</script>`,
      make = (name, body) => file(name, page(`<h1>Winter hours</h1><p>${P}</p>${body}`, ".r{opacity:0;transition:opacity .4s}.r.in{opacity:1}")),
      once = "{ if (e.isIntersecting) e.target.classList.add('in'); }",
      [tall, first, fleeting, one] = await Promise.all([
        make("never.html", part(1) + part(2) + part(3) + watch(0.6, once)),
        make("came.html", part(1) + part(2) + part(3) + watch(0, once)),
        make("fleeting.html", part(1) + part(2) + part(3) + watch(0, "e.target.classList.toggle('in', e.isIntersecting)")),
        make("one-lost.html", [1, 2, 3, 4].map(i => part(i, 3)).join("") + part(5, 10) + watch(0.6, once))
      ].map(f => run("look.mjs", [f, "--as", "page", "--no-record"])));
    assert.equal(tall.code, 1, tall.out);
    assert.match(tall.out, /✗ never-appears ×3 \[390px wide\]: most of the page never appears on a phone\n[^\n]*“Room 1 [^\n]*px tall in a window of 844px[^]*threshold/);
    assert.equal(first.code, 0, first.out);
    assert.doesNotMatch(first.out, /never|unread/);
    assert.equal(fleeting.code, 0, fleeting.out);
    assert.match(fleeting.out, /· unread[^\n]*\n[^\n]*only while it is on the screen[^\n]*“Room \d [^\n]* and \d more/);
    // where the rest is there, the part that is missing is named
    assert.equal(one.code, 0, one.out);
    assert.match(one.out, /· unread \[390px wide\][^\n]*\n[^\n]*never appears[^\n]*“Room 5 /);
  });

  test("a hint can be kept for a reason, a fault cannot", async () => {
    // Its heading is no louder than the text, which is a hint, and its quotation marks are straight, which is a fault.
    const f = file("hints.html", page(`<h1 style="font-size:20px">Winter hours</h1>${`<p>${P}</p>`.repeat(5)}<p>It's the "old" radiator that hums.</p>`)),
      r = await run("look.mjs", [f, "--as", "page", "--no-record", "--keep", "quiet-title", "a notice to be read, not seen from afar", "--keep", "straight-quotes", "it is meant to look like that"]);
    assert.doesNotMatch(r.out, /· quiet-title/);
    assert.match(r.out, /kept quiet-title: a notice to be read/);
    assert.match(r.out, /✗ straight-quotes/);
    assert.equal(r.code, 1);
  });

  test("only its pictures stay behind on the disk", async () => {
    const tmp = mkdtempSync(join(dir, "tmp-")),
      old = ["bespoke-look-a1b2c3", "bespoke-look-a1b2c3-readers", "bespoke-chrome-d4e5f6", "somebody-else"].map(n => join(tmp, n));
    for (const [i, d] of [...old, join(tmp, "bespoke-look-today1")].entries()) {
      mkdirSync(d);
      if (i === 3) continue;
      writeFileSync(join(d, ".bespoke"), "");
      if (i < old.length) for (const f of [join(d, ".bespoke"), d]) utimesSync(f, new Date(Date.now() - 2 * 864e5), new Date(Date.now() - 2 * 864e5));
    }
    const r = await run("look.mjs", [file("tidy.html", sheets("print", 816, 1056, [`<h2>Winter hours</h2><p>${P}</p>`])), "--as", "print"], join(dir, "home-tidy"), { TMPDIR: tmp, TMP: tmp, TEMP: tmp });
    assert.match(r.out, /Look at it now/);
    assert.deepEqual(old.map(existsSync), [false, false, false, true]); // its own from two days ago are gone, others’ are not
    const left = readdirSync(tmp).filter(f => f.startsWith("bespoke-") && !/^bespoke-(slots|office-fonts|look-today1)/.test(f));
    assert.equal(left.length, 1, left.join(", "));
    assert.ok(existsSync(join(tmp, left[0], "sheet.jpg")));
  });

  test("a browser that dies at the start is given one more try", { skip: process.platform === "win32" }, async () => {
    const flaky = file("flaky-chrome", `#!/bin/sh\nif [ ! -f "${join(dir, "tried")}" ]; then touch "${join(dir, "tried")}"; exit 1; fi\nexec "${findChrome()}" "$@"\n`);
    chmodSync(flaky, 0o755);
    const r = await run("look.mjs", [file("flaky.html", page(`<h1>Open until eight</h1><p>${P}</p>`)), "--as", "page", "--no-record"], undefined, { CHROME_PATH: flaky });
    assert.match(r.out, /once more/);
    assert.match(r.out, /Look at it now/);
  });

  test("a drawing in a file of its own is looked at on a small page, as large as it says it is", async () => {
    const rose = `<circle cx="400" cy="560" r="230" fill="#c2412c"/><path d="M400 330 V790 M170 560 H630" stroke="#fbe9c8" stroke-width="14"/>`,
      drawing = (name, size, words, scale = 1) => file(name, `<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" ${size}><g transform="scale(${scale})"><rect width="800" height="1131" fill="#fbe9c8"/>${rose}${words}</g></svg>`),
      title = `<text x="70" y="180" font-family="Rockwell,Georgia" font-size="104" fill="#241a12">Harvest fair</text>`,
      line = (size, ink) => `<text x="70" y="1000" font-family="Georgia" font-size="${size}" fill="${ink}">Saturday at ten, behind the church</text>`,
      outs = ["poster", "faint", "paper"].map(n => join(dir, `svg-${n}`)),
      [poster, faint, paper] = await Promise.all([
        [drawing("poster.svg", 'viewBox="0 0 800 1131" width="800" height="1131"', title + line(32, "#241a12"))],
        [drawing("faint.svg", 'viewBox="0 0 800 1131"', title + line(32, "#f0dcb4"))],
        [drawing("paper.svg", 'viewBox="0 0 210 297" width="210mm" height="297mm"', title + line(20, "#241a12"), 0.2625), "--as", "print"] // its unit is a millimetre
      ].map((args, i) => run("look.mjs", [...args, "--no-record", "--out", outs[i]])));
    assert.equal(poster.code, 0, poster.out);
    assert.match(poster.out, /^poster as page\n/);
    assert.match(poster.out, /WELL MADE: yes/, poster.out);
    assert.doesNotMatch(poster.out, /sideways-scroll|no-title|no-viewport|px wide/);
    const view = await picture(join(outs[0], "desktop.jpg"));
    assert.ok(Math.abs(view.h / view.w - 1131 / 800) < 0.01, `${view.w} by ${view.h}`);
    assert.match(faint.out, /✗ low-contrast[^\n]*\n[^\n]*Saturday at ten/);
    assert.match(paper.out, /as print, 1 page, prints on 1 sheet\n/);
    assert.match(paper.out, /WELL MADE: yes/, paper.out);
    // By its address it can only be shown as it is.
    const server = createServer((_, answer) => answer.setHeader("content-type", "image/svg+xml").end(readFileSync(join(dir, "poster.svg"))));
    await new Promise(ok => server.listen(0, "127.0.0.1", ok));
    const served = await run("look.mjs", [`http://127.0.0.1:${server.address().port}/poster.svg`, "--no-record"]);
    server.close();
    assert.equal(served.code, 2);
    assert.match(served.out, /^((Other pages|The browser closed)[^\n]*\n)*bespoke look: there is no page at http:[^\n]*\.svg file[^\n]*\n$/);
  });

  test("a missing or unreadable file says so", async () => {
    const [a, b, c] = await Promise.all([
      run("look.mjs", [join(dir, "nope.html")]),
      run("look.mjs", [file("x.docx", "x")]),
      run("look.mjs", [file("x.svg", "x")])
    ]);
    assert.equal(a.code, 2);
    assert.match(a.out, /Nothing at/);
    assert.equal(b.code, 2);
    assert.match(b.out, /Cannot open/);
    assert.equal(c.code, 2);
    assert.match(c.out, /^bespoke look: There is no drawing in x\.svg/);
  });

  test("print makes a PDF with one sheet for each page, and notices a half-empty one", async () => {
    const out = join(dir, "print"),
      full = `<h2>Winter hours</h2>${`<p style="margin:0 0 14px">${P}</p>`.repeat(15)}`,
      r = await run("look.mjs", [
        file("set.html", sheets("print", 816, 1056, [full, `<h2>Summer hours</h2><p>${P}</p>`])), "--as", "print",
        "--out", out, "--no-record"
      ]);
    assert.match(r.out, /half-empty-page/);
    assert.doesNotMatch(r.out, /page-breaks/);
    const pdf = readFileSync(join(out, "set.pdf"), "latin1");
    assert.equal((pdf.match(/\/Type\s*\/Page[^s]/g) || []).length, 2);
  });

  test("slides that are read instead of watched are named", async () => {
    const r = await run("look.mjs", [
      file(
        "deck.html",
        sheets(
          "slides",
          1920,
          1080,
          [`<h2>Heat costs more than books</h2><p>${P}</p>`, `<h2>What we heard</h2>${`<p>${P}</p>`.repeat(4)}`],
          "p{max-width:1500px}"
        )
      ),
      "--as",
      "slides",
      "--no-record"
    ]);
    assert.match(r.out, /too-many-words/);
    assert.match(r.out, /slide 2/);
  });

  test("big letters are measured by what is printed, not by the height of their line", async () => {
    const deck = (name, top) =>
      file(
        name,
        sheets("slides", 1920, 1080, [`<h2 style="top:${top}px">we work</h2><p>Forty members, nine years.</p>`],
          "h2{position:absolute;left:90px;margin:0;font:700 330px/.72 Helvetica,Arial,sans-serif}p{position:absolute;left:90px;top:700px;font-size:44px}")
      );
    const [inside, over] = await Promise.all([
      run("look.mjs", [deck("ink1.html", 40), "--as", "slides", "--no-record"]),
      run("look.mjs", [deck("ink2.html", -80), "--as", "slides", "--no-record"])
    ]);
    assert.doesNotMatch(inside.out, /off-the-edge|tight-margin/);
    assert.match(over.out, /off-the-edge/);
  });

  test("a long page is shown in parts that can be read", async () => {
    // the size is written in the frame header of a JPEG
    const size = f => {
      const b = readFileSync(f);
      for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2))
        if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    };
    const out = join(dir, "long"),
      r = await run("look.mjs", [
        file("long.html", page(`<h1>The radiators come on at nine</h1>${`<h2>Another day</h2><p>${P}</p><p>${P}</p>`.repeat(14)}`)),
        "--as", "page", "--no-record", "--out", out
      ]),
      wide = readdirSync(out).filter(f => /^desktop(-\d)?\.jpg$/.test(f)).sort();
    assert.ok(wide.length >= 3, `${wide.join()} ${r.out}`);
    for (const f of wide) assert.ok(size(join(out, f))[1] <= 1800, `${f} ${size(join(out, f))}`);
    // on a phone the page is many screens long, so it is cut into columns that stand side by side
    const [w, h] = size(join(out, "phone.jpg"));
    assert.ok(w > 390 * 3 && h <= 1800, `${w} by ${h}`);
    assert.match(r.out, /desktop-2/);
  });

  test("a page that breaks only between the usual widths is caught", async () => {
    const r = await run("look.mjs", [
      file(
        "between.html",
        page(
          `<h1>The radiators come on at nine</h1><div class="w"><p>${P}</p></div>`,
          "@media (min-width:1000px) and (max-width:1300px){.w{width:1500px;border-top:1px solid #111}}"
        )
      ),
      "--as", "page", "--no-record"
    ]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /sideways-scroll \[1280, 1180, 1024px wide\]/);
  });

  test("an app that breaks between the usual widths, further down than its first screen, is caught too", async () => {
    const r = await run("look.mjs", [
      file(
        "between-app.html",
        page(
          `<main><h1>Loans</h1>${`<p>${P}</p>`.repeat(24)}<div class="w"><p>Two books are due on Monday</p><p>One film is due on Friday</p></div></main>`,
          "body{margin:0;height:100vh}main{height:100%;box-sizing:border-box;overflow:auto;padding:30px}@media (min-width:1000px) and (max-width:1300px){.w p{height:4px;margin:0}}"
        )
      ),
      "--as", "app", "--no-record"
    ]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /overlapping-text \[1280, 1180, 1024px wide\]/);
  });

  test("a piece asked for plain is not marked down for being plain", async () => {
    const home = join(dir, "home-plain"),
      d = await run("deal.mjs", ["--job", "recall", "--as", "page", "--plain", "--about", "class questions"], home),
      id = /HAND (\w+)/.exec(d.out)[1];
    const f = file("plain.html", `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Questions</title><style>html,body{background:#fff}body{margin:40px;font:18px/1.5 Helvetica,Arial,sans-serif;color:#000}dl{max-width:34em}dt{font-weight:700}dd{margin:0 0 26px}</style><dl>${[1, 2, 3, 4].map(i => `<dt>What opens at ${i + 6} o’clock?</dt><dd>${P}</dd>`).join("")}</dl>`);
    const [a, b] = await Promise.all([
      run("look.mjs", [f, "--as", "page", "--no-record"], home),
      run("look.mjs", [f, "--as", "page", "--no-record", "--hand", id], home)
    ]);
    assert.match(a.out, /no-idea/);
    assert.doesNotMatch(b.out, /no-idea|one-voice|no-face/);
    assert.equal(b.code, 0, b.out);
    assert.match(b.out, /^READY/m);
    assert.doesNotMatch(b.out, /FRESH EYES/);
    // nobody compares it, but what it says is still checked
    assert.match(readFileSync(/Read (\/.+\/check\.md) and do what it says/.exec(b.out)[1], "utf8"), /class questions/);
  });

  test("whoever checks the content of a tool is asked to follow its buttons, also on another day", async () => {
    const home = join(dir, "home-content"),
      d = await run("deal.mjs", ["--job", "track", "--as", "app", "--plain", "--about", "a water log"], home),
      id = /HAND (\w+)/.exec(d.out)[1],
      f = file("log.html", page(`<h1>Water today</h1><p>${P}</p><p><button style="font:20px Arial;padding:14px 20px" onclick="this.textContent = 'Added'">Add a glass</button></p>`)),
      r = await run("look.mjs", [f, "--as", "app", "--no-record", "--hand", id, "--keep", "no-idea", "asked for plain", "--state", "added", "button"], home),
      told = /Read (\/.+\/check\.md) and do what it says/.exec(r.out);
    assert.ok(told, r.out);
    const brief = readFileSync(told[1], "utf8");
    assert.match(brief, /what each control does[\s\S]*another day[\s\S]*left open overnight/);
    // a cost put in late, after somebody has paid: the app asked them for the whole sum again
    assert.match(brief, /in another order[\s\S]*only half of it done[\s\S]*after a result has been copied, paid[\s\S]*what was done before still counted/);
    assert.match(brief, /asks its reader questions[\s\S]*before an answer is given[\s\S]*Can the answer be read there/);
    // everybody shares one scratch folder, and pictures of its own would lie about in it
    assert.match(brief, /What they write goes into \/.+\/check\. Change nothing else/);
  });

  test("the brief asks a reviewer only for what pictures can answer", async () => {
    const home = join(dir, "home-brief"),
      d = await run(
        "deal.mjs",
        ["--job", "look-up", "--as", "page", "--tone", "calm", "--about", "library opening hours"],
        home
      ),
      id = /^HAND (\w+)/m.exec(d.out)[1],
      sound = (n, h1) => file(n, page(`<h1>${h1}</h1><p>${P}</p>`)),
      plain = sound("b1-plain.html", "Opening hours");
    const first = await run(
      "look.mjs",
      [
        sound("b1.html", "Open until eight tonight"), "--as", "page", "--hand", id, "--keep", "no-idea",
        "one short notice", ...STILL, "--beside", plain
      ],
      home
    );
    assert.match(first.out, /FRESH EYES/);
    assert.match(first.out, /Pick five facts/);
    assert.doesNotMatch(first.out, /stranger|print in grey|“earlier”|earlier pieces/i);
    const next = await run("deal.mjs", ["--job", "look-up", "--as", "page", "--tone", "loud", "--about", "holiday closing"], home);
    const second = await run(
      "look.mjs",
      [
        file(
          "b2.html",
          page(
            `<h1>Shut for the holiday</h1><p>${P}</p><p>${P}</p>`,
            "body{background:#0b5d4e;color:#fff;font:19px/1.5 Georgia}h1{font-size:90px;line-height:1;color:#fff}"
          )
        ),
        "--as", "page", "--hand", /^HAND (\w+)/m.exec(next.out)[1], "--keep", "no-idea", "one short notice", "--keep",
        "flat-field", "one short notice", ...STILL, "--beside", plain
      ],
      home
    );
    assert.match(second.out, /“earlier”/);
  });

  test("a page that was dealt a hand has to move, answer and be worked, and no other page has to", async () => {
    const home = join(dir, "home-alive"),
      f = file("alive.html", page(`<h1>Open until eight tonight</h1><p>${P}</p>`)),
      deal = async job => /^HAND (\w+)/m.exec((await run("deal.mjs", ["--job", job, "--as", "page", "--tone", "calm", "--about", "library opening hours"], home)).out)[1],
      look = (id, ...more) => run("look.mjs", [f, "--as", "page", ...(id ? ["--hand", id] : []), "--keep", "no-idea", "one short notice", "--no-record", "--json", ...more], home),
      told = r => Object.fromEntries(JSON.parse(r.json).motion.map(s => [s.id, s.level]));
    const [sold, sought] = [await deal("launch"), await deal("look-up")];
    assert.deepEqual(told(await look(sold)), { still: "sign", paper: "sign", "no-hand": "sign" });
    // one that people come back to for something needs no scene in its way
    assert.deepEqual(told(await look(sought)), { still: "sign", paper: "warn", "no-hand": "sign" });
    assert.deepEqual(told(await look(null)), {});
    assert.deepEqual(told(await look(null, "--film")), { still: "warn", paper: "warn", "no-hand": "warn" });
  });

  test("a dealt piece is held against the same words set plainly", async () => {
    const home = join(dir, "home-beside"),
      d = await run(
        "deal.mjs",
        ["--job", "look-up", "--as", "page", "--tone", "calm", "--about", "library opening hours"],
        home
      ),
      id = /^HAND (\w+)/m.exec(d.out)[1],
      out = join(dir, "beside"),
      f = file("beside.html", page(`<h1>Open until eight tonight</h1><p>${P}</p>`)),
      plain = file("beside-plain.html", page(`<h2>Opening hours</h2><p>${P}</p>`)),
      base = [f, "--as", "page", "--hand", id, "--keep", "no-idea", "one short notice", ...STILL, "--no-record", "--out", out];
    const alone = await run("look.mjs", base, home);
    assert.equal(alone.code, 1, alone.out);
    assert.match(alone.out, /NOT READY/);
    assert.match(alone.out, /--beside/);
    assert.doesNotMatch(alone.out, /FRESH EYES/);
    const lost = await run("look.mjs", [...base, "--beside", join(dir, "nowhere.html")], home);
    assert.equal(lost.code, 1, lost.out);
    assert.match(lost.out, /nothing at .*nowhere\.html/i);
    const both = await run("look.mjs", [...base, "--beside", plain], home);
    assert.equal(both.code, 0, both.out);
    assert.match(both.out, /FRESH EYES/);
    const shown = /(\S+plain\S*\.jpg)/.exec(both.out);
    assert.ok(shown && existsSync(shown[1]), both.out);
  });

  test("a piece can be held against somebody else's version without saying whose is whose", async () => {
    const home = join(dir, "home-against"),
      d = await run(
        "deal.mjs",
        ["--job", "look-up", "--as", "print", "--tone", "calm", "--about", "library opening hours"],
        home
      ),
      id = /^HAND (\w+)/m.exec(d.out)[1],
      out = join(dir, "against"),
      full = (h, n = 15) => `<h2>${h}</h2>${`<p style="margin:0 0 14px">${P}</p>`.repeat(n)}`,
      mine = file("my-final.html", sheets("print", 816, 1056, [full("Winter hours", 12), full("Summer hours", 12)])),
      other = file("ordinary-one.html", sheets("print", 816, 1056, ["Monday", "Friday", "Sunday"].map(h => full(h)))),
      base = [mine, "--as", "print", "--hand", id, "--no-record", "--out", out, "--keep", "no-idea", "a plain notice"];
    const lost = await run("look.mjs", [...base, "--against", join(dir, "nowhere.html")], home);
    assert.equal(lost.code, 1, lost.out);
    assert.match(lost.out, /nothing at .*nowhere\.html/i);

    const r = await run("look.mjs", [...base, "--against", other], home);
    assert.equal(r.code, 0, r.out);
    // two readers, each with a file to read, and the pieces the other way round for the second
    const told = [...r.out.matchAll(/Read (\/.+\.md) and do what it says/g)].map(m => m[1]),
      briefs = told.filter(f => /reader-\d\.md$/.test(f)).map(f => readFileSync(f, "utf8"));
    assert.equal(briefs.length, 2, r.out);
    const folders = briefs.map(b => [1, 2].map(n => new RegExp(`Piece ${n}: (\\S+)/sheet\\.jpg`).exec(b)?.[1]));
    assert.deepEqual(folders[0], [...folders[1]].reverse());
    const yours = /Yours is piece (\d) for the first and piece (\d) for the second/.exec(r.out).slice(1).map(Number);
    briefs.forEach((brief, i) => {
      const views = folders[i].map(f => readdirSync(f));
      // only pictures, and nothing that tells the two apart
      for (const v of views) assert.ok(v.includes("sheet.jpg") && v.every(f => f.endsWith(".jpg")), v.join());
      assert.doesNotMatch(brief, /my-final|ordinary|yours|--against|REQUEST/);
      assert.match(brief, /library opening hours/);
      // the one said to be ours is ours: it has two pages, the other three
      assert.equal(views[yours[i] - 1].filter(f => /^page-/.test(f)).length, 2, r.out);
      assert.equal(views[2 - yours[i]].filter(f => /^page-/.test(f)).length, 3, r.out);
      assert.match(brief, /FIRST LOOK n, EASIER n, BEAUTIFUL n, MADE FOR THIS n, SEND n, [A-Z]\d[A-Z]/);
      assert.match(brief, /before you read either[^]*OUT:[^]*MISSING:[^]*TOGETHER:[^]*BETTER:/);
      assert.match(brief, /run nothing/i);
      assert.doesNotMatch(brief, /window after window/);
    });
    // and nothing of ours lies next to them, where a reader who lists the folder would see it
    const beside = readdirSync(dirname(folders[0][0])).filter(f => !folders[0].some(d => d.endsWith(`/${f}`)));
    assert.deepEqual(beside.sort(), ["reader-1.md", "reader-2.md"]);

    // a third one checks what ours says, and stands where the two would not come across it
    const [check, ...more] = told.filter(f => !/reader-\d\.md$/.test(f)),
      content = readFileSync(check, "utf8");
    assert.equal(more.length, 0, r.out);
    assert.match(r.out, /three new subagents/);
    assert.ok(!check.startsWith(dirname(folders[0][0])), check);
    assert.match(content, /library opening hours/);
    assert.ok(content.includes(mine) && content.includes(join(out, "sheet.jpg")), content);
    assert.doesNotMatch(content, /ordinary-one|what each control does|asks its reader questions/);

    // their last lines carry a code, so it is known which piece each of them meant; once both choose ours, nobody else is asked
    const answers = briefs.map((b, i) => /FIRST LOOK n.*/.exec(b)[0].replace(/\bn\b/g, yours[i]));
    assert.notEqual(answers[0].slice(-3), answers[1].slice(-3));
    const won = await run("deal.mjs", ["verdict", id, answers[1], answers[0]], home);
    assert.match(won.out, /^WON/m);
    const last = await run("look.mjs", [...base, "--against", other], home);
    assert.equal(last.code, 0, last.out);
    assert.match(last.out, /READY.*hand it over/i);
    assert.doesNotMatch(last.out, /FRESH EYES|do what it says|--request/);

    // what goes in after its content was checked is checked too, once, and a few words put right are not
    const was = readFileSync(mine, "utf8"),
      grown = async words => {
        writeFileSync(mine, was.replace("</p>", ` ${words}</p>`));
        return run("look.mjs", [...base, "--against", other], home);
      },
      few = await grown("Ring the bell twice if nobody comes to the door."),
      rows = Array.from({ length: 12 }, (_, i) => `Room ${i + 1} opens at ${i + 7} and closes at ${i + 9}.`).join(" "),
      many = await grown(rows);
    assert.equal(few.code, 0, few.out);
    assert.doesNotMatch(few.out, /do what it says|are new/);
    assert.match(many.out, /READY\. Two readers have chosen it already[^\n]*have what is new in it checked/);
    const [recheck, ...others] = [...many.out.matchAll(/Read (\/.+\.md) and do what it says/g)].map(m => m[1]);
    assert.equal(others.length, 0, many.out);
    const what = readFileSync(recheck, "utf8"),
      before = /as it stands in (\S+-before\.html)/.exec(what)[1];
    assert.doesNotMatch(readFileSync(before, "utf8"), /Room 12 opens/);
    assert.ok(what.includes(mine) && /Check only that/.test(what), what);
    assert.doesNotMatch((await grown(rows)).out, /do what it says|are new/);
  });

  test("as much to read as in the ordinary version is said once, before anybody is asked", async () => {
    const home = join(dir, "home-much"),
      d = await run("deal.mjs", ["--job", "look-up", "--as", "print", "--tone", "calm", "--about", "library opening hours"], home),
      id = /^HAND (\w+)/m.exec(d.out)[1],
      text = n => sheets("print", 816, 1056, [`<h2>Winter hours</h2>${`<p style="margin:0 0 14px">${P}</p>`.repeat(n)}`]),
      other = file("much-other.html", text(14)),
      mine = file("much.html", text(15)),
      look = () => run("look.mjs", [mine, "--as", "print", "--hand", id, "--no-record", "--out", join(dir, "much"), "--keep", "no-idea", "a plain notice", "--against", other], home);
    const first = await look();
    assert.equal(first.code, 1, first.out);
    assert.match(first.out, /NOT READY[^]*BEFORE ANYBODY IS ASKED: (\d+) words on the sheet, the ordinary version has (\d+)/);
    assert.match(first.out, /more-to-read/);
    assert.doesNotMatch(first.out, /do what it says/);
    // it stays a hint, and the maker decides
    const second = await look();
    assert.equal(second.code, 0, second.out);
    assert.match(second.out, /· more-to-read/);
    assert.equal([...second.out.matchAll(/Read (\/.+\.md) and do what it says/g)].length, 3, second.out);
  });

  test("a PDF from somebody else is shown to the readers as large as ours", async () => {
    const home = join(dir, "home-pdf"),
      d = await run("deal.mjs", ["--job", "look-up", "--as", "print", "--tone", "calm", "--about", "library opening hours"], home),
      id = /^HAND (\w+)/m.exec(d.out)[1],
      full = h => `<h2>${h}</h2>${`<p style="margin:0 0 14px">${P}</p>`.repeat(15)}`,
      theirs = join(dir, "theirs"),
      out = join(dir, "vs-pdf"),
      common = ["--as", "print", "--no-record", "--keep", "no-idea", "a plain notice"];
    await run("look.mjs", [file("theirs.html", sheets("print", 816, 1056, ["Monday", "Friday", "Sunday"].map(full))), ...common, "--out", theirs], home);
    const look = () => run("look.mjs", [file("ours.html", sheets("print", 816, 1056, [full("Winter hours"), full("Summer hours")])), ...common, "--hand", id, "--out", out, "--against", join(theirs, "theirs.pdf")], home),
      views = r => {
        const brief = readFileSync(/Read (\/.+\.md) and do what it says/.exec(r.out)[1], "utf8");
        return [1, 2].map(n => new RegExp(`Piece ${n}: (\\S+)/sheet\\.jpg`).exec(brief)[1]);
      };
    const first = views(await look()),
      wide = f => { // the size in a JPEG's header
        const b = readFileSync(f);
        for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return b.readUInt16BE(i + 7);
      };
    const sizes = first.map(d => readdirSync(d).filter(f => /^page-/.test(f)).map(f => wide(join(d, f))));
    assert.deepEqual(sizes.map(s => s.length).sort(), [2, 3]);
    assert.equal(new Set(sizes.flat()).size, 1, JSON.stringify(sizes));
    // the pictures of an earlier round are gone when the next one starts, and what its checker enlarged is no view of this one
    writeFileSync(join(out, "larger.jpg"), "enlarged by the checker");
    const again = await look(),
      second = views(again);
    assert.ok(second.every(existsSync) && !first.some(existsSync));
    assert.match(again.out, /Single views[^\n]*: page-1\.jpg, page-2\.jpg\n/);
  });

  test("a Claude Slides folder is not told to use what Claude Slides drops", async () => {
    const at = join(dir, "folder", "project");
    mkdirSync(join(at, "slides"), { recursive: true });
    file("folder/project/deck.json", JSON.stringify({ title: "Fridge", order: ["ask"] }));
    file("folder/project/deck.css", "section{background:#fff;color:#111;padding:128px}h2{font:700 110px/1.05 Rockwell,Georgia,serif;width:1300px;margin:0 0 40px}p{font:40px/1.4 Georgia,serif;max-width:1500px;margin:0}");
    file("folder/project/slides/ask.html", `<section id="ask"><h2>The town library opens at nine on every day of the week but <br>one</h2><p>${P}</p></section>`);
    const r = await run("look.mjs", [join(dir, "folder"), "--as", "slides", "--no-record"]),
      said = /^.*stranded-word[^]*?(?=\n\s*[·✗\n])/m.exec(r.out)?.[0] || assert.fail(r.out);
    assert.doesNotMatch(said, /text-wrap/);
    assert.match(said, /reword/);
  });

  test("whoever checks a plain piece gets the words of the request, or is told that they are not known", async () => {
    const home = join(dir, "home-plain"),
      d = await run("deal.mjs", ["--job", "look-up", "--as", "print", "--plain", "--about", "library opening hours"], home),
      id = /^HAND (\w+)/m.exec(d.out)[1],
      mine = file("plain-hours.html", sheets("print", 816, 1056, [`<h2>Winter hours</h2>${`<p style="margin:0 0 14px">${P}</p>`.repeat(12)}`])),
      asked = (mkdirSync(join(dir, "scratch-plain")), file("scratch-plain/request.md", "just the winter hours, no design pls")),
      look = (...more) => run("look.mjs", [mine, "--as", "print", "--hand", id, "--no-record", "--out", join(dir, "plain-look"), ...more], home),
      brief = r => readFileSync(/Read (\/.+check\.md) and do what it says/.exec(r.out)?.[1] || assert.fail(r.out), "utf8");
    const without = await look();
    assert.match(without.out, /READY[^]*--request SCRATCH\/request\.md/);
    assert.match(brief(without), /words are not known[^]*library opening hours/);
    assert.doesNotMatch(brief(without), /<request>/);
    const given = await look("--request", asked);
    assert.doesNotMatch(given.out, /--request/);
    assert.match(brief(given), /<request>\njust the winter hours, no design pls\n<\/request>/);
    writeFileSync(asked, "and now an invitation for lena, saturday at 3"); // the next request is saved in the same place
    assert.match(brief(await look()), /just the winter hours/, "it is told once, and the hand knows it from then on");
    const gone = await look("--request", join(dir, "no-such.md"));
    assert.equal(gone.code, 2);
    assert.match(gone.out, /no-such\.md/);
  });

  test("what the dealer notes while a look is running is not lost", async () => {
    const home = join(dir, "home-race"),
      d = await run("deal.mjs", ["--job", "look-up", "--as", "print", "--tone", "calm", "--about", "library opening hours"], home),
      id = /^HAND (\w+)/m.exec(d.out)[1],
      at = join(home, "hands", `${id}.json`),
      hand = () => JSON.parse(readFileSync(at, "utf8")),
      text = n => sheets("print", 816, 1056, [`<h2>Winter hours</h2>${`<p style="margin:0 0 14px">${P}</p>`.repeat(n)}`]),
      going = run("look.mjs", [file("race.html", text(11)), "--as", "print", "--hand", id, "--no-record", "--out", join(dir, "race"), "--keep", "no-idea", "a plain notice", "--against", file("race-other.html", text(14))], home);
    await new Promise(r => setTimeout(r, 1500)); // it has read the hand by now
    writeFileSync(at, JSON.stringify({ ...hand(), rounds: [{ readers: ["K7Q", "M4T"], got: [], won: false }] }));
    const r = await going;
    assert.equal(r.code, 0, r.out);
    assert.equal(hand().rounds?.length, 1, "the verdict is gone");
    assert.equal(Object.keys(hand().readers).length, 2);
  });

  test("the readers get the words of the request, once these are known", async () => {
    const home = join(dir, "home-words"),
      d = await run("deal.mjs", ["--job", "look-up", "--as", "page", "--tone", "calm", "--about", "library opening hours"], home),
      id = /^HAND (\w+)/m.exec(d.out)[1],
      asked = "when is the library open?? put it on one page pls",
      f = file("words.html", page(`<h1>Open until eight tonight</h1><p>${P}</p>`)),
      other = file("words-other.html", page(`<h2>Opening hours</h2><p>${P}</p>`));
    await commit(id, home, "ABC", asked);
    file(`scratch-${id}/request.md`, "and now an invitation for lena, saturday at 3"); // the next request is saved in the same place
    const r = await run("look.mjs", [f, "--as", "page", "--hand", id, "--keep", "no-idea", "one short notice", ...STILL, "--no-record", "--out", join(dir, "words"), "--against", other], home),
      briefs = [...r.out.matchAll(/Read (\/.+\.md) and do what it says/g)].map(m => readFileSync(m[1], "utf8"));
    assert.equal(briefs.length, 3, r.out); // the two who choose, and the one who checks what it says
    for (const b of briefs) assert.ok(b.includes(asked), b);
    // a reader may not list a folder, so each picture in it is named
    for (const b of briefs.slice(0, 2))
      for (const [, at] of b.matchAll(/^ +Piece \d: (\/.+)\/sheet\.jpg/gm)) {
        const line = b.split("\n").find(l => l.includes(`${at}/sheet.jpg`)),
          views = readdirSync(at).filter(n => n !== "sheet.jpg");
        assert.ok(views.length > 1);
        for (const v of views) assert.ok(line.includes(v), `${v} is not in: ${line}`);
      }
  });

  // Proposes three designs for a hand and takes the first, the way the skill does.
  const commit = async (id, home, letters = "ABC", asked = "make a notice with our opening hours") => {
    mkdirSync(join(dir, `scratch-${id}`)); // each hand has a folder of its own, because the tests run side by side
    file(`scratch-${id}/request.md`, asked);
    const f = file(
      `scratch-${id}/proposals.md`,
      [...letters].map(l => `## ${l}\nOne week of opening hours laid out as a single strip. ${"The strip is drawn large, its hours are heavy and the door sign stands beside it. ".repeat(5)}\n`).join("\n")
    );
    for (const a of [["pick", id, f], ["take", id, "1"]]) {
      const r = await run("deal.mjs", a, home);
      assert.equal(r.code, 0, r.out);
    }
  };

  test("a dealt piece is recorded with its hand", async () => {
    const home = join(dir, "home-hand"),
      d = await run(
        "deal.mjs",
        ["--job", "look-up", "--as", "page", "--tone", "calm", "--about", "library opening hours"],
        home
      ),
      id = /^HAND (\w+)/m.exec(d.out)[1];
    await commit(id, home);
    const piece = file("hand.html", page(`<h1>Open until eight tonight</h1><p>${P}</p>`));
    await run("look.mjs", [piece, "--as", "page", "--hand", id], home);
    const e = JSON.parse(readFileSync(join(home, "ledger.jsonl"), "utf8").trim().split("\n").at(-1));
    assert.equal(e.hand, id);
    assert.equal(e.file, piece); // so that it can be found again
    assert.ok(existsSync(e.thumb));
    assert.match((await run("deal.mjs", ["past", "opening"], home)).out, new RegExp(`^${id} .*hand\\.html`, "m"));
    assert.ok(e.system && e.systemName);
    assert.match(e.form, /single strip/);
    assert.equal(e.key, `hand:${id}`);
    const next = await run(
      "deal.mjs",
      ["--job", "look-up", "--as", "page", "--tone", "calm", "--about", "bus times"],
      home
    );
    assert.match(next.out, /ALREADY MADE[^\n]*library opening hours/);
  });

  test("a PDF is only pictures, so it is shown but never called ready", async () => {
    const out = join(dir, "sheet-pdf"),
      full = `<h2>Winter hours</h2>${`<p style="margin:0 0 14px">${P}</p>`.repeat(15)}`;
    await run("look.mjs", [
      file("one.html", sheets("print", 816, 1056, [full])), "--as", "print", "--out", out, "--no-record"
    ]);
    const r = await run("look.mjs", [join(out, "one.pdf"), "--no-record"]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /NOT CHECKED/);
    assert.doesNotMatch(r.out, /^READY|FRESH EYES|--beside/m);
    assert.match(r.out, /as print, prints on 1 sheet\n/);
  });

  test("an empty page is not ready", async () => {
    const r = await run("look.mjs", [file("empty.html", ""), "--as", "page", "--no-record"]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /nothing-there/);
  });

  test("slides that cannot be found are a fault, not a web page", async () => {
    const r = await run("look.mjs", [
      file("loose.html", page(`<section><h1>One</h1><p>${P}</p></section><section><h1>Two</h1><p>${P}</p></section>`)),
      "--as", "slides", "--no-record"
    ]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /no-slides/);
  });

  test("a deck that can also be printed is taken for a deck", async () => {
    const r = await run("look.mjs", [
      file("guess.html", sheets("slides", 1920, 1080, [`<h2>Heat costs more than books</h2><p>${P}</p>`])),
      "--no-record"
    ]);
    assert.match(r.out, /as slides, 1 slides?/);
  });

  test("a script that never ends is named and given up on", async () => {
    const f = file("loop.html", page(`<h1>Open until eight</h1><p>${P}</p><script>setTimeout(() => { for (;;); }, 200)</script>`)),
      before = Date.now(),
      r = await run("look.mjs", [f, "--as", "page", "--no-record"], undefined, { BESPOKE_PATIENCE: "4000" });
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /stopped answering/);
    assert.ok(Date.now() - before < 60_000);
  });

  test("a companion may look like the piece it belongs to, and nothing else may", async () => {
    const home = join(dir, "home-pair"),
      css = "html,body{background:#0b5d4e;color:#fff}h1{color:#f6c945}b{background:#f6c945;color:#111;padding:6px 14px}",
      same = n => file(n, page(`<h1>Open until eight tonight</h1><p>${P}</p><p><b>Ring the bell</b></p>`, css)),
      hand = async extra => {
        const d = await run(
            "deal.mjs",
            ["--job", "look-up", "--as", "page", "--tone", "calm", "--about", "opening hours", ...extra],
            home
          ),
          id = /^HAND (\w+)/m.exec(d.out)[1];
        await commit(id, home, extra.length ? "AAA" : "ABC");
        return id;
      };
    const first = await hand([]);
    await run("look.mjs", [same("pair1.html"), "--as", "page", "--hand", first], home);
    const other = await hand([]),
      mate = await hand(["--with", first]);
    const [a, b] = await Promise.all([
      run("look.mjs", [same("pair2.html"), "--as", "page", "--hand", other, "--no-record"], home),
      run("look.mjs", [same("pair3.html"), "--as", "page", "--hand", mate, "--no-record"], home)
    ]);
    assert.match(a.out, /MADE BEFORE: yes/);
    assert.match(b.out, /MADE BEFORE: no/);
  });

  test("two pieces for one brand may share what the brand fixes, but not their arrangement", async () => {
    const home = join(dir, "home-brand"),
      css = "html,body{background:#17402f;color:#fff}h1{color:#f2c230}b{background:#f2c230;color:#111;padding:6px 14px}",
      hand = async letters => {
        const d = await run("deal.mjs", ["--job", "launch", "--as", "page", "--about", "coffee roaster page", "--brand", "green #17402f, yellow #f2c230, Rockwell"], home),
          id = /^HAND (\w+)/m.exec(d.out)[1];
        await commit(id, home, letters);
        return id;
      },
      first = `<h1>Fresh from Leith</h1><p>${P}</p><p><b>Order by Tuesday</b></p>`,
      rows = [["Harbour", "12.50"], ["Leith Walk", "14.00"], ["Decaf", "11.75"], ["The Shore", "13.25"], ["Calton", "15.00"]];
    await run("look.mjs", [file("brand1.html", page(first, css)), "--as", "page", "--hand", await hand("ABC")], home);
    const next = await hand("ABC"),
      [other, same] = await Promise.all([
        run("look.mjs", [file("brand2.html", page(`<h1>Five coffees this week</h1><table style="width:100%;border-spacing:0 22px;font-size:26px">${rows.map(r => `<tr><td>${r[0]}</td><td align="right"><b>£${r[1]}</b></td></tr>`).join("")}</table>`, css)), "--as", "page", "--hand", next, "--no-record"], home),
        run("look.mjs", [file("brand3.html", page(first.replace("Leith", "Lisbon"), css)), "--as", "page", "--hand", next, "--no-record"], home)
      ]);
    assert.match(other.out, /MADE BEFORE: no/);
    assert.match(same.out, /MADE BEFORE: yes/);
    assert.doesNotMatch(same.out, /same [^\n]*(display face|ground|accents)/);
  });

  test("a PDF in the temporary folder is said to be there for a day only", async () => {
    const away = mkdtempSync(join(dir, "away-")),
      f = file("away.html", sheets("print", 816, 1056, [`<h2>Winter hours</h2>${`<p style="margin:0 0 14px">${P}</p>`.repeat(15)}`])),
      [there, here] = await Promise.all([
        run("look.mjs", [f, "--as", "print", "--no-record"], undefined, { TMPDIR: away }),
        run("look.mjs", [f, "--as", "print", "--no-record", "--out", join(dir, "kept-pdf")])
      ]);
    assert.match(there.out, /^PDF: .*away\.pdf.*copy/m);
    assert.match(here.out, /^PDF: .*away\.pdf$/m);
  });

  test("an option that does not exist is named instead of being passed over", async () => {
    const f = file("option.html", page(`<h1>Open until eight</h1><p>${P}</p>`)),
      [wrong, joined, empty] = await Promise.all([
        run("look.mjs", [f, "--as", "page", "--agianst", f, "--no-record"]),
        run("look.mjs", [f, "--as=page", "--no-record", "--json"]),
        run("look.mjs", [f, "--as"])
      ]);
    assert.equal(wrong.code, 2);
    assert.match(wrong.out, /--agianst/);
    assert.equal(JSON.parse(joined.json).kind, "page");
    assert.equal(empty.code, 2);
    assert.match(empty.out, /--as/);
    const lost = await run("look.mjs", [f, "--as", "page", "--hand", "abc123"]);
    assert.equal(lost.code, 2);
    assert.match(lost.out, /no hand called abc123.*deal\.mjs"? past/);
  });

  test("a typeface that was dealt is not taken for a habit", async () => {
    const home = join(dir, "home-face"),
      d = await run("deal.mjs", ["--job", "compare", "--as", "page", "--about", "walking speeds"], home),
      id = /^HAND (\w+)/m.exec(d.out)[1],
      f = join(home, "hands", `${id}.json`);
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), system: "rebour-exploded-drawing" }));
    const piece = file("face.html", page(`<h1>Green for whom?</h1><p>${P}</p>`, 'h1,p{font-family:"Familjen Grotesk",Georgia}'));
    const [a, b] = await Promise.all([
      run("look.mjs", [piece, "--as", "page", "--no-record"], home),
      run("look.mjs", [piece, "--as", "page", "--no-record", "--hand", id], home)
    ]);
    assert.match(a.out, /worn-face/);
    assert.doesNotMatch(b.out, /worn-face/);
  });

  test("the typeface a hand names for PowerPoint counts as dealt only on slides", async () => {
    const home = join(dir, "home-stock"),
      d = await run("deal.mjs", ["--job", "procedure", "--as", "print", "--about", "calling from a tablet"], home),
      id = /^HAND (\w+)/m.exec(d.out)[1],
      f = join(home, "hands", `${id}.json`);
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), system: "munich-1972-sports-posters" }));
    const sheet = file("stock.html", page(`<h1>Press the round button</h1><p>${P}</p>`, "h1,p{font-family:Arial}")),
      deck = file("stock-deck.html", page(`<section><h1>Press the round button</h1><p>${P}</p></section>`, "body{margin:0}section{width:1920px;height:1080px;padding:120px}h1,p{font-family:Arial}p{font-size:44px}"));
    const [a, b] = await Promise.all([
      run("look.mjs", [sheet, "--as", "print", "--no-record", "--hand", id], home),
      run("look.mjs", [deck, "--as", "slides", "--no-record", "--hand", id], home)
    ]);
    assert.match(a.out, /DRIFT: none of the dealt typefaces is on the page \(it shows Arial/);
    assert.doesNotMatch(b.out, /DRIFT: none of the dealt typefaces/);
  });

  test("what a tap brings up is looked at too", async () => {
    const out = join(dir, "tapped"),
      f = file(
        "quiz.html",
        page(
          `<h1>Which day is it shut?</h1><button id="mon">Monday</button> <button id="sun">Sunday</button><p id="said"></p>`,
          "button{font:20px Georgia;padding:14px 22px;background:#fff;color:#111;border:2px solid #111}.no{color:#ddd}"
        ).replace("</body>", "") +
          `<script>mon.onclick = () => { said.textContent = "No. On Monday it opens at nine."; said.className = "no"; };
sun.onpointerdown = () => { said.textContent = "Yes, it is shut on Sunday."; };</script>`
      ),
      base = [f, "--as", "app", "--no-record", "--keep", "no-idea", "one small question"];
    const [quiet, tapped, lost] = await Promise.all([
      run("look.mjs", base),
      run("look.mjs", [...base, "--out", out, "--state", "right answer", "#sun", "--state", "wrong answer", "#mon"]),
      run("look.mjs", [...base, "--state", "the list", "#sun ; .list"])
    ]);
    assert.doesNotMatch(quiet.out, /low-contrast/);
    assert.match(tapped.out, /low-contrast \[wrong answer\]/);
    assert.doesNotMatch(tapped.out, /\[right answer\]/);
    for (const n of ["state-1.jpg", "state-1-phone.jpg", "state-2.jpg", "state-2-phone.jpg"])
      assert.ok(existsSync(join(out, n)), n);
    assert.equal(lost.code, 1, lost.out);
    assert.match(lost.out, /nothing matches “\.list”/);
  });

  test("what a press brings up further down is pictured and checked, and a press that changes nothing is named", async () => {
    const out = join(dir, "below"),
      BLUE = [31, 90, 122],
      f = file("below.html", page(
        `<h1>Which one hums?</h1><p>${P}</p><button id="no">The new boiler</button> <button id="dead">Print it</button> <button id="pick">Pick it</button> <button id="draw">Draw it</button> <label><input type="checkbox" id="tick"> Remind me</label><div style="height:200px"><canvas id="c" width="60" height="30"></canvas></div><div style="height:700px"></div><p id="said" hidden>Not this one. The boiler is silent.</p><script>no.onclick = () => { said.hidden = false; }; pick.onclick = () => pick.classList.add("on"); draw.onclick = () => c.getContext("2d").fillRect(0, 0, 60, 30);</script>`,
        "button{font:20px Georgia;padding:14px 22px;background:#fff;color:#111;border:2px solid #111}button:hover{background:#dcebf2}label{display:inline-block;padding:14px}.on{border-color:#7a1f2b}#said{border-left:40px solid #1f5a7a;padding:20px;color:#e9e2e2}"
      )),
      r = await run("look.mjs", [f, "--as", "page", "--no-record", "--state", "wrong answer", "#no", ...["dead", "pick", "draw", "tick"].flatMap(n => ["--state", n, `#${n}`]), "--out", out]),
      pictures = await Promise.all(["state-1.jpg", "state-1-phone.jpg"].map(n => picture(join(out, n)))),
      blue = img => {
        let sum = 0;
        for (let y = 0; y < img.h; y += 4) for (let x = 0; x < img.w; x += 4) if (close(img.at(x, y), BLUE)) sum++;
        return sum;
      };
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /✗ low-contrast \[wrong answer\]: [^\n]*\n[^\n]*“Not this one/); // in the wide view too
    for (const img of pictures) assert.ok(blue(img) > 20, "the answer is not in the picture");
    assert.match(r.out, /· no-change \[dead\]: [^\n]*\n[^\n]*#dead/);
    assert.equal(r.out.match(/no-change/g).length, 1, r.out);
  });

  test("a press on slides or on paper is said to be left out", async () => {
    const [deck, sheet] = await Promise.all([["slides", 1920, 1080], ["print", 816, 1056]].map(([kind, w, h]) =>
      run("look.mjs", [file(`press-${kind}.html`, sheets(kind, w, h, [`<h2>Winter hours</h2><p>${P}</p>`])), "--as", kind, "--no-record", "--state", "answer", "#no-such-thing"])
    ));
    for (const r of [deck, sheet]) assert.match(r.out, /· unread[^\n]*\n[^\n]*“answer”[^\n]*--state/, r.out);
  });

  test("what a press sets going can be looked at on its way, and the page stays where it is", async () => {
    const f = file(
        "trip.html",
        page(
          `<h1>One trip</h1><div style="height:560px"></div><button id="go">Play the trip</button><p id="said"></p><div style="height:1400px"></div><p>${P}</p>`,
          "button{font:20px Georgia;padding:14px 22px;background:#fff;color:#111;border:2px solid #111}.no{color:#ddd}"
        ).replace("</body>", "") +
          `<script>go.onclick = () => setTimeout(() => { said.textContent = "Half way there, at the second stop."; said.className = "no"; }, 6000);
let done; go.onpointerdown = () => { done = scrollY; if (innerWidth > 600 && done > 0) document.querySelector("h1").insertAdjacentHTML("beforebegin", "<table style='width:3000px'><td>It moved</table>"); };</script>`
      ),
      base = [f, "--as", "page", "--no-record", "--keep", "no-idea", "one small trip"];
    const [early, later] = await Promise.all([
      run("look.mjs", [...base, "--state", "start", "#go"]),
      run("look.mjs", [...base, "--state", "half way", "#go; wait 6.5"])
    ]);
    assert.doesNotMatch(early.out, /low-contrast/);
    assert.match(later.out, /low-contrast \[half way/);
    assert.doesNotMatch(early.out, /sideways-scroll|cut-off/, early.out);
  });

  test("a page that remembers is new again for each press", async () => {
    const f = file(
        "remembers.html",
        page(
          `<h1>Which day is it shut?</h1><button id="mon">Monday</button> <button id="sun">Sunday</button><p id="said"></p>`,
          "button{font:20px Georgia;padding:14px 22px;background:#fff;color:#111;border:2px solid #111}.no{color:#ddd}"
        ).replace("</body>", "") +
          `<script>if (localStorage.getItem("answered")) { said.textContent = "You have answered this one before."; said.className = "no"; }
for (const b of [mon, sun]) b.onclick = () => { localStorage.setItem("answered", b.id); };</script>`
      ),
      r = await run("look.mjs", [f, "--as", "app", "--no-record", "--keep", "no-idea", "one small question", "--state", "Monday", "#mon", "--state", "Sunday", "#sun"]);
    assert.doesNotMatch(r.out, /low-contrast/, r.out);
  });

  test("a dealt tool is not ready until something in it was pressed", async () => {
    const home = join(dir, "home-press"),
      d = await run("deal.mjs", ["--job", "decide", "--as", "app", "--about", "which day to come"], home),
      id = /^HAND (\w+)/m.exec(d.out)?.[1];
    assert.ok(id, d.out);
    const tool = file(
        "tool.html",
        page(
          `<h1>Which day suits you?</h1><p>${P}</p><button id="sun">Sunday</button><p id="said"></p><script>sun.onclick = () => { said.textContent = "Sunday it is. Come after eleven."; };</script>`,
          "button{font:20px Georgia;padding:14px 22px;background:#fff;color:#111;border:2px solid #111}"
        )
      ),
      plain = file("tool-plain.html", page(`<h2>Which day?</h2><p>${P}</p>`)),
      base = [tool, "--as", "app", "--no-record", "--hand", id, "--beside", plain, "--keep", "no-idea", "one small question"];
    const [first, pressed] = await Promise.all([
      run("look.mjs", base, home),
      run("look.mjs", [...base, "--state", "Sunday", "#sun"], home)
    ]);
    assert.equal(first.code, 1, first.out);
    assert.match(first.out, /Only its first screen was looked at/);
    assert.equal(pressed.code, 0, pressed.out);
    assert.match(pressed.out, /marked “pressed”/);
  });

  test("a state beyond the eighth is named and not dropped in silence", async () => {
    const nine = [1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(n => ["--state", `answer ${n}`, `#a${n}`]),
      r = await run("look.mjs", [file("nine.html", page(`<h1>Nine questions</h1><p>${P}</p>`)), "--as", "page", "--no-record", ...nine]);
    assert.match(r.out, /nothing-to-press \[answer 8\]/);
    assert.match(r.out, /unread[^\n]*\n[^\n]*“answer 9”/);
  });

  // --- what is kept for a reason ---

  test("a kept fault covers its own words, every one of them is named, and what a press brings up is a fault of its own", async () => {
    const rooms = ["Cellar", "Attic", "Kitchen", "Hall", "Library", "Garden", "Stairs"],
      out = join(dir, "kept-press"),
      home = join(dir, "home-kept"),
      d = await run("deal.mjs", ["--job", "recall", "--as", "page", "--plain", "--about", "a humming radiator"], home),
      id = /HAND (\w+)/.exec(d.out)[1],
      quiz = (name, marks) => file(name, page(`<h1>Which one hums?</h1><p>${P}</p>${marks.map(m => `<p class="mark">${m}</p>`).join("")}<button id="boiler">The new boiler</button><p id="said" hidden>Not this one. The boiler is silent.</p><script>boiler.onclick = () => { said.hidden = false; };</script>`,
        "button{font:20px Georgia;padding:14px 22px;background:#fff;color:#111;border:2px solid #111}.mark{color:#ccc;margin:0}#said{color:#e9e2e2}")),
      look = (f, ...more) => run("look.mjs", [f, "--as", "page", "--no-record", "--state", "wrong answer", "#boiler", ...more], home),
      marked = quiz("kept-press.html", rooms),
      first = ["--keep", "low-contrast", "stamps of the printer"],
      [plain, one, both, other] = await Promise.all([
        look(marked),
        look(marked, ...first),
        look(marked, ...first, "--keep", "low-contrast [wrong answer]", "it darkens a second later", "--hand", id, "--out", out),
        look(quiz("kept-none.html", []), ...first)
      ]);
    assert.match(plain.out, /✗ low-contrast ×7: [^\n]*\n[^\n]*“Cellar”/);
    assert.match(plain.out, /✗ low-contrast \[wrong answer\]: [^\n]*\n[^\n]*“Not this one/);
    assert.equal(one.code, 1, one.out);
    assert.match(one.out, /kept low-contrast ×7: stamps of the printer/);
    assert.match(one.out, /✗ low-contrast \[wrong answer\]: [^\n]*\n[^\n]*“Not this one/);
    assert.equal(both.code, 0, both.out);
    assert.match(both.out, /kept low-contrast \[wrong answer\]: it darkens a second later\n[^\n]*“Not this one/);
    const told = readFileSync(join(out, "check.md"), "utf8"),
      { kept } = JSON.parse(readFileSync(join(out, "look.json"), "utf8"));
    for (const words of [...rooms, "Not this one. The boiler is silent."])
      for (const [where, text] of Object.entries({ output: both.out, "check.md": told, "look.json": JSON.stringify(kept) }))
        assert.ok(text.includes(`“${words}”`), `${words} is not named in the ${where}`);
    assert.equal(other.code, 1, other.out);
    assert.match(other.out, /--keep low-contrast changes nothing[^\n]*“low-contrast \[wrong answer\]”/);
  });

  test("a sign that names no place can be kept too", async () => {
    const f = file("washed.html", page(`<h1>Winter hours</h1><p>${P}</p>`, "html,body{background:none}body{min-height:900px;background:linear-gradient(#fff,#e4efe9)}")),
      [found, kept] = await Promise.all([[], ["--keep", "gradient-wash", "the evening sky of their logo"]].map(more => run("look.mjs", [f, "--as", "page", "--no-record", ...more])));
    assert.match(found.out, /· gradient-wash/);
    assert.match(kept.out, /kept gradient-wash: the evening sky/);
    assert.doesNotMatch(kept.out, /· gradient-wash|changes nothing/);
  });

  test("a kept fault covers the same words in the other theme and at other widths, and no others", async () => {
    const pair = (cls, a, b) => `<div class="pair ${cls}"><span>${a}</span><span>${b}</span></div>`,
      f = file("kept-views.html", page(
        `<h1>Winter hours</h1><p>${P}</p><p class="mark">Printed in the cellar</p><p class="late">Open until eight tonight</p>${pair("", "Monday to Friday", "Closed on Sundays")}${pair("small", "Ring twice at the gate", "The bell is broken")}${pair("middle", "Lockers by the stairs", "Bring your own lock")}`,
        ".pair{position:relative;height:60px}.pair span{position:absolute;top:0;left:0}.pair span+span{top:4px;left:6px}.small span+span,.middle span+span{top:30px}.mark{color:#ccc}@media (max-width:500px){.small span+span{top:4px}}@media (min-width:1000px) and (max-width:1300px){.middle span+span{top:4px}}@media (prefers-color-scheme:dark){html,body{background:#14201b}body{color:#e8efe9}h1{color:#fff}.mark{color:#33453c}.late{color:#2c3a34}}"
      )),
      r = await run("look.mjs", [f, "--as", "page", "--no-record", "--keep", "low-contrast", "a stamp of the printer", "--keep", "overlapping-text", "the second line crosses out the first"]),
      stays = r.out.slice(0, r.out.indexOf("  kept ")),
      kept = r.out.slice(r.out.indexOf("  kept "));
    assert.equal(r.code, 1, r.out);
    assert.match(stays, /✗ low-contrast \[dark theme\]: [^\n]*\n[^\n]*“Open until eight tonight”/);
    assert.match(stays, /✗ overlapping-text \[390px wide\]: [^\n]*\n[^\n]*“Ring twice at the gate”/);
    assert.match(stays, /✗ overlapping-text \[1280, 1180, 1024px wide\]: [^\n]*\n[^\n]*“Lockers by the stairs”/);
    assert.doesNotMatch(stays, /Printed in the cellar|Monday to Friday/);
    assert.match(kept, /kept low-contrast: [^\n]*\n[^\n]*“Printed in the cellar”/);
    assert.match(kept, /kept low-contrast \[dark theme\]: [^\n]*\n[^\n]*“Printed in the cellar”/);
    assert.match(kept, /kept overlapping-text: [^\n]*\n[^\n]*“Monday to Friday”/);
  });

  // --- decks that show one slide at a time ---

  const SAYS = [["The lift stops here", "Three nights a week it stands still between two floors."], ["What it costs", "Every stop keeps two people waiting for forty minutes."], ["What we ask", "One new motor, fitted before the winter."]],
    slide = ([h, p], cls = "") => `<h2>${h}</h2><p${cls && ` class="${cls}"`}>${p}</p>`,
    FAINT = SAYS.map((s, i) => slide(s, i === 1 ? "faint" : "")), // nobody can read a line of the second slide
    ARROWS = `addEventListener("keydown", e => { if (e.key === "ArrowRight") go(at + 1); if (e.key === "ArrowLeft") go(at - 1); });`,
    // The way most decks are written: every slide has the size of the window, and a script says which one is on.
    deck = (name, bodies, css, script = ARROWS, after = "") =>
      file(name, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Lift deck</title><style>html,body{margin:0;height:100%;background:#fff}.slide{width:100vw;height:100vh;box-sizing:border-box;padding:120px;font:40px/1.4 Georgia,serif;color:#111;background:#fff}h2{font:400 110px/1.05 Rockwell,Georgia,serif;margin:0 0 40px;color:#7a1f2b}.faint{color:#f2f2f2}${css}</style><body>${bodies.map((b, i) => `<section class="slide${i ? "" : " on"}">${b}</section>`).join("")}${after}<script>let at = 0; const all = [...document.querySelectorAll(".slide")], go = n => { n = Math.max(0, Math.min(all.length - 1, n)); all[at]?.classList.remove("on"); all[at = n]?.classList.add("on"); }; ${script}</script></body></html>`),
    HIDDEN = ".slide{display:none;position:absolute;inset:0}.on{display:block}",
    slides = out => readdirSync(out).filter(f => /^slide-\d+\.jpg$/.test(f)),
    different = (out, files) => new Set(files.map(f => readFileSync(join(out, f), "base64"))).size;

  test("a deck that shows one slide at a time is looked at slide by slide", async () => {
    const ways = {
        none: deck("none.html", FAINT, HIDDEN),
        clear: deck("clear.html", FAINT, ".slide{opacity:0;visibility:hidden;transition:opacity .4s;position:absolute;inset:0}.on{opacity:1;visibility:visible}"),
        aside: deck("aside.html", FAINT, "body{overflow:hidden}.slide{position:absolute;inset:0;transform:translateX(100vw);transition:transform .3s}.on{transform:none}"),
        snap: file("snap.html", `<!doctype html><html lang="en"><meta charset="utf-8"><title>Lift deck</title><style>html,body{margin:0;height:100%;background:#fff}.deck{height:100vh;overflow-y:scroll;scroll-snap-type:y mandatory}.slide{height:100%;box-sizing:border-box;padding:120px;scroll-snap-align:start;font:40px/1.4 Georgia,serif;color:#111;background:#fff}h2{font:400 110px/1.05 Rockwell,Georgia,serif;margin:0 0 40px;color:#7a1f2b}.faint{color:#f2f2f2}</style><body><main class="deck">${FAINT.map(b => `<section class="slide">${b}</section>`).join("")}</main></body></html>`)
      };
    await Promise.all(Object.entries(ways).map(async ([way, f]) => {
      const out = join(dir, `deck-${way}`),
        r = await run("look.mjs", [f, "--as", "slides", "--no-record", "--out", out]);
      assert.match(r.out, /as slides, 3 slides/, way);
      assert.deepEqual([slides(out).length, different(out, slides(out))], [3, 3], way);
      assert.match(r.out, /✗ low-contrast[^\n]*\n[^\n]*What|✗ low-contrast[^\n]*\n[^\n]*Every stop/, `${way}: ${r.out}`);
      assert.doesNotMatch(r.out, /unseen|sideways-scroll|overlapping-text|off-the-edge/, way);
      assert.equal(r.code, 1, way);
    }));
  });

  test("the slides of a pile are judged one by one, and what is fixed on a slide counts as a part of it", async () => {
    const over = `<div style="position:relative;height:80px"><p style="position:absolute;margin:0">Two calls to the office.</p><p style="position:absolute;margin:0;top:9px;left:12px">One missed train home.</p></div>`,
      far = `<p style="white-space:nowrap">${P} ${P}</p>`, // its middle lies far outside the window
      f = deck("pile.html", [FAINT[0], FAINT[1] + over, FAINT[2] + far], ".slide{position:fixed;inset:0;z-index:0}.on{z-index:1}"),
      r = await run("look.mjs", [f, "--as", "slides", "--no-record"]);
    assert.match(r.out, /as slides, 3 slides/);
    assert.match(r.out, /✗ low-contrast: [^]*✗ overlapping-text: |✗ overlapping-text: [^]*✗ low-contrast: /); // each of them once
    assert.match(r.out, /✗ off-the-edge: [^\n]*\n[^\n]*on slide 3/);
    assert.doesNotMatch(r.out, /covered-text/);
  });

  test("a slide that builds up is one slide, taken when all of it is there", async () => {
    const out = join(dir, "deck-steps"),
      steps = `<h2>What it costs</h2><p>Forty minutes for two people.</p><p class="step">Two calls to the office.</p><p class="step faint">One missed train home.</p>`,
      f = deck("steps.html", [slide(SAYS[0]), steps, slide(SAYS[2])], `${HIDDEN}.step{visibility:hidden}.step.in{visibility:visible}`,
        `addEventListener("keydown", e => { if (e.key !== "ArrowRight") return; const next = all[at].querySelector(".step:not(.in)"); next ? next.classList.add("in") : go(at + 1); });`),
      r = await run("look.mjs", [f, "--as", "slides", "--no-record", "--out", out]);
    assert.match(r.out, /as slides, 3 slides/);
    assert.equal(slides(out).length, 3);
    assert.match(r.out, /✗ low-contrast[^\n]*\n[^\n]*One missed train home/); // its last step, which only comes with the third press
  });

  test("a deck that writes its slides as it goes is followed by its button, and an end that starts again is seen", async () => {
    const out = join(dir, "deck-written"),
      f = file("written.html", `<!doctype html><html lang="en"><meta charset="utf-8"><title>Lift deck</title><style>html,body{margin:0;height:100%;background:#fff}#stage{width:100vw;height:100vh;box-sizing:border-box;padding:120px;font:40px/1.4 Georgia,serif;color:#111}h2{font:400 110px/1.05 Rockwell,Georgia,serif;margin:0 0 40px;color:#7a1f2b}nav{position:fixed;right:60px;bottom:40px;font:24px Georgia}button{font:24px Georgia;padding:12px 20px}</style><body><div id="stage"></div><nav><span id="n"></span> <button id="next">Next</button></nav><script>const says = ${JSON.stringify([...SAYS, ["Thank you", "Two of seven shares in the 3 / 5 vote were ours."]])}; let at = 0; const show = () => { stage.innerHTML = "<h2>" + says[at][0] + "</h2><p>" + says[at][1] + "</p>"; n.textContent = (at + 1) + " / " + says.length; }; next.onclick = () => { at = (at + 1) % says.length; show(); }; show();</script></body></html>`),
      r = await run("look.mjs", [f, "--as", "slides", "--no-record", "--out", out]);
    assert.match(r.out, /as slides, 4 slides/);
    assert.deepEqual([slides(out).length, different(out, slides(out))], [4, 4]);
    assert.doesNotMatch(r.out, /unseen/);
  });

  test("a deck whose slides do not all come up says so, and is not compared with anything", async () => {
    const home = join(dir, "home-stuck"),
      d = await run("deal.mjs", ["--job", "persuade", "--as", "slides", "--tone", "calm", "--about", "lift repair in our building"], home),
      id = /^HAND (\w+)/m.exec(d.out)[1],
      stuck = deck("stuck.html", SAYS.map(s => slide(s)), HIDDEN, "", `<div style="position:fixed;right:40px;bottom:30px;font:24px Georgia">1 / 3</div>`),
      laid = file("laid.html", sheets("slides", 1920, 1080, SAYS.map(s => slide(s)))),
      common = ["--as", "slides", "--no-record", "--keep", "no-idea", "three plain slides", "--keep", "no-face", "three plain slides"],
      [mine, theirs] = await Promise.all([
        run("look.mjs", [stuck, ...common], home),
        run("look.mjs", [laid, ...common, "--hand", id, "--against", stuck], home)
      ]);
    assert.equal(mine.code, 1, mine.out);
    assert.match(mine.out, /✗ slides-unseen[^\n]*\n[^\n]*\b1 of 3 slides\b/);
    assert.match(theirs.out, /WELL MADE: yes/); // nothing is wrong with ours
    assert.equal(theirs.code, 1, theirs.out);
    assert.match(theirs.out, /NOT READY/);
    assert.match(theirs.out, /\b1 of 3 slides in [^\n]*stuck\.html/);
    assert.doesNotMatch(theirs.out, /FRESH EYES|reader-\d\.md/);
  });

  test("the readers see every slide of a deck that shows one at a time", async () => {
    const home = join(dir, "home-turns"),
      d = await run("deal.mjs", ["--job", "persuade", "--as", "slides", "--tone", "calm", "--about", "lift repair in our building"], home),
      id = /^HAND (\w+)/m.exec(d.out)[1],
      laid = file("laid2.html", sheets("slides", 1920, 1080, SAYS.map(s => slide(s)))),
      other = deck("turns.html", FAINT, HIDDEN),
      r = await run("look.mjs", [laid, "--as", "slides", "--no-record", "--keep", "no-idea", "three plain slides", "--keep", "no-face", "three plain slides", "--hand", id, "--against", other], home);
    assert.equal(r.code, 0, r.out);
    const brief = readFileSync(/Read (\/.+reader-1\.md) and do what it says/.exec(r.out)[1], "utf8");
    for (const n of [1, 2]) {
      const folder = new RegExp(`Piece ${n}: (\\S+)/sheet\\.jpg`).exec(brief)[1];
      assert.deepEqual([slides(folder).length, different(folder, slides(folder))], [3, 3]);
    }
  });

  test("a deck of sixty slides is looked at in full, and what lies beyond is named", async () => {
    const out = join(dir, "deck-62"),
      r = await run("look.mjs", [
        file("sixty.html", sheets("slides", 1920, 1080, [...Array(62)].map((_, i) => slide([`Reason ${i + 1}`, "Every stop keeps two people waiting."], i === 57 ? "faint" : "")), ".faint{color:#f2f2f2}")),
        "--as", "slides", "--no-record", "--out", out
      ]);
    assert.match(r.out, /✗ low-contrast/);
    assert.deepEqual([slides(out).length, different(out, slides(out))], [60, 60]);
    assert.match(r.out, /unread[^\n]*\n[^\n]*slides 61 to 62/);
  });

  // --- what lies further down, or inside ---

  // The colour at a place in one of its pictures. The enlarger hands a JPEG back as a PNG, which can be read here.
  const picture = async f => {
      const to = `${f}.png`;
      await run("snap.mjs", [f, "--out", to]);
      return decodePng(readFileSync(to));
    },
    close = (a, b) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) < 24),
    RED = [122, 31, 43];

  test("an area that scrolls inside the page is looked at to its end, and the first screen stays as it is", async () => {
    const out = join(dir, "app"),
      f = file("app.html", page(
        `<nav>Loans</nav><main><h1>Loans</h1>${`<p>${P}</p>`.repeat(24)}<h2 class="faint">Late returns</h2><p class="faint">${P}</p></main><footer>Two books are due</footer>`,
        "body{margin:0;height:100vh;display:grid;grid-template:1fr 60px/200px 1fr;overflow:hidden}nav,footer{padding:16px 24px}main{overflow:auto;padding:30px}footer{grid-column:1/-1;background:#7a1f2b;color:#fff}.faint{color:#eee}@media (max-width:500px){body{grid-template-columns:1fr}nav{display:none}}"
      )),
      r = await run("look.mjs", [f, "--as", "app", "--no-record", "--out", out]);
    assert.match(r.out, /✗ low-contrast ×2[^\n]*\n[^\n]*Late returns/);
    const first = await picture(join(out, "desktop.jpg")),
      pane = await picture(join(out, "pane.jpg")),
      phone = await picture(join(out, "phone.jpg"));
    assert.deepEqual([first.w, first.h], [1440, 900]);
    assert.ok(close(first.at(1200, 890), RED), "the bar stands at the foot of the first screen");
    assert.ok(existsSync(join(out, "desktop-2.jpg")));
    assert.ok(pane.h > 1200, `${pane.h}`);
    assert.ok(phone.w > 780, `${phone.w}`);
  });

  test("screens that snap while they scroll are looked at one by one, and a small box that scrolls stays closed", async () => {
    const [night, log] = [join(dir, "night"), join(dir, "log")],
      [r] = await Promise.all([
        run("look.mjs", [
          file("night.html", page(
            `<main><section><h1>One night</h1><p>${P}</p></section><section class="faint"><h2>Nobody can read this</h2><p>${P}</p></section><section class="last"><h2>Morning</h2><p>${P}</p></section></main>`,
            "body{margin:0}main{height:100vh;overflow-y:scroll;scroll-snap-type:y mandatory}section{height:100vh;box-sizing:border-box;padding:60px 30px;scroll-snap-align:start}.faint{color:#f0f0f0}.last{background:#7a1f2b;color:#fff}"
          )),
          "--as", "page", "--no-record", "--out", night
        ]),
        run("look.mjs", [
          file("night-log.html", page(`<h1>Night shift</h1><div class="log">${"<p>02.14 the lift stopped for forty seconds</p>".repeat(40)}</div>`, ".log{height:220px;overflow:auto;border:1px solid #111;padding:10px}")),
          "--as", "page", "--no-record", "--out", log
        ])
      ]);
    assert.match(r.out, /✗ low-contrast[^\n]*\n[^\n]*Nobody can read this/);
    const rest = await picture(join(night, "desktop-2.jpg")); // two screens, and both as high as the window makes them
    assert.equal(rest.h, 1800);
    assert.ok(!close(rest.at(1200, 880), RED) && close(rest.at(1200, 920), RED));
    assert.ok(!existsSync(join(night, "desktop-3.jpg")));
    assert.ok(!existsSync(join(log, "desktop-2.jpg")));
  });

  test("a long page is looked at to its end, on a phone too, and what lies beyond is named", async () => {
    const out = join(dir, "far"),
      // Every stretch of it has a colour of its own, so the pictures show which part of the page they hold.
      stretch = i => `<div style="height:1000px;background:hsl(${i * 12} 60% 60%)"></div>`,
      long = n => page(`<h1>The whole year</h1>${[...Array(n)].map((_, i) => stretch(i)).join("")}<h2 class="faint">What nobody can read</h2>`, "body{margin:0;background:#fff}.faint{color:#eee}"),
      [r, far] = await Promise.all([
        run("look.mjs", [file("far.html", long(24)), "--as", "page", "--no-record", "--out", out]),
        run("look.mjs", [file("farther.html", long(90)), "--as", "page", "--no-record"])
      ]);
    assert.match(r.out, /✗ low-contrast[^\n]*\n[^\n]*What nobody can read/);
    assert.doesNotMatch(r.out, /unread/);
    const phones = /Single views[^\n]*: (.+)/.exec(r.out)[1].split(", ").filter(f => f.startsWith("phone")),
      hues = [];
    for (const f of phones) {
      const img = await picture(join(out, f));
      for (let x = 20; x < img.w; x += 410) // each column, from its top to its foot
        for (let y = 60; y < img.h; y += 100) {
          const c = oklch(img.at(x, y));
          if (c.C > 0.05) hues.push(c.h);
        }
    }
    const turns = hues.reduce((n, h, i) => n + (i && h < hues[i - 1] - 100 ? 1 : 0), 0),
      changes = hues.filter((h, i) => i && Math.abs(h - hues[i - 1]) > 3).length;
    assert.deepEqual([turns, changes], [0, 23], phones.join()); // once round the colours and never back
    assert.match(far.out, /unread[^\n]*\n[^\n]*\d+px/);
  });

  test("a bar that stays on the screen stands at the end of the whole page and at the foot of the first screen", async () => {
    const out = join(dir, "bar"),
      r = await run("look.mjs", [
        file("bar.html", page(
          `<header>Reading room</header><main><h1>Every reader</h1>${`<p>${P}</p>`.repeat(16)}</main><footer>Loans</footer>`,
          "body{margin:0}main{padding:70px 30px}header,footer{position:fixed;left:0;right:0;padding:14px 30px;color:#fff}header{top:0;background:#1f5a7a}footer{bottom:0;background:#7a1f2b}"
        )),
        "--as", "page", "--no-record", "--out", out
      ]),
      phone = await picture(join(out, "phone.jpg")),
      sheet = await picture(join(out, "sheet.jpg")),
      // where in a column the bars lie, seen along the edge of the page
      runs = (img, x, colour) => [...Array(img.h).keys()].filter(y => close(img.at(x, y), colour)),
      last = phone.w - 390 + 8;
    assert.ok(phone.w > 780, `${phone.w} ${r.out}`);
    assert.equal(runs(phone, 8, RED).length, 0, "nothing lies across the words in the middle of the page");
    const foot = runs(phone, last, RED);
    assert.ok(foot.length > 40, `${foot.length}`);
    assert.equal(foot.at(-1) - foot[0], foot.length - 1);
    assert.ok(runs(phone, 8, [31, 90, 122])[0] < 3);
    // the first screens on the sheet: the wide one, and the phone beside it, which is 671 high there
    assert.ok(close(sheet.at(14 + 8, 14 + 670), RED) && close(sheet.at(14 + 1080 + 14 + 5, 14 + 664), RED));
  });

  // A drawing on the left that stays, a bar at the foot, and between them rows that can be told apart by their colours.
  const PINNED = [255, 220, 0],
    ROWS = [...Array(24).keys()].map(i => [40 + 80 * (i % 3), 40 + 80 * (Math.floor(i / 3) % 3), 40 + 80 * Math.floor(i / 9)]),
    pinned = css => page(
      `<aside><svg viewBox="0 0 100 100" width="100"><circle cx="50" cy="50" r="40"/></svg></aside><main><h1>Every reader</h1><p>${P}</p>${ROWS.map(c => `<div style="height:100px;background:rgb(${c})"></div>`).join("")}<footer>Loans</footer></main>`,
      `body{margin:0}h1{margin:20px 0}aside{background:rgb(${PINNED})}footer{position:sticky;bottom:0;height:70px;background:rgb(0,255,255)}${css}`
    ),
    BESIDE = "body{display:grid;grid-template-columns:1fr 1fr}aside{position:sticky;top:0;height:100vh}@media (max-width:800px){body{display:block}aside{height:40vh}}",
    // how many rows of pixels each colour takes up, down one line in every picture
    seen = (pictures, xs) => ROWS.map(c => pictures.reduce((n, img, k) => n + xs[k].reduce((m, x) => m + [...Array(img.h).keys()].filter(y => close(img.at(x, y), c)).length, 0), 0));

  test("a drawing that stays beside the words is in every picture of the page, and nothing is lost under a bar", async () => {
    const out = join(dir, "beside"),
      r = await run("look.mjs", [file("beside.html", pinned(BESIDE)), "--as", "page", "--no-record", "--out", out]),
      wide = await Promise.all(["desktop.jpg", "desktop-2.jpg", "desktop-3.jpg"].map(f => picture(join(out, f)))),
      phone = await picture(join(out, "phone.jpg"));
    assert.deepEqual(wide.map(p => p.h), [900, 1820, 900], r.out);
    for (const p of wide) for (let y = 450; y < p.h; y += 920) assert.ok(close(p.at(60, y), PINNED), `${y}`);
    seen(wide, wide.map(() => [1300])).forEach((n, i) => assert.ok(n >= 96, `row ${i}: ${n}`));
    // two windows in a column on the phone, and the drawing at the head of each
    const columns = [...Array(Math.round((phone.w + 20) / 410)).keys()].map(i => i * 410 + 300);
    assert.equal(phone.h, 2 * 844 + 20);
    for (const x of columns) assert.ok(close(phone.at(x, 300), PINNED), `${x}`);
    seen([phone], [columns]).forEach((n, i) => assert.ok(n >= 96, `row ${i} on a phone: ${n}`));
  });

  test("the same goes for an app in which only one side scrolls, and a veil over all of it is left alone", async () => {
    const [half, veil] = [join(dir, "half"), join(dir, "veil")],
      [r, v] = await Promise.all([
        run("look.mjs", [
          file("half.html", pinned("body{height:100vh;display:grid;grid-template-columns:1fr 1fr;overflow:hidden}main{overflow:auto}")),
          "--as", "app", "--no-record", "--out", half
        ]),
        run("look.mjs", [
          file("veil.html", pinned(`${BESIDE}.ask{position:fixed;inset:0;z-index:9;background:#fff}`).replace("<aside>", `<div class="ask"><h2>Ready?</h2><button>Start</button></div><aside>`)),
          "--as", "app", "--no-record", "--json", "--out", veil
        ])
      ]),
      wide = await Promise.all(["desktop.jpg", "desktop-2.jpg", "desktop-3.jpg"].map(f => picture(join(half, f))));
    assert.deepEqual(wide.map(p => p.h), [900, 1820, 900], r.out);
    for (const p of wide) for (let y = 450; y < p.h; y += 920) assert.ok(close(p.at(60, y), PINNED), `${y}`);
    seen(wide, wide.map(() => [1300])).forEach((n, i) => assert.ok(n >= 96, `row ${i}: ${n}`));
    assert.equal(JSON.parse(v.json).info.windows, false);
  });

  test("nobody is sent to an older version: what the last readers were given goes with the next look, whatever comes of that", async () => {
    const home = join(dir, "home-again"),
      d = await run("deal.mjs", ["--job", "look-up", "--as", "print", "--tone", "calm", "--about", "library opening hours"], home),
      out = join(dir, "again"),
      full = (h, n = 15) => `<h2>${h}</h2>${`<p style="margin:0 0 14px">${P}</p>`.repeat(n)}`,
      good = sheets("print", 816, 1056, [full("Winter hours", 12), full("Summer hours", 12)]),
      mine = file("again.html", good),
      other = file("again-ordinary.html", sheets("print", 816, 1056, ["Monday", "Friday", "Sunday"].map(h => full(h)))),
      look = (...more) =>
        run("look.mjs", [mine, "--as", "print", "--hand", /^HAND (\w+)/m.exec(d.out)[1], "--no-record", "--out", out, "--keep", "no-idea", "a plain notice", ...more], home),
      there = () => readdirSync(`${out}-readers`).sort();
    let r = await look("--against", other);
    assert.match(r.out, /READY for fresh eyes/);
    const first = there();
    assert.deepEqual(first.filter(f => f.endsWith(".md")), ["reader-1.md", "reader-2.md"], r.out);
    // they may still be reading while the maker looks at something for itself
    await look();
    assert.deepEqual(there(), first);
    // a version that is not good enough to be shown: nobody can be asked about the one before it
    file("again.html", good.replace("<h2", '<h2 style="color:#eee"'));
    r = await look("--against", other);
    assert.match(r.out, /NOT READY/);
    assert.deepEqual(there(), []);
    // and the names are the usual ones again
    file("again.html", good);
    r = await look("--against", other);
    assert.deepEqual(there().filter(f => f.endsWith(".md")), ["reader-1.md", "reader-2.md"], r.out);
    assert.equal(there().length, 4);
  });

  test("the readers are told when a part of one of the two stays on the screen", async () => {
    const home = join(dir, "home-pinned"),
      d = await run("deal.mjs", ["--job", "look-up", "--as", "page", "--tone", "calm", "--about", "library opening hours"], home),
      long = css => page(`<aside><h2>Opening hours</h2><p>${P}</p></aside><main><h1>Every reader</h1>${`<p>${P}</p>`.repeat(16)}</main>`, `body{margin:0}aside,main{padding:30px}${css}`),
      r = await run("look.mjs", [
        file("hours.html", long("")), "--as", "page", "--hand", /^HAND (\w+)/m.exec(d.out)[1], "--no-record", "--out", join(dir, "pinned"),
        "--keep", "no-idea", "a plain notice", ...STILL, "--against", file("hours-too.html", long(BESIDE))
      ], home),
      briefs = [...r.out.matchAll(/Read (\/.+reader-\d\.md) and do what it says/g)].map(m => readFileSync(m[1], "utf8"));
    assert.equal(briefs.length, 2, r.out);
    for (const b of briefs) assert.match(b, /single views\. Where part of a page stays on the screen[^.]*window after window/);
  });

  // Three parts behind a menu, each with words of its own. The last one goes on for three screens and ends in a colour of its own.
  const END = [255, 0, 255],
    CHAPTERS = {
      hours: "The doors open at eight on weekdays and at ten on Saturdays. On the last Friday of the month the reading room stays open until midnight, and tea is served on the stairs.",
      lost: "Whatever is found on the shelves is kept at the desk for six weeks. Ask for the green box, describe what is missing, and sign for it in the book beside the lamp.",
      fees: "A book that comes back late costs nothing in the first week. After that each day is a coin in the jar, and the jar buys the biscuits for the children on Wednesdays."
    },
    parted = (nav, script) => page(
      `<nav>${Object.keys(CHAPTERS).map(nav).join(" ")}</nav>${Object.entries(CHAPTERS).map(([id, words], i) => `<section id="p-${id}"${i ? " hidden" : ""}><h1>The ${id}</h1><p>${words}</p><p>${[...words.split(". ")].reverse().join(". ")}</p>${id === "fees" ? `<div style="height:2300px"></div><div style="height:120px;background:rgb(${END})"></div>` : ""}</section>`).join("")}<script>const turn = id => document.querySelectorAll("section").forEach(s => s.hidden = s.id !== "p-" + id);${script}</script>`,
      "nav a,nav button{font:20px Georgia;padding:14px 20px;background:#fff;color:#111;border:2px solid #111;display:inline-block}"
    ),
    readersOf = async (name, ours, theirs) => {
      const home = join(dir, `home-${name}`),
        d = await run("deal.mjs", ["--job", "look-up", "--as", "page", "--tone", "calm", "--about", "library opening hours"], home),
        r = await run("look.mjs", [
          file(`${name}.html`, ours), "--as", "page", "--hand", /^HAND (\w+)/m.exec(d.out)[1], "--no-record", "--out", join(dir, name),
          "--keep", "more-to-read", "both hold the same words", ...STILL, "--against", file(`${name}-too.html`, theirs)
        ], home),
        briefs = [...r.out.matchAll(/Read (\/.+reader-\d\.md) and do what it says/g)].map(m => readFileSync(m[1], "utf8"));
      assert.equal(briefs.length, 2, r.out);
      return { briefs, folders: [...briefs[0].matchAll(/Piece \d: (\/.+)\/sheet\.jpg/g)].map(m => m[1]) };
    };

  test("the readers see every part a menu leads to, whole, and of both of the two", async () => {
    const { briefs, folders } = await readersOf(
      "parted",
      parted(id => `<button role="tab" onclick="turn('${id}')">${id}</button>`, ""),
      parted(id => `<a href="#${id}">${id}</a>`, `addEventListener("hashchange", () => turn(location.hash.slice(1)))`)
    );
    for (const f of folders) {
      const parts = readdirSync(f).filter(n => /^part-/.test(n)).sort();
      assert.deepEqual(parts, ["part-1.jpg", "part-2.jpg"], "the first part is what the page opens with");
      const long = await picture(join(f, "part-2.jpg")); // two screens to a column
      let found = 0;
      for (let y = 0; y < long.h; y += 10) found += close(long.at(1460 + 100, y), END);
      assert.ok(found >= 9, `the end of the long part is not in the picture: ${found}`);
    }
    for (const b of briefs) {
      assert.match(b, /Pictures marked “part”/);
      assert.equal(b.match(/part-1\.jpg, part-2\.jpg/g)?.length, 2, b);
    }
  });

  test("links down one long page are no menu, and neither are the answers to a question or the buttons of a list", async () => {
    const down = page(`<nav>${Object.keys(CHAPTERS).map(id => `<a href="#${id}">${id}</a>`).join(" ")}</nav>${Object.entries(CHAPTERS).map(([id, w]) => `<section id="${id}"><h1>The ${id}</h1><p>${w}</p></section>`).join("")}`, "nav a{display:inline-block;padding:14px 20px}"),
      asks = page(`<h1>Which day?</h1><p>${CHAPTERS.hours}</p><p>${["Monday", "Friday", "Sunday"].map(d => `<button style="font:20px Georgia;padding:14px 20px" onclick="said.textContent='Look at the last line again.'">${d}</button>`).join(" ")}</p><p id="said"></p>
        <main id="list"><p>${CHAPTERS.lost}</p><p>${CHAPTERS.fees}</p></main><p>${["Clear it", "Swim", "Read"].map((b, i) => `<span><button style="font:20px Georgia;padding:14px 20px" onclick="list.innerHTML='<p>${[`Nothing here yet. ${CHAPTERS.hours}`, "Two more for today, and then the week is full.", "Read on until the lamp goes out."][i]}</p>'.repeat(++times)">${b}</button></span>`).join(" ")}</p><script>let times = 0</script>`),
      { briefs, folders } = await readersOf("unparted", down, asks);
    for (const f of folders) assert.deepEqual(readdirSync(f).filter(n => /^part-/.test(n)), []);
    for (const b of briefs) assert.doesNotMatch(b, /“part”/);
  });

  test("going through the menu of a page that is running somewhere changes nothing there", async () => {
    const asked = [],
      server = createServer((q, a) => {
        asked.push(`${q.method} ${q.url}`);
        a.setHeader("content-type", q.url === "/" ? "text/html" : "text/plain");
        a.end(q.url === "/" ? parted(id => `<button onclick="turn('${id}');fetch('/list/${id}');fetch('/seen/${id}',{method:'POST'});navigator.sendBeacon('/beacon/${id}','x')">${id}</button>`, "") : "ok");
      });
    await new Promise(r => server.listen(0, "127.0.0.1", r));
    try {
      const out = join(dir, "running"),
        r = await run("look.mjs", [`http://127.0.0.1:${server.address().port}/`, "--as", "app", "--alone", "--no-record", "--parts", "--out", out]);
      assert.ok(existsSync(join(out, "part-2.jpg")), r.out);
      assert.ok(asked.includes("GET /list/fees"), asked.join());
      assert.deepEqual(asked.filter(a => !a.startsWith("GET ")), []);
    } finally {
      server.close();
    }
  });

  test("a ground that stays while the page scrolls lies behind all of it, and the veil of a dialog only over the first screen", async () => {
    const DARK = [20, 32, 27],
      long = `<main><h1>Night shift</h1>${`<p>${P}</p>`.repeat(24)}</main>`,
      white = "html,body{background:none}body,h1{color:#fff!important}",
      ways = {
        pseudo: page(long, `${white}body::before{content:"";position:fixed;inset:0;background:#14201b}main{position:relative}`),
        layer: page(`<div class="ground"></div>${long}`, `${white}.ground{position:fixed;inset:0;background:#14201b;z-index:-1}`),
        attached: page(long, `${white}body{background:linear-gradient(#14201b,#14201b) fixed}`),
        veil: page(`${long}<div class="veil"></div><div class="ask"><p>Shall we begin?</p></div>`,
          ".veil{position:fixed;inset:0;background:#14201b}.ask{position:fixed;inset:40%;background:#fff}")
      },
      deck = sheets("slides", 1280, 720, ["One night", "Two o’clock", "Four o’clock", "Morning"].map(h => `<h2>${h}</h2><p>${P}</p>`),
        "body{background:linear-gradient(#14201b,#14201b) fixed}.page{color:#fff}");
    await Promise.all([...Object.entries(ways).map(async ([way, html]) => {
      const out = join(dir, `ground-${way}`),
        r = await run("look.mjs", [file(`ground-${way}.html`, html), "--as", "page", "--no-record", "--out", out]),
        [first, rest, phone] = await Promise.all(["desktop.jpg", "desktop-2.jpg", "phone.jpg"].map(f => picture(join(out, f))));
      if (way !== "veil") assert.doesNotMatch(r.out, /low-contrast/, way);
      assert.ok(close(first.at(6, 400), DARK), way);
      for (let y = 5; y < rest.h; y += 40) assert.ok(close(rest.at(6, y), way === "veil" ? [255, 255, 255] : DARK), `${way} ${y}`);
      assert.ok(close(phone.at(414, 1500), way === "veil" ? [255, 255, 255] : DARK), way); // the second column
    }), run("look.mjs", [file("ground-deck.html", deck), "--as", "slides", "--no-record"]).then(r => assert.doesNotMatch(r.out, /low-contrast/, "deck"))]);
  });

  test("a page keeps its own themes, and only a light or a dark one is set", async () => {
    const themed = (name, attr, css, body = "") => file(name, page(`<h1>Harbour lights</h1><p>${P}</p>${body}`, css).replace("<html", `<html${attr}`)),
      outs = ["day", "bands", "toggle"].map(n => join(dir, `theme-${n}`)),
      [day, bands, toggle] = await Promise.all([
        themed("day.html", ' data-theme="day"', "[data-theme=day]{--g:#1f5a7a;--i:#fff}[data-theme=night]{--g:#0b2230;--i:#dcebf2}html,body{background:var(--g)}body,h1{color:var(--i)}"),
        themed("bands.html", "", "[data-theme=dark]{background:#14201b;color:#e8efe9}", `<section data-theme="dark"><p>${P}</p></section>`),
        themed("toggle.html", ' data-theme="light"', '[data-theme="dark"],[data-theme="dark"] body{background:#14201b}[data-theme="dark"] p{color:#2c3a34}')
      ].map((f, i) => run("look.mjs", [f, "--as", "page", "--no-record", "--json", "--out", outs[i]]).then(r => JSON.parse(r.json))));
    assert.equal(day.entry.groundHex, "#1f5a7a");
    assert.ok(!existsSync(join(outs[0], "dark.jpg")) && !existsSync(join(outs[1], "dark.jpg")), "neither of them has a dark theme");
    assert.ok(!bands.craft.some(f => /dark theme/.test(f.at)));
    assert.ok(toggle.craft.some(f => f.id === "low-contrast" && f.at === "dark theme"));
    assert.ok(existsSync(join(outs[2], "dark.jpg")));
  });

  test("a typeface that is not there is missed in any script", async () => {
    const page = (name, lang, head, text, h1, p) => file(name, `<!doctype html><html lang="${lang}" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${h1}</title><style>body{margin:40px;font:22px/1.8 ${text},serif;color:#111;background:#fff}h1{font:700 60px/1.3 ${head},serif;margin:0 0 20px}</style><body><h1>${h1}</h1><p>${p}</p></body></html>`),
      [arabic, hebrew] = await Promise.all([
        page("arabic.html", "ar", '"Reem Kufi Nowhere"', '"Amiri Nowhere"', "مكتبة المدينة", "تفتح المكتبة أبوابها في التاسعة صباحا، وتمتلئ قاعة القراءة قبل العاشرة."),
        // the first has no Hebrew letters or is not there, and the one named after it draws them, as it is meant to
        page("hebrew.html", "he", '"Georgia","Arial Hebrew","DejaVu Sans","Arial"', '"David Nowhere","Arial Hebrew","DejaVu Sans","Arial"', "ספריית העיר", "הספרייה נפתחת בתשע בבוקר, ואולם הקריאה מתמלא עד עשר.")
      ].map(f => run("look.mjs", [f, "--as", "page", "--no-record"])));
    assert.match(arabic.out, /✗ missing-font ×2/);
    assert.match(arabic.out, /“Amiri Nowhere” is showing as/);
    assert.doesNotMatch(hebrew.out, /missing-font/);
  });

  test("words behind a picture of their lettering are not called faint, and those under a clear picture still are", async () => {
    const art = inside => `<img alt="" style="position:absolute;left:0;top:0;width:900px;height:300px" src="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 300">${inside}</svg>`)}">`,
      sheet = (name, ink, inside) => file(name, page(`<h1>The programme</h1><div style="position:relative;width:900px;height:300px"><p style="position:absolute;left:40px;top:60px;margin:0;font:900 90px/1.2 Georgia;color:${ink}">Priya and Tom</p>${art(inside)}</div><p>${P}</p>`)),
      [drawn, clear] = await Promise.all([
        sheet("drawn.html", "#45193a", `<rect width="900" height="300" fill="#f6b83c"/><rect x="38" y="70" width="620" height="100" fill="#45193a"/>`),
        sheet("open.html", "#d8d8d8", `<circle cx="850" cy="250" r="30" fill="#45193a"/>`)
      ].map(f => run("look.mjs", [f, "--as", "page", "--no-record"])));
    assert.doesNotMatch(drawn.out, /low-contrast/);
    assert.match(drawn.out, /covered-text[^\n]*\n\s+“Priya and Tom”/);
    assert.match(clear.out, /✗ low-contrast[^\n]*\n\s+[\d.]+:1 “Priya and Tom”/);
  });

  test("letters that the typeface does not have are told apart from a typeface that is not there", { skip: process.platform !== "darwin" }, async () => {
    const words = more => page(`<h1>The town library of Tbilisi</h1><p>${P}</p><p${more}>ქალაქის ბიბლიოთეკა</p>`).replace("</style>", "body *{font-family:Copperplate}</style>"),
      [missing, named] = await Promise.all([
        ["letters.html", ""], ["letters-named.html", ` style="font-family:Copperplate,'Helvetica Neue'"`]
      ].map(([name, more]) => run("look.mjs", [file(name, words(more)), "--as", "page", "--no-record"])));
    assert.match(missing.out, /✗ missing-font[^\n]*\n\s+“ქალაქის ბიბლიოთეკა” is showing as [^\n]*“Copperplate” has no such letters, so name a typeface after it that has them/);
    assert.doesNotMatch(named.out, /missing-font/);
  });

  // --- on paper ---

  const full = h => `<h2>${h}</h2>${`<p style="margin:0 0 14px">${P}</p>`.repeat(15)}`,
    map = `<h2>The map</h2><svg viewBox="0 0 900 560" width="900" height="560"><path d="M20 540 L200 80 L420 300 L640 60 L880 540 Z" fill="#cfe3d8" stroke="#14201b" stroke-width="3"/></svg>`,
    prints = out => readdirSync(out).filter(f => /^page-\d+\.jpg$/.test(f)).length;

  test("sheets of two sizes are all pages, and one that comes out on the wrong sheet is named", async () => {
    const outs = [join(dir, "wide"), join(dir, "wrong")],
      css = "@page{size:210mm 297mm}@page wide{size:297mm 210mm;margin:0}section{width:210mm;height:297mm}.page.wide{width:297mm;height:210mm",
      make = (name, end) => file(name, sheets("print", 794, 1123, [full("Part one"), full("Part two"), map], css + end).replace(/<section class="page">(?=<h2>The map)/, '<section class="page wide">')),
      unasked = file("unasked.html", sheets("print", 794, 1123, [full("Part one"), map], ".page.wide{width:1123px;height:794px}").replace(/@page\{.*?\}/, "").replace(/<section class="page">(?=<h2>The map)/, '<section class="page wide">')),
      [right, wrong, plain] = await Promise.all([
        ...[make("wide.html", ";page:wide}"), make("wrong.html", "}")].map((f, i) => run("look.mjs", [f, "--as", "print", "--no-record", "--out", outs[i]])),
        run("look.mjs", [unasked, "--as", "print", "--no-record"])
      ]);
    assert.match(right.out, /as print, 3 pages/);
    assert.equal(prints(outs[0]), 3);
    assert.match(right.out, /WELL MADE: yes/, right.out);
    assert.match(wrong.out, /✗ page-breaks[^\n]*\n[^\n]*page 3 is 297 × 210 mm[^\n]*sheet of 210 × 297 mm/);
    assert.match(plain.out, /as print, 2 pages/); // without an @page rule the usual sizes of paper count
  });

  test("a sheet has any shape that its @page gives it, and all of it is looked at", async () => {
    const outs = [join(dir, "poster"), join(dir, "a3")],
      [poster, a3] = await Promise.all([
        file("poster.html", sheets("print", 1728, 2304, [`<h2>Harbour day</h2><p>Saturday 9 May, from ten in the morning.</p><svg width="1500" height="1500" viewBox="0 0 1490 1300"><path d="M20 900 C 300 700 500 1080 760 900 S 1200 700 1470 900 V1280 H20 Z" fill="#1f5a7a"/><path d="M500 840 L560 980 H980 L1060 840 Z M740 820 V200 L1010 780 H740" fill="#7a1f2b"/></svg>`], "section{font-size:44px}h2{font-size:230px}")),
        // a column that stands further to the right than the window used to be wide, on a sheet set in the middle of it that
        // makes itself smaller in a small window
        file("a3.html", sheets("print", 1587, 1123, [`${full("Winter hours")}<p class="far">${P}</p>`], "body{display:flex;flex-direction:column;align-items:center}p{max-width:560px}section{font-size:19px;zoom:min(1,calc(100vw/1587px))}.far{position:absolute;left:1040px;top:240px;color:#ececec}"))
      ].map((f, i) => run("look.mjs", [f, "--as", "print", "--no-record", "--out", outs[i]])));
    assert.match(poster.out, /WELL MADE: yes/, poster.out);
    const view = await picture(join(outs[0], "page-1.jpg"));
    assert.ok(Math.abs(view.h / view.w - 4 / 3) < 0.01, `${view.w} by ${view.h}`);
    assert.match(a3.out, /as print, 1 page, prints on 1 sheet\n/);
    assert.match(a3.out, /✗ low-contrast/);
  });

  test("ruled rows and boxes use a sheet, its ground and its frame do not", async () => {
    const head = `<h2>Bring a dish</h2><p>Write your name, what you will bring, and how many it feeds.</p>`,
      row = `<tr>${"<td></td>".repeat(3)}</tr>`,
      [list, bare] = await Promise.all([
        file("list.html", sheets("print", 816, 1056, [`${head}<table>${row.repeat(20)}</table>`], "table{border-collapse:collapse;width:100%}td{height:36px;border-bottom:1.5px solid #555}")),
        file("bare.html", sheets("print", 816, 1056, [`<div class="frame">${head}</div>`], "section{background:#f3e9d2;padding:40px}.frame{height:100%;border:2px solid #7a1f2b;box-sizing:border-box;padding:30px}"))
      ].map(f => run("look.mjs", [f, "--as", "print", "--no-record"])));
    assert.doesNotMatch(list.out, /half-empty-page/);
    assert.match(bare.out, /✗ half-empty-page/);
  });

  test("a printed document without page blocks is shown as the sheets it prints on", async () => {
    // One of its boxes happens to have the proportions of a sheet.
    const out = join(dir, "flowing"),
      r = await run("look.mjs", [
        file("flowing.html", `<!doctype html><html lang="en"><meta charset="utf-8"><title>Handout</title><style>@page{size:A4;margin:22mm}body{margin:0;font:11.5pt/1.5 Georgia,serif;color:#111;background:#fff}h2{font-size:18pt}</style><body>${[..."abcdef"].map(d => `<h2>Day ${d}</h2>${`<p>${P}</p>`.repeat(3)}`).join("")}<figure style="width:440px;height:622px;margin:0;border:1px solid #111">A map</figure></body></html>`),
        "--as", "print", "--no-record", "--out", out
      ]),
      pages = (readFileSync(join(out, "flowing.pdf"), "latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
    assert.ok(pages >= 2);
    assert.match(r.out, new RegExp(`Single views[^\\n]*: ${[...Array(pages)].map((_, i) => `page-${i + 1}\\.jpg`).join(", ")}\\n`));
    assert.ok(!existsSync(join(out, "desktop.jpg")));
    const view = await picture(join(out, "page-1.jpg"));
    assert.ok(view.w === 1100 && Math.abs(view.h / view.w - 1.414) < 0.01, `${view.w} by ${view.h}`);
    for (let y = 0; y < view.h; y += 5) assert.ok(close(view.at(40, y), [255, 255, 255]), "the margin of the sheet is there");
  });

  // Blocks with the height of a sheet of A4 that grow with what stands in them, so many millimetres of it in each.
  const a4 = (name, highs, css = "") =>
    file(name, sheets("print", 794, 1123, highs.map((high, i) => `<p style="margin:0;height:${high}mm">Part ${i + 1}. ${`${P} `.repeat(15)}</p>`), `section{width:210mm;height:auto;min-height:297mm;padding:15mm;overflow:visible}${css}`).replace(/@page\{.*?\}/, "@page{size:A4;margin:0}"));

  test("a page block that runs over its sheet is a fault, with the sheets it prints on and how far it is over", async () => {
    const own = a4("grown.html", [272]),
      server = createServer((_, answer) => answer.setHeader("content-type", "text/html").end(readFileSync(own)));
    await new Promise(ok => server.listen(0, "127.0.0.1", ok));
    const [grown, served, bare, body, wide, spilt, cards] = await Promise.all([
      own,
      `http://127.0.0.1:${server.address().port}/`,
      a4("grown-bare.html", [260, 272], "section{width:auto}"), // as wide as the sheet by itself
      a4("grown-body.html", [272], "body{width:210mm;min-height:297mm;padding:15mm;box-sizing:border-box}section{width:auto;min-height:0;padding:0}"),
      a4("grown-wide.html", [350], "section{box-sizing:content-box}"), // its padding comes on top, so it is printed smaller
      a4("spilt.html", [260, 290], "section{height:297mm}"),
      file("cards-high.html", sheets("print", 397, 559, ["Come to tea", "Bring a dish"].map(h => `<h2>${h}</h2><p>${P}</p>`), "@page{size:105mm 148mm}section{width:105mm;height:160mm}"))
    ].map(f => run("look.mjs", [f, "--as", "print", "--no-record"])));
    server.close();
    assert.match(grown.out, /✗ page-breaks[^\n]*\n\s+1 page block prints on 2 sheets\n\s+page 1 is 302 mm high, 5 mm more than its sheet\n/);
    assert.match(grown.out, /as print, 1 page, prints on 2 sheets\n/);
    assert.equal(grown.code, 1);
    assert.match(served.out, /as print, 1 page, prints on 2 sheets\n[^]*✗ page-breaks/);
    assert.match(bare.out, /2 page blocks print on 3 sheets\n\s+page 2 is 302 mm high, 5 mm more than its sheet\n/);
    assert.match(body.out, /1 page block prints on 2 sheets\n\s+page 1 is 302 mm high, 5 mm more than its sheet\n/);
    assert.match(wide.out, /1 page block prints on 2 sheets\n\s+page 1 is 380 mm high[^]*box-sizing: border-box/);
    assert.match(spilt.out, /2 page blocks print on 3 sheets\n\s+what stands on page 2 reaches 8 mm past its foot\n/);
    assert.match(cards.out, /as print, 2 pages, prints on 4 sheets\n/);
    assert.match(cards.out, /2 page blocks print on 4 sheets\n\s+page 1 is 160 mm high, 12 mm more than its sheet\n\s+page 2 is 160 mm high/);
  });

  test("what is meant to run on over several sheets is no fault, and neither is a small sheet that fits", async () => {
    const card = (h, p) => `<h2 style="font-size:26px;margin:0 0 6px">${h}</h2><p style="margin:0">${p}</p>`,
      [flowing, cover, letter, parts, wide, held, cards] = await Promise.all([
        a4("run-on.html", [282], "section{min-height:0}"), // it happens to end where a sheet of another shape would
        a4("cover.html", [200, 800], "section+section{min-height:0}"),
        a4("letter.html", [240], "section{width:auto;min-height:100vh}"), // a height for the screen, not for paper
        a4("parts.html", [180, 200, 160], "body{width:210mm;min-height:297mm}section{min-height:0}section+section{break-before:page}"),
        a4("wide.html", [240], "section{box-sizing:content-box}"), // it is printed smaller, but on one sheet
        a4("held.html", [240, 240], "html,body{width:210mm;height:297mm}"),
        file("cards.html", sheets("print", 321, 208, [card("Lena Ortiz", "Mends old radiators"), card("Call before ten", "555 0148")], "@page{size:85mm 55mm}section{width:85mm;height:55mm;padding:5mm}"))
      ].map(f => run("look.mjs", [f, "--as", "print", "--no-record"])));
    for (const [r, n] of [[flowing, "2 sheets"], [cover, "4 sheets"], [letter, "1 sheet"], [parts, "3 sheets"], [wide, "1 sheet"]]) {
      assert.match(r.out, new RegExp(`as print, prints on ${n}\\n`), r.out);
      assert.doesNotMatch(r.out, /page-breaks/, r.out);
    }
    for (const r of [held, cards]) assert.match(r.out, /as print, 2 pages, prints on 2 sheets\n/);
    assert.doesNotMatch(held.out, /page-breaks/, held.out);
    assert.match(cards.out, /WELL MADE: yes/, cards.out);
    assert.doesNotMatch(cards.out, /half-empty-page|tight-margin/);
  });

  // Lines 80 pixels apart, the first one 80 below the head of the page and as much as the title is high. The eleventh ends just
  // above the foot of the slide or sheet and the twelfth starts just below it, so the edge falls on none of them.
  const lines = (n, what, title = 130) => `<h2 style="height:${title}px;margin:0 0 20px">${what}s</h2>${Array.from({ length: n }, (_, i) => `<p style="height:80px;margin:0">${what} ${i + 1} warms the east wall</p>`).join("")}`;

  test("a line that falls wholly below its slide or its sheet is lost, and is not taken for one of the next", async () => {
    const low = b => b.replace("height:130px", "height:70px;font-size:60px"),
      bodies = [lines(4, "Pump"), lines(13, "Radiator"), lines(4, "Window")].map(low),
      aside = `<div><aside style="position:absolute;top:300px;left:1500px;white-space:nowrap">Ask the landlord for his side of it</aside></div>`,
      drawn = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Deck</title><style>html,body{margin:0;height:100%;overflow:hidden;font:40px Georgia,serif;color:#111;background:#ddd}
        .deck{position:absolute;left:192px;top:20px;width:1536px;height:864px;background:#fff}#stage{zoom:.8;padding:55px 110px}.bar{position:absolute;top:100%;font-size:30px}</style>
        <div class="deck"><div id="stage"></div><div class="bar"><b id="n"></b> <button>Next slide</button></div></div>
        <script>const all = ${JSON.stringify([bodies[0], low(lines(16, "Radiator")), bodies[2]])}; let i = 0; const draw = () => { stage.innerHTML = all[i]; n.textContent = i + 1 + " / 3"; }; draw();
        addEventListener("keydown", e => { if (e.key === "ArrowRight" && i < 2) { i++; draw(); } });</script></html>`;
    const [laid, turned, redrawn, printed] = await Promise.all([
      run("look.mjs", [file("lost.html", sheets("slides", 1920, 1080, [lines(4, "Pump") + aside, lines(13, "Radiator"), lines(12, "Window")], "section{overflow:visible}")), "--as", "slides", "--no-record"]),
      run("look.mjs", [deck("lost-turned.html", bodies, `${HIDDEN}body{overflow:hidden}`), "--as", "slides", "--no-record"]),
      run("look.mjs", [file("lost-drawn.html", drawn), "--as", "slides", "--no-record"]),
      run("look.mjs", [file("lost-print.html", sheets("print", 794, 1123, [lines(13, "Radiator", 165), lines(8, "Window")], "section{overflow:visible}")), "--as", "print", "--no-record"])
    ]);
    assert.match(laid.out, /✗ off-the-edge ×4[^\n]*\n\s+“Ask the landlord [^\n]*” on slide 1, \d+pt past the edge\n\s+“Radiator 12 [^\n]*” on slide 2, \d+pt past the edge\n\s+“Radiator 13 [^\n]*” on slide 2/);
    assert.doesNotMatch(laid.out, /words on slide 3/); // the two lines are not among the words of the slide that they fall on
    assert.equal(laid.code, 1);
    for (const r of [turned, redrawn]) assert.match(r.out, /as slides, 3 slides/);
    assert.match(turned.out, /✗ off-the-edge ×2[^\n]*\n\s+“Radiator 12 [^\n]*” on slide 2, \d+pt past the edge\n\s+“Radiator 13 [^\n]*” on slide 2/);
    assert.match(redrawn.out, /✗ off-the-edge[^\n]*\n\s+“Radiator 16 [^\n]*” on slide 2, \d+pt past the edge/);
    assert.doesNotMatch(redrawn.out, /“(\d \/ 3|Next slide)” on slide/); // these stand below the stage, where everybody sees them
    assert.match(printed.out, /✗ off-the-edge ×2[^\n]*\n\s+“Radiator 12 [^\n]*” on page 1, \d+pt past the edge/);
    assert.doesNotMatch(printed.out, /tight-margin/); // they come out in the top margin of the second sheet
  });

  test("what is meant to be off a slide, or is no more than a decoration, is not lost", async () => {
    const off = `<div style="position:absolute;top:1100px"><aside>Say that nobody has counted the visitors.</aside></div>
        <p style="position:absolute;top:1200px;opacity:0">Comes in with the next press</p>
        <p style="position:absolute;top:1300px;display:none">An older version of this line</p>
        <p style="position:absolute;left:-9999px">Slide two of three</p>
        <div style="position:absolute;top:960px;left:1500px;width:300px;height:300px;border-radius:50%;background:#7a1f2b"></div>
        <p style="position:absolute;top:1090px;left:900px;margin:0">• • • • •</p>`,
      bodies = [lines(4, "Pump"), lines(5, "Radiator") + off, lines(11, "Window")],
      // slides of three kinds in a stage that is fixed to the window, where the others wait beside it
      waiting = ["header", "section", "article"].map((tag, i) => `<${tag}>${bodies[i].replace("height:130px", "height:70px;font-size:60px")}</${tag}>`).join("");
    const [laid, turned] = await Promise.all([
      file("meant.html", sheets("slides", 1920, 1080, bodies, "section{overflow:visible}")),
      file("meant-turned.html", `<!doctype html><html lang="en"><meta charset="utf-8"><title>Deck</title><style>body{margin:0;font:40px Georgia,serif;color:#111;background:#fff}
        .deck{position:fixed;inset:0}.deck>*{position:absolute;inset:0;padding:80px 110px;transform:translateX(100%)}.deck>.on{transform:none}</style><div class="deck">${waiting}</div>
        <script>const all = [...document.querySelector(".deck").children]; let i = 0; const show = () => all.forEach((e, k) => e.classList.toggle("on", k === i)); show();
        addEventListener("keydown", e => { if (e.key === "ArrowRight" && i < 2) { i++; show(); } });</script></html>`)
    ].map(f => run("look.mjs", [f, "--as", "slides", "--no-record"])));
    for (const r of [laid, turned]) {
      assert.match(r.out, /as slides, 3 slides/);
      assert.doesNotMatch(r.out, /off-the-edge/, r.out);
    }
  });

  test("files that no look has made stay as they are, and only what an earlier look left goes", async () => {
    const out = join(dir, "mine"),
      names = ["page-1.jpg", "page-2.jpg", "slide-1.jpg", "light.jpg", "dark.jpg", "phone.jpg", "my-photo.jpg", "sign.pdf"],
      look = n => run("look.mjs", [file("sign.html", sheets("print", 816, 1056, ["Winter", "Summer", "Easter"].slice(0, n).map(full))), "--as", "print", "--no-record", "--out", out]),
      views = r => /Single views[^\n]*: (.+)/.exec(r.out)[1].split(", ");
    mkdirSync(out);
    for (const n of names) writeFileSync(join(out, n), "mine");
    const first = await look(3),
      pdf = /^PDF: (.*?\.pdf)(.*)/m.exec(first.out);
    assert.ok(readFileSync(pdf[1], "latin1").startsWith("%PDF") && !pdf[1].endsWith("/sign.pdf"), first.out);
    assert.match(pdf[2], /sign\.pdf/); // and why it has another name
    assert.equal(views(first).length, 3);
    assert.ok(views(first).every(f => !names.includes(f) && statSync(join(out, f)).size > 5000), first.out);
    writeFileSync(join(out, views(first)[0]), "mine as well"); // put in the place of a picture since then
    const second = await look(1);
    assert.equal(views(second).length, 1);
    assert.ok(!existsSync(join(out, views(first)[2])), "a picture of the third page would be taken for one of this look");
    assert.equal(readFileSync(join(out, views(first)[0]), "utf8"), "mine as well");
    for (const n of names) assert.equal(readFileSync(join(out, n), "utf8"), "mine", n);
  });

  test("two faults that rest on measuring can be kept for a reason, and the one who checks the content is told", async () => {
    const over = `<div style="position:relative;height:60px"><span style="position:absolute;top:0;left:0">Open until eight tonight</span><span style="position:absolute;top:4px;left:6px">Closed on Christmas Eve</span></div>`,
      why = ["--keep", "overlapping-text", "the second line crosses out the first"],
      home = join(dir, "home-told"),
      d = await run("deal.mjs", ["--job", "recall", "--as", "page", "--plain", "--about", "winter hours"], home),
      one = file("one-kept.html", page(`<h1>Winter hours</h1><p>${P}</p>${over}`)),
      many = file("many-kept.html", page(`<h1>Winter hours</h1><p>${P} It's the "old" one.</p>${over}<p style="color:#ddd">${P}</p><div style="width:1900px;border-top:1px solid #111">Wide</div>`)),
      [kept, stays] = await Promise.all([
        run("look.mjs", [one, "--as", "page", "--no-record", "--hand", /HAND (\w+)/.exec(d.out)[1], ...why], home),
        run("look.mjs", [many, "--as", "page", "--no-record", ...why, "--keep", "straight-quotes", "it is meant to look like that", "--keep", "low-contrast", "a watermark that nobody has to read", "--keep", "sideways-scroll", "the strip runs off the page"])
      ]);
    assert.equal(kept.code, 0, kept.out);
    assert.match(kept.out, /kept overlapping-text[^\n]*: the second line crosses out the first/);
    const told = readFileSync(/Read (\/.+\/check\.md) and do what it says/.exec(kept.out)[1], "utf8");
    assert.match(told, /^\d\. [^\n]*loses?[^]*Open until eight[^]*the second line crosses out the first/m);
    assert.equal(stays.code, 1);
    assert.match(stays.out, /kept overlapping-text/);
    assert.match(stays.out, /kept low-contrast/);
    assert.match(stays.out, /✗ sideways-scroll/); // two are the most
    assert.match(stays.out, /✗ straight-quotes/); // and this one is no matter of measuring
    assert.match(stays.out, /two/);
  });
});
