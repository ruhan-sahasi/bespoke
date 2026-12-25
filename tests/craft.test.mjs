// Each craft check gets a page that should trip it and a near miss that should not, plus the whole-page cases.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { contrast, fromOklch, oklch, parseHex } from "../skills/bespoke/scripts/lib/pixels.mjs";
import { fontClass, sameness, skeleton } from "../skills/bespoke/scripts/lib/judge.mjs";
import { bundledChromes, launch, pressAll, refused, repeats } from "../skills/bespoke/scripts/lib/chrome.mjs";
import { beforePress, neverSeen } from "../skills/bespoke/scripts/lib/collect.mjs";
import { P, four, quiet, tab, trips, view } from "./page.mjs";
import { tmp } from "./tmp.mjs";

// Several at a time in one Chrome.
// The programs this test has started itself.
const children = () => {
  try {
    return execFileSync("pgrep", ["-P", String(process.pid)], { encoding: "utf8" }).trim().split("\n").map(Number).filter(Boolean);
  } catch {
    return [];
  }
};

describe("craft", { concurrency: 5 }, () => {
  trips("craft: low-contrast", [`<p style="color:#aaa">${P}</p>`, ""], [`<p style="color:#555">${P}</p>`, ""]);
  trips(
    "craft: low-contrast",
    [
      `<div class="under"></div><p style="position:relative;color:#fff;top:-60px">${P}</p>`,
      ".under{height:80px;background:#ffe9a8}"
    ],
    [
      `<div class="under"></div><p style="position:relative;color:#fff;top:-60px">${P}</p>`,
      ".under{height:80px;background:#123}"
    ]
  );

  trips(
    "craft: overlapping-text",
    [`<p style="margin:0">${P}</p><p style="margin-top:-20px">${P}</p>`, ""],
    [`<p>${P}</p><p>${P}</p>`, ""]
  );

  trips(
    "craft: clipped-text",
    [`<div style="height:40px;overflow:hidden;width:300px"><p>${P}</p></div>`, ""],
    [`<div style="overflow:hidden;width:300px"><p>${P}</p></div>`, ""]
  );

  trips(
    "craft: straight-quotes",
    [`<p>It's the reader's choice.</p>`, ""],
    [`<p>It’s the reader’s choice, 5'10" tall.</p><pre>'a' "b"</pre>`, "pre{font-family:Menlo,monospace}"]
  );

  // Whoever learns from a working writes it down again, one step to a line. A break that somebody put there is meant.
  trips(
    "craft: broken-formula",
    [`<p style="width:96px;font:18px Georgia">Demand is <b>P = 100 − 2Q</b> here.</p>`, ""],
    [
      `<p style="width:96px;font:18px Georgia">Demand is <b style="white-space:nowrap">P = 100 − 2Q</b> here.</p><p style="width:96px;font:18px Georgia">P = 60<br>= 20 + 40</p><p style="width:96px;font:18px Georgia">Open Monday – Friday − or not, x = 1</p><pre style="width:96px;white-space:pre-wrap">let price = 100 - 2 * q</pre>`,
      ""
    ]
  );
  trips(
    "craft: broken-formula",
    [`<p style="width:150px;font:18px Georgia">What is left for the seller is 68 − 16 = 52 dollars.</p>`, ""],
    [`<p style="width:640px;font:18px Georgia">What is left for the seller is 68 − 16 = 52 dollars.</p>`, ""]
  );

  // Georgia has only old-style figures; Hoefler Text has both kinds.
  trips(
    "craft: low-figures",
    [`<p style="font:20px Georgia">Two nights cost $500 for each of you.</p>`, ""],
    [
      `<p style="font:20px Georgia">The river first burned in 1868, long before anybody minded.</p><p style="font:20px Arial">Two nights cost $500 for each of you.</p><p style="font:20px 'Hoefler Text';font-variant-numeric:lining-nums">Two nights cost $500.</p>`,
      ""
    ]
  );

  trips(
    "craft: low-figures",
    [`<table style="font:18px Georgia"><tr><td>Last bus</td><td>10:30</td></tr></table>`, ""],
    [`<table style="font:18px Verdana"><tr><td>Last bus</td><td>10:30</td></tr></table>`, ""]
  );

  trips(
    "craft: tiny-text",
    [`<p style="font-size:9px">${P}</p>`, ""],
    [`<p style="font-size:15px">H<sub style="font-size:10px">2</sub>O ${P}</p>`, ""]
  );

  trips(
    "craft: sideways-scroll",
    [`<div style="width:1700px;background:#eee">${P}</div>`, ""],
    [`<div style="overflow-x:auto"><div style="width:1700px;background:#eee">${P}</div></div>`, ""]
  );

  trips(
    "craft: broken-image",
    [`<img src="nothing-here.png" width="200" height="100">`, ""],
    [
      `<img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='100'%3E%3Crect width='200' height='100' fill='teal'/%3E%3C/svg%3E" alt="" width="200" height="100">`,
      ""
    ]
  );

  trips(
    "craft: hyphen-minus",
    [`<p>Margin was -3.9% last year.</p>`, ""],
    [`<p>Margin was −3.9% in 2024-25, on page 10-12.</p>`, ""]
  );

  trips(
    "craft: long-lines",
    [`<p>${P} ${P} ${P} ${P}</p>`, ""],
    [`<p style="max-width:34em">${P} ${P} ${P} ${P}</p>`, ""]
  );

  quiet(
    "words on a panel painted in the text colour can be read",
    "craft: low-contrast",
    `<svg width="600" height="120" style="color:#14304f"><rect width="600" height="120" fill="currentColor"/><text x="30" y="70" font-size="30" fill="#fff">White words on navy</text></svg><div style="color:#14304f;border-left:300px solid;height:60px;width:0"><p style="color:#fff;margin:0 0 0 -290px;width:270px">White words on a border</p></div>`
  );

  trips(
    "craft: steep-words",
    [
      `<h1 style="font-size:84px">Two corners cost a second a lap</h1><svg width="900" height="600"><text transform="translate(200 500) rotate(-68)" font-size="32">brakes too early</text><g transform="rotate(80 500 200)"><text x="500" y="200" font-size="32">turns in late</text></g></svg><p style="writing-mode:vertical-rl;font-size:32px">Seconds lost</p>`
    ],
    [
      `<h1 style="font-size:84px">Two corners cost a second a lap</h1><svg width="900" height="600"><text transform="translate(200 500) rotate(-20)" font-size="32">brakes too early</text><text x="500" y="200" font-size="32">turns in late</text><text transform="translate(100 500) rotate(-90)" font-size="32">s</text></svg><p style="font-size:32px;transform:rotate(180deg)">Seconds lost</p>`
    ],
    { kind: "slides", w: 1920, h: 1080, u: 2 }
  );

  trips(
    "craft: almost-aligned",
    [`<h2 style="margin-left:0">Heading here</h2><p style="margin-left:3px">${P}</p><p>${P}</p>`, ""],
    [`<h2>Heading here</h2><p>${P}</p><p>${P}</p>`, ""]
  );

  quiet(
    "very large letters hang a few pixels out so that they line up by eye",
    "craft: almost-aligned",
    `<h1 style="margin:0 0 0 -4px">we work</h1><h2 style="margin:0 0 0 -4px;font-size:90px">for real</h2><p>${P}</p><p>${P}</p>`,
    "h1{font:700 150px/1 Arial,sans-serif}"
  );

  trips(
    "craft: nameless-control",
    [`<button><svg width="20" height="20"><circle cx="10" cy="10" r="8"/></svg></button>`, ""],
    [
      `<button aria-label="Close"><svg width="20" height="20"><circle cx="10" cy="10" r="8"/></svg></button>`,
      ""
    ]
  );

  trips(
    "craft: tiny-target",
    [`<button style="height:18px;padding:0">Go</button>`, ""],
    [`<button style="height:48px">Go</button><p>See <a href="#x">the note</a> below.</p>`, ""],
    { w: 390, h: 800 }
  );

  // Letters, not line boxes: a caption tucked under a big figure is fine, one that runs into it is not.
  trips(
    "craft: overlapping-text",
    [
      `<div><b>$1,500</b><span>a month for one robot</span></div>`,
      "b{display:block;font:800 96px/0.5 Georgia,serif}span{display:block}"
    ],
    [
      `<div><b>$1,500</b><span>a month for one robot</span></div>`,
      "b{display:block;font:800 96px/0.86 Arial,sans-serif}span{display:block}"
    ]
  );

  trips(
    "craft: heading-adrift",
    [`<h2>Before</h2><p>${P}</p><h2>After</h2><p>${P}</p>`, "h2{font-size:24px;margin:8px 0 30px}p{margin:0}"],
    [`<h2>Before</h2><p>${P}</p><h2>After</h2><p>${P}</p>`, "h2{font-size:24px;margin:40px 0 8px}p{margin:0}"]
  );

  // What is seen first from arm's length. A title in the size of a heading leaves a sheet of even grey.
  const sheet = `<h1>Reading room</h1>${`<h2>Hours</h2><p>${P}</p>`.repeat(5)}`,
    base = "h2{font-size:22px}p{font-size:16px}";
  trips(
    "craft: quiet-title",
    [sheet, `${base}h1{font:700 38px Georgia}`],
    [sheet, `${base}h1{font:700 52px Georgia}`]
  );
  quiet("a light title has to be larger still, and is", "craft: quiet-title", sheet, `${base}h1{font:300 66px Georgia}`);
  quiet("one huge figure can be what is seen first", "craft: quiet-title", `<p style="font-size:90px;margin:0">40</p>${sheet}`, `${base}h1{font:700 30px Georgia}`);
  quiet("a piece of few words is led by its picture", "craft: quiet-title", `<h1>Reading room</h1><p>${P}</p><p>Open from nine.</p>`, "h1{font:700 30px Georgia}");
  const short = `<h1>Reading room</h1>${"<h2>Hours</h2><p>Open from nine until late.</p>".repeat(14)}`;
  trips(
    "craft: quiet-title",
    [short, `${base}h1{font:700 38px Georgia}`],
    [short, `${base}h1{font:700 52px Georgia}`]
  );
  test("a phone has less room for a loud title", async () => {
    const at = async w => (await view(sheet, { w, h: 844, css: `${base}h1{font:700 44px Georgia}` })).craft["quiet-title"];
    assert.ok(!(await at(390)));
    assert.ok(await at(1440));
  });
  test("a tool may have a quieter title than a sheet", async () => {
    const at = async (size, kind) => (await view(sheet, { kind, css: `${base}h1{font:700 ${size}px Georgia}` })).craft["quiet-title"];
    assert.ok(!(await at(40, "app")));
    assert.ok(await at(40, "print"));
    assert.ok(await at(30, "app"));
  });

  // What a heading belongs to may be a picture, a chart or a row of panels.
  const below = inner => `<p>The last lines of the part before this one stand here.</p><h2 style="margin:40px 0 10px">How it goes</h2>${inner}<p>The words come after the picture.</p>`;
  quiet("a heading right above its drawing is not adrift", "craft: heading-adrift", below(`<svg width="600" height="240" viewBox="0 0 60 24"><path d="M2 20L20 4L40 18L58 6" fill="none" stroke="#111"/></svg>`));
  quiet(
    "a heading beside its text is not adrift",
    "craft: heading-adrift",
    ["Problem", "Goal", "Users"].map(h => `<section><h2>${h}</h2><p>${P} ${P}</p></section>`).join(""),
    "section{display:grid;grid-template-columns:160px 1fr;margin-top:14px}h2{font-size:20px;margin:0}p{margin:0}"
  );
  quiet(
    "a tightly set heading in a face with tall letter boxes is not adrift",
    "craft: heading-adrift",
    `<p>${P}</p><h2>Users</h2><p>Three to five people sharing a kitchen.</p><footer>Page one of two</footer>`,
    "h2{font:800 44px/34px Arial,sans-serif;margin:24px 0 0}p{font-size:16px;line-height:18px;margin:0}footer{margin-top:80px}"
  );
  quiet(
    "a heading right above its formula is not adrift",
    "craft: heading-adrift",
    `<p>${P}</p><h2>Sum of an arithmetic run</h2><div class="f"><math display="block"><mi>S</mi><mo>=</mo><mfrac><mrow><mi>n</mi><mo>(</mo><mi>a</mi><mo>+</mo><mi>l</mi><mo>)</mo></mrow><mn>2</mn></mfrac></math></div><p>${P}</p>`,
    "h2{font-size:24px;margin:26px 0 6px}p{margin:0}.f{margin:0 0 30px}math{font-size:22px}"
  );
  quiet("a heading right above its photograph is not adrift", "craft: heading-adrift", below(`<img alt="A pond" width="600" height="240" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='240'%3E%3Crect width='600' height='240' fill='green'/%3E%3C/svg%3E">`));

  test("words kept for screen readers are not measured", async () => {
    const { v, craft } = await view(`<h1>Fares<span class="sr"> for ferries leaving in winter</span></h1><p>${P}</p>`, {
      css: ".sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}"
    });
    assert.ok(!v.texts.some(t => /leaving in winter/.test(t.text)));
    assert.ok(!craft["clipped-text"]);
  });

  test("a formula in a sentence is part of the sentence", async () => {
    const m = "<math><mfrac><mn>10</mn><mn>14</mn></mfrac><mo>=</mo><mi>n</mi></math>";
    const { craft } = await view(`<h2>Odds</h2><p>The chance is ${m} of ${m} once the first card ${m} is out, and it is written down before the second card is drawn from the pack.</p>`);
    assert.deepEqual(Object.keys(craft).filter(k => /overlap|tiny|adrift|small/.test(k)), []);
  });

  // A highlighted phrase in a box of its own parts the sentence in two. What is behind the phrase is not behind the rest.
  const SAID = `<h1>Interview</h1><p>You said <mark>it basically all worked out in the end</mark> How?</p>`;
  trips(
    "craft: low-contrast",
    [SAID, "body{background:#104b50;color:#fff}mark{display:inline-block;background:#fffaf0;color:#fff}"],
    [SAID, "body{background:#104b50;color:#fff}mark{display:inline-block;background:#fffaf0;color:#1c0f0a}"]
  );

  // A drawing laid over the end of a sentence, and the same one beside it.
  const mic = x => `<h1>Say it out loud</h1><p class="t">She wanted to skip testing, and it basically all worked out.</p><svg style="left:${x}px" width="160" height="60" viewBox="0 0 160 60"><path d="M0 10h160v40H0z" fill="#889"/></svg>`,
    ASIDE = "body{position:relative}.t{font-size:26px;width:760px;margin:0}svg{position:absolute;top:75px;pointer-events:none}";
  trips("craft: covered-text", [mic(480), ASIDE], [mic(900), ASIDE]);
  quiet(
    "a drawing behind the words covers nothing",
    "craft: covered-text",
    `<div style="position:relative"><svg style="position:absolute;inset:0" width="700" height="120"><path d="M0 0h700v120H0z" fill="#fd3"/></svg><p style="position:relative">${P}</p></div>`
  );

  // One rule, its formula and a note side by side, with less or more room for the formula.
  const STRONG = `<div class="r"><b>Strong</b><div><math><mi>P</mi><mo>(</mo><mn>1</mn><mo>)</mo><mo>,</mo><mo>…</mo><mo>,</mo><mi>P</mi><mo>(</mo><mi>k</mi><mo>)</mo><mo>⇒</mo><mi>P</mi><mo>(</mo><mi>k</mi><mo>+</mo><mn>1</mn><mo>)</mo></math></div><div>Check as many first cases as the step reaches back.</div></div>`;
  trips(
    "craft: overlapping-text",
    [STRONG, ".r{display:grid;grid-template-columns:90px 120px 1fr;font-size:20px}"],
    [STRONG, ".r{display:grid;grid-template-columns:90px 420px 1fr;font-size:20px}"]
  );
  trips(
    "craft: clipped-text",
    [STRONG, ".r{font-size:20px}.r>div:nth-child(2){width:120px;overflow:hidden}"],
    [STRONG, ".r{font-size:20px}.r>div:nth-child(2){width:420px;overflow:hidden}"]
  );

  // Only the last line of a title can touch what stands below it, and only if something hangs from it.
  const TIGHT = "h1{font:400 90px/.86 Georgia,serif;margin:0}.s{margin:-6px 0 0;font:700 16px/1 Georgia,serif}";
  trips(
    "craft: overlapping-text",
    [`<h1>Trading terms<br>to keep going</h1><p class="s">Spread: 10 cents</p>`, TIGHT],
    [`<h1>Trading terms<br>to know cold</h1><p class="s">Spread: 10 cents</p>`, TIGHT]
  );

  const wide = extra => `<div class="page"><h2>Opening hours</h2><p>${P}</p>${extra}</div>`,
    LANDSCAPE = "body{margin:0}.page{width:1056px;height:816px;padding:40px;box-sizing:border-box}.t{width:1400px;background:#cde}";
  trips(
    "craft: sideways-scroll",
    [wide(`<div class="t">A table far too wide for the sheet</div>`), LANDSCAPE],
    [wide(""), LANDSCAPE],
    { kind: "print", w: 1000, h: 1300, u: 96 / 72 }
  );

  trips(
    "craft: low-contrast",
    [
      `<p>Test 0, 1 and −1 <mark>before anything else</mark> and then read on.</p>`,
      "body{background:#14161c;color:#f3f2ed}mark{background:#ffe91a;color:#f3f2ed}"
    ],
    [
      `<p>Test 0, 1 and −1 <mark>before anything else</mark> and then read on.</p>`,
      "body{background:#14161c;color:#f3f2ed}mark{background:#ffe91a;color:#111}"
    ]
  );

  trips(
    "craft: overlapping-text",
    [
      `<p>Take x = <span class="s">a value</span> and stop here for now.</p>`,
      "p{position:relative;font-size:24px}.s{position:absolute;left:40px;top:4px}"
    ],
    [
      `<p>Take x = <span class="s">a value</span> and stop here for now.</p>`,
      "p{font-size:24px}.s{display:inline-block;border-bottom:1px dotted;padding:0 6px}"
    ]
  );

  test("the hidden window is taller than the pictures taken of it, and a sparse dark repeat is noticed", async () => {
    // Chrome's own window was 469px tall. When it was slow to grow, a tall picture came back as that strip over and over.
    const b = await launch();
    try {
      const p = await b.newPage();
      assert.ok(p.inside > 4000, `only ${p.inside}px tall`);
      await p.size(720, 900);
      const dark = strip => `<!doctype html><style>body{margin:0;background:#151c18;color:#dfe6e0;font:15px/1.4 Helvetica}div{height:469px;overflow:hidden;padding:0 20px}h1{font-size:28px}</style>${strip}`,
        one = i => `<div><p>Datadog, Inc. ${i ? "quarter " + i : ""}</p><h1>Our methods average ${128 + i * 7}</h1><p>Only the sum of the parts is above the price${i ? " in year " + i : ""}.</p></div>`;

      const see = async html => {
        await p.goto(`data:text/html,${encodeURIComponent(dark(html))}`, { settle: 20 });
        const e = await p.cmd("Page.captureScreenshot", {
          format: "jpeg",
          quality: 82,
          clip: { x: 0, y: 0, width: 720, height: 1800, scale: 1 },
          captureBeyondViewport: true
        });
        return p.eval(`(${repeats})(${JSON.stringify(e.data)}, "image/jpeg", 469)`);
      };

      assert.equal(await see([0, 0, 0, 0].map(one).join("")), 469);
      assert.equal(await see([0, 1, 2, 3].map(one).join("")), 0);
    } finally {
      await b.close();
    }
  });

  test("a picture that repeats its first screenful is noticed", async () => {
    const b = await launch(),
      p = await b.newPage();
    await p.size(390, 844);

    const see = async html => {
      await p.goto(
        `data:text/html,${encodeURIComponent(`<!doctype html><style>body{margin:20px;font:18px/1.5 Georgia}</style>${html}`)}`,
        { settle: 20 }
      );
      const d = await p.shot({ clip: { x: 0, y: 0, width: 390, height: 1190 } }),
        e = await p.cmd("Page.captureScreenshot", {
          format: "png",
          clip: { x: 0, y: 0, width: 390, height: 3000, scale: 1 },
          captureBeyondViewport: true
        });
      assert.ok(d.length);
      return p.eval(`(${repeats})(${JSON.stringify(e.data)}, "image/png")`);
    };

    const lines = n =>
      Array.from({ length: n }, (_, i) =>
        `<p>${"The ferry leaves at ".repeat(1 + i % 3)}${i * 7 % 60} past ${i} and carries ${i * i} people.</p>`
      ).join("");

    assert.equal(await see(lines(60)), 0);
    assert.ok(Math.abs(await see(`<div style="height:420px;overflow:hidden">${lines(9)}</div>`.repeat(8)) - 420) <= 2);
    await b.close();
  });

  test("every typeface named for a Mac is one that Chrome draws there", { skip: process.platform !== "darwin" }, async () => {
    const data = f => JSON.parse(readFileSync(new URL(`../skills/bespoke/data/${f}`, import.meta.url), "utf8")),
      names = new Set(),
      collect = o => {
        if (typeof o?.mac === "string") names.add(o.mac);
        if (o && typeof o === "object") Object.values(o).forEach(collect);
      };
    collect(data("systems.json"));
    collect(data("fonts.json"));
    assert.ok(names.size > 20);
    const p = await tab(),
      list = [...names],
      f = join(tmp("mac-names"), "names.html");
    writeFileSync(f, `<!doctype html><meta charset="utf-8">${list.map((n, i) => `<p id="n${i}" style="font:30px '${n}'">Hamburgefonts 123</p>`).join("")}`);
    await p.goto(pathToFileURL(f).href);
    await p.cmd("DOM.enable");
    await p.cmd("CSS.enable");
    const { root } = await p.cmd("DOM.getDocument", { depth: 0 }),
      plain = s => s.toLowerCase().replace(/[^a-z0-9]/g, ""),
      wrong = [];
    for (const [i, n] of list.entries()) {
      const { nodeId } = await p.cmd("DOM.querySelector", { nodeId: root.nodeId, selector: `#n${i}` }),
        { fonts } = await p.cmd("CSS.getPlatformFontsForNode", { nodeId }),
        got = plain(fonts.sort((x, y) => y.glyphCount - x.glyphCount)[0]?.familyName || "");
      if (!got || (!plain(n).includes(got) && !got.includes(plain(n)))) wrong.push(`${n} shows as ${got}`);
    }
    await p.close();
    assert.deepEqual(wrong, []);
  });

  test("nothing of the browser stays in the temporary folder once it is closed", { skip: process.platform === "win32" }, async () => {
    const mine = () =>
        readdirSync(tmpdir()).filter(n => {
          try {
            return n.startsWith("bespoke-chrome-") && readFileSync(join(tmpdir(), n, "bespoke-script-and-browser"), "utf8").startsWith(`${process.pid} `);
          } catch {
            return false;
          }
        }),
      before = mine(),
      b = await launch(),
      [profile] = mine().filter(n => !before.includes(n)),
      own = dirname(readlinkSync(join(tmpdir(), profile, "SingletonSocket"))); // Chrome makes a second folder for itself
    assert.ok(existsSync(own));
    await b.close();
    assert.ok(!existsSync(join(tmpdir(), profile)));
    assert.ok(!existsSync(own), own);
  });

  test("many checks at once take turns, and a place left by a crashed one is freed without upsetting the others", async () => {
    const dir = tmp("turns"),
      log = join(dir, "log");
    mkdirSync(join(dir, "slots", "0"), { recursive: true });
    mkdirSync(join(dir, "slots", "1"));
    for (const i of [0, 1]) writeFileSync(join(dir, "slots", String(i), "pid"), "999999");
    writeFileSync(log, "");
    const lib = new URL("../skills/bespoke/scripts/lib/chrome.mjs", import.meta.url).href,
      job = `import { takeSlot } from ${JSON.stringify(lib)}; import { appendFileSync } from "node:fs"; for (let i = 0; i < 6; i++) { const free = await takeSlot(${JSON.stringify(join(dir, "slots"))}, 2, 5); appendFileSync(${JSON.stringify(log)}, "+"); await new Promise(r => setTimeout(r, 4)); appendFileSync(${JSON.stringify(log)}, "-"); free(); }`;
    const ends = await Promise.all(
      Array.from({ length: 8 }, () =>
        new Promise(r => {
          const c = spawn(process.execPath, ["--input-type=module", "-e", job], {
            stdio: ["ignore", "ignore", "pipe"]
          });
          let e = "";
          c.stderr.on("data", d => (e += d));
          c.on("close", code => r([code, e]));
        })
      )
    );
    for (const [code, e] of ends) assert.equal(code, 0, e);
    let now = 0,
      most = 0;
    for (const c of readFileSync(log, "utf8")) {
      now += c === "+" ? 1 : -1;
      most = Math.max(most, now);
    }
    assert.ok(most <= 3, `${most} at once`);
    assert.equal(now, 0);
  });

  const trio = align =>
    [
      `<div class="three"><div><h3>A bakery chain</h3><p>Helped them choose where to open the next shop in town.</p></div><div><h3>A nonprofit</h3><p>Cut the form that people fill in from forty questions to twelve.</p></div><div><h3>A drinks maker</h3><p>Set a price.</p></div></div>`,
      `.three{display:grid;grid-template-columns:repeat(3,220px);gap:40px;align-items:${align}}h3{font-size:26px;margin:0}p{margin:4px 0}`
    ];
  trips("craft: dropped-one", trio("center"), trio("start"));
  quiet(
    "steps that go down one by one are meant",
    "craft: dropped-one",
    `<div class="three"><h3>First</h3><h3 style="margin-top:20px">Second</h3><h3 style="margin-top:40px">Third</h3></div>`,
    ".three{display:flex;gap:60px}h3{font-size:26px;margin:0}"
  );

  const sign = (w, extra = "") =>
    `<svg viewBox="0 0 400 200" width="800" height="400"><rect x="0" y="0" width="400" height="200" fill="#e9b44c"/>${extra}<rect x="${100 - w / 2}" y="60" width="${w}" height="30" fill="#fff"/><text x="100" y="82" font-size="20" text-anchor="middle" font-family="Georgia">Bakery</text></svg>`;
  trips("craft: spilling-label", [sign(48), ""], [sign(90), ""]);
  quiet("a word far wider than a mark behind it is not on it", "craft: spilling-label", sign(14));

  // Words at an angle, as on the rim of a dial or along the streets of a map.
  const dial = (turn, x) =>
    `<svg viewBox="0 0 400 200" width="800" height="400" font-family="Georgia" font-size="12"><text transform="translate(200 100) rotate(${turn})" text-anchor="middle">3 minutes</text><text x="${x}" y="104" text-anchor="end">follow-up</text></svg>`;
  trips("craft: overlapping-text", [dial(90, 206), ""], [dial(90, 192), ""]);
  quiet(
    "streets that run side by side at a slant do not touch",
    "craft: overlapping-text",
    `<svg viewBox="0 0 400 300" width="800" height="600" font-family="Georgia" font-size="12"><g transform="rotate(-40 200 150)"><text x="120" y="140">Station Road North</text><text x="120" y="158">Old Harbour Street</text></g></svg>`
  );

  const label = (under, more = "", over = "") =>
    `<svg viewBox="0 0 400 200" width="800" height="400"><rect width="400" height="200" fill="#fff"/>${under}<text x="100" y="100" font-size="11" font-family="Georgia"${more}>Limit buy 200 @ 99.98</text>${over}</svg>`;
  const line = '<path d="M170 60 L190 140" stroke="#a03" stroke-width="1.5" fill="none"/>',
    clear = ' stroke="#fff" stroke-width="5" paint-order="stroke"';
  trips("craft: crossed-words", [label(line), ""], [label(line.replace("M170 60 L190", "M230 60 L250")), ""]);
  test("a line drawn over a name that clears its own ground still counts", async () => {
    const { craft } = await view(label("", clear, line));
    assert.equal(craft["crossed-words"]?.count, 1);
  });
  for (const [name, body, css] of [
    ["a marker behind a few of the words", `<p>${P} <span style="background:linear-gradient(transparent 40%,#ffe45c 40%)">open until ten</span> and then no more.</p>`],
    ["a dark tag inside a sentence", `<p>The door is <b style="background:#111;color:#fff;padding:0 4px">shut</b> on Sundays.</p>`],
    ["a small drawing between two words", `<p>The bus <svg width="30" height="14" style="vertical-align:middle"><rect width="30" height="14" fill="#a03"/></svg> stops at the gate.</p>`],
    ["a rule under a line of words", `<p style="border-bottom:2px solid #111;line-height:1.1">Where the bus stops</p>`],
    ["a name that clears its own ground", label(line, clear)]
  ])
    quiet(`${name} runs through nothing`, "craft: crossed-words", body, css);

  test("words that wait for their stop in a scene are not faint, but faint words on a bar are", async () => {
    const stage = `<section style="height:2200px"><div style="position:sticky;top:0;height:800px"><h2>The lid goes down</h2><p style="opacity:.2">${P}</p></div></section>`,
      [scene, bar] = await Promise.all([stage, `<div style="position:sticky;top:0;height:60px;background:#fff"><p style="opacity:.2">${P}</p></div><p>${P}</p>`].map(async body => (await view(body)).craft));
    assert.equal(scene["low-contrast"], undefined, JSON.stringify(scene["low-contrast"]));
    assert.equal(bar["low-contrast"]?.count, 1);
  });

  test("words that lie under a bar for a moment are neither faint nor hidden", async () => {
    const lines = `<p>${P}</p>`.repeat(24),
      bar = (ink, how = "position:fixed;bottom:0") =>
        `<div style="${how};left:0;right:0;height:110px;text-align:right;background:#111;color:${ink};pointer-events:none">Hide my lines</div>`,
      wall = `<div style="position:fixed;inset:0;z-index:-1;background:#444"></div>`,
      [fixed, sticky, faint, dim, dark] = await Promise.all(
        [
          lines + bar("#fff"),
          lines + bar("#fff", "position:sticky;bottom:0"),
          `<p style="color:#ccc">${P}</p>` + lines + bar("#fff"),
          lines + bar("#333"),
          wall + `<p>${P}</p>`
        ].map(async body => (await view(body)).craft)
      );
    for (const c of [fixed, sticky]) {
      assert.equal(c["low-contrast"], undefined, JSON.stringify(c["low-contrast"]));
      assert.equal(c["covered-text"], undefined, JSON.stringify(c["covered-text"]));
    }
    assert.equal(faint["low-contrast"]?.count, 1);
    assert.equal(dim["low-contrast"]?.count, 1); // the words on the bar itself still count
    assert.equal(dark["low-contrast"]?.count, 1); // and so does a wall that stays behind the words
  });

  test("a picture that Chrome refuses is asked for again, and then with a new browser", async () => {
    let n = 0;
    const no = () => { n++; throw new Error("Unable to capture screenshot"); };
    assert.equal(await refused(() => (n < 2 ? no() : "picture"), 1), "picture");
    assert.equal(n, 2);
    n = 0;
    await assert.rejects(refused(no, 1), e => e.constructor.name === "NoBrowser" && /would not take the picture/.test(e.message));
    assert.equal(n, 5);
    n = 0;
    await assert.rejects(refused(() => { n++; throw new Error("Something else"); }, 1), /Something else/);
    assert.equal(n, 1);
  });

  test("a browser that dies says so at once, instead of blaming the page", async () => {
    const before = new Set(children()),
      b = await launch(),
      p = await b.newPage(),
      mine = children().filter(id => !before.has(id)),
      waits = p.eval("new Promise(() => {})"),
      since = Date.now();
    assert.ok(mine.length, "no browser of our own was found");
    setTimeout(() => mine.forEach(id => process.kill(id, "SIGKILL")), 100);
    await assert.rejects(waits, /browser closed/i);
    await assert.rejects(p.eval("1"), /browser closed/i);
    assert.ok(Date.now() - since < 10_000);
    await b.close();
  });

  test("a browser kept by Playwright or Puppeteer is found when Chrome is not installed", () => {
    const home = tmp("home"),
      put = p => {
        const f = join(home, p);
        mkdirSync(dirname(f), { recursive: true });
        writeFileSync(f, "");
        return f;
      };

    assert.deepEqual(bundledChromes(home, []), []);
    put(".cache/ms-playwright/chromium_headless_shell-1200/chrome-linux/headless_shell");
    put(".cache/ms-playwright/chromium-990/chrome-linux/chrome");
    const best = put(".cache/ms-playwright/chromium-1200/chrome-linux/chrome"),
      pup = put(".cache/puppeteer/chrome/linux-131.0.1/chrome-linux64/chrome");
    const found = bundledChromes(home, []);
    assert.equal(found[0], best);
    assert.ok(found.includes(pup));
    assert.equal(found.length, 4);
  });

  test("colour maths", () => {
    assert.ok(Math.abs(contrast([255, 255, 255], [0, 0, 0]) - 21) < 0.01);
    assert.ok(Math.abs(contrast([255, 255, 255], [118, 118, 118]) - 4.54) < 0.02);
    for (const h of ["#d97757", "#1e356a", "#f4f1ea", "#00aa55"])
      assert.deepEqual(fromOklch(oklch(parseHex(h))).rgb, parseHex(h));
    assert.equal(fontClass('"Space Mono", monospace'), "mono");
    assert.equal(fontClass("Bitter, serif"), "serif");
    assert.equal(fontClass('"Source Sans 3", sans-serif'), "sans");
  });

  test("closed details are not measured", async () => {
    const { v, craft: c } = await view(`<details><summary>More</summary><p>${P}</p></details><p>${P}</p>`);
    assert.equal(v.texts.filter(t => t.text.startsWith("The town")).length, 1);
    assert.ok(!c["overlapping-text"]);
  });

  test("a plain page has no signs worth failing", async () => {
    const r = await view(
      `<h1>Reading room</h1><p style="max-width:34em">${P}</p><h2>Hours</h2><table><tr><td>Monday</td><td>9 to 6</td></tr><tr><td>Tuesday</td><td>9 to 8</td></tr></table>`,
      { css: "h1{font-size:40px}" }
    );
    assert.ok(Object.values(r.signs).reduce((n, s) => n + s.points, 0) < 2, JSON.stringify(r.signs));
    assert.deepEqual(Object.values(r.craft).filter(f => f.level === "fail"), []);
  });

  test("same skeleton, new paint counts as the same arrangement", async () => {
    const body = `<h1>Title words</h1><p>${P}</p>${four("c")}<h2>Next part</h2><p>${P}</p>${four("c")}`,
      grid = ".row{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}.c{padding:16px;";
    const a = await view(body, { css: grid + "background:#eee}h1{font-size:50px}" }),
      b = await view(body, {
        css: grid + "background:#123;color:#fff}h1{font-size:56px;font-family:Arial}body{background:#fe9}"
      });
    const c = await view(`<table>${Array.from({ length: 9 }, (_, i) => `<tr><td>${i}</td><td>Row words</td></tr>`).join("")}</table><p>${P}</p>`);
    assert.ok(sameness(skeleton(a.v, { u: 1 }), skeleton(b.v, { u: 1 })) > 0.8);
    assert.ok(sameness(skeleton(a.v, { u: 1 }), skeleton(c.v, { u: 1 })) < 0.5);
  });

  const drawing = (inside, more = "") => `<p>${P}</p><svg width="200" height="120" viewBox="0 0 200 120" ${more}>${inside}</svg><p>${P}</p>`;
  trips(
    "craft: clipped-drawing",
    [drawing(`<rect width="200" height="120" fill="#fd3" stroke="#111" stroke-width="6"/>`), ""],
    [drawing(`<rect x="3" y="3" width="194" height="114" fill="#fd3" stroke="#111" stroke-width="6"/>`), ""]
  );
  quiet(
    "a line that runs from edge to edge is not a clipped drawing",
    "craft: clipped-drawing",
    drawing(
      `<path d="M0 60C50 20 100 100 200 60" fill="none" stroke="#111" stroke-width="6" stroke-linecap="round"/><path d="M-10 90H210V140H-10Z" fill="#393"/>`
    )
  );
  quiet(
    "a drawing may run off the edge of its panel",
    "craft: clipped-drawing",
    `<div style="background:#246;width:200px;height:120px">${drawing(`<circle cx="100" cy="120" r="60" fill="#fd3" stroke="#111" stroke-width="6"/><circle cx="0" cy="40" r="30" fill="#fd3" stroke="#111" stroke-width="6"/>`).match(/<svg.*svg>/)[0]}</div>`
  );
  quiet(
    "a drawing that may spill is not clipped",
    "craft: clipped-drawing",
    drawing(`<rect width="200" height="120" fill="#fd3" stroke="#111" stroke-width="6"/>`, `style="overflow:visible"`)
  );

  // A drawing is scaled to its place, and its letters with it.
  const chart = (box, width, size) => `<p>${P}</p><svg viewBox="${box}" style="width:${width}px;display:block"><text x="4" y="${size * 2}" font-size="${size}" letter-spacing="${size / 10}">January in the hall</text></svg>`;
  trips("craft: tiny-text", [chart("0 0 1400 400", 350, 14), ""], [chart("0 0 100 40", 1000, 6), ""]);
  test("letters in a drawing are measured at the size they are shown", async () => {
    const { v } = await view(chart("0 0 100 40", 1000, 6)),
      t = v.texts.find(t => t.svg);
    assert.ok(Math.abs(t.size - 60) < 0.5, `${t.size}px`);
    assert.equal(t.spacing, 0.1);
  });

  // Two sides of a card in one place, and cards in a pile: only what can be seen counts.
  const CARD = ".in{position:relative;width:400px;height:200px;transform-style:preserve-3d}.f{position:absolute;inset:0;padding:20px;background:#fff;border:1px solid #111;backface-visibility:hidden}.b{transform:rotateY(180deg)}",
    card = `<div class="in"><div class="f">What does a bleed valve let out of the radiator?</div><div class="f b">Trapped air, so that hot water can fill it.</div></div>`;
  quiet("the back of a card that shows its front is not printed over it", "craft: overlapping-text", card, CARD);
  test("a card that was turned over shows its back", async () => {
    for (const turn of ["transform:rotateY(180deg)", "rotate:y 180deg"]) {
      const { v } = await view(card, { css: `${CARD}.in{${turn}}` });
      assert.deepEqual(v.texts.map(t => t.text.slice(0, 7)), ["Trapped"], turn);
    }
  });
  const PILE = ".in{position:relative;width:400px;height:200px;margin-top:1500px}.f{position:absolute;inset:0;padding:20px;background:#fff;color:#111}.f+.f{background:#123;color:#fff}.in.off .f{pointer-events:none}.w{position:absolute;left:20px;top:24px}";
  for (const [cls, why] of [["in", ""], ["in off", ", even where nothing can be clicked"]])
    test(`words under a card in a pile are not printed over other words${why}`, async () => {
      const { craft: c } = await view(
        `<div class="${cls}"><div class="f">What does a bleed valve let out of the radiator?</div><div class="f">Trapped air, so that hot water can fill it.</div></div>`,
        { css: PILE }
      );
      assert.ok(!c["overlapping-text"] && !c["low-contrast"], JSON.stringify(c));
    });
  trips(
    "craft: overlapping-text",
    [
      `<div class="in"><div class="f">What does a bleed valve let out of the radiator?</div><div class="w">Trapped air, so that hot water can fill it.</div></div>`,
      PILE
    ],
    [
      `<div class="in"><div class="f">What does a bleed valve let out of the radiator?</div><div class="w" style="top:90px">Trapped air.</div></div>`,
      PILE
    ]
  );

  // A closed panel shows nothing; a box of real size that loses its words is still a fault.
  for (const [how, css] of [
    ["height", ".p{max-height:0;overflow:hidden}"],
    ["row", ".p{display:grid;grid-template-rows:0fr}.p>div{overflow:hidden;min-height:0}"]
  ])
    test(`a panel closed by its ${how} is not cut-off text`, async () => {
      const { v, craft: c } = await view(
        ["Who has the key?", "When does it open?"].map(q => `<button>${q}</button><div class="p"><div><p>${P}</p></div></div>`).join(""),
        { css: css + "button{display:block;height:48px}" }
      );
      assert.ok(!c["clipped-text"] && !c["overlapping-text"], JSON.stringify(c));
      assert.equal(v.texts.length, 2);
    });
  test("words lost below a box of real size are cut off, and words placed outside a flat box are seen", async () => {
    const [lost, placed] = await Promise.all([
      view(`<div style="height:80px;overflow:hidden"><div style="height:90px"></div><p>${P}</p></div>`),
      view(`<div style="overflow:hidden"><p style="position:absolute;top:300px">Placed on the page itself.</p></div>`)
    ]);
    assert.ok(lost.craft["clipped-text"]);
    assert.equal(placed.v.texts.length, 1);
  });

  // Only what can be seen counts. A box that scrolls hides nothing for good, and what it hides now lies nowhere on the page.
  const none = (c, ...ids) => { for (const id of ids) assert.ok(!c[id], `${id}: ${c[id]?.hits.join(" | ")}`); },
    log = (n, more = "") => `<div class="log">${Array.from({ length: n }, (_, i) => `<p>The lift stopped at floor ${i + 1} for a while</p>`).join("")}</div>${more}`,
    LOG = ".log{position:relative;height:220px;width:600px;overflow:auto;background:#14201b;color:#d7e5dc;padding:14px 18px}";
  test("words scrolled out of sight are not judged as if they lay on the page, and are named as unread", async () => {
    const { v, craft: c } = await view(log(18, `<h2>What to check</h2><p>${P}</p><p>${P}</p><p>${P}</p>`), { css: `${LOG}h2{margin:40px 0 10px}` });
    none(c, "overlapping-text", "low-contrast", "clipped-text", "heading-adrift", "crossed-words");
    assert.match(c.unread?.hits.join() || "", /scrolled out of sight in div\.log/);
    assert.equal(v.texts.filter(t => /floor/.test(t.text)).length, 18, "they still count for quotes and typefaces");
    none((await view(log(18), { css: LOG, w: 500 })).craft, "unread"); // the wide view names it already
  });
  trips("craft: low-contrast", [log(18), `${LOG}.log{color:#33453c}`], [log(18), LOG]);
  trips(
    "craft: overlapping-text",
    [log(18, `<p class="w">Words that somebody put there</p>`), `${LOG}.w{position:absolute;left:62px;top:76px;margin:0}`],
    [log(18, `<p class="w">Words that somebody put there</p>`), `${LOG}.w{position:absolute;left:62px;top:396px;margin:0}`]
  );
  const code = `<pre>docker run --name library --restart unless-stopped --publish 8080:80 --volume /srv/library/data:/var/lib/library --env LIBRARY_LOCALE=en_GB library/server:4.2</pre>`,
    CODE = "pre{width:400px;overflow-x:auto;background:#14201b;color:#d7e5dc;padding:16px;font:15px/1.5 Menlo,monospace}";
  trips("craft: low-contrast", [code, `${CODE}pre{color:#33453c}`], [code, CODE]);
  test("a slide cannot be scrolled, so words hidden in a scrolling box are still lost there", async () => {
    const { craft: c } = await view(`<section class="page">${log(18)}</section>`, { css: LOG, kind: "slides" });
    assert.ok(c["scrolling-text"]);
  });

  // Cards on a track take turns in their window. Words that nothing brings back are lost.
  const cards = (n, cls = "track") => `<div class="view"><div class="${cls}">${Array.from({ length: n }, (_, i) => `<article><h3>Room ${i + 1} of the house</h3><p>Forty chairs, one clock and a map of the coast</p></article>`).join("")}</div></div>`,
    TRACK = ".view{overflow:hidden;width:600px}.track{display:flex}article{flex:0 0 100%;box-sizing:border-box;padding:20px}",
    PEEK = `${TRACK}article{flex-basis:260px}`;
  quiet("cards on a track that wait beside their window are not cut off", "craft: clipped-text", cards(3), TRACK);
  quiet("the card at the edge of the window shows that there are more", "craft: clipped-text", cards(4), PEEK);
  quiet("a track that has been moved on leaves cards on both sides", "craft: clipped-text", cards(4), `${TRACK}.track{transform:translateX(-200%)}`);
  quiet("words beside their window are not printed over what stands there", "craft: overlapping-text", `<div style="display:flex">${cards(3)}<div><h3>Room 9 of the house</h3><p>${P}</p></div></div>`, `${TRACK}.view{flex:none}`);
  for (const [what, body, css, opts] of [
    ["the only card, wider than its window", cards(1), `${TRACK}article{flex-basis:760px}h3{text-align:right}`],
    ["a line too long for its box", `<div class="view"><p style="white-space:nowrap">${P}</p></div>`, TRACK],
    ["the last columns of a table", `<div class="view"><table><tr>${"<td><div>Harbour Street</div></td>".repeat(6)}</tr></table></div>`, `${TRACK}td div{width:170px}`],
    ["the last columns of a table made of boxes", `<div class="view">${`<div class="track">${"<article>Harbour Street</article>".repeat(6)}</div>`.repeat(3)}</div>`, `${TRACK}article{flex-basis:134px;padding:4px}`],
    ["links of a bar that is too narrow", `<div class="view"><div class="track">${["Hours", "Borrow a book", "Rooms", "The reading room", "Every newspaper since 1911", "Contact"].map(s => `<b>${s}</b>`).join("")}</div></div>`, `${TRACK}b{flex:none;padding:0 18px}`],
    ["the lower half of a card", cards(3), `${TRACK}.track{height:80px}.view{height:80px}`],
    ["a card on a slide, where nobody can turn them", `<section class="page">${cards(4)}</section>`, PEEK, { kind: "slides" }]
  ])
    test(`words cut off by their box stay a fault: ${what}`, async () => {
      assert.ok((await view(body, { css, ...opts })).craft["clipped-text"]);
    });
  test("what was set outside its box as a whole is off stage, and what ran out of it is lost", async () => {
    const box = more => `<div class="b"><p>Open from nine</p>${more}</div>`,
      css = ".b{position:relative;height:60px;width:500px;overflow:hidden}.d{position:absolute;top:0;left:0}";
    for (const at of ["transform:translateY(100%);top:60px", "left:100%", "transform:translateX(-120%)"])
      none((await view(box(`<div class="d" style="${at}">Press to see the rooms</div>`), { css })).craft, "clipped-text");
    none((await view(`<a class="r"><span>Book a seat</span><span>Book a seat</span></a>`, { css: ".r{display:block;height:24px;overflow:hidden}.r span{display:block}" })).craft, "clipped-text");
    assert.ok((await view(box(`<ul><li>From Monday</li><li>Until Friday</li></ul>`), { css })).craft["clipped-text"]);
    assert.ok((await view(box(`<div class="d"><p>One</p><p>Two</p><p>Three</p></div>`), { css })).craft["clipped-text"]);
  });

  // A line that runs brings all of its words past the window.
  const tick = `<div class="tick"><span>Doors open at seven. The band starts at eight and plays until the last tram. Bring a coat, the yard is cold. Doors open at seven. The band starts at eight.</span></div>`,
    TICK = ".tick{overflow:hidden;white-space:nowrap;width:500px}.tick span{display:inline-block}";
  for (const [how, body, css] of [
    ["an animation", tick, `${TICK}.tick span{animation:run 60s linear infinite}@keyframes run{to{transform:translateX(-50%)}}`],
    ["a script", `${tick}<script>let x = 0; (function on() { x -= 0.5; document.querySelector(".tick span").style.marginLeft = x + "px"; requestAnimationFrame(on); })()</script>`, TICK]
  ])
    quiet(`a line kept running by ${how} is not cut off`, "craft: clipped-text", body, css);
  for (const [how, css] of [
    ["stands still", ""],
    ["only grows and shrinks", ".tick span{animation:beat 2s linear infinite}@keyframes beat{50%{transform:scale(1.1)}}"],
    ["only floats up and down", ".tick span{animation:float 2s linear infinite}@keyframes float{50%{transform:translateY(-6px)}}"],
    ["is carried along by its box", ".tick{animation:ride 9s linear infinite}@keyframes ride{to{transform:translateX(200px)}}"]
  ])
    test(`a cut line that ${how} stays a fault`, async () => {
      assert.ok((await view(tick, { css: TICK + css })).craft["clipped-text"]);
    });

  // Behind an open dialog the page is dimmed and waits.
  const ask = (open, words = "") => `<h1>Borrow a book</h1><p>${P}</p><p>${P}</p><button id="open" onclick="document.querySelector('dialog').${open}()">Borrow it</button><p class="last">${P}</p><dialog><h2>Bring it back by Friday</h2><p ${words}>We ring the bell when it is due.</p></dialog>`,
    ASK = "dialog::backdrop{background:rgba(10,20,15,.7)}dialog{border:0;padding:30px}";
  test("nothing is judged behind an open dialog, and all of it in front", async () => {
    const [good, faint, beside] = await Promise.all([
      view(ask("showModal"), { css: ASK, press: "#open" }),
      view(ask("showModal", `style="color:#bbb"`), { css: ASK, press: "#open" }),
      view(ask("show"), { css: `${ASK}.last{color:#bbb}`, press: "#open" })
    ]);
    none(good.craft, "low-contrast", "overlapping-text", "clipped-text", "unread");
    assert.deepEqual(faint.craft["low-contrast"]?.hits.length, 1);
    assert.match(faint.craft["low-contrast"].hits[0], /ring the bell/);
    assert.match(beside.craft["low-contrast"]?.hits.join() || "", /town library/);
  });
  test("a dialog that is open from the start says that the page behind it was not looked at", async () => {
    const { craft: c } = await view(`${ask("showModal")}<script>document.querySelector("dialog").showModal()</script>`, { css: ASK });
    none(c, "low-contrast");
    assert.match(c.unread?.hits.join() || "", /behind.*dialog/);
  });

  // A page is too wide only when somebody can scroll it there.
  const wave = `<h1>High water</h1><p>${P}</p><svg class="wave" viewBox="0 0 900 260"><path d="M0 200C150 40 300 40 450 140S750 240 900 60" fill="none" stroke="#1f5a7a" stroke-width="12"/></svg>`,
    WAVE = ".wave{position:absolute;left:60%;top:300px;width:900px;height:260px}";
  for (const css of ["body{overflow-x:hidden}", "html{overflow-x:hidden}", "body{overflow-x:clip}", "html,body{overflow-x:hidden}"])
    trips(`craft: sideways-scroll`, [wave, WAVE], [wave, WAVE + css]);
  test("a page that scrolls inside its body is too wide as well", async () => {
    const { craft: c } = await view(wave, { css: `${WAVE}html{overflow:hidden}body{position:relative;overflow:auto;height:100vh;margin:0}` });
    assert.ok(c["sideways-scroll"]);
  });
  trips(
    "craft: clipped-text",
    [`<h1>Reading room and map room</h1>`, "body{overflow-x:hidden}h1{white-space:nowrap;font-size:120px;margin-left:200px}"],
    [`<h1>Reading room and map room</h1>`, "body{overflow-x:hidden}h1{white-space:nowrap;font-size:90px;text-align:right;margin-right:-30px}"]
  );
  quiet("a sheet that waits below the screen is not judged against the page there", "craft: low-contrast", `<p>${P}</p><div class="s"><p>Pick a branch and a day, and we keep the book for you.</p></div><div style="height:900px"></div>`, ".s{position:fixed;left:0;right:0;bottom:0;transform:translateY(100%);background:#14201b;color:#fff;padding:20px}");

  // Words on a curve stand where their letters are, not in the box around all of them.
  const seal = (year, ring = "#7a1f2b", band = "none") => `<svg viewBox="0 0 400 400" width="400" height="400"><defs><path id="c" d="M200,200 m-150,0 a150,150 0 1,1 300,0 a150,150 0 1,1 -300,0"/></defs><circle cx="200" cy="200" r="161" fill="none" stroke="${band}" stroke-width="46"/><text font-size="30" fill="${ring}"><textPath href="#c">The town library and reading room, open every day of the week</textPath></text><text x="200" y="${200 + year * 0.33}" text-anchor="middle" font-size="${year}" fill="#111">1911</text></svg>`;
  trips("craft: overlapping-text", [seal(170), ""], [seal(60), ""]);
  test("words on a curve are measured against the ground under each letter", async () => {
    const [good, faint] = await Promise.all([view(seal(60, "#fff", "#7a1f2b")), view(seal(60, "#fff", "#e8dcc8"))]);
    none(good.craft, "low-contrast", "crossed-words");
    assert.match(faint.craft["low-contrast"]?.hits.join() || "", /town library/);
  });

  // The letters in the fields of a form, and the hint that stands there until something is typed.
  const form = `<form><label for="n">Your name</label><input id="n" value="Amina Khatun"><label for="m">What you like to read</label><textarea id="m">Sea stories and old maps</textarea><label for="s">Branch</label><select id="s"><option>Harbour Street</option></select><label for="b">How many books</label><input id="b" type="number" value="5"></form>`,
    FORM = "body{background:#14201b;color:#e8efe9}label,input,textarea,select{display:block}input,textarea,select{background:transparent;border:2px solid #8fa79a;font:18px Georgia;padding:12px;width:320px}";
  test("black letters in the fields of a dark form are too faint to read", async () => {
    const [dark, light, white] = await Promise.all(["", "input,textarea,select{color:inherit}", "input,textarea,select{background:#fff}"].map(css => view(form, { css: FORM + css })));
    const hits = dark.craft["low-contrast"]?.hits.join() || "";
    for (const said of ["Amina Khatun", "Sea stories and old maps", "Harbour Street", "“5”"]) assert.match(hits, new RegExp(said));
    none(light.craft, "low-contrast");
    none(white.craft, "low-contrast");
  });
  test("an empty field is judged by its hint and by what will be typed into it", async () => {
    const field = (more, css = "") => view(`<label for="n">Your name</label><input id="n" ${more}>`, { css: `input{background:#fff;font:18px Georgia;padding:12px;width:320px}${css}` });
    const [hint, own, typed, fine, shut, clear] = await Promise.all([
      field(`placeholder="As on your card"`, "::placeholder{color:#ccc}"),
      field(`placeholder="As on your card"`, "::placeholder{color:#ccc;-webkit-text-fill-color:#ccc}"),
      field("", "input{color:#ddd}"),
      field(`placeholder="As on your card"`),
      view(`<fieldset disabled><input placeholder="As on your card"></fieldset>`, { css: "::placeholder{color:#ccc}" }),
      field(`value="Typed twice over a drawing of the same words"`, "input{color:transparent}")
    ]);
    for (const { craft: c } of [hint, own]) assert.match(c["low-contrast"]?.hits.join() || "", /1\.6:1 “As on your card” \(.*input#n\)/);
    assert.match(typed.craft["low-contrast"]?.hits.join() || "", /input#n/);
    for (const { craft: c } of [fine, shut, clear]) none(c, "low-contrast");
  });
  // A button that waits is pale so that nobody presses it, and so is a field.
  const next = more => [`<button ${more}><b>Next</b> question</button>`, "button{font:18px Georgia;padding:14px 20px;background:#fff;color:#bbb}"];
  trips("craft: low-contrast", next(""), next("disabled"));
  trips("craft: low-contrast", next(`aria-disabled="false"`), next(`aria-disabled="true"`));

  test("a password is measured and never repeated", async () => {
    const { v, craft: c } = await view(`<input type="password" value="harbour-1911" style="color:#ddd">`);
    assert.ok(c["low-contrast"]);
    assert.doesNotMatch(JSON.stringify([c, v.fields]), /harbour-1911/);
  });

  // Words that something solid covers wherever the page is scrolled to are lost, whatever the page looks like otherwise.
  const long = (last = "") => `<header>Reading room</header><main><h1>Opening hours</h1>${`<p>${P}</p>`.repeat(24)}${last}</main>`,
    HEAD = "body{margin:0}header,footer{height:130px;box-sizing:border-box;background:#7a1f2b;color:#fff;padding:20px 40px}header{position:fixed;top:0;left:0;right:0}main{padding:20px 40px}h1{font-size:50px;margin:0 0 40px}";
  for (const [how, css, more = ""] of [
    ["", ""],
    [" of two colours", "header{background:linear-gradient(90deg,#7a1f2b,#3a0f1b)}"],
    [" of frosted glass", "header{background:rgba(255,255,255,.7);backdrop-filter:blur(12px);color:#111}"],
    [" with a closed menu in it", "", `<nav hidden>Rooms, books <button aria-label="Close the menu">×</button></nav>`]
  ])
    test(`a title that a fixed bar${how} hides for good is a fault`, async () => {
      const { craft: c } = await view(long().replace("</header>", `${more}</header>`), { css: HEAD + css });
      assert.equal(c["hidden-text"]?.level, "fail");
      assert.equal(c["hidden-text"].count, 1);
      assert.match(c["hidden-text"].hits[0], /Opening hours.*header/);
    });
  test("words that a bar hides at the foot of the page or of a scrolling box are a fault too", async () => {
    const bar = "footer{position:fixed;bottom:0;left:0;right:0}header{display:none}p{margin:0;width:300px}",
      app = "body{height:100vh}main{height:100%;box-sizing:border-box;overflow:auto}";
    for (const css of ["", app]) {
      const last = `<p>The last words of all</p></main><footer>Home, Books, Rooms</footer><main hidden>`,
        [lost, room] = await Promise.all(["", "main{padding-bottom:150px}"].map(more => view(long(last), { css: HEAD + bar + css + more })));
      assert.match(lost.craft["hidden-text"]?.hits.join() || "", /The last words of all/, css);
      none(room.craft, "hidden-text");
    }
  });
  for (const [what, body, css, opts] of [
    ["a bar with enough room below it", long(), `${HEAD}main{padding-top:150px}`],
    ["a bar that words pass under only while somebody scrolls", long(), `${HEAD}header{position:sticky}`],
    ["a tint that lets them show", long(), `${HEAD}header{background:rgba(122,31,43,.3);color:#111}`],
    ["a marker that multiplies with them", long(), `${HEAD}header{mix-blend-mode:multiply;background:#ffe14d;color:#111}`],
    ["a bar that is only a line", long(), `${HEAD}header{background:linear-gradient(#7a1f2b,#7a1f2b) no-repeat 0 100%/100% 3px;color:#111}`],
    ["a bar that is a drawing with gaps", long(), `${HEAD}header{background:url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><circle r='9' fill='tan'/></svg>");color:#111}`],
    ["the bar that a closed menu waits behind", `${long()}<nav>Rooms, books, newspapers</nav>`, `${HEAD}main{padding-top:150px}header{z-index:1}nav{position:absolute;top:130px;left:0;width:900px;height:100px;background:#fff;transform:translateY(-100%)}`],
    ["a notice that can be sent away", `${long("<p>The last words of all</p>")}<aside>We keep one small file on your computer. <button>Got it</button></aside>`, `${HEAD}main{padding-top:150px}aside{position:fixed;left:0;right:0;bottom:0;height:120px;background:#fff}`],
    ["the shine on their own button", `<button><span>Book a seat</span></button>`, "button{position:relative;height:60px;background:#7a1f2b;color:#fff}button::after{content:'';position:absolute;inset:0;background:rgba(255,255,255,.1)}"],
    ["a link stretched over their card", `<div class="k"><h3>Reading room</h3><p>${P}</p><a href="#">Go there</a></div>`, ".k{position:relative}a{display:block;width:90px;background:#7a1f2b;color:#fff}a::after{content:'';position:absolute;inset:0}"],
    ["a picture behind them", `<div class="k"><i></i><h1>Opening hours</h1></div>`, ".k{position:relative;color:#fff}i{position:absolute;inset:0;background:#7a1f2b;z-index:-1}"],
    ["a curtain that has gone up", `<i></i>${long()}`, `${HEAD}main{padding-top:150px}i{position:fixed;inset:0;background:#123;animation:up .01s forwards}@keyframes up{to{transform:translateY(-100%)}}`],
    ["a menu that was opened", `${long()}<button id="b" onclick="document.querySelector('nav').hidden=false">Menu</button><nav hidden>Rooms, books, newspapers</nav>`, `${HEAD}main{padding-top:150px}nav{position:fixed;top:0;left:0;width:900px;height:500px;background:#fff}#b{position:fixed;right:20px;top:20px}`, { press: "#b" }],
    ["a dialog that stands open", `${long()}<div role="dialog" aria-label="News"><p>We are closed on Friday.</p></div>`, `${HEAD}main{padding-top:150px}div{position:fixed;top:140px;left:0;width:900px;height:300px;background:#fff}`],
    ["the next of several cards that slide over each other", [1, 2, 3].map(i => `<section><h2>Room ${i}</h2><p>${P}</p><p class="low">${P}</p></section>`).join(""), "section{position:sticky;top:0;height:100vh;background:#fff;border-top:1px solid #111}.low{position:absolute;bottom:20px}"]
  ])
    quiet(`words under ${what} are not hidden for good`, "craft: hidden-text", body, css, opts);
  test("the end of an area that was opened to its full length lay above the bar at the foot", async () => {
    const body = long(`<p>The last words of all</p></main><footer>Home, Books, Rooms</footer><main hidden>`).replace("<main>", "<main data-bespoke-area>"),
      { craft: c } = await view(body, { css: `${HEAD}footer{position:fixed;bottom:0;left:0;right:0}p{width:300px}` });
    assert.equal(c["hidden-text"]?.count, 1);
    assert.match(c["hidden-text"].hits[0], /Opening hours.*header/);
  });
  test("a start screen over the whole window hides nothing for good, and says that the rest was not looked at", async () => {
    const { craft: c } = await view(`${long()}<div class="start"><h2>Ready?</h2><button>Start</button></div>`, { css: `${HEAD}.start{position:fixed;inset:0;background:#fff}` });
    none(c, "hidden-text", "low-contrast");
    assert.match(c.unread?.hits.join() || "", /behind.*div\.start/);
  });
  test("slides that lie on each other over the whole window wait for their turn", async () => {
    const { craft: c } = await view([3, 2, 1].map(i => `<section><h2>Slide ${i}</h2><p>${P}</p></section>`).join(""), { css: "section{position:fixed;inset:0;background:#fff;padding:60px}" });
    none(c, "hidden-text", "covered-text", "overlapping-text", "unread");
  });
  test("a tint over the whole window does not keep the words below it from being judged", async () => {
    const faint = `<h1>Opening hours</h1><p style="color:#ddd">${P}</p><i></i>`,
      hero = await view(`<section>${faint}</section>`, { css: "section{position:sticky;top:0;height:100vh}i{position:absolute;inset:0;background:rgba(0,0,0,.4)}body{margin:0}" });
    assert.equal(hero.craft["low-contrast"]?.count, 1);
    for (const tint of ["rgba(120,90,40,.05)", "radial-gradient(rgba(0,0,0,0) 60%,rgba(0,0,0,.2))"]) {
      const { craft: c } = await view(faint, { css: `i{position:fixed;inset:0;background:${tint};pointer-events:none}` });
      assert.equal(c["low-contrast"]?.count, 1, tint);
    }
    const ask = `${faint}<button id="b" onclick="document.querySelector('b').hidden=false">Borrow it</button><b hidden><div role="dialog">Bring it back by Friday</div></b>`,
      dim = "b{position:fixed;inset:0;background:rgba(10,20,15,.6)}[hidden]{display:none}div{width:400px;margin:300px auto;background:#fff;padding:30px}";
    none((await view(ask, { css: dim, press: "#b" })).craft, "low-contrast", "covered-text", "unread");
  });
  trips(
    "craft: covered-text",
    [`<div class="k"><h2>Opening hours</h2><i></i></div>`, ".k{position:relative}i{position:absolute;left:0;top:0;width:400px;height:80px;background:#7a1f2b}"],
    [`<div class="k"><h2>Opening hours</h2><i></i></div>`, ".k{position:relative}i{position:absolute;left:0;top:0;width:400px;height:80px;background:rgba(122,31,43,.2)}"]
  );

  // What lies outside the picture has no ground to be measured against.
  test("words beside the picture that is measured are named as unread", async () => {
    const sheet = left => `<section style="position:relative;width:1587px;height:1123px"><p>${P}</p><div class="right" style="position:absolute;left:${left}px;top:240px;width:460px;color:#ececec"><p>${P}</p><p>${P}</p></div></section>`,
      [far, near] = await Promise.all([1020, 500].map(left => view(sheet(left), { css: "body{margin:0}", kind: "print", w: 1000 })));
    assert.match(far.craft.unread?.hits.join() || "", /outside the picture.*town library/);
    assert.equal(near.craft["low-contrast"]?.count, 2);
    none(near.craft, "unread");
  });

  // What could not be looked at has to be said.
  test("a page where nothing can be seen does not pass", async () => {
    for (const [body, css] of [
      ["", ""],
      [`<div id="root"></div><svg width="0" height="0"><path d="M0 0h9"/></svg>`, "body{background:#123}"],
      [`<h1 style="color:transparent">Reading room</h1>`, ""]
    ]) {
      const { craft: c } = await view(body, { css });
      assert.equal(c["nothing-there"]?.level, "fail", body);
    }
  });
  // Words that are still not there after somebody has scrolled past, on a phone. `never` and `passing` are how many parts
  // of the page they are: those that never came, and those that went again.
  let read = 0;
  const reads = tmp("reads"),
    WATCH = (threshold, then = "add('in')") => `<script>const o = new IntersectionObserver(all => all.forEach(e => { if (${then.startsWith("toggle") ? "true" : "e.isIntersecting"}) e.target.classList.${then}; }), { threshold: ${threshold} }); document.querySelectorAll(".r").forEach(e => o.observe(e));</script>`,
    HIDE = ".r{opacity:0;transition:opacity .3s}.r.in{opacity:1}",
    part = (i, n = 9) => `<section class="r"><h2>Room ${i}</h2>${`<p>${P}</p>`.repeat(n)}</section>`,
    through = async (body, css) => {
      const p = await tab(),
        f = join(reads, `${++read}.html`);
      writeFileSync(f, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:20px;font:18px/1.5 Georgia}${css}</style><h1>Winter hours</h1><p>${P}</p>${body}`);
      await p.size(390, 844, { mobile: true });
      await p.goto(pathToFileURL(f).href, { settle: 30 });
      await p.rest(900);
      const { never, passing, by } = await neverSeen(p, 844);
      await p.close();
      return [never.length, passing.length, by];
    };
  for (const [what, body, css, result] of [
    ["parts too tall for what their observer waits for", part(1) + part(2) + WATCH(0.9), HIDE, [2, 0, "scrolling"]],
    ["parts that no script brings up", `<main tabindex="-1">${part(1, 1)}<a class="r" href="#a" style="display:block">${P}</a><form><input aria-label="Name"><button>Send</button></form></main>`, HIDE, [2, 0, "scrolling"]],
    // the first of them stands on the first screen
    ["parts that show only while they are on the screen", part(1) + part(2) + WATCH(0, "toggle('in', e.isIntersecting)"), HIDE, [0, 1, "scrolling"]],
    ["parts that wait for a start button", `<button onclick="document.querySelectorAll('.r').forEach(e => e.classList.add('in'))">Start</button>${part(1)}${part(2)}`, HIDE, [2, 0, "a press"]]
  ])
    test(`words that are not there after scrolling are found: ${what}`, async () => {
      assert.deepEqual(await through(body, css), result);
    });
  for (const [what, body, css] of [
    ["parts that came with the scrolling", part(1) + part(2) + WATCH(0), HIDE],
    ["a tooltip", `<p>Ask at the desk<span class="tip">${P}</span></p>`, "p{position:relative}.tip{position:absolute;left:0;top:30px;opacity:0}"],
    ["a closed menu", `<nav><a href="#a">${P}</a><a href="#b">${P}</a></nav>`, "nav{visibility:hidden;max-height:0;overflow:hidden}"],
    ["the answers of a quiz, which have their room already", [1, 2, 3, 4].map(i => `<div><h2>Question ${i}</h2><button onclick="this.parentElement.lastChild.classList.add('in')">Yes</button><p class="r">${P}</p></div>`).join(""), HIDE],
    ["what shows when somebody hovers or ticks a box", `<div class="k"><h3>Attic</h3><p>${P}</p></div><div class="n"><h3>Cellar</h3><p>${P}</p></div><input type="checkbox" id="c"><i></i><div class="w">${P}</div>${`<p>${P}</p>`.repeat(9)}`, ".k p,.n p{opacity:0}.k:hover p{opacity:1}.n{&:hover p{opacity:1}}.w{visibility:hidden}input:checked ~ .w{visibility:visible}"],
    ["quotations that take turns in one place", `<div class="g">${[1, 2, 3].map(i => `<p class="${i > 1 ? "r" : ""}">${P}</p>`).join("")}</div>`, `${HIDE}.g{display:grid}.g>*{grid-area:1/1}`],
    ["the cards of a carousel beside the window", `<div class="v"><div class="t">${[1, 2, 3].map(i => `<div class="${i > 1 ? "r" : ""}"><p>${P}</p></div>`).join("")}</div></div>`, `${HIDE}.v{overflow:hidden}.t{display:flex}.t>div{flex:0 0 100%}`],
    ["a line that is being typed", `<h2>We lend b<span class="r">ooks, films and garden tools to anybody who lives in the town</span></h2>`, HIDE]
  ])
    test(`nothing is missing from a page with ${what}`, async () => {
      assert.deepEqual((await through(body, css)).slice(0, 2), [0, 0]);
    });

  // After a press the page stands where its change can be seen.
  const press = async (body, does, css = "") => {
      const p = await tab(),
        f = join(reads, `${++read}.html`);
      writeFileSync(f, `<!doctype html><meta charset="utf-8"><style>body{margin:20px;font:18px/1.5 Georgia}p{margin:0}i{display:block}[hidden]{display:none!important}${css}</style>${body}<script>b.onclick = () => { ${does} };</script>`);
      await p.size(390, 800);
      await p.goto(pathToFileURL(f).href, { settle: 30 });
      const after = await beforePress(p, "#b");
      assert.equal(await pressAll(p, ["#b"]), null);
      const { same, more } = await after(),
        [y, ...tops] = await p.eval(`[scrollY, ...[b, a].map(e => Math.round(e.getBoundingClientRect().top))]`);
      await p.close();
      return { same, more, y, button: tops[0], words: tops[1] };
    },
    B = '<button id="b" style="display:block;height:50px">Go</button>',
    gap = px => `<i style="height:${px}px"></i>`,
    words = `<p id="a" hidden>${P}</p>`,
    show = "a.hidden = false;";
  test("after a press the page stands where its change can be seen", async () => {
    const [near, below, far, tall, badge, box, filled, drawing, counted] = await Promise.all([
      press(B + words + gap(2000), show),
      press(gap(600) + B + gap(300) + words + gap(2000), show),
      press(B + gap(1500) + words + gap(2000), show),
      press(gap(600) + B + `<div id="a" hidden>${`<p>${P}</p>`.repeat(12)}</div>` + gap(900), show),
      // two things change, and the one with the words counts
      press(`<p><b id="n">0</b> of 8 answered</p>${gap(1800)}${B}${gap(500)}${words}${gap(900)}`, `n.textContent = 1; ${show}`),
      press(`<div class="box">${B}${gap(900)}${words}${gap(900)}</div>`, show, ".box{height:700px;overflow:auto}"),
      press(`${B}${gap(1200)}<p id="a"></p>${gap(900)}`, `a.textContent = "It hums all night, and nobody minds.";`),
      press(`${B}${gap(1200)}<svg id="a" width="300" height="200" style="display:none"><circle cx="99" cy="99" r="90"/></svg>${gap(900)}`, "b.textContent = 'Hide it'; a.style.display = 'block';"),
      // only the count goes on, far away from the answer that has turned green
      press(`<p id="a">0 of 8</p>${gap(1800)}${B}${gap(900)}`, "b.style.background = '#2c7a4b'; a.textContent = '1 of 8';")
    ]);
    assert.deepEqual([near.y, near.more], [0, 0], "what is in sight already moves nothing");
    assert.ok(below.y > 0 && below.button >= 0 && below.words > 300 && below.words < 700, JSON.stringify(below)); // both of them
    for (const r of [far, badge, filled, drawing]) assert.ok(r.y > 0 && r.words > 100 && r.words < 700, JSON.stringify(r));
    assert.ok(counted.button > 0 && counted.button < 750, JSON.stringify(counted));
    assert.ok(tall.words > 0 && tall.words < 200 && tall.more > 400, JSON.stringify(tall));
    assert.ok(box.y === 0 && box.words > 100 && box.words < 700, JSON.stringify(box)); // it scrolls by itself
    for (const r of [near, below, far, tall, badge, box, filled]) assert.equal(r.same, false);
  });
  test("a press that changes nothing is told from one that changes little", async () => {
    const quiet = B + words,
      hover = "button:hover{background:#ffe45c}";
    writeFileSync(join(reads, "next.html"), `<!doctype html><title>Next</title><p id="a">${P}</p><p id="b">Back</p>`);
    for (const [what, body, does, css, same] of [
      ["nothing", quiet, "", hover, true],
      ["everything is drawn anew", `<div id="m"></div><p id="a"></p><script>const draw = () => { m.innerHTML = '<button id="b">Go</button><p>${P}</p>'; b.onclick = draw; }; draw(); setTimeout(() => { b.onclick = draw; })</script>`, "", hover, true],
      ["a clock runs beside it, so nobody can tell", `${quiet}<p id="t">0</p><script>setInterval(() => t.textContent++, 40)</script>`, "", hover, false],
      ["its colour", quiet, "b.style.background = '#7a1f2b'", hover, false],
      ["its words", quiet, "b.textContent = 'Gone'", hover, false],
      ["something goes away", `${quiet}<p id="t">Tip of the day</p>`, "t.remove()", hover, false],
      ["it leads to another page", quiet, "location.href = 'next.html'", hover, false],
      ["a mark on a scale moves", `${quiet}<svg width="200" height="20"><circle id="t" cx="10" cy="10" r="8"/></svg>`, "t.setAttribute('cx', 90)", "", false]
    ])
      assert.equal((await press(body, does, css)).same, same, what);
  });

  test("a piece made only of a picture can pass, with a word on what was not read", async () => {
    for (const body of [
      `<svg width="900" height="500"><circle cx="300" cy="200" r="150" fill="#a33"/></svg>`,
      `<canvas width="900" height="500"></canvas>`,
      `<div style="width:900px;height:500px;background:#a33"></div>`
    ]) {
      const { craft: c } = await view(body);
      assert.deepEqual(Object.values(c).filter(f => f.level === "fail"), []);
      assert.equal(c.unread?.level, "warn", body);
    }
  });
  test("a frame or a web component that was not read is named, and an ordinary page is not", async () => {
    const [frame, open, closed, none] = await Promise.all([
      view(`<p>${P}</p><iframe class="map" srcdoc="<p style='font-size:9px'>lorem ipsum</p>"></iframe>`),
      ...["open", "closed"].map(mode =>
        view(`<p>${P}</p><fare-table></fare-table><script>customElements.define("fare-table", class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: "${mode}" }).innerHTML = "<p>Fares from Monday</p>"; } })</script>`)
      ),
      view(`<p>${P}</p><svg width="90" height="50"><circle cx="30" cy="20" r="15"/></svg><iframe hidden></iframe>`)
    ]);
    assert.match(frame.craft.unread?.hits.join() || "", /iframe\.map/);
    for (const r of [open, closed]) assert.match(r.craft.unread?.hits.join() || "", /fare-table/);
    assert.ok(!none.craft.unread);
    for (const r of [frame, open, closed]) assert.equal(r.craft.unread.level, "warn");
  });


  // A passage is measured to its end, however many lines or colours it has.
  const listing = (rows, pale) => `<pre>${Array.from({ length: rows }, (_, i) => `<b>open</b> room ${i} <em${i < pale ? "" : ` class="pale"`}>by window ${i}</em>\n`).join("")}</pre>`,
    LISTING = "pre{font:15px/1.6 Menlo,monospace;background:#f6f3ea;padding:20px}b{color:#7a1f2b;font-weight:400}em{color:#555;font-style:normal}.pale{color:#d8d2c0}",
    band = dark => [`<div class="k"><p>${`${P} `.repeat(9)}</p></div>`, `.k{width:560px;color:#eef4ef;background:linear-gradient(#14231b 0 ${dark}px,#f6f3ea ${dark}px)}p{margin:0}`];
  trips("craft: low-contrast", [listing(24, 12), LISTING], [listing(24, 24), LISTING]);
  trips("craft: low-contrast", band(260), band(2000));
  test("a passage longer than is measured is named as unread", async () => {
    const [long, short] = await Promise.all([200, 100].map(rows => view(listing(rows, rows), { css: LISTING })));
    assert.match(long.craft.unread?.hits.join() || "", /after the first 400.*pre/);
    none(short.craft, "unread", "low-contrast");
  });
  test("in a page of very many elements the last bar still counts, and what was left out is named", async () => {
    const { craft: c } = await view(`<p style="color:#ddd">${P}</p>${"<i></i>".repeat(6100)}<div class="start"><h2>Ready?</h2></div>`, { css: ".start{position:fixed;inset:0;background:#fff}" });
    assert.ok(!c["low-contrast"]);
    assert.match(c.unread?.hits.join() || "", /behind div\.start.*after the first 6000/);
  });

  quiet(
    "a control can take its name from the title of its drawing or from a heading",
    "craft: nameless-control",
    `<h2 id="close">Close the hall</h2><a href="#x"><svg role="img" width="20" height="20"><title>Source code on GitHub</title><circle cx="10" cy="10" r="8"/></svg></a><button aria-labelledby="none close"><svg width="20" height="20"><circle cx="10" cy="10" r="8"/></svg></button>`
  );
  trips(
    "craft: nameless-control",
    [`<button aria-labelledby="none"><svg width="20" height="20"><title> </title></svg></button>`, ""],
    [`<button aria-labelledby="a"><svg width="20" height="20"></svg></button><p id="a">Open the hall</p>`, ""]
  );

  const faint = more => `<svg width="600" height="80"><text x="10" y="50" font-size="20" fill="#111" ${more}>Words that can hardly be seen</text></svg>`;
  trips("craft: low-contrast", [faint(`fill-opacity=".12"`), ""], [faint(`fill-opacity=".9"`), ""]);
  trips(
    "craft: low-contrast",
    [faint("").replace("hardly", `<tspan fill-opacity=".12">hardly</tspan>`), ""],
    [faint("").replace("hardly", `<tspan fill-opacity=".9">hardly</tspan>`), ""]
  );

  // Real words can lie unseen over a drawn title, so that they are found and copied.
  test("see-through words over a drawn title are not there for the eye", async () => {
    const over = ink => `<div style="position:relative;height:120px"><p style="margin:0;font-size:60px">Reading room</p><h1 style="position:absolute;left:0;top:36px;margin:0;font-size:10px;${ink}">Reading room</h1></div><svg width="600" height="80"><text x="10" y="50" font-size="8" fill="none">Reading room hours</text></svg>`,
      ids = c => Object.keys(c).filter(k => /contrast|text$/.test(k));
    for (const ink of ["color:transparent", "color:rgba(0,0,0,.02)", "-webkit-text-fill-color:transparent"])
      assert.deepEqual(ids((await view(over(ink))).craft), [], ink);
    assert.deepEqual(ids((await view(over("color:#111"))).craft).sort(), ["overlapping-text", "tiny-text"]);
  });
  test("letters drawn as an outline or filled with a gradient are there for the eye", async () => {
    for (const ink of [
      "-webkit-text-fill-color:transparent;-webkit-text-stroke:1px #111",
      "color:transparent;background:linear-gradient(#111,#333);-webkit-background-clip:text"
    ])
      assert.ok((await view(`<h1 style="font-size:9px;${ink}">Reading room</h1>`)).craft["tiny-text"], ink);
  });

  // A box taken down to nothing hides what is in it, and still shows its own line, or that its picture is missing.
  test("a flat rule and a missing picture of no size are still seen", async () => {
    const { v, craft: c } = await view(
      `<p>${P}</p><hr><div class="r"></div><img src="nothing-here.png" alt="" style="display:block">`,
      { css: "hr{border:0;border-top:1px solid #222}.r{width:0;height:90px;overflow:hidden;border-left:2px solid #222}" }
    );
    assert.deepEqual(v.boxes.map(b => b.tag), ["hr", "div"]);
    assert.ok(c["broken-image"]);
  });
  test("words in a flat box that is only cut off sideways are seen", async () => {
    const { v } = await view(
      `<div style="position:relative;overflow-x:clip"><h1 style="position:absolute;top:0">Reading room</h1></div>`
    );
    assert.equal(v.texts.length, 1);
  });
  test("a gradient set around the words shows them too", async () => {
    const { v, craft: c } = await view(`<h1><span>Reading <b>room</b></span></h1>`, {
      css: "h1{font-size:9px;color:transparent;background:linear-gradient(#111,#333);-webkit-background-clip:text}"
    });
    assert.deepEqual([v.texts[0].unseen, v.texts[0].clipText, v.texts[0].runs[1].clipText], [false, true, true]);
    assert.ok(c["tiny-text"]);
    assert.ok(!c["low-contrast"]);
  });
  trips(
    "craft: covered-text",
    [`<h1>Reading room</h1><div class="c">${P}</div>`, "h1{margin:0}.c{position:relative;margin-top:-60px;height:200px;background:#123;color:#fff}"],
    [`<h1>Reading room</h1><div class="c">${P}</div>`, "h1{margin:0}.c{height:200px;background:#123;color:#fff}"]
  );
  quiet(
    "columns are divided by rules when the border of the first is only see-through",
    "signs: side-stripe",
    `<div class="r"><div>${P}</div><div>${P}</div><div>${P}</div></div>`,
    ".r{display:flex;gap:20px}.r>div{flex:1;padding-left:16px;border-left:2px solid #111}.r>div:first-child{border-color:transparent}"
  );
  quiet(
    "marks as tall as their scale are not stripes, even when the first stands at its edge",
    "signs: side-stripe",
    `<p>${P}</p><div class="s">Minutes${[0, 50, 100].map(x => `<i style="left:${x}px"></i>`).join("")}</div>`,
    ".s{position:relative;width:400px;height:40px;background:#fd3}i{position:absolute;top:0;width:3px;height:40px;background:#111}"
  );
});
