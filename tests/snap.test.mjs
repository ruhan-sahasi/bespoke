// Tests for snap.mjs: pictures of any part of a piece, taken while it is being made.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { findChrome } from "../skills/bespoke/scripts/lib/chrome.mjs";
import { decodePng } from "../skills/bespoke/scripts/lib/pixels.mjs";
import { tmp } from "./tmp.mjs";

const script = fileURLToPath(new URL("../skills/bespoke/scripts/snap.mjs", import.meta.url)),
  dir = tmp("snap");

const file = (name, html) => {
    const f = join(dir, name);
    writeFileSync(f, html);
    return f;
  },
  page = (body, css = "") => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>t</title><style>*{margin:0}body{background:#fff}${css}</style><body>${body}</body></html>`,
  run = (...args) =>
    new Promise(ok =>
      execFile(process.execPath, [script, ...args], { timeout: 120_000 }, (e, out, err) => ok({ code: e ? e.code ?? 1 : 0, out: out + err }))
    ),
  png = f => decodePng(readFileSync(f)),
  at = (img, x, y) => [...img.at(x, y)].slice(0, 3).map(v => Math.round(v / 16) * 16),
  RED = [208, 0, 0],
  GREEN = [0, 128, 0],
  BLUE = [0, 0, 208];

const three = ["red", "green", "blue"].map((c, i) => `<section class="${c}"><p>Part ${i + 1}</p></section>`).join(""),
  colours = "section{width:800px;height:450px}.red{background:#d00000}.green{background:#008000}.blue{background:#0000d0}p{color:#fff;font:40px Arial;padding:300px 0 0 20px}";

describe("snap", { concurrency: 3 }, () => {
  test("a phone beside a laptop is as much smaller as it really is", async () => {
    const f = file("both.html", page("", "body{background:#d00000}@media (max-width:300px){body{background:#008000}}")),
      out = join(dir, "both.png"),
      r = await run(f, "--out", out, "--size", "800x400,200x400");
    assert.equal(r.code, 0, r.out);
    const img = png(out),
      row = Array.from({ length: img.w }, (_, x) => String(at(img, x, 60)));
    const wide = row.filter(c => c === String(RED)).length,
      narrow = row.filter(c => c === String(GREEN)).length;
    assert.ok(Math.abs(wide / narrow - 4) < 0.2, `${wide} and ${narrow} px`);
  });

  test("a page keeps the themes of its own", async () => {
    const own = file("own.html", page("", "html[data-theme=day] body{background:#0000d0}").replace("<html ", '<html data-theme="day" ')),
      two = file("two.html", page("", "html[data-theme=dark] body{background:#008000}html[data-theme=light] body{background:#d00000}").replace("<html ", '<html data-theme="light" ')),
      name = n => join(dir, `${n}.png`),
      runs = await Promise.all([run(own, "--size", "300x200", "--out", name("own")), run(two, "--dark", "--size", "300x200", "--out", name("themes"))]);
    for (const r of runs) assert.equal(r.code, 0, r.out);
    assert.deepEqual(at(png(name("own")), 150, 100), BLUE);
    assert.deepEqual(at(png(name("themes")), 150, 100), GREEN);
  });

  test("words that cannot be covered are named, and so is what lies below the first screen", async () => {
    const f = file("below.html", page(three, colours)),
      drawn = join(dir, "below.png"),
      r = await run(f, "--no-words", "--out", drawn, "--size", "800x450"),
      whole = await run(f, "--no-words", "--full", "--out", drawn, "--size", "800x450");
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /900 px[^\n]*--full/);
    assert.doesNotMatch(whole.out, /--full/);
    const flat = await run(drawn, "--no-words", "--out", join(dir, "flat.png")); // a picture of a page
    assert.equal(flat.code, 2, flat.out);
    assert.match(flat.out, /below\.png[^\n]*words[^\n]*HTML/);
  });

  test("the first screen, at the size asked for", async () => {
    const f = file("plain.html", page(three, colours)),
      out = join(dir, "plain.png"),
      r = await run(f, "--out", out, "--size", "800x450");
    assert.equal(r.code, 0, r.out);
    const img = png(out);
    assert.deepEqual([img.w, img.h], [800, 450]);
    assert.deepEqual(at(img, 400, 100), RED);
    assert.match(r.out, /plain\.png/);
  });

  test("each thing that matches is a picture of its own on one sheet, and only the ones asked for", async () => {
    const f = file("parts.html", page(three, colours)),
      all = join(dir, "all.png"),
      some = join(dir, "some.png");
    const [a, b] = await Promise.all([run(f, "--of", "section", "--out", all), run(f, "--of", "section", "--only", "2", "--out", some)]);
    assert.equal(a.code, 0, a.out);
    assert.match(a.out, /3 pictures/);
    const img = png(all);
    assert.ok(img.w <= 1600 && img.h > 300, `${img.w}x${img.h}`);
    assert.equal(b.code, 0, b.out);
    const one = png(some);
    assert.deepEqual([one.w, one.h], [800, 450]);
    assert.deepEqual(at(one, 400, 100), GREEN);
  });

  test("a drawing on its own, whether or not it says how large it is", async () => {
    const red = `<rect width="300" height="150" fill="#d00000"/>`,
      sized = file("sized.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 150" width="600" height="300">${red}</svg>`),
      bare = file("bare.svg", `<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 150" role="img">${red}</svg>`),
      wide = file("wide.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 150" width="100%">${red}</svg>`);
    for (const [f, w, h] of [[sized, 600, 300], [bare, 300, 150], [wide, 300, 150]]) {
      const out = f.replace(".svg", ".png"),
        r = await run(f, "--out", out);
      assert.equal(r.code, 0, r.out);
      const img = png(out);
      assert.deepEqual([img.w, img.h], [w, h], f);
      assert.deepEqual(at(img, w - 20, h - 20), RED);
    }
  });

  test("a drawing keeps the pictures that lie beside it, and its own parts", async () => {
    const blue = file("blue.svg", `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#0000d0"/></svg>`),
      drawing = (name, inside) => file(name, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 400 100"><rect width="400" height="100" fill="#d00000"/>${inside}</svg>`),
      whole = drawing("whole.svg", `<defs><linearGradient id="g"><stop stop-color="#008000"/></linearGradient><linearGradient id="h" xlink:href="#g"/><clipPath id="c"><path d="M300 0h50v100h-50z"/></clipPath><rect id="r" width="100" height="100"/></defs>
        <image href="blue.svg" width="100" height="100"/><use href="#r" x="100" fill="url(#h)"/><rect x="300" width="100" height="100" fill="#008000" style="clip-path:url(#c)"/>`),
      gone = drawing("lacks.svg", `<image href="img/blue.svg" width="100" height="100"/>`),
      [r, g] = await Promise.all([run(whole, "--out", join(dir, "whole.png")), run(gone, "--out", join(dir, "lacks.png"))]);
    assert.ok(existsSync(blue));
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /went wrong/);
    const img = png(join(dir, "whole.png"));
    assert.deepEqual([50, 150, 250, 325, 375].map(x => at(img, x, 50)), [BLUE, GREEN, RED, GREEN, RED]);
    assert.match(g.out, /went wrong.*file:.*\/img\/blue\.svg/);
    assert.ok(g.out.includes(pathToFileURL(join(dir, "img/blue.svg")).href), g.out);
  });

  test("a part of it, drawn larger", async () => {
    const f = file("part.html", page(three, colours)),
      out = join(dir, "part.png"),
      r = await run(f, "--of", ".blue", "--crop", "100,50,200,100", "--zoom", "3", "--out", out);
    assert.equal(r.code, 0, r.out);
    const img = png(out);
    assert.deepEqual([img.w, img.h], [600, 300]);
    assert.deepEqual(at(img, 300, 150), BLUE);
  });

  test("a part that comes in with the scrolling is there, by itself and in the whole page", async () => {
    const f = file("comes-in.html", page(
        `<div style="height:1500px"></div><div class="late" style="height:300px;background:#008000"></div><div style="height:900px"></div>`,
        "@keyframes come{from{opacity:0;translate:0 60px}to{opacity:1;translate:0 0}}.late{animation:come linear both;animation-timeline:view();animation-range:entry 0% cover 45%}"
      )),
      [part, whole] = ["comes-in-part", "comes-in-whole"].map(n => join(dir, `${n}.png`)),
      runs = await Promise.all([run(f, "--of", ".late", "--size", "800x600", "--out", part), run(f, "--full", "--size", "800x600", "--out", whole)]);
    for (const r of runs) assert.equal(r.code, 0, r.out);
    const [one, all] = [part, whole].map(png);
    assert.deepEqual(at(one, one.w / 2 | 0, one.h / 2 | 0), GREEN);
    assert.deepEqual(at(all, all.w / 2 | 0, Math.round(1650 * all.h / 2700)), GREEN);
  });

  test("a drawing sized in millimetres is as large as it says", async () => {
    const f = file("card.svg", `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="50mm" viewBox="0 0 10 5"><rect width="10" height="5" fill="#d00000"/></svg>`),
      out = join(dir, "card.png"),
      r = await run(f, "--out", out);
    assert.equal(r.code, 0, r.out);
    const img = png(out);
    assert.ok(Math.abs(img.w - 378) <= 1 && Math.abs(img.h - 189) <= 1, `${img.w} x ${img.h}`);
  });

  test("after a press, and some time into what the press set going", async () => {
    const f = file(
        "press.html",
        page(
          `<div id="box"></div><button id="go">Go</button>`,
          "#box{height:300px;background:#d00000}button{position:absolute;top:320px;left:20px;font:20px Arial}"
        ).replace("</body>", `<script>go.onclick = () => { box.style.background = "#008000"; setTimeout(() => { box.style.background = "#0000d0"; }, 1400); };</script></body>`)
      ),
      early = join(dir, "early.png"),
      late = join(dir, "late.png");
    const [a, b, c] = await Promise.all([
      run(f, "--press", "#go", "--out", early),
      run(f, "--press", "#go ; wait 2", "--out", late),
      run(f, "--press", "#gone", "--out", join(dir, "gone.png"))
    ]);
    assert.equal(a.code, 0, a.out);
    assert.deepEqual(at(png(early), 400, 100), GREEN);
    assert.equal(b.code, 0, b.out);
    assert.deepEqual(at(png(late), 400, 100), BLUE);
    assert.equal(c.code, 2);
    assert.match(c.out, /nothing matches “#gone”/);
    assert.ok(!existsSync(join(dir, "gone.png")));
  });

  test("several files, or several sizes, side by side", async () => {
    const a = file("a.html", page(`<div class="red" style="height:900px"></div>`, colours)),
      b = file("b.html", page(`<div class="blue" style="height:900px"></div>`, colours)),
      two = join(dir, "two.png"),
      sizes = join(dir, "sizes.png");
    const [r, s] = await Promise.all([run(a, b, "--out", two), run(a, "--size", "390x844,1440x900", "--out", sizes)]);
    assert.equal(r.code, 0, r.out);
    const img = png(two);
    assert.deepEqual(at(img, Math.round(img.w * 0.25), Math.round(img.h * 0.4)), RED);
    assert.deepEqual(at(img, Math.round(img.w * 0.75), Math.round(img.h * 0.4)), BLUE);
    assert.equal(s.code, 0, s.out);
    assert.match(s.out, /2 pictures/);
  });

  test("the whole length, without the words, in the dark theme, a drawing alone, and a picture", async () => {
    const f = file("long.html", page(three, `${colours}@media (prefers-color-scheme:dark){.red{background:#008000}}`)),
      svg = file("mark.svg", `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200"><rect width="300" height="200" fill="#0000d0"/></svg>`),
      name = n => join(dir, `${n}.png`);
    const [long, bare, dark, drawn] = await Promise.all([
      run(f, "--full", "--size", "800x450", "--out", name("long")),
      run(f, "--no-words", "--size", "800x450", "--crop", "0,290,300,90", "--out", name("bare")),
      run(f, "--dark", "--size", "800x450", "--out", name("dark")),
      run(svg, "--out", name("drawn"))
    ]);
    for (const r of [long, bare, dark, drawn]) assert.equal(r.code, 0, r.out);
    assert.deepEqual([png(name("long")).w, png(name("long")).h], [800, 1350]);
    const b = png(name("bare"));
    for (let x = 0; x < 300; x += 3) for (let y = 0; y < 90; y += 3) assert.deepEqual(at(b, x, y), RED);
    assert.deepEqual(at(png(name("dark")), 400, 100), GREEN);
    const d = png(name("drawn"));
    assert.deepEqual([d.w, d.h], [300, 200]);
    assert.deepEqual(at(d, 150, 100), BLUE);
    const again = await run(name("drawn"), "--crop", "0,0,100,50", "--out", name("again"));
    assert.equal(again.code, 0, again.out);
    assert.deepEqual([png(name("again")).w, png(name("again")).h], [100, 50]);
  });

  // Every process whose command names this folder, so other browsers on the computer do not count.
  const alive = folder => execFileSync("ps", ["-axo", "pid=,command="], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\n").filter(l => l.includes(folder) && l.includes("--user-data-dir"));

  const app = (inside, css = "") =>
    page(`<nav></nav><main>${inside}</main>`, `*{box-sizing:border-box}html,body{height:100%;overflow:hidden}body{display:flex}nav{width:200px;background:#222}main{flex:1;height:100vh;overflow:auto;scroll-behavior:smooth}.block{height:700px;margin:20px;background:#008000}#chart{height:300px;margin:20px;background:#d00000}${css}`);

  test("what lies further down in an area that scrolls is brought into sight first", async () => {
    const f = file("app.html", app(`<div class="block"></div><div class="block"></div><div id="chart"></div><div class="block"></div>`)),
      out = join(dir, "app.png"),
      both = join(dir, "app-both.png"),
      [r, b] = await Promise.all([run(f, "--of", "#chart", "--out", out), run(f, "--of", ".block, #chart", "--cols", "1", "--out", both)]);
    assert.equal(r.code, 0, r.out);
    const img = png(out);
    assert.deepEqual([img.w, img.h], [1200, 300]);
    for (const [x, y] of [[5, 5], [600, 150], [1190, 290]]) assert.deepEqual(at(img, x, y), RED);
    assert.doesNotMatch(r.out, /shows only|out of sight/);
    // one after the other, each is where it belongs
    assert.equal(b.code, 0, b.out);
    const sheet = png(both),
      column = Array.from({ length: sheet.h }, (_, y) => String(at(sheet, sheet.w >> 1, y)));
    assert.deepEqual(column.filter((c, y) => [String(RED), String(GREEN)].includes(c) && c !== column[y - 1]), [GREEN, GREEN, RED, GREEN].map(String));
  });

  test("the whole length of an app is all that scrolls inside it", async () => {
    const f = file("whole-app.html", app(`<div class="block"></div><div class="block"></div><div id="chart"></div>`)),
      out = join(dir, "whole-app.png"),
      r = await run(f, "--full", "--out", out);
    assert.equal(r.code, 0, r.out);
    const img = png(out);
    assert.ok(img.h > 1700, `${img.h} px high`);
    assert.deepEqual(at(img, 800, img.h - 60), RED);
  });

  test("what is in sight already stays where a press has put it", async () => {
    const f = file("moved.html", app(`<button onclick="document.querySelector('main').scrollTo({top:30,behavior:'instant'})">x</button><div id="chart"></div><p id="where"></p><div class="block"></div><div class="block"></div>`, "#where{position:fixed;right:0;top:0;width:100px;height:100px;background:#0000d0}")),
      out = join(dir, "moved.png"),
      r = await run(f, "--press", "button", "--of", "#where", "--out", out);
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(at(png(out), 50, 50), BLUE);
  });

  test("what is higher than the area it scrolls in is shown as far as it goes, and the rest is named", async () => {
    const f = file("high.html", app(`<div class="block"></div><table id="long"><tr><td></td></tr></table>`, "#long{display:block;height:2000px;background:#d00000}")),
      out = join(dir, "high.png"),
      r = await run(f, "--of", "#long", "--out", out);
    assert.equal(r.code, 0, r.out);
    const img = png(out);
    assert.equal(img.h, 900);
    for (const y of [4, 450, 890]) assert.deepEqual(at(img, 600, y), RED);
    assert.match(r.out, /“#long” is 2000 px high and only 900 px of it show.*--size 1440x2000/s);
  });

  test("what is moved aside gets no picture of something else", async () => {
    const f = file("aside.html", page(`<div class="frame"><div class="row"><div class="red"></div><div class="green"></div></div></div>`, ".frame{width:600px;height:300px;overflow:hidden}.row{display:flex}.row div{width:600px;height:300px;flex:none}.red{background:#d00000}.green{background:#008000}")),
      out = join(dir, "aside.png"),
      [one, none] = await Promise.all([run(f, "--of", ".row div", "--out", out), run(f, "--of", ".green", "--out", join(dir, "aside2.png"))]);
    assert.equal(one.code, 0, one.out);
    assert.match(one.out, /1 picture/);
    assert.match(one.out, /“\.row div” 2 is out of sight/);
    assert.deepEqual(at(png(out), 300, 150), RED);
    assert.equal(none.code, 2, none.out);
    assert.match(none.out, /“\.green” is out of sight.*--press/s);
  });

  test("a page too long for one picture says where it was cut, and any part of a page can be had", async () => {
    const f = file("very-long.html", page(Array.from({ length: 20 }, (_, i) => `<div style="height:1000px;background:${i < 12 ? "#008000" : "#d00000"}"></div>`).join(""))),
      [all, rest, below] = [1, 2, 3].map(n => join(dir, `long${n}.png`)),
      [a, b, c] = await Promise.all([
        run(f, "--full", "--size", "390x844", "--out", all),
        run(f, "--crop", "0,12000,390,8000", "--size", "390x844", "--out", rest),
        run(f, "--crop", "0,11900,200,200", "--size", "390x844", "--out", below)
      ]);
    assert.equal(a.code, 0, a.out);
    assert.match(a.out, /20000 px.*first 12000.*--crop 0,12000,390,8000/s);
    assert.equal(b.code, 0, b.out);
    assert.deepEqual(at(png(rest), 20, 20), RED);
    assert.doesNotMatch(b.out, /first 12000/);
    assert.equal(c.code, 0, c.out);
    assert.deepEqual([at(png(below), 50, 50), at(png(below), 50, 150)], [GREEN, RED]);
  });

  test("pages of a PDF that could not be drawn are named, and a page that is asked for keeps its number", { skip: process.platform === "win32" }, async () => {
    // Stands in for poppler on a busy computer, where the time is over while it writes page 9.
    const bin = join(dir, "poppler"),
      book = file("book.pdf", "%PDF-1.4");
    mkdirSync(bin);
    writeFileSync(join(bin, "red.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAFUAAABuAQMAAABshs13AAAABlBMVEXQAAD///+354PyAAAAFElEQVR42mNgGAWjYBSMglGADwAABSgAAYo4vkYAAAAASUVORK5CYII=", "base64"));
    writeFileSync(join(bin, "pdfinfo"), "#!/bin/sh\necho 'Pages:           12'\n", { mode: 0o755 });
    writeFileSync(join(bin, "pdftoppm"), `#!/bin/sh
      i=1 end=12
      for a; do case "$last" in -f) i=$a;; -l) end=$a;; esac; last=$a; done
      echo "$i-$end" >> "$LOG"
      while [ "$i" -le "$end" ]; do
        to=$last-$(printf %02d "$i").png
        if [ "$i" -ge 9 ]; then head -c 60 "${bin}/red.png" > "$to"; kill $$; fi
        cp "${bin}/red.png" "$to"
        i=$((i+1))
      done`, { mode: 0o755 });
    const pdf = (...more) => {
        const LOG = join(bin, `drawn${more.join("")}.log`),
          env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, LOG };
        return new Promise(ok =>
          execFile(process.execPath, [script, book, "--out", join(bin, "x.png"), ...more], { env }, (e, out, err) =>
            ok({ code: e ? e.code : 0, out: out + err, drawn: existsSync(LOG) ? readFileSync(LOG, "utf8").trim().split("\n") : [] })
          )
        );
      },
      [whole, some, part, late, beyond] = await Promise.all([pdf(), pdf("--only", "2,5-7"), pdf("--only", "3,10"), pdf("--only", "10-11"), pdf("--only", "40")]);
    assert.deepEqual([whole, some, part, late, beyond].map(r => r.code), [0, 0, 0, 2, 2], late.out + beyond.out);
    assert.match(whole.out, /: 8 pictures/); // and not the half of page 9
    assert.match(whole.out, /4 of the 12 pages of .*book\.pdf could not be drawn: 9 to 12\. --only 9-12 /);
    assert.match(some.out, /: 4 pictures/);
    assert.doesNotMatch(some.out, /could not|full/);
    assert.deepEqual(some.drawn, ["2-2", "5-7"]);
    assert.match(part.out, /: 1 picture,/);
    assert.match(part.out, /1 of the 12 pages of .*book\.pdf could not be drawn: 10\. --only 10 /);
    assert.match(late.out, /Pages 10 to 11 of book\.pdf could not be drawn/);
    assert.match(beyond.out, /--only 40 leaves nothing: .*book\.pdf has 12 pages/);
  });

  test("what does not fit on the sheet any more is named", async () => {
    const f = file("many.html", page(Array.from({ length: 9 }, () => `<section class="red"></section>`).join(""), "section{width:800px;height:900px}.red{background:#d00000}")),
      out = join(dir, "many.png"),
      strip = file("strip.html", page(`<div class="red"></div><div class="red"></div>`, "div{width:100px;height:4000px;margin:4px}.red{background:#d00000}")),
      [r, few, long] = await Promise.all([
        run(f, "--of", "section", "--cols", "1", "--only", "2-6", "--out", out),
        run(f, "--of", "section", "--cols", "1", "--only", "2-4", "--out", join(dir, "few.png")),
        run(strip, "--of", "div", "--cols", "1", "--zoom", "8", "--out", join(dir, "strip.png")) // the first alone is longer than the sheet
      ]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /: 3 pictures/);
    assert.match(r.out, /the sheet is full after 3 of the 5 pictures\. --only 5-6 shows the others/);
    const img = png(out);
    assert.deepEqual(at(img, 800, img.h - 40), RED, "the last one is whole");
    assert.match(few.out, /: 3 pictures/);
    assert.doesNotMatch(few.out, /sheet is full/);
    assert.equal(png(join(dir, "few.png")).h, img.h);
    assert.match(long.out, /: 1 picture, 1600 x 6000 px/);
    assert.match(long.out, /--only 2 shows the others/);
  });

  test("a run that fails says that the picture is still the one from before", async () => {
    const f = file("kept.html", page(three, colours)),
      out = join(dir, "kept.png");
    writeFileSync(out, "from before");
    const r = await run(f, "--crop", "0,9000,50,50", "--out", out);
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /lies outside the page/);
    assert.match(r.out, /kept\.png is still the picture from before/);
    assert.equal(readFileSync(out, "utf8"), "from before");
  });

  test("no browser is left running when its script is stopped, gently or not", { skip: process.platform === "win32" }, async () => {
    const f = file("slow.html", page(three, colours));
    for (const how of ["SIGHUP", "SIGKILL"]) {
      const away = mkdtempSync(join(dir, "stopped-")),
        env = { ...process.env, TMPDIR: away },
        child = spawn(process.execPath, [script, f, "--press", "body ; wait 40", "--out", join(dir, "never.jpg")], { env, stdio: "ignore" });
      for (let i = 0; i < 300 && !alive(away).length; i++) await new Promise(r => setTimeout(r, 100));
      await new Promise(r => setTimeout(r, 1500));
      assert.ok(alive(away).length, `${how}: it never opened`);
      child.kill(how);
      await new Promise(r => child.once("exit", r));
      if (how === "SIGKILL") {
        // nothing can be done at that moment, so the next run closes what was left
        assert.ok(alive(away).length);
        execFileSync(process.execPath, [script, f, "--out", join(dir, "next.jpg")], { env, stdio: "ignore" });
      }
      // the helpers of a browser that was killed go by themselves, on a busy computer some seconds later
      for (let i = 0; i < 150 && alive(away).length; i++) await new Promise(r => setTimeout(r, 100));
      assert.deepEqual(alive(away), [], how);
      assert.deepEqual(readdirSync(away).filter(n => n.startsWith("bespoke-chrome-")), [], how);
    }
  });

  test("CHROME_PATH may be the application, and one that cannot be started is named", { skip: process.platform !== "darwin" }, async () => {
    const f = file("elsewhere.html", page(three, colours)),
      bundle = findChrome().replace(/\/Contents\/MacOS\/.*$/, ""),
      go = path => new Promise(ok => execFile(process.execPath, [script, f, "--out", join(dir, "elsewhere.png")], { env: { ...process.env, CHROME_PATH: path }, encoding: "utf8" }, (e, out, err) => ok({ code: e ? e.code : 0, out: out + err })));
    assert.match(bundle, /\.app$/);
    const good = await go(bundle);
    assert.equal(good.code, 0, good.out);
    const bad = await go(dir);
    assert.equal(bad.code, 2, bad.out);
    assert.match(bad.out, /could not be started|did not start/);
    assert.doesNotMatch(bad.out, /\n\s+at /); // no trace of the code
  });

  test("it says what went wrong", async () => {
    const f = file("broken.html", page(`<p>Words</p><script>nowhere.at.all()</script>`));
    const [bad, none, help, missing] = await Promise.all([
      run(f, "--out", join(dir, "broken.jpg")),
      run(f, "--of", ".nothing", "--out", join(dir, "none.jpg")),
      run("--help"),
      run(join(dir, "not-there.html"), "--out", join(dir, "x.jpg"))
    ]);
    assert.equal(bad.code, 0, bad.out);
    assert.match(bad.out, /nowhere is not defined/);
    const jpg = readFileSync(join(dir, "broken.jpg"));
    assert.deepEqual([jpg[0], jpg[1]], [0xff, 0xd8]);
    assert.equal(none.code, 2);
    assert.match(none.out, /nothing matches “\.nothing”/);
    assert.equal(help.code, 0);
    assert.match(help.out, /--of SELECTOR/);
    assert.equal(missing.code, 2);
    assert.match(missing.out, /Nothing at/);
  });
});
