// The parts of a page that shows them one at a time. Whoever sees only the part it opens with takes the rest for missing.

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Runs in the page. Rows of three or more things of one kind to press that begin on its first screen; two will do for tabs.
const ROWS = `(() => {
  const shown = e => e.getClientRects().length && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    can = [...document.querySelectorAll("[role=tab],[role=menuitem],button,[role=button],a[href^='#'],label[for]")]
      .filter(e => shown(e) && !e.disabled && !e.closest("form,dialog")),
    rows = new Map();
  for (const e of can)
    for (let up = e.parentElement, n = 0; up && n < 4; up = up.parentElement, n++) {
      const kin = can.filter(o => o.tagName === e.tagName && up.contains(o));
      if (kin.length < (e.role === "tab" ? 2 : 3)) continue;
      if (kin.length < 15 && !rows.has(up)) rows.set(up, kin);
      break;
    }
  return [...rows.values()];
})()`;
const NAMES = `${ROWS}.map(kin => kin.map(e => (e.innerText || e.ariaLabel || "").trim().replace(/\\s+/g, " ").slice(0, 40)))`;
const WORDS = `document.body.innerText.split("\\n").map(s => s.trim()).filter(Boolean)`;

// How much of what stood there is there no longer: 0 is nothing, 1 everything.
const gone = (before, after) => {
  const there = new Map();
  for (const line of after) there.set(line, (there.get(line) || 0) + 1);
  let all = 0,
    left = 0;
  for (const line of before) {
    all += line.length;
    const n = there.get(line) || 0;
    if (n) there.set(line, n - 1);
    else left += line.length;
  }
  return all ? left / all : 0;
};
// Another part has taken the place of the one before. An answer that appears, or a filter, changes less, or only one way.
const turned = (a, b) => gone(a, b) > 0.3 && gone(b, a) > 0.3,
  same = (a, b) => gone(a, b) < 0.1 && gone(b, a) < 0.1;

// Goes through the first menu on the page. `open` gives a page as it opens, `picture` is called with it at each part but the
// one it opened with, and what that gives back is kept with the name of the part.
export async function partsOf(open, picture, { most = 10 } = {}) {
  let page = await open();
  try {
    const opening = await page.eval(WORDS),
      rows = await page.eval(NAMES);
    for (const [row, names] of rows.slice(0, 3).entries()) {
      // Presses one of the row, and says what the page reads then. Null when the row has changed: that was no menu.
      const press = async i => {
        const spot = await page.eval(`(() => {
          const e = ${ROWS}[${row}]?.[${i}];
          if (!e) return null;
          let r = e.getBoundingClientRect();
          if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) {
            e.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
            r = e.getBoundingClientRect();
          }
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        })()`);
        if (!spot) return null;
        await page.press(spot.x, spot.y);
        await sleep(450); // long enough for the usual movement to finish
        const now = await page.eval(NAMES);
        return now[row]?.join() === names.join() ? page.eval(WORDS) : null;
      };
      // A menu leads back: pressed again, its first thing brings up what it brought up before. A button that does something,
      // an answer or the next card does not.
      const one = await press(0),
        two = one && (await press(1)),
        back = two && turned(one, two) && (await press(0));
      if (back && same(one, back)) {
        if (row) {
          await page.close(); // what was pressed before it may have changed how the page looks
          page = await open();
        }
        const parts = [],
          seen = [opening];
        for (let i = 0; i < names.length && parts.length < most; i++) {
          const now = await press(i);
          if (!now || seen.some(s => same(s, now))) continue;
          seen.push(now);
          parts.push({ name: names[i] || `part ${i + 1}`, ...(await picture(page)) });
        }
        return parts;
      }
      if (!two || !same(opening, two)) {
        await page.close();
        page = await open();
      }
    }
    return [];
  } finally {
    await page.close();
  }
}
