// Tests for lib/chrome.mjs: what the browser is allowed, what it waits for, and what is cleared away after it.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, utimesSync, writeFileSync
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { again, cutShort, launch, takeSlot } from "../skills/bespoke/scripts/lib/chrome.mjs";
import { grab } from "../skills/bespoke/scripts/lib/deck.mjs";
import { decodePng } from "../skills/bespoke/scripts/lib/pixels.mjs";
import { tmp } from "./tmp.mjs";

const dir = tmp("chrome"),
  snap = fileURLToPath(new URL("../skills/bespoke/scripts/snap.mjs", import.meta.url));
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

const put = (name, text) => {
    const f = join(dir, name);
    writeFileSync(f, text);
    return f;
  },
  page = (head, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>t</title>${head}<body>${body}</body></html>`,
  opened = async (file, options) => {
    const p = await browser.newPage();
    await p.size(800, 600);
    await p.goto(pathToFileURL(file).href, { settle: 50, ...options });
    return p;
  },
  said = p => p.problems.map(x => x.text).join("\n");

test("a script that has to wait for its turn says so once, and goes on when a place is free", async () => {
  const slots = join(tmp("slots"), "s"),
    said = [],
    was = console.error;
  mkdirSync(join(slots, "0"), { recursive: true });
  writeFileSync(join(slots, "0", "pid"), String(process.ppid)); // somebody else, and alive
  console.error = m => said.push(m);
  try {
    setTimeout(() => rmSync(join(slots, "0"), { recursive: true }), 150);
    const free = await takeSlot(slots, 1, 5, 40);
    assert.match(said.join("\n"), /^Other pages are being pictured .* waits for its turn\.$/);
    free();
    said.length = 0;
    (await takeSlot(slots, 1, 5, 40))();
    assert.deepEqual(said, [], "nothing is said when there was no wait");
  } finally {
    console.error = was;
  }
});

describe("a page opened as a file", () => {
  test("cannot read another file, and says so in plain words", async () => {
    const secret = join(tmp("private"), "notes.txt");
    writeFileSync(secret, "dummy private note");
    const p = await opened(put("flyer.html", page("", `<h1>Flyer</h1><script>
      const x = new XMLHttpRequest(); x.onload = () => (window.got = x.responseText); x.onerror = () => (window.got = "refused");
      x.open("GET", ${JSON.stringify(pathToFileURL(secret).href)}); x.send();
    </script>`)));
    assert.equal(await p.eval("window.got"), "refused");
    assert.match(said(p), /notes\.txt.*may not read.*inside the page/s);
    assert.doesNotMatch(said(p), /ERR_FAILED/);
    await p.close();
  });

  test("a script or data beside the page that no browser lets it read is named", async () => {
    put("parts.js", "export const n = 1;");
    put("cards.json", "[1]");
    const p = await opened(put("deck.html", page("", `<h1>Cards</h1><script type="module" src="parts.js"></script><script>fetch("cards.json").catch(() => {})</script>`)));
    assert.match(said(p), /parts\.js/);
    assert.match(said(p), /cards\.json/);
    await p.close();
  });

  test("a file with a % in its name is named like any other", async () => {
    const names = ["50% off.json", "Größe 50%.json", "Größe 2.json"];
    for (const n of names) put(n, "[1]");
    const p = await opened(put("shop.html", page("", `<h1>Shop</h1><script>for (const n of ${JSON.stringify(names)}) fetch(n).catch(() => {})</script>`)));
    for (const n of names) assert.match(said(p), new RegExp(`^${n} was not read: .*inside the page\\.$`, "m"));
    await p.close();
  });

  test("its pictures, typefaces, scripts and style sheets beside it are there all the same", async () => {
    const face = ["/System/Library/Fonts/Supplemental/Arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "C:/Windows/Fonts/arial.ttf"].find(existsSync);
    if (face) copyFileSync(face, join(dir, "own.ttf"));
    put("plain.js", "window.ran = true");
    put("dot.svg", `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="red"/></svg>`);
    put("base.css", "a:focus-visible{outline:3px solid} /* [data-theme=never] */");
    put("own.css", `@import "base.css"; @font-face{font-family:Own;src:url(${face ? "own.ttf" : "data:,"})} [data-theme="night"] h1{color:#fff} h1{font-family:Own}`);
    const p = await opened(put("whole.html", page(`<link rel="stylesheet" href="own.css"><style>p{color:blue}</style><script src="plain.js"></script>`, `<h1>Words</h1><p>More</p><img src="dot.svg">`)));
    assert.equal(await p.eval("window.ran"), true);
    assert.equal(await p.eval("document.images[0].naturalWidth"), 20);
    if (face) assert.equal(await p.eval("[...document.fonts][0].status"), "loaded");
    if (face) assert.equal(said(p), "");
    const rules = await p.rules();
    for (const part of [/\[data-theme="night"\]/, /:focus-visible/, /p\{color:blue\}/]) assert.match(rules, part);
    assert.doesNotMatch(rules, /never/); // a remark in a style sheet is no rule
    await p.close();
  });
});

describe("an address that never answers", () => {
  let deaf, port;
  before(async () => {
    deaf = createServer(c => c.on("error", () => {}));
    await new Promise(r => deaf.listen(0, "127.0.0.1", r));
    ({ port } = deaf.address());
  });
  after(() => deaf.close());

  test("does not keep the page from being pictured, and is named", async () => {
    const t = Date.now(),
      p = await opened(put("deaf.html", page(`<link rel="stylesheet" href="http://127.0.0.1:${port}/css2?family=Inter">`, "<h1>Words</h1><script>setTimeout(() => {}, 1)</script>")), { patience: 1500 });
    assert.equal(await p.rest(3000), true);
    assert.ok((await p.shot()).length > 1000);
    assert.ok(Date.now() - t < 20_000, `${Date.now() - t} ms`);
    assert.match(said(p), new RegExp(`127\\.0\\.0\\.1:${port}/css2\\?family=Inter did not answer`));
    await p.close();
  });

  test("a page that keeps a line open once it is there is left alone", async () => {
    const p = await opened(put("live.html", page("", `<h1>Words</h1><script>fetch("http://127.0.0.1:${port}/live").catch(() => (window.cut = true))</script>`)), { patience: 1500 });
    assert.equal(await p.eval("!!window.cut"), false);
    assert.equal(said(p), "");
    await p.close();
  });
});

test("a page stays awake when others are opened after it", async () => {
  const file = put("awake.html", page("", "<h1>Awake</h1>")),
    first = await opened(file),
    second = await opened(file),
    drawn = p => p.eval(`new Promise(r => { setTimeout(() => r("asleep"), 3000); requestAnimationFrame(() => r("awake")); })`);
  assert.deepEqual([await drawn(first), await drawn(second)], ["awake", "awake"]);
  await first.close();
  await second.close();
});

test("a picture that came back smaller than asked for is noticed", async () => {
  const p = await opened(put("size.html", page("", "<h1>Words</h1>")));
  for (const format of ["png", "jpeg"]) {
    const data = await p.shot({ clip: { x: 0, y: 0, width: 300.4, height: 149.6, scale: 1.5 }, format });
    assert.equal(cutShort(data, { width: 300.4, height: 149.6, scale: 1.5 }), false);
    assert.equal(cutShort(data, { width: 300, height: 170, scale: 1.5 }), true);
    assert.equal(cutShort(data, { width: 330, height: 150, scale: 1.5 }), true);
  }
  await p.close();
});

test("a picture that begins beside the left edge of the window still shows the place that was asked for", async () => {
  const p = await opened(put("halves.html", page("<style>body{margin:0;height:600px;background:linear-gradient(90deg,#f00 50%,#00f 50%)}</style>", ""))),
    takes = {
      shot: (x, scale) => p.shot({ clip: { x, y: 0, width: 800, height: 600, scale }, format: "png" }),
      grab: (x, scale) => grab(p, { x, y: 0, w: 800, h: 600 }, scale)
    };
  for (const [name, take] of Object.entries(takes))
    for (const x of [0, -0.00006, -0.4, -80]) {
      const { w, at } = decodePng(await take(x, 0.25)),
        half = Math.round((400 / (800 + Math.min(0, x))) * w);
      assert.ok(Math.abs(w - (800 + x) / 4) <= 1, `${name} from ${x}: ${w} wide`);
      assert.deepEqual([...at(half - 4, 50)].slice(0, 3), [255, 0, 0], `${name} from ${x}`);
      assert.deepEqual([...at(half + 4, 50)].slice(0, 3), [0, 0, 255], `${name} from ${x}`);
    }
  await p.close();
});

test("a picture that never comes is asked for a second time", async () => {
  const never = new Promise(() => {}),
    late = (ms, v) => new Promise(r => setTimeout(r, ms, v));
  let asked = 0;
  const ask = (...answers) => ((asked = 0), again(() => answers[asked++], 60));
  assert.equal(await ask(Promise.resolve("at once"), "second"), "at once");
  assert.equal(asked, 1, "nobody asks twice for what is there");
  assert.equal(await ask(never, late(20, "second")), "second");
  assert.equal(await ask(late(90, "slow"), never), "slow", "the first answer still counts");
  await assert.rejects(ask(Promise.reject(new Error("no such page"))), /no such page/);
});

test("opening a page leaves no clock running, or the script could not end", async () => {
  const clocks = () => process.getActiveResourcesInfo().filter(r => r === "Timeout").length,
    before = clocks(),
    p = await opened(put("quick.html", page("", "<h1>Words</h1>")));
  assert.equal(clocks(), before);
  await p.close();
});

describe("clearing away", () => {
  const old = new Date(Date.now() - 2 * 864e5),
    folder = (home, name, files, { marked = false, fresh = [] } = {}) => {
      const d = join(home, name);
      mkdirSync(d);
      for (const f of [...files, ...(marked ? [".bespoke"] : [])]) writeFileSync(join(d, f), `<h1>${f}</h1>`);
      for (const f of [...files, ...(marked ? [".bespoke"] : [])]) if (!fresh.includes(f)) utimesSync(join(d, f), old, old);
      utimesSync(d, old, old);
      return d;
    };

  test("Chrome's second folder goes with the browser, and another program's stays", { skip: process.platform === "win32" }, async () => {
    const ours = () =>
        readdirSync(tmpdir()).filter(n => n.startsWith("bespoke-chrome-")).map(n => join(tmpdir(), n)).filter(d => {
          try {
            return readFileSync(join(d, "bespoke-script-and-browser"), "utf8").startsWith(`${process.pid} `);
          } catch {
            return false; // others come and go meanwhile
          }
        }),
      before = ours(),
      one = await launch(),
      profile = ours().find(d => !before.includes(d)),
      chrome = +readFileSync(join(profile, "bespoke-script-and-browser"), "utf8").split(" ")[1],
      link = join(profile, "SingletonSocket"),
      second = dirname(readlinkSync(link)),
      theirs = mkdtempSync(second.slice(0, -6)); // of the same name, but for its last six letters
    for (const n of ["SingletonSocket", "SingletonCookie"]) writeFileSync(join(theirs, n), "");
    try {
      // Asked to quit, Chrome takes the link away first and the folder a moment later. On a busy computer it is stopped in
      // between, and this makes sure of it.
      process.kill(chrome, "SIGSTOP");
      rmSync(link);
      await one.close();
      assert.deepEqual([profile, second, theirs].map(d => existsSync(d)), [false, false, true], second);
    } finally {
      rmSync(theirs, { recursive: true });
    }
  });

  test("only what the scripts made goes, and never what is being worked on", async () => {
    const home = mkdtempSync(join(dir, "t-")),
      theirs = folder(home, "bespoke-resume-gU4MA9", ["page.html", "request.md"]),
      invite = folder(home, "bespoke-wedding-invite", ["card.html"]),
      done = folder(home, "bespoke-look-a1b2c3", ["sheet.jpg", "look.json"], { marked: true }),
      used = folder(home, "bespoke-look-b1b2c3", ["sheet.jpg", "notes.md"], { marked: true, fresh: ["notes.md"] }),
      named = folder(home, "bespoke-look-c1b2c3", ["draft.html"], { marked: true }),
      r = await new Promise(ok =>
        execFile(process.execPath, [snap, join(theirs, "page.html"), join(named, "draft.html"), "--out", join(home, "x.jpg")], {
          env: { ...process.env, TMPDIR: home, TMP: home, TEMP: home }
        }, (e, out, err) => ok({ code: e ? e.code : 0, out: out + err }))
      );
    assert.equal(r.code, 0, r.out);
    assert.deepEqual([theirs, invite, done, used, named].map(d => existsSync(d)), [true, true, false, true, true]);
    assert.ok(existsSync(join(theirs, "request.md")));
  });
});
