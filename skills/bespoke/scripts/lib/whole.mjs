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

// Runs in the page. A drawing beside the words or a menu down the side may stay on the screen while the rest scrolls. One
// long picture has it only where it begins, and nothing beside all that follows. Marks what scrolls and answers true when
// that is so. No more than a bar is not enough, and what lies over the whole window until somebody presses is left alone.
const STAYS = `(() => {
  const root = document.documentElement, all = Math.max(root.scrollHeight, document.body.scrollHeight), size = e => e.clientWidth * e.clientHeight,
    area = all <= innerHeight + 4 && [...document.querySelectorAll("[data-bespoke-area]")].sort((a, b) => size(b) - size(a))[0],
    step = area ? area.clientHeight : innerHeight, down = (area ? area.scrollHeight : all) - step, top = e => e.getBoundingClientRect().top,
    go = y => (area || window).scrollTo({ top: y, behavior: "instant" }),
    shows = e => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      (e.innerText?.trim() || e.matches("svg,canvas,img,video") || e.querySelector("svg,canvas,img,video") || /url/.test(getComputedStyle(e).backgroundImage)),
    held = [...document.querySelectorAll("body *")].filter(e =>
      /fixed|sticky/.test(getComputedStyle(e).position) || area && !area.contains(e) && !e.contains(area) && !e.ownerSVGElement);
  let stays = false, over = false;
  if (down < step / 4 || down > step * 30) return false;
  for (let y = 0; held.length && y < down && !stays && !over; ) {
    y = Math.min(y + step, down);
    go(y - 30);
    const tops = held.map(top);
    go(y);
    held.forEach((e, i) => {
      if (Math.abs(top(e) - tops[i]) >= 1) return;
      const r = e.getBoundingClientRect(), w = (Math.min(r.right, innerWidth) - Math.max(r.left, 0)) / innerWidth, h = (Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / innerHeight;
      if (w <= 0 || h <= 0 || w * h < 1 / 8 || !shows(e)) return;
      if (w < 0.95 || h < 0.95 || getComputedStyle(e).position !== "fixed") stays = true;
      else over ||= e.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2));
    });
  }
  go(0);
  if (stays && !over) (area || root).setAttribute("data-bespoke-turn", "");
  return stays && !over;
})()`,

  // Goes to a place on the way down. Answers where that is, where the way ends, how high the window is, and how much of it
  // lies under what stays at its top and at its foot. A column that is taken up from top to bottom hides nothing.
  STOP = `(y => {
    const e = document.querySelector("[data-bespoke-turn]"), whole = e === document.documentElement, by = whole ? window : e,
      box = whole ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : e.getBoundingClientRect(), high = box.bottom - box.top,
      down = Math.max(e.scrollHeight, whole ? document.body.scrollHeight : 0) - high, go = y => by.scrollTo({ top: y, behavior: "instant" }), at = Math.max(0, Math.min(y, down)),
      held = [...document.querySelectorAll("body *")].filter(e => /fixed|sticky/.test(getComputedStyle(e).position) && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
    go(at + 30 <= down ? at + 30 : at - 30);
    const tops = held.map(e => e.getBoundingClientRect().top);
    go(at);
    const boxes = held.map(e => e.getBoundingClientRect()).filter((r, i) => Math.abs(r.top - tops[i]) < 1 && r.width && r.height),
      columns = [...Array(24).keys()].map(i => {
        const x = box.left + (i + 0.5) * (box.right - box.left) / 24, on = boxes.filter(r => r.left <= x && r.right >= x);
        return [
          Math.max(0, ...on.filter(r => r.top <= box.top + 8).map(r => r.bottom - box.top)),
          Math.max(0, ...on.filter(r => r.bottom >= box.bottom - 8).map(r => box.bottom - r.top))
        ];
      }).filter(([a, b]) => Math.max(a, b) < high * 0.9),
      most = k => columns.map(c => c[k]).sort((a, b) => b - a)[Math.floor(columns.length / 5)] || 0;
    return { at, down, high, top: most(0), foot: most(1) };
  })`;

// Such a page as somebody sees it who goes down it: window after window, each once it has come to rest, and each beginning
// where the last one ended. Null for any other.
export async function windowsOf(page, { quiet = true, most = 70 } = {}) {
  await page.eval(AREAS);
  if (!(await page.eval(STAYS))) return null;
  const stop = y => page.eval(`${STOP}(${y})`),
    list = [];
  for (let now = await stop(0); ; ) {
    await sleep(quiet ? 150 : 500);
    let seen = await page.shot();
    for (let tries = quiet ? 6 : 0, last; tries && !last?.equals(seen); tries--) {
      last = seen;
      await sleep(180);
      seen = await page.shot();
    }
    list.push(seen);
    now = await stop(now.at); // a head may have become smaller on the way
    if (list.length >= most || now.down - now.at < 40) break;
    const end = now.at + now.high - now.foot - 24; // a line that is cut stands whole in the next one
    let next = await stop(end - now.top);
    if (Math.abs(next.top - now.top) > 4) next = await stop(end - next.top);
    now = next.at < now.at + now.high / 8 ? await stop(now.at + now.high / 2) : next;
  }
  await stop(0);
  return list;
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
