// Sees a page in motion: while it opens, under the pointer, scrolled from top to bottom, and before and after each thing
// a visitor can work. Answers with the frames and with what really moved.
import { decodePng } from "./pixels.mjs";

const sleep = ms => new Promise(r => setTimeout(r, ms));
const SMALL = 0.25, // how large the pictures are that are only measured
  STOPS = 18,
  THINGS = 10;

// Lives in the page from its first moment. What it remembers about an element stays there, so little has to be sent.
function inPage() {
  const film = (window.__film = { loaded: 0, frames: [], ticking: false });
  addEventListener("load", () => (film.loaded = performance.now()));
  // Nothing leaves the page: the last listener to hear of it calls it off, after the page's own have had their turn.
  addEventListener("submit", e => e.preventDefault());
  addEventListener("click", e => {
    const a = e.target.closest?.("a[href]");
    if (a && !a.getAttribute("href").startsWith("#")) e.preventDefault();
  });
  window.open = () => null;
  HTMLFormElement.prototype.submit = () => {};

  const PICTURE = "svg,canvas,img,video,picture",
    states = new WeakMap(),
    anchors = new WeakMap(),
    restless = new WeakMap(), // what moves by itself, and how far it went
    texts = new Map(),
    round = s => String(s).replace(/-?\d*\.\d+(e-?\d+)?/g, n => (+n).toFixed(2)),
    shows = e => e.checkVisibility({ visibilityProperty: true }) && clear(e) >= 0.1,
    clear = e => {
      let o = 1;
      for (; e && e.nodeType === 1; e = e.parentElement) o *= +getComputedStyle(e).opacity;
      return o;
    },
    big = r => r.width >= 80 && r.height >= 60,
    inView = r => r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight,
    solid = c => /matrix3d/.test(c.transform) || c.transformStyle === "preserve-3d",
    pictured = e => {
      for (; e && e !== document.body; e = e.parentElement)
        if ((e.matches(PICTURE) || solid(getComputedStyle(e))) && big(e.getBoundingClientRect())) return true;
      return false;
    };

  // What an element's place is measured from: what stays put, or the section that slides by with everything in it.
  const anchorOf = e => {
    if (!anchors.has(e)) {
      let a = e;
      if (!/sticky|fixed/.test(getComputedStyle(e).position))
        for (a = e.parentElement; a && a !== document.body; a = a.parentElement)
          if (a.matches("section,article,header,footer") || /sticky|fixed/.test(getComputedStyle(a).position)) break;
      anchors.set(e, a || document.body);
    }
    return anchors.get(e);
  };

  const canvasOf = e => {
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(e, 0, 0, 32, 32);
      return g.getImageData(0, 0, 32, 32).data;
    } catch {
      return null; // it holds a picture from somewhere else
    }
  };

  const stateOf = e => {
    const c = getComputedStyle(e),
      r = e.getBoundingClientRect(),
      a = anchorOf(e),
      b = a === e ? r : a.getBoundingClientRect();
    return {
      r,
      place: [r.left - b.left, r.top - b.top, r.width, r.height],
      look: round([c.transform, c.translate, c.rotate, c.scale, c.opacity, c.visibility, c.clipPath, c.strokeDashoffset, c.color,
        c.backgroundColor, c.backgroundPosition, c.fill, c.filter, e.getAttribute("d"), e.getAttribute("points"), e.currentSrc,
        e.childElementCount ? "" : (e.textContent || "").slice(0, 80)].join("|")),
      canvas: e.localName === "canvas" ? canvasOf(e) : null
    };
  };

  // Compares every element near the view with itself the last time. `idle` says that nobody has done anything meanwhile.
  film.step = ({ idle = false, except = null } = {}) => new Promise(ok => requestAnimationFrame(() => {
    const W = 72, H = 45, cells = new Uint8Array(W * H);
    let n = 0, moved = 0, picture = 0;
    for (const e of document.body.querySelectorAll("*")) {
      if (n >= 1500) break;
      if (/^(script|style|defs|title|desc|br|option|template|link|meta)$/.test(e.localName) || e.closest("defs,symbol,clipPath,mask")) continue;
      const near = e.getBoundingClientRect();
      if (near.bottom < -innerHeight || near.top > 2 * innerHeight || (!near.width && !near.height)) continue;
      n++;
      const now = stateOf(e), old = states.get(e);
      states.set(e, now);
      if (!old) continue;
      let far = Math.max(...now.place.map((v, i) => Math.abs(v - old.place[i]))),
        other = now.look !== old.look;
      if (now.canvas && old.canvas) {
        let d = 0;
        for (let i = 0; i < now.canvas.length; i++) if (Math.abs(now.canvas[i] - old.canvas[i]) > 12) d++;
        if (d > 20) { other = true; far = Math.max(far, d / 8); }
      }
      if (far < 1.5 && !other) continue;
      if (idle) { restless.set(e, Math.max(far, restless.get(e) || 0)); continue; }
      if (restless.has(e) && far < 4 * restless.get(e) + 8) continue;
      const { r } = now;
      if (!inView(r) || e === except || !shows(e)) continue;
      moved++;
      if (pictured(e)) picture++;
      const x1 = Math.min(W - 1, Math.floor((r.right / innerWidth) * W)), y1 = Math.min(H - 1, Math.floor((r.bottom / innerHeight) * H));
      for (let y = Math.max(0, Math.floor((r.top / innerHeight) * H)); y <= y1; y++)
        for (let x = Math.max(0, Math.floor((r.left / innerWidth) * W)); x <= x1; x++) cells[y * W + x] = 1;
    }
    ok({ moved, picture, share: cells.reduce((a, b) => a + b, 0) / cells.length, y: Math.round(scrollY) });
  }));

  // Words that are on the page and have not shown yet. What waits for a press, or is meant for the ear alone, is left out.
  film.read = () => {
    for (const e of document.body.querySelectorAll("*")) {
      if (texts.get(e)?.seen || e.closest("script,style,noscript,template,dialog,[role=dialog],[role=tooltip],[popover],[aria-hidden=true],[inert],[aria-live],defs,title,desc,select")) continue;
      const own = [...e.childNodes].filter(t => t.nodeType === 3).map(t => t.data).join(" ").replace(/\s+/g, " ").trim();
      if ((own.match(/\p{L}/gu) || []).length <= 12) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 20 || r.height < 8 || !inView(r)) continue;
      texts.set(e, { text: own.slice(0, 60), seen: shows(e) });
    }
  };
  film.unseen = () => [...texts.values()].filter(t => !t.seen).map(t => t.text);
  film.wordless = () => {
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), range = document.createRange();
    for (let t; (t = walk.nextNode()); ) {
      if (!t.data.trim() || t.parentElement.closest("script,style,noscript,template")) continue;
      range.selectNodeContents(t);
      const r = range.getBoundingClientRect();
      if (r.width && inView(r) && shows(t.parentElement)) return false;
    }
    return true;
  };

  film.tick = on => {
    film.ticking = on;
    let last = 0;
    const next = t => {
      if (last) film.frames.push(t - last);
      last = t;
      if (film.ticking) requestAnimationFrame(next);
    };
    if (on) requestAnimationFrame(next);
  };

  // The biggest picture in the first view, for the pointer to go over.
  film.biggest = () => {
    let best = null, most = 0;
    for (const e of document.body.querySelectorAll("*")) {
      const c = getComputedStyle(e), r = e.getBoundingClientRect();
      if (!inView(r) || !big(r) || !(e.matches(PICTURE) || solid(c) || /url\(/.test(c.backgroundImage)) || !shows(e)) continue;
      const x = Math.max(0, r.left), y = Math.max(0, r.top), w = Math.min(innerWidth, r.right) - x, h = Math.min(innerHeight, r.bottom) - y;
      if (w * h > most) { most = w * h; best = { x, y, w, h }; }
    }
    return best || { x: innerWidth * 0.2, y: innerHeight * 0.2, w: innerWidth * 0.6, h: innerHeight * 0.6 };
  };
  film.pictures = () => [...document.body.querySelectorAll("*")]
    .filter(e => e.matches(PICTURE) || solid(getComputedStyle(e)))
    .map(e => e.getBoundingClientRect()).filter(r => big(r) && inView(r)).map(r => [r.left, r.top, r.width, r.height]);

  // --- what a hand can work ---
  const HANDS = "button,[role=button],input,select,summary,[role=slider],[role=tab],[tabindex='0']",
    DRAG = /grab|e-resize|ew-resize|col-resize|ns-resize|row-resize|^move/,
    things = new Map();
  const chosen = e => e.disabled || e.checked && e.type === "radio" || e.matches("[aria-disabled=true],[aria-pressed=true],[aria-selected=true],[aria-checked=true][role=radio],[aria-current]:not([aria-current=false])");
  const hits = (e, x, y) => {
    const at = document.elementFromPoint(x, y);
    return !!at && (e.contains(at) || [...(e.labels || [])].some(l => l.contains(at)));
  };
  const seek = () => {
    const all = [];
    for (const e of document.body.querySelectorAll("*")) {
      const c = getComputedStyle(e), own = e.matches(HANDS);
      if (!own && !(/grab|pointer|resize|^move$/.test(c.cursor) && getComputedStyle(e.parentElement).cursor !== c.cursor)) continue;
      if (e.closest("a[href]") || e.localName === "label" || chosen(e) || all.some(o => o.contains(e))) continue;
      if (e.localName === "input" && /^(submit|image|reset|file|hidden|password|email|tel|url)$/.test(e.type)) continue;
      if (e.localName === "button" && e.form && e.type === "submit") continue;
      all.push(e);
    }
    return all;
  };
  // At every stop on the way down: where each of them can be reached, the nearer the middle the better.
  film.reach = () => {
    for (const e of seek()) {
      const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (r.width < 8 || r.height < 8 || !inView(r) || !e.checkVisibility({ visibilityProperty: true })) continue;
      const range = e.type === "range";
      if (!hits(e, x, y) || clear(range ? e.parentElement : e) < 0.3) continue;
      const off = Math.abs(y - innerHeight / 2), old = things.get(e);
      if (!old || off < old.off) things.set(e, { y: scrollY, off });
    }
  };
  const labelOf = e => (e.getAttribute("aria-label") || e.labels?.[0]?.textContent || (e.localName === "select" ? "" : e.textContent) || e.title || e.name || "").replace(/\s+/g, " ").trim().slice(0, 44) ||
    e.localName + (e.id ? `#${e.id}` : e.classList?.length ? `.${e.classList[0]}` : "");
  film.choose = most => {
    const all = [...things].map(([e, t]) => {
        const c = getComputedStyle(e).cursor, drag = e.type === "range" || e.matches("[role=slider]") || DRAG.test(c),
          near = pictured(e) || [...(e.closest("section,figure,article") || e.parentElement).querySelectorAll(PICTURE)].some(p => big(p.getBoundingClientRect())),
          typed = e.localName === "input" && /^(text|search|)$/.test(e.type);
        return {
          e, y: t.y, drag, cursor: c, label: labelOf(e), kind: e.localName === "input" ? e.type : e.localName, typed,
          like: [e.localName, e.type, e.getAttribute("role"), e.getAttribute("class")].join(),
          worth: (drag ? 4 : e.matches(HANDS) ? 2 : 1) + (near ? 2 : 0) - (e.closest("nav,footer") ? 2 : 0)
        };
      }).sort((a, b) => b.worth - a.worth),
      some = all.filter(t => !t.typed), per = {};
    film.hands = (some.length ? some : all).filter(t => (per[t.like] = (per[t.like] || 0) + 1) <= 2).slice(0, most).sort((a, b) => a.y - b.y);
    return film.hands.map(({ e, ...t }) => t);
  };
  // Where to take hold of one of them, and where to let go.
  film.grip = (i, again) => {
    const { e, drag, cursor } = film.hands[i];
    if (!e.isConnected || chosen(e)) return null;
    if (again) e.scrollIntoView({ block: "center", behavior: "instant" });
    const r = e.getBoundingClientRect(), mid = [r.left + r.width / 2, r.top + r.height / 2], box = [r.left, r.top, r.width, r.height];
    let from = mid, to = null;
    if (drag) {
      const range = e.type === "range", tells = n => (range ? e[n] : e.getAttribute(`aria-value${n === "value" ? "now" : n}`)),
        num = (v, other) => (v === "" || v === null || v === undefined || Number.isNaN(+v) ? other : +v),
        down = /ns-|row-/.test(cursor) || e.getAttribute("aria-orientation") === "vertical" || getComputedStyle(e).touchAction === "pan-x" || (range && r.height > 2 * r.width),
        long = down ? r.height : r.width,
        at = f => (down ? [mid[0], r.top + r.height * f] : [r.left + r.width * f, mid[1]]),
        min = num(tells("min"), 0), stands = (num(tells("value"), NaN) - min) / (num(tells("max"), 100) - min),
        high = stands > 0.6, up = down && !range; // one that stands upright has its highest value at the top
      if (!range && long < 120) {
        // a handle: towards where its value can still go or, when it tells none, where there is room
        const by = Number.isNaN(stands) ? ((down ? mid[1] > innerHeight / 2 : mid[0] > innerWidth / 2) ? -150 : 150) : high === down ? 150 : -150;
        to = down ? [mid[0], Math.max(4, Math.min(innerHeight - 4, mid[1] + by))] : [Math.max(4, Math.min(innerWidth - 4, mid[0] + by)), mid[1]];
      } else [from, to] = high !== up ? [at(0.75), at(0.2)] : [at(0.25), at(0.8)]; // let go somewhere else than where it stands now
      if (!hits(e, ...from)) from = mid;
    }
    if (!inView({ left: from[0], right: from[0], top: from[1], bottom: from[1] }) || !hits(e, ...from)) return null;
    return { from, to, box };
  };
  // A list or a number is set from here: the list that a press opens is drawn by the system.
  film.set = i => {
    const { e } = film.hands[i];
    if (e.localName === "select") e.selectedIndex = (e.selectedIndex + 1) % e.options.length;
    else if (e.type === "number") e.value = +e.value + (+e.step || 1) * (+e.max && +e.value >= +e.max ? -1 : 1);
    else e.value = "Hello";
    for (const t of ["input", "change"]) e.dispatchEvent(new Event(t, { bubbles: true }));
  };
  let usual = new Set(), news = 0, watch;
  film.listen = i => {
    const { e } = film.hands[i];
    usual = new Set();
    news = 0;
    film.quiet = true; // what changes now does so by itself
    watch?.disconnect();
    watch = new MutationObserver(all => {
      for (const m of all) film.quiet ? usual.add(m.target) : !usual.has(m.target) && m.target !== e && news++;
    });
    watch.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  };
  film.heard = () => { watch?.disconnect(); return news; };
}

// Which pixels are different, as a mask.
const differ = (a, b) => {
  const out = new Uint8Array(a.w * a.h);
  for (let i = 0; i < out.length; i++)
    for (let c = 0; c < Math.min(3, a.n); c++)
      if (Math.abs(a.data[i * a.n + c] - b.data[i * b.n + c]) > 10) { out[i] = 1; break; }
  return out;
};
// What a scroll changed beyond sliding by: pixels inside a picture that are neither what stood there before nor what the
// scrolling took there. A drawing that a script writes anew each time is another element to the page; from here it is seen.
const beyond = (a, b, by, pictures, alone) => {
  const { w, h, n } = b, raw = new Uint8Array(w * h),
    same = (i, j) => { for (let c = 0; c < Math.min(3, n); c++) if (Math.abs(a.data[i * n + c] - b.data[j * n + c]) > 24) return false; return true; };
  for (const [x0, y0, pw, ph] of pictures)
    for (let y = Math.max(0, Math.floor(y0 * SMALL)); y < Math.min(h, (y0 + ph) * SMALL); y++)
      for (let x = Math.max(0, Math.floor(x0 * SMALL)); x < Math.min(w, (x0 + pw) * SMALL); x++) {
        const p = y * w + x, from = y + Math.round(by * SMALL);
        if (alone[p] || same(p, p) || from < 1 || from >= h - 1) continue;
        if (![0, -1, 1].some(d => same((from + d) * w + x, p))) raw[p] = 1;
      }
  // an edge that fell between two pixels is no change: only what is three wide and three high counts
  const out = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if ([p - w - 1, p - w, p - w + 1, p - 1, p, p + 1, p + w - 1, p + w, p + w + 1].every(q => raw[q]))
        for (const q of [p - w - 1, p - w, p - w + 1, p - 1, p, p + 1, p + w - 1, p + w, p + w + 1]) out[q] = 1;
    }
  return share(out);
};
const share = mask => mask.reduce((a, b) => a + b, 0) / mask.length;
const without = (mask, other) => mask.map((v, i) => (v && !other[i] ? 1 : 0));

// How much of a picture is one flat colour.
const flat = img => {
  const at = new Map();
  for (let i = 0; i < img.data.length; i += img.n) {
    const k = ((img.data[i] >> 2) << 12) | ((img.data[i + 1] >> 2) << 6) | (img.data[i + 2] >> 2);
    at.set(k, (at.get(k) || 0) + 1);
  }
  return Math.max(...at.values()) / (img.w * img.h);
};

export async function film(browser, url, { width = 1440, height = 900, mobile = false, reduced = false, hands = true, theme = "light" } = {}) {
  const page = await browser.newPage({ fresh: true, reads: true }),
    ask = (what, ...given) => page.eval(`__film.${what}(${given.map(g => JSON.stringify(g)).join(", ")})`),
    mouse = (type, x, y, more = {}) => page.cmd("Input.dispatchMouseEvent", { type, x, y, button: "none", ...more }),
    frames = { opening: [], pointer: [], scroll: [], hand: [] };
  let where = 0; // how far down the view is

  const shoot = async (format, scale) => {
      const { data } = await page.cmd("Page.captureScreenshot", {
        format, ...(format === "jpeg" ? { quality: 78 } : {}),
        clip: { x: 0, y: where, width, height, scale }, captureBeyondViewport: false
      });
      return Buffer.from(data, "base64");
    },
    small = async () => decodePng(await shoot("png", SMALL)),
    frame = async (into, caption, more = {}) => {
      where = await page.eval("scrollY");
      into.push({ caption, data: await shoot("jpeg", mobile ? 0.9 : 0.55), y: Math.round(where), ...more });
    };

  try {
    await page.size(width, height, { mobile });
    await page.media({ scheme: theme, reducedMotion: reduced });
    await page.cmd("Page.addScriptToEvaluateOnNewDocument", { source: `(${inPage})()` });

    // Opening: the frames are taken while goto still waits for the network to go quiet.
    let failed = null;
    const there = page.goto(url, { settle: 0 }).catch(e => (failed = e)),
      age = () => page.eval("window.__film?.loaded ? performance.now() - __film.loaded : -1").catch(() => -1),
      until = Date.now() + 25_000;
    let now = -1;
    while ((now = await age()) < 0 && Date.now() < until && !failed) await sleep(20);
    const upTo = async ms => {
      const t = await age();
      if (t >= 0 && t < ms) await sleep(ms - t);
    };
    const still = [];
    for (const [ms, name] of [[150, "0.15"], [700, "0.7"], [1500, "1.5"], [2300, ""], [3000, "3"]]) {
      if (failed) break;
      await upTo(ms);
      if (name) await frame(frames.opening, `opens ${name} s`);
      if (ms >= 1500) still.push(await small());
      if (ms === 1500) await ask("step");
    }
    await there;
    if (failed) throw failed;
    await ask("step", { idle: true });
    await ask("read");
    const own = differ(still[0], still[2]),
      own2 = differ(still[0], still[1]),
      byItself = own.map((v, i) => v || own2[i]),
      idle = share(byItself);

    let pointer = 0;
    if (!mobile) {
      const b = await ask("biggest"),
        y = b.y + b.h / 2;
      let x = 4;
      for (const [name, f] of [["left", 0.12], ["middle", 0.5], ["right", 0.88]]) {
        const to = b.x + b.w * f, from = x;
        for (let i = 1; i <= 6; i++) {
          x = from + ((to - from) * i) / 6;
          await mouse("mouseMoved", x, y);
          await sleep(16);
        }
        await sleep(500);
        await frame(frames.pointer, `pointer ${name}`);
        pointer = Math.max(pointer, share(without(differ(still[2], await small()), byItself)));
      }
      await mouse("mouseMoved", width - 6, height / 2); // out of the way of what scrolls inside the page
      await sleep(300);
    }

    // Scroll. Every stop is compared with the one before.
    await ask("step");
    if (hands) await ask("reach");
    const long = await page.eval("Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - innerHeight"),
      stops = long > 8 ? Math.min(STOPS, Math.ceil(long / (height * 0.45))) : 0,
      scroll = { stops, moving: 0, most: 0, seen: 0, picture: 0, at: [] },
      blank = [];
    let last = { shot: await small(), y: await page.eval("Math.round(scrollY)") };
    for (let i = 1; i <= stops; i++) {
      const target = i === stops ? long : Math.round((long * i) / stops * SMALL) / SMALL;
      await ask("tick", true);
      for (let go = 0, left; go < 60 && Math.abs((left = target - (await page.eval("scrollY")))) > 3; go++) {
        const by = Math.sign(left) * Math.min(Math.abs(left), 110);
        // A page that holds the wheel back, or scrolls elsewhere, is moved along all the same.
        if (mobile || go > 40) await page.eval(`scrollTo({ top: scrollY + ${by}, behavior: "instant" })`);
        else await mouse("mouseWheel", width - 6, height / 2, { deltaX: 0, deltaY: by });
        await sleep(mobile ? 16 : 24);
        if (go % 3 === 2) await ask("read");
      }
      await ask("tick", false);
      await sleep(350);
      const s = await ask("step");
      await ask("read");
      if (hands) await ask("reach");
      await frame(frames.scroll, `scrolled ${s.y.toLocaleString("en-US")} px`);
      scroll.at.push({ y: s.y, share: +s.share.toFixed(3) });
      const now = await small();
      await sleep(120);
      const next = await small(), seen = beyond(last.shot, now, s.y - last.y, await ask("pictures"), differ(now, next));
      last = { shot: next, y: s.y };
      if (s.moved || seen > 0.004) scroll.moving++;
      scroll.most = Math.max(scroll.most, s.share);
      scroll.seen = Math.max(scroll.seen, +seen.toFixed(4));
      if (s.picture || seen > 0.004) scroll.picture++;
      if (flat(now) > 0.985 && (await ask("wordless"))) blank.push(s.y);
    }
    const times = (await page.eval("__film.frames")).sort((a, b) => a - b),
      middle = times[times.length >> 1] || 0;

    // Hand.
    const hand = [];
    for (const [i, t] of (hands && !mobile ? await ask("choose", THINGS) : []).entries()) {
      await page.eval(`scrollTo({ top: ${t.y}, behavior: "instant" })`);
      await sleep(450);
      let g = await ask("grip", i);
      if (!g) {
        g = await ask("grip", i, true);
        await sleep(400);
        g &&= await ask("grip", i);
      }
      if (!g) continue; // covered by something, or gone since
      await mouse("mouseMoved", g.from[0] - 3, g.from[1]);
      await mouse("mouseMoved", ...g.from); // so that hovering is not taken for an answer
      await sleep(350);
      await ask("listen", i);
      await ask("step");
      where = await page.eval("scrollY");
      const before = await small(), from = where;
      await frame(frames.hand, `before: ${t.label}`, { grip: g });
      await sleep(150);
      const alone = differ(before, await small());
      await ask("step", { idle: true });
      await page.eval("__film.quiet = false");

      if (/^(select|number|text|search)$/.test(t.kind)) await ask("set", i);
      else {
        const held = { button: "left", buttons: 1, clickCount: 1 };
        await mouse("mousePressed", ...g.from, held);
        if (g.to)
          for (let k = 1; k <= 8; k++) {
            await mouse("mouseMoved", ...[0, 1].map(c => g.from[c] + ((g.to[c] - g.from[c]) * k) / 8), { button: "left", buttons: 1 });
            await sleep(24);
          }
        await mouse("mouseReleased", ...(g.to || g.from), { ...held, buttons: 0 });
      }
      await sleep(700);
      where = await page.eval("scrollY");
      await frame(frames.hand, `after: ${t.label}`);
      const now = await small(), gone = Math.abs(where - from) > 4,
        s = await page.eval(`__film.step({ except: __film.hands[${i}].e })`),
        news = await ask("heard"),
        changed = gone ? new Uint8Array(1) : without(differ(before, now), alone),
        pictures = await ask("pictures"),
        within = ([x, y, w, h], px, py, more = 0) => px >= x - more && px <= x + w + more && py >= y - more && py <= y + h + more;
      let outside = 0, inPictures = 0;
      if (!gone)
        for (let p = 0; p < changed.length; p++) {
          if (!changed[p]) continue;
          const px = (p % now.w) / SMALL, py = Math.floor(p / now.w) / SMALL,
            inBox = within(g.box, px, py, 6);
          if (!inBox) outside++;
          // a thing that is itself a picture, or lies on one, changes it within its own box
          if ((!inBox || (g.box[2] >= 80 && g.box[3] >= 60)) && pictures.some(b => within(b, px, py))) inPictures++;
        }
      const part = outside / (now.w * now.h),
        own = share(changed);
      hand.push({
        label: t.label,
        kind: t.kind,
        did: g.to ? "dragged" : /^(select|number|text|search)$/.test(t.kind) ? "set" : "pressed",
        outside: gone || part > 0.0003 || s.moved > 0,
        // measured as with scrolling, by the boxes of what changed: a figure of which one digit is new has changed as a whole
        share: gone ? 0 : +Math.max(part, s.share, inPictures / (now.w * now.h)).toFixed(4),
        pixels: +part.toFixed(4),
        picture: !gone && (inPictures / (now.w * now.h) > 0.001 || s.picture > 0),
        // Only what promises to do something: a box to tick has done its work when it is ticked.
        dead: /^(button|range|div|span)$/.test(t.kind) && !gone && !news && !s.moved && part < 0.0003 && (t.kind === "range" || own < 0.0003)
      });
      await ask("read");
      if (await page.eval(`!!document.querySelector("dialog[open],[role=dialog]")`)) // it would cover the next one
        for (const type of ["keyDown", "keyUp"]) await page.cmd("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    }

    return {
      width, height, mobile, frames,
      idle: +idle.toFixed(4), pointer: +pointer.toFixed(4),
      scroll: { ...scroll, most: +scroll.most.toFixed(3) },
      hand, blank,
      unseen: await ask("unseen"),
      errors: page.problems.slice(),
      slow: middle > 50 ? Math.round(middle) : 0
    };
  } finally {
    await page.close();
  }
}

// What a film says about a page: alive in which of the three ways, and what is wrong.
export function verdict(f) {
  const moves = f.idle >= 0.004 || f.pointer >= 0.004,
    scrolls = f.scroll.most > 0.04 || f.scroll.seen > 0.012,
    works = f.hand.some(h => h.picture || h.share >= 0.03);
  return { moves, scrolls, works, alive: moves + scrolls + works >= 2, dead: f.hand.filter(h => h.dead) };
}

const plain = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// Frames side by side with their captions, as one JPEG of at most 1600 by 3200.
async function sheet(browser, rows, cols, w, ratio) {
  const gap = 12, line = 20,
    count = rows.reduce((n, r) => n + Math.ceil(r.length / cols), 0);
  w = Math.min(w, Math.floor((1600 - gap) / cols) - gap, Math.floor(((3200 - gap) / count - gap - line) / ratio));
  const wide = cols * (w + gap) + gap,
    page = await browser.newPage();
  try {
    await page.size(wide, 900);
    await page.goto("about:blank", { settle: 0 });
    await page.eval(`(async html => { document.body.innerHTML = html; await Promise.all([...document.images].map(i => i.decode().catch(() => 0))); })(${JSON.stringify(
      `<style>body{margin:0;background:#8b8b8b;color:#fff;font:13px/${line}px Arial,sans-serif}main{padding:${gap}px;display:grid;gap:${gap}px}div{display:grid;grid-template-columns:repeat(${cols},${w}px);gap:${gap}px}figure{margin:0;position:relative}img{display:block;width:${w}px;height:${Math.round(w * ratio)}px}figcaption{height:${line}px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}</style><main>${rows
        .map(r => `<div>${r.map(f => `<figure><img src="data:image/jpeg;base64,${f.data.toString("base64")}"><figcaption>${plain(f.caption)}</figcaption></figure>`).join("")}</div>`)
        .join("")}</main>`
    )})`);
    const high = await page.eval(`document.querySelector("main").offsetHeight`);
    return await page.shot({ clip: { x: 0, y: 0, width: wide, height: Math.min(3200, high) }, quality: 75 });
  } finally {
    await page.close();
  }
}

// The sheets of a film by their names. A phone has one of its own.
export async function sheets(browser, f) {
  const ratio = f.height / f.width,
    { opening, pointer, scroll, hand } = f.frames;
  if (f.mobile) return { "film-phone.jpg": await sheet(browser, [opening, scroll].filter(r => r.length), 8, 184, ratio) };
  const first = [...opening, ...pointer], // seven in one row are too small to see what the pointer does
    out = { "film-scroll.jpg": await sheet(browser, [first, scroll].filter(r => r.length), 4, 380, ratio) };
  if (hand.length) out["film-hand.jpg"] = await sheet(browser, [hand], hand.length > 6 ? 4 : 2, hand.length > 6 ? 380 : 560, ratio);
  return out;
}

const percent = v => `${+(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;

// The findings in a few plain lines.
export function told(f) {
  const v = verdict(f),
    L = [];
  if (f.mobile) L.push(`On a phone: ${f.scroll.moving} of ${f.scroll.stops} stops changed something, at most ${percent(f.scroll.most)} of the view`);
  else {
    L.push(`First view: ${percent(f.idle)} of it moves by itself, ${percent(f.pointer)} more answers the pointer`);
    L.push(`Scrolling: ${f.scroll.moving} of ${f.scroll.stops} stops changed something, at most ${percent(f.scroll.most)} of the view`);
    for (const h of f.hand)
      L.push(`Hand: “${h.label}” ${h.did}: ${h.dead ? "nothing happens" : h.picture ? `a picture changes (${percent(h.share)} of the view)` : h.outside ? `${percent(h.share)} of the view changes, no picture` : "only the thing itself changes"}`);
    if (!f.hand.length) L.push("Hand: there is nothing to work");
    L.push(`Alive: ${[v.moves && "moves or answers the pointer", v.scrolls && "scrolling works something", v.works && "the hand works something"].filter(Boolean).join(", ") || "in none of the three ways"}`);
  }
  if (f.blank.length) L.push(`Empty view at ${f.blank.map(y => `${y.toLocaleString("en-US")} px`).join(", ")}`);
  if (f.unseen.length) L.push(`Never shows: ${f.unseen.slice(0, 5).map(t => `“${t}”`).join(", ")}`);
  if (f.slow) L.push(`Slow: ${f.slow} ms between two frames while scrolling`);
  for (const p of f.errors.slice(0, 3)) L.push(`Something went wrong in the page: ${p.text}`);
  return L;
}
