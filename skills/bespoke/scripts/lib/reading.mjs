// How much there is to read at once, and how large most of it is set: on a page, on a slide, on the first screen.

// Letters are compared as they come out on the same sheet or the same screen, whatever width a piece was drawn at.
const WIDE = { print: 816, slides: 1440 };

const count = t => {
  const n = (t.text.match(/\S*[\p{L}\p{N}]\S*/gu) || []).length;
  return t.chars > t.text.length ? Math.round(n * t.chars / t.text.length) : n; // long texts are kept cut short
};

export function reading({ texts }, { frames, kind, vw, vh }) {
  const views = frames?.length ? frames : [{ x: 0, y: 0, w: vw, h: vh }],
    sizes = [];
  let words = 0;
  for (const f of views) {
    const k = frames?.length && WIDE[kind] ? (f.w > f.h && kind === "print" ? WIDE.print * 1.294 : WIDE[kind]) / f.w : 1;
    for (const t of texts) {
      if (t.unseen || t.opacity < 0.2 || t.x < f.x - 2 || t.x >= f.x + f.w || t.y < f.y - 2 || t.y >= f.y + f.h) continue;
      const n = count(t);
      words += n;
      sizes.push([t.size * k, n]);
    }
  }
  sizes.sort((a, b) => a[0] - b[0]);
  let seen = 0;
  return {
    words: Math.round(words / views.length),
    size: sizes.find(([, n]) => (seen += n) >= words / 2)?.[0] || 0
  };
}

// In testing, 98 pieces were each held against the ordinary version of the same request. Those with at least 15% fewer words in
// view were sent 7 times in 10, the others 4 times in 10. Below 60 words there is nothing to gain.
export function moreToRead(ours, theirs, place) {
  if (ours.words < 60 || !theirs.words || ours.words <= theirs.words * 0.85) return null;
  const goal = Math.floor(theirs.words * 0.85 / 5) * 5;
  return {
    level: "warn",
    id: "more-to-read",
    count: ours.words - goal,
    hits: [`${ours.words} words ${place}, the ordinary version has ${theirs.words}`],
    what: "no less to read than in the ordinary version",
    fix: `bring it down to about ${goal}: take out what the drawing already says, what is said twice, and what none of the reader’s three things needs. Set the rest larger`
  };
}
