// What the film sees of a page in motion, on small pages that move, stand still or are broken.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { launch } from "../skills/bespoke/scripts/lib/chrome.mjs";
import { film, sheets, verdict } from "../skills/bespoke/scripts/lib/film.mjs";
import { tmp } from "./tmp.mjs";

const dir = tmp("film"),
  P = "The town library opens at nine and the reading room fills by ten, mostly with people who come for the newspapers.";
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

const shoot = (name, body, css = "", options = {}) => {
  const f = join(dir, `${name}.html`);
  writeFileSync(f, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>t</title><style>body{margin:0;font:18px/1.5 Georgia,serif;background:#fff;color:#111}section{padding:60px}${css}</style><body>${body}</body></html>`);
  return film(browser, pathToFileURL(f).href, options);
};

test("a still page is still in all three ways, a sticky bar and links included", async () => {
  const f = await shoot(
      "still",
      `<header>Library</header>${`<section><h2>Opening hours</h2><p>${P}</p><svg width="300" height="200"><rect width="300" height="200" fill="#c33"/></svg><p><a href="https://example.com/">Elsewhere</a></p></section>`.repeat(6)}`,
      "header{position:sticky;top:0;background:#eee;padding:16px}"
    ),
    v = verdict(f);
  assert.ok(f.idle < 0.004 && f.pointer < 0.004, `${f.idle} ${f.pointer}`);
  assert.equal(f.scroll.most, 0);
  assert.deepEqual(f.hand, []);
  assert.deepEqual([v.moves, v.scrolls, v.works, v.alive], [false, false, false, false]);
  assert.deepEqual([f.blank, f.unseen, f.errors], [[], [], []]);
  assert.equal(f.frames.opening.length + f.frames.pointer.length, 7);
});

test("a scene worked by scrolling, a thing that follows the pointer and a slider are all seen", async () => {
  const f = await shoot(
      "live",
      `<section class="first"><svg class="eye" width="500" height="400"><rect width="500" height="400" fill="#ddd"/><circle cx="100" cy="200" r="70" fill="#c33"/></svg><p>${P}</p></section>
       <section class="track"><div class="stage"><div class="door"></div></div></section>
       <section><label>Height <input type="range" min="0" max="100" value="20"></label><svg class="bar" width="400" height="300"><rect width="400" height="60" fill="#06c"/></svg></section>`,
      ".track{height:250vh;padding:0}.stage{position:sticky;top:0;height:100vh}.door{width:500px;height:400px;margin:auto;background:#285}",
      {}
    ),
    v0 = verdict(f);
  assert.equal(v0.works, false, "without its script the slider works nothing");
  assert.ok(f.hand[0]?.dead, "a slider that nothing listens to is dead");

  const g = await shoot(
      "alive",
      `<section class="first"><svg class="eye" width="500" height="400"><rect width="500" height="400" fill="#ddd"/><circle cx="100" cy="200" r="70" fill="#c33"/></svg><p>${P}</p></section>
       <section class="track"><div class="stage"><div class="door"></div></div></section>
       <section><label>Height <input type="range" min="0" max="100" value="20"></label><svg class="bar" width="400" height="300"><rect width="400" height="60" fill="#06c"/></svg></section>
       <script>
         const q = s => document.querySelector(s);
         addEventListener("pointermove", e => q("circle").setAttribute("cx", 80 + e.clientX / 3));
         addEventListener("scroll", () => (q(".door").style.transform = "rotate(" + (scrollY - q(".track").offsetTop) / 8 + "deg)"));
         q("input").oninput = e => q(".bar rect").setAttribute("height", e.target.value * 3);
       </script>`,
      ".track{height:250vh;padding:0}.stage{position:sticky;top:0;height:100vh;overflow:hidden}.door{width:500px;height:400px;margin:auto;background:#285}"
    ),
    v = verdict(g);
  assert.ok(g.pointer > 0.004, `pointer ${g.pointer}`);
  assert.ok(g.scroll.most > 0.04 && g.scroll.picture >= 0, `scroll ${g.scroll.most}`);
  assert.equal(g.hand[0].picture, true);
  assert.deepEqual([v.moves, v.scrolls, v.works, v.alive, v.dead.length], [true, true, true, true, 0]);
  const made = await sheets(browser, g);
  assert.deepEqual(Object.keys(made), ["film-scroll.jpg", "film-hand.jpg"]);
  for (const data of Object.values(made)) assert.ok(data[0] === 0xff && data.length > 10_000);
});

test("a dead button, an empty stretch and words that never show are found", async () => {
  const f = await shoot(
    "broken",
    `<section><h1>Opening hours</h1><p>${P}</p><button type="button">Show the plan</button> <button type="button" onclick="this.nextElementSibling.textContent = 'Open until eight tonight'">Tonight</button><p class="say">Ask</p></section>
     <div style="height:2600px"></div>
     <section><p>${P}</p><p style="opacity:0">These words are never shown to anybody</p></section>`
  );
  assert.deepEqual(f.hand.map(h => [h.label, h.dead]).sort(), [["Show the plan", true], ["Tonight", false]]);
  assert.ok(f.blank.length >= 1, "the empty stretch");
  assert.deepEqual(f.unseen, ["These words are never shown to anybody"]);
});

test("a drawing that its script writes anew each time counts as worked, and an upright slider that stands at its top is pulled down", async () => {
  const f = await shoot(
      "anew",
      `<section class="track"><div class="stage"><svg class="lift" width="900" height="600"></svg></div></section>
       <section><p>${P}</p><svg class="cup" width="400" height="300"></svg><div class="grip" role="slider" tabindex="0" aria-label="Press it flat" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="1" aria-valuenow="1"></div></section>
       <script>
         const q = s => document.querySelector(s), box = (h, c) => '<rect x="60" y="' + (290 - h) + '" width="280" height="' + h + '" fill="' + c + '"/>';
         const lift = () => (q(".lift").innerHTML = '<rect x="' + Math.min(600, scrollY / 2) + '" y="150" width="240" height="300" fill="#285"/>');
         addEventListener("scroll", lift); lift();
         let v = 1, held = null;
         const cup = () => { q(".cup").innerHTML = box(20 + 240 * v, "#c33"); q(".grip").setAttribute("aria-valuenow", v); };
         q(".grip").onpointerdown = e => (held = { y: e.clientY, v });
         onpointermove = e => { if (held) { v = Math.max(0, Math.min(1, held.v - (e.clientY - held.y) / 300)); cup(); } };
         onpointerup = () => (held = null);
         cup();
       </script>`,
      ".track{height:260vh;padding:0}.stage{position:sticky;top:0;height:100vh}.grip{width:400px;height:300px;margin-top:-300px;position:relative}"
    ),
    v = verdict(f);
  assert.ok(f.scroll.seen > 0.012, `seen ${f.scroll.seen}`);
  assert.deepEqual(f.hand.map(h => [h.label, h.picture, h.dead]), [["Press it flat", true, false]]);
  assert.deepEqual([v.scrolls, v.works], [true, true]);
});
