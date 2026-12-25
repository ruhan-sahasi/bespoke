// Finds the slides or sheets of a piece, and goes through a deck that shows only one of its slides at a time.
import { onPage, refused } from "./chrome.mjs";
import { asked, margins, usual } from "./paper.mjs";
import { pile } from "./whole.mjs";

const sleep = ms => new Promise(r => setTimeout(r, ms));

// For the page: where something is, whether it can be seen, and which blocks beside each other are made alike.
const EYES = `
  const place = e => e.getBoundingClientRect(),
    near = (a, b) => Math.abs(a - b) < b * 0.012,
    BLOCKS = "section,article,div,li,main,figure",
    SLIDES = [9 / 16, 3 / 4, 10 / 16, 16 / 9, 1, 297 / 210],
    root = document.documentElement,
    // the window scrolls by the rules of html, or by those of body where html has none
    windowed = getComputedStyle(root).overflow === "visible" ? document.body : root,
    clear = e => {
      let o = 1;
      for (let p = e; p; p = p.parentElement) o *= getComputedStyle(p).opacity;
      return o > 0.5 && e.checkVisibility({ visibilityProperty: true });
    },
    names = e => [...e.classList].filter(c => !/^(active|current|visible|hidden|present|past|future|stack)$/.test(c)),
    alike = (a, b) => a.tagName === b.tagName &&
      (names(a).some(c => b.classList.contains(c)) || a.tagName !== "DIV" && !(names(a).length && names(b).length));`;

// How high its own rules make each block that is higher than `least`, as if nothing stood in it.
const OWN = `(least => {
  ${EYES}
  const high = [...document.querySelectorAll("body," + BLOCKS)].filter(e => place(e).height > least),
    empty = document.createElement("style");
  empty.textContent = "[data-bespoke-own]{contain:size!important}";
  high.forEach(e => e.setAttribute("data-bespoke-own", ""));
  document.head.append(empty);
  const heights = high.map(e => place(e).height);
  empty.remove();
  high.forEach((e, i) => e.setAttribute("data-bespoke-own", heights[i]));
})`;

// The slides or sheets are the largest set of blocks of one size, in the proportions of one. Sheets of a size that an @page
// rule asks for come first, or of a usual size where none does. Whatever stands in a row with them and is made alike is one
// as well, if its size is another. One block alone may have such proportions by chance, so it is a sheet only when nearly
// all the words are on it.
// A block that was made for a sheet stays one when it has grown with what stands in it. But where a block runs on over
// several sheets because it has no height, or much of the text stands beside the sheets, it is a document and has none.
// They are apart when each has a place of its own to which the page can be scrolled down, and laid out when all can be seen.
const FRAMES = `((kind, sizes, room) => {
  ${EYES}
  for (const e of document.querySelectorAll("[data-bespoke-frame]")) e.removeAttribute("data-bespoke-frame");
  const shapes = kind === "print" ? [1.4142, 1.2941, 1 / 1.4142, 1 / 1.2941, 1.6471, 1.5455, 1.25, 1.5, 1, ...sizes.map(([w, h]) => h / w)] : SLIDES,
    least = [420, 300].map((px, i) => Math.min(px, ...sizes.map(size => size[i] * 0.98))), // a label is a sheet if @page says so
    big = e => place(e).width >= least[0] && place(e).height >= least[1],
    fits = e => kind === "print" && (sizes.length ? sizes : ${JSON.stringify(usual)}).some(([w, h]) => near(place(e).width, w) && near(place(e).height, h)),
    own = e => +e.getAttribute("data-bespoke-own"),
    // does a new sheet begin somewhere inside, and not just before or after all of it?
    broken = (e, some) => [...e.querySelectorAll("*")].some(o => {
      const { breakBefore, breakAfter } = getComputedStyle(o), forced = /^(page|left|right|recto|verso)$/;
      return clear(o) && (forced.test(breakBefore) && place(o).top > place(e).top + some || forced.test(breakAfter) && place(o).bottom < place(e).bottom - some);
    }),
    // Where the padding comes on top it is wider than its sheet, and is printed smaller. What holds a whole sheet is none
    // itself, and one of twice the height or with a break inside was meant for several.
    grown = e => room && sizes.some(([w, h]) => (near(place(e).width, w) || near(parseFloat(getComputedStyle(e).width), w)) &&
        place(e).height * w / place(e).width > h + 0.5 && own(e) > h * 0.9 && own(e) < h * 1.9 && !broken(e, h / 10)) &&
      ![...e.querySelectorAll(BLOCKS)].some(o => place(o).height < place(e).height - 2 && o.innerText.trim() && asked(o)),
    asked = e => fits(e) || grown(e),
    runsOn = e => sizes.length > 0 && sizes.every(([, h]) => place(e).height > h * 1.012 && own(e) < h / 2),
    places = list => new Set(list.map(e => Math.round(place(e).left) + "," + Math.round(place(e).top))).size,
    groups = new Map();
  for (const e of document.querySelectorAll(BLOCKS)) {
    const r = place(e), size = Math.round(r.width) + "x" + Math.round(r.height);
    if (big(e) && (shapes.some(s => near(r.height / r.width, s)) || grown(e))) groups.set(size, [...(groups.get(size) || []), e]);
  }
  if (grown(document.body)) groups.set("body", [document.body]); // a sheet can be written without any block
  // Of blocks inside each other the outer one counts, unless it only holds a row of others, each in a place of its own.
  const sets = [...groups.values()].map(g => {
    const [outer, inner] = [(e, o) => o.contains(e), (e, o) => e.contains(o)].map(holds => g.filter(e => !g.some(o => o !== e && holds(e, o))));
    return places(inner) > places(outer) ? inner : outer;
  });
  if (!sets.length) return null;
  const area = g => g.length * place(g[0]).width * place(g[0]).height,
    named = sets.flat().filter((e, i, all) => asked(e) && !all.some(o => o !== e && asked(o) && o.contains(e))),
    first = named.length ? named : sets.reduce((a, b) => (area(b) > area(a) ? b : a));
  if (kind === "print" && !named.length && first.length < 2 && first[0].innerText.length < document.body.innerText.length * 0.8) return null;
  const all = [...new Set(first.flatMap(e => [e, ...[...e.parentElement.children].filter(o => big(o) && alike(e, o))]))]
      .sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1)),
    cut = e => {
      const r = place(e);
      for (let p = e.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p),
          [q, holds] = p === windowed ? [{ left: 0, top: 0, right: innerWidth, bottom: innerHeight }, /hidden|clip/] : [place(p), /hidden|clip|auto|scroll/];
        if (
          holds.test(s.overflowX) && (r.left < q.left - 2 || r.right > q.right + 2) ||
          holds.test(s.overflowY) && (r.top < q.top - 2 || r.bottom > q.bottom + 2)
        ) return true;
      }
      return r.width <= innerWidth && r.right + scrollX > innerWidth + 2; // it waits beside the window
    },
    apart = all.length > 1 && places(all) === all.length && !all.some(cut),
    sum = f => all.reduce((n, e) => n + f(e), 0),
    words = e => e.innerText.length,
    high = e => place(e).height,
    beside = words(document.body) - sum(words) > 600 && root.scrollHeight - sum(high) > high(all[0]) / 2;
  if (kind === "print" && (beside || all.some(runsOn))) return null;
  all.forEach((e, i) => e.setAttribute("data-bespoke-frame", i));
  return {
    named: named.length > 0,
    apart,
    laid: apart && all.every(clear),
    frames: all.map(e => ({
      x: place(e).left + scrollX, y: place(e).top + scrollY, w: place(e).width, h: place(e).height,
      reach: getComputedStyle(e).overflowY === "visible" ? e.scrollHeight : 0 // how far down goes what stands in it
    }))
  };
})`,
  PASS = `(async () => {
    if (!document.scripts.length) return false;
    for (const e of document.querySelectorAll("[data-bespoke-frame]")) {
      e.scrollIntoView({ block: "center", behavior: "instant" });
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 40)));
    }
    scrollTo({ left: 0, top: 0, behavior: "instant" });
    return true;
  })()`;

// Answers the slides or sheets, if there are any, and how wide the window has become for them.
export async function findFrames(page, kind, [vw, vh]) {
  const rules = kind === "print" ? await page.rules() : "",
    sizes = asked(rules),
    low = Math.min(...sizes.map(([, h]) => h)),
    find = async () => {
      // A height that comes from the window, as 100vh does, is none for paper. In a low window it does not look like one.
      if (sizes.length) {
        await page.size(vw, Math.ceil(low / 10));
        await page.eval(`${OWN}(${low / 2})`);
        await page.size(vw, vh);
      }
      return page.eval(`${FRAMES}(${JSON.stringify(kind)}, ${JSON.stringify(sizes)}, ${!margins(rules)})`);
    },
    widen = async w => {
      await page.size((vw = Math.ceil(w)), vh);
      return find();
    };
  let found = await find();
  // What fills the window, or makes itself smaller to fit into it, shows its true size in one as wide as the sheet.
  if (!found?.named && sizes.length) {
    const [wider, any] = [vw, found];
    found = await widen(Math.max(...sizes.map(([w]) => w)));
    if (!any && !found?.named) found = await widen(wider); // text that runs on is looked at in the window it was in
  }
  // And what is wider than the window can stand where nothing of it would be seen.
  const wide = Math.max(0, ...(found?.frames || []).slice(0, kind === "slides" ? 1 : undefined).map(f => f.w));
  if (wide > vw) found = await widen(wide);
  // On slides that lie under one another something may show itself only once it has been scrolled to.
  if (kind === "slides" && found?.apart && (await page.eval(PASS))) {
    await page.rest();
    found = await find();
  }
  return { ...found, vw };
}

// For the page: the words in each block that the selector finds, and where each run of them begins. What lies outside the
// block because it is meant to belongs to none: an <aside> beside a slide is for the speaker, something as large as the
// block is another slide that waits for its turn, and what can be seen beside a mere stage is there to turn the slides.
const HELD = `((selector, slides) => [...document.querySelectorAll(selector)].flatMap((block, i) => {
  ${EYES}
  const edge = place(block), stage = block.getAttribute("data-bespoke-on") === "stage",
    walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT), range = document.createRange(), held = [],
    out = r => r.right <= edge.left + 1 || r.left >= edge.right - 1 || r.bottom <= edge.top + 1 || r.top >= edge.bottom - 1,
    meant = e => e !== block &&
      (out(place(e)) && (slides && e.tagName === "ASIDE" || place(e).width > edge.width * 0.9 && place(e).height > edge.height * 0.9) || meant(e.parentElement)),
    seen = r => r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight;
  for (let n; (n = walk.nextNode());) {
    if (!n.nodeValue.trim()) continue;
    range.selectNodeContents(n);
    const r = [...range.getClientRects()].find(r => r.width > 0.5 && r.height > 0.5);
    if (r) held.push([out(r) && (stage && seen(r) || meant(n.parentElement)) ? -1 : i, n.nodeValue.replace(/\\s+/g, " ").trim().slice(0, 40), (r.left + r.right) / 2 + scrollX, (r.top + r.bottom) / 2 + scrollY]);
  }
  return held;
}))`;

// Tells of a text that was measured which of these blocks it stands in, wherever on the page it has got to.
export async function owners(page, selector, slides) {
  const held = await page.eval(`${HELD}(${JSON.stringify(selector)}, ${slides})`);
  return t => held.find(([, words, x, y]) => x > t.x - 1 && x < t.x + t.w + 1 && y > t.y - 1 && y < t.y + t.h + 1 && t.text.startsWith(words))?.[0];
}

// For the page: the blocks that take turns on the screen, all in a row, and which one it is now. The others are hidden,
// out of sight, or covered by it.
const ROW = `
  ${EYES}
  const share = e => {
      const r = place(e), w = Math.min(r.right, innerWidth) - Math.max(r.left, 0), h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
      return w > 0 && h > 0 && clear(e) ? w * h / innerWidth / innerHeight : 0;
    },
    solid = e => getComputedStyle(e).backgroundImage !== "none" || !/^rgba\\(.*, 0(\\.\\d+)?\\)$/.test(getComputedStyle(e).backgroundColor),
    covers = (a, b) => solid(a) && Math.abs(place(a).left - place(b).left) < 2 && Math.abs(place(a).top - place(b).top) < 2,
    front = all => {
      const seen = all.filter(e => share(e) > 0.1),
        top = document.elementsFromPoint(innerWidth / 2, innerHeight / 2).map(t => seen.find(e => e.contains(t))).find(Boolean) || seen[0];
      if (!top || !seen.every(e => e === top || covers(top, e))) return null;
      // a slide fills most of the window, or is only as high as what is on it and says what it is
      return share(top) >= 0.4 || top.matches("section,article,[class*=slide]") && place(top).width > innerWidth / 2 && !all.some(e => e !== top && clear(e)) ? top : null;
    },
    filled = e => e.textContent.trim() || e.querySelector("img,svg,canvas,video"),
    numbered = (a, b) => /\\d/.test(a.id) && a.id.replace(/\\d+/, "") === b.id.replace(/\\d+/, ""),
    row = (() => {
      for (const e of document.querySelectorAll(BLOCKS)) {
        if (share(e) <= 0.1) continue;
        const one = e.closest("section.stack") || e, // where reveal.js puts slides that stand below each other
          all = [...one.parentElement.children].filter(o => o === one || (alike(one, o) || numbered(one, o)) && filled(o))
            .flatMap(o => (o.matches("section.stack") ? [...o.children].filter(c => c.tagName === "SECTION") : o));
        if (all.length > 1 && front(all)) return all;
      }
      const marked = [...document.querySelectorAll("[data-bespoke-frame]")];
      return marked.length > 1 && front(marked) ? marked : [];
    })(),
    now = front(row);`;

// What is on the screen: which one of the row, the number that the page gives it (“2 / 12”, small and at the edge), its
// words, and where the slide lies. A page that scrolls and has neither a row nor a number is no deck of this kind, and one
// without a script or a link inside it cannot move.
const STATE = `(() => {
  ${ROW}
  const edge = e => {
      const r = place(e), x = (r.left + r.right) / 2 / innerWidth, y = (r.top + r.bottom) / 2 / innerHeight;
      return r.height < innerHeight / 10 && x > 0 && x < 1 && y > 0 && y < 1 && (y < 0.14 || y > 0.86 || x < 0.07 || x > 0.93);
    },
    number = [...document.querySelectorAll("body *")].flatMap(e => {
      if (e.childElementCount > 4 || e.textContent.length > 60) return [];
      const [, n, of] = /^(?:[^\\d]{0,12}\\s)?0*(\\d{1,3}) ?(?:\\/|\\||of|von|sur|de|di|van) ?0*(\\d{1,3})$/i.exec(e.textContent.trim().replace(/\\s+/g, " ")) || [];
      return +n > 0 && +of > 1 && +n <= +of && edge(e) && clear(e) ? [[+n, +of]] : [];
    })[0] || null,
    words = [],
    walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT),
    good = e => SLIDES.some(s => near(place(e).height / place(e).width, s)),
    slide = now || [...document.querySelectorAll(BLOCKS)].find(e => share(e) >= 0.4 && good(e)),
    r = slide && good(slide) ? place(slide) : { left: 0, top: 0, width: innerWidth, height: innerHeight };
  for (let n; (n = walk.nextNode());) {
    const e = n.parentElement;
    if (n.nodeValue.trim() && !e.closest("script,style") && !(now && !now.contains(e) && row.some(o => o.contains(e))) && share(e) > 0) words.push(n.nodeValue.trim());
  }
  document.querySelector("[data-bespoke-on]")?.removeAttribute("data-bespoke-on");
  slide?.setAttribute("data-bespoke-on", now ? "slide" : "stage"); // a stage on which each slide is drawn anew
  return {
    at: row.indexOf(now), row: row.length, below: row.some(e => e.closest("section.stack")), number, words, left: scrollX, top: scrollY,
    turns: !!(row.length || number || root.scrollHeight <= innerHeight * 1.05 && (document.scripts.length || document.querySelector("a[href^='#'],label"))),
    x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height, beyond: r.width > innerWidth + 1 || r.height > innerHeight + 1
  };
})()`,
  // While a slide is looked at the others of its row are out of sight. In a pile they lie right under it.
  ALONE = `(() => {
    ${ROW}
    const rule = "[data-bespoke-waits],[data-bespoke-waits] *{visibility:hidden!important;transition:none!important}";
    if (row.length && !document.querySelector("style[data-bespoke-alone]")) document.head.insertAdjacentHTML("beforeend", "<style data-bespoke-alone>" + rule + "</style>");
    for (const e of row) e.toggleAttribute("data-bespoke-waits", e !== now);
  })()`,
  TOGETHER = `document.querySelectorAll("[data-bespoke-waits]").forEach(e => e.removeAttribute("data-bespoke-waits"))`,
  MOVING = `({
    x: scrollX, y: scrollY, w: innerWidth, h: innerHeight,
    moving: document.getAnimations().some(a => a.playState === "running" && a.timeline === document.timeline && a.effect?.getComputedTiming().endTime !== Infinity)
  })`;

// The ways to the next slide. Each one answers false where there is nothing to scroll or to press.
const SCROLL = `(n => {
    ${ROW}
    for (let p = row[n]?.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p), box = p === windowed ? root : p, goes = rule => (p === windowed ? !/hidden|clip/.test(rule) : /auto|scroll/.test(rule));
      if (!(goes(s.overflowY) && box.scrollHeight > box.clientHeight + 4 || goes(s.overflowX) && box.scrollWidth > box.clientWidth + 4)) continue;
      row[n].scrollIntoView({ behavior: "instant", block: "start", inline: "start" });
      return true;
    }
    return false;
  })`,
  NEXT = `(() => {
    ${EYES}
    for (const e of document.querySelectorAll("button,[role=button],input[type=button],a,label,[onclick]")) {
      const r = place(e), x = r.left + r.width / 2, y = r.top + r.height / 2,
        name = [e.getAttribute("aria-label"), e.title, e.innerText || e.value].filter(Boolean).join(" ").trim(),
        marks = (e.id + " " + e.getAttribute("class")).replace(/([a-z])(?=[A-Z])/g, "$1 ");
      if (e.disabled || e.tagName === "A" && !/^(#|javascript:|$)/.test(e.getAttribute("href") || "")) continue; // it must not leave the deck
      if (!(r.width && x > 0 && y > 0 && x < innerWidth && y < innerHeight && clear(e))) continue;
      if (name.length < 24 && /\\b(next|forward|weiter|suivante?|siguiente|avanti|volgende)\\b/i.test(name) || /^[›»→▶►❯⟩>]$/.test(name) || /(^|[^a-z])next([^a-z]|$)/i.test(marks)) return [x, y];
    }
    return null;
  })()`,
  KEYS = { ArrowRight: 39, PageDown: 34, Space: 32 };

async function type(page, code) {
  const key = { code, key: code === "Space" ? " " : code, windowsVirtualKeyCode: KEYS[code] };
  await page.cmd("Input.dispatchKeyEvent", { ...key, ...(code === "Space" ? { type: "keyDown", text: " " } : { type: "rawKeyDown" }) });
  await page.cmd("Input.dispatchKeyEvent", { ...key, type: "keyUp" });
  return true;
}

async function pressNext(page) {
  const spot = await page.eval(NEXT);
  if (!spot) return false;
  await page.press(...spot);
  await page.cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x: 0, y: 0 }); // or the button would look pressed from now on
  return true;
}

// A part of what is on the screen. page.shot makes a page believe that its window has changed its size, and that starts
// some decks over or draws their charts again.
export const grab = async (page, { x, y, w, h, beyond = false }, scale, format = "png") => {
  const { data } = await refused(() => page.cmd("Page.captureScreenshot", {
    format,
    ...(format === "jpeg" && { quality: 82 }),
    clip: onPage({ x, y, width: w, height: h, scale }),
    captureBeyondViewport: beyond
  }));
  return Buffer.from(data, "base64");
};

// Goes through the deck the way somebody does who shows it, and lets `take` look at each slide that comes up. A slide that
// builds up is one slide, and what was seen last of it counts. Answers the slides and how many the deck holds, or null
// where nothing shows that it is a deck.
export async function turnThrough(page, most, take) {
  const slides = [],
    known = new Set(),
    numbers = new Map(); // by the 12 of “2 / 12”: the numbers seen before it, or null when it does not count the slides
  let patience = 5000,
    down = 0;
  const scroll = () => page.eval(`${SCROLL}(${down++})`),
    ways = [scroll, ...Object.keys(KEYS).map(code => () => type(page, code)), () => pressNext(page)];

  // What is on the screen, once it looks the same three times running and nothing is on its way.
  const look = async () => {
    let last = "",
      same = 0,
      tries = 0; // a busy computer is given a few more
    for (const until = Date.now() + patience; same < 2 && (Date.now() < until || tries < 9); tries++) {
      await sleep(110);
      const { moving, ...screen } = await page.eval(MOVING),
        now = (await grab(page, screen, 0.25)).toString("base64");
      same = now === last && !moving ? same + 1 : 0;
      last = now;
    }
    if (same < 2) patience = 1500; // a deck that never rests is not waited for as long again

    const s = await page.eval(STATE),
      [n, of] = s.number || [];
    if (of && !numbers.has(of)) numbers.set(of, slides.length < 2 && (n === slides.length || n === slides.length + 1) ? new Set() : null);
    numbers.get(of)?.add(n);
    if (!numbers.get(of)) s.number = null;
    // Where it never rests, its words tell what is on the screen: a clock among them does not count.
    return { ...s, key: `${s.at} ${s.number} ${same < 2 ? s.words.join("|").replace(/\d/g, "") : last}` };
  };

  const seen = async at => {
    await page.eval(ALONE);
    const taken = await take(at);
    await page.eval(TOGETHER);
    return { ...at, ...taken };
  };

  const moves = s => s.number && numbers.get(s.number[1]).size > 1,
    oneRow = (a, b) => a.row > 0 && a.row === b.row,
    earlier = now => slides.slice(0, -1).some(s => (oneRow(s, now) ? s.at === now.at : moves(now) && s.number?.[0] === now.number[0])),
    sameSlide = (a, b) => {
      if (oneRow(a, b)) return a.at === b.at;
      if (a.number && b.number && a.number[0] !== b.number[0]) return false;
      const left = a.words.filter(w => b.words.includes(w)).length;
      return left > 0 && left >= a.words.length * (a.number && b.number ? 0.5 : 1);
    };

  const first = await look();
  if (!first.turns) return null;
  if (first.below) ways.push(...ways.splice(1, 1)); // the right arrow key passes over slides that stand below another
  known.add(first.key);
  slides.push(await seen(first));
  let more = false;
  for (let idle = 0, presses = 0; idle < ways.length && presses < 400; presses++) {
    const last = slides.at(-1),
      now = (await ways[0]()) && (await look()),
      same = now && sameSlide(last, now);
    if (now && ways[0] !== scroll && same && (now.left !== last.left || now.top !== last.top)) {
      await page.eval(`scrollTo({ left: ${last.left}, top: ${last.top}, behavior: "instant" })`); // it is a key that scrolls
      known.add(now.key);
    }
    if (now && !known.has(now.key) && !earlier(now)) {
      known.add(now.key);
      idle = 0;
      if (same) slides.pop();
      else if ((more = slides.length === most)) break;
      slides.push(await seen(now));
    } else if (!now || ways[0] !== scroll) { // nothing new comes up this way
      ways.push(ways.shift());
      idle++;
    }
  }
  const [of, counts] = [...numbers].find(([, before]) => before) || [],
    counted = of && counts.size < of && (counts.size > 1 || slides.length === 1) ? of : 0;
  return { slides, held: Math.max(slides.length + more, counted, ...slides.map(s => s.row)) };
}

// The slides that came up one after the other, as if they lay one under another on one page. Each has what measure() found
// while it was on the screen (`view`), and pictures of it by name.
export function stack(slides) {
  const tops = slides.map((_, i) => slides.slice(0, i).reduce((n, s) => n + s.h, 0)),
    frames = slides.map((s, i) => ({ x: 0, y: tops[i], w: s.w, h: s.h })),
    parts = slides.map(({ view, x, y, w, h }, i) => {
      const at = ([cx, cy]) => [cx - x, cy - y + tops[i]],
        move = o => o && { ...o, x: o.x - x, y: o.y - y + tops[i] },
        words = t => ({
          ...move(t),
          lines: t.lines.map(move),
          bits: t.bits?.map(move),
          corners: t.corners?.map(at),
          letters: t.letters?.map(quad => quad.map(at)),
          window: move(t.window),
          under: t.under?.map(move),
          on: move(t.on)
        }),
        name = id => id + i * 100_000, // every slide counts its blocks from nought
        here = o => { // not what lies around the slide, or waits beside the window for its turn
          const [mx, my] = [o.x + o.w / 2 - x, o.y + o.h / 2 - y];
          return mx > -40 && mx < w + 40 && my > -4 && my < h + 4;
        },
        // words can run so far over the edge that their middle lies outside
        partly = t => here(t) || (t.x < x + w && t.x + t.w > x && t.y < y + h && t.y + t.h > y),
        // words that ran out of their slide altogether
        gone = t => t.own && !partly(t) && !t.hiddenFromReaders && !t.unseen && !t.covered && !t.clip?.meant && !t.scroller;
      return {
        lost: view.texts.filter(gone).map(t => ({ ...words(t), frame: i })),
        texts: view.texts.filter(partly).map(t => ({
          ...words(t),
          frame: i,
          id: name(t.id),
          within: t.within.map(name),
          runs: t.runs.map(r => ({ ...r, at: r.at.map(move) })),
          fixed: false // nothing scrolls on a slide, so what is fixed there is a part of it
        })),
        fields: (view.fields || []).filter(partly).map(words),
        boxes: view.boxes.filter(here).map(b => ({ ...move(b), id: name(b.id), parent: name(b.parent) })),
        shapes: view.shapes.filter(here).map(move),
        controls: view.controls.filter(here).map(move),
        motion: view.motion,
        skipped: view.skipped
      };
    }),
    joined = Object.fromEntries(Object.keys(parts[0]).map(k => [k, parts.flatMap(p => p[k])])),
    wide = Math.max(...slides.map(s => s.w));
  return {
    view: { ...slides[0].view, ...joined, skipped: [...new Set(joined.skipped)], vw: wide, sw: wide, sh: tops.at(-1) + slides.at(-1).h },
    frames,
    picture: (name, scale) => pile(slides.map(s => s[name]), tops.map(t => Math.round(t * scale)))
  };
}
