// One file that can be sent as it is: fonts and pictures inside, and a deck that fits any window.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launch } from "../skills/bespoke/scripts/lib/chrome.mjs";
import { tmp } from "./tmp.mjs";

const scripts = join(dirname(fileURLToPath(import.meta.url)), "../skills/bespoke/scripts"),
  dir = tmp("pack"),
  away = tmp("sent"); // where nothing lies beside the file, as when it was emailed
const online = await fetch("https://fonts.googleapis.com/css2?family=Besley", { signal: AbortSignal.timeout(6000) })
  .then(r => r.ok, () => false);

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

const pack = (...args) =>
  new Promise(ok =>
    execFile(process.execPath, [join(scripts, "pack.mjs"), ...args], { encoding: "utf8" }, (e, out, err) =>
      ok({ code: e ? e.code : 0, out: out + err })
    )
  );

const file = (name, text) => {
  const f = join(dir, name);
  writeFileSync(f, text);
  return f;
};

const page = (head, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>x</title>${head}</head><body>${body}</body></html>`;
const dot = (name, wide = 40) => file(name, `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="40"><circle cx="20" cy="20" r="20" fill="#b3261e"/></svg>`);

const at = async (f, w, h, offline = false) => {
  const p = await browser.newPage();
  await p.size(w, h);
  await p.media({});
  if (offline) await p.cmd("Network.setBlockedURLs", { urls: ["http://*", "https://*"] });
  await p.goto(pathToFileURL(f).href, { settle: 250 });
  return p;
};

const press = async (p, key) => {
  const code = { ArrowRight: 39, ArrowLeft: 37, End: 35, Home: 36, PageDown: 34, n: 78 }[key];
  for (const type of ["keyDown", "keyUp"])
    await p.cmd("Input.dispatchKeyEvent", {
      type, key, code: key === "n" ? "KeyN" : key, windowsVirtualKeyCode: code, ...(key === "n" && type === "keyDown" ? { text: "n" } : {})
    });
  await new Promise(r => setTimeout(r, 160));
};

// Which slide fills the window: the one under its middle, if all four of its corners are inside.
const SHOWN = `(() => {
  const s = [...document.querySelectorAll("section")], hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest("section");
  if (!hit) return null;
  const r = hit.getBoundingClientRect(), k = innerWidth / document.documentElement.clientWidth || 1;
  return { n: s.indexOf(hit) + 1, left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: innerWidth, h: innerHeight, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
})()`;

const slides = (n, extra = "") => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Deck</title><style>body{margin:0;background:#fff}section{position:relative;width:1920px;height:1080px;overflow:hidden;background:#0b5d4e;color:#fff;font:60px/1.3 Georgia,serif}section:nth-of-type(2){background:#b3261e}h2{margin:0;padding:120px;font-size:150px}</style><body>${Array.from({ length: n }, (_, i) => `<section><h2>Slide ${i + 1}</h2><p>Words</p><aside>Say this on ${i + 1}.</aside></section>`).join("")}${extra}</body></html>`;

describe("pack", { concurrency: 3 }, () => {
  test("a deck fits every window and moves with the keys", async () => {
    const out = join(dir, "deck-out.html"),
      r = await pack(file("deck.html", slides(4)), out);
    assert.equal(r.code, 0, r.out);
    for (const [w, h] of [[1920, 1080], [1440, 760], [1024, 768], [2560, 1300]]) {
      const p = await at(out, w, h),
        inside = (s, n) => {
          assert.ok(s, `no slide in the middle at ${w}x${h}`);
          assert.equal(s.n, n, `${w}x${h}`);
          assert.equal(s.sideways, false, `${w}x${h} scrolls sideways`);
        };
      inside(await p.eval(SHOWN), 1);
      const pic = await p.eval(`(() => { const e = x => document.elementFromPoint(...x)?.closest("section"), w = innerWidth, h = innerHeight, k = Math.min(w / 1920, h / 1080), a = (w - 1920 * k) / 2, b = (h - 1080 * k) / 2, s = document.querySelector("section"); return [[a + 3, b + 3], [w - a - 3, b + 3], [a + 3, h - b - 3], [w - a - 3, h - b - 3]].map(x => e(x) === s); })()`);
      assert.deepEqual(pic, [true, true, true, true], `the corners of slide 1 at ${w}x${h}`);
      await press(p, "ArrowRight");
      inside(await p.eval(SHOWN), 2);
      await press(p, "End");
      inside(await p.eval(SHOWN), 4);
      await press(p, "ArrowLeft");
      inside(await p.eval(SHOWN), 3);
      await p.close();
    }
  });

  test("a window that shows several slides starts at the first and moves one at a time", async () => {
    const out = join(dir, "tall-out.html");
    await pack(file("tall.html", slides(6)), out);
    const p = await at(out, 700, 1300),
      here = () => p.eval("[location.hash, Math.round(scrollY)]");
    assert.deepEqual(await here(), ["", 0]);
    for (const n of [2, 3, 4]) {
      await press(p, "ArrowRight");
      assert.equal((await here())[0], `#${n}`);
    }
    await p.eval("scrollTo(0, document.documentElement.scrollHeight)"); // by hand, to the end
    await new Promise(r => setTimeout(r, 200));
    await press(p, "ArrowLeft");
    assert.equal((await here())[0], "#3"); // from the first of the three now in sight
    await p.close();
  });

  test("what the speaker says stays off the slide until it is asked for", async () => {
    const out = join(dir, "notes-out.html");
    await pack(file("notes.html", slides(2)), out);
    const p = await at(out, 1440, 810),
      seen = () => p.eval(`[...document.querySelectorAll("body *")].filter(e => /^Say this on/.test(e.textContent.trim()) && !e.children.length && e.checkVisibility() && e.getBoundingClientRect().height > 0).map(e => e.textContent.trim())`);
    assert.deepEqual(await seen(), []);
    await press(p, "n");
    assert.deepEqual(await seen(), ["Say this on 1."]);
    await press(p, "ArrowRight");
    assert.deepEqual(await seen(), ["Say this on 2."]);
    await press(p, "n");
    assert.deepEqual(await seen(), []);
    await p.close();
  });

  test("a deck prints one slide to a page", async () => {
    const out = join(dir, "print-out.html");
    await pack(file("print.html", slides(3)), out);
    const p = await at(out, 1440, 810),
      pdf = (await p.pdf()).toString("latin1");
    assert.equal((pdf.match(/\/Type\s*\/Page[^s]/g) || []).length, 3);
    assert.match(pdf, /MediaBox\s*\[\s*0 0 1440(\.\d+)? 810/); // 1920 x 1080 px in points
    await p.close();
  });

  test("a deck with a player of its own keeps it", async () => {
    const out = join(dir, "own-out.html"),
      r = await pack(file("own.html", slides(2, "<script>addEventListener('keydown', e => { if (e.key === 'f') document.documentElement.requestFullscreen(); });</script>")), out);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /its own/);
    assert.doesNotMatch(readFileSync(out, "utf8"), /data-deck/);
    file("player.js", "addEventListener('keydown', e => { if (e.key === 'f') document.documentElement.requestFullscreen(); });");
    const q = await pack(file("own-2.html", slides(2, '<script defer src="data:text/javascript,1"></script><script defer src="player.js"></script>')), out);
    assert.match(q.out, /its own/);
  });

  test("pictures, styles and scripts beside the page go inside it", async () => {
    file("dot.svg", '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="20" fill="#b3261e"/></svg>');
    file("look.css", "h1{color:rgb(1, 2, 3)}.b{width:40px;height:40px;background:url('dot.svg')}");
    file("act.js", "document.title = 'done </' + 'script>';");
    const out = join(dir, "sub-out.html"),
      r = await pack(file("beside.html", `<!doctype html><html lang="en"><meta charset="utf-8"><title>x</title><link rel="stylesheet" href="look.css"><body><h1>Red dot</h1><img src="dot.svg" alt="a dot"><div class="b"></div><script src="act.js"></script></body></html>`), out);
    assert.equal(r.code, 0, r.out);
    const text = readFileSync(out, "utf8");
    assert.doesNotMatch(text, /(src|href)="(dot\.svg|look\.css|act\.js)"|url\('dot/);
    const p = await at(out, 800, 600, true);
    assert.deepEqual(
      await p.eval("[document.images[0].naturalWidth, getComputedStyle(document.querySelector('h1')).color, document.title]"),
      [40, "rgb(1, 2, 3)", "done </script>"]
    );
    await p.close();
  });

  test("the fonts go inside, only the parts that are used", { skip: !online && "no internet" }, async () => {
    const html = words => `<!doctype html><html lang="en"><meta charset="utf-8"><title>x</title><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Besley:wght@400;800&family=Golos+Text&display=swap"><style>h1{font:800 60px Besley,monospace}p{font:20px "Golos Text",monospace}</style><body><h1>${words}</h1><p>Plain words, and a dash \u2013 here.</p></body></html>`,
      a = join(dir, "f1-out.html"),
      b = join(dir, "f2-out.html");
    const [r, q] = await Promise.all([
      pack(file("f1.html", html("Radiators")), a),
      pack(file("f2.html", html("\u0420\u0430\u0434\u0438\u0430\u0442\u043e\u0440")), b) // Cyrillic, which one of the two has
    ]);
    assert.equal(r.code, 0, r.out);
    const text = readFileSync(a, "utf8");
    assert.doesNotMatch(text, /fonts\.(googleapis|gstatic)\.com/);
    assert.ok(text.length < 400_000, `${text.length} characters`);
    assert.ok(readFileSync(b, "utf8").length > text.length + 5000, "the other alphabet is missing");
    const p = await at(a, 1000, 700, true),
      wide = await p.eval(`(async () => { await document.fonts.ready; const w = f => { const s = document.createElement("span"); s.style.cssText = "position:absolute;white-space:nowrap;font:" + f; s.textContent = "Radiators in the reading room"; document.body.append(s); const n = s.offsetWidth; s.remove(); return n; }; return [w("800 60px Besley,monospace"), w("800 60px monospace"), w("20px 'Golos Text',monospace"), w("20px monospace")]; })()`);
    assert.notEqual(wide[0], wide[1]);
    assert.notEqual(wide[2], wide[3]);
    await p.close();
  });

  test("a folder whose pictures a script puts together by name is named", async () => {
    mkdirSync(join(dir, "faces"), { recursive: true });
    dot("faces/ada.svg");
    const js = `document.querySelector("img").src = "faces/" + "ada" + ".svg"`,
      r = await pack(file("faces.html", page("", `<p>Our team</p><img alt="Ada"><script>${js}</script>`)), join(away, "faces.html"));
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /faces\/ \(a script names it/);
  });

  test("the rules that come with a sheet of icons go inside with the icons", { skip: !online }, async () => {
    const out = join(away, "icons.html"),
      r = await pack(file("icons.html", page('<link rel="stylesheet" href="https://fonts.googleapis.com/icon?family=Material+Icons">', '<i class="material-icons">home</i>')), out);
    assert.equal(r.code, 0, r.out);
    const p = await at(out, 800, 600, true);
    // as a picture it is a square, as a word it is not
    assert.deepEqual(await p.eval(`(r => [r.width, r.height])(document.querySelector("i").getBoundingClientRect())`), [24, 24]);
    await p.close();
  });

  test("a typeface whose file a style names itself goes inside too", { skip: !online && "no internet" }, async () => {
    const chrome = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
      theirs = await fetch("https://fonts.googleapis.com/css2?family=Besley", { headers: { "user-agent": chrome } }).then(r => r.text()),
      latin = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)(?=[^}]*U\+0000)/.exec(theirs)[1],
      wide = `(async () => { const w = f => { const s = document.createElement("span"); s.style.cssText = "position:absolute;white-space:nowrap;font:60px " + f; s.textContent = "Radiators"; document.body.append(s); const n = s.offsetWidth; s.remove(); return n; }; await document.fonts.load("60px Besley", "R"); return w("Besley,monospace") !== w("monospace"); })()`;
    assert.ok(theirs.split("@font-face").length > 2, "Google no longer has a file for each alphabet");
    file("besley.css", `h1{color:red}@font-face{font-family:'Besley';src:local("No Such Face"),url(${latin})}`); // no format, no semicolon
    for (const [name, head] of [
      ["copied", `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="preload" as="font" href="${latin}" crossorigin><style>/* ${theirs.replaceAll("*/", "")} */${theirs}h1{font-family:Besley}</style>`],
      ["short", `<style>@font-face{font-family:Besley;src:url("${latin.replace("https:", "")}")}h1{font-family:Besley}</style>`],
      ["beside", '<link rel="stylesheet" href="besley.css">'],
      ["linked", `<link rel="preload" as="font" href="${latin}" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Besley&display=swap"><style>h1{font-family:Besley}</style>`]
    ]) {
      const out = join(away, `face-${name}.html`),
        r = await pack(file(`face-${name}.html`, page(head, "<h1>Radiators</h1>")), out),
        text = readFileSync(out, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      assert.equal(r.code, 0, r.out);
      assert.match(r.out, /with .*Besley inside/, name);
      assert.doesNotMatch(r.out, /[✗·]/, name);
      assert.doesNotMatch(text, /fonts\.gstatic\.com/, name);
      assert.equal(text.match(/data:font\/woff2/g).length, 1, `${name}: only the alphabet of these words`);
      const p = await at(out, 800, 600, true);
      assert.equal(await p.eval(wide), true, `${name}: Besley is not there offline`);
      await p.close();
    }
  });

  test("a typeface file that cannot be had is named, and so is anything else that stays with Google", async () => {
    const out = join(dir, "far-out.html"),
      face = more => `@font-face{font-family:Besley;src:url(https://fonts.gstatic.com/s/besley/v20/x.woff2)${more}}`,
      r = await pack(file("far.html", page(`<style>${face("")}/* ${face("").replaceAll("Besley", "Old")} */${face(";unicode-range:U+0400-04FF").replaceAll("Besley", "Cyrillic")}</style>`, '<h1>Words</h1><img src="https://fonts.gstatic.com/s/i/home/24px.svg" alt="">')), out);
    assert.equal(r.code, 1, r.out);
    assert.deepEqual(r.out.match(/✗ .*/g).map(l => l.replace(/\(.*?\)/, "()")), ["✗ Besley: the font could not be fetched (), so its address stays"]);
    assert.deepEqual(r.out.match(/· .*/g), ["· still needs the internet for https://fonts.gstatic.com/s/i/home/24px.svg"]);
    assert.match(readFileSync(out, "utf8"), /font-family:Besley;src:url\(https:\/\/fonts\.gstatic\.com\/s\/besley\/v20\/x\.woff2\)/);
  });

  test("a font that cannot be had is named, and its link stays", { skip: !online && "no internet" }, async () => {
    const out = join(dir, "bad-out.html"),
      r = await pack(file("bad.html", `<!doctype html><html lang="en"><meta charset="utf-8"><title>x</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=No+Such+Face+Here"><body><p>Words</p></body></html>`), out);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /No Such Face Here/);
    assert.match(readFileSync(out, "utf8"), /No\+Such\+Face\+Here/);
  });

  test("a slide keeps the background it was seen on", async () => {
    const two = "<section><h2>One</h2></section><section><h2>Two</h2></section>",
      css = "body{margin:0;color:#fff}section{width:1920px;height:1080px}";
    for (const [name, more, body, seen] of [
      ["body", "body{background:#10203a}", two, "rgb(16, 32, 58) none"],
      ["yellow", "body{background:#ffd400}", two, "rgb(255, 212, 0) none"],
      ["html", "html{background:#10203a}", two, "rgb(16, 32, 58) none"],
      ["wrap", ".all{background:#10203a}", `<div class="all">${two}</div>`, "rgb(16, 32, 58) none"],
      ["drawn", "body{background:#10203a}.all{background-image:linear-gradient(red,blue)}", `<div class="all">${two}</div>`, "rgb(16, 32, 58) linear-gradient(rgb(255, 0, 0), rgb(0, 0, 255))"],
      ["own", "body{background:#10203a}section{background-image:linear-gradient(red,transparent)}", two, "rgb(16, 32, 58) linear-gradient(rgb(255, 0, 0), rgba(0, 0, 0, 0))"],
      ["mist", "body{background:#10203a}section{background:rgba(255,255,255,.5)}", two, "rgb(16, 32, 58) linear-gradient(rgba(255, 255, 255, 0.5), rgba(255, 255, 255, 0.5))"],
      ["glass", "body{background:linear-gradient(red,blue)}section{background:rgba(255,255,255,.5)}", two, "rgb(255, 255, 255) linear-gradient(rgba(255, 255, 255, 0.5), rgba(255, 255, 255, 0.5)), linear-gradient(rgb(255, 0, 0), rgb(0, 0, 255))"],
      ["none", "", two, "rgb(255, 255, 255) none"]
    ]) {
      const out = join(away, `ground-${name}.html`);
      await pack(file(`ground-${name}.html`, page(`<style>${css}${more}</style>`, body)), out);
      const p = await at(out, 1280, 720);
      assert.deepEqual(
        await p.eval("[...document.querySelectorAll('[data-slide]')].map(s => { const c = getComputedStyle(s); return c.backgroundColor + ' ' + c.backgroundImage; })"),
        [seen, seen],
        name
      );
      await p.close();
    }
  });

  test("an ordinary page is not taken for a deck", async () => {
    const two = "<section><h2>Bread</h2><p>Baked at five.</p></section><section><h2>Cakes</h2><p>To order.</p></section>";
    for (const [name, css, body] of [
      ["limits", ".wrap{max-width:1080px;min-height:720px}", `<div class="wrap">${two}</div>`],
      ["photo", ".photo{width:960px;height:540px}", `${two}<div class="photo"></div>`],
      ["hero", ".hero{width:1080px;height:720px}", `<section class="hero"><h1>Bakery</h1></section>${two}`],
      ["paper", "@media print{section{width:960px;height:540px}}", two],
      ["between", ".hero{width:1080px;height:720px}", '<header>Bakery</header><section class="hero"><h1>Bread</h1></section><footer>Open at five</footer>']
    ]) {
      const out = join(away, `web-${name}.html`),
        r = await pack(file(`web-${name}.html`, page(`<style>body{padding:40px;background:#fff;color:#222}${css}</style>`, body)), out);
      assert.equal(r.code, 0, r.out);
      assert.doesNotMatch(r.out, /Deck/, name);
      const p = await at(out, 1280, 720);
      assert.deepEqual(
        await p.eval("[getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).padding]"),
        ["rgba(0, 0, 0, 0)", "rgb(255, 255, 255)", "40px"],
        name
      );
      await p.close();
    }
  });

  test("a page whose slides turn out to be something else is left as it was", async () => {
    const out = join(away, "gone.html");
    await pack(file("gone.html", page("<style>body{padding:40px;background:#fff}section{width:1920px;height:1080px}</style>", "<section><p>Words</p></section><script>document.querySelector('section').remove()</script>")), out);
    const p = await at(out, 1280, 720);
    assert.deepEqual(
      await p.eval("[getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).padding]"),
      ["rgba(0, 0, 0, 0)", "rgb(255, 255, 255)", "40px"]
    );
    await p.close();
  });

  test("the slides are found whatever else on the page has a size", async () => {
    const words = n => `<h2>Slide ${n}</h2>`,
      three = [1, 2, 3].map(n => `<section>${words(n)}</section>`).join("");
    for (const [name, css, body] of [
      ["photo", ".photo{width:960px;height:540px}section{width:1920px;height:1080px}", three.replace("</h2>", '</h2><div class="photo"></div>')],
      ["cards", "section{width:1920px;height:1080px}section section{width:400px;height:200px}", three.replaceAll("</h2>", "</h2><section>a</section><section>b</section>")],
      ["inside", ".slide{width:1920px;height:1080px}", `<section>${[1, 2, 3].map(n => `<div class="slide">${words(n)}</div>`).join("")}</section>`],
      ["padded", "section{width:1920px;height:1080px;padding:60px}", three],
      ["names", ":root{--wide:1920px;--high:1080px}.all > section:not(.x){width:var(--wide);height:var(--high)}", `<main class="all">${three}</main>`],
      ["nested", ".all{section{height:1080px;width:1920px;h2{margin:0}}}", `<main class="all">${three}</main>`],
      ["least", "section{width:1920px;min-height:1080px}", three],
      ["between", "section{width:1920px;height:1080px}", `<header>Bakery</header>${three}<footer>Open at five</footer>`],
      ["framed", ".frame{width:1920px;height:1080px}.frame section{width:100%;height:100%}", three.replaceAll("<section>", '<div class="frame"><section>').replaceAll("</section>", "</section></div>")],
      ["written", "", three.replaceAll("<section>", '<section style="width:1920px;height:1080px">')],
      ["built", "section{width:1920px;height:1080px}", "<main></main><script>document.querySelector('main').innerHTML = [1, 2, 3].map(n => '<section><h2>Slide ' + n + '</h2></section>').join('')</script>"]
    ]) {
      const out = join(away, `find-${name}.html`),
        r = await pack(file(`find-${name}.html`, page(`<style>body{margin:0;background:#fff}${css}</style>`, body)), out);
      assert.match(r.out, /Deck: fits any window/, name);
      const p = await at(out, 1280, 720);
      await press(p, "ArrowRight");
      assert.deepEqual(
        await p.eval("[document.querySelectorAll('[data-slide]').length, document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('[data-slide]')?.querySelector('h2').textContent, location.hash, document.documentElement.scrollWidth > document.documentElement.clientWidth + 1]"),
        [3, "Slide 2", "#2", false],
        name
      );
      await p.close();
    }
  });

  test("a script that waited for the page still does", async () => {
    file("first.js", "window.order = ['first ' + !!document.querySelector('p')];");
    file("second.js", "order.push('second'); document.querySelector('p').textContent = order.join(', ');");
    const out = join(away, "defer.html"),
      r = await pack(file("defer.html", page('<script src="first.js" defer></script><script defer src="second.js"></script>', "<p>not run</p><script>const s = '</body>';</script>")), out);
    assert.equal(r.code, 0, r.out);
    const p = await at(out, 800, 600);
    assert.equal(await p.eval("document.querySelector('p').textContent"), "first true, second");
    assert.deepEqual(p.problems, []);
    await p.close();
  });

  test("a script that waited for one from the internet still runs after it", async () => {
    file("uses.js", "const word = 'caf\u00e9'; document.querySelector('p').textContent = word + ' ' + window.lib;");
    const out = join(away, "after.html"),
      r = await pack(file("after.html", page('<script defer src="data:text/javascript,window.lib=1"></script><script defer src="uses.js"></script>', "<p>not run</p>")), out);
    assert.equal(r.code, 0, r.out);
    const p = await at(out, 800, 600);
    assert.equal(await p.eval("document.querySelector('p').textContent"), "caf\u00e9 1");
    await p.close();
  });

  test("styles meant for paper or a small screen stay that way", async () => {
    file("paper.css", ".screen{display:none}p{color:red}");
    file("late.css", "p{font-size:33px}");
    file("soon.css", "p{font-weight:800}");
    const out = join(away, "media.html");
    await pack(file("media.html", page(`<link rel="stylesheet" media="print" href="paper.css"><link rel="stylesheet" href="late.css" media="print" onload="this.media='all'"><link rel="preload" as="style" href="soon.css" onload="this.rel='stylesheet'">`, '<p class="screen">Words</p>')), out);
    const p = await at(out, 800, 600),
      seen = () => p.eval("(c => [c.display, c.color, c.fontSize, c.fontWeight])(getComputedStyle(document.querySelector('p')))");
    assert.deepEqual(await seen(), ["block", "rgb(0, 0, 0)", "33px", "800"]);
    await p.media({ print: true });
    assert.equal((await seen())[0], "none");
    await p.close();
  });

  test("fonts asked for on paper only stay that way", { skip: !online && "no internet" }, async () => {
    const out = join(away, "media-font.html");
    await pack(file("media-font.html", page('<link rel="stylesheet" media="print" href="https://fonts.googleapis.com/css2?family=Besley">', "<p>Words</p>")), out);
    assert.match(readFileSync(out, "utf8"), /<style media="print">\s*@font-face/);
  });

  test("every size of a picture goes inside", async () => {
    dot("small.svg");
    dot("large.svg", 80);
    dot("odd (1).svg");
    const out = join(away, "srcset.html"),
      r = await pack(file("srcset.html", page("", `<img src="small.svg" srcset="small.svg 1x, large.svg 2x" alt="a > b"><img src=small.svg alt=""><i style='background:url("small.svg")'></i><b style="background:url('odd (1).svg')"></b><s style="background:image-set('small.svg' 1x)"></s><style>u{background:image-set('small.svg' type('image/svg+xml'), 'large.svg' 2x)}</style>`)), out);
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(readFileSync(out, "utf8"), /\.svg/);
    const p = await at(out, 800, 600);
    assert.deepEqual(await p.eval("[...document.images].map(i => i.naturalWidth)"), [40, 40]);
    assert.deepEqual(p.problems, []);
    await p.close();
  });

  test("styles that bring in other styles take them along", async () => {
    dot("deep.svg");
    file("plain.css", '@import "deeper.css";h1{color:rgb(1, 2, 3)}');
    file("deeper.css", "h2{color:rgb(4, 5, 6);background:url(deep.svg)}");
    file("paper-only.css", "h1,h2{color:red}");
    file("round.css", '@import "round.css";p{color:rgb(7, 8, 9)}');
    file("dead.css", "p{color:red}");
    const out = join(away, "import.html"),
      css = '/* @import "old.css"; url(old.png) */@import "plain.css";@import url("paper-only.css") print;@import url(round.css);h3{color:rgb(9, 9, 9)}@import "dead.css";',
      r = await pack(file("import.html", page(`<style>${css}</style>`, "<h1>a</h1><h2>b</h2><p>c</p><h3>d</h3>")), out);
    assert.equal(r.code, 0, r.out);
    const p = await at(out, 800, 600);
    assert.deepEqual(
      await p.eval("['h1', 'h2', 'p', 'h3'].map(e => getComputedStyle(document.querySelector(e)).color)"),
      ["rgb(1, 2, 3)", "rgb(4, 5, 6)", "rgb(7, 8, 9)", "rgb(9, 9, 9)"]
    );
    assert.match(await p.eval("getComputedStyle(document.querySelector('h2')).backgroundImage"), /^url\("data:image\/svg/);
    assert.deepEqual(p.problems, []);
    await p.close();
  });

  test("what cannot go inside is named", async () => {
    file("dep.js", 'import "./dep-of-dep.js";export const word = "ran";');
    file("dep-of-dep.js", "");
    file("frame.html", "<p>Words</p>");
    file("sheet.css", '@import url("https://example.com/far.css");@import "nowhere.css";');
    const r = await pack(file("left.html", page('<link rel="stylesheet" href="sheet.css">', '<iframe src="frame.html"></iframe><script type="module">import { word } from "./dep.js";document.title = word;</script>')), join(away, "left.html"));
    assert.equal(r.code, 1, r.out);
    for (const name of ["dep.js", "dep-of-dep.js", "frame.html", "nowhere.css"]) assert.match(r.out, new RegExp("✗ [./]*" + name));
    assert.match(r.out, /still needs the internet for https:\/\/example\.com\/far\.css/);
  });

  test("what a link or a script names beside the page is named too", async () => {
    for (const n of ["heart.svg", "lung (1).svg", "liver.svg", "spleen.svg"]) dot(n);
    for (const n of ["handout.pdf", "about.html", "deck.json", "notes"]) file(n, "x");
    mkdirSync(join(dir, "organs"), { recursive: true });
    file("organs/a.svg", "x");
    const f = file("cards.html", page("", `<img id="pic"><a href="handout.pdf" download>Handout</a><a href="about.html#us">About</a>
      <a href="#pic">up</a><a href="cards.html">here</a><a href="gone.pdf">gone</a><a href="/pricing">Pricing</a><a href="https://example.com/x.pdf">far</a>
      <script>const cards=[{img:"heart.svg", say:"it's"},{img:'lung (1).svg'}], notes = "notes", dot = ".", n = "a";
        pic.src=cards[0].img; pic.alt = \`organs/\${n}.svg\`; pic.outerHTML = '<img src="liver.svg?v=2">'; document.body.style.backgroundImage = "url(spleen.svg)"; fetch("deck.json"); location.hash = "nothing.svg"</script>`)),
      out = join(dir, "cards-one.html"),
      r = await pack(f, out);
    assert.equal(r.code, 1, r.out);
    for (const n of ["handout.pdf", "about.html", "heart.svg", "lung (1).svg", "liver.svg", "spleen.svg", "deck.json", "organs/"])
      assert.match(r.out, new RegExp(`✗ ${n.replace(/[().]/g, "\\$&")}`), n);
    assert.equal(r.out.match(/✗/g).length, 8, r.out);
    assert.doesNotMatch(r.out, /nothing had to be put inside/);
  });

  test("a file that a link leads to is named however its address is written", async () => {
    mkdirSync(join(dir, "Meine Bilder"));
    for (const n of ["Bücher Liste.pdf", "50% off.pdf", "plan [2026].pdf", "größe.js", "Meine Bilder/1.jpg"]) file(n, "x");
    const links = (name, ...hrefs) => pack(file(`${name}.html`, page("", hrefs.map(h => `<a href="${h}">Link</a>`).join(""))), join(away, `${name}.html`)),
      named = r => (r.out.match(/✗ .*?(?= \()/g) || []).map(l => l.slice(2)),
      [coded, plainly, none] = await Promise.all([
        links("coded", "B%C3%BCcher%20Liste.pdf", "50%25%20off.pdf#page=2", "plan%20%5B2026%5D.pdf"),
        links("plainly", "Bücher Liste.pdf", "50% off.pdf", "50%%20off.pdf?a", "plan [2026].pdf"),
        links("none", "B%C3%BCcher.pdf", "gone%20%FF.pdf", "mailto:a%20b@example.com", "#B%C3%BCcher%20Liste.pdf")
      ]),
      script = await pack(file("script.html", page("", `<script type="module">import "./gr%C3%B6%C3%9Fe.js"; fetch("B%C3%BCcher%20Liste.pdf"); show(\`Meine%20Bilder/\${n}.jpg\`, "50%", \`Seine%20Bilder/\${n}.jpg\`)</script>`)), join(away, "script.html"));
    assert.equal(coded.code, 1, coded.out);
    assert.deepEqual(named(coded), ["Bücher Liste.pdf", "50% off.pdf#page=2", "plan [2026].pdf"]);
    assert.equal(plainly.code, 1, plainly.out);
    assert.deepEqual(named(plainly), ["Bücher Liste.pdf", "50% off.pdf", "50% off.pdf?a", "plan [2026].pdf"]);
    assert.equal(none.code, 0, none.out);
    assert.match(none.out, /nothing had to be put inside/);
    assert.equal(script.code, 1, script.out);
    assert.deepEqual(named(script), ["./größe.js", "Bücher Liste.pdf", "Meine Bilder/${n}.jpg"]);
  });

  test("a folder that is not there yet is made, and one that cannot be written to is no success", async () => {
    const f = file("small.html", page("", "<h1>Small</h1>")),
      out = join(dir, "final/of all/Organ cards.html"),
      r = await pack(f, out);
    assert.equal(r.code, 0, r.out);
    assert.match(readFileSync(out, "utf8"), /Small/);
    const no = await pack(f, join(dir, "final"));
    assert.equal(no.code, 2, no.out);
    assert.match(no.out, /nothing was written/i);
    assert.doesNotMatch(no.out, /at .*pack\.mjs/);
    const odd = await pack(f, "--notes", join(dir, "odd.html"));
    assert.equal(odd.code, 2);
    assert.match(odd.out, /no --notes/);
    assert.ok(!existsSync(join(dir, "odd.html")));
  });

  test("words that only look like a part of the page are left alone", async () => {
    file("quoted.css", "p{color:red}");
    const noise = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'/%3E%3Crect filter='url(%23n)'/%3E%3C/svg%3E")`,
      js = `const css = '<link rel="stylesheet" href="quoted.css">', pic = p => \`<img src="\${p.src}">\`, font = '@import "https://fonts.googleapis.com/css2?family=Besley";'; document.querySelector('p').textContent = css + pic({ src: 1 });`,
      out = join(away, "quoted.html"),
      r = await pack(file("quoted.html", page(`<style>body{background:${noise}}</style>`, `<!-- <img src="old.png"> --><p>not run</p><script>${js}</script>`)), out);
    // the script may mean the file beside the page, so that is said, but its words stay as they are
    assert.equal(r.code, 1, r.out);
    assert.deepEqual(r.out.match(/✗ \S+/g), ["✗ quoted.css"]);
    const text = readFileSync(out, "utf8");
    assert.ok(text.includes(js) && text.includes(noise), "something was changed");
    const p = await at(out, 800, 600);
    assert.equal(await p.eval("document.querySelector('p').textContent"), '<link rel="stylesheet" href="quoted.css"><img src="1">');
    await p.close();
  });

  test("the help says what is fetched, and from where", async () => {
    const r = await pack("--help");
    assert.equal(r.code, 0);
    assert.match(r.out, /Google Fonts[\s\S]*fonts\.googleapis\.com and fonts\.gstatic\.com/);
  });

  test("it says how to use it when something is missing", async () => {
    const [a, b] = await Promise.all([pack(), pack(join(dir, "nowhere.html"), join(dir, "o.html"))]);
    assert.equal(a.code, 2);
    assert.match(a.out, /pack\.mjs/);
    assert.equal(b.code, 2);
    assert.match(b.out, /Nothing at/);
  });
});
