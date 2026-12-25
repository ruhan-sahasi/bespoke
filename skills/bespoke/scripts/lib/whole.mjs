// Shows the whole of a page that is longer than its window: what scrolls inside it, what stays on the screen while it
// scrolls, and pictures longer than Chrome can take.
import { decodePng } from "./pixels.mjs";

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Chrome draws no more than 16,384 pixels down. What is longer comes back with its beginning drawn a second time.
const TALLEST = 16_000;

// Pictures one under another, to be read like one. `tops` are the rows in which they begin.
export const pile = (parts, tops) => ({
  w: Math.max(...parts.map(p => p.w)),
  h: tops.at(-1) + parts.at(-1).h,
  at(x, y) {
    let i = parts.length - 1;
    while (i && y < tops[i]) i--;
    return parts[i].at(x, y - tops[i]);
  }
});

// The colours of a part of the page, however long it is.
export async function sample(page, { x = 0, y = 0, width, height, scale }) {
  const step = Math.floor(TALLEST / scale / 100) * 100,
    parts = [],
    tops = [];
  for (let down = 0; down < height; down += step) {
    const clip = { x, y: y + down, width, height: Math.min(step, height - down), scale };
    parts.push(decodePng(await page.shot({ clip, format: "png" })));
    tops.push(Math.round(down * scale));
  }
  return pile(parts, tops);
}

// Runs in the page. The areas that hold most of what is to be seen and scroll by themselves, as in the usual layout of an
// app. A list or a log in a small box is none of them. Each one with its height and the length of what is in it.
const AREAS = `(() => {
    const viewport = getComputedStyle(document.documentElement).overflowY === "visible" ? document.body : null;
    for (const e of document.querySelectorAll("body, body *"))
      if (
        e !== viewport && e.scrollHeight > e.clientHeight + 4 && e.clientHeight >= innerHeight / 2 &&
        e.clientWidth * e.clientHeight >= innerWidth * innerHeight / 4 && /auto|scroll/.test(getComputedStyle(e).overflowY) &&
        e.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      ) e.setAttribute("data-bespoke-area", "");
  })()`,
  LENGTHS = `[...document.querySelectorAll("[data-bespoke-area]")].map(e => ({
    name: e.tagName.toLowerCase() + (e.id ? "#" + e.id : e.classList.length ? "." + e.classList[0] : ""), shown: e.clientHeight, all: e.scrollHeight
  }))`,

  // Lets every area, and all that stands around it, be as high as what is in it, and no lower than it was. What takes its
  // own height from the area keeps the one it has.
  GROW = `(() => {
    const set = (e, rules) => { for (const k in rules) e.style.setProperty(k, rules[k], "important"); };
    for (const area of document.querySelectorAll("[data-bespoke-area]")) {
      for (const e of area.children) if (e.offsetHeight >= area.clientHeight / 2) set(e, { "min-height": e.offsetHeight + "px" });
      for (let e = area; e; e = e.parentElement) {
        const s = getComputedStyle(e), around = e.parentElement && getComputedStyle(e.parentElement);
        if (e !== area && s.overflowY !== "visible") set(e, { "overflow-x": "clip", "overflow-y": "visible" });
        if (/flex/.test(around?.display) && around.flexDirection.startsWith("column")) set(e, { flex: "0 0 auto" });
        if (/absolute|fixed/.test(s.position)) set(e, { position: "absolute", bottom: "auto" });
        set(e, { "min-height": e.offsetHeight + "px", "max-height": "none", height: "auto" });
      }
    }
  })()`;

// Opens those areas to their full length. Answers null when there are none, or else what is still out of sight.
export async function openUp(page, w, h, { mobile = false } = {}) {
  await page.eval(AREAS);
  const before = await page.eval(LENGTHS),
    hidden = list => list.filter(a => a.all > a.shown + 4),
    most = list => list.reduce((a, b) => (b.all - b.shown > a.all - a.shown ? b : a));
  if (!before.length) return null;

  // A layout built on the height of the window opens by itself in a window as high as all that is in it, unless what is in
  // it grows along: screens that are as high as the window, say.
  const long = most(before),
    tall = h + long.all - long.shown;
  if (tall < 40_000 && !(await page.eval("document.documentElement.scrollHeight > innerHeight + 4"))) {
    await page.size(w, tall, { mobile });
    await sleep(200);
    const now = await page.eval(LENGTHS);
    if (now.length === before.length && !hidden(now).length && now[before.indexOf(long)].all <= long.all + 4) return [];
    await page.size(w, h, { mobile });
    await sleep(200);
  }
  await page.eval(GROW);
  return hidden(await page.eval(LENGTHS)).map(a => `${a.all - a.shown}px of ${a.name}, which scrolls inside the page`);
}

// Runs in the page. A ground that stays while the page scrolls lies behind the words at every turn of the wheel, but Chrome
// draws it only behind the first screen of a longer picture. So it becomes as long as the page, and so does a tint or a grain
// in front that lets clicks pass. A start screen or the veil under a dialog lies over the page until somebody presses, and
// stays as it is.
export const longGrounds = `(() => {
  const root = document.documentElement, more = Math.max(root.scrollHeight, document.body.scrollHeight) - innerHeight,
    pile = document.elementsFromPoint(innerWidth / 2, innerHeight / 2), rules = [],
    lowest = e => pile.includes(e) && pile.slice(pile.indexOf(e) + 1).every(under => under.contains(e));
  if (more <= 4) return;
  for (const e of [root, ...document.querySelectorAll("body, body *")])
    for (const part of ["", "::before", "::after"]) {
      const s = getComputedStyle(e, part), own = [];
      if (part && s.content === "none" || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      if (/fixed/.test(s.backgroundAttachment)) own.push("background-attachment:scroll");
      if (s.position === "fixed" && (s.pointerEvents === "none" || lowest(e))) {
        const [x, y, w, h] = ["left", "top", "width", "height"].map(k => part ? parseFloat(s[k]) : e.getBoundingClientRect()[k]),
          [left, top] = [Math.max(x, 0), Math.max(y, 0)], [right, foot] = [Math.min(x + w, innerWidth), Math.min(y + h, innerHeight)];
        if (right - left >= innerWidth * 0.95 && foot - top >= innerHeight * 0.95) {
          let from = part ? e : e.parentElement; // where its place is counted from now on
          while (from && getComputedStyle(from).position === "static") from = from.parentElement;
          const r = from ? from.getBoundingClientRect() : { left: 0, top: 0 };
          own.push("position:absolute", "box-sizing:border-box", "transform:none", "right:auto", "bottom:auto",
            "left:" + (left - r.left) + "px", "top:" + (top - r.top) + "px", "width:" + (right - left) + "px", "height:" + (foot - top + more) + "px");
        }
      }
      if (!own.length) continue;
      if (!e.hasAttribute("data-bespoke-ground")) e.setAttribute("data-bespoke-ground", rules.length);
      rules.push("[data-bespoke-ground='" + e.getAttribute("data-bespoke-ground") + "']" + part + "{" + own.map(o => o + "!important").join(";") + "}");
    }
  document.head.insertAdjacentHTML("beforeend", "<style>" + rules.join("") + "</style>");
})()`;

// Runs in the page. In the picture of a whole page a bar at the foot of the window would lie across the words in the
// middle, so it is put where somebody finds it who has scrolled to the end.
export const lowerBars = `(() => {
  const down = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - innerHeight,
    set = (e, rules) => { for (const k in rules) e.style.setProperty(k, rules[k], "important"); };
  for (const e of document.querySelectorAll("body *")) {
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    if (s.position === "sticky" && s.bottom !== "auto") set(e, { position: "relative", inset: "auto" });
    // an element that something transformed holds has a parent to stand in, and scrolls along with it
    if (s.position !== "fixed" || e.offsetParent || r.top + r.bottom <= innerHeight) continue;
    set(e, { transition: "none", top: parseFloat(s.top) + down + "px", bottom: parseFloat(s.bottom) - down + "px" });
  }
})()`;
