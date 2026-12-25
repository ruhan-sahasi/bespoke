// Shared by the check tests: draws a small page in Chrome and returns what the checks say about it.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { launch, pressAll } from "../skills/bespoke/scripts/lib/chrome.mjs";
import { measure } from "../skills/bespoke/scripts/lib/collect.mjs";
import { decodePng, hideWords, palette } from "../skills/bespoke/scripts/lib/pixels.mjs";
import { craft, signs } from "../skills/bespoke/scripts/lib/judge.mjs";
import { tmp } from "./tmp.mjs";

const dir = tmp("test");
let browser,
  n = 0;

before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

// A tab in the browser these tests share. A test that opens one of its own waits for a second place in the queue.
export const tab = () => browser.newPage();

export const P = "The town library opens at nine and the reading room fills by ten, mostly with people who come for the newspapers and stay for the warmth of the old radiators.";

// With `press`, that is pressed first, and then only the screen is pictured, as look.mjs does it.
export async function view(body, { css = "", kind = "page", w = 1440, h = 900, u = 1, dealt = [], voices, press } = {}) {
  const file = join(dir, `${++n}.html`);
  writeFileSync(file, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>t</title><style>body{margin:40px;font:16px/1.5 Georgia,serif;color:#111;background:#fff}${css}</style><body>${body}</body></html>`);
  const page = await browser.newPage();
  await page.size(w, h);
  await page.media({});
  await page.goto(pathToFileURL(file).href, { settle: 30 });
  if (press) assert.equal(await pressAll(page, [press]), null, `${press} is not there`);
  const v = await measure(page),
    H = Math.min(v.sh, 4000);
  v.pages = await page.eval(`[...document.querySelectorAll(".page")].map(e => { const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; })`);
  v.frames = v.pages.length;
  const colours = palette(
    decodePng(await page.shot({ clip: { x: 0, y: 0, width: w, height: H, scale: 0.3 }, format: "png" }))
  ).filter(c => c.share > 0.002);
  v.fold = palette(
    decodePng(await page.shot({ clip: { x: 0, y: 0, width: w, height: h, scale: 0.25 }, format: "png" }))
  ).filter(c => c.share > 0.002);
  await page.eval(hideWords);
  const scale = press ? 1 : 0.6,
    clip = press ? undefined : { x: 0, y: 0, width: w, height: H, scale },
    pixels = { img: decodePng(await page.shot({ clip, format: "png" })), scale };
  const problems = page.problems.slice();
  await page.close();
  const s = signs(v, { kind, u, colours, dealt, voices }),
    c = craft(v, { kind, u, pixels, fonts: [], problems, narrow: w < 600 });
  return {
    v,
    colours,
    signs: Object.fromEntries(s.map(x => [x.id, x])),
    craft: Object.fromEntries(c.map(x => [x.id, x]))
  };
}

// Runs one check on a page that should set it off, and on one that should not.
export const trips = (name, yes, no, opts = {}) =>
  test(name, async () => {
    const [group, id] = name.split(": "),
      [a, b] = await Promise.all([view(yes[0], { ...opts, css: yes[1] }), view(no[0], { ...opts, css: no[1] })]);
    assert.ok(a[group][id], `${id} should be found; got ${Object.keys(a[group])}`);
    assert.ok(!b[group][id], `${id} should not be found: ${JSON.stringify(b[group][id])}`);
  });

// Runs one check on a page that must not set it off.
export const quiet = (name, id, body, css = "", opts = {}) =>
  test(name, async () => {
    const [group, sign] = id.split(": "),
      v = await view(body, { ...opts, css });
    assert.ok(!v[group][sign], `${sign} should not be found: ${JSON.stringify(v[group][sign])}`);
  });

export const four = (cls, inner = i => `<h3>Item ${i}</h3><p>Some words about it here.</p>`) =>
  `<div class="row">${[1, 2, 3, 4].map(i => `<div class="${cls}">${inner(i)}</div>`).join("")}</div>`;
