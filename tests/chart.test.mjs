// Charts in a PowerPoint file. Quick Look leaves them out, so a deck with charts would look half empty.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "../skills/bespoke/scripts/lib/chrome.mjs";
import { open } from "../skills/bespoke/scripts/lib/sources.mjs";
import { chartSvg, show } from "../skills/bespoke/scripts/lib/chart.mjs";
import { themeOf } from "../skills/bespoke/scripts/lib/ooxml.mjs";
import { tmp } from "./tmp.mjs";

const skip = process.platform === "darwin" ? false : "only on a Mac",
  Pptx = createRequire(import.meta.url)(
    join(dirname(fileURLToPath(import.meta.url)), "../skills/bespoke/scripts/vendor/pptxgen.cjs")
  ),
  months = ["Jan", "Feb", "Mar", "Apr"];

let browser, page;

// What stands on each slide, in points from its top left corner.
const read = `[...document.querySelectorAll("div.slide")].map(s => {
  const o = s.getBoundingClientRect(), svg = s.querySelector("svg.chart"),
    at = e => { const r = e.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height, fill: getComputedStyle(e).fill, stroke: getComputedStyle(e).stroke, text: e.textContent, d: e.getAttribute("d"), size: parseFloat(getComputedStyle(e).fontSize), face: getComputedStyle(e).fontFamily, bold: getComputedStyle(e).fontWeight }; };
  return svg && { box: at(svg), bars: [...svg.querySelectorAll(".bar")].map(at), lines: [...svg.querySelectorAll(".line")].map(at), areas: [...svg.querySelectorAll(".area")].map(at),
    slices: [...svg.querySelectorAll(".slice")].map(at), dots: [...svg.querySelectorAll(".dot")].map(at), words: [...svg.querySelectorAll("text")].map(at), grid: svg.querySelectorAll(".grid").length,
    front: (() => { const t = [...s.querySelectorAll("p")].find(p => /In front/.test(p.textContent)); if (!t) return null; const r = t.getBoundingClientRect(), e = document.elementFromPoint(r.left + 10, r.top + r.height / 2); return !e.closest("svg"); })() };
})`;
let slides;

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, expected about ${b}`);
const word = (s, t) => s.words.find(w => w.text === t) || assert.fail(`no "${t}" among ${s.words.map(w => w.text).join(" | ")}`);

before(async () => {
  if (skip) return;
  const p = new Pptx(),
    out = join(tmp("charts"), "charts.pptx");
  p.layout = "LAYOUT_WIDE";
  p.theme = { headFontFace: "Georgia", bodyFontFace: "Verdana" };

  // 1: columns, one of them in another colour, a figure on each
  let s = p.addSlide();
  s.addText("Missed visits", { x: 0.5, y: 0.3, w: 6, h: 0.6 });
  s.addChart(p.charts.BAR, [{ name: "Missed", labels: months, values: [9.1, 8.8, 10.4, 11.2] }], {
    x: 1, y: 1.5, w: 6, h: 4, barGapWidthPct: 50, chartColors: ["7FA08C", "7FA08C", "7FA08C", "C2410C"],
    valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: 12, valGridLine: { style: "none" },
    showValue: true, dataLabelFormatCode: '0.0"%"', dataLabelPosition: "outEnd", dataLabelFontSize: 14, dataLabelFontBold: true, dataLabelColor: "112233",
    catAxisLabelFontSize: 12, catAxisLabelFontFace: "Courier New"
  });
  s.addText("In front", { x: 3, y: 3, w: 2, h: 0.5, fill: { color: "FFFFFF" } });

  // 2: bars that lie, the first at the top
  s = p.addSlide();
  s.addChart(p.charts.BAR, [{ name: "Rate", labels: ["Physio", "Eye", "Heart"], values: [15, 12, 6] }], {
    x: 0.5, y: 1, w: 7, h: 4, barDir: "bar", catAxisOrientation: "maxMin", valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: 20, showValue: true, dataLabelFormatCode: "0"
  });

  // 3: two lines, a legend, a value axis
  s = p.addSlide();
  s.addChart(p.charts.LINE, [
    { name: "Price", labels: months, values: [10, 20, 30, 40] },
    { name: "Cost", labels: months, values: [40, 30, 20, 10] }
  ], { x: 1, y: 1, w: 8, h: 5, chartColors: ["1D4ED8", "B45309"], showLegend: true, legendPos: "b", valAxisMinVal: 0, valAxisMaxVal: 40, valAxisMajorUnit: 10, lineSize: 3 });

  // 4: a ring
  s = p.addSlide();
  s.addChart(p.charts.DOUGHNUT, [{ name: "Share", labels: ["Rent", "Food", "Rest"], values: [50, 25, 25] }], {
    x: 1, y: 1, w: 4, h: 4, holeSize: 60, chartColors: ["AA0000", "00AA00", "0000AA"], showPercent: true, showLegend: false, dataBorder: { pt: 1, color: "FFFFFF" }
  });

  // 5: columns piled up
  s = p.addSlide();
  s.addChart(p.charts.BAR, [
    { name: "North", labels: ["Q1", "Q2"], values: [10, 20] },
    { name: "South", labels: ["Q1", "Q2"], values: [30, 10] }
  ], { x: 1, y: 1, w: 6, h: 4, barGrouping: "stacked", chartColors: ["123456", "ABCDEF"], valAxisMinVal: 0, valAxisMaxVal: 40, valAxisMajorUnit: 20 });

  // 6: nothing said about the axis; 7: a field under a line; 8: points
  s = p.addSlide();
  s.addChart(p.charts.BAR, [{ name: "Sales", labels: ["A", "B"], values: [1200, 4300] }], { x: 1, y: 1, w: 6, h: 4 });
  s = p.addSlide();
  s.addChart(p.charts.AREA, [{ name: "Users", labels: months, values: [1, 2, 3, 4] }], { x: 1, y: 1, w: 6, h: 4, valAxisMinVal: 0, valAxisMaxVal: 4, chartColors: ["0F766E"] });
  s = p.addSlide();
  s.addChart(p.charts.SCATTER, [{ name: "X", values: [0, 5, 10] }, { name: "Y", values: [0, 50, 100] }], { x: 1, y: 1, w: 6, h: 4, valAxisMinVal: 0, valAxisMaxVal: 100, catAxisMinVal: 0, catAxisMaxVal: 10, lineSize: 0 });
  await p.writeFile({ fileName: out });

  browser = await launch();
  page = await browser.newPage();
  await page.size(1000, 700);
  await page.goto((await open(out)).url);
  slides = await page.eval(read);
});

after(async () => browser?.close());

test("a chart stands where the deck puts it", { skip }, () => {
  const { box } = slides[0];
  near(box.x, 72, 1.5, "left");
  near(box.y, 108, 1.5, "top");
  near(box.w, 432, 1.5, "width");
  near(box.h, 288, 1.5, "height");
});

test("columns are as tall as their numbers, each in its colour, with its figure on top", { skip }, () => {
  const s = slides[0],
    v = [9.1, 8.8, 10.4, 11.2];
  assert.equal(s.bars.length, 4);
  const unit = s.bars[3].h / 11.2;
  s.bars.forEach((b, i) => near(b.h, v[i] * unit, 1, `column ${i + 1}`));
  assert.equal(new Set(s.bars.map(b => Math.round(b.y + b.h))).size, 1, "they stand on one line");
  assert.equal(s.bars[0].fill, "rgb(127, 160, 140)");
  assert.equal(s.bars[3].fill, "rgb(194, 65, 12)");
  near((s.bars[1].x - s.bars[0].x) / s.bars[0].w, 1.5, 0.03, "a gap of half a column");
  for (const [i, t] of ["9.1%", "8.8%", "10.4%", "11.2%"].entries()) {
    const w = word(s, t);
    near(w.x + w.w / 2, s.bars[i].x + s.bars[i].w / 2, 1.5, `${t} over its column`);
    assert.ok(w.y + w.h <= s.bars[i].y + 3 && w.y + w.h > s.bars[i].y - 12, `${t} just above its column`);
    assert.equal(w.size, 14);
    assert.equal(w.bold, "700");
    assert.equal(w.fill, "rgb(17, 34, 51)");
  }
  const jan = word(s, "Jan");
  assert.ok(jan.y > s.bars[0].y + s.bars[0].h - 1, "the month is under the column");
  assert.match(jan.face, /Courier New/);
});

test("words the deck puts on a chart stay in front of it", { skip }, () => assert.equal(slides[0].front, true));

test("bars that lie start at the top when the axis is turned", { skip }, () => {
  const s = slides[1];
  assert.equal(s.bars.length, 3);
  assert.ok(s.bars[0].y < s.bars[1].y && s.bars[1].y < s.bars[2].y);
  near(s.bars[0].w / s.bars[2].w, 2.5, 0.05, "15 against 6");
  const f = word(s, "Physio");
  near(f.y + f.h / 2, s.bars[0].y + s.bars[0].h / 2, 2, "the name beside its bar");
  assert.ok(f.x + f.w <= s.bars[0].x + 1);
  assert.ok(word(s, "15").x >= s.bars[0].x + s.bars[0].w - 1, "the figure at the end");
});

test("lines run through their numbers, with a legend and an axis", { skip }, () => {
  const s = slides[2];
  assert.equal(s.lines.length, 2);
  assert.equal(s.lines[0].stroke, "rgb(29, 78, 216)");
  assert.equal(s.lines[1].stroke, "rgb(180, 83, 9)");
  const at = s.lines[0].d.match(/-?[\d.]+/g).map(Number),
    ys = at.filter((_, i) => i % 2);
  assert.equal(ys.length, 4);
  near(ys[0] - ys[1], ys[2] - ys[3], 0.5, "even steps");
  assert.ok(ys[0] > ys[3], "it rises");
  for (const t of ["Price", "Cost", "0", "10", "20", "30", "40", "Jan"]) word(s, t);
  assert.ok(word(s, "Price").y > word(s, "Jan").y, "the legend is at the bottom");
  assert.ok(s.grid >= 4, "lines for the axis");
});

test("a ring has slices of the right size and a hole", { skip }, () => {
  const s = slides[3];
  assert.equal(s.slices.length, 3);
  assert.deepEqual(s.slices.map(x => x.fill), ["rgb(170, 0, 0)", "rgb(0, 170, 0)", "rgb(0, 0, 170)"]);
  near(s.slices[0].w, s.slices[0].h / 2, 1.5, "half a ring");
  assert.ok(s.slices[0].x > s.slices[2].x, "it starts at twelve and goes round to the right");
  word(s, "50%");
  assert.equal(s.words.filter(w => w.text === "25%").length, 2);
});

test("piled columns stand on each other", { skip }, () => {
  const [n1, n2, s1, s2] = slides[4].bars;
  near(n1.x, s1.x, 0.5, "same place");
  near(s1.y + s1.h, n1.y, 0.5, "South on North in Q1");
  near(s2.y + s2.h, n2.y, 0.5, "South on North in Q2");
  near(s1.h / n1.h, 3, 0.05, "30 on 10");
});

test("an axis nobody set starts at nothing and ends above the largest", { skip }, () => {
  const s = slides[5];
  word(s, "0");
  word(s, "5000");
  near(s.bars[1].h / s.bars[0].h, 4300 / 1200, 0.05, "true to size");
});

test("fields and points are drawn too", { skip }, () => {
  assert.equal(slides[6].areas.length, 1);
  assert.equal(slides[6].areas[0].fill, "rgb(15, 118, 110)");
  assert.equal(slides[7].dots.length, 3);
  const [a, b, c] = slides[7].dots;
  near(b.x - a.x, c.x - b.x, 1, "even steps to the right");
  near(a.y - b.y, b.y - c.y, 1, "even steps up");
});

// The rest needs no Mac.
const theme = themeOf(
  `<a:theme><a:clrScheme><a:dk1><a:sysClr val="windowText" lastClr="111111"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:accent1><a:srgbClr val="336699"/></a:accent1><a:accent2><a:srgbClr val="C04000"/></a:accent2></a:clrScheme><a:fontScheme><a:majorFont><a:latin typeface="Georgia"/></a:majorFont><a:minorFont><a:latin typeface="Verdana"/></a:minorFont></a:fontScheme></a:theme>`
);
const chartOf = (group, axes = "") => `<c:chartSpace><c:chart><c:plotArea>${group}${axes}</c:plotArea></c:chart></c:chartSpace>`,
  list = (tag, v) => `<c:${tag}><c:numRef><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${v.length}"/>${v.map((n, i) => (n === null ? "" : `<c:pt idx="${i}"><c:v>${n}</c:v></c:pt>`)).join("")}</c:numCache></c:numRef></c:${tag}>`,
  twoAxes = '<c:catAx><c:axId val="1"/><c:axPos val="b"/></c:catAx><c:valAx><c:axId val="2"/><c:axPos val="l"/></c:valAx>',
  ids = '<c:axId val="1"/><c:axId val="2"/>';

test("numbers are written as the file wants them", () => {
  for (const [v, code, want] of [
    [9.1, '0.0"%"', "9.1%"], [0.125, "0%", "13%"], [0.125, "0.0%", "12.5%"], [1234567, "#,##0", "1,234,567"], [2500, '$#,##0.0,"k"', "$2.5k"],
    [-3, "0;(0)", "(3)"], [-1200, "#,##0", "-1,200"], [0.5, "General", "0.5"], [0.1 + 0.2, "General", "0.3"], [12, "0.##", "12"], [12.5, "0.##", "12.5"],
    [1e6, '[$£-809]#,##0', "£1,000,000"], [46037, "mmm yy", "Jan 26"], [46037, "d mmmm yyyy", "15 January 2026"], [0, '#,##0;-#,##0;"none"', "none"], [5, '"Q"0', "Q5"]
  ])
    assert.equal(show(v, code), want, `${v} as ${code}`);
});

test("each number is written with the part of the format that is meant for it", () => {
  const short = '[>=1000000]0.0,,"M";[>=1000]0,"K";0',
    both = '[>=1000]0,"K";[<=-1000]-0,"K";0';
  for (const [v, code, want] of [
    // the part whose condition it meets, or the one that is left
    [5300, short, "5K"], [820000, short, "820K"], [2400000, short, "2.4M"], [640, short, "640"], [0, short, "0"], [-5300, short, "-5300"],
    [640, '[>=1000000]0.0,,"M";0,"K"', "1K"], [5300, '[<1000]0;0.0,"K"', "5.3K"], [640, '[<1000]0;0.0,"K"', "640"], [5300, '[Red][>=1000]0.0,"K";[Blue]0', "5.3K"],
    [5300, both, "5K"], [-5300, both, "-5K"], [-640, both, "-640"], [-2, "[<0](0);0", "(2)"], [7, '[=1]0" day";0" days"', "7 days"], [1, '[=1]0" day";0" days"', "1 day"],
    [5300, '[>=1000]0,"K"', "5K"], [640, '[>=1000]0,"K"', "640"], [640, '[>=1000000]0,,"M";[>=1000]0,"K"', "####"],
    // an empty part writes nothing
    [0, "#,##0;-#,##0;;", ""], [0, "0;-0;;@", ""], [0, "#,##0;;;", ""], [-5, "0%;;;", ""], [1200, "#,##0;;;", "1,200"], [-1200, "#,##0;-#,##0;;", "-1,200"], [5, ";;;", ""],
    // a part with an @ is for words
    [0, "0;-0;@", "0"], [5, "@", "5"],
    // General is a number in the middle of other words
    [12, 'General"%"', "12%"], [0.1 + 0.2, 'General" kg"', "0.3 kg"], [-5, 'General;"minus "General', "minus 5"], [-5, "[$-409]General", "-5"],
    // these have no conditions and nothing empty
    [-3, "0;0", "3"], [0, "0;(0)", "0"], [5, "", "5"], [5, '0";"', "5;"], [5, "0\\;", "5;"], [-5, "#,##0_);[Red](#,##0)", "(5)"], [-0.25, "0%", "-25%"]
  ])
    assert.equal(show(v, code), want, `${v} as ${code}`);
});

test("a chart writes its labels in thousands and millions, and nothing where the file wants nothing", () => {
  const labels = code => `<c:dLbls><c:numFmt formatCode="${code.replace(/"/g, "&quot;").replace(/>/g, "&gt;")}" sourceLinked="0"/><c:showVal val="1"/></c:dLbls>`,
    words = (code, v) =>
      [...chartSvg(
        chartOf(`<c:barChart><c:barDir val="col"/><c:ser><c:idx val="0"/>${labels(code)}${list("val", v)}</c:ser>${ids}</c:barChart>`, twoAxes.replace("</c:valAx>", '<c:delete val="1"/></c:valAx>')),
        theme, 400, 300
      ).matchAll(/<text[^>]*>([^<]*)</g)].map(m => m[1]);
  assert.deepEqual(words('[>=1000000]0.0,,"M";[>=1000]0,"K";0', [5300, 820000, 2400000, 640]).filter(t => !/^\d$/.test(t)), ["5K", "820K", "2.4M", "640"]);
  assert.deepEqual(words('#,##0" kg";;;', [5, 0, 7]).filter(t => !/^\d$/.test(t)), ["5 kg", "7 kg"]);
});

test("a label of two paragraphs has two lines", () => {
  const svg = chartSvg(
    chartOf(
      `<c:barChart><c:barDir val="col"/><c:ser><c:idx val="0"/><c:dLbls><c:dLbl><c:idx val="0"/><c:tx><c:rich><a:p><a:r><a:t>A third</a:t></a:r></a:p><a:p><a:r><a:t>fewer</a:t></a:r></a:p></c:rich></c:tx><c:dLblPos val="ctr"/><c:showVal val="1"/></c:dLbl><c:showVal val="0"/></c:dLbls>${list("val", [4, 6])}</c:ser>${ids}</c:barChart>`,
      twoAxes
    ), theme, 400, 300
  );
  const at = t => +svg.match(new RegExp(`<text[^>]* y="([\\d.]+)"[^>]*>${t}<`))?.[1];
  assert.ok(at("fewer") > at("A third") + 8, `${at("A third")} and ${at("fewer")}`);
});

test("a column below nothing hangs from the line, and a gap stays a gap", () => {
  const svg = chartSvg(chartOf(`<c:barChart><c:barDir val="col"/><c:ser><c:idx val="0"/>${list("val", [4, null, -4])}</c:ser>${ids}</c:barChart>`, twoAxes), theme, 400, 300),
    bars = [...svg.matchAll(/class="bar" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map(m => m.slice(1).map(Number));
  assert.equal(bars.length, 2);
  near(bars[0][1] + bars[0][3], bars[1][1], 0.1, "both touch the line");
  near(bars[0][3], bars[1][3], 0.1, "as long as each other");
});

test("theme colours keep the changes the deck makes to them", () => {
  const svg = chartSvg(chartOf(`<c:barChart><c:barDir val="col"/><c:ser><c:idx val="0"/><c:spPr><a:solidFill><a:schemeClr val="accent2"><a:lumMod val="50000"/><a:lumOff val="50000"/></a:schemeClr></a:solidFill></c:spPr>${list("val", [4])}</c:ser><c:ser><c:idx val="1"/>${list("val", [4])}</c:ser>${ids}</c:barChart>`, twoAxes), theme, 400, 300);
  assert.match(svg, /class="bar"[^>]*fill="#ff9560"/i);
  assert.match(svg, /class="bar"[^>]*fill="#c04000"/i);
});

test("a kind it cannot draw is named, not left blank", () =>
  assert.match(chartSvg(chartOf(`<c:stockChart><c:ser><c:idx val="0"/>${list("val", [4])}</c:ser></c:stockChart>`), theme, 400, 300), /PowerPoint chart \(stock\), not drawn here/)
);
