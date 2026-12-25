#!/usr/bin/env node
// Turns slides drawn in HTML into a PowerPoint file people can edit: words stay words, boxes stay shapes, tables stay
// tables. Drawings (svg, img, canvas) go in as pictures.
import { createRequire } from "node:module";
import { basename, dirname, extname, join, resolve } from "node:path";
import { writeFileSync } from "node:fs";
import { launch, runAgain } from "./lib/chrome.mjs";
import { open } from "./lib/sources.mjs";
import { lendOfficeFonts, officeFonts } from "./lib/officefonts.mjs";
import { decodePng, hideWords, showWords } from "./lib/pixels.mjs";

const load = createRequire(import.meta.url),
  PptxGenJS = load("./vendor/pptxgen.cjs"),
  JSZip = load("./vendor/jszip.cjs");

const HELP = `node to-pptx.mjs <slides.html> [deck.pptx]

Each slide is one <section> of the same fixed size (1920×1080), stacked in one page.
  <aside> inside a slide becomes its speaker notes.
  <title> and <meta name="author"> become the title and the author of the file.
  Put words in HTML over a drawing, not inside the <svg>, and they stay editable.
  data-picture on any element puts it in as one picture, exactly as drawn.`;

const [src, dest] = process.argv.slice(2).filter(a => !a.startsWith("--"));
if (!src || process.argv.includes("--help")) {
  console.log(HELP);
  process.exit(src ? 0 : 2);
}

// Runs in the page. Marks the slides, and names those that look meant as one but have another size or are hidden.
function pick(selector) {
  const kinds = "section,article,div,li,main",
    box = el => el.getBoundingClientRect(),
    shaped = el => {
      const r = box(el),
        k = r.width / r.height;
      return r.width > 600 && (Math.abs(k - 16 / 9) < 0.02 || Math.abs(k - 4 / 3) < 0.015);
    },
    seen = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    beside = (el, list) =>
      list.some(
        o =>
          o.parentElement === el.parentElement &&
          o.tagName === el.tagName &&
          (el.tagName === "SECTION" || (el.className && o.classList[0] === el.classList[0]))
      ),
    picked = [...document.querySelectorAll(selector || kinds)].filter(el => selector || shaped(el)),
    outer = list => list.filter(el => !list.some(o => o !== el && o.contains(el)));

  // Slides may move through a frame of their own size, by scrolling or by shifting. Such a frame holds several blocks
  // about as large as itself, and some of them lie beside or below it, while the layers of a slide all lie on it. When
  // it does not scroll, and there are others like it or it has a heading of its own, it is a slide after all.
  const reach = (el, frame) => { // how far it sticks out, as a share of its size
    const [r, f] = [box(el), box(frame)];
    return Math.max(f.left - r.left, r.right - f.right, f.top - r.top, r.bottom - f.bottom) / Math.min(r.width, r.height);
  };
  const scrolls = el => {
    const s = getComputedStyle(el),
      [wide, high] = [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight];
    return (/auto|scroll/.test(s.overflowX) && wide > 1) || (/auto|scroll/.test(s.overflowY) && high > 1);
  };
  const slidesIn = (el, _, all) => {
    const inner = outer(picked.filter(o => o !== el && el.contains(o) && seen(o) && box(o).width > box(el).width / 2)).flatMap(slidesIn),
      own = h => h === el || (!inner.includes(h) && !beside(h, inner) && own(h.parentElement)),
      headed = [...el.querySelectorAll("h1,h2,h3")].some(h => seen(h) && box(h).width > 1 && own(h));
    return inner.length > 1 && inner.some(o => reach(o, el) > 0.25) && (scrolls(el) || (all.length === 1 && !headed)) ? inner : [el];
  };
  const slides = selector ? outer(picked) : outer(picked).flatMap(slidesIn),
    frames = picked.filter(el => slides.some(o => o !== el && el.contains(o)));
  slides.forEach((el, i) => el.setAttribute("data-bespoke-frame", i));

  // What a frame cuts off cannot be pictured, so it lets go of it. It keeps its size.
  for (const el of slides)
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflow === "visible") continue;
      const free = ["min-width", "min-height"].filter(k => s.getPropertyValue(k) === "auto");
      p.style.setProperty("overflow", "visible", "important");
      for (const k of free) p.style.setProperty(k, "0", "important");
    }

  // When a deck shows one slide at a time, the frame around them has been picked, and the others are hidden in it.
  const others = [...document.querySelectorAll(kinds)].filter(el => {
    if (selector || slides.some(o => el.contains(o))) return false;
    if (slides.some(o => o.contains(el))) return !el.getClientRects().length && beside(el, picked);
    return beside(el, slides);
  });

  // The words of such a frame itself, but not those of its buttons.
  const around = outer(frames).flatMap(frame => {
    const walk = document.createTreeWalker(frame, 4),
      list = [];
    while (walk.nextNode()) {
      const { data, parentElement: at } = walk.currentNode;
      if (data.trim() && !at.closest("[data-bespoke-frame],aside,script,style,button,nav") && seen(at)) list.push(data);
    }
    return list.join(" ").replace(/\s+/g, " ").trim() || [];
  });
  return {
    count: slides.length,
    around,
    others: others.map(el => {
      const r = box(el),
        title = el.querySelector("h1,h2,h3")?.textContent.replace(/\s+/g, " ").trim() || "one without a title";
      return `${title} (${r.width && seen(el) ? `${Math.round(r.width)} by ${Math.round(r.height)}` : "hidden"})`;
    })
  };
}

// Runs in the page. What was on its way has arrived, and stays there. Photographs that wait until they are scrolled
// into sight are loaded now.
async function settle() {
  const pause = ms => new Promise(r => setTimeout(r, ms)),
    late = [...document.querySelectorAll("img[loading=lazy]")];
  for (const img of late) img.loading = "eager";
  await Promise.race([pause(8000), Promise.all(late.map(img => img.decode().catch(() => {})))]);

  for (const a of document.getAnimations())
    try {
      a.finish();
      if (/forwards|both/.test(a.effect.getComputedTiming().fill)) a.commitStyles();
    } catch {} // it never ends, or it is one of ::before
  const s = document.createElement("style");
  s.textContent = "*{animation:none!important}*,::before,::after{transition:none!important}";
  document.head.append(s);

  // A script may still be moving something, or counting up to a number.
  const state = () =>
    [...document.body.querySelectorAll("*")].map(e => {
      const { x, y } = e.getBoundingClientRect();
      return [x, y, getComputedStyle(e).opacity, e.childElementCount ? "" : e.textContent];
    }).join();
  if (document.scripts.length)
    for (let i = 0, was = ""; i < 15 && was !== (was = state()); i++) await pause(300);
}

// What the browser writes by itself, for each element that has any: the words of ::before and ::after, and the mark of
// a list item, with its place in the page. A script in the page cannot read what a counter or a quotation mark came to.
async function written(page) {
  await page.eval(`(() => {
    const all = document.querySelectorAll("[data-bespoke-frame],[data-bespoke-frame] *");
    all.forEach((e, i) => e.setAttribute("data-bespoke-n", i));
  })()`);
  const { documents, strings } = await page.cmd("DOMSnapshot.captureSnapshot", { computedStyles: [] }),
    [{ nodes, layout }] = documents,
    kinds = new Map(nodes.pseudoType.index.map((n, i) => [n, strings[nodes.pseudoType.value[i]]])),
    told = {};
  for (const [i, n] of layout.nodeIndex.entries()) {
    const kind = kinds.get(n),
      attributes = nodes.attributes[nodes.parentIndex[n]] || [], // names and values in turn
      at = attributes.findIndex((a, j) => j % 2 === 0 && strings[a] === "data-bespoke-n");
    if (!/^(before|after|marker)$/.test(kind) || at < 0) continue;
    const own = ((told[strings[attributes[at + 1]]] ??= {})[kind] ??= { text: "" });
    if (layout.text[i] < 0) own.box = layout.bounds[i];
    else own.text += strings[layout.text[i]];
  }
  return told;
}

// Runs in the page. What the style sheet writes or draws becomes elements, to be read and measured like the rest. One
// more child changes which of its neighbours is the first or the third, so all of them are given back their look.
async function spell(told) {
  const all = [...document.querySelectorAll("[data-bespoke-n]")],
    inks = ["fill", "stroke"].flatMap(k => [k, `${k}-opacity`]),
    drawn = ["color", "display", "opacity", "stroke-width", "visibility", ...inks],
    look = el => {
      const map = el.computedStyleMap();
      return el.ownerSVGElement ? drawn.map(k => [k, `${map.getAll(k)}`]) : [...map].map(([k, v]) => [k, `${v}`]);
    },
    // While a picture is taken, rules of ours hide words and neighbours, or stop the blending. Those have to win.
    ours = /^(visibility|color|-webkit-text-(fill|stroke)-color|text-decoration-color|text-shadow|mix-blend-mode)$/,
    set = (el, k, v) => el.style.setProperty(k, v, ours.test(k) ? "" : "important"),
    made = [],
    looks = new Map();
  for (const [n, t] of Object.entries(told))
    for (const side of ["before", "after"]) {
      const el = all[n];
      if (!t[side] || el.closest("[data-picture]")) continue;
      const s = getComputedStyle(el, `::${side}`),
        part = document.createElement("bespoke-part");
      for (const k of s) if (!/^(content|animation|transition)/.test(k)) set(part, k, s.getPropertyValue(k));
      part.textContent = t[side].text;
      for (const [, src] of s.content.matchAll(/url\("([^"]*)"\)/g)) {
        const img = Object.assign(new Image(), { src });
        img.style.all = "initial";
        await img.decode().catch(() => {});
        part[/^url/.test(s.content) ? "prepend" : "append"](img);
      }
      made.push({ el, side, part });
    }
  for (const { el } of made)
    for (const e of [el, ...el.querySelectorAll("*")]) if (!looks.has(e)) looks.set(e, look(e));

  const off = document.createElement("style");
  off.textContent = "[data-bespoke-before]::before,[data-bespoke-after]::after{content:none!important}";
  document.head.append(off);
  for (const { el, side, part } of made) {
    el.setAttribute(`data-bespoke-${side}`, "");
    side === "before" ? el.prepend(part) : el.append(part);
  }
  const changed = [...looks].map(([el, was]) => {
    const now = new Map(look(el));
    return [el, was.filter(([k, v]) => now.get(k) !== v)];
  });
  for (const [el, list] of changed) for (const [k, v] of list) set(el, k, v);
}

// Runs in the page. Where a slide lies, if its colours have to be looked at: something on it blends with what is under
// it, or letters are filled with a gradient or a picture. Such things are marked.
function stained(index) {
  const slide = document.querySelectorAll("[data-bespoke-frame]")[index],
    { left, top, width, height } = slide.getBoundingClientRect(),
    found = new Set();
  for (const el of slide.querySelectorAll("*")) {
    const s = getComputedStyle(el);
    for (const [name, so] of [["blends", s.mixBlendMode !== "normal"], ["filled", /text/.test(s.webkitBackgroundClip)]])
      if (so) {
        el.setAttribute(`data-bespoke-${name}`, "");
        found.add(name);
      }
  }
  return found.size ? { blends: found.has("blends"), clip: { x: left + scrollX, y: top + scrollY, width, height } } : null;
}

// Runs in the page. Lists what is on one slide, in the order it is painted. `told`: what the browser writes by itself.
// `views`: the pictures of `viewsOf`, if its colours have to be looked at.
async function collect(index, told, views) {
  const slide = document.querySelectorAll("[data-bespoke-frame]")[index],
    F = slide.getBoundingClientRect();
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });

  const rgba = c => {
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = "#000";
    cx.fillStyle = c;
    cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };

  const rect = r => ({ x: r.left - F.left, y: r.top - F.top, w: r.width, h: r.height });

  // How many times larger something is drawn than its style sheet says: its zoom and scale, and those of all around it.
  // The browser gives places as they are drawn, but lengths as they are written.
  const scales = new Map([[null, 1]]);
  const scaled = el => {
    if (!scales.has(el)) {
      const s = getComputedStyle(el),
        m = new DOMMatrix(s.transform),
        [x, y = x] = s.scale === "none" ? [1] : s.scale.split(" ").map(Number);
      scales.set(el, scaled(el.parentElement) * Math.sqrt(Math.abs((m.a * m.d - m.b * m.c) * x * y)));
    }
    return scales.get(el);
  };
  const grown = el => scaled(el) * (el.currentCSSZoom ?? 1);

  // The colour at a point of the slide in each of its pictures, which are half its size.
  const [viewUnder, viewAll, flatUnder, flatAll, viewBehind] = await Promise.all(
    views.map(async b64 => {
      const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))])),
        c = new OffscreenCanvas(img.width, img.height).getContext("2d");
      c.drawImage(img, 0, 0);
      const { data, width, height } = c.getImageData(0, 0, img.width, img.height),
        at = (v, end) => Math.min(end - 1, Math.max(0, Math.floor(v / 2)));
      return ([x, y]) => [...data.subarray((at(y, height) * width + at(x, width)) * 4).subarray(0, 3)];
    })
  );
  // How different two colours look. The eye sees green best and blue least.
  const off = (a, b) => Math.sqrt([0.3, 0.59, 0.11].reduce((sum, k, i) => sum + k * (a[i] - b[i]) ** 2, 0)),
    same = (a, b) => off(a, b) < 2.5,
    far = (a, b) => off(a, b) > 23, // seen at once
    light = c => [0.2126, 0.7152, 0.0722].reduce((sum, k, i) => sum + k * (c[i] / 255) ** 2.2, 0),
    contrast = (a, b) => {
      const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
      return (high + 0.05) / (low + 0.05);
    },
    portion = (list, what) => list.filter(what).length / (list.length || 1);

  // Points spread evenly over a box, at least four pixels apart.
  const spread = ({ x, y, w, h }, most = 400) => {
    const [m, n] = [w, h].map(v => Math.max(1, Math.min(most, Math.floor(v / 4))));
    return Array.from({ length: m * n }, (_, i) => [x + ((i % m) + 0.5) * w / m, y + (Math.floor(i / m) + 0.5) * h / n]);
  };

  // The colour that most of these points have. On a photograph no colour leads, so there it is the mean.
  const mostly = (points, view = viewUnder) => {
    const list = points.map(view),
      counts = new Map();
    for (const c of list) counts.set(`${c}`, (counts.get(`${c}`) || 0) + 1);
    const top = [...counts].sort((a, b) => b[1] - a[1])[0][0].split(",").map(Number);
    return [...(portion(list, c => !far(c, top)) < 0.5 ? top.map((_, i) => list.reduce((sum, c) => sum + c[i], 0) / list.length) : top), 1];
  };

  // The element that blends with what lies under it, together with all that is in it, and what a colour comes to when
  // it is laid over another one in that way.
  const blender = el => el.closest("[data-bespoke-blends]"),
    wayOf = el => getComputedStyle(el).mixBlendMode.replace("plus-", "").replace("normal", "source-over"),
    laid = (way, top, under) => {
      for (const [how, [r, g, b, a = 1]] of [["copy", under], [way, top]]) {
        cx.globalCompositeOperation = how;
        cx.fillStyle = `rgba(${r},${g},${b},${a})`;
        cx.fillRect(0, 0, 1, 1);
      }
      cx.globalCompositeOperation = "source-over";
      return [...cx.getImageData(0, 0, 1, 1).data.slice(0, 3), 1];
    };

  // What an element paints on its box: a colour, and a gradient or a picture. Those that only fill the letters in it are
  // not on the box.
  const fillsLetters = s => /text/.test(s.webkitBackgroundClip),
    coat = s => (fillsLetters(s) ? { back: [0, 0, 0, 0], image: "none" } : { back: rgba(s.backgroundColor), image: s.backgroundImage });

  const out = [];
  let filled = 0, // words whose letters are filled with more than one colour
    blends = 0, // things that lose colours, because they blend with what lies under them
    broken = 0, // tables that could not stay tables
    cut = 0, // words that went in as a picture, because a frame cuts into them
    unseen = 0, // words that are left out, because the page does not show them
    away = 0, // words that lie beside or below the slide
    adorned = 0, // words in a sentence with a border or a gradient of their own
    pic = 0,
    seq = 0;
  const family = s => s.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "");

  const words = (t, s) => {
    t =
      s.textTransform === "uppercase" ? t.toUpperCase()
      : s.textTransform === "lowercase" ? t.toLowerCase()
      : s.textTransform === "capitalize" ? t.replace(/(^|\s)\p{L}/gu, m => m.toUpperCase())
      : t;
    return t;
  };

  // In a flex box the browser calls a line break a block, though it still only breaks the line.
  const inline = el => /^W?BR$/.test(el.tagName) || /^(inline|contents|ruby)$/.test(getComputedStyle(el).display);
  const drawing = /^(svg|img|canvas|video|picture|math|object)$/i;

  // PowerPoint cannot do these itself.
  const odd = (s, turn) =>
    turn === null ||
    (s.clipPath !== "none") ||
    (s.maskImage && s.maskImage !== "none") ||
    s.filter !== "none";

  const spin = (el, s) => {
    // Only plain rotation survives as a native object.
    let a = 0;
    const [across, down = across] = s.scale.split(" ").map(Number); // no numbers when there is none
    if (across <= 0 || Math.abs(across - down) > 0.01) return null;
    if (s.rotate && s.rotate !== "none") a += parseFloat(s.rotate) || 0;
    if (s.transform !== "none") {
      const m = new DOMMatrix(s.transform),
        k = Math.hypot(m.a, m.b);
      if (!m.is2D || Math.abs(k - 1) > 0.01 || Math.abs(m.a * m.c + m.b * m.d) > 0.01) return null;
      a += Math.atan2(m.b, m.a) * 180 / Math.PI;
    }
    return Math.abs(a) < 0.01 ? 0 : a;
  };

  // Changes how an element is set while it is measured. Returns what puts it back.
  const restyle = (el, look) => {
    const was = el.getAttribute("style");
    for (const [k, v] of Object.entries(look)) el.style.setProperty(k, v, "important");
    return () => (was === null ? el.removeAttribute("style") : el.setAttribute("style", was));
  };

  // Taken out of the line, so the words around it close up.
  const lifted = el => {
    const s = getComputedStyle(el);
    return /absolute|fixed/.test(s.position) || s.float !== "none";
  };

  // In a sentence but not one of its words: it goes along as an object of its own.
  const apart = el => {
    if (lifted(el) || drawing.test(el.tagName) || el.dataset.picture !== undefined) return true;
    if (inline(el)) return false;
    const s = getComputedStyle(el),
      turn = spin(el, s);
    return turn !== 0 || odd(s, turn);
  };

  // The colours of a drawing, each with about how much of it there is.
  const paintOf = svg =>
    [...svg.querySelectorAll("path,rect,circle,ellipse,polygon,polyline,line,text")].flatMap(e => {
      const s = getComputedStyle(e),
        b = e.getBoundingClientRect(),
        solid = c => /^(rgb|color|#|ok|lab|lch|hsl)/.test(c);
      return [
        ...(solid(s.fill) ? [[rgba(s.fill), b.width * b.height * 0.5]] : []),
        ...(solid(s.stroke) ? [[rgba(s.stroke), (b.width + b.height) * (parseFloat(s.strokeWidth) || 0)]] : [])
      ];
    });

  // Runs on in the sentence around it. An element that holds a block of its own does not.
  const flows = el => {
    const d = getComputedStyle(el).display;
    if ((!inline(el) && !/^(none|inline|math|ruby)/.test(d)) || d === "inline-table") return false;
    return /none|flex|grid/.test(d) || drawing.test(el.tagName) || [...el.children].every(c => lifted(c) || flows(c));
  };

  // What is in an element, in order: stretches of words, and the blocks between them.
  const stretches = el => {
    const list = [];
    for (const n of el.childNodes) {
      const own = n.nodeType === 1 && !lifted(n) && !flows(n);
      if (own) list.push({ block: n });
      else if (list.at(-1)?.nodes) list.at(-1).nodes.push(n);
      else list.push({ nodes: [n] });
    }
    return list;
  };

  // What a stretch of words brings with it: pictures, and labels that may have a painted box.
  const carried = n =>
    n.nodeType !== 1 || getComputedStyle(n).display === "none" ? []
    : apart(n) ? [n]
    : [...(inline(n) ? [] : [n]), ...[...n.childNodes].flatMap(carried)];

  // The side that words keep to.
  const sideOf = s => {
    const side = s.textAlign.replace("-webkit-", ""),
      [near, far] = s.direction === "rtl" ? ["right", "left"] : ["left", "right"];
    return side === "start" ? near : side === "end" ? far : side;
  };

  // One colour laid over another, either of them perhaps see-through.
  const over = (a, b) => {
    const o = b[3] + a[3] * (1 - b[3]);
    return o ? [...[0, 1, 2].map(i => (b[i] * b[3] + a[i] * a[3] * (1 - b[3])) / o), o] : b;
  };
  const behind = [];
  for (let el = slide; el; el = el.parentElement) behind.unshift(rgba(getComputedStyle(el).backgroundColor));
  const bg = behind.reduce(over, [255, 255, 255, 1]);

  const opacity = el => {
    let o = 1;
    for (let q = el; q && q !== slide.parentElement; q = q.parentElement) o *= +getComputedStyle(q).opacity;
    return o;
  };

  // Letters can be filled with a gradient or a picture. All of them get one of its colours: the strongest that can be
  // read where they stand. When none can, one is made darker or lighter until it can.
  const oneOf = (el, ground) => {
    const s = getComputedStyle(el),
      found = s.backgroundImage.match(/\b(rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\([^()]+\)/g),
      list = (found || [s.backgroundColor, getComputedStyle(el.parentElement).color]).map(c => over(ground, rgba(c))),
      strength = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b),
      clear = list.filter(c => contrast(c, ground) >= 3).sort((a, b) => strength(b) - strength(a));
    let [c] = clear.length ? clear : list.sort((a, b) => contrast(b, ground) - contrast(a, ground));
    while (contrast(c, ground) < 3) c = over(c, light(ground) > 0.18 ? [0, 0, 0, 0.1] : [255, 255, 255, 0.1]);
    return c;
  };

  // The colour of words that is seen, and how solid it is. `at`: points where they stand, if colours are looked at.
  const letterInk = (el, s, at) => {
    const own = rgba(s.webkitTextFillColor || s.color),
      q = blender(el);
    let filling = own[3] < 0.5 ? el : null;
    while (filling && !fillsLetters(getComputedStyle(filling))) filling = filling === slide ? null : filling.parentElement;
    if (!filling && !q) return { color: own, alpha: own[3] * opacity(el) };

    const ground = at.length ? mostly(at) : bg;
    if (filling) filled++;
    const color = filling ? oneOf(filling, ground) : own,
      alpha = color[3] * opacity(el);
    if (!q || !at.length) return { color, alpha };

    // They blend with what is seen around them, or with what lies behind a box that blends as they do, or with nothing in
    // a layer of their own. The letters on the page tell which it is, but the words have to stay readable.
    const way = wayOf(q),
      ink = [...color.slice(0, 3), alpha],
      clear = p => off(viewAll(p), viewUnder(p)),
      core = at.reduce((a, b) => (clear(b) > clear(a) ? b : a)),
      may = [[way, ground], [way, mostly(at, viewBehind)], ["source-over", ground]].map(([how, g]) => laid(how, ink, g)),
      [near] = [...may].sort((a, b) => off(a, viewAll(core)) - off(b, viewAll(core))),
      needed = Math.min(3, contrast(viewAll(core), viewUnder(core)) * 0.8),
      found = contrast(near, ground) < needed ? may.sort((a, b) => contrast(b, ground) - contrast(a, ground))[0] : near;

    // Letters that would not be seen in the file, or in another colour than on the page. How much of a point is letter
    // shows in the picture where nothing blends.
    const inFile = p => {
        const part = off(flatAll(p), flatUnder(p)) / off(color, flatUnder(p)) / alpha;
        return laid("source-over", [...found.slice(0, 3), Math.min(1, part)], viewUnder(p));
      },
      lost = p => !far(found, viewUnder(p)) || (far(color, flatUnder(p)) && far(inFile(p), viewAll(p)));
    if (portion(at.filter(p => far(viewAll(p), viewUnder(p))), lost) > 0.05) blends++;
    return { color: found, alpha: 1 };
  };

  // How words look, in the terms of PowerPoint.
  const lettering = (el, s, at) => {
    const by = grown(el),
      edge = parseFloat(s.webkitTextStrokeWidth) * by;
    return {
      font: family(s),
      size: parseFloat(s.fontSize) * by,
      ...letterInk(el, s, at),
      bold: +s.fontWeight >= 600,
      italic: s.fontStyle !== "normal",
      underline: /underline/.test(s.textDecorationLine),
      strike: /line-through/.test(s.textDecorationLine),
      outline: edge > 0 ? { width: edge, color: rgba(s.webkitTextStrokeColor) } : null,
      spacing: s.letterSpacing === "normal" ? 0 : parseFloat(s.letterSpacing) * by
    };
  };

  // The browser paints in layers, whatever the order in the page: what a negative z-index puts behind, boxes, the lines
  // of a table, what floats, words and drawings, what is positioned, and what has a z-index. Some elements are painted
  // as one, with such layers of their own. So each thing gets a list of numbers, two for every group it is in: the
  // layer, and its place in the page. The first number that differs decides what lies on top.
  const GROUND = -1e9,
    BOX = 0.1,
    LINE = 0.2,
    FLOAT = 0.3,
    WORDS = 0.4,
    PLACED = 0.5;
  const grouped = (el, s, to) => {
    const placed = s.position !== "static",
      item = /flex|grid/.test(getComputedStyle(el.parentElement).display),
      index = s.zIndex !== "auto" && (placed || item),
      context =
        index || +s.opacity < 1 || /transform|opacity/.test(s.willChange) || s.isolation === "isolate" ||
        s.mixBlendMode !== "normal" ||
        [s.transform, s.rotate, s.translate, s.scale].some(v => v !== "none");
    if (!context && !placed && !item && s.float === "none" && !/^inline-/.test(s.display)) return to;
    const layer =
        index ? +s.zIndex || PLACED
        : context || placed ? PLACED
        : s.float === "none" ? WORDS
        : FLOAT,
      group = [...(context || placed ? to.stack : to.group), layer, seq++];
    return { ...to, group, stack: context ? group : to.stack };
  };

  // What the frames around something leave of it to be seen. What hangs over the edge of the slide is not counted:
  // PowerPoint cuts that off itself.
  const framed = (q, position) => {
    const pane = { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9, round: [] };
    for (; q && q !== slide; q = q === card ? null : q.parentElement) {
      const s = getComputedStyle(q);
      // What is positioned is only cut off by what it is positioned in, and by the frames around that.
      if (position === "absolute" && s.position === "static" && s.transform === "none") continue;
      position = s.position;
      if (inline(q)) continue;
      const r = q.getBoundingClientRect(),
        by = grown(q),
        left = r.left + q.clientLeft * by,
        top = r.top + q.clientTop * by,
        [right, bottom] = [left + q.clientWidth * by, top + q.clientHeight * by];
      if (s.overflowX !== "visible") {
        if (left > F.left + 1) pane.left = Math.max(pane.left, left);
        if (right < F.right - 1) pane.right = Math.min(pane.right, right);
      }
      if (s.overflowY !== "visible") {
        if (top > F.top + 1) pane.top = Math.max(pane.top, top);
        if (bottom < F.bottom - 1) pane.bottom = Math.min(pane.bottom, bottom);
      }
      const radius = roundness(s, r, by) - q.clientLeft * by;
      if (radius > 0 && s.overflowX !== "visible") pane.round.push({ left, top, right, bottom, radius });
    }
    return pane;
  };
  const hangsOut = (r, pane, aside, above) =>
      Math.max(pane.left - r.left, r.right - pane.right) > aside ||
      Math.max(pane.top - r.top, r.bottom - pane.bottom) > above,
    within = (r, pane) => {
      const [x, y] = [Math.max(r.left, pane.left), Math.max(r.top, pane.top)],
        [right, bottom] = [Math.min(r.right, pane.right), Math.min(r.bottom, pane.bottom)];
      return new DOMRect(x, y, Math.max(0, right - x), Math.max(0, bottom - y));
    },
    shows = (r, pane) => {
      const { width, height } = within(r, pane);
      return width > 1 && height > 1;
    };

  // The box around several boxes.
  const union = rs => {
    const [x, y] = [Math.min(...rs.map(r => r.x)), Math.min(...rs.map(r => r.y))];
    return { x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y };
  };

  // Where something may be painted: the letters of words, a box with its shadow, all that is in a picture.
  const reachOf = ({ x, y, w, h, ink, el, spill, shadow }) => {
    const all = spill && el ? [...el.querySelectorAll("*")].map(e => rect(e.getBoundingClientRect())) : [],
      r = union([ink || { x, y, w, h }, ...all]),
      [dx, dy, blur] = (shadow?.match(/-?[\d.]+px/g) || [0, 0, 0]).map(parseFloat),
      room = blur + (spill ? 100 : 2);
    return {
      x: r.x + Math.min(0, dx) - room,
      y: r.y + Math.min(0, dy) - room,
      w: r.w + Math.abs(dx) + 2 * room,
      h: r.h + Math.abs(dy) + 2 * room
    };
  };

  // Whether something with square corners reaches out of a round corner of its frame.
  const inCorner = (r, pane) =>
    pane.round.some(f =>
      [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]].some(([x, y]) => {
        const dx = Math.max(f.left + f.radius - x, x - f.right + f.radius),
          dy = Math.max(f.top + f.radius - y, y - f.bottom + f.radius);
        return dx > 0 && dy > 0 && Math.hypot(dx, dy) > f.radius + 0.5;
      })
    );

  const CORNERS = ["TopLeft", "TopRight", "BottomRight", "BottomLeft"],
    SIDES = ["Top", "Right", "Bottom", "Left"];
  const roundness = (s, r, by) =>
    Math.max(
      ...CORNERS.map(k => {
        const v = s[`border${k}Radius`];
        return v.includes("%") ? parseFloat(v) / 100 * Math.min(r.width, r.height) : (parseFloat(v) || 0) * by;
      })
    );
  const borders = (s, by = 1) => ({
    W: SIDES.map(k => (/none|hidden/.test(s[`border${k}Style`]) ? 0 : parseFloat(s[`border${k}Width`]) * by)),
    C: SIDES.map(k => rgba(s[`border${k}Color`])),
    D: SIDES.map(k => s[`border${k}Style`])
  });
  const lined = ({ W, C }) => W.some((w, i) => w > 0 && C[i][3] > 0.01);
  const shadowOf = (s, by = 1) =>
    s.boxShadow === "none" || /^rgba\(0, 0, 0, 0\)/.test(s.boxShadow) ? null
    : s.boxShadow.replace(/-?[\d.]+px/g, v => `${parseFloat(v) * by}px`);

  // What a cell of PowerPoint cannot hold: anything but words and one colour behind them all.
  const foreign = k => {
    const s = getComputedStyle(k),
      r = k.getBoundingClientRect(),
      piece = /^(T[RDH]|THEAD|TBODY|TFOOT)$/.test(k.tagName),
      turn = spin(k, s);
    if (s.visibility === "hidden" || r.width < 0.5 || r.height < 0.5) return false;
    if (k.tagName === "TABLE" || drawing.test(k.tagName) || k.dataset.picture !== undefined) return true;
    if (s.writingMode !== "horizontal-tb" || told[k.dataset.bespokeN]?.marker?.text === "") return true;
    return (
      !inline(k) &&
      (turn !== 0 || odd(s, turn) || coat(s).image !== "none" ||
        (!piece && (coat(s).back[3] > 0.01 || lined(borders(s)) || !!shadowOf(s))))
    );
  };

  // The rows of a table as they show, and which cell stands at each place of them.
  const gridOf = table => {
    const seen = k => k.getClientRects().length > 0,
      rows = [...table.rows].filter(seen),
      grid = rows.map(() => []),
      spots = new Map();
    for (const [y, tr] of rows.entries())
      for (const td of [...tr.cells].filter(seen)) {
        let x = 0;
        while (grid[y][x]) x++;
        const spot = { x, y, right: x + td.colSpan, below: Math.min(rows.length, y + (td.rowSpan || 1e9)) };
        for (let j = y; j < spot.below; j++) for (let i = x; i < spot.right; i++) grid[j][i] = td;
        spots.set(td, spot);
      }
    return { rows, grid, spots, columns: Math.max(0, ...grid.map(r => r.length)) };
  };

  // The line on each side of a cell. Where cells share their lines, all that end there compete, and the widest wins:
  // the cell, the one beside it, their rows, their groups of rows, the table. `once`: a line between two cells goes to
  // one of them.
  const linesOf = (table, { rows, grid, spots, columns }, once) => {
    const { borderCollapse, direction } = getComputedStyle(table),
      shared = borderCollapse === "collapse",
      start = direction === "rtl" ? 1 : 3, // the side where the first column is
      own = new Map();
    const side = (el, i) => {
      if (!own.has(el)) own.set(el, borders(getComputedStyle(el), grown(el)));
      const { W, C, D } = own.get(el);
      return { w: W[i], c: C[i], d: D[i] };
    };
    const ending = (td, i) => { // what has its edge there, from the cell outwards
      const { x, y, right, below } = spots.get(td),
        across = i % 2 === 1;
      if (across && (i === start ? x > 0 : right < columns)) return [td];
      const tr = rows[i === 2 ? below - 1 : y],
        next = across ? null : rows[i === 2 ? below : y - 1],
        group = tr.parentElement;
      return [td, tr, ...(next?.parentElement === group ? [] : [group]), ...(next ? [] : [table])];
    };
    const beside = (td, i) => {
      const { x, y, right, below } = spots.get(td);
      return (
        i === 0 ? grid[y - 1]?.slice(x, right) || []
        : i === 2 ? grid[below]?.slice(x, right) || []
        : grid.slice(y, below).map(r => r[i === start ? x - 1 : right])
      ).filter(Boolean);
    };
    const line = (td, i) => {
      const here = ending(td, i);
      if (!shared) return side(!side(td, i).w && here.includes(table) ? table : td, i);
      const facing = (i + 2) % 4,
        mine = here.map((e, rank) => ({ ...side(e, i), rank })),
        theirs = beside(td, i).flatMap(n => ending(n, facing).map((e, rank) => ({ ...side(e, facing), rank })));
      return [...(i % 3 ? mine : theirs), ...(i % 3 ? theirs : mine)].sort((a, b) => b.w - a.w || a.rank - b.rank)[0];
    };
    return new Map(
      [...spots.keys()].map(td => {
        const all = [0, 1, 2, 3].map(i => line(td, i)),
          left = i => once && (i === 0 || i === start) && beside(td, i).length > 0;
        return [td, { W: all.map((l, i) => (left(i) ? 0 : l.w)), C: all.map(l => l.c), D: all.map(l => l.d) }];
      })
    );
  };

  // The marks of lists that PowerPoint counts or draws itself. It takes one sign, not several.
  const known = (text, style) => {
    const t = text.trim(),
      [, open, core, end] = t.match(/^(\(?)([1-9]\d*|[a-z]|[ivxlcdm]+)([.)]?)$/i) || [],
      roman = /roman/.test(style),
      closed = open ? end === ")" : end || /\d/.test(core),
      digits = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
    if (core && closed && (roman || !/[a-z]{2}/i.test(core))) {
      const low = core.toLowerCase(),
        number =
          /\d/.test(core) ? +core
          : roman ? [...low].reduce((n, c, i) => n + digits[c] * (digits[c] < digits[low[i + 1]] ? -1 : 1), 0)
          : low.charCodeAt(0) - 96,
        kind = /\d/.test(core) ? "arabic" : `${roman ? "roman" : "alpha"}${core === low ? "Lc" : "Uc"}`,
        around = open ? "ParenBoth" : end === ")" ? "ParenR" : end ? "Period" : "Plain";
      if (number > 0) return { text: t, number, style: kind + around };
    }
    if (!/^[^\ud800-\udfff]$/.test(t)) return null;
    const sign = t === "■" ? "▪" : t; // the square of the browser is a small one
    return { code: sign.charCodeAt(0).toString(16).padStart(4, "0").toUpperCase() };
  };

  // Where a point lies when everything around it is level.
  const levelled = (point, turns) =>
    turns.reduceRight((p, { by, from, to }) => {
      const a = -by * Math.PI / 180,
        dx = p.x - to.x,
        dy = p.y - to.y;
      return { x: from.x + dx * Math.cos(a) - dy * Math.sin(a), y: from.y + dx * Math.sin(a) + dy * Math.cos(a) };
    }, point);
  const turned = (point, turns) => // and where it lies on the slide, once all is turned again
    levelled(point, turns.map(({ by, from, to }) => ({ by: -by, from: to, to: from })).reverse());

  // The mark in front of an item of a list, with its middle as it lies when everything around it is level.
  const marks = [];
  const markOf = (el, turns) => {
    const m = told[el.dataset.bespokeN]?.marker;
    if (!m) return null;
    const [x, y, w, h] = m.box,
      look = getComputedStyle(el, "::marker");
    cx.font = `${look.fontStyle} ${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
    const [bare, wide] = [m.text.trim(), m.text].map(t => cx.measureText(t).width * grown(el)),
      kind = m.text && known(m.text, getComputedStyle(el).listStyleType);
    return {
      ...levelled({ x: x + w / 2 - F.left - scrollX, y: y + h / 2 - F.top - scrollY }, turns),
      h,
      look,
      text: m.text,
      kind: kind ? { ...kind, bare, wide, color: rgba(look.color) } : null,
      box: { x: x - F.left - scrollX, y: y - F.top - scrollY, w, h }
    };
  };

  const web = a => (/^(https?|mailto):/.test(a?.href) ? a.href : null);

  // The words of an element as PowerPoint stores them: in runs, each with one look from end to end.
  // Also where they are: the pieces of text, the boxes around them, and where the first letter starts.
  const runsOf = (el, base, turns, nodes = el.childNodes, cell = false) => {
    const runs = [],
      texts = [],
      rects = [];
    let from = null,
      hard = false, // a line break of the page's own came just before
      jump = false; // a picture or the edge of a label came just before

    const visit = (n, link) => {
      if (n.nodeType === 3) {
        const p = n.parentElement,
          s = getComputedStyle(p),
          pre = /pre/.test(s.whiteSpace);
        let t = pre ? n.nodeValue : n.nodeValue.replace(/\s+/g, " ");
        if (!t) return;
        const prev = runs.at(-1),
          range = document.createRange(),
          first = n.nodeValue.search(/\S/);
        range.setStart(n, 0);
        range.setEnd(n, 1);
        const spaced = jump && range.getBoundingClientRect().width > 0; // a space after a picture shows
        range.selectNodeContents(n);
        const here = [...range.getClientRects()].filter(q => q.width > 0.5 && q.height > 0.5),
          end = rects.at(-1);
        if (!pre && (!prev || prev.br || (/\s$/.test(prev.text) && !spaced))) t = t.replace(/^\s+/, "");
        if (!t) return;

        // Room for what stands between two words, given to the letter before it.
        const next = here[0],
          both = jump && prev?.text && end && next,
          level = both && Math.abs(next.top + next.bottom - end.top - end.bottom) < end.height;
        if (level && next.left - end.right > 0.5) {
          const letters = [...prev.text];
          if (letters.length > 1) {
            prev.text = letters.slice(0, -1).join("");
            runs.push({ ...prev, text: letters.at(-1) });
          }
          runs.at(-1).spacing += next.left - end.right;
        }
        if (here.length) jump = false;
        rects.push(...here);
        texts.push({ node: n, hard });
        if (first >= 0) {
          hard = false;
          if (from === null) {
            range.setStart(n, first);
            range.setEnd(n, first + 1);
            from = range.getBoundingClientRect().left;
          }
        }
        const points = views.length && here.length ? spread(union(here.map(rect))) : [],
          at = points.map(([x, y]) => turned({ x, y }, turns)).map(({ x, y }) => [x, y]),
          look = lettering(p, s, at),
          hl =
            p === el || !inline(p) ? null
            : at.length && blender(p) && coat(s).back[3] > 0.05 ? mostly(at)
            : coat(s).back;
        const va =
          p.closest("sup") && el.contains(p.closest("sup")) ? "sup"
          : p.closest("sub") && el.contains(p.closest("sub")) ? "sub"
          : null;
        for (const [i, part] of (pre ? t.split("\n") : [t]).entries()) {
          if (i) runs.push({ br: true });
          if (part)
            runs.push({
              ...look,
              text: words(part, s),
              size: va && base ? base : look.size,
              highlight: hl && hl[3] > 0.05 ? hl : null,
              va,
              link
            });
        }
      } else if (n.nodeType === 1) {
        if (n.tagName === "BR") {
          runs.push({ br: true });
          hard = true;
          return;
        }
        const s = getComputedStyle(n);
        if (s.display === "none") return;
        if (s.visibility === "hidden") {
          if (n.textContent.trim()) unseen++;
          return;
        }
        const edge = !inline(n) || drawing.test(n.tagName);
        if (edge && !lifted(n)) jump = true;
        if (cell ? drawing.test(n.tagName) : apart(n)) return;
        if (inline(n) && (coat(s).image !== "none" || lined(borders(s)))) adorned++;
        for (const c of n.childNodes) visit(c, n.tagName === "A" ? web(n) || link : link);
        if (edge) jump = true;
      }
    };

    for (const c of nodes) visit(c, web(el.closest("a[href]")));
    while (runs.length && !runs.at(-1).br && !runs.at(-1).text.trim()) runs.pop();
    const last = runs.at(-1);
    if (last && last.text) last.text = last.text.replace(/\s+$/, "");
    return { runs, texts, rects, from };
  };

  // The box around the words themselves, without any padding, and how many lines they take.
  const inkBox = rs => {
    if (!rs.length) return null;
    const l = Math.min(...rs.map(q => q.left)),
      t = Math.min(...rs.map(q => q.top));
    return {
      l,
      t,
      r: Math.max(...rs.map(q => q.right)),
      b: Math.max(...rs.map(q => q.bottom)),
      rows: new Set(rs.map(q => Math.round((q.top + q.bottom) / 2 / 6))).size
    };
  };

  // How far apart the style wants the lines.
  const lineOf = q => (q.lineHeight === "normal" ? parseFloat(q.fontSize) * 1.2 : parseFloat(q.lineHeight));

  const textPart = (el, s, turns, z, nodes, company) => {
    const by = grown(el),
      pad = k => (parseFloat(s[k]) || 0) * by,
      r = rect(el.getBoundingClientRect()),
      box = {
        x: r.x + pad("paddingLeft") + pad("borderLeftWidth"),
        w: r.w - pad("paddingLeft") - pad("paddingRight") - pad("borderLeftWidth") - pad("borderRightWidth")
      },
      size = parseFloat(s.fontSize) * by,
      { runs, texts, rects, from } = runsOf(el, size, turns, nodes),
      ink = inkBox(rects);
    if (!ink || !runs.some(r => r.text)) return;
    const big = Math.max(...runs.filter(q => q.size).map(q => q.size));
    cx.font = `${s.fontStyle} ${s.fontWeight} ${big}px ${s.fontFamily}`;
    const fm = cx.measureText("Hg"),
      natural = fm.fontBoundingBoxAscent + fm.fontBoundingBoxDescent;
    const inside = s.listStylePosition === "inside";
    let lh = s.lineHeight === "normal" ? natural : parseFloat(s.lineHeight) * by;

    // The words on the line where the mark of a list stands take it along, if PowerPoint knows its kind. An inside mark
    // that it does not know keeps its room.
    const [line] = rects,
      mark = marks.at(-1),
      off = mark && Math.abs(mark.y + F.top - (line.top + line.bottom) / 2),
      level = mark && !mark.done && off < Math.max(mark.h, line.height) / 2,
      li = level ? mark.kind : null;
    if (li) mark.done = true;
    if (level && !li && inside) company = true;

    let align = sideOf(s);
    if (/flex|grid/.test(s.display) && s.justifyContent === "center") align = "center";
    if (/flex|grid/.test(s.display)) {
      box.x = ink.l - F.left;
      box.w = ink.r - ink.l;
    }

    const upright = s.writingMode === "horizontal-tb",
      set = upright ? lines(texts, align === "left" ? box.x + F.left : null) : null,
      one = set ? !set.cuts.length : ink.rows === 1,
      soft = set ? set.cuts.filter(c => !c.hard) : [];

    // Large words push the lines of a small paragraph apart. PowerPoint has one distance for all of its lines, so it gets
    // the one that brings the last line to its place.
    if (set?.apart > lh + 0.5 && texts.some(({ node: { parentElement: e } }) => lineOf(getComputedStyle(e)) * grown(e) > lh + 0.5)) lh = set.apart;

    // The range box is one natural line box tall per row; the CSS line box is centred on it.
    box.y = ink.t - F.top - (lh - natural) / 2;
    box.h = ink.b - ink.t + lh - natural;

    // Words that follow or go round a picture or a label start where they start on the page.
    let first = 0;
    if (company && set) {
      if (one) {
        box.x = from - F.left;
        box.w = ink.r - from;
      } else if (align === "left") first = Math.max(0, from - F.left - box.x);
    }
    return {
      kind: "text",
      z,
      ...box,
      runs,
      align,
      lh,
      size,
      li,
      inside,
      turns,
      rtl: s.direction === "rtl",
      one,
      first,
      ...(set && align !== "justify" ? { lo: set.lo, hi: set.hi } : {}),
      cuts: soft.length < 6 ? places(texts, soft) : null,
      ink: rect({ left: ink.l, top: ink.t, width: ink.r - ink.l, height: ink.b - ink.t }),
      nowrap: /nowrap|pre$/.test(s.whiteSpace),
      heading: /^H[1-6]$/.test(el.tagName),
      tag: el.tagName,
      vertical: s.writingMode !== "horizontal-tb",
      parent: el.parentElement
    };
  };

  // Where the browser broke the lines. Also how wide a box has to be for its widest line (lo), and how wide it may be
  // before the first word of some line would fit on the line above (hi), and how far apart the lines are.
  // `left`: the edge that every line starts from.
  const lines = (texts, left) => {
    const cuts = [],
      feet = []; // the line on which each row stands, by its largest letters: a small mark may stand higher or lower
    let last = null,
      start = 0,
      lo = 0,
      hi = 1e6,
      gap = 0, // white space since the last letter
      word = null; // the first word of a line, while it is being measured
    const settle = () => {
      if (word) hi = Math.min(hi, word.room + word.to - word.from);
      word = null;
    };
    const stand = (q, e, look) => {
      const large = parseFloat(look.fontSize) * grown(e),
        row = feet.at(-1);
      if (row.large >= large) return;
      cx.font = `${look.fontStyle} ${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
      Object.assign(row, { large, y: q.bottom - cx.measureText("H").fontBoundingBoxDescent * grown(e) });
    };
    for (const { node, hard } of texts) {
      const s = node.nodeValue,
        look = getComputedStyle(node.parentElement),
        r = document.createRange();
      let fresh = hard;
      for (let i = 0; i < s.length; i++) {
        if (/\s/.test(s[i])) {
          if (s[i] === "\n" && /pre/.test(look.whiteSpace)) fresh = true;
          if (!gap) {
            cx.font = `${look.fontStyle} ${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
            gap = (cx.measureText(" ").width + (parseFloat(look.letterSpacing) || 0)) * grown(node.parentElement);
          }
          settle();
          continue;
        }
        r.setStart(node, i);
        r.setEnd(node, i + 1);
        const q = r.getClientRects()[0];
        if (!q) continue;
        const m = (q.top + q.bottom) / 2,
          beside = last && !fresh && q.left >= last.right - 1 && q.top < last.bottom; // small after large
        if (last && !beside && m - last.m > q.height * 0.5) {
          cuts.push({ node, i, hard: fresh });
          feet.push({ large: 0 });
          settle();
          const split = !gap && !/[-–—]/.test(last.letter); // broken inside a word
          if (!fresh) word = { from: q.left, room: last.right - start + gap, split };
          start = left ?? q.left;
        } else if (!last) {
          start = left ?? q.left;
          feet.push({ large: 0 });
        }
        stand(q, node.parentElement, look);
        if (word) word.to = q.right;
        if (word?.split || /[-–—\u2e80-\u9fff]/.test(s[i])) settle(); // a line may break here without a space
        lo = Math.max(lo, q.right - start);
        last = { m, right: q.right, bottom: q.bottom, letter: s[i] };
        gap = 0;
        fresh = false;
      }
    }
    settle();
    return { cuts, lo, hi, apart: feet.length > 1 ? (feet.at(-1).y - feet[0].y) / (feet.length - 1) : 0 };
  };

  // The same breaks as places in the words, counted in letters. White space does not count: the page may hold more of
  // it than it shows.
  const places = (texts, cuts) => {
    const full = [];
    let acc = "";
    for (const { node } of texts) {
      for (const c of cuts)
        if (c.node === node) full.push((acc + node.nodeValue.slice(0, c.i)).replace(/\s/g, "").length);
      acc += node.nodeValue;
    }
    return full;
  };

  // A picture of an element: of all that is in it, or only of its own box. What may be painted outside that box is
  // looked for when the picture is taken.
  const snapshot = (el, s, z, home, whole, alt = "") => {
    const said = el.getAttribute("aria-label") || el.getAttribute("alt") || el.querySelector("title")?.textContent;
    el.dataset.bespokePic ||= `${index}-${pic++}`;
    out.push({
      kind: "picture",
      home,
      z,
      turns: level,
      el,
      id: el.dataset.bespokePic,
      whole,
      asked: el.dataset.picture !== undefined,
      mix: blender(el) || (whole && el.matches("svg,[data-picture]") && el.querySelector("[data-bespoke-blends]") ? el : null),
      spill: (whole && s.overflow === "visible") || !!shadowOf(s) || s.filter !== "none" || s.clipPath !== "none",
      link: web(el.closest("a[href]")),
      alt: whole ? said || alt : "",
      paint: whole && el.tagName.toLowerCase() === "svg" ? paintOf(el) : []
    });
  };

  // Where the lines of its own words lie. Not those of a block or a picture among them.
  const wordsIn = n =>
    n.nodeType === 3 && n.nodeValue.trim() ? [n]
    : n.nodeType !== 1 || apart(n) ? []
    : [...n.childNodes].flatMap(wordsIn);
  const linesIn = n => {
    const r = document.createRange();
    r.selectNodeContents(n);
    return [...r.getClientRects()].filter(q => q.width > 0.5);
  };

  // to: the group it is painted in, and what it has been turned with. home: the painted box these words sit in.
  // bare: only the box, for a label whose words are in the sentence around.
  const level = [],
    ruled = new Map(), // the lines of the cells of tables that come apart
    rules = []; // those that lie on the edge between two cells
  let card = slide; // what was turned last, and is level while it is measured
  const visit = (el, to, home = null, bare = false) => {
    const s = getComputedStyle(el);
    if (s.display === "none" || /^(ASIDE|SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(el.tagName)) return;
    if (s.visibility === "hidden" || +s.opacity < 0.02) {
      if (el.textContent.trim()) unseen++;
      return;
    }
    const r = el.getBoundingClientRect(),
      turn = spin(el, s),
      inner = bare ? to : grouped(el, s, to),
      z = layer => [...inner.group, layer, seq++];

    // Drawings, photographs and whatever PowerPoint cannot do itself go in as pictures.
    if (el.dataset.picture !== undefined || (el !== slide && (odd(s, turn) || drawing.test(el.tagName))))
      return snapshot(el, s, z(WORDS), home, true);

    // So do words that a frame cuts into. Words that it hides altogether are left out.
    const parts = stretches(el),
      frame = framed(el === card ? null : el.parentElement, s.position),
      pane = framed(el, "static"),
      strips = parts.flatMap(p => p.nodes || []).flatMap(wordsIn).flatMap(linesIn),
      seen = strips.filter(q => shows(q, pane)),
      cutInto = seen.length > 0 && (seen.length < strips.length || seen.some(q => hangsOut(q, pane, 2, q.height / 5)));
    if (!bare && (turn ? hangsOut(r, frame, 1, 1) : cutInto)) {
      if (el.textContent.trim() && shows(r, frame)) cut++;
      return snapshot(el, s, z(WORDS), home, true, el.textContent.replace(/\s+/g, " ").trim());
    }

    // Something turned is listed as if it were level, together with all that is in it. It is turned at the very end.
    if (turn) {
      const middle = () => {
          const { x, y, w, h } = rect(el.getBoundingClientRect());
          return { x: x + w / 2, y: y + h / 2 };
        },
        now = middle(),
        around = card,
        back = restyle(el, { transform: "rotate(0)", rotate: "none" });
      card = el;
      visit(el, { ...to, turns: [{ by: turn, from: middle(), to: now }, ...to.turns] }, home);
      card = around;
      return back();
    }

    // A table stays a table, unless there is more in its cells than words, or it is turned. Then its cells are painted
    // boxes, and all lines are theirs.
    const isTable = el.tagName === "TABLE",
      piece = /^(TR|TBODY|THEAD|TFOOT)$/.test(el.tagName),
      shared = (isTable || piece || /^T[DH]$/.test(el.tagName)) && s.borderCollapse === "collapse",
      whole = isTable && !to.turns.length && ![...el.querySelectorAll("thead,tbody,tfoot,tr,tr *")].some(foreign),
      grid = isTable && gridOf(el);
    if (isTable && !whole) {
      broken++;
      if (shared) for (const [td, lines] of linesOf(el, grid, true)) ruled.set(td, lines);
    }

    // A painted box becomes a shape. With a gradient, a soft shadow or uneven corners, say, it has to be a picture.
    let shell = null;
    const { back, image } = coat(s),
      fill = el !== slide && back[3] > 0.01 ? back : null,
      by = grown(el),
      { W, C, D } = ruled.get(el) || borders(s, by),
      radius = roundness(s, r, by),
      inset = /inset/.test(s.boxShadow),
      shadow = el !== slide || inset ? shadowOf(s, by) : null,
      shown = within(r, frame),
      layer = bare ? WORDS : inner === to ? BOX : GROUND;
    if (piece || (isTable && shared)) W.fill(0);
    if (
      !whole && !inline(el) && r.width > 0.5 && r.height > 0.5 && shown.width > 0 && shown.height > 0 &&
      (fill || lined({ W, C }) || image !== "none" || shadow)
    ) {
      const mixed = new Set(C.filter((c, i) => W[i] > 0).map(String)).size > 1 || new Set(W).size > 1,
        soft = shadow && !/^rgba?\([^)]+\) -?[\d.]+px -?[\d.]+px [\d.]+px 0px$/.test(shadow),
        uneven = new Set(CORNERS.map(k => s[`border${k}Radius`])).size > 1,
        wedge = mixed && !el.clientWidth && !el.clientHeight, // a triangle made of nothing but borders
        clipped = hangsOut(r, frame, 1, 1),
        plain = !W.some(w => w > 0) && !radius && !shadow,
        trimmed = (clipped && !plain) || inCorner(shown, frame);
      if (image !== "none" || inset || soft || uneven || wedge || trimmed)
        snapshot(el, s, z(layer), home, false);
      else {
        const box = {
            kind: "box",
            home,
            ...rect(clipped ? shown : r),
            turns: inner.turns,
            fill,
            W,
            C,
            D,
            mixed,
            radius,
            shadow,
            o: opacity(el),
            mix: blender(el)
          },
          lines = W.some(w => w > 0);
        if (!shared || !lines || fill) {
          shell = { ...box, z: z(layer), ...(shared ? { W: [0, 0, 0, 0], mixed: false } : {}) };
          out.push(shell);
        }
        if (shared) {
          // Cells that share their lines have them on the edge between them, over the fill of both.
          const { x, y, w, h } = box,
            [top, right, bottom, left] = W,
            [wide, high] = [w + (left + right) / 2, h + (top + bottom) / 2];
          const strips = [
            [x - left / 2, y - top / 2, wide, top],
            [x + w - right / 2, y - top / 2, right, high],
            [x - left / 2, y + h - bottom / 2, wide, bottom],
            [x - left / 2, y - top / 2, left, high]
          ];
          for (const [i, [x, y, w, h]] of strips.entries())
            if (W[i] > 0 && C[i][3] > 0.01)
              rules.push({ ...box, x, y, w, h, z: z(LINE), fill: C[i], W: [0, 0, 0, 0], mixed: false, shadow: null });
        }
      }
    }
    if (el === slide) shell = null; // its border holds nothing

    if (bare) return;

    if (whole) {
      // The words of a cell, a list of runs for each stretch between two blocks. The mark of a list is one of them.
      const paras = b => {
        const list = stretches(b)
            .flatMap(q =>
              q.block
                ? paras(q.block)
                : [{ el: b, runs: runsOf(b, parseFloat(getComputedStyle(b).fontSize) * grown(b), inner.turns, q.nodes, true).runs }]
            )
            .filter(p => p.runs.some(t => t.text)),
          mark = told[b.dataset.bespokeN]?.marker;
        if (mark && list.length) list[0].runs.unshift({ ...list[0].runs.find(t => t.text), text: mark.text });
        return list;
      };

      // An empty cell has no height of its own on the page, but PowerPoint gives it that of one line. Where there is
      // less room than that, its letters are smaller.
      const blank = (el, room) => {
          const q = getComputedStyle(el),
            lh = lineOf(q) * grown(el),
            fit = lh > room ? Math.max(0, room) / lh : 1;
          return { size: parseFloat(q.fontSize) * grown(el) * fit, lh: lh * fit };
        };

      const { rows, spots, columns } = grid,
        lines = linesOf(el, grid),
        rtl = s.direction === "rtl", // the first column is on the right
        spans = rows.map(tr => rect(tr.getBoundingClientRect()));
      const left = Math.min(...spans.map(q => q.x)),
        top = Math.min(...spans.map(q => q.y));
      if (columns) out.push({
        kind: "table",
        home,
        z: z(WORDS),
        turns: level,
        x: left,
        y: top,
        w: Math.max(...spans.map(q => q.x + q.w)) - left,
        h: Math.max(...spans.map(q => q.y + q.h)) - top,
        rtl,
        rows: rows.map((tr, y) => ({
          h: tr.getBoundingClientRect().height,
          // PowerPoint calls a file damaged when a row has fewer cells than the table has columns.
          missing: Array(columns - grid.grid[y].filter(Boolean).length).fill(blank(tr, tr.getBoundingClientRect().height)),
          cells: [...tr.cells].filter(td => spots.has(td)).map(td => {
            const q = getComputedStyle(td),
              spot = spots.get(td),
              parts = paras(td),
              lead = parts[0]?.el,
              box = td.getBoundingClientRect(),
              pad = SIDES.map(k => parseFloat(q[`padding${k}`]) * grown(td)),
              { W, C, D } = lines.get(td),
              own = [el, tr.parentElement, tr, td].map(k => coat(getComputedStyle(k)).back).reduce(over),
              fill = own[3] > 0.01 && blender(td) ? mostly(spread(rect(box))) : own;
            return {
              col: spot.x,
              left: rtl ? -box.right : box.left,
              right: rtl ? -box.left : box.right,
              runs: parts.flatMap((p, i) => [...(i ? [{ br: true }] : []), ...p.runs]),
              rtl: q.direction === "rtl",
              align: sideOf(q),
              valign: q.verticalAlign === "middle" ? "middle" : q.verticalAlign === "bottom" ? "bottom" : "top",
              fill: fill[3] > 0.01 ? fill : null,
              pad,
              W,
              C: C.map(c => (c[3] > 0.01 ? over(over(bg, fill), c) : c)), // no line of a cell can be see-through
              D,
              cols: spot.right - spot.x,
              rowsp: spot.below - spot.y,
              ...(lead ? { lh: lineOf(getComputedStyle(lead)) * grown(lead) } : blank(td, box.height - pad[0] - pad[2]))
            };
          })
        }))
      });

      if (el.caption) visit(el.caption, inner, home);
      return;
    }

    // Does this element hold words of its own, or only other blocks?
    const mark = markOf(el, inner.turns),
      place = out.length;
    if (mark) marks.push(mark);
    for (const { block, nodes } of parts) {
      if (block) {
        visit(block, inner, shell || home);
        continue;
      }
      const direct = nodes.some(n => n.nodeType === 3 && n.nodeValue.trim()),
        kids = nodes.filter(n => n.nodeType === 1),
        near = kids.filter(k => !lifted(k)),
        inlineKids = near.some(k => inline(k) && k.textContent.trim() && !drawing.test(k.tagName));
      if (!direct && !(inlineKids && near.every(k => inline(k)))) {
        for (const k of kids) visit(k, inner, shell || home);
        continue;
      }

      const company = kids.flatMap(carried);
      for (const k of company) if (!apart(k)) visit(k, inner, shell || home, true);
      const t = seen.length ? textPart(el, s, inner.turns, z(WORDS), nodes, company.length > 0) : null;
      if (t) {
        t.firm = t.heading || (!t.one && t.runs.length < 4 && t.size > 44);
        t.home = shell || home;
        t.own = !!shell && parts.length === 1 && company.every(lifted); // all the words there are in the box
        if (!t.turns.length && (t.ink.x >= F.width || t.ink.y >= F.height)) away++;
        out.push(t);
      }
      for (const k of company) if (apart(k)) visit(k, inner, shell || home);
    }
    if (!mark) return;

    // A mark that is not PowerPoint's, or that no words took along, is put in its place as words or as a picture.
    marks.pop();
    if (mark.done) return;
    if (!mark.text) {
      snapshot(el, s, z(WORDS), shell || home, false);
      return Object.assign(out.at(-1), mark.box, { el: null, spill: false });
    }
    const { look } = mark,
      rtl = s.direction === "rtl",
      text = mark.text.trimEnd();
    cx.font = `${look.fontStyle} ${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
    const m = cx.measureText(mark.text),
      wide = m.width * by,
      w = cx.measureText(text).width * by,
      h = (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) * by;
    out.splice(place, 0, {
      kind: "text",
      home: shell || home,
      z: z(WORDS),
      turns: inner.turns,
      x: mark.x + (rtl ? wide / 2 - w : -wide / 2),
      y: mark.y - h / 2,
      w,
      h,
      runs: [{ ...lettering(el, look, spread(mark.box)), text }],
      align: rtl ? "left" : "right", // it ends where the words begin
      rtl,
      lh: h,
      one: true
    });
  };

  visit(slide, { group: [], stack: [], turns: level });
  out.push(...rules);

  // Pictures are taken of the page as it is, turned things included.
  for (const p of out.filter(p => p.el)) {
    const frame = framed(p.el === slide ? null : p.el.parentElement, getComputedStyle(p.el).position);
    Object.assign(p, rect(within(p.el.getBoundingClientRect(), frame)));
  }

  out.forEach((p, i) => (p.nth = p.end = i));
  out.sort((a, b) => {
    const i = a.z.findIndex((v, i) => v !== b.z[i]);
    return a.z[i] - b.z[i];
  });

  // Runs of like paragraphs in one column read better as one text box than as many.
  const joined = [];
  for (const p of out) {
    const q = joined.at(-1),
      alike =
        q &&
        q.kind === "text" &&
        p.kind === "text" &&
        q.end === p.nth - 1 &&
        q.turns === p.turns &&
        !q.vertical &&
        q.parent === p.parent &&
        q.tag === p.tag &&
        /^(P|LI)$/.test(p.tag) &&
        Math.abs(q.x - p.x) < 1.5 &&
        Math.abs(q.size - p.size) < 0.5 &&
        q.align === p.align &&
        !!q.li === !!p.li &&
        !p.first &&
        p.y >= q.y + q.h - 2 &&
        p.y - (q.y + q.h) < p.size * 2.4;
    if (alike) {
      (q.more = q.more || []).push({ runs: p.runs, gap: Math.max(0, p.y - (q.y + q.h)), li: p.li, cuts: p.cuts });
      q.h = p.y + p.h - q.y;
      q.w = Math.max(q.w, p.w);
      if (q.lo) [q.lo, q.hi] = [Math.max(q.lo, p.lo), Math.min(q.hi, p.hi)];
      q.one = false;
      q.end = p.nth;
      q.own = false;
      q.ink = union([q.ink, p.ink]);
    } else joined.push(p);
  }

  // Whether two things may touch where they are painted. For something turned that is always taken to be so.
  for (const p of joined) p.reach = reachOf(p);
  const touch = ({ reach: a, turns: s }, { reach: b, turns: t }) =>
    s.length || t.length || (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h);

  // PowerPoint cannot blend. So what blends gets the colour that it has on its plain ground. It goes behind all that it
  // only tints on the page and would hide in the file. When colours are lost with that, it counts.
  const painted = p => /^(box|picture)$/.test(p.kind),
    areaOf = ({ x, y, w, h, ink, turns }) => { // the box around something as it lies on the slide
      const r = ink || { x, y, w, h },
        corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => turned({ x: r.x + i * r.w, y: r.y + j * r.h }, turns));
      return union(corners.map(c => ({ ...c, w: 0, h: 0 })));
    },
    common = (a, b) => {
      const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
      return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
    },
    shareOf = (a, b) => common(a, b).w * common(a, b).h / (a.w * a.h || 1), // how much of a lies on b
    holds = (p, [x, y]) => {
      const q = levelled({ x, y }, p.turns),
        r = Math.min(p.radius || 0, p.w / 2, p.h / 2),
        dx = Math.abs(q.x - p.x - p.w / 2) - p.w / 2 + r,
        dy = Math.abs(q.y - p.y - p.h / 2) - p.h / 2 + r;
      return Math.max(dx, dy) <= r && !(dx > 0 && dy > 0 && Math.hypot(dx, dy) > r);
    },
    // Words with the place where they stand. Those in a cell may have a colour of their own behind them.
    wordsOf = p => {
      if (p.kind === "text") return [{ runs: [p, ...(p.more || [])].flatMap(q => q.runs), area: areaOf(p) }];
      let y = p.y;
      return p.rows.flatMap(({ h, cells }) => {
        y += h;
        return cells.map(({ runs, fill, left, right }) =>
          ({ runs, fill, area: { x: (p.rtl ? -right : left) - F.left, y: y - h, w: right - left, h } }));
      });
    };
  const unblend = b => {
    const area = areaOf(b);
    if (spread(area).every(q => !holds(b, q) || same(viewAll(q), flatAll(q)))) return; // it blends with nothing

    const at = joined.indexOf(b),
      [before, after] = [joined.slice(0, at), joined.slice(at + 1)],
      way = wayOf(b.mix),
      under = before.filter(p => p.mix !== b.mix && shareOf(areaOf(p), area) > 0),
      larger = p => inside(area, areaOf(p)),
      hidden = p => {
        const points = spread(common(areaOf(p), area)).filter(q => holds(b, q));
        if (painted(p))
          return (
            inside(areaOf(p), area) && (p.kind === "picture" || !larger(p)) &&
            portion(points, q => !same(viewUnder(q), flatUnder(q))) > (b.fill ? 0.02 : 0.5)
          );
        const letters = points.filter(q => !same(viewAll(q), viewUnder(q)));
        return portion(letters, q => b.fill || !same(viewAll(q), flatAll(q)) || same(flatAll(q), flatUnder(q))) > 0.15;
      },
      front = under.filter(hidden),
      solid = front.flatMap(p =>
        p.kind === "table" ? wordsOf(p).filter(t => t.fill).map(t => ({ ...t.area, turns: [] })) : painted(p) ? [p] : []
      );

    // Points where it is seen, and those of them where it lies on its plain ground.
    const [t, r, l, u] = b.W ? [b.W[0], b.W[1], b.W[2], b.W[3]] : [0, 0, 0, 0],
      core = { ...b, x: b.x + u, y: b.y + t, w: b.w - u - r, h: b.h - t - l },
      spots = spread(area, 60).filter(q => holds(b, q) && !after.some(p => painted(p) && holds(p, q))),
      free = spots.filter(q => holds(core, q) && !under.some(p => painted(p) && !larger(p) && holds(p, q))),
      open = free.length > spots.length / 20,
      ground = open ? mostly(free, viewBehind) : bg;
    const amid = ([x, y]) => // not at the edge of a line in a drawing, where the ground shines through
        [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].every(([i, j]) => !same(viewBehind([x + i, y + j]), ground)),
      lost = q => {
        const [c, flat] = [viewUnder(q), flatUnder(q)],
          over = solid.filter(p => holds(p, q));
        return over.length
          ? over.some(p => p.kind !== "picture" || amid(q)) && far(c, viewBehind(q))
          : far(c, flat) && far(c, laid(way, flat, ground));
      };
    if (portion(spots, lost) > 0.01) blends++;

    if (b.fill) {
      const own = [...b.fill.slice(0, 3), b.fill[3] * b.o],
        colour = open ? mostly(free) : laid(way, own, bg),
        // Words that could not be read on it in their own colour, with the one they are seen in.
        dim = front.filter(p => !painted(p)).flatMap(wordsOf).filter(t => !t.fill).flatMap(({ runs, area: a }) =>
          runs.filter(r => r.color).map(r => ({ r, share: shareOf(a, area), seen: laid(way, own, r.color) }))
        ).filter(({ r, share, seen }) => share > 0.05 && contrast(r.color, colour) < Math.min(3, contrast(seen, colour) * 0.8));
      if (dim.some(d => d.share < 0.9)) {
        blends++;
        joined.splice(at, 1);
        for (const p of joined) if (p.home === b) p.home = null;
        return;
      }
      for (const { r, seen } of dim) r.color = seen;
      b.fill = colour;
    }
    if (b.kind === "box") Object.assign(b, { C: b.C.map(c => [...laid(way, c.slice(0, 3), ground).slice(0, 3), c[3] * b.o]), o: 1 });
    else Object.assign(b, { way, ground });
    joined.splice(0, joined.length, ...before.filter(p => !front.includes(p)), b, ...front, ...after);
  };

  // A box holding nothing but one run of words is one object: move the box and the words come too. Not so when
  // something painted between the two lies over the words, because then it would hide them.
  const plain = ({ parent, home, own, el, z, nth, end, ink, reach, put, mix, ...p }) => p,
    inside = (a, b) =>
      a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
  for (const p of joined.filter(p => p.mix && painted(p))) unblend(p);
  for (const t of joined.filter(p => p.kind === "text" && p.home?.kind === "box")) {
    const b = t.home,
      alone = joined.filter(p => p.home === b).length === 1 && inside(t, b);
    if (b.words || b.mixed || t.vertical || t.turns !== b.turns || !(alone || (t.own && !t.li))) continue;
    const between = joined.slice(joined.indexOf(b) + 1, joined.indexOf(t));
    if (between.some(p => p.kind !== "text" && touch(p, t))) continue;
    b.words = plain(t);
    b.reach = union([b.reach, t.reach]);
    joined.splice(joined.indexOf(t), 1);
  }

  // Of two things that touch, the browser's first comes first. All others keep the order of the page, because that is
  // the order in which the words are read out.
  const parts = [],
    put = p => {
      if (p.put) return;
      p.put = true;
      for (const q of joined.slice(0, joined.indexOf(p))) if (!q.put && touch(p, q)) put(q);
      parts.push(plain(p));
    };
  for (const p of [...joined].sort((a, b) => a.nth - b.nth)) put(p);

  // Hidden words have no paragraphs, so the notes are shown while they are read, out of the way of the slide.
  const notes = [...slide.querySelectorAll("aside")].map(a => {
    const back = restyle(a, { display: "block", position: "absolute", visibility: "visible" }),
      said = a.innerText;
    back();
    return said;
  });

  return {
    w: F.width,
    h: F.height,
    x: F.left + scrollX,
    y: F.top + scrollY,
    bg,
    notes: notes.join("\n").trim(),
    broken,
    cut,
    unseen,
    away,
    adorned,
    filled,
    blends,
    title: slide.querySelector("h1,h2,h3")?.textContent.replace(/\s+/g, " ").trim() || "",
    parts
  };
}

// Clean up what the library writes: one set of paragraph settings per paragraph, names a person can find in the
// selection pane, real picture descriptions, numbers that never repeat across slides, paragraphs in the notes, and the
// deck's own colours in its theme.
async function tidy(file, slides, theme) {
  const zip = await JSZip.loadAsync(file);
  const change = async (path, how) => zip.file(path, how(await zip.file(path).async("string")));
  let id = 1;
  const esc = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  for (const [i, s] of slides.entries()) {
    const path = `ppt/slides/slide${i + 1}.xml`;
    let xml = await zip.file(path).async("string"),
      n = 0,
      titled = false;
    const P = /<a:pPr\b[^>]*?(?:\/>|>[\s\S]*?<\/a:pPr>)/g;
    xml = xml
      .replace(/<a:p>[\s\S]*?<\/a:p>/g, para => {
        let seen = false;
        return para.replace(P, m => (seen ? "" : ((seen = true), m)));
      })
      .replace(/<a:ln><\/a:ln>/g, "");

    // What the library cannot say: that a table runs from right to left, and what colour the mark of a list has.
    const tables = s.parts.filter(p => p.kind === "table"),
      items = s.parts.flatMap(p => [p.words || p, ...((p.words || p).more || [])]).filter(p => p.li);
    xml = xml
      .replace(/<a:tblPr\/>/g, tag => (tables.shift().rtl ? '<a:tblPr rtl="1"/>' : tag))
      .replace(/<a:buSzPct/g, tag => `<a:buClr><a:srgbClr val="${hex(items.shift().li.color)}"/></a:buClr>${tag}`);

    xml = xml.replace(/<p:(sp|pic|graphicFrame)>[\s\S]*?<\/p:\1>/g, (obj, tag) => {
      const words = [...obj.matchAll(/<a:t>([^<]*)<\/a:t>|<a:br\/>|<\/a:p>/g)].map(m => m[1] ?? " "),
        text = words.join("").replace(/\s+/g, " ").trim(),
        plain = text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
      const alt = tag === "pic" ? (obj.match(/descr="([^"]*)"/)?.[1] || "").replace("preencoded.png", "") : "",
        bare = plain.replace(/\s/g, ""),
        head = s.title.replace(/\s/g, "");
      let name =
        tag === "pic" ? (alt ? `Picture: ${alt}` : "Picture")
        : tag === "graphicFrame" ? "Table"
        : text ? text
        : "Shape";
      if (!titled && head && bare === head) {
        name = "Title";
        titled = true;
      }
      if ([...name].length > 40) name = `${[...name].slice(0, 38).join("").replace(/&[a-z]*$/, "").trim()}…`;
      n++;
      return obj.replace(
        /<p:cNvPr id="\d+" name="[^"]*"(?: descr="[^"]*")?/,
        () => `<p:cNvPr id="${++id}" name="${name.includes("&") ? name : esc(name)}"${tag === "pic" ? ` descr="${alt}"` : ""}`
      );
    });
    zip.file(path, xml);

    if (s.notes)
      await change(`ppt/notesSlides/notesSlide${i + 1}.xml`, x =>
        x.replace(/<a:p>(<a:r><a:rPr[^>]*\/><a:t>)([^<]*)(<\/a:t><\/a:r>.*?)<\/a:p>/s, (_, open, words, close) =>
          words.split(/\s*\n\s*/).map(t => `<a:p>${open}${t}${close}</a:p>`).join("")
        )
      );
  }

  await change("ppt/theme/theme1.xml", x =>
    Object.entries(theme.colours).reduce(
      (x, [name, c]) =>
        x.replace(new RegExp(`(<a:${name}>).*?(</a:${name}>)`), (_, open, close) => `${open}<a:srgbClr val="${c}"/>${close}`),
      x.replace(/(<a:(?:theme|clrScheme|fontScheme)\b[^>]*? name=)"Office[^"]*"/g, '$1"Deck"')
    )
  );

  // On a dark deck, new words are light.
  if (theme.dark)
    await change("ppt/slideMasters/slideMaster1.xml", x =>
      x.replace(/bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2"/, 'bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2"')
    );

  // Text copied from a PDF can hold characters that nobody sees and that XML does not allow.
  for (const name of Object.keys(zip.files).filter(n => /\.(xml|rels)$/.test(n)))
    await change(name, x => x.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, ""));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

// Runs in the page. Adds the rules under which pictures are taken, and takes away the ground of the page itself. A
// style sheet may hold on to that with !important, but not against the own style of an element.
function prepare(rules) {
  for (const { style } of [document.documentElement, document.body])
    style.setProperty("background", "transparent", "important");
  document.head.append(Object.assign(document.createElement("style"), { textContent: rules }));
}

// The pictures that `collect` looks at, for a slide where that is needed. The first is without its words, the second as
// it is. In the next two nothing blends, which is how PowerPoint draws it, and in the last there is nothing that does.
async function viewsOf(page, i) {
  const { blends, clip } = (await page.eval(`(${stained})(${i})`)) || {},
    bare = "[data-bespoke-filled]{background:none!important}",
    drawn = ":is(svg,[data-picture])", // what mixes in one of these goes in mixed, as one picture
    flat = `[data-bespoke-blends]:not(${drawn} *){mix-blend-mode:normal!important}${drawn}{isolation:isolate!important}`,
    gone = "[data-bespoke-blends],[data-bespoke-blends] *{visibility:hidden!important}",
    views = [];
  for (const rules of blends ? [bare, "", bare + flat, flat, bare + gone] : clip ? [bare] : []) {
    await page.eval(`document.head.append(Object.assign(document.createElement("style"), { id: "bespoke-view", textContent: "${rules}" }))`);
    if (rules.startsWith(bare)) await page.eval(hideWords);
    views.push((await page.shot({ clip: { ...clip, scale: 0.5 }, format: "png" })).toString("base64"));
    if (rules.startsWith(bare)) await page.eval(showWords);
    await page.eval(`document.getElementById("bespoke-view").remove()`);
  }
  return views;
}

// Runs in the page. The picture of something that blends, with the colours that it has on its plain ground.
async function onGround(b64, way, ground) {
  const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))])),
    canvas = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }),
    c = canvas.getContext("2d"),
    read = () => c.getImageData(0, 0, img.width, img.height);
  c.drawImage(img, 0, 0);
  const own = read();
  c.fillStyle = `rgb(${ground.slice(0, 3)})`;
  c.fillRect(0, 0, img.width, img.height);
  c.globalCompositeOperation = way;
  c.drawImage(img, 0, 0);
  const { data } = read();

  // What can be seen through stays so, and therefore needs more of the colour.
  for (let i = 0; i < data.length; i++)
    if (i % 4 < 3) own.data[i] = ground[i % 4] + (data[i] - ground[i % 4]) * 255 / (own.data[i - (i % 4) + 3] || 255);
  c.putImageData(own, 0, 0);
  return canvas.toDataURL().split(",")[1];
}

const hex = c => c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();

// The ten colours of the theme: what the deck is drawn on and written in, a second of each, and its six strongest.
function themeOf(grounds, inks, paint) {
  const most = map => [...map].sort((a, b) => b[1] - a[1]).map(([c]) => c),
    rgb = c => [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)),
    light = c => rgb(c).reduce((sum, v, i) => sum + v * [0.299, 0.587, 0.114][i], 0),
    mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t)),
    apart = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])),
    strong = c => Math.max(...rgb(c)) - Math.min(...rgb(c)) > 70,
    used = most(paint),
    ground = most(grounds)[0] || "FFFFFF",
    ink = most(inks).find(c => Math.abs(light(c) - light(ground)) > 60) || (light(ground) > 128 ? "000000" : "FFFFFF"),
    dark = light(ground) < light(ink),
    [dk1, lt1] = dark ? [ground, ink] : [ink, ground],
    chosen = [dk1, lt1],
    fresh = c => chosen.every(o => apart(o, c) > 24),
    take = c => {
      chosen.push(c);
      return c;
    };
  const accents = used.filter(c => strong(c) && fresh(c) && take(c)).slice(0, 6);
  chosen.splice(2, Infinity, ...accents);
  const dk2 = take(used.find(c => light(c) < 100 && fresh(c)) || mix(dk1, lt1, 0.2)),
    lt2 = take(used.find(c => light(c) > 180 && fresh(c)) || mix(lt1, dk1, 0.1));

  // With fewer than six, the rest are paler and deeper versions of the ones there are.
  const own = accents.length ? [...accents] : [mix(dk1, lt1, 0.35)];
  for (let i = 0; accents.length < 6; i++) {
    const round = Math.floor(i / own.length),
      c = mix(own[i % own.length], round % 2 ? dk1 : lt1, 0.3 + 0.08 * round);
    if (!chosen.includes(c)) accents.push(take(c));
  }
  return { dark, colours: { dk1, lt1, dk2, lt2, ...Object.fromEntries(accents.map((c, i) => [`accent${i + 1}`, c])) } };
}

const clear = a => (a < 0.99 ? { transparency: Math.round((1 - a) * 100) } : {});

const failure = e => {
  runAgain(e);
  console.error(`bespoke to-pptx: ${e.message}`);
  process.exit(2);
};

const source = await open(src),
  browser = await launch().catch(failure),
  page = await browser.newPage().catch(failure);

let failed = null;
try {
  await page.size(...(source.frame || [1920, 1080]));
  await page.media({});
  await page.goto(source.url);
  await lendOfficeFonts(page);
  await page.rest();
  await page.eval(`(${settle})()`);
  const { count, others, around } = await page.eval(`(${pick})(${JSON.stringify(source.selector || "")})`);
  if (!count)
    throw new Error(
      "No slides found. Each slide should be its own <section>, 1920 by 1080 pixels, stacked in one page."
    );
  const deck = new PptxGenJS(),
    slides = [];
  const told = await written(page);
  await page.eval(`(${spell})(${JSON.stringify(told)})`);
  for (let i = 0; i < count; i++)
    slides.push(await page.eval(`(${collect})(${i}, ${JSON.stringify(told)}, ${JSON.stringify(await viewsOf(page, i))})`));
  const wide = 13.333,
    k = wide / slides[0].w,
    pt = 72 * k,
    tall = slides[0].h * k; // px to inches, px to points
  deck.defineLayout({ name: "BESPOKE", width: wide, height: +tall.toFixed(3) });
  deck.layout = "BESPOKE";
  deck.title = await page.eval("document.title") || basename(src, extname(src));
  deck.author = await page.eval(`document.querySelector('meta[name="author" i]')?.content || ""`);
  deck.subject = deck.company = "";
  const fonts = new Map(),
    stats = { text: 0, shapes: 0, tables: 0, pictures: 0 };

  // The faces and colours used most become the theme's, so whatever the person adds later matches.
  const inkOf = new Map(),
    paint = new Map(),
    grounds = new Map(),
    tally = (map, c, amount) => c && (c[3] ?? 1) > 0.5 && map.set(hex(c), (map.get(hex(c)) || 0) + amount);
  for (const s of slides) {
    tally(grounds, s.bg, 1);
    tally(paint, s.bg, s.w * s.h);
    for (const p of s.parts) {
      if (p.kind === "box") {
        tally(paint, p.fill, p.w * p.h);
        p.W.forEach((w, i) => w > 0 && tally(paint, p.C[i], w * (i % 2 ? p.h : p.w)));
      }
      for (const r of p.rows || []) for (const c of r.cells) tally(paint, c.fill, (c.right - c.left) * r.h);
      for (const [c, amount] of p.paint || []) tally(paint, c, amount);
    }
  }
  for (const s of slides)
    for (const p of s.parts)
      for (const r of [
        ...(p.runs || []),
        ...(p.words?.runs || []),
        ...[...(p.more || []), ...(p.words?.more || [])].flatMap(m => m.runs),
        ...(p.rows || []).flatMap(q => q.cells.flatMap(c => c.runs))
      ])
        if (r.text) {
          const f = fonts.get(r.font) || { chars: 0, big: 0 };
          f.chars += r.text.length;
          f.big = Math.max(f.big, r.size);
          fonts.set(r.font, f);
          tally(inkOf, r.color, r.text.length);
          tally(paint, r.color, r.text.length * r.size * r.size * 0.1);
        }

  const bodyFace = [...fonts].sort((a, b) => b[1].chars - a[1].chars)[0]?.[0] || "Arial",
    headFace = [...fonts].sort((a, b) => b[1].big - a[1].big)[0]?.[0] || bodyFace;
  deck.theme = { headFontFace: headFace, bodyFontFace: bodyFace };

  // While a picture is taken, all but its element is hidden. What markers, patterns, clips and masks are made of is
  // left alone, because other drawings use it. Of an element without its contents only the box is to be seen, not the
  // words.
  const solo = "[data-bespoke-solo]",
    lent = "marker,pattern,clipPath,mask",
    unwritten = ["-webkit-text-fill-color", "-webkit-text-stroke-color", "text-decoration-color"];
  const rules = `
    ${solo} *:not([data-bespoke-on],[data-bespoke-all] *,${lent.replace(/,|$/g, " *$&")}){visibility:hidden!important}
    ${solo} :is([data-bespoke-on],${lent}){visibility:visible!important}
    ${solo} [data-bespoke-on]:not([data-bespoke-all]){
      ${unwritten.map(k => `${k}:transparent!important`).join(";")};text-shadow:none!important}`;
  await page.eval(`(${prepare})(${JSON.stringify(rules)})`);

  // The box around all that is painted on a slide, in pixels of the page, found in a picture of half the size.
  const painted = png => {
    const { w, h, n, data } = decodePng(png);
    if (n < 4) return { x: 0, y: 0, w: w * 2, h: h * 2 };
    let [l, t, r, b] = [w, h, -1, -1];
    for (let i = 3; i < data.length; i += 4)
      if (data[i]) {
        const x = (i >> 2) % w,
          y = Math.floor((i >> 2) / w);
        [l, t, r, b] = [Math.min(l, x), Math.min(t, y), Math.max(r, x), Math.max(b, y)];
      }
    return r < 0 ? null : { x: l * 2 - 2, y: t * 2 - 2, w: (r - l) * 2 + 6, h: (b - t) * 2 + 6 };
  };

  // Takes a picture of one element with all others hidden, at double size unless the file would get too large. When
  // something in it is painted outside its box, the picture is as large as all that is painted.
  const picture = async (s, p) => {
    await page.eval(`(() => { document.documentElement.setAttribute("data-bespoke-solo", ""); const e = document.querySelector('[data-bespoke-pic="${p.id}"]'); e.setAttribute("data-bespoke-on", ""); if (${!!p.whole}) e.setAttribute("data-bespoke-all", ""); })()`);
    const shoot = ({ x, y, w, h }, scale) =>
        page.shot({ clip: { x: s.x + x, y: s.y + y, width: w, height: h, scale }, format: "png", transparent: true }),
      holds = (a, b) => a.x <= b.x + 3 && a.y <= b.y + 3 && a.x + a.w >= b.x + b.w - 3 && a.y + a.h >= b.y + b.h - 3,
      seen = p.spill ? painted(await shoot({ x: 0, y: 0, w: s.w, h: s.h }, 0.5)) : p,
      { x, y, w, h } = seen && !holds(p, seen) ? seen : p,
      x0 = Math.max(0, x),
      y0 = Math.max(0, y),
      box = { x: x0, y: y0, w: Math.min(s.w, x + w) - x0, h: Math.min(s.h, y + h) - y0 };
    let data = null;
    if (seen && box.w > 0.5 && box.h > 0.5) {
      data = await shoot(box, 2);
      if (data.length > 2_500_000) data = await shoot(box, 1.25);
      if (p.way && p.way !== "source-over")
        data = Buffer.from(await page.eval(`(${onGround})("${data.toString("base64")}", "${p.way}", ${JSON.stringify(p.ground)})`), "base64");
    }

    await page.eval(`(() => { document.documentElement.removeAttribute("data-bespoke-solo"); document.querySelectorAll("[data-bespoke-on]").forEach(e => { e.removeAttribute("data-bespoke-on"); e.removeAttribute("data-bespoke-all"); }); })()`);
    return data && { data, box };
  };

  const runProps = r => ({
    fontFace: r.font,
    fontSize: +(r.size * pt).toFixed(2),
    color: hex(r.color),
    ...clear(r.alpha),
    bold: r.bold,
    italic: r.italic,
    ...(r.link ? { hyperlink: { url: r.link } } : {}),
    ...(r.underline || r.link ? { underline: { style: r.underline ? "sng" : "none" } } : {}),
    ...(r.strike ? { strike: "sngStrike" } : {}),
    ...(r.outline ? { outline: { size: +(r.outline.width * pt).toFixed(2), color: hex(r.outline.color) } } : {}),
    ...(Math.abs(r.spacing) > 0.02 ? { charSpacing: +(r.spacing * pt).toFixed(2) } : {}),
    ...(r.highlight ? { highlight: hex(r.highlight) } : {}),
    ...(r.va === "sup" ? { superscript: true }
      : r.va === "sub" ? { subscript: true }
      : {})
  });

  // PowerPoint gets one flat list of runs. The first run of a paragraph carries the settings for all of it.
  const paragraphs = (paras, base, hang = 0) => {
    const list = [];
    for (const [i, p] of paras.entries()) {
      const para = {
        ...base,
        ...(i && p.gap > 0.5 ? { paraSpaceBefore: +(p.gap * pt).toFixed(1) } : {}),
        ...(p.li
          ? {
              bullet: p.li.number
                ? { type: "number", style: p.li.style, numberStartAt: p.li.number, indent: hang }
                : { characterCode: p.li.code, indent: hang }
            }
          : {})
      };
      let firstRun = true,
        breaks = 0;
      for (const r of p.runs.filter(r => r.br || r.text)) {
        if (r.br) {
          breaks++;
          continue;
        }

        // Each run can carry one break, so an empty line needs an empty run.
        for (; !firstRun && breaks > 1; breaks--) list.push({ text: "", options: { ...base, softBreakBefore: true } });
        const softBreakBefore = breaks > 0 && !firstRun;
        list.push({ text: r.text, options: { ...runProps(r), ...(firstRun ? para : base), softBreakBefore } });
        firstRun = false;
        breaks = 0;
      }
      if (i < paras.length - 1 && list.length) list.at(-1).options.breakLine = true;
    }
    return list;
  };

  const cutRuns = (runs, cuts) => { // put a line break where the browser wrapped
    const out = [],
      c = [...cuts];
    let n = 0;
    for (const r of runs) {
      if (r.br) {
        out.push(r);
        continue;
      }
      let text = "";
      for (const letter of r.text) {
        if (/\S/.test(letter)) {
          if (c[0] === n) {
            c.shift();
            if (text.trim()) out.push({ ...r, text });
            if (out.at(-1)?.text) out.at(-1).text = out.at(-1).text.trimEnd();
            out.push({ br: true });
            text = "";
          }
          n += letter.length;
        }
        text += letter;
      }
      if (text) out.push({ ...r, text });
    }
    return out;
  };

  // PowerPoint measures letters a little differently from the browser. So a box is as wide as on the page, unless that
  // is close to where a line would break elsewhere: then it gets a width safely between the two. Where there is no such
  // width, and in titles, the breaks are written into the words, which then have to be moved by hand after an edit.
  const write = p => {
    const all = [p, ...(p.more || [])],
      tight = p.hi - p.lo < Math.max(4, p.w * 0.008),
      cut = (p.firm || tight) && all.every(q => q.cuts) && all.some(q => q.cuts.length),
      fixed = p.one || p.nowrap || cut,
      room = Math.max(3, p.w * 0.012),
      safe = Math.min(room, (p.hi - p.lo) / 2),
      spare =
        fixed ? Math.max(6, p.w * 0.03)
        : p.lo ? Math.min(Math.max(p.w, p.lo + safe), p.hi - safe) - p.w
        : room,
      digits = p.li?.number ? Math.max(1, ...all.map(q => (q.li.text || "").length - 1)) : 0,
      // The mark of a list stands beside its words, and has to fit there.
      hang =
        digits ? +Math.max(18, (digits * 0.6 + 0.7) * p.size * pt).toFixed(1)
        : p.li?.bare * pt > 14 ? +(p.li.wide * pt).toFixed(1)
        : p.li ? 15
        : 0;
    const paras = all.map(q => ({ ...q, runs: cut ? cutRuns(q.runs, q.cuts) : q.runs }));

    // The first line starts further in, after a picture: a space one point high, with the rest as letter spacing.
    if (p.first > 0.5) {
      const { font, color, alpha } = paras[0].runs.find(r => r.text);
      paras[0].runs.unshift({ text: "\u00a0", font, color, alpha, size: 1 / pt, spacing: p.first });
    }

    // A mark beside the words makes the box larger on its own side, a mark among them on the far side.
    const base = { align: p.align, lineSpacing: +(p.lh * pt).toFixed(2), ...(p.rtl ? { rtlMode: true } : {}) },
      ahead = p.inside === p.rtl ? hang / pt : 0;
    return {
      list: paragraphs(paras, base, hang),
      fixed,
      x: p.x - ahead - (p.align === "right" ? spare : p.align === "center" ? spare / 2 : 0),
      w: p.w + hang / pt + spare,
      align: p.align
    };
  };

  // Where a box lies in inches, once all that it stands on has been turned. PowerPoint turns each thing around its own
  // middle.
  const place = (x, y, w, h, turns) => {
    let [cx, cy, all] = [x + w / 2, y + h / 2, 0];
    for (const { by, from, to } of turns) {
      const a = by * Math.PI / 180,
        dx = cx - from.x,
        dy = cy - from.y;
      [cx, cy] = [to.x + dx * Math.cos(a) - dy * Math.sin(a), to.y + dx * Math.sin(a) + dy * Math.cos(a)];
      all += by;
    }
    const rotate = ((+all.toFixed(2) % 360) + 360) % 360;
    return {
      x: +((cx - w / 2) * k).toFixed(4),
      y: +((cy - h / 2) * k).toFixed(4),
      w: +(w * k).toFixed(4),
      h: +(h * k).toFixed(4),
      ...(rotate ? { rotate } : {})
    };
  };

  for (const s of slides) {
    const sl = deck.addSlide();
    sl.background = { color: hex(s.bg) };
    if (s.notes) sl.addNotes(s.notes);
    for (const p of s.parts) {
      if (p.kind === "picture") {
        const shot = await picture(s, p);
        if (!shot) {
          if (p.asked) s.empty = true;
          continue;
        }
        const { box, data } = shot;
        sl.addImage({
          data: `data:image/png;base64,${data.toString("base64")}`,
          x: box.x * k,
          y: box.y * k,
          w: box.w * k,
          h: box.h * k,
          altText: p.alt || undefined,
          ...(p.link ? { hyperlink: { url: p.link.replace(/&/g, "&amp;") } } : {})
        });
        stats.pictures++;
      } else if (p.kind === "box") {
        const words = p.words,
          round = p.radius > 0.5,
          circle = round && p.radius >= Math.min(p.w, p.h) / 2 - 0.5 && Math.abs(p.w - p.h) < 1.5,
          thin = p.w < 0.6 || p.h < 0.6,
          even = !p.mixed && p.W[0] > 0;
        if (p.fill || even || words) {
          const line = even
              ? {
                  color: hex(p.C[0]),
                  width: +(p.W[0] * pt).toFixed(2),
                  ...clear(p.C[0][3] * p.o),
                  ...(p.D[0] === "dashed" ? { dashType: "dash" } : p.D[0] === "dotted" ? { dashType: "sysDot" } : {})
                }
              : undefined,
            half = even ? p.W[0] / 2 : 0; // CSS borders sit inside the box, PowerPoint lines straddle its edge
          const sh = p.shadow && p.shadow.match(/^(rgba?\([^)]+\)) (-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px/),
            nums = sh && sh[1].match(/[\d.]+/g).map(Number);
          const inner = v => Math.max(0.005 / k, v - 2 * half),
            look = {
              ...place(p.x + half, p.y + half, inner(p.w), inner(p.h), p.turns),
              fill: p.fill ? { color: hex(p.fill), ...clear(p.fill[3] * p.o) } : { type: "none" },
              line,
              ...(round && !circle ? { rectRadius: Math.min(p.radius, Math.min(p.w, p.h) / 2) * k } : {}),
              ...(sh
                ? {
                    shadow: {
                      type: "outer",
                      color: hex(nums),
                      opacity: nums[3] ?? 1,
                      offset: Math.hypot(+sh[2], +sh[3]) * pt,
                      angle: ((Math.atan2(+sh[3], +sh[2]) * 180 / Math.PI) + 360) % 360,
                      blur: +sh[4] * pt
                    }
                  }
                : {})
            },
            shape = circle ? "ellipse" : round ? "roundRect" : "rect";
          if (words) {
            // PowerPoint keeps words out of round corners by itself, so that much is taken off the margins.
            const w = write(words),
              [inX, inY] =
                circle ? [p.w * 0.1464, p.h * 0.1464]
                : round ? Array(2).fill(Math.min(p.radius, p.w / 2, p.h / 2) * 0.2929)
                : [0, 0],
              gap = (v, own) => Math.max(0, (v - half - own) * pt),
              above = words.y - p.y,
              level = above - half < inY && Math.abs(above - (p.y + p.h - words.y - words.h)) < 2;
            sl.addText(w.list, {
              ...look,
              shape,
              margin: [
                gap(w.x - p.x, inX), // left, right, bottom, top
                gap(p.x + p.w - w.x - w.w, inX),
                0,
                gap(above, inY)
              ],
              valign: level ? "middle" : "top", // round ends would push the words down
              align: w.align,
              wrap: !w.fixed,
              fit: "none"
            });
            stats.text++;
          } else sl.addShape(shape, look);
          stats.shapes++;
        }

        // Borders that differ from side to side are drawn as thin rectangles.
        if (p.mixed)
          for (const [i, w] of p.W.entries())
            if (w > 0 && p.C[i][3] > 0.01) {
              const e = [
                [p.x, p.y, p.w, w],
                [p.x + p.w - w, p.y, w, p.h],
                [p.x, p.y + p.h - w, p.w, w],
                [p.x, p.y, w, p.h]
              ][i];
              sl.addShape("rect", {
                ...place(e[0], e[1], Math.max(0.003 / k, e[2]), Math.max(0.003 / k, e[3]), p.turns),
                fill: { color: hex(p.C[i]), ...clear(p.C[i][3] * p.o) }
              });
              stats.shapes++;
            }
      } else if (p.kind === "text") {
        const { list, fixed, x, w, align } = write(p);
        sl.addText(list, {
          ...place(x, p.y, w, p.h, p.turns),
          margin: 0,
          valign: "top",
          align,
          wrap: !fixed,
          fit: "none",
          isTextBox: true,
          ...(p.vertical ? { vert: "vert" } : {})
        });
        stats.text++;
      } else if (p.kind === "table") {
        const edge = ({ W, C, D }, i) =>
          W[i] > 0 && C[i][3] > 0.01
            ? { type: /dashed|dotted/.test(D[i]) ? "dash" : "solid", pt: +(W[i] * pt).toFixed(2), color: hex(C[i]) }
            : { type: "none" };

        // The columns run between the edges of the cells, whichever rows show them. An edge that no row shows is put
        // halfway.
        const cells = p.rows.flatMap(r => r.cells),
          edges = Array(Math.max(...cells.map(c => c.col + c.cols)) + 1).fill(null);
        for (const c of cells) edges[c.col] ??= c.left;
        for (const c of cells) edges[c.col + c.cols] ??= c.right;
        for (let i = 1; i < edges.length; i++)
          if (edges[i] === null) {
            const next = edges.findIndex((e, j) => j > i && e !== null);
            edges[i] = edges[i - 1] + (edges[next] - edges[i - 1]) / (next - i + 1);
          }
        const colW = edges.slice(1).map((e, i) => (e - edges[i]) * k);

        const words = (c, base) => {
          const look = { ...base, lineSpacing: Math.max(1, +(c.lh * pt).toFixed(2)) };
          return c.runs?.length ? paragraphs([{ runs: c.runs }], look) : [{ text: "", options: look }];
        };
        // The library reads the margins of a cell as points, but as inches when the first is under 1.
        const none = { type: "none" },
          letters = c => (c.size === undefined ? {} : { fontSize: Math.max(1, +(c.size * pt).toFixed(2)) });
        const rows = p.rows.map(r => [
          ...r.cells.map(c => ({
            text: words(c, { align: c.align, ...(c.rtl ? { rtlMode: true } : {}) }),
            options: {
              ...letters(c),
              align: c.align,
              valign: c.valign,
              margin: c.pad.map(v => (+(c.pad[0] * pt).toFixed(1) >= 1 ? +(v * pt).toFixed(1) : v * k)),
              ...(c.fill ? { fill: { color: hex(c.fill), ...clear(c.fill[3]) } } : {}),
              border: [0, 1, 2, 3].map(i => edge(c, i)),
              ...(c.cols > 1 ? { colspan: c.cols } : {}),
              ...(c.rowsp > 1 ? { rowspan: c.rowsp } : {})
            }
          })),
          ...r.missing.map(c => ({ text: words(c), options: { ...letters(c), margin: 0, border: [none, none, none, none] } }))
        ]);
        const { x, y, w } = place(p.x, p.y, p.w, p.h, p.turns);
        sl.addTable(rows, { x, y, w, colW, rowH: p.rows.map(r => r.h * k) });
        stats.tables++;
      }
    }
  }

  const target = resolve(dest || join(dirname(resolve(src)), `${basename(src, extname(src))}.pptx`));
  const made = await deck.write({ outputType: "nodebuffer" });
  writeFileSync(target, await tidy(made, slides, themeOf(grounds, inkOf, paint)));
  const office = officeFonts(),
    safe = /^(arial|helvetica|times new roman|georgia|verdana|tahoma|trebuchet ms|courier new|calibri|cambria|candara|consolas|constantia|corbel|garamond|impact|palatino linotype|aptos.*|segoe ui.*|franklin gothic.*|gill sans mt.*|century.*|rockwell.*|book antiqua|bookman old style|tw cen mt.*|perpetua.*|goudy old style|bell mt|baskerville old face)$/i;
  const doubtful = [...fonts.keys()].filter(f => !office.has(f.toLowerCase()) && !safe.test(f));
  console.log(`${target}\n${count} slides: ${stats.text} text boxes, ${stats.shapes} shapes, ${stats.tables} tables, ${stats.pictures} pictures. Type: ${[...fonts.keys()].join(", ")}.`);
  if (doubtful.length)
    console.log(`Not part of PowerPoint, so other computers may swap it: ${doubtful.join(", ")}. Use an Office face, or tell the person to install it.`);
  const which = key => {
    const on = slides.flatMap((s, i) => (s[key] ? [i + 1] : []));
    return on.length && `slide${on.length > 1 ? "s" : ""} ${on.join(", ")}`;
  };
  if (which("broken"))
    console.log(`On ${which("broken")}, a table went in as separate boxes and words, because it is turned, or has a picture, a painted label or bar, or another table in its cells. With plain words in its cells it stays a table.`);
  if (which("empty"))
    console.log(`On ${which("empty")}, there is nothing to be seen of an element marked data-picture, so there is no picture of it. Look at the page there.`);
  if (which("cut"))
    console.log(`On ${which("cut")}, a frame cuts into some words (overflow: hidden), so they went in as a picture and cannot be edited. Make the frame larger if they should stay words.`);
  if (which("adorned"))
    console.log(`On ${which("adorned")}, some words in a sentence have a border or a gradient of their own. PowerPoint has none for words, so it is left out. With display: inline-block on them it goes in, behind the words.`);
  if (which("filled"))
    console.log(`On ${which("filled")}, letters are filled with a gradient or a picture (background-clip: text). In the file they have one colour of it, so that they stay words. data-picture on the whole heading or paragraph puts it in as drawn, as a picture.`);
  if (which("blends"))
    console.log(`On ${which("blends")}, colours mix where things lie over each other (mix-blend-mode), which PowerPoint cannot do. There each thing has the colour it has on the plain ground, or is left out where it would hide words. data-picture on an element around them keeps the mixing, as one picture.`);
  if (which("unseen"))
    console.log(`On ${which("unseen")}, some words cannot be seen when the page has come to rest (opacity or visibility), so they are not in the file. If they belong on the slide, show them on the page.`);
  if (which("away"))
    console.log(`On ${which("away")}, some words lie beside or below the slide, where nobody sees them in a show. Move them onto it on the page, or give them a slide of their own, a <section> as large as the others.`);
  if (around.length)
    console.log(`Left out, because it stands in the frame around the slides and on none of them: “${around.join("”, “")}”.`);
  if (others.length)
    console.log(`Left out, because each slide has to be ${Math.round(slides[0].w)} by ${Math.round(slides[0].h)} pixels and in sight when the page opens: ${others.join(", ")}.`);
  if (process.platform === "darwin")
    console.log("Finder and Mail previews can put pictures on the wrong slide, so open the file in PowerPoint or Keynote to judge it.");
} catch (e) {
  failed = e;
}

await browser.close();
if (failed) failure(failed);
