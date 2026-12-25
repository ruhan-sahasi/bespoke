// The PowerPoint file: words stay words, tables stay tables, notes come along, and the XML is what PowerPoint expects.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "../skills/bespoke/scripts/lib/chrome.mjs";
import { contrast, decodePng, parseHex } from "../skills/bespoke/scripts/lib/pixels.mjs";
import { open } from "../skills/bespoke/scripts/lib/sources.mjs";
import { tmp } from "./tmp.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../skills/bespoke/scripts"),
  JSZip = createRequire(import.meta.url)(join(root, "vendor/jszip.cjs"));

const css = "html,body{margin:0}section{width:1920px;height:1080px;position:relative;overflow:hidden;background:#fff;font:36px/1.3 'Rockwell','Georgia',serif;color:#112}h2{font-size:80px;margin:0;position:absolute;left:120px;top:90px;width:1300px}aside{display:none}";
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Ferry fares</title><style>${css}
.box{position:absolute;left:120px;top:400px;width:600px;height:220px;background:#f2b434;border-radius:20px;display:flex;align-items:center;justify-content:center;text-align:center}
.tilt{position:absolute;left:1400px;top:500px;transform:rotate(-12deg);background:#123;color:#fff;padding:20px 40px}
table{position:absolute;left:120px;top:300px;border-collapse:collapse;font-size:34px}td,th{padding:14px 40px 14px 0;border-bottom:2px solid #112;text-align:left}td:last-child{text-align:right}</style>
<section><h2>A winter fare costs <em>less than</em> a coffee</h2><div class="box"><p>Return, one adult<br>£2.40</p></div><div class="tilt">Until March</div><aside>Say the price out loud first.</aside></section>
<section><h2>Three routes make the money</h2><table><tr><th>Route</th><th>Trips</th></tr><tr><td>Harbour to island</td><td>1,204</td></tr><tr><td>Island to point</td><td>310</td></tr></table></section>
<section><h2>The crossing takes eleven minutes</h2><svg style="position:absolute;left:120px;top:320px" width="900" height="500" viewBox="0 0 90 50"><path d="M5 40Q45 0 85 40" stroke="#112" fill="none" stroke-width="2"/></svg><ul style="position:absolute;left:1100px;top:340px;width:600px"><li>Leaves on the hour</li><li>Turns at the buoy</li></ul></section>`;

let zip, said, xml, names;

before(async () => {
  const dir = tmp("pptx"),
    src = join(dir, "slides.html"),
    out = join(dir, "deck.pptx");
  writeFileSync(src, html);
  const r = spawnSync(process.execPath, [join(root, "to-pptx.mjs"), src, out], { encoding: "utf8" });
  said = r.stdout + r.stderr;
  assert.equal(r.status, 0, said);
  zip = await JSZip.loadAsync(readFileSync(out));
  names = Object.keys(zip.files);
  xml = await Promise.all([1, 2, 3].map(i => zip.file(`ppt/slides/slide${i}.xml`).async("string")));
});

// The words of a slide, one text for each paragraph that has any.
const plain = x =>
  [...x.matchAll(/<a:p>(.*?)<\/a:p>/gs)]
    .map(p => [...p[1].matchAll(/<a:t>([^<]*)<\/a:t>|<a:br\b/g)].map(t => t[1] ?? " ").join(""))
    .filter(Boolean); // a wrapped title keeps its line break

test("one slide for each section", () =>
  assert.equal(names.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length, 3)
);

test("titles are live text in one box", () => {
  assert.ok(plain(xml[0]).some(t => t === "A winter fare costs less than a coffee"), plain(xml[0]).join(" | "));
  assert.match(xml[0], /i="1"/);
});

test("words in a shape are inside that shape", () => {
  const shape = [...xml[0].matchAll(/<p:sp>.*?<\/p:sp>/gs)].map(m => m[0]).find(s => /roundRect/.test(s));
  assert.ok(shape, "the rounded box is a shape");
  assert.match(shape, /Return, one adult/);
  assert.match(shape, /£2\.40/);
  assert.match(shape, /F2B434/i);
});

test("turned labels stay turned and editable", () => {
  const s = [...xml[0].matchAll(/<p:sp>.*?<\/p:sp>/gs)].map(m => m[0]).filter(s => /Until March/.test(s));
  assert.equal(s.length, 1);
  assert.match(s[0], /<a:xfrm[^>]*rot="\d+"/);
});

test("notes come along", async () => {
  const n = await Promise.all(
    names.filter(n => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n)).map(n => zip.file(n).async("string"))
  );
  assert.ok(n.some(x => /Say the price out loud first\./.test(x)));
  assert.ok(!/Say the price/.test(xml[0]));
});

test("a table is a table", () => {
  assert.match(xml[1], /<a:tbl>/);
  assert.equal([...xml[1].matchAll(/<a:tr /g)].length, 3);
  assert.match(xml[1], /1,204/);
  assert.match(xml[1], /algn="r"/);
});

test("a drawing is a picture and its neighbours stay words", () => {
  assert.match(xml[2], /<p:pic>/);
  assert.ok(plain(xml[2]).some(t => /Leaves on the hour/.test(t)));
  assert.ok(names.some(n => /^ppt\/media\/.+\.(png|svg)$/.test(n)));
});

test("each paragraph has at most one set of properties", () => {
  for (const x of xml)
    for (const p of x.matchAll(/<a:p>(.*?)<\/a:p>/gs))
      assert.ok((p[1].match(/<a:pPr/g) || []).length <= 1, p[1].slice(0, 200));
});

test("every object has its own number and a name a person can read", () => {
  for (const x of xml) {
    const ids = [...x.matchAll(/<p:cNvPr id="(\d+)" name="([^"]*)"/g)];
    assert.equal(new Set(ids.map(m => m[1])).size, ids.length, "ids repeat");
    assert.ok(ids.slice(1).every(m => m[2] && !/^(Object|undefined)/.test(m[2])), ids.map(m => m[2]).join(", "));
  }
});

test("the Office face named in the page is the one in the file", () => {
  assert.match(xml[0], /typeface="Rockwell"/);
  assert.match(said, /3 slides/);
});

// A second deck, of the things that used to go wrong. Courier New has letters of one width, so its lines can be counted.
const hard = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Harbour &amp; tides</title><meta name="author" content="Ada Reyes"><style>${css}
section{background:#10222e;color:#f4ecd8}aside{display:none!important}
.at{position:absolute;left:120px;top:300px;width:900px}table{border-collapse:collapse}td,th{padding:14px 20px;text-align:left}
.mono{position:absolute;left:120px;width:478px;margin:0;font:40px/50px 'Courier New'}
.steps{counter-reset:c}.steps p::before{counter-increment:c;content:counter(c) ". "}
.said::before{content:"Note: "}
kbd{display:inline-block;font:inherit;background:#c0392b;padding:0 30px;margin:0 10px}</style>
<section style="background:#2e8b57"><h2>Cells</h2><table class="at"><tr><td style="padding:0 40px 0 0">a</td><td style="padding:1px 20px">b</td><td style="padding:14px 40px 10px 6px">c</td></tr></table></section>
<section><h2>Words once</h2><ul class="at"><li>Fruit<ul><li>Apple</li><li>Pear</li></ul></li></ul>
<div class="at" style="top:600px">Loose text<p>Para inside</p>tail text</div><p class="at" style="top:900px">Press <kbd>Esc</kbd> now</p>
<div style="position:absolute;left:1400px;top:500px;width:200px;height:200px;font-size:30px;line-height:50px;transform:rotate(180deg)">Upper<p style="margin:0">Middle</p>tail</div></section>
<section><h2>Links</h2><p class="at">See <a href="https://example.com/x?a=1&amp;b=2" style="color:#c0392b;text-decoration:none">the site</a> now.</p>
<a class="at" href="https://example.com/block" style="top:400px;display:block">A block</a><table class="at" style="top:500px"><tr><td><a href="https://example.com/cell">In a cell</a></td></tr></table></section>
<section><h2>Header</h2><table class="at" style="table-layout:fixed;width:900px"><colgroup><col style="width:600px"><col style="width:150px"><col style="width:150px"></colgroup>
<tr><th rowspan="2">Name</th><th colspan="2">Scores</th></tr><tr><th>A</th><th>B</th></tr><tr><td>Ann</td><td>1</td><td>2</td></tr></table></section>
<section><h2>Icon</h2><table class="at"><tr style="background:#ffcc00"><th style="border-bottom:4px solid #aa0000">Head</th><th style="border-bottom:4px solid #aa0000">Tick</th></tr>
<tr><td style="background:#00ccff">Cell</td><td><svg width="30" height="30"><circle cx="15" cy="15" r="12" fill="#fff"/></svg></td></tr></table></section>
<section><h2>Left out</h2><table class="at"><tr><td>Direct words<p>Block words</p></td></tr></table><div class="at steps" style="top:500px"><p>Step one</p></div>
<p class="at" style="top:800px">Icon <span><svg width="60" height="30"><rect width="60" height="30" fill="#fff"/></svg></span> after</p></section>
<section><h2>Gaps</h2><p class="at">One<br><br>Two after blank</p><pre class="at" style="top:600px">first\n\nthird</pre>
<aside><p>Note one.</p><p>Note &amp; two.</p></aside></section>
<section><h2>Lines</h2><p class="mono" style="top:240px">aaaa bbbb cccc ddd e ffff gg</p>
<div class="mono" style="top:420px">aaaa bbbb cccc ddd e bbbb cccc ddd hh<span style="letter-spacing:21px">h</span> jjj</div>
<ul class="mono" style="top:640px;padding:0;list-style-position:outside"><li>aaaa bbbb cccc ddd e ffff gg</li></ul>
<div style="position:absolute;left:900px;top:240px;box-sizing:border-box;width:558px;padding:40px;border-radius:60px;background:#1d3a4d"><p class="mono" style="position:static">aaaa bbbb cccc ddd e ffff gg</p></div>
<ol style="position:absolute;left:900px;top:640px;margin:0;padding:0;font:60px/70px 'Courier New'"><li>one</li><li>two</li></ol>
<div style="position:absolute;left:900px;top:860px;padding:2px 24px;border-radius:40px;background:#1d3a4d;font:40px/50px 'Courier New'">pill</div>
<p class="mono said" style="top:860px;width:420px">aaaa bbbb</p></section>
<section><h2>Breaks</h2><p class="at" style="top:220px;width:1200px"><b style="font-size:120px">2.4</b> million and <b style="font-size:120px">3.1</b> more</p>
<h3 class="mono" style="top:420px">aaaa bbbb cccc ddd <em>eeee ffff</em></h3><h3 class="mono" style="top:560px">one<br>
 two<br>
 three aaaa bbbb cccc</h3>
<ul class="mono" style="top:800px;padding:0;list-style-position:inside"><li>inside</li></ul>
<div style="position:absolute;left:1200px;top:300px;width:300px;height:300px;border-radius:50%;background:#1d3a4d;display:flex;align-items:center;justify-content:center;text-align:center">Round<br>words</div></section>
<section><h2>Odd tables</h2><table class="at" dir="rtl" style="top:240px;width:600px;table-layout:fixed"><tr><td style="width:400px;box-sizing:border-box">one</td><td style="text-align:start">two</td></tr></table>
<table class="at" style="top:400px;width:600px;table-layout:fixed"><tr><td style="width:400px;box-sizing:border-box">seen</td><td style="display:none">hidden</td><td>also</td></tr><tr style="display:none"><td>gone</td></tr></table>
<table class="at" style="top:560px;width:600px;table-layout:fixed"><tr><th>Short</th></tr><tr></tr><tr><td>a</td><td>b</td></tr></table>
<table class="at"></table>
<div class="at steps" data-picture style="top:800px"><p>Drawn with its number</p></div></section>`;

let second, slide;

before(async () => {
  const dir = tmp("pptx"),
    src = join(dir, "hard.html"),
    out = join(dir, "hard.pptx");
  writeFileSync(src, hard);
  const r = spawnSync(process.execPath, [join(root, "to-pptx.mjs"), src, out], { encoding: "utf8" });
  second = { said: r.stdout + r.stderr, zip: await JSZip.loadAsync(readFileSync(out)) };
  second.part = name => second.zip.file(name).async("string");
  slide = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => second.part(`ppt/slides/slide${i}.xml`)));
});

const px = 914400 * 13.333 / 1920; // one pixel of the page, in the file's units

// The text boxes and shapes of a slide, measured in pixels of the page. `room` is the width the words have.
const shapes = x =>
  [...x.matchAll(/<p:sp>.*?<\/p:sp>/gs)].map(([s]) => {
    const n = k => +(s.match(new RegExp(`${k}="(-?\\d+)"`))?.[1] || 0) / px,
      [x, w] = [+s.match(/<a:off x="(-?\d+)"/)[1] / px, +s.match(/<a:ext cx="(\d+)"/)[1] / px],
      adj = +(s.match(/fmla="val (\d+)"/)?.[1] || 0) / 100000,
      h = +s.match(/<a:ext cx="\d+" cy="(\d+)"/)[1] / px,
      corner = /roundRect/.test(s) ? adj * Math.min(w, h) * 0.29289 : 0;
    return {
      xml: s,
      text: plain(s).join(" ¶ "),
      x,
      y: +s.match(/<a:off x="-?\d+" y="(-?\d+)"/)[1] / px,
      w,
      h,
      left: x + n("lIns") + corner,
      room: w - n("lIns") - n("rIns") - 2 * corner - n("marL")
    };
  });

const cells = x => [...x.matchAll(/<a:tc\b.*?<\/a:tc>/gs)].map(m => plain(m[0]).join(" ¶ "));

test("a cell with little or no space above keeps the space at its sides", () => {
  const got = [...slide[0].matchAll(/<a:tcPr marL="(\d+)" marR="(\d+)" marT="(\d+)" marB="(\d+)"/g)].map(m =>
    m.slice(1).map(v => Math.round(v / px))
  );
  assert.deepEqual(got, [[0, 40, 0, 0], [20, 20, 1, 1], [6, 40, 14, 10]]);
});

test("words beside a block, a nested list or a label are written once", () => {
  const all = shapes(slide[1]).map(s => s.text).filter(Boolean);
  assert.deepEqual(all, [
    "Words once", "Fruit", "Apple ¶ Pear", "Loose text", "Para inside", "tail text", "Press Esc now",
    "Upper", "Middle", "tail"
  ]);
  const fruit = shapes(slide[1]).find(s => s.text === "Fruit");
  assert.match(fruit.xml, /<a:buChar/);
});

test("words of something turned lie where they lie on the page", () => {
  const top = t => shapes(slide[1]).find(s => s.text === t).y;
  // Turned half round, the first of its lines is the lowest: from 150 to 200 in a box that starts at 500.
  assert.ok(Math.abs(top("Upper") - 650) < 2, `Upper at ${top("Upper")}`);
  assert.ok(Math.abs(top("tail") - 550) < 2, `tail at ${top("tail")}`);
});

test("a label in a sentence keeps its box, behind its word", () => {
  const list = shapes(slide[1]),
    box = list.findIndex(s => /C0392B/.test(s.xml)),
    words = list.findIndex(s => /Esc/.test(s.text));
  assert.ok(box >= 0 && box < words, `box ${box}, words ${words}`);
  // The words around it leave the room the box takes: 40 pixels on each side, in hundredths of a point.
  const gaps = [...list[words].xml.matchAll(/ spc="(\d+)"/g)].map(m => Math.round(m[1] / 50));
  assert.deepEqual(gaps, [40, 40]);
});

test("links work, and look as they did", async () => {
  const rels = await second.part("ppt/slides/_rels/slide3.xml.rels");
  for (const [words, url] of [["the site", "x?a=1&amp;b=2"], ["A block", "block"], ["In a cell", "cell"]]) {
    const run = [...slide[2].matchAll(/<a:r>.*?<\/a:r>/gs)].map(m => m[0]).find(r => r.includes(`<a:t>${words}<`)),
      id = run.match(/<a:hlinkClick r:id="(\w+)"/)?.[1];
    assert.ok(id, `"${words}" has no link`);
    assert.ok(rels.includes(`Id="${id}"`) && rels.includes(`Target="https://example.com/${url}"`), rels);
    if (words === "the site") {
      assert.match(run, /C0392B/);
      assert.doesNotMatch(run, /u="sng"/);
    }
  }
});

test("columns keep their widths under a header of two rows", () => {
  const got = [...slide[3].matchAll(/<a:gridCol w="(\d+)"/g)].map(m => Math.round(m[1] / px));
  assert.deepEqual(got, [600, 150, 150]);
  assert.doesNotMatch(second.said, /mismatch/);
});

test("a table with an icon in it keeps its fills and lines, and the person is told", () => {
  for (const c of ["FFCC00", "AA0000", "00CCFF"]) assert.ok(slide[4].includes(c), `${c} is gone`);
  assert.match(slide[4], /<p:pic>/);
  assert.deepEqual(shapes(slide[4]).map(s => s.text).filter(Boolean), ["Icon", "Head", "Tick", "Cell"]);
  assert.match(second.said, /slide 5.*table/i);
});

test("a cell keeps its own words beside a block", () =>
  assert.deepEqual(cells(slide[5]), ["Direct words Block words"])
);

test("numbers counted by the page come along", () => {
  assert.ok(shapes(slide[5]).some(s => s.text === "1. Step one"), plain(slide[5]).join(" | "));
  assert.doesNotMatch(second.said, /counter/i);
});

test("an icon inside a sentence goes along, with room for it", () => {
  assert.equal([...slide[5].matchAll(/<p:pic>/g)].length, 1);
  const s = shapes(slide[5]).find(s => /^Icon/.test(s.text));
  assert.equal(s.text, "Icon  after");
  assert.deepEqual([...s.xml.matchAll(/ spc="(\d+)"/g)].map(m => Math.round(m[1] / 50)), [60]);
});

test("empty lines stay", () => {
  const breaks = shapes(slide[6]).map(s => (s.xml.match(/<a:br\/>/g) || []).length);
  assert.deepEqual(breaks, [0, 2, 2]);
});

test("notes have a paragraph for each paragraph", async () =>
  assert.deepEqual(plain(await second.part("ppt/notesSlides/notesSlide7.xml")).slice(0, 2), ["Note one.", "Note &amp; two."])
);

test("a paragraph breaks its lines where the page did", () => {
  const [, loose, tight, list, card] = shapes(slide[7]);
  // The widest line has 18 letters of 24 pixels, and the next word is so short that 20 would nearly have fitted.
  for (const [name, s] of Object.entries({ loose, list, card })) {
    assert.doesNotMatch(s.xml, /<a:br\/>/, name);
    assert.ok(s.room > 18 * 24 + 2 && s.room < 20 * 24 - 1, `${name}: room for ${(s.room / 24).toFixed(2)} letters`);
  }
  assert.ok(Math.abs(list.left + 30 - 120) < 1, `the words of a list start at ${list.left + 30}, not 120`);
  // Here one line is as wide as another would be with one more word: no width is safe, so the breaks are written down.
  assert.match(tight.xml, /<a:br\/>/);
  assert.match(tight.xml, /name="aaaa bbbb cccc ddd e /);
});

// The lines of a text box, as far as line breaks were written into it.
const broken = s => s.xml.split("<a:br/>").map(t => plain(`<a:p>${t}</a:p>`).join("").trim());

test("small words after a large figure stay on its line", () => {
  const s = shapes(slide[8]).find(s => /million/.test(s.text));
  assert.deepEqual(broken(s), ["2.4 million and 3.1 more"]);
});

test("large words inside a small paragraph keep the room between their lines", async () => {
  const d = await deck(
      "tall",
      `p{position:absolute;left:100px;width:600px;margin:0;font:40px/1.1 Arial}b{font-size:80px;line-height:1}i{font-size:28px;line-height:60px;vertical-align:14px}`,
      `<section><h2>Two answers</h2><p style="top:200px"><b>Can we start on Monday January 11?</b></p>
      <p style="top:600px"><b>Who?</b> Somebody who knows the till and the regulars by name, every day from seven on.</p>
      <p style="top:850px"><i>6</i> The senate can only decide when fifteen of its seats are filled.</p></section>`
    ),
    // in pixels of the page
    apart = words => [...d.slide[0].matchAll(/<p:sp>.*?<\/p:sp>/gs)].map(m => m[0]).find(s => plain(s).join().includes(words)).match(/<a:spcPts val="(\d+)"/)[1] / 50;
  assert.ok(Math.abs(apart("Can we start") - 80) < 1, `${apart("Can we start")} px from line to line, 80 on the page`);
  assert.ok(apart("Who?") > 44 && apart("Who?") < 65, `${apart("Who?")} px, though only the first line has a large word`);
  assert.ok(Math.abs(apart("The senate can") - 44) < 1, `${apart("The senate can")} px, though the raised number pushes nothing apart`);
});

test("a break stays where the look of the words changes, and never falls inside a word", () => {
  const [, , mixed, long] = shapes(slide[8]);
  assert.deepEqual(broken(mixed), ["aaaa bbbb cccc ddd", "eeee ffff"]);
  assert.match(mixed.xml, /ddd<\/a:t>/); // a space left at the end would move a centred line
  assert.deepEqual(broken(long), ["one", "two", "three aaaa bbbb", "cccc"]);
});

test("a list with its marks inside keeps them inside", () => {
  const s = shapes(slide[8]).find(s => s.text === "inside");
  assert.ok(Math.abs(s.left - 120) < 1, `the marks start at ${s.left}, not 120`);
});

test("words with a line break in a centred shape are inside that shape", () => {
  const s = shapes(slide[8]).find(s => /Round/.test(s.text));
  assert.equal(s.text, "Round words");
  assert.match(s.xml, /prst="ellipse"/);
});

test("every column of a table has a width, whatever the table leaves out", () => {
  const tables = [...slide[9].matchAll(/<a:tbl>.*?<\/a:tbl>/gs)].map(m => m[0]),
    widths = tables.map(t => [...t.matchAll(/<a:gridCol w="([^"]*)"/g)].map(m => Math.round(m[1] / px)));
  assert.deepEqual(widths, [[400, 200], [400, 200], [300, 300]]);
  assert.deepEqual(tables.map(cells), [["one", "two"], ["seen", "also"], ["Short", "", "", "", "a", "b"]]);
  assert.doesNotMatch(second.said, /mismatch/);
});

test("large numbers of a list stand clear of its words", () => {
  const s = shapes(slide[7]).find(s => /one/.test(s.text)),
    hang = +s.xml.match(/marL="(\d+)"/)[1] / px;
  assert.ok(hang > 2 * 0.6 * 60, `${hang} pixels for "1." at 60`);
  assert.ok(Math.abs(s.left + hang - 900) < 1, `the words start at ${s.left + hang}, not 900`);
});

test("words stay in the middle of a shape with round ends", () =>
  assert.match(shapes(slide[7]).find(s => s.text === "pill").xml, /anchor="ctr"/)
);

test("words made by the style sheet are measured once", () => {
  const s = shapes(slide[7]).at(-1);
  assert.equal(s.text, "Note: aaaa bbbb");
  assert.match(s.xml, /wrap="none"/);
});

test("the file carries the deck's name and author, not the library's", async () => {
  const core = await second.part("docProps/core.xml"),
    first = await zip.file("docProps/core.xml").async("string");
  assert.match(core, /<dc:title>Harbour &amp; tides</);
  assert.match(core, /<dc:creator>Ada Reyes</);
  assert.match(first, /<dc:title>Ferry fares<.*<dc:creator><\/dc:creator>/s);
  for (const x of [core, first, await second.part("docProps/app.xml")]) assert.doesNotMatch(x, /PptxGenJS/);
});

test("the theme has the deck's typefaces and colours", async () => {
  const of = async z => {
    const x = await z.file("ppt/theme/theme1.xml").async("string"),
      c = Object.fromEntries(
        ["dk1", "lt1", "dk2", "lt2", ...[1, 2, 3, 4, 5, 6].map(i => `accent${i}`)].map(k => [
          k, x.match(new RegExp(`<a:${k}><a:srgbClr val="([0-9A-F]{6})"/></a:${k}>`))?.[1]
        ])
      );
    return { x, c };
  };
  const light = await of(zip),
    dark = await of(second.zip);
  assert.match(light.x, /<a:majorFont><a:latin typeface="Rockwell"\/>/);
  assert.match(light.x, /<a:minorFont><a:latin typeface="Rockwell"\/>/);
  assert.equal(light.c.lt1, "FFFFFF");
  assert.equal(light.c.dk1, "111122");
  assert.equal(light.c.accent1, "F2B434");
  assert.equal(dark.c.dk1, "10222E");
  assert.equal(dark.c.lt1, "F4ECD8");
  for (const h of ["C0392B", "FFCC00", "00CCFF", "AA0000", "2E8B57"])
    assert.ok(Object.values(dark.c).includes(h), `${h} is not in ${JSON.stringify(dark.c)}`);
  for (const { c } of [light, dark]) assert.equal(new Set(Object.values(c)).size, 10, JSON.stringify(c));

  // On a dark deck new words have to be light.
  assert.match(await second.part("ppt/slideMasters/slideMaster1.xml"), /<p:clrMap bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2"/);
  assert.match(await zip.file("ppt/slideMasters/slideMaster1.xml").async("string"), /<p:clrMap bg1="lt1" tx1="dk1"/);
});

test("on a Mac it says which previews not to trust", { skip: process.platform !== "darwin" }, () => {
  assert.equal(said.match(/Finder and Mail previews can put pictures on the wrong slide/g)?.length, 1);
});

// A third deck, of what the browser does on its own: words and lines from the style sheet, marks of lists, its order of
// painting, parts that reach over their box or are cut off by a frame.
const alone = `<!doctype html><html lang="en" class="deck"><meta charset="utf-8"><title>Eight boats</title><style>${css}
html.deck{background:#000!important}
.at{position:absolute}ol,ul,h3,p,blockquote{margin:0;padding:0}table{border-collapse:collapse}td,th{padding:10px 20px;text-align:left}
.band::before{content:"";position:absolute;left:0;top:0;width:24px;height:1080px;background:#1b7f5c}
.bars{position:absolute;left:100px;top:300px;height:500px;display:flex;align-items:flex-end}
.bars::before{content:"";position:absolute;left:0;bottom:0;width:100%;height:6px;background:#000}
.bars div{width:200px;background:#9fb3c8}.bars div:nth-child(3){background:#c0392b}
.stack::before{content:"";display:block;width:120px;height:12px;background:#f2b434}.stack>:first-child{font-size:80px}
.ends{list-style:none}.ends::after{content:"";display:block;height:4px;background:#f2b434}.ends>:last-child{color:#c0392b}
.rows tr{border-bottom:6px solid #1b7f5c}.pill{display:inline-block;background:#c0392b;color:#fff;padding:4px 20px}.load{height:24px;width:84%;background:#e67e22}
.lined tr{border-bottom:2px solid #14213d}.lined thead{border-bottom:8px solid #f2b434}
.framed{border:solid #c0392b;border-width:10px 0}.split td:first-child{border-right:4px dashed #1b7f5c}
.paren li::marker{content:"(" counter(list-item) ") ";color:#c0392b}
blockquote::before{content:open-quote}blockquote::after{content:close-quote}.time::before{content:attr(data-n)}
.count{counter-reset:k}.count p::before{counter-increment:k;content:"Step " counter(k, decimal-leading-zero) ": "}
.rise{animation:rise .8s 1.2s both}@keyframes rise{from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:none}}</style>
<section class="band"><div class="bars"><div style="height:30%">2023</div><div style="height:45%">2024</div><div style="height:92%">2025</div></div>
<div class="at stack" style="left:1000px;top:300px"><p>1,204</p><p>fares</p></div><ul class="at ends" style="left:1000px;top:600px"><li>Monday</li><li>Sunday</li></ul></section>
<section><div data-picture aria-label="parts"><svg class="at" style="left:100px;top:300px" width="600" height="400"><rect width="600" height="400" fill="#9fb3c8"/></svg><p class="at" style="left:560px;top:320px;width:300px;background:#f2b434">The old boat</p></div>
<svg class="at" aria-label="over" style="left:1000px;top:400px;overflow:visible" width="300" height="200"><path d="M-80 100H500" stroke="#c0392b" stroke-width="20"/></svg>
<div class="at" data-picture aria-label="boxed" style="left:1000px;top:800px;width:300px;height:100px;background:#9fb3c8"></div>
<svg class="at" aria-label="inside" style="left:1500px;top:800px" width="200" height="100"><path d="M-80 50H500" stroke="#c0392b" stroke-width="20"/></svg>
<svg class="at" width="0" height="0"><defs><path id="unused" d="M0 0H9"/></defs></svg></section>
<section><h2>Nothing</h2><div data-picture></div></section>
<section><table class="at rows" style="left:100px;top:300px"><tr><td>Harbour</td><td><span class="pill">Late</span></td><td style="width:400px"><div class="load"></div></td></tr>
<tr><td>Point</td><td>On time</td><td></td></tr></table></section>
<section><table class="at lined" style="left:100px;top:100px;width:800px"><caption>Fares</caption><thead><tr><th>Route</th><th>Sold</th></tr></thead>
<tbody><tr><td>Harbour</td><td>1,204</td></tr><tr><td>Point <span style="background:#ffe08a">late</span></td><td>310</td></tr></tbody></table>
<table class="at framed" style="left:1000px;top:100px;width:800px"><tr style="background:rgba(0,0,0,.05)"><td>Harbour</td></tr><tr><td>Point</td></tr></table>
<table class="at split" style="left:1000px;top:500px;width:800px"><tr><td>Harbour</td><td>1,204</td></tr></table></section>
<section><svg class="at" aria-label="first" style="left:100px;top:300px" width="600" height="300"><defs>
<marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#1b7f5c"/></marker>
<clipPath id="round"><circle cx="150" cy="150" r="140"/></clipPath><mask id="half"><rect width="900" height="150" fill="#fff"/></mask>
<pattern id="lines" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="6" height="12" fill="#14213d"/></pattern>
<symbol id="boat" viewBox="0 0 10 10"><path d="M0 0H10V10H0Z" fill="#e67e22"/></symbol></defs><path d="M20 150H500" stroke="#c0392b" stroke-width="12" marker-end="url(#tip)"/><g id="tag"><rect width="80" height="80" fill="#1b7f5c"/></g></svg></section>
<section><svg class="at" aria-label="behind" style="left:100px;top:300px" width="1000" height="300"><rect width="1000" height="300" fill="#9fb3c8"/></svg>
<svg class="at" aria-label="again" style="left:100px;top:300px" width="1000" height="300"><rect width="300" height="300" fill="#c0392b" clip-path="url(#round)"/><path d="M320 150H560" stroke="#c0392b" stroke-width="12" marker-end="url(#tip)"/>
<rect x="620" width="200" height="300" fill="url(#lines)"/><rect x="840" width="40" height="300" fill="#f2b434" mask="url(#half)"/><use href="#boat" x="900" y="0" width="80" height="80"/><use href="#tag" x="900" y="100"/></svg></section>
<section><h2 style="color:#fff">Eight boats</h2><svg aria-label="sea" width="1920" height="1080" style="display:block"><rect width="1920" height="1080" fill="#14213d"/></svg>
<div class="at" style="left:100px;top:400px;z-index:1;width:300px;height:200px;background:#9fb3c8"><div class="at" style="left:20px;top:20px;z-index:5;width:260px;height:100px;background:#1b7f5c"></div></div>
<div class="at" style="left:200px;top:440px;z-index:2;width:300px;height:200px;background:#f2b434"></div>
<h3 class="at" style="left:700px;top:400px;z-index:0">Marked<span class="at" style="z-index:-1;left:0;top:20px;width:100%;height:30px;background:#c0392b"></span></h3>
<div class="at" style="left:1000px;top:400px;width:300px;height:200px;background:#2e8b57"></div><p class="at" style="left:1020px;top:420px;color:#fff">Over the green</p>
<div class="at" style="left:1400px;top:400px;width:400px"><p style="background:#e6dcc0">Upper words</p><p style="background:#cfc6ac;margin-top:-20px">Lower words</p></div></section>
<section><ol class="at" style="left:180px;top:100px;width:700px"><li><h3>Cast off</h3><p>Bow line first.</p></li><li><h3>Swing</h3><p>Hold the stern in.</p></li></ol>
<ol class="at" type="a" style="left:180px;top:500px;width:700px"><li>Keep the old boat</li><li>Lease one</li></ol>
<ol class="at" start="4" style="left:180px;top:700px;width:700px;list-style:upper-roman"><li>Fourth</li></ol>
<ul class="at" style="left:1100px;top:100px;width:700px;list-style:'→ '"><li>Arrow</li></ul>
<ol class="at" style="left:1100px;top:300px;width:700px;list-style:decimal-leading-zero"><li>Zero</li></ol>
<ul class="at" style="left:1100px;top:500px;width:700px;list-style:none"><li>Bare</li></ul>
<ul class="at" style="left:1100px;top:600px;width:700px;list-style-image:url(&quot;data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Crect width='20' height='20' fill='%23c0392b'/%3E%3C/svg%3E&quot;)"><li>Drawn</li></ul>
<ol class="at paren" style="left:1100px;top:800px;width:700px"><li>Bracket</li></ol></section>
<section><p class="at" style="left:120px;top:100px">He said <q>we never close</q>.</p><blockquote class="at" style="left:120px;top:200px">Eight boats</blockquote>
<div class="at count" style="left:120px;top:300px"><p>go</p><p>stop</p></div><p class="at time" data-n="14 min" style="left:120px;top:500px"></p><p class="at" style="left:200px;top:600px">Typed “by hand”</p>
<table class="at" style="left:120px;top:700px"><tr><td>Takes</td><td><ul><li>rope</li><li>hook</li></ul></td></tr></table></section>
<section><div class="at" style="left:300px;top:300px;width:700px;height:300px;background:#f2b434;transform:rotate(-30deg)"><h3 class="at" style="left:40px;top:40px">Winter ticket</h3><p class="at" style="left:40px;top:200px">One adult</p><div class="at" style="left:500px;top:200px;width:100px;height:40px;background:#c0392b"></div></div>
<div class="at" style="left:1200px;top:300px;width:400px;height:200px;transform:rotate(20deg)"><p class="at" style="left:100px;top:50px;width:200px;transform:rotate(-20deg)">Level again</p></div>
<p class="at" style="left:1200px;top:800px">Eight <b style="visibility:hidden">old</b> boats</p>
<p class="at" style="left:1200px;top:900px">The <span style="border-bottom:6px solid #c0392b">last</span> boat</p></section>
<section style="border:36px solid #c0392b;box-sizing:border-box"><div class="at" style="left:100px;top:100px;width:600px;height:600px;overflow:hidden;background:#14213d"><div class="at" style="left:-60px;top:-260px;font:700 1100px/1 Rockwell;color:#f2b434" aria-label="eight">8</div></div>
<div class="at" style="left:800px;top:100px;width:800px;height:60px;border-radius:30px;overflow:hidden;background:#cfc6ac"><div style="width:62%;height:100%;background:#1b7f5c"></div></div>
<div class="at" style="left:800px;top:300px;width:400px;height:100px;overflow:hidden;background:#9fb3c8"><div style="width:600px;height:40px;background:#2e8b57"></div><p>Fits in it</p></div>
<p class="at" style="left:800px;top:500px;width:1px;height:1px;overflow:hidden">For screen readers</p></section>
<section><p class="at rise" style="left:120px;top:100px">The answer is eight boats.</p><p class="at" style="left:120px;top:300px">The har&#2;bour never closes.</p>
<a href="https://example.com/map?a=1&amp;b=2"><svg class="at" aria-label="map" style="left:120px;top:500px" width="300" height="200"><rect width="300" height="200" fill="#9fb3c8"/></svg></a>
<p class="at" style="left:120px;top:800px">aaaaa bbbbb ccccc ddddd eeeee fffff g🚢🚢🚢 more</p>
<p class="at" style="left:900px;top:100px"><b id="sold">0</b> fares</p><p class="at" style="left:900px;top:300px;opacity:0">Shown after a click</p>
<img class="at" loading="lazy" alt="pear" style="left:900px;top:500px" width="300" height="200" src="pear.png">
<p class="at" style="left:900px;top:800px;color:transparent;-webkit-text-stroke:4px #c0392b">310</p>
<div class="at" style="left:1400px;top:800px;border:solid transparent;border-width:30px 0 30px 50px;border-left-color:#c0392b"></div>
<script>const began = performance.now(), count = () => { const k = Math.min(1, (performance.now() - began) / 4000);
sold.textContent = Math.round(1204 * k); if (k < 1) requestAnimationFrame(count); }; count();</script></section>
<section style="height:1264px"><h2>A slide that grew</h2></section>`;

let third;

before(async () => {
  const dir = tmp("pptx"),
    src = join(dir, "alone.html"),
    out = join(dir, "alone.pptx");
  writeFileSync(src, alone);
  writeFileSync(join(dir, "pear.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR42mOQro8BIgYIBQAZ8gPZOaFxmwAAAABJRU5ErkJggg==", "base64")); // 2 by 2, green
  const r = spawnSync(process.execPath, [join(root, "to-pptx.mjs"), src, out], { encoding: "utf8" }),
    zip = await JSZip.loadAsync(readFileSync(out)),
    part = name => zip.file(name).async("string"),
    slide = await Promise.all(Array.from({ length: 13 }, (_, i) => part(`ppt/slides/slide${i + 1}.xml`)));
  third = { said: r.stdout + r.stderr, zip, part, slide };
});

// The colour a shape is filled with, and everything on a slide from back to front: by its words, else its colour.
const fill = s => s.xml.match(/<\/a:prstGeom><a:solidFill><a:srgbClr val="(\w+)"/)?.[1];
const order = x =>
  [...x.matchAll(/<p:(sp|pic|graphicFrame)>.*?<\/p:\1>/gs)].map(
    ([o, tag]) => plain(o).join(" ¶ ") || (tag === "pic" ? o.match(/descr="([^"]*)"/)[1] : fill({ xml: o }))
  );

// The pictures of a slide of the third deck, or of another: where they lie, and the colour at a point of the page, if
// there is any.
const pictures = async (n, deck = third) => {
  const rels = await deck.part(`ppt/slides/_rels/slide${n}.xml.rels`);
  return Promise.all(
    [...deck.slide[n - 1].matchAll(/<p:pic>.*?<\/p:pic>/gs)].map(async ([o]) => {
      const [x, y, w, h] = o.match(/<a:off x="(-?\d+)" y="(-?\d+)"\/>\s*<a:ext cx="(\d+)" cy="(\d+)"/).slice(1).map(v => v / px),
        file = rels.match(new RegExp(`Id="${o.match(/r:embed="(\w+)"/)[1]}"[^>]*Target="\\.\\./media/([^"]+)"`))[1],
        png = decodePng(await deck.zip.file(`ppt/media/${file}`).async("nodebuffer"));
      const at = (px, py) => {
        const [i, j] = [Math.floor((px - x) / w * png.w), Math.floor((py - y) / h * png.h)],
          k = (j * png.w + i) * png.n;
        if (i < 0 || j < 0 || i >= png.w || j >= png.h || (png.n === 4 && png.data[k + 3] < 128)) return null;
        return png.data.subarray(k, k + 3).toString("hex").toUpperCase();
      };
      return { xml: o, alt: o.match(/descr="([^"]*)"/)[1], x, y, w, h, at };
    })
  );
};

// Whether something lies where it should: from the left, from the top, its width and its height.
const near = (p, want, by, what) => {
  assert.ok(p, `${what} is not there`);
  const got = [p.x, p.y, p.w, p.h];
  assert.ok(want.every((v, i) => Math.abs(got[i] - v) <= by), `${what}: ${got.map(g => g.toFixed(1))}, not ${want}`);
};

test("what the style sheet draws does not change which child is the first, the third or the last", () => {
  const list = shapes(third.slide[0]),
    of = t => list.find(s => s.text.includes(t));
  assert.deepEqual(["2023", "2024", "2025"].map(t => fill(of(t))), ["9FB3C8", "9FB3C8", "C0392B"]);
  assert.deepEqual(["1,204", "fares"].map(t => of(t).xml.match(/ sz="(\d+)"/)[1]), ["4000", "1800"]);
  const days = [...of("Sunday").xml.matchAll(/<a:r>.*?srgbClr val="(\w+)".*?<a:t>(\w+)/gs)].map(m => `${m[2]} ${m[1]}`);
  assert.deepEqual(days, ["Monday 111122", "Sunday C0392B"]);
});

test("lines the style sheet draws stay where they are, those of the slide itself too", () => {
  const list = shapes(third.slide[0]);
  near(list.find(s => fill(s) === "000000"), [100, 794, 600, 6], 1, "the axis");
  near(list.find(s => fill(s) === "1B7F5C"), [0, 0, 24, 1080], 1, "the band");
});

test("a picture holds all that is drawn in its element, wherever it lies", async () => {
  const list = Object.fromEntries((await pictures(2)).map(p => [p.alt, p]));
  near(list.parts, [100, 300, 760, 400], 5, "parts");
  assert.equal(list.parts.at(840, 330), "F2B434");
  assert.equal(list.parts.at(120, 680), "9FB3C8");
  near(list.over, [920, 490, 580, 20], 5, "over");
  assert.equal(list.over.at(1490, 500), "C0392B");

  // What keeps to its box is as large as its box.
  near(list.boxed, [1000, 800, 300, 100], 0.1, "boxed");
  near(list.inside, [1500, 800, 200, 100], 0.1, "inside");
  assert.equal(Object.keys(list).length, 4);
});

test("it says so when there is nothing to take a picture of", () => {
  assert.match(third.said, /slide 3\b.*data-picture/);
  assert.doesNotMatch(third.said, /slides? 2\b.*data-picture/);
});

test("a table with labels or bars in it comes apart, with its lines, and the person is told", () => {
  const list = shapes(third.slide[3]),
    late = list.find(s => s.text === "Late"),
    lines = list.filter(s => fill(s) === "1B7F5C").sort((a, b) => a.y - b.y || a.x - b.x);
  assert.doesNotMatch(third.slide[3], /<a:tbl>/);
  assert.equal(fill(late), "C0392B");
  assert.equal(new Set(lines.map(s => Math.round(s.y))).size, 2, "a line under each of the two rows");
  assert.ok(lines.every(s => Math.abs(s.h - 6) < 0.1), lines.map(s => s.h).join());
  // The bar begins 20 pixels into the third cell, level with the label beside it.
  near(list.find(s => fill(s) === "E67E22"), [lines[2].x + 20, late.y + late.h / 2 - 12, 336, 24], 1, "the bar");
  assert.match(third.said, /slide 4\b.*table/);
});

// The lines around each cell of a table: colour and width in pixels of the page, clockwise from the top.
const ruled = t =>
  [...t.matchAll(/<a:tr .*?<\/a:tr>/gs)].map(([r]) =>
    [...r.matchAll(/<a:tcPr.*?<\/a:tcPr>/gs)].map(([c]) =>
      ["T", "R", "B", "L"].map(k => {
        const l = c.match(new RegExp(`<a:ln${k} w="(\\d+)".*?</a:ln${k}>`, "s")),
          colour = l?.[0].match(/srgbClr val="(\w+)"/)?.[1];
        return colour ? `${colour} ${Math.round(l[1] / px)}` : "";
      })
    )
  );

test("lines of rows, of groups of rows and of the table itself are lines of the cells", () => {
  const [lined, framed, split] = [...third.slide[4].matchAll(/<a:tbl>.*?<\/a:tbl>/gs)].map(m => ruled(m[0])),
    row = (top, bottom) => Array(2).fill([top, "", bottom, ""]);
  assert.deepEqual(lined, [row("", "F2B434 8"), row("F2B434 8", "14213D 2"), row("14213D 2", "14213D 2")]);
  assert.deepEqual(framed, [[["C0392B 10", "", "", ""]], [["", "", "C0392B 10", ""]]]);
  assert.deepEqual(split, [[["", "1B7F5C 4", "", ""], ["", "", "", "1B7F5C 4"]]]);
  assert.deepEqual(
    [...third.slide[4].matchAll(/<a:ln(\w) w="[1-9]\d*".*?<a:prstDash val="(\w+)"/gs)].filter(m => m[2] !== "solid").map(m => m[1]),
    ["R", "L"]
  );
});

test("a table with a marked word stays a table, clear of its caption", () => {
  assert.match(third.slide[4], /<a:highlight><a:srgbClr val="FFE08A"\/>/);
  assert.doesNotMatch(third.said, /slides? [\d, ]*5\b.*table/);
  assert.match(third.slide[4], /<a:srgbClr val="000000"><a:alpha val="5000"\/>/); // the tint of a row is not black
  const caption = shapes(third.slide[4]).find(s => s.text === "Fares"),
    top = third.slide[4].match(/<p:xfrm><a:off x="\d+" y="(\d+)"/)[1] / px;
  assert.ok(caption.y + caption.h < top + 1, `caption to ${caption.y + caption.h}, table from ${top}`);
});

test("a table that runs from right to left stays that way round", () => {
  const tables = [...slide[9].matchAll(/<a:tbl>.*?<\/a:tbl>/gs)].map(m => m[0]);
  assert.deepEqual(tables.map(t => /<a:tblPr rtl="1"\/>/.test(t)), [true, false, false]);
  assert.deepEqual([...tables[0].matchAll(/<a:pPr +rtl="1" +algn="(\w)"/g)].map(m => m[1]), ["l", "r"]); // as it says there
  assert.doesNotMatch(tables[1], /rtl="1"/);
});

test("arrowheads, patterns, clips and masks work in the drawing of another slide", async () => {
  const again = (await pictures(7)).find(p => p.alt === "again");
  assert.equal(again.at(250, 450), "C0392B", "the clipped circle");
  assert.equal(again.at(640, 450), "1B7F5C", "the arrowhead");
  assert.equal(again.at(727, 400), "14213D", "the hatching");
  assert.equal(again.at(960, 350), "F2B434", "the masked bar");
  assert.equal(again.at(1040, 340), "E67E22", "the symbol");
  assert.equal(again.at(1040, 440), "1B7F5C", "the shape that is drawn on the other slide too");
  for (const [x, y] of [[105, 305], [733, 400], [960, 550]]) assert.equal(again.at(x, y), null, `${x}, ${y}`); // others stay out
});

test("things that touch lie on top of one another as the browser paints them, all others as they stand in the page", () =>
  assert.deepEqual(order(third.slide[7]), [
    "sea", "Eight boats", "9FB3C8", "1B7F5C", "F2B434", "C0392B", "Marked", "2E8B57", "Over the green",
    "E6DCC0", "Lower words", "Upper words"
  ])
);

// Each paragraph with the mark in front of it: the kind of number and where it starts, or the sign.
const marked = x =>
  [...x.matchAll(/<a:p>.*?<\/a:p>/gs)].map(([p]) => [
    plain(p).join(""),
    p.match(/<a:buAutoNum type="(\w+)" startAt="(\d+)"/)?.slice(1).join(" ") || p.match(/<a:buChar char="([^"]*)"/)?.[1] || ""
  ]).filter(([t]) => t);

test("a list keeps its kind of number, letter or sign, on the first line of each item", async () => {
  const got = marked(third.slide[8]);
  assert.deepEqual(Object.fromEntries(got), {
    "Cast off": "arabicPeriod 1", "Bow line first.": "", Swing: "arabicPeriod 2", "Hold the stern in.": "",
    "Keep the old boat": "alphaLcPeriod 1", "Lease one": "alphaLcPeriod 2", Fourth: "romanUcPeriod 4", Arrow: "&#x2192;",
    Zero: "", "01.": "", Bare: "", Drawn: "", Bracket: "arabicParenBoth 1"
  });
  const colour = text => shapes(third.slide[8]).find(s => s.text === text).xml.match(/<a:buClr><a:srgbClr val="(\w+)"/)[1];
  assert.deepEqual(["Fourth", "Bracket"].map(colour), ["111122", "C0392B"]);

  // PowerPoint does not count "01." itself, nor does it take a drawing: both stand before their words.
  const list = shapes(third.slide[8]),
    [zero, mark, drawn] = ["Zero", "01.", "Drawn"].map(t => list.find(s => s.text === t)),
    [square] = await pictures(9);
  near(mark, [zero.left - 10 - mark.w, zero.y + 2, mark.w, mark.h], 6, "the counted mark");
  assert.equal(square.at(square.x + square.w / 2, square.y + square.h / 2), "C0392B");
  near(square, [drawn.left - 27, drawn.y + 17, 20, 20], 8, "the drawn mark");
});

test("words the browser writes itself come along: quotation marks, counted numbers, attributes", () => {
  assert.deepEqual(shapes(third.slide[9]).map(s => s.text), [
    "He said “we never close”.", "“Eight boats”", "Step 01: go ¶ Step 02: stop", "14 min", "Typed “by hand”"
  ]);
  assert.deepEqual(cells(third.slide[9]), ["Takes", "• rope • hook"]);
});

test("all that is on a turned card turns with it", () => {
  const list = shapes(third.slide[10]),
    turn = s => Math.round((s.xml.match(/rot="(\d+)"/)?.[1] || 0) / 60000);
  for (const s of list.slice(0, 4)) assert.equal(turn(s), 330, s.text || fill(s));
  near(list.find(s => fill(s) === "C0392B"), [808.2, 390.6, 100, 40], 0.5, "the red box");
  const level = list.find(s => s.text === "Level again");
  assert.equal(turn(level), 0);
  near(level, [1309.1, 375 - level.h / 2], 1, "a label turned back");
});

test("the border of a slide comes along, behind everything", () => {
  const [frame] = shapes(third.slide[11]);
  assert.match(frame.xml, /<\/a:prstGeom><a:ln w="228600"><a:solidFill><a:srgbClr val="C0392B"/); // a line and no fill
  near(frame, [18, 18, 1884, 1044], 0.5, "the frame");
});

test("what a frame cuts off is cut off in the file", async () => {
  const list = shapes(third.slide[11]),
    pics = await pictures(12),
    eight = pics.find(p => p.alt === "eight"),
    load = pics.find(p => p.at(1000, 166) === "1B7F5C");
  assert.ok(eight, "the figure is no picture");
  assert.ok(eight.x > 135 && eight.y > 135 && eight.x + eight.w < 737 && eight.y + eight.h < 737, "it reaches over its frame");
  assert.match(third.said, /slide 12\b.*cut/i);
  assert.equal(load.at(838, 138), null, "the bar keeps to the round end of its track");
  near(list.find(s => fill(s) === "2E8B57"), [836, 336, 400, 40], 0.5, "a box in a square frame stays a box");
  assert.deepEqual(list.map(s => s.text).filter(Boolean), ["Fits in it"]); // and what cannot be seen is not there
});

test("words that come in with an animation have arrived, and so have numbers that count up", () => {
  const s = shapes(third.slide[12]).find(s => s.text === "The answer is eight boats.");
  assert.ok(s, plain(third.slide[12]).join(" | "));
  assert.ok(Math.abs(s.y - 100) < 1, `at ${s.y}`);
  assert.ok(plain(third.slide[12]).includes("1204 fares"), plain(third.slide[12]).join(" | "));
});

test("a photograph that the browser loads late is there", async () =>
  assert.equal((await pictures(13)).find(p => p.alt === "pear").at(1000, 600), "1B7F5C")
);

test("outlined words keep their outline, and an arrowhead made of borders its shape", async () => {
  const [figure, plain] = ["310", "The harbour never closes."].map(t => shapes(third.slide[12]).find(s => s.text === t).xml),
    head = (await pictures(13)).find(p => p.x > 1390);
  assert.match(figure, /<a:rPr[^>]*><a:ln w="25400"><a:solidFill><a:srgbClr val="C0392B"\/>/);
  assert.doesNotMatch(plain, /<a:ln /);
  assert.ok(head, "the arrowhead is no picture");
  assert.deepEqual([head.at(1410, 830), head.at(1440, 805)], ["C0392B", null]);
});

test("words that cannot be seen on the page are left out, and the person is told", () => {
  assert.doesNotMatch(third.slide[10] + third.slide[12], />old<|after a click/);
  assert.match(third.said, /slides 11, 13,.*cannot be seen/);
  assert.doesNotMatch(said + second.said, /cannot be seen/);
});

test("a border on words in a sentence is left out, and the person is told", () => {
  assert.match(third.said, /On slide 11, .*border.*inline-block/);
  assert.doesNotMatch(said + second.said, /border.*inline-block/); // colour behind words is carried over, and so are labels
});

test("nothing in the file is a character XML cannot hold", async () => {
  assert.ok(plain(third.slide[12]).includes("The harbour never closes."));
  for (const n of Object.keys(third.zip.files).filter(n => /\.(xml|rels)$/.test(n)))
    assert.doesNotMatch(await third.part(n), /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]/, n);
});

test("a picture keeps its link", async () => {
  const [map] = await pictures(13),
    id = map.xml.match(/<a:hlinkClick r:id="(\w+)"/)?.[1];
  assert.ok(id, "no link");
  assert.match(
    await third.part("ppt/slides/_rels/slide13.xml.rels"),
    new RegExp(`Id="${id}"[^>]*Target="https://example\\.com/map\\?a=1&amp;b=2"`)
  );
});

test("a section that is no slide is named, with its size", () => {
  assert.match(third.said, /13 slides/);
  assert.match(third.said, /A slide that grew.*1920 by 1264/);
  assert.doesNotMatch(said + second.said, /1920 by/);
});

test("a slide without a ground of its own stands on the one behind it", async () => {
  const dir = tmp("pptx"),
    src = join(dir, "grounds.html"),
    out = join(dir, "grounds.pptx");
  writeFileSync(src, `<!doctype html><html lang="en" style="background:#0b2545"><meta charset="utf-8"><title>Grounds</title><style>${css}
section{background:none;color:#fff}.red{background:#8d1c1c}.pale{background:rgba(255,255,255,.5)}</style>
<section><h2>On the page</h2></section><div class="red"><section><h2>In a frame</h2></section><section class="pale"><h2>Half seen</h2></section></div>`);
  const r = spawnSync(process.execPath, [join(root, "to-pptx.mjs"), src, out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const file = await JSZip.loadAsync(readFileSync(out)),
    grounds = await Promise.all([1, 2, 3].map(async i => /<p:bg>.*?srgbClr val="(\w+)"/s.exec(await file.file(`ppt/slides/slide${i}.xml`).async("string"))?.[1]));
  assert.deepEqual(grounds, ["0B2545", "8D1C1C", "C68E8E"]);
});

test("a deck that shows one slide at a time does not lose the others without a word", () => {
  const dir = tmp("pptx"),
    src = join(dir, "turns.html");
  writeFileSync(src, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Turns</title><style>${css}
main{position:relative;width:1920px;height:1080px}section{position:absolute;inset:0;display:none}section.on{display:block}</style>
<main><section class="on"><h2>In sight</h2><div style="display:none">A menu</div></section><section><h2>The second one</h2></section></main>`);
  const r = spawnSync(process.execPath, [join(root, "to-pptx.mjs"), src], { encoding: "utf8" });
  assert.match(r.stdout, /1 slides/);
  assert.match(r.stdout, /Left out.*The second one \(hidden\)/);
  assert.doesNotMatch(r.stdout, /In sight|without a title/);
});

// Turns a page into a deck. Gives what the script said, the parts of the file, and its slides.
const convert = async src => {
  const out = src.replace(/\.html$/, ".pptx"),
    r = spawnSync(process.execPath, [join(root, "to-pptx.mjs"), src, out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const zip = await JSZip.loadAsync(readFileSync(out)),
    part = name => zip.file(name).async("string"),
    count = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length,
    slide = await Promise.all(Array.from({ length: count }, (_, i) => part(`ppt/slides/slide${i + 1}.xml`)));
  return { file: out, said: r.stdout + r.stderr, zip, part, slide };
};
const deck = (name, style, body, head = "") => {
  const src = join(tmp("pptx"), `${name}.html`);
  writeFileSync(src, `<!doctype html><html lang="en"><meta charset="utf-8"><title>${name}</title>${head}<style>${css}${style}</style><body>${body}</body></html>`);
  return convert(src);
};
const told = (d, what) => d.said.split("\n").find(l => what.test(l)) || "";

// A drawing to be found again in a picture, by its colour.
const patch = (colour, look = "left:100px;top:600px") =>
  `<svg class="at" aria-label="patch" style="${look}" width="300" height="200"><rect width="300" height="200" fill="${colour}"/></svg>`;
const COLOURS = ["C0392B", "1B7F5C", "14213D"];
const three = COLOURS.map((c, i) => `<section><h2>Part ${i + 1}</h2>${patch(`#${c}`)}<aside>Note ${i + 1}</aside></section>`).join("");
const eachOnItsOwn = async d => {
  assert.deepEqual(d.slide.map(x => shapes(x).map(s => s.text).filter(Boolean)), [["Part 1"], ["Part 2"], ["Part 3"]]);
  for (const [i, c] of COLOURS.entries()) {
    near(shapes(d.slide[i]).find(s => s.text), [120, 90, 1339, 104], 1, `the title of slide ${i + 1}`);
    assert.equal((await pictures(i + 1, d))[0]?.at(250, 700), c, `the drawing on slide ${i + 1}`);
    assert.equal(plain(await d.part(`ppt/notesSlides/notesSlide${i + 1}.xml`))[0], `Note ${i + 1}`);
  }
};

test("slides that scroll through a frame of their own size are slides, with their drawings and notes", async () => {
  const d = await deck("scroll", ".at{position:absolute}main{height:100vh;overflow-y:scroll;scroll-snap-type:y mandatory}", `<main>${three}</main>`);
  await eachOnItsOwn(d);
  assert.doesNotMatch(d.said, /Left out|beside or below/);
});

test("slides side by side in a track are slides, and what the frame says itself is named", async () => {
  const d = await deck(
    "track",
    ".at{position:absolute}body{overflow:hidden}.stage{width:100vw;height:100vh;overflow:hidden;position:relative}.track{display:flex;width:5760px}.track section{flex:none}.by{position:absolute;left:1700px;top:1020px}.track>.off{display:none}",
    `<div class="stage"><div class="track">${three}<section class="off"><h2>For later</h2></section></div><p class="by">Harbour office</p><button class="by">Next</button></div>`
  );
  await eachOnItsOwn(d);
  assert.match(told(d, /Harbour office/), /^Left out.*frame/);
  assert.doesNotMatch(d.said, /Next/);
  assert.match(d.said, /Left out.*For later \(hidden\)/);
});

test("layers as large as their slide stay on it, and so does a strip of pictures that runs off it", async () => {
  const layers = `<section><div class="all" style="background:#fbf6e9"></div><div class="all"><h2>One slide</h2></div>
    <div class="all"><p class="at" style="left:120px;top:400px">First step</p></div><div class="all"><p class="at" style="left:120px;top:500px">Second step</p></div></section>`;
  const one = await deck("layers", ".at,.all{position:absolute}.all{inset:0}p{margin:0}", layers);
  assert.equal(one.slide.length, 1);
  assert.deepEqual(shapes(one.slide[0]).map(s => s.text).filter(Boolean), ["One slide", "First step", "Second step"]);

  const parked = await deck(
    "parked",
    ".at,.all{position:absolute}.all{inset:0}p{margin:0}.strip{position:absolute;left:0;top:300px;display:flex;gap:40px}.strip div{width:1100px;height:619px;background:#9fb3c8}",
    `<section><h2>Side by side</h2><div class="strip"><div></div><div></div><div></div></div></section>
    <section><h2>Step by step</h2><div class="all"><p class="at" style="left:120px;top:400px">Now</p></div><div class="all" style="transform:translateX(100%)"><p class="at" style="left:120px;top:400px">Then</p></div></section>`
  );
  assert.equal(parked.slide.length, 2);
  assert.match(told(parked, /beside or below/), /slide 2\b/); // the parked step is in the file, where nobody sees it
  assert.doesNotMatch(one.said, /Left out|beside or below/);
});

test("slides may be smaller than the frame that they scroll through", async () => {
  const d = await deck("small", "main{height:100vh;overflow:auto}section{width:1280px;height:720px}", `<main><section><h2>First</h2></section><section><h2>Second</h2></section></main>`);
  assert.deepEqual(d.slide.map(x => shapes(x).map(s => s.text)), [["First"], ["Second"]]);
});

test("words pushed off a slide are told, when what holds them cannot be a slide itself", async () => {
  const d = await deck("tall", "main{height:100vh;overflow:auto}section{height:1300px}", `<main><section><h2>First</h2></section><section><h2>Second</h2></section></main>`);
  assert.match(told(d, /beside or below/), /slide 1\b/);
});

// Everything on a slide that says where it lies and how large it is: letters, lines and their distance, borders,
// corners, margins, shadows, columns and rows. The browser draws borders and the lines of a font in whole pixels, and
// some places have a fixed number of pixels to spare, so these may differ by that much.
const measures = x =>
  [...x.matchAll(/ (sz|spc|val|x|y|w|h|cx|cy|[lrtb]Ins|mar[LRTB]|indent|blurRad|dist|fmla)="(?:val )?(-?\d+)"/g)].map(([, k, v]) => ({ k, v: +v }));
const sameSize = (got, want, what) => {
  const [a, b] = [measures(got), measures(want)],
    room = k => (k === "sz" ? 5 : k === "val" ? 60 : /^w$|Ins$/.test(k) ? 6350 : /^c?[xy]$/.test(k) ? 26000 : 0);
  assert.deepEqual(a.map(m => m.k), b.map(m => m.k), what);
  for (const [i, { k, v }] of a.entries())
    assert.ok(Math.abs(v - b[i].v) <= Math.max(room(k), Math.abs(b[i].v) * 0.012), `${what}: ${k} is ${v}, not ${b[i].v}`);
};

// The same part of a slide, with every length `u` times as large.
const part = u => {
  const p = v => `${v * u}px`;
  return `<h3 style="margin:0;font:700 ${p(40)}/${p(48)} Arial;letter-spacing:${p(2)}">Eight boats</h3>
  <p style="margin:0;font:${p(18)}/1.4 Arial;width:${p(300)}">The first boat leaves at ten past six and is there before the baker opens.</p>
  <div style="margin:${p(20)} 0;width:${p(200)};border:${p(3)} solid #c0392b;border-radius:${p(12)};padding:${p(10)} ${p(16)};box-shadow:${p(4)} ${p(6)} ${p(8)} rgba(0,0,0,.4);background:#f2b434;font:${p(20)}/${p(26)} Arial">In a card</div>
  <div style="overflow:hidden;width:${p(300)};height:${p(30)};font:${p(20)}/${p(26)} Arial"><span>Held in a frame, all of it</span></div>
  <ol start="9" style="margin:0;padding-left:${p(40)};font:${p(22)}/${p(30)} Arial"><li>Cast off</li><li>Swing out</li></ol>
  <ol style="margin:0;padding-left:${p(40)};font:${p(22)}/${p(30)} Arial;list-style:decimal-leading-zero"><li>Hold on</li></ol>
  <table style="border-collapse:collapse;font:${p(18)}/${p(24)} Arial"><tr><td style="padding:${p(6)} ${p(14)};border-bottom:${p(2)} solid #112">Route</td><td style="padding:${p(6)} ${p(14)};border-bottom:${p(2)} solid #112">Fares</td></tr></table>
  <p style="margin:0;font:${p(20)}/${p(26)} Arial;-webkit-text-stroke:${p(1)} #c0392b">Outlined</p>`;
};
const grown = look => `<section><div class="at" style="left:100px;top:60px;${look}">`;

test("CSS zoom and scale count for letters, lines, borders, corners, margins and frames", async () => {
  const d = await deck(
    "zoom",
    ".at{position:absolute}",
    `${grown("")}${part(2)}</div></section>${grown("zoom:2;left:50px;top:30px")}${part(1)}</div></section>${grown("scale:2;transform-origin:0 0")}${part(1)}</div></section>
    ${grown("zoom:4;scale:50%;transform-origin:0 0;left:25px;top:15px")}${part(1)}</div></section>`
  );
  assert.equal([...d.slide[0].matchAll(/<p:pic>/g)].length, 0);
  sameSize(d.slide[1], d.slide[0], "with zoom");
  sameSize(d.slide[2], d.slide[0], "with scale");
  sameSize(d.slide[3], d.slide[0], "with both");
});

test("a packed deck of 1280 by 720 gives the file that the page itself gives", async () => {
  const dir = tmp("pptx"),
    [src, packed] = ["small", "packed"].map(n => join(dir, `${n}.html`));
  writeFileSync(src, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Ferry fares</title><style>body{margin:0}section{position:relative;width:1280px;height:720px;overflow:hidden;background:#fbf6e9}.at{position:absolute}</style>
<section><div class="at" style="left:60px;top:40px">${part(1)}</div></section><section><p class="at" style="left:60px;top:40px;font:28px Arial">One line</p></section></html>`);
  const r = spawnSync(process.execPath, [join(root, "pack.mjs"), src, packed], { encoding: "utf8", env: { ...process.env, BESPOKE_HOME: dir } });
  assert.equal(r.status, 0, r.stderr);
  const [plain, zoomed] = [await convert(src), await convert(packed)];
  assert.equal(zoomed.slide.length, 2);
  for (const i of [0, 1]) sameSize(zoomed.slide[i], plain.slide[i], `slide ${i + 1}`);
});

// The rows of all tables on a slide, in pixels of the page: how high each one is, and what its cells need. PowerPoint
// makes a row higher when a cell needs more, and an empty cell needs one line of its letters.
const rowsOf = x =>
  [...x.matchAll(/<a:tr h="(\d+)">(.*?)<\/a:tr>/gs)].map(([, h, row]) => ({
    h: h / px,
    cells: [...row.matchAll(/<a:tc\b(?![^>]*Merge)[^>]*>.*?<\/a:tc>/gs)].map(([c]) => {
      const n = (k, usual) => +(c.match(new RegExp(` ${k}="(\\d+)"`))?.[1] ?? usual),
        line = (c.match(/<a:spcPts val="(\d+)"/)?.[1] ?? n("sz", 1800) * 1.2) * 127;
      return { text: plain(c).join(), size: n("sz", 1800) / 100, need: (line + n("marT", 45720) + n("marB", 45720)) / px };
    })
  }));

test("a table with blank cells stays as high as it is on the page", async () => {
  const days = none => ["Anna", "Bo", "Carl"].map((n, i) => `<tr><td>${n}</td>${[0, 1, 2].map(d => `<td>${d === i ? "early" : none}</td>`).join("")}</tr>`).join(""),
    d = await deck(
      "blanks",
      `table{position:absolute;border-collapse:collapse}.days{top:240px;font:28px/1.2 Arial}.days td{padding:5px 16px;border-bottom:1px solid}
      .heat{top:460px;font:20px/1.1 Arial}.heat tr{height:28px}.heat td{padding:0 4px;width:60px;background:#1f5fa8}
      .fine{top:760px;font:12px/16px Arial}.fine td{padding:0 6px}.gap td{height:8px}`,
      `<section><h2>Who sails</h2><table class="days" style="left:100px">${days("")}</table><table class="days" style="left:1000px">${days("–")}</table>
      <table class="heat" style="left:100px"><tr><td>6:00</td><td></td><td></td></tr><tr><td></td><td></td><td>&nbsp;</td></tr></table>
      <table class="fine" style="left:100px"><tr><td>Route</td><td>Boats</td><td>Fares</td></tr><tr class="gap"><td colspan="3"></td></tr><tr><td>Harbour</td></tr></table></section>`
    ),
    rows = rowsOf(d.slide[0]);
  assert.equal(rows.length, 3 + 3 + 2 + 3);
  for (const [i, { h, cells }] of rows.entries()) {
    const need = Math.max(...cells.map(c => c.need));
    assert.ok(need < h + 0.5, `row ${i + 1} is ${h.toFixed(1)} high and needs ${need.toFixed(1)}`);
  }

  // What is written into a blank cell later looks like the rest. Cells with words in them are as they were.
  for (let i = 0; i < 3; i++) assert.deepEqual(rows[i].cells.map(c => c.size), [14, 14, 14, 14]);
  for (const [i, { cells }] of rows.slice(3, 6).entries())
    for (const [k, c] of cells.entries()) assert.ok(Math.abs(c.need - rows[i].cells[k].need) < 0.5, `${c.text}: ${c.need}`);
  assert.equal(rows[8].cells[0].size, 6);
});

// The colour of the letters in a run, and nothing when they cannot be seen.
const inkOf = (x, text) => {
  const run = [...x.matchAll(/<a:r>.*?<\/a:r>/gs)].map(m => m[0]).find(r => r.includes(text)) || "",
    [, colour, clear] = run.match(/<a:rPr[^>]*>(?:<a:ln.*?<\/a:ln>)?<a:solidFill><a:srgbClr val="(\w+)"(?:\/>|>(<a:alpha val="0"\/>)?)/s) || [];
  return clear ? undefined : colour;
};
const alike = (got, want, what) =>
  assert.ok(got && parseHex(got).every((v, i) => Math.abs(v - parseHex(want)[i]) < 5), `${what}: ${got}, not ${want}`);

test("letters filled with a gradient get one of its colours, which can be read where they stand", async () => {
  const d = await deck(
    "filled",
    `.at{position:absolute;margin:0;left:120px}.fill{background:linear-gradient(90deg,#d43a1e,#e8a317);-webkit-background-clip:text;background-clip:text;color:transparent}
    .dark{background-image:linear-gradient(90deg,#1b4f9c,#ffd400)}.pale{background-image:linear-gradient(#ffe9a8,#fff3cf)}.own{color:#112}`,
    `<section style="background:#fbf6e9"><h2>We carried <span class="fill">40% more</span> people</h2></section>
    <section style="background:#14213d;color:#fff"><h2 class="fill dark">Forty per cent</h2><table class="at" style="top:400px"><tr><td>Bikes</td><td><b class="fill dark">Twice</b></td></tr></table></section>
    <section><h2 class="fill pale">Pale letters</h2></section>
    <section><h2><span class="fill own">Own colour</span></h2><div class="at" style="top:400px;width:600px;height:160px;background:linear-gradient(90deg,#d43a1e,#e8a317);color:#fff">In a box</div>
    <p class="at" style="top:700px"><span style="background:linear-gradient(#fff,#ffe14a)">Marked</span> words</p></section>
    <section style="background:#fff"><h2>On edge</h2><div class="at" style="top:200px;width:120px;height:800px;background:#14213d"><p class="fill dark at" style="left:-240px;top:360px;width:600px;text-align:center;font-size:60px;transform:rotate(-90deg)">Up the side</p></div></section>`
  );
  assert.equal(inkOf(d.slide[0], "40% more"), "D43A1E");
  assert.equal(inkOf(d.slide[0], "We carried"), "111122");
  assert.deepEqual(["Forty per cent", "Twice"].map(t => inkOf(d.slide[1], t)), ["FFD400", "FFD400"]);
  assert.deepEqual(cells(d.slide[1]), ["Bikes", "Twice"]);
  const pale = inkOf(d.slide[2], "Pale letters");
  assert.ok(contrast(parseHex(pale), [255, 255, 255]) >= 3, `${pale} on white`);
  assert.deepEqual(d.slide.map(x => [...x.matchAll(/<p:pic>/g)].length), [0, 0, 0, 1, 0]); // only the box has a gradient
  assert.equal(inkOf(d.slide[4], "Up the side"), "FFD400");

  // Letters with a colour of their own, on a gradient or over one, keep it.
  assert.deepEqual(["Own colour", "In a box", "Marked"].map(t => inkOf(d.slide[3], t)), ["111122", "FFFFFF", "111122"]);
  assert.match(told(d, /background-clip/), /slides 1, 2, 3, 5\b.*one colour.*whole heading/);
  assert.match(told(d, /border or a gradient/), /slide 4\b/);
});

const paper = "background:#fbf6e9",
  marker = "position:absolute;background:#ffe14a;mix-blend-mode:multiply";

test("a marker that only tints the words under it lies behind them", async () => {
  const d = await deck(
    "marker",
    `.at{position:absolute;margin:0}.mark{${marker}}.blend{mix-blend-mode:multiply}`,
    `<section style="${paper}"><h2>Fares</h2><p class="at" style="left:120px;top:560px;font-size:60px">The winter fare stays</p><div class="mark" style="left:110px;top:560px;width:620px;height:84px"></div>
    <p class="at" style="left:120px;top:800px">In summer it rises</p><div class="mark" style="left:300px;top:800px;width:200px;height:50px;transform:rotate(-1.5deg)"></div></section>
    <section><h2>In a card</h2><div class="at" style="left:120px;top:300px;width:900px;height:400px;background:#dfe8f2;display:flex;align-items:center;justify-content:center"><p>Only in the harbour</p></div><div class="mark" style="left:350px;top:470px;width:400px;height:60px"></div>
    <p class="at" style="left:1200px;top:400px;font-size:60px">Drawn by hand</p><svg class="at blend" aria-label="stroke" style="left:1190px;top:400px" width="460" height="84"><path d="M0 10L450 0L460 80L10 84Z" fill="#ffe14a"/></svg></section>
    <section><h2>A ring</h2><table class="at" style="left:120px;top:400px;border-collapse:collapse"><tr style="background:#dfe8f2"><td style="padding:20px 60px">Harbour</td><td style="padding:20px 60px">310</td></tr></table>
    <svg class="at blend" aria-label="ring" style="left:420px;top:390px" width="240" height="110"><ellipse cx="120" cy="55" rx="110" ry="45" fill="none" stroke="#c0392b" stroke-width="5"/></svg></section>
    <section style="${paper}"><h2>With an edge</h2><p class="at" style="left:150px;top:420px;font-size:50px">Booked</p><div class="mark" style="left:120px;top:400px;width:240px;height:100px;border:10px solid #e5007d"></div>
    <p class="at" style="left:120px;top:700px;font-size:60px">Drawn in one go</p><svg class="at" aria-label="pen" style="left:110px;top:700px" width="500" height="84"><path class="blend" d="M0 10L490 0L500 80L10 84Z" fill="#ffe14a"/></svg>
    <div class="at blend" style="left:900px;top:750px;border:8px solid #c0392b;padding:10px 40px;color:#c0392b;font-size:50px;transform:rotate(-8deg)">Paid in full</div>
    <svg class="at" aria-label="inks" style="left:900px;top:300px" width="600" height="400"><circle class="blend" cx="200" cy="200" r="180" fill="#e5007d"/><circle class="blend" cx="400" cy="200" r="180" fill="#00a3e0"/></svg></section>`
  );
  const [one, two, three, four] = d.slide.map(order);
  assert.deepEqual(one.filter(t => !/^[\dA-F]{6}$/.test(t)), ["Fares", "The winter fare stays", "In summer it rises"]);
  for (const words of ["The winter fare stays", "In summer it rises"]) alike(one[one.indexOf(words) - 1], "FBD944", `under “${words}”`);
  assert.equal(inkOf(d.slide[0], "The winter fare"), "111122");

  assert.deepEqual(two.filter(t => !/^DF/.test(t)), ["In a card", "Only in the harbour", "stroke", "Drawn by hand"]);
  const [card, tint, words] = two.slice(two.indexOf("DFE8F2"));
  assert.equal(words, "Only in the harbour");
  alike(tint, "DFCD46", "the marker on the card");
  assert.deepEqual(three, ["A ring", "Harbour ¶ 310", "ring"]);

  const [, frame, booked, ...drawn] = four;
  alike(frame, "FBD944", "the marker with an edge");
  alike(shapes(d.slide[3])[1].xml.match(/<a:ln .*?<a:srgbClr val="(\w+)"/)?.[1], "E10072", "its edge");
  assert.deepEqual([booked, ...drawn], ["Booked", "pen", "Drawn in one go", "Paid in full", "inks"]);
  alike(inkOf(d.slide[3], "Paid in full"), "BD3827", "a stamp");
  alike((await pictures(4, d)).find(p => p.alt === "inks").at(1200, 500), "00006E", "inks that mix in one drawing");
  assert.doesNotMatch(d.said, /mix-blend-mode/);
});

test("where colours mix, nothing is hidden and the person is told", async () => {
  const d = await deck(
    "inks",
    ".at{position:absolute;margin:0}.ink{position:absolute;mix-blend-mode:multiply}.round{top:300px;width:360px;height:360px;border-radius:50%}.not{position:absolute;background:#fff;mix-blend-mode:difference}.ring{width:400px;height:400px;border:30px solid #00a3e0}",
    `<section><h2>Three inks</h2><div class="ink round" style="left:1000px;background:#e5007d"></div><div class="ink round" style="left:1200px;background:#00a3e0"></div>
    <p class="at" style="left:1090px;top:450px">Both on Sundays</p><div class="ink" style="left:1000px;top:430px;width:560px;height:90px;background:#ffd400"></div></section>
    <section><h2>A tint</h2><svg class="at" aria-label="photo" style="left:120px;top:300px" width="800" height="500"><rect width="800" height="500" fill="#8c8c8c"/><circle cx="400" cy="250" r="180" fill="#dddddd"/></svg><div class="ink" style="left:120px;top:300px;width:800px;height:500px;background:#ffb400"></div></section>
    <section><h2>Not</h2><p class="at" style="left:200px;top:500px">Turned round</p><div class="not" style="left:100px;top:400px;width:700px;height:300px"></div></section>
    <section><h2>Half</h2><p class="at" style="left:200px;top:500px;font-size:80px">Half and half</p><div class="not" style="left:100px;top:400px;width:300px;height:300px"></div></section>
    <section><h2>As drawn</h2><div class="at" data-picture aria-label="both" style="left:1000px;top:300px;width:600px;height:400px"><div class="ink round" style="left:0;top:0;background:#e5007d"></div><div class="ink round" style="left:200px;top:0;background:#00a3e0"></div></div></section>
    <section><h2>Rings</h2><div class="ink round ring" style="left:300px"></div><div class="ink round ring" style="left:550px;border-color:#ffd400"></div></section>`
  );
  assert.deepEqual(order(d.slide[0]), ["Three inks", "E5007D", "00A3E0", "FFD400", "Both on Sundays"]);
  assert.equal(order(d.slide[1]).at(-1), "photo");
  assert.deepEqual(order(d.slide[2]), ["Not", "000000", "Turned round"]);
  alike(inkOf(d.slide[2], "Turned round"), "EEEEDD", "words on black");
  assert.deepEqual(order(d.slide[3]), ["Half", "Half and half"]);
  assert.deepEqual(order(d.slide[4]), ["As drawn", "both"]);
  alike((await pictures(5, d))[0].at(1280, 480), "00006E", "what mixes in one picture");
  assert.deepEqual(shapes(d.slide[5]).map(s => /prst="ellipse"/.test(s.xml)), [false, true, true]);
  assert.match(told(d, /mix-blend-mode/), /slides 1, 2, 4, 6\b.*data-picture/);
});

test("a picture that blends has the colours of its ground, and hides nothing", async () => {
  const url = svg => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" ${svg}</svg>`)}`,
    photo = look =>
      `<img class="at ink" alt="photo" style="${look}" width="400" height="300" src="${url(`width="400" height="300"><rect width="400" height="300" fill="#fff"/><circle cx="200" cy="150" r="90" fill="#7a8b5c"/>`)}">`,
    grain = url(`width="300" height="300"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="3"/><feColorMatrix values="0 0 0 0 .6 0 0 0 0 .6 0 0 0 0 .6 0 0 0 .9 0"/></filter><rect width="300" height="300" filter="url(#n)"/>`),
    things = `<p class="at" style="left:120px;top:400px">Words under a layer</p><div class="at" style="left:120px;top:600px;width:500px;height:200px;background:#e5007d"></div>`;
  const d = await deck(
    "photos",
    `.at{position:absolute;margin:0}.ink{mix-blend-mode:multiply}.over{position:absolute;inset:0;mix-blend-mode:multiply}`,
    `<section style="${paper}"><h2>Scans</h2>${photo("left:120px;top:300px")}<div class="at" style="left:900px;top:250px;width:600px;height:500px;background:#f3d9b1">${photo("left:100px;top:100px")}</div></section>
    <section style="${paper}"><h2>Grain</h2>${things}<div class="over" style="opacity:.35;background-image:url('${grain}')"></div></section>
    <section style="${paper}"><h2>Sheet</h2>${things}<div class="over" style="background:linear-gradient(#fff,#f7f0e0)"></div></section>
    <section style="${paper}"><h2>Half</h2><div class="at" style="left:300px;top:200px;width:400px;height:500px;background:#00a3e0"></div>${photo("left:120px;top:300px")}</section>`
  );
  const [paperly, card] = await pictures(1, d);
  alike(paperly.at(130, 310), "FBF6E9", "white on paper");
  alike(paperly.at(320, 450), "788654", "green on paper");
  alike(card.at(1010, 360), "F3D9B1", "white on a card");
  for (const n of [2, 3]) {
    const all = order(d.slide[n - 1]);
    assert.deepEqual(all.filter(t => t), [n === 2 ? "Grain" : "Sheet", "Words under a layer", "E5007D"]);
    assert.ok(n === 2 || all[0] === "", "the sheet lies behind it all"); // the picture, which has no name
  }
  assert.match(told(d, /mix-blend-mode/), /slide 4,/);
});

test("a thin drawing under a marker is still seen", async () => {
  const d = await deck(
    "thin",
    `.at{position:absolute;margin:0}.mark{${marker}}`,
    `<section><h2>A line</h2><svg class="at" aria-label="wave" style="left:200px;top:420px" width="300" height="60"><path d="M0 30Q75 -20 150 30T300 30" fill="none" stroke="#14213d" stroke-width="4"/></svg><div class="mark" style="left:120px;top:400px;width:460px;height:100px"></div></section>`,
    `<meta http-equiv="Content-Security-Policy" content="img-src 'none'">` // what the page forbids itself is no hindrance
  );
  assert.deepEqual(order(d.slide[0]), ["A line", "FFE14A", "wave"]);
  assert.doesNotMatch(d.said, /mix-blend-mode/);
});

test("words that blend stay words, in the colour they are seen in", async () => {
  const scene = (a, b, c) =>
    `<svg class="at" aria-label="photo" style="left:120px;top:300px" width="1200" height="400"><linearGradient id="dusk"><stop stop-color="#101010"/><stop offset=".6" stop-color="#f0f0f0"/></linearGradient><rect width="1200" height="400" fill="${a}"/><rect x="300" width="250" height="400" fill="${b}"/><rect x="800" width="200" height="200" fill="${c}"/></svg>`;
  const d = await deck(
    "pink",
    ".at{position:absolute;margin:0}.ink{mix-blend-mode:multiply}.not{color:#fff;font:900 160px/180px Arial;mix-blend-mode:difference}",
    `<section style="${paper}"><h2 class="ink" style="color:#e5007d">Pink on paper</h2><div class="at ink" style="left:120px;top:400px;padding:20px 40px;background:#ffe14a">In a label</div>
    <p class="at" style="left:120px;top:700px">Set <mark class="ink" style="background:#ffe14a;color:inherit">in a line</mark></p></section>
    <section><h2>Over a disc</h2><div class="at" style="left:600px;top:300px;width:400px;height:400px;border-radius:50%;background:#00a3e0"></div><p class="at ink" style="left:120px;top:440px;font-size:90px;color:#e5007d">Partly on the disc</p></section>
    <section><h2>Dark ink</h2><div class="at" style="left:600px;top:300px;width:400px;height:400px;border-radius:50%;background:#00a3e0"></div><p class="at ink" style="left:120px;top:440px;font-size:90px">Partly on the disc</p></section>
    <section style="background:#101018;color:#fff"><h2>Apart</h2><div class="at" style="left:120px;top:400px;z-index:1"><p class="ink" style="margin:0;color:#e5007d">Alone in its layer</p></div>
    <div class="at" style="left:120px;top:600px;z-index:1"><div class="ink" style="width:500px;height:120px;background:#00a3e0;border:8px solid #ffd400"></div></div></section>
    <section style="${paper}"><h2>One sheet</h2><div class="at ink" style="left:0;top:300px;width:1920px;height:400px"><div class="at" style="left:120px;top:0;width:700px;height:300px;background:#14213d"></div><p class="at" style="left:160px;top:100px;color:#fff">White on blue</p></div></section>
    <section><h2>Not</h2>${scene("url(#dusk)", "none", "none")}<p class="at not" style="left:200px;top:400px">Harbour</p></section>
    <section><h2>Cut out</h2>${scene("#24523a", "#7a4a1e", "#1b3f66")}<div class="at" style="left:120px;top:300px;width:1200px;height:400px;background:#fff;color:#000;mix-blend-mode:screen;font:900 260px/400px Arial">TIDE</div></section>
    <section><h2>Two halves</h2><div class="at" style="left:700px;top:300px;width:700px;height:400px;background:#111"></div><p class="at not" style="left:400px;top:400px">Half and half</p></section>`
  );
  const [one, , , apart, sheet, over, cut] = d.slide,
    label = shapes(one).find(s => s.text === "In a label");
  assert.equal([...d.slide.slice(0, 5).join().matchAll(/<p:pic>/g)].length, 0);
  alike(inkOf(one, "Pink on paper"), "E10072", "pink on paper");
  alike(fill(label), "FBD944", "the label");
  alike(inkOf(one, "In a label"), "111020", "its words");
  alike(one.match(/<a:highlight><a:srgbClr val="(\w+)"/)?.[1], "FBD944", "the highlight");
  alike(inkOf(d.slide[1], "Partly on the disc"), "E5007D", "pink on white");
  assert.equal(inkOf(apart, "Alone in its layer"), "E5007D");
  const box = shapes(apart).at(-1);
  assert.deepEqual([fill(box), box.xml.match(/<a:ln .*?<a:srgbClr val="(\w+)"/)?.[1]], ["00A3E0", "FFD400"]);
  alike(inkOf(sheet, "White on blue"), "FBF6E9", "white on a dark sheet");

  // What cannot stay as it is can at least be read, and is told.
  assert.ok(contrast(parseHex(inkOf(over, "Harbour")), [128, 128, 128]) >= 3, `${inkOf(over, "Harbour")} on grey`);
  assert.deepEqual(order(cut), ["Cut out", "photo", "TIDE"]);
  assert.equal(fill(shapes(cut).find(s => s.text === "TIDE")), "FFFFFF");
  assert.ok(contrast(parseHex(inkOf(cut, "TIDE")), [255, 255, 255]) >= 3, `${inkOf(cut, "TIDE")} on white`);
  assert.match(told(d, /mix-blend-mode/), /slides 2, 6, 7, 8,/);
});

// Opening someone else's deck. Quick Look, which draws it on a Mac, has two faults that would be blamed on the deck.
const mac = process.platform === "darwin" ? false : "only on a Mac";

const deckOf = async (name, build) => {
  const Pptx = createRequire(import.meta.url)(join(root, "vendor/pptxgen.cjs")),
    p = new Pptx(),
    out = join(tmp("deck"), `${name}.pptx`);
  p.layout = "LAYOUT_WIDE";
  build(p);
  await p.writeFile({ fileName: out });
  return out;
};

const seen = async (deck, look) => {
  const browser = await launch();
  try {
    const page = await browser.newPage(),
      source = await open(deck);
    await page.size(1000, 800);
    await page.goto(source.url);
    return { got: await look(page), source };
  } finally {
    await browser.close();
  }
};

test("every picture stays on its own slide", { skip: mac }, async () => {
  // One plain colour for each picture, a PNG of 2 by 2 pixels written by hand.
  const { deflateSync, crc32 } = await import("node:zlib");
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]),
      n = Buffer.alloc(4),
      c = Buffer.alloc(4);
    n.writeUInt32BE(data.length);
    c.writeUInt32BE(crc32(body));
    return Buffer.concat([n, body, c]);
  };
  const png = ([r, g, b]) =>
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", Buffer.from([0, 0, 0, 2, 0, 0, 0, 2, 8, 2, 0, 0, 0])),
      chunk("IDAT", deflateSync(Buffer.from([0, r, g, b, r, g, b, 0, r, g, b, r, g, b]))),
      chunk("IEND", Buffer.alloc(0))
    ]).toString("base64");
  const colour = (s, i) => [20 + s * 24, 20 + i * 36, 255 - s * 20];

  const deck = await deckOf("colours", p => {
    for (let s = 0; s < 9; s++) {
      const slide = p.addSlide();
      for (let i = 0; i < 6; i++)
        slide.addImage({ data: `data:image/png;base64,${png(colour(s, i))}`, x: 0.4 + i * 2.1, y: 1, w: 2, h: 2 });
    }
  });
  // A page that is opened as a file may not read its pictures, so their colours are read from a picture of the page.
  const { got } = await seen(deck, async page => {
    const { width, height, middles } = await page.eval(`({
        width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight,
        middles: [...document.querySelectorAll("div.slide")].map(s => [...s.querySelectorAll("img")]
          .map(i => i.getBoundingClientRect()).sort((a, b) => a.left - b.left)
          .map(r => [r.left + r.width / 2 + scrollX, r.top + r.height / 2 + scrollY].map(Math.round))) })`),
      { w, n, data } = decodePng(await page.shot({ clip: { x: 0, y: 0, width, height }, format: "png" }));
    return middles.map(list => list.map(([x, y]) => [...data.subarray((y * w + x) * n, (y * w + x) * n + 3)]));
  });
  assert.equal(got.length, 9);
  const wrong = [];
  got.forEach((list, s) => {
    assert.equal(list.length, 6, `slide ${s + 1} has ${list.length} pictures`);
    list.forEach((c, i) => c.every((v, k) => Math.abs(v - colour(s, i)[k]) < 26) || wrong.push(`${s + 1}/${i + 1}: ${c}`));
  });
  assert.deepEqual(wrong, []);
});

test("tight lines in a tall typeface are as far apart as PowerPoint sets them", { skip: mac }, async () => {
  const deck = await deckOf("tight", p => {
    const slide = p.addSlide();
    for (const [i, face] of ["Avenir Next", "Arial"].entries())
      slide.addText("Brake a touch later on the inside and get alongside before they turn in", {
        x: 0.5 + i * 6, y: 1, w: 5, h: 4, fontFace: face, fontSize: 40, lineSpacingMultiple: 0.7, valign: "top", margin: 0
      });
  });
  const { got } = await seen(deck, page => page.eval(`[...document.querySelectorAll("div.slide p")].map(p => {
    const r = document.createRange(); r.selectNodeContents(p);
    const tops = [...new Set([...r.getClientRects()].filter(b => b.width > 5).map(b => Math.round(b.top)))].sort((a, b) => a - b);
    return (tops[1] - tops[0]) / parseFloat(getComputedStyle(p.querySelector("span")).fontSize);
  })`));
  assert.ok(got[0] > 0.93 && got[0] < 0.98, `Avenir Next at 70%: ${got[0]} of the letter size, not about .956`);
  assert.ok(got[1] > 0.8 && got[1] < 0.87, `Arial at 70%: ${got[1]} of the letter size, not about .84`);
});

// The cells of a deck as Quick Look draws them once it has been put right: in how many lines their words stand, how far
// from the edge they start, and how high the cell is.
const cellsSeen = async deck => {
  const { got } = await seen(deck, page => page.eval(`[...document.querySelectorAll("div.slide td")].map(td => {
    const walk = document.createTreeWalker(td, 4), r = document.createRange(), list = [], { left, height } = td.getBoundingClientRect();
    while (walk.nextNode()) { r.selectNodeContents(walk.currentNode); list.push(...r.getClientRects()); }
    const words = list.filter(b => b.width > 2);
    return { text: td.textContent.replace(/\\s+/g, ""), lines: new Set(words.map(b => Math.round(b.top))).size, ahead: Math.min(...words.map(b => b.left)) - left, h: height };
  })`));
  return got;
};

test("words in the cells of a sound table are not drawn broken", { skip: mac }, async () => {
  const words = ["Passengers", "Money in", "Crossings", "Harbour to island"],
    d = await deck(
      "margins",
      "table{position:absolute;left:120px;border-collapse:collapse;font:30px/1.3 Arial}.even td{padding:12px}.last td{padding:6px 24px 6px 0}",
      `<section><h2>What it carries</h2>${["even", "last"].map((c, i) => `<table class="${c}" style="top:${260 + i * 300}px"><tr>${words.map(w => `<td>${w}</td>`).join("")}</tr><tr>${words.map(() => "<td></td>").join("")}</tr></table>`).join("")}</section>`
    ),
    got = await cellsSeen(d.file),
    full = got.filter(c => c.text);
  assert.deepEqual(full.map(c => c.text), [...words, ...words].map(w => w.replace(/\s/g, "")));
  assert.deepEqual(full.filter(c => c.lines > 1), []);
  for (const [i, c] of full.entries()) assert.ok(Math.abs(c.ahead - (i < 4 ? 6 : 0)) < 0.6, `${c.text} starts ${c.ahead} from the edge`);
  for (const c of got.filter(c => !c.text)) assert.ok(c.h < 32, `an empty row is ${c.h} high`);
});

test("words that do not fit their cell in PowerPoint are drawn broken, whatever its margins", { skip: mac }, async () => {
  const row = (margin, cells = ["Passengers", "Passengers"]) => cells.map(text => ({ text, options: { margin, fontSize: 18, fontFace: "Arial" } })),
    file = await deckOf("narrow", p => {
      const slide = p.addSlide(),
        put = (y, rows, w) => slide.addTable(rows, { x: 1, y, w, colW: Array(2).fill(w / 2), rowH: rows.map(() => 0.4) });
      put(0.5, [row([0.05, 0.3, 0.05, 0.3])], 3.2); // 1 inch of room for a word that takes 1.3
      put(2, [row(undefined)], 2.4); // the margins that count when a file names none
      put(3.5, [row([0.05, 0.02, 0.05, 0.02])], 3.2);
      put(5, [[{ text: "Passengers and mail", options: { colspan: 2, margin: [0.05, 0.02, 0.05, 0.02], fontSize: 18, fontFace: "Arial" } }], row([0.05, 0.02, 0.05, 0.02])], 3.2);
    }),
    got = await cellsSeen(file);
  assert.deepEqual(got.map(c => c.lines > 1), [true, true, true, true, false, false, false, false, false]);
});
