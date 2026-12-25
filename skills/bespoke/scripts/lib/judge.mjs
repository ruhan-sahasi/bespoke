// Turns measurements into findings. Three questions: does it look like a default, is it well made, have we made it before?
import { contrast, hueGap, oklch, hex } from "./pixels.mjs";

const first = family => (family || "").split(",")[0].trim().replace(/^["']|["']$/g, "");
const lower = s => first(s).toLowerCase();

// Is it mono, serif, script or sans? By the name of the face, or else by the last word in the list.
export function fontClass(family) {
  const f = lower(family),
    generic = (family || "")
      .toLowerCase()
      .split(",")
      .map(s => s.trim())
      .filter(s =>
        /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-monospace|ui-sans-serif)$/.test(s)
      )
      .pop() || "";
  if (/mono|courier|consolas|menlo|monaco|typewriter|\bcode\b/.test(f) || /monospace/.test(generic)) return "mono";
  if (
    /serif|slab|garamond|times|georgia|palatino|baskerville|caslon|bodoni|didot|cambria|constantia|playfair|fraunces|newsreader|lora|merriweather|spectral|bookman|century|walbaum|roman|antiqua|antikva|text pro$/.test(f) &&
    !/sans/.test(f)
  ) return "serif";
  if (/^(ui-)?serif$/.test(generic)) return "serif";
  if (/cursive|fantasy/.test(generic)) return "script";
  return "sans";
}

// Faces that arrive when nobody chose. Fine when a brand uses one; that is what --keep is for.
export const WORN = new Set([
  "inter", "inter tight", "space grotesk", "instrument serif", "playfair display", "fraunces", "dm serif display",
  "dm sans", "geist", "geist mono", "syne", "poppins", "plus jakarta sans", "outfit", "sora", "manrope", "urbanist",
  "lexend", "figtree", "jetbrains mono", "space mono", "ibm plex mono", "cormorant garamond", "cormorant",
  "crimson pro", "crimson text", "lora", "roboto", "open sans", "montserrat", "raleway", "nunito", "lato",
  "bricolage grotesque", "newsreader", "source serif 4", "ibm plex sans", "public sans", "work sans", "jost",
  "instrument sans", "ibm plex serif", "libre baskerville", "crimson pro", "dm serif text", "dm mono",
  "schibsted grotesk", "hanken grotesk", "onest", "familjen grotesk", "young serif", "mona sans", "bebas neue",
  "oswald", "rubik", "merriweather"
]);

// What shows when no typeface was chosen at all.
const UNCHOSEN = /^(avenir next|avenir|helvetica neue|helvetica|arial|system-ui|-apple-system|blinkmacsystemfont|segoe ui|sf pro.*|ui-sans-serif|ui-rounded|sans-serif|serif|times new roman|times)$/;
const NUM =
  /^[~≈<>≤≥+\-−±]?\s?[$€£₹]?\s?\d[\d,.  ]*\s?(%|x|×|k|m|b|bn|mm|tn|\+|pts?|ms|s|sec|min|h|hrs?|days?|bps|°)?\+?$/i;
const CODEISH = /[{}<>=;$_/\\]|::|\(\)|^[\w.-]+\.\w{1,4}$|^[a-f0-9]{7,}$/;
const EMOJI = /^(?![©®™✓✔✗✘→←↑↓↗•·●○◆◇■□▲▼★☆♠♣♥♦♭♯№])\p{Extended_Pictographic}/u;
const words = s => (s.match(/[\p{L}\p{N}'’-]+/gu) || []).length;
const cut = (s, n = 46) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const overlapX = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);

const inside = (a, b, pad = 1) =>
  a.x >= b.x - pad && a.y >= b.y - pad && a.x + a.w <= b.x + b.w + pad && a.y + a.h <= b.y + b.h + pad;

const median = a => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : 0;
};

// ---------- 1. Does it look like a default? ----------
// Each sign returns where it occurs. `weigh` turns the count into points; two points or more is a fail.
// `dealt` names the typefaces, in lower case, that this design was told to use.
// `dealt` are the typefaces it was told to use, `voices` how many of them there are.
export function signs(view, { kind, u, colours, dealt = [], voices = 2 }) {
  const T = view.texts.filter(t => !t.hiddenFromReaders || t.chars > 1),
    B = view.boxes,
    out = [];

  const add = (id, points, hits, what, instead) => {
    if (points > 0) out.push({ id, points, count: hits.length, hits: hits.slice(0, 4), what, instead });
  };

  const show = t => `“${cut(t.text)}” (${t.at})`;
  const words1 = T.filter(t => !t.code);

  // Which slide or printed page something is on. What repeats once on every page is a layout, not a habit.
  const pageOf = b => (view.pages || []).findIndex(p => b.y + b.h / 2 >= p.y && b.y + b.h / 2 <= p.y + p.h && b.x + b.w / 2 >= p.x && b.x + b.w / 2 <= p.x + p.w);
  const pages = Math.max(1, view.pages?.length || 0);

  // The size of the running text, which other sizes are measured against.
  const body =
    median(T.filter(t => t.chars > 60).flatMap(t => Array(Math.ceil(t.chars / 60)).fill(t.size))) ||
    median(T.map(t => t.size)) ||
    16;
  const framed = kind === "slides" || kind === "print";

  // One slide or sheet, or the first screen and a bit: what the share of a gradient or a pattern is taken of.
  const area = view.vw * (framed ? view.sh / Math.max(1, view.frames || 1) : Math.min(view.sh, view.vh * 1.2));

  // Small label sitting on top of a bigger heading.
  const eyebrows = [];
  for (const t of words1) {
    if (t.lines.length > 1 || t.chars > 52 || words(t.text) > 8 || t.nav || t.cell || t.button || t.svg) continue;
    const next = words1
      .filter(n =>
        n !== t &&
        n.y >= t.y + t.h * 0.5 &&
        n.y - (t.y + t.h) < Math.max(n.size * 1.6, 34) &&
        n.size >= t.size * 1.35 &&
        n.size >= body * 1.1 &&
        Math.abs(n.x - t.x) < 40 + (t.align === "center" ? 400 : 0) &&
        overlapX(t, n) > 0
      )
      .sort((a, b) => a.y - b.y)[0];

    // a label over a bare figure is not over a heading
    if (!next || NUM.test(t.text) || !/\p{L}{2}/u.test(next.text)) continue;
    const o = oklch(t.color),
      accent = o.C > 0.07 && Math.hypot(...[0, 1, 2].map(i => t.color[i] - next.color[i])) > 40;
    const dressed = t.caps || t.spacing >= 0.035 || fontClass(t.family) === "mono" || accent;
    eyebrows.push({ t, dressed });
  }

  const dressed = eyebrows.filter(e => e.dressed),
    plain = eyebrows.filter(e => !e.dressed && e.t.chars < 40);
  add(
    "eyebrow",
    dressed.length >= 3 ? 2 : dressed.length >= 1 ? 1 : plain.length >= 3 ? 1 : 0,
    (dressed.length ? dressed : plain).map(e => show(e.t)),
    "small label parked above a heading",
    "delete it, or fold what it says into the heading itself; if it is real data (a date, a page number), give it a place of its own"
  );

  // Tracked capitals and monospace as the house style for labels.
  const caps = words1.filter(t =>
    t.caps &&
    t.chars > 3 &&
    t.size <= body * 1.05 &&
    !/^[A-Z0-9&/+.-]{2,6}$/.test(t.text) &&
    (t.spacing >= 0.03 || t.size < body * 0.9)
  );
  add(
    "caps-labels",
    caps.length >= 6 ? 1 : caps.length >= 3 ? 0.5 : 0,
    caps.map(show),
    "small capitals labels everywhere",
    "sentence case at a readable size; make labels different by position or weight"
  );

  const chars = T.reduce((n, t) => n + t.chars, 0) || 1,
    mono = words1.filter(t => fontClass(t.family) === "mono");
  const monoLabels = mono.filter(t => t.chars <= 70 && /\p{L}{3}/u.test(t.text) && !CODEISH.test(t.text));
  if (mono.reduce((n, t) => n + t.chars, 0) / chars < 0.5)
    add(
      "mono-labels",
      monoLabels.length >= 5 ? 1.5 : monoLabels.length >= 2 ? 1 : 0,
      monoLabels.map(show),
      "monospace used to make small text look technical",
      "keep monospace for code; set labels in the text face"
    );

  // Coloured bar down the left of a box.
  const bars = B.filter(b =>
    b.chars > 0 &&
    !b.cell &&
    !b.control &&
    b.widths[3] >= 2 * u &&
    b.widths[1] < b.widths[3] / 2 &&
    b.widths[0] < b.widths[3] / 2 &&
    b.h > 18 * u &&
    (b.fill || !b.divides)
  );
  for (const b of B) {
    if (
      b.pseudo.some(p =>
        p.position === "absolute" &&
        p.w >= 2 &&
        p.w <= 10 &&
        p.h >= b.h * 0.55 &&
        p.h > 16 &&
        !(p.left > 6) &&
        (p.bg || p.image)
      ) && b.chars
    ) bars.push(b);

    if (b.fill && b.w >= 1.5 * u && b.w <= 9 * u && b.h >= 22 * u && !b.chars) {
      // Several alike in one box are marks on a scale.
      const marks = B.some(d =>
        d !== b && d.parent === b.parent && Math.abs(d.w - b.w) < 1 && Math.abs(d.y - b.y) < 2
      );
      const host =
        B.find(c =>
          c !== b &&
          !(marks && c.id === b.parent) &&
          c.w > 60 * u &&
          Math.abs(c.x - b.x) <= 4 * u &&
          Math.abs(c.y - b.y) <= 5 * u &&
          Math.abs(c.h - b.h) <= 10 * u &&
          (c.fill || c.widths.some(w => w > 0))
        ) ||
        // Or it stands inside the box, along its left edge.
        B.find(c => c.id === b.parent && c.chars && !marks && b.x - c.x <= 32 * u && b.h >= c.h * 0.55);
      if (host) bars.push(b);
    }
  }

  add(
    "side-stripe",
    bars.length >= 2 ? 2 : bars.length ? 1 : 0,
    bars.map(b => b.at),
    "coloured stripe down the left of a box",
    "say why the passage matters in words, or change its size, measure or position"
  );

  // Rows of matching boxes.
  const cards = B.filter(b =>
    !b.control &&
    !b.cell &&
    !b.inline &&
    !b.code &&
    b.chars >= 12 &&
    b.h >= 44 * u &&
    b.w >= 90 * u &&
    b.w < view.vw * 0.72 &&
    (b.fill || b.shadow || b.widths.filter(w => w > 0).length >= 3 || b.gradient)
  );

  // Boxes of about one size that share a parent, a row or a column belong together. Three make a group.
  const groups = [];
  const used = new Set();
  for (const a of cards) {
    if (used.has(a)) continue;
    const set = cards.filter(c =>
      !used.has(c) &&
        Math.abs(c.w - a.w) <= Math.max(3, a.w * 0.03) &&
        c.h < a.h * 1.7 &&
        c.h > a.h / 1.7 &&
        Math.abs(c.radius - a.radius) < 2 &&
        pageOf(c) === pageOf(a) &&
        (c.parent === a.parent || Math.abs(c.y - a.y) < 5 || Math.abs(c.x - a.x) < 3) &&
        !inside(c, a, -4) &&
        !inside(a, c, -4) ||
      c === a
    );
    if (set.length >= 3) {
      groups.push(set);
      set.forEach(c => used.add(c));
    }
  }

  const round = groups.filter(g => g[0].radius >= 4 * u),
    square = groups.filter(g => g[0].radius < 4 * u);
  const inCards = groups.flat().length;
  add(
    "card-grid",
    round.length ? (round.flat().length >= 6 || round.length > 1 ? 2 : 1.5)
      : square.length ? (inCards >= 6 ? 1.5 : 1)
      : 0,
    groups.map(g =>
      `${g.length} × ${g[0].at}, ${Math.round(g[0].w)}px wide${g[0].radius ? `, ${g[0].radius}px corners` : ""}`
    ),
    "content chopped into matching boxes",
    "take the boxes away: a table if they are compared, a numbered sequence if they are followed, one large and several small if one matters most, plain columns otherwise"
  );

  const pillish = B.filter(b =>
    b.h >= 13 * u &&
    b.h <= 46 * u &&
    b.w > b.h * 1.25 &&
    b.radius >= b.h * 0.42 &&
    b.chars > 0 &&
    b.chars <= 42 &&
    (b.fill || b.widths.some(w => w > 0)) &&
    !b.code
  );
  const pills = pillish.filter(b => !b.control);
  add(
    "pills",
    pills.length >= 5 ? 1 : pills.length >= 3 ? 0.5 : 0,
    pills.map(b => b.at),
    "rounded chips around small text",
    "plain words; if they filter something, make them real controls"
  );

  const rounded = B.filter(b =>
    b.radius >= 5 * u && b.h > 24 * u && (b.fill || b.shadow || b.widths.some(w => w > 0)) && b.radius < b.h * 0.42
  );
  if (rounded.length >= 6) {
    const m = median(rounded.map(b => b.radius)),
      same = rounded.filter(b => Math.abs(b.radius - m) <= 1);
    add(
      "one-radius",
      same.length / rounded.length >= 0.75 ? 0.5 : 0,
      [`${same.length} boxes at ${m}px`],
      "one corner radius on everything",
      "let the subject decide corners: square where things are cut, round only where a thing would be round"
    );
  }

  // Soft is blurred and pale. A rim inside the box, or a line or a block without blur, was drawn on purpose.
  const blurred = shadow =>
    shadow.split(/,(?![^(]*\))/).some(one => {
      const [r, g, b, a = 1] = (/rgba?\(([^)]*)\)/.exec(one)?.[1] || "").split(",").map(Number),
        [, , blur = 0] = one.replace(/rgba?\([^)]*\)/, "").trim().split(/\s+/).map(parseFloat);
      return !/\binset\b/.test(one) && blur >= 3 && (a <= 0.25 || (a === 1 && Math.min(r, g, b) > 180));
    });
  const soft = B.filter(b => b.shadow && !b.control && b.w > 80 * u && blurred(b.shadow));
  add(
    "soft-shadow",
    soft.length >= 3 ? 0.5 : 0,
    soft.map(b => b.at),
    "the same soft grey shadow under everything",
    "drop it; use spacing, or one hard shadow if the subject has one"
  );

  const tiles = B.filter(b =>
    b.w >= 22 * u &&
    b.w <= 84 * u &&
    Math.abs(b.w - b.h) < 4 * u &&
    b.chars <= 2 &&
    b.radius >= 4 * u &&
    (b.fill || b.gradient) &&
    (view.shapes.some(s => s.w > 6 && s.w < b.w * 0.85 && inside(s, b)) || b.chars > 0)
  );
  add(
    "icon-tiles",
    tiles.length >= 3 ? 1 : 0,
    tiles.map(b => b.at),
    "small icons in tinted tiles",
    "cut them, or draw something that carries information"
  );

  // Colour moods that arrive by default.
  const g = view.ground,
    G = oklch(g),
    top = colours?.[0],
    // Where no colour holds most of the page, its ground is one of several, or goes from shade to shade.
    ground = top && top.share > 0.4
      ? top
      : { rgb: g, ...G, share: colours ? colours.filter(c => Math.abs(c.L - G.L) < 0.12).reduce((n, c) => n + c.share, 0) : 1 };
  const vivid = (colours || []).filter(c => c.C >= 0.085 && c.L > 0.35),
    vividHues = [];
  for (const c of vivid)
    if (!vividHues.some(h => hueGap(h, c.h) < 28)) vividHues.push(c.h);
  const headings = words1.filter(t => t.size >= body * 1.4),
    headFace = headings.length ? headings.reduce((a, b) => (b.size > a.size ? b : a)) : null;
  const serifHead = headFace && fontClass(headFace.family) === "serif";
  if (ground.L < 0.29 && ground.C < 0.055 && ground.share > 0.5) {
    const field = vivid.reduce((n, c) => n + c.share, 0);
    add(
      "near-black",
      field > 0.12 ? 0.5 : vividHues.length === 1 ? 1.5 : 1,
      [`${hex(ground.rgb)} over ${Math.round(ground.share * 100)}% of it${vividHues.length ? `, with ${vividHues.length === 1 ? "one accent" : vividHues.length + " accents"} on ${(field * 100).toFixed(1)}%` : ""}`],
      "near-black ground with small touches of accent",
      "start from a light or mid-tone ground, or a real colour in quantity; go dark only if the reader is in the dark or the brief asks"
    );
  }

  if (ground.L > 0.9 && ground.C > 0.007 && ground.C < 0.05 && ground.h > 50 && ground.h < 112) {
    const rust = [...(colours || []), ...T.map(t => ({ ...oklch(t.color), share: 0 }))].some(c =>
      c.C > 0.07 && c.h > 20 && c.h < 62 && c.L > 0.35 && c.L < 0.75
    );
    add(
      "cream-paper",
      rust && serifHead ? 2 : rust || serifHead ? 1 : 0.5,
      [`${hex(ground.rgb)}${serifHead ? " + serif headings" : ""}${rust ? " + rust accent" : ""}`],
      "warm cream paper look",
      "white, or a paper colour taken from the actual subject"
    );
  }

  if (ground.L > 0.915 && ground.C > 0.003 && ground.C < 0.035 && ground.h > 105 && ground.h < 275 && headFace) {
    const inkOf = oklch(headFace.color),
      deep = inkOf.L < 0.42 && inkOf.C > 0.025 && inkOf.h > 130 && inkOf.h < 290,
      spark = vivid.some(c => (c.h > 62 && c.h < 100 && c.L > 0.68) || (c.h > 255 && c.h < 275 && c.C > 0.17));
    add(
      "cool-paper",
      deep && spark ? 1.5 : deep ? 0.5 : 0,
      [`${hex(ground.rgb)} under ${hex(headFace.color)} headings${spark ? ", with marigold or cobalt" : ""}`],
      "pale cool paper with navy or bottle-green ink",
      "plain white, or a ground taken from the actual subject"
    );
  }

  const gradText = [...T.filter(t => t.clipText), ...T.filter(t => t.runs.some(r => r.clipText))];
  add("gradient-text", gradText.length ? 2 : 0, gradText.map(show), "gradient-filled text", "one flat colour");
  const wash = B.filter(b =>
    b.gradient &&
    b.w * b.h > area * 0.04 &&
    !/repeating/.test(b.gradient) &&
    !(b.bgSize && /^\d+(\.\d+)?px/.test(b.bgSize) && parseFloat(b.bgSize) < 90)
  );
  const purple = wash.filter(b =>
    /rgb/.test(b.gradient) &&
    [...b.gradient.matchAll(/rgba?\((\d+), (\d+), (\d+)/g)].some(m => {
      const o = oklch([+m[1], +m[2], +m[3]]);
      return o.C > 0.09 && o.h > 268 && o.h < 335;
    })
  );
  const glow = wash.filter(b => /radial/.test(b.gradient) && /transparent|rgba\([^)]*, 0\)/.test(b.gradient));
  add(
    "gradient-wash",
    purple.length || glow.length ? 2
      : wash.length >= 2 ? 1
      : wash.length || view.groundImage && /gradient/.test(view.groundImage) ? 0.5
      : 0,
    wash.map(b => b.at),
    purple.length ? "purple-blue gradient"
      : glow.length ? "blurred glow in the background"
      : "gradient as decoration",
    "flat colour, or a drawing of something"
  );

  const lattice = B.filter(b =>
    (b.gradient || b.bgImage) &&
    b.w * b.h > area * 0.15 &&
    b.bgSize &&
    /^\d+(\.\d+)?px/.test(b.bgSize) &&
    parseFloat(b.bgSize) < 90
  );
  add(
    "grid-texture",
    lattice.length ? 1 : 0,
    lattice.map(b => b.at),
    "dot or line grid behind the content",
    "remove it unless something is measured against it"
  );

  const glass = B.filter(b => b.glass && b.h > 60);
  add(
    "glass",
    glass.length ? 1.5 : B.some(b => b.glass) ? 0.5 : 0,
    B.filter(b => b.glass).map(b => b.at),
    "frosted glass",
    "solid colour"
  );

  const pastel = B.filter(b => b.fill && b.chars > 0 && b.w > 60 * u && !b.control)
      .map(b => ({ b, o: oklch(b.fill) }))
      .filter(({ o }) => o.L > 0.87 && o.C > 0.012 && o.C < 0.1),
    hues = [];
  for (const { o } of pastel)
    if (!hues.some(h => hueGap(h, o.h) < 24)) hues.push(o.h);
  add(
    "pastel-coding",
    hues.length >= 4 ? 1.5 : hues.length === 3 ? 1 : 0,
    pastel.slice(0, 4).map(p => p.b.at),
    "each section in its own pastel box",
    "one ink; tell sections apart by position and headings, or use colour for a single meaning throughout"
  );

  // Type habits.
  const faces = new Map();
  for (const t of T)
    if (!t.code) faces.set(first(t.family), (faces.get(first(t.family)) || 0) + t.chars * t.size);
  const undealt = f => !dealt.includes(f.toLowerCase());
  const worn = [...faces].filter(([f, n]) => WORN.has(f.toLowerCase()) && undealt(f) && n > 0);
  add(
    "worn-face",
    worn.length >= 2 ? 1.5 : worn.length ? 1 : 0,
    worn.map(([f]) => f),
    "typeface that every generated design reaches for",
    "use a face from the hand you were dealt"
  );

  const loose = headFace && UNCHOSEN.test(lower(headFace.family)) && undealt(first(headFace.family)) && !worn.length;
  add(
    "no-face",
    loose ? 1 : 0,
    [`${first(headFace?.family)} for the largest type`],
    "a system typeface nobody chose",
    "load the face from the hand you were dealt; a design with no chosen letters has no voice"
  );

  // One plain face for every word, the headline being the same face made bolder and tighter.
  const textFace = [...faces]
    .map(([f]) => [f, words1.filter(t => first(t.family) === f).reduce((n, t) => n + t.chars, 0)])
    .sort((a, b) => b[1] - a[1])[0];
  if (
    textFace &&
    headFace &&
    first(headFace.family) === textFace[0] &&
    fontClass(headFace.family) === "sans" &&
    headFace.weight >= 600 &&
    headFace.spacing <= -0.012
  ) {
    const all = words1.reduce((n, t) => n + t.chars, 0) || 1,
      second = words1
        .filter(t => first(t.family) !== textFace[0] && fontClass(t.family) !== "mono")
        .reduce((n, t) => n + t.chars, 0);

    // Another face with few letters is still a second voice when it has a job: large figures or a title, or one kind
    // of small text three times over. Buttons do not count, because they come in a face of their own.
    const others = words1
        .flatMap(t => (t.button ? [] : t.runs.length ? t.runs : [t]))
        .filter(p => first(p.family) !== textFace[0] && !p.code && /[\p{L}\p{N}]/u.test(p.text)),
      job = others.some(p =>
        p.size >= body * 1.4 ||
        (fontClass(p.family) !== "mono" &&
          others.filter(q => first(q.family) === first(p.family) && Math.abs(q.size - p.size) < 0.5).length >= 3)
      );
    add(
      "one-voice",
      voices > 1 && second / all < 0.03 && !job ? 1 : 0,
      [`${show(headFace)} in ${textFace[0]}, ${headFace.weight}, ${headFace.spacing}em, over ${textFace[0]} text`],
      "the headline is the text face made bolder and tighter",
      "give one job to a second voice (another face, width or case) and set the headline at normal spacing"
    );
  }

  // A colour that marks every figure of a kind means something, so it is not one word picked out.
  const figures = new Map();
  for (const t of T)
    for (const r of t.runs)
      if (/\d/.test(r.text)) figures.set(String(r.color), (figures.get(String(r.color)) || 0) + 1);
  const marks = r => /\d/.test(r.text) && figures.get(String(r.color)) >= 3;

  const oneWord = words1.filter(t =>
    t.size >= body * 1.5 &&
    t.runs.length >= 2 &&
    t.runs.length <= 5 &&
    (() => {
      const rest = t.runs.filter(r => !marks(r));
      if (rest.length < 2) return false;
      const base = rest.reduce((a, b) => (b.text.length > a.text.length ? b : a));
      return rest.some(r =>
        r !== base &&
        r.text.length > 1 &&
        r.size >= base.size * 0.7 &&
        words(r.text) <= 4 &&
        !r.code &&
        !r.link &&
        (r.clipText ||
          r.hl ||
          r.italic !== base.italic ||
          Math.hypot(...[0, 1, 2].map(i => r.color[i] - base.color[i])) > 60)
      );
    })()
  );
  add(
    "one-word-accent",
    oneWord.length >= 2 ? 1.5 : oneWord.length ? 1 : 0,
    oneWord.map(show),
    "one word of a headline in another colour or in italics",
    "set the whole line one way; let the wording carry the stress"
  );

  const ghosts = T.filter(t =>
    /^\W*\d{1,3}\W*$/.test(t.text) && t.size > 70 * u && contrast(t.color, t.bg) * t.opacity < 1.9
  );
  add(
    "ghost-numeral",
    ghosts.length ? 1 : 0,
    ghosts.map(show),
    "huge pale numeral as decoration",
    "remove it, or print it at full strength because the number matters"
  );

  // Template furniture.
  const stats = T.filter(t => NUM.test(t.text) && t.size >= body * 1.45 && !t.cell && !t.svg)
    .filter(t =>
      words1.some(l =>
        l !== t &&
        l.size < t.size * 0.66 &&
        overlapX(l, t) > -4 &&
        Math.min(Math.abs(l.y - (t.y + t.h)), Math.abs(t.y - (l.y + l.h))) < t.size * 1.1
      )
    );

  // Dates on a calendar and marks on a scale go up in even steps. They are content, not trophies.
  const inRow = t => stats.filter(s => Math.abs(s.y - t.y) < 8 * u).sort((a, b) => a.x - b.x),
    scale = row => {
      const n = row.map(t => parseFloat(t.text.replace(/[^\d.-]/g, ""))),
        d = n.slice(1).map((v, i) => +(v - n[i]).toFixed(4)),
        most = d.map(v => d.filter(w => w === v).length).sort((a, b) => b - a)[0];
      return row.length >= 3 && d.every(v => v > 0) && most >= 2 && most >= d.length * 0.6;
    };

  const even = new Set(stats.filter(t => scale(inRow(t)))),
    trophies = stats.filter(t => !even.has(t));
  const rows = trophies.map(inRow).sort((a, b) => b.length - a.length)[0] || [];
  add(
    "number-tiles",
    rows.length < 3 && trophies.length > 3 ? 1 : trophies.length >= 9 ? 0.5 : 0,
    trophies.map(show),
    `${trophies.length} big numbers each parked over a small label`,
    "one big number only when it is the answer; put the rest in a sentence or a table"
  );

  add(
    "stat-strip",
    rows.length >= 3 ? (kind === "app" ? 0.5 : 1.5) : 0,
    rows.map(show),
    "row of big numbers over small labels",
    "put each number in the sentence, chart or table that explains it"
  );

  const zero = words1.filter(t =>
    /^(0\d|№\s?\d+|(step|phase|part|section)\s0?\d+|(I|II|III|IV|V|VI|VII|VIII|IX|X)\.?)$/i.test(t.text) && t.chars < 12
  );
  add(
    "index-numerals",
    new Set(zero.map(t => t.text.toLowerCase())).size >= 3 ? 1 : 0,
    zero.map(show),
    "01 / 02 / 03 markers",
    "number only what is done in order, with plain figures"
  );

  // A dot between two numbers or single letters multiplies them.
  const product = /(?<![\p{L}\d])(\d[\d.,]*|\p{L}|\([^()]*\))(\s*[·•∙]\s*(\d[\d.,]*|\p{L}|\([^()]*\)))+(?![\p{L}\d])/gu;
  const dots = words1.filter(t => /\S\s*[·•∙]\s*\S/.test(t.text.replace(product, "")) && t.chars < 140),
    slashes = words1.filter(t => /\S\s[|/]\s\S/.test(t.text) && t.chars < 90 && !t.svg);
  add(
    "dot-strings",
    dots.length >= 4 ? 1 : dots.length + slashes.length >= 2 ? 0.5 : 0,
    [...dots, ...slashes].map(show),
    "facts strung together with middle dots",
    "a sentence, or separate lines each with its own place"
  );

  const dashes = words1.filter(t => /\S\s[—–]\s\S/.test(t.text) && t.chars < 80);
  add(
    "dash-labels",
    dashes.length >= 3 ? 1 : dashes.length === 2 ? 0.5 : 0,
    dashes.map(show),
    "“Label — fragment” phrasing",
    "a colon or a full sentence"
  );

  const acts = view.controls.filter(c => /^(a|button)$/.test(c.tag) && c.name.length > 1),
    pointed = acts.filter(c => c.arrow),
    typed = words1.filter(t => !t.link && !t.button && t.chars < 40 && /\s?[→↗➔➜⟶›»]\s*$/.test(t.text));
  add(
    "arrows",
    pointed.length >= 2 && pointed.length > acts.length * 0.25 ? 1.5
      : pointed.length + typed.length >= 3 ? 1
      : pointed.length + typed.length === 2 ? 0.5
      : 0,
    [...pointed.map(c => `“${cut(c.name)}” (${c.at})`), ...typed.map(show)],
    "arrows on the ends of links and labels",
    "words that say where the link goes"
  );

  const emoji = words1.filter(t => EMOJI.test(t.text));
  add(
    "emoji",
    emoji.length >= 2 ? 2 : emoji.length ? 0.5 : 0,
    emoji.map(show),
    "emoji as icons",
    "none, or a drawing in the design’s own line"
  );

  const dotsLive = B.filter(b =>
    (b.w >= 4 && b.w <= 13 * u && Math.abs(b.w - b.h) < 2 && b.radius >= b.w * 0.45 && b.fill && !b.chars)
  );
  const pseudoDot = B.filter(b =>
    b.pseudo.some(p => p.w >= 4 && p.w <= 13 && Math.abs(p.w - p.h) < 2 && p.radius >= p.w * 0.4 && p.bg)
  );
  const beside = [
    ...dotsLive.filter(b =>
      T.some(t =>
        Math.abs(t.y + t.h / 2 - (b.y + b.h / 2)) < 8 * u && t.x - (b.x + b.w) < 16 * u && t.x > b.x && t.chars < 40
      )
    ),
    ...pseudoDot.filter(b => b.chars > 0 && b.chars < 40 && !/^li/.test(b.tag))
  ];
  add(
    "status-dots",
    beside.some(b => b.moving || b.pseudo.some(p => p.moving)) ? 1.5
      : beside.length >= 2 ? 0.5
      : 0,
    beside.map(b => b.at),
    "little coloured dots beside labels",
    "say the state in words"
  );

  const lights = dotsLive.filter(a =>
    dotsLive.filter(b => Math.abs(b.y - a.y) < 2 && Math.abs(b.w - a.w) < 1 && Math.abs(b.x - a.x) < 60).length === 3 &&
    a.w < 16
  );
  add(
    "window-chrome",
    lights.length >= 3 && new Set(lights.map(b => Math.round(oklch(b.fill).h / 40))).size >= 3 ? 1.5 : 0,
    lights.map(b => b.at),
    "fake window with traffic lights",
    "show the thing itself"
  );

  // First screen: label, headline, grey line, buttons, boxes.
  if (!framed) {
    const fold = view.vh,
      hero = words1.filter(t => t.y < fold * 0.75).sort((a, b) => b.size - a.size)[0];
    if (hero && hero.size >= body * 1.9) {
      const above =
        eyebrows.some(e => e.t.y < hero.y && hero.y - e.t.y < 120) ||
        pills.some(p => p.y < hero.y && hero.y - p.y < 120);
      const sub = words1.find(t =>
        t.y > hero.y &&
        t.y - (hero.y + hero.h) < 90 &&
        t.chars > 40 &&
        t.size < hero.size * 0.6 &&
        overlapX(t, hero) > 0
      );
      const faded = sub && contrast(sub.color, sub.bg) < contrast(hero.color, hero.bg) * 0.75;
      const buttons = B.filter(b =>
        b.control &&
        b.y > hero.y &&
        b.y < fold * 1.1 &&
        b.h > 28 &&
        b.h < 80 &&
        b.chars > 2 &&
        b.chars < 40 &&
        b.y - (hero.y + hero.h) < 420
      );
      const pair = buttons.some(a =>
        buttons.some(b => b !== a && Math.abs(a.y - b.y) < 6 && Math.abs(a.x - b.x) < 420)
      );
      const below = groups.some(gp => gp[0].y < fold * 1.6) || rows.length >= 3;
      const parts = [
        above && "label",
        "headline",
        faded && "grey line",
        pair && "two buttons",
        below && "row of boxes"
      ].filter(Boolean);
      add(
        "stock-opening",
        parts.length >= 4 ? 2 : parts.length === 3 && (pair || above) ? 1 : 0,
        [parts.join(" → ")],
        "the stock opening",
        "open with the thing itself: the data, the drawing, the first question, the tool already running"
      );

      const solo =
        buttons.length === 1 &&
        words(hero.text) <= 5 &&
        hero.size >= 64 &&
        words1.filter(t => t.y < fold && t.chars > 1).length <= 7;
      if (solo && parts.length < 3)
        add(
          "stock-opening",
          1,
          [`${show(hero)}, one line, one button, and nothing else`],
          "a name, a line and a button: any product could open this way",
          "open with the thing itself: the data, the drawing, the first question, the tool already running"
        );

      const heavy = fontClass(hero.family) === "sans" && hero.weight >= 650 && hero.size >= 40,
        field = view.fold?.[0],
        G1 = field && oklch(field.rgb);
      if (heavy && field && field.share >= 0.55 && G1.C >= 0.06 && G1.L > 0.28)
        add(
          "flat-field",
          view.dealtGround ? 0 : 1.5,
          [`${hex(field.rgb)} over ${Math.round(field.share * 100)}% of the first screen, under ${show(hero)}`],
          "one flat bold colour with a heavy sans headline: the newest default",
          "a ground that comes from the subject and still has a job further down, or white; and a headline whose letters were chosen"
        );

      const picture = [...view.shapes.filter(s => !s.hidden || s.parts > 6), ...B.filter(b => b.bgImage)].find(s =>
        s.y < fold * 0.8 && s.x > view.vw * 0.45 && s.w > view.vw * 0.22 && s.h > fold * 0.28
      );
      if (picture && hero.x + hero.w < view.vw * 0.58 && hero.align !== "center" && picture.y < hero.y + hero.h + 60)
        add(
          "text-left-picture-right",
          0.5,
          [`${show(hero)} beside ${picture.at}`],
          "words on the left, picture on the right",
          "let the picture take the full width, or put the headline across it, or open with the working thing itself"
        );

      if (pair && hero.align === "center")
        add(
          "centred-hero",
          1,
          [show(hero)],
          "centred headline with two buttons",
          "one action, placed where the reader’s eye already is"
        );
    }
  }

  // Scenes put together from circles and rectangles. Bar charts are rectangles too, so those that share an edge do not count.
  const toys = view.shapes.filter(s =>
    s.kind === "svg" &&
    s.w * s.h > (framed ? view.vw * view.sh / Math.max(1, view.frames || 1) : view.vw * view.vh) * 0.07 &&
    s.parts >= 7 &&
    s.parts <= 260 &&
    s.plain / s.parts >= 0.5 &&
    s.fills >= 3 &&
    s.drawn < 2600 &&
    s.bars < 0.55 &&
    s.words < 5
  );
  add(
    "toy-scene",
    toys.length ? 1 : 0,
    toys.map(s => `${s.at}: ${s.parts} parts, ${s.plain} of them plain rectangles and circles`),
    "picture assembled from circles and rectangles",
    "draw it from the subject’s real structure: plot it, trace its true outline, cut it open and label it, or let the type or the data be the picture"
  );

  const nested = B.filter(b => b.radius >= 8 * u && b.fill && !b.control && b.w > 90 * u && b.h > 50 * u)
    .filter((b, _, all) => all.some(c => c !== b && c.w > b.w + 8 && c.h > b.h + 8 && inside(b, c, 0)));
  add(
    "card-in-card",
    nested.length >= 2 ? 1 : nested.length ? 0.5 : 0,
    nested.map(b => b.at),
    "rounded boxes inside rounded boxes",
    "one level of box at most; group the rest with space"
  );

  const STOCK = [
    /\b(elevate|unlock|unleash|supercharge|empower|streamline|revolutioni[sz]e|reimagine|transform)\b[^.!?\n]{0,30}\b(your|the way|how you)\b/i,
    /\b(seamless(ly)?|effortless(ly)?|next-gen(eration)?|world-class|cutting-edge|game-chang\w+)\b/i,
    /^(get started( (free|today|now|for free))?|learn more|click here|see how it works|book a demo|try (it )?(free|now)|start (for free|your free trial))$/i,
    /\b(trusted|loved|used|chosen) by (over |more than )?[\d,.]+[km]?\+?/i,
    /[+\-\u2212]\s?\d+(\.\d+)?%\s+(from|vs\.?|since) (last|previous) (month|week|year|quarter)/i,
    /^(good (morning|afternoon|evening)|welcome back),?\s+\p{Lu}[\p{L}'’-]+[!.]?$/iu,
    /^(oops|uh[- ]oh|something went wrong)\b/i,
    /^(agenda|overview|introduction|thank you!?|thanks!?|questions\??|q\s?&\s?a|our mission|key takeaways?|conclusion|the (problem|solution|challenge|opportunity))$/i,
    /\b[A-Za-z]+(er|ly|est),\s+[a-z]+(er|ly|est),\s+(and\s+)?[a-z]+(er|ly|est)[.!]/
  ];
  const said = words1.filter(t => t.chars < 160 && STOCK.some(r => r.test(t.text.replace(/\s*[→↗]\s*$/, ""))));
  add(
    "stock-words",
    said.length >= 3 ? 1 : said.length ? 0.5 : 0,
    said.map(show),
    "phrases that could sit on anything",
    "say what this does, with its own nouns and numbers"
  );

  const rise = view.motion.filter(m => m.fadeUp);
  add(
    "fade-up",
    rise.length >= 3 || view.facts.revealOnScroll ? 1 : 0,
    rise.map(m => m.at).concat(view.facts.revealOnScroll ? ["revealed by IntersectionObserver"] : []),
    "everything fades and slides in",
    "no entrance; move something only when it shows a change or answers a touch"
  );

  if (!framed || kind === "slides") {
    const heads = words1.filter(t => (t.heading || t.size >= body * 1.5) && t.chars > 8 && t.chars < 140);
    const pose = heads.filter(t =>
      /,\s+not\s+\p{L}/iu.test(t.text) ||
      /\b(isn|aren|doesn|don|wasn)['’]?t\b[^.]{2,60}[.;,—-]\s*(it|they|we|you|this)\b/i.test(t.text) ||
      /^(no|zero|less|fewer)\b[^.]{2,40}[.,]\s*(no|zero|just|only|more)\b/i.test(t.text) ||
      /^[^.!?]{4,44}[.!?]\s+[^.!?]{3,44}[.!?]$/.test(t.text) ||
      /\bnot just\b/i.test(t.text)
    );
    add(
      "poster-copy",
      pose.length >= 2 ? 1 : pose.length ? 0.5 : 0,
      pose.map(show),
      "headline posed as a slogan (“X, not Y”, two clipped sentences)",
      "say the fact or name the thing"
    );
  }

  const hair = B.filter(b =>
    (b.h <= 2 && b.w > 160 * u && b.fill) ||
    (b.w > 160 * u &&
      !b.fill &&
      !b.cell &&
      (b.widths[0] > 0 || b.widths[2] > 0) &&
      Math.max(...b.widths) <= 1.5 &&
      b.widths[1] === 0 &&
      b.widths[3] === 0)
  );
  if (hair.length / pages >= 8 && serifHead && rounded.length < 3)
    add(
      "broadsheet",
      1,
      [`${hair.length} hairlines with serif headings`],
      "hairline-ruled newspaper look",
      "separate by space; keep rules for tables"
    );

  // Several small pictures and none that leads: icons beside rows of text. Many small ones are marks being counted.
  if (kind !== "app") {
    const screen = framed ? view.pages?.[0] || { w: view.vw, h: view.sh / pages } : { w: view.vw, h: view.vh },
      share = s => s.w * s.h / (screen.w * screen.h),
      drawn = view.shapes.filter(s => (s.kind !== "svg" || s.parts >= 3) && Math.min(s.w, s.h) > 26 * u),
      small = drawn.filter(s => share(s) < 0.08);
    if (small.length >= 4 && small.length <= 12 * pages && !drawn.some(s => share(s) >= 0.12))
      add(
        "small-pictures",
        1,
        small.map(s => `${Math.round(100 * share(s))}% of the ${framed ? "page" : "screen"}: ${s.at}`),
        "several small pictures and none that leads",
        "make the one that matters a quarter of the view or more, in a place of its own, and drop or join the rest"
      );
  }

  // Is there anything to remember it by: a drawing, very large type, a field of colour?
  const colourField = (colours || [])
    .slice(1)
    .filter(c => Math.abs(c.L - ground.L) > 0.05 || c.C > 0.05)
    .reduce((n, c) => n + (c.share > 0.02 ? c.share : 0), 0);
  const art = view.shapes.filter(s =>
    !s.hidden &&
    ((s.kind === "svg" && s.parts >= 4 && s.w * s.h > 24000 * u * u) || (s.kind !== "svg" && s.w * s.h > 20000 * u * u))
  );
  const big = T.some(t => t.size >= (framed ? 60 * u : 72));
  if (kind !== "app" && kind !== "print" && !art.length && !big && colourField < 0.1 && ground.C < 0.05)
    add(
      "no-idea",
      0.5,
      ["only text and lines on a neutral ground"],
      "nothing on it belongs to this subject",
      "give it one thing people would describe afterwards: a drawing, a working model, a field of colour, type at real size"
    );
  return out;
}

// ---------- 2. Is it well made? ----------
export function craft(view, { kind, u, pixels, fonts, narrow = false, problems = [] }) {
  const T = view.texts.filter(t => !t.math),
    out = [];
  const framed = kind === "slides" || kind === "print";

  const add = (level, id, hits, what, fix) => {
    if (hits.length) out.push({ level, id, count: hits.length, hits, what, fix });
  };

  const show = t => `“${cut(t.text, 38)}” (${t.at})`;
  const pt = px => framed ? px / u : px;

  // Only what can be seen counts: of a line, the part that shows through the boxes around it.
  const part = (t, r) => {
    if (!t.window) return r;
    const { x, y, w, h } = t.window,
      [left, top] = [Math.max(r.x, x), Math.max(r.y, y)];
    return { x: left, y: top, w: Math.min(r.x + r.w, x + w) - left, h: Math.min(r.y + r.h, y + h) - top };
  };

  // Words that were not there after the page was scrolled through. A few are no matter, and what waits for a press is there
  // when somebody has pressed. Without the larger part of its words a page is broken.
  const { shown = 0, never = [], passing = [], by } = view.missing || {},
    letters = list => list.reduce((n, p) => n + p.letters, 0),
    written = shown + letters(never) + letters(passing),
    much = list => by !== "a press" && letters(list) > 40 && (by === "scrolling" || letters(list) > Math.min(200, written / 10)),
    lost = by === "scrolling" && letters(never) > written / 2,
    some = list => `${show(list[0])}${list.length > 1 ? ` and ${list.length - 1} more like it` : ""}`;
  add(
    "fail",
    "never-appears",
    lost ? never.map(p => `${show(p)}${p.h > view.vh ? `, ${p.h}px tall in a window of ${view.vh}px` : ""}`) : [],
    `most of the page never appears${view.vw < 500 ? " on a phone" : ""}`,
    "what should bring these words up never does. A part taller than the window is never wholly in it, so an IntersectionObserver needs threshold: 0 there. It is safer still to let the words show without any script"
  );

  // Say what was not looked at, so that finding nothing is never taken for a clean result. What has to be scrolled on a
  // phone has been seen in the wide view.
  const away = narrow ? [] : T.filter(t => t.scroller && t.scroller === t.offstage && !t.unseen).map(t => t.scroller),
    beside = T.find(t =>
      pixels && !t.unseen && !t.offstage && (t.x * pixels.scale >= pixels.img.w || t.y * pixels.scale >= pixels.img.h)
    ),
    read = view.texts.some(t => !t.unseen && !t.offstage),
    pictures = [
      ...view.shapes.filter(s => !s.broken && s.w > 1 && s.h > 1),
      ...view.boxes.filter(b => b.tag !== "body" || b.bgImage)
    ],
    skipped = view.skipped || [];
  add(
    "fail",
    "nothing-there",
    read || pictures.length || skipped.length ? [] : ["no words, shapes or pictures"],
    "nothing could be seen on this page",
    "open it and see: a script may have stopped, or the words may be see-through"
  );

  add(
    "warn",
    "unread",
    [
      ...skipped,
      ...(!read && pictures.length ? [`no words found, only ${pictures.slice(0, 2).map(p => p.at).join(", ")}`] : []),
      ...[...new Set(away)].map(box => `what is scrolled out of sight in ${box}`),
      ...(beside ? [`the contrast of the words outside the picture that is measured, like ${show(beside)}`] : []),
      ...(!lost && much(never) ? [`what never appears, however far one scrolls: ${some(never)}`] : []),
      ...(much(passing) ? [`what shows only while it is on the screen, and is missing in the pictures: ${some(passing)}`] : [])
    ],
    "part of it could not be checked",
    "look at it yourself: words in a picture, a frame or a web component are not read here, and what is out of sight is not measured"
  );

  // A printed sheet may be wider than the window it is looked at in.
  const room = Math.max(view.vw, ...(kind === "print" ? (view.pages || []).map(p => p.x + p.w) : []));
  if (view.sw > room + 2) {
    const wide = [...view.boxes, ...T, ...view.shapes]
      .filter(b => b.x + b.w > room + 2 && !b.fixed && !b.scroller && !b.offstage)
      .sort((a, b) => b.x + b.w - (a.x + a.w));
    add(
      "fail",
      "sideways-scroll",
      [`${Math.round(view.sw - room)}px too wide at ${Math.round(room)}px: ${wide.slice(0, 2).map(b => b.at).join(", ") || "unknown element"}`],
      "page scrolls sideways",
      "let it wrap, shrink, or scroll inside its own container"
    );
  }

  add(
    "fail",
    "clipped-text",
    // The line boxes of a formula are far taller than its signs, so only its sides count. Nobody turns the cards of a
    // track on a slide or a sheet.
    view.texts
      .filter(t => t.clip && (framed || !t.clip.meant) && t.chars > 1 && !t.hiddenFromReaders && (!t.math || t.clip.dx > 3))
      .map(t => `${show(t)} cut by ${t.clip.by} (${t.clip.dx || t.clip.dy}px)`),
    "text cut off by its container",
    "give the container room, or cut words"
  );

  if (framed)
    add(
      "fail",
      "scrolling-text",
      T.filter(t => t.scroller).map(show),
      "text hidden in a scrolling box",
      "it cannot scroll here: make it fit"
    );

  add("warn", "truncated", T.filter(t => t.ellipsis).map(show), "text ending in …", "make room for the whole phrase");

  // Text on text. See-through words may lie over a drawn title so that it can be searched and copied; nobody sees them.
  const seen = T.filter(t => !t.unseen),
    onStage = seen.filter(t => !t.offstage),
    live = onStage.filter(t =>
      !t.covered && !t.hiddenFromReaders && t.opacity > 0.25 && !t.fixed && !t.rotated && !t.vertical && !t.letters
    ),
    // From the top of the tallest letter of a line to the foot of the deepest.
    inked = (t, l) => {
      const [top, foot] = l.ink || t.ink || [0.12, 0.92];
      return part(t, { x: l.x, y: l.y + l.h * top, w: l.w, h: l.h * (foot - top) });
    },
    hits = [],
    ENOUGH = 60; // nobody mends that many one by one
  for (let i = 0; i < live.length && hits.length < ENOUGH; i++)
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i],
        b = live[j];
      if (a.x > b.x + b.w || b.x > a.x + a.w || a.y > b.y + b.h || b.y > a.y + a.h) continue;
      if (a.within?.includes(b.id) || b.within?.includes(a.id)) continue; // a small box set inside a sentence
      let bad = false;
      for (const l of a.lines) {
        for (const m of b.lines) {
          const [p, q] = [inked(a, l), inked(b, m)],
            h = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
          if (overlapX(p, q) > 3 && h > Math.min(a.size, b.size) * 0.2) {
            bad = true;
            break;
          }
        }
        if (bad) break;
      }

      if (bad) {
        hits.push(`${show(a)} and ${show(b)}`);
        if (hits.length >= ENOUGH) break;
      }
    }

  // A formula that runs into its neighbour on the same line. Above and below, its line boxes are no guide.
  const middle = t => t.y + t.h / 2;
  const formulas = view.texts.filter(t => t.math && !t.offstage);
  for (const f of formulas.filter(t => !t.covered && !t.hiddenFromReaders && !t.fixed && !t.rotated)) {
    const beside = [...live, ...formulas.filter(t => t.id > f.id)].find(t =>
      t !== f &&
      !f.within?.includes(t.id) &&
      overlapX(f, t) > 3 &&
      (t.lines.length > 1 ? middle(f) > t.y && middle(f) < t.y + t.h : Math.abs(middle(f) - middle(t)) < 0.5 * Math.min(f.size, t.size))
    );
    if (beside && hits.length < ENOUGH) hits.push(`${show(f)} and ${show(beside)}`);
  }

  // Words set at an angle or letter by letter on a curve, against each other and against the level ones near them.
  const pieces = t => {
    if (t.letters || t.corners) return t.letters || [t.corners];
    const { x, y, w, h } = inked(t, t.lines[0]);
    return [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]];
  };
  const sides = q => [0, 1].map(i => {
    const [x, y] = [q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]],
      long = Math.hypot(x, y) || 1;
    return [x / long, y / long];
  });
  const into = (p, q) => Math.min(...[...sides(p), ...sides(q)].map(([x, y]) => {
    const [a, b] = [p, q].map(s => s.map(c => c[0] * x + c[1] * y));
    return Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b));
  }));
  const tilted = onStage
      .filter(t => (t.corners || t.letters) && !t.covered && !t.hiddenFromReaders && t.opacity > 0.25 && !t.fixed)
      .slice(0, 150),
    near = live.filter(t => t.lines.length === 1);
  for (const t of tilted)
    for (const o of [...tilted.filter(o => o.id > t.id), ...near]) {
      if (hits.length >= ENOUGH || o.text === t.text) continue;
      const deep = Math.min(t.size, o.size) * 0.2;
      if (pieces(t).some(p => pieces(o).some(q => into(p, q) > deep))) hits.push(`${show(t)} and ${show(o)}`);
    }

  add("fail", "overlapping-text", hits, "text printed over other text", "separate them");
  add(
    "warn",
    "covered-text",
    onStage.filter(t => ((t.covered && !view.pressed) || t.drawnOver) && !t.hiddenFromReaders).map(show),
    "words hidden under something solid",
    "right for the lower cards of a pile, behind an open menu, or for real words behind a picture of their lettering; otherwise move one of the two"
  );
  add(
    "fail",
    "hidden-text",
    seen.filter(t => t.hidden && !t.hiddenFromReaders).map(t => `${show(t)} under ${t.hidden}`),
    "words that never come out from under something that stays on the screen, however far one scrolls",
    "give the page as much room there as that thing is tall (padding at the top under a bar, at the foot above one)"
  );

  // Contrast against what is really behind the words. At most eight lines are judged together, so that a ground that
  // changes further down counts as much as one that changes at the top.
  const poor = [],
    eights = lines => {
      const n = Math.ceil(lines.length / 8);
      return Array.from({ length: n }, (_, i) => lines.slice(lines.length * i / n, lines.length * (i + 1) / n));
    };
  for (const t of [...onStage, ...(view.fields || []).filter(f => !f.unseen && !f.offstage)]) {
    if (t.hiddenFromReaders || t.covered || (t.chars < 2 && !t.field) || t.clipText || t.disabled || t.waits) continue;

    // Each stretch of words against what is behind that stretch: a highlighted phrase has its own ink and its own ground,
    // and one in a box of its own leaves a gap in the sentence around it.
    const apart = t.runs?.length > 1 && !t.rotated && !t.vertical,
      mixed = apart && new Set(t.runs.map(r => String(r.color))).size > 1,
      parts = mixed
        ? t.runs
            .filter(r => r.text.length > 1 && r.at?.length && !r.clipText && r.color[3] >= 0.05)
            .map(r => ({ color: r.color, lines: r.at, size: r.size, weight: r.weight, text: r.text }))
        : [{ color: t.color, lines: apart ? t.runs.flatMap(r => r.at) : t.lines, size: t.size, weight: t.weight }];
    let worst = null;
    for (const p of parts.flatMap(p => eights(p.lines).map(lines => ({ ...p, lines })))) {
      let ratio = Infinity;
      if (pixels) {
        const k = pixels.scale,
          slant = t.rotated && !t.vertical,
          behind = [],
          within = (r, x, y) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h,
          look = (px, py) => {
            if (t.under?.some(r => within(r, px, py)) || (t.window && !within(t.window, px, py))) return;
            const [x, y] = [px * k, py * k];
            if (x < pixels.img.w && y < pixels.img.h && x >= 0 && y >= 0) behind.push(pixels.img.at(x, y));
          };

        // The box around slanted words is mostly not behind them, so only its middle counts. On a curve the middle of
        // each letter and two of its corners do.
        if (t.letters)
          for (const q of t.letters) for (const [a, b] of [[0, 2], [0, 0], [2, 2]])
            look((q[a][0] + q[b][0]) / 2, (q[a][1] + q[b][1]) / 2);
        else if (slant)
          for (let i = -2; i <= 2; i++)
            for (let j = -2; j <= 2; j++)
              look(t.x + t.w / 2 + i * t.size * 0.12, t.y + t.h / 2 + j * t.size * 0.12);
        else
          for (const line of p.lines.filter(l => part(t, l).h > 0)) {
            const { x, w } = part(t, line);
            for (let i = 0; i < 9; i++)
              for (const fy of [0.3, 0.55, 0.8])
                look(x + w * (0.04 + 0.92 * i / 8), line.y + line.h * fy);
          }

        const alpha = p.color[3] * t.opacity,
          rs = behind
            .map(bg => contrast([0, 1, 2].map(i => p.color[i] * alpha + bg[i] * (1 - alpha)), bg))
            .sort((a, b) => a - b);

        // Near the lowest contrast but not the very lowest, so that a few odd pixels do not decide.
        if (rs.length) ratio = rs[Math.floor(rs.length * 0.12)];
      } else ratio = contrast(p.color, t.bg);

      const large = pt(p.size) >= (framed ? 18 : 24) || (pt(p.size) >= (framed ? 14 : 18.66) && p.weight >= 700),
        short = ratio - (large ? 3 : 4.5);
      if (!worst || short < worst.short)
        worst = { t: p.text ? { ...t, text: p.text, color: p.color } : t, ratio, large, short };
    }
    if (worst && worst.short < -0.05) poor.push(worst);
  }

  poor.sort((a, b) => a.ratio - b.ratio);
  add(
    "fail",
    "low-contrast",
    poor.map(p => `${p.ratio.toFixed(1)}:1 ${show(p.t)} ${hex(p.t.color)}`),
    "text too faint to read",
    "darken or lighten it to 4.5:1 (3:1 for large type)" +
      (poor.some(p => p.t.field) ? "; a field takes the colour of the page only when told: input, textarea, select { color: inherit }" : "")
  );

  // A line, an edge or part of a picture that runs through small words. A marker behind them is too pale to count.
  const crossed = [];
  if (pixels)
    for (const t of onStage) {
      if (t.hiddenFromReaders || t.covered || t.under || t.clipText || t.rotated || t.vertical || t.math || t.letters)
        continue;
      if (t.chars < 2 || t.size > 30 * u || t.lines.length > 6 || t.runs?.some(r => r.hl)) continue;
      const k = pixels.scale,
        [top, bottom] = t.ink || [0.12, 0.92],
        ground = [];
      for (const l of t.bits || t.lines) {
        const r = part(t, { x: l.x, y: l.y + l.h * (top + 0.12), w: l.w, h: l.h * (bottom - top - 0.24) });
        for (let y = Math.ceil(r.y * k); y < (r.y + r.h) * k; y++)
          for (let x = Math.ceil(r.x * k); x < (r.x + r.w) * k - 1; x++)
            if (x >= 0 && y >= 0 && x < pixels.img.w && y < pixels.img.h) ground.push(pixels.img.at(x, y));
      }
      if (ground.length < 24 || ground.length > 60_000) continue;
      const bins = new Map();
      for (const c of ground) {
        const key = (c[0] >> 4 << 8) | (c[1] >> 4 << 4) | (c[2] >> 4);
        bins.set(key, [(bins.get(key)?.[0] || 0) + 1, c]);
      }
      const main = [...bins.values()].sort((a, b) => b[0] - a[0])[0][1],
        off = ground.filter(c => contrast(c, main) > 1.6).length;
      if (off >= 5 && off / ground.length > 0.012) crossed.push({ t, share: off / ground.length });
    }
  add(
    "warn",
    "crossed-words",
    crossed.map(c => `${show(c.t)} (${Math.max(1, Math.round(c.share * 100))}% of its ground)`),
    "something runs through or cuts across small words",
    "move the words or the line, or clear the ground around the words; fine when it is meant to strike them out"
  );

  add(
    "warn",
    "clipped-drawing",
    view.shapes.filter(s => s.cut).map(s => `${s.at}: ${s.cut.what} cut by ${s.cut.px}px at the ${s.cut.side}`),
    "drawing shaved off by its own frame",
    "set overflow:visible on the svg, or make its viewBox larger than the outlines by half a line"
  );

  // Size and measure.
  const floor = kind === "slides" ? 12 : kind === "print" ? 8.5 : 12,
    comfy = kind === "slides" ? 14 : kind === "print" ? 9 : 14;
  const tiny = seen.filter(t =>
      t.chars > 1 && pt(t.size) < floor - 0.2 && !t.hiddenFromReaders && !/^(sup|sub)$/.test(t.tag)
    ),
    small = seen.filter(t => t.chars > 60 && !t.svg && pt(t.size) < comfy - 0.2 && pt(t.size) >= floor - 0.2);
  const unit = framed ? "pt" : "px";
  add(
    "fail",
    "tiny-text",
    tiny.sort((a, b) => a.size - b.size).map(t => `${pt(t.size).toFixed(1)}${unit} ${show(t)}`),
    `text under ${floor}${unit}`,
    `make it ${comfy}${unit} or cut it`
  );

  add(
    "warn",
    "small-text",
    small.map(t => `${pt(t.size).toFixed(1)}${unit} ${show(t)}`),
    `running text under ${comfy}${unit}`,
    "cut words before shrinking type"
  );

  // cpl: characters to a line. The last line counts for as much of a line as it fills.
  const measured = T.filter(t => t.lines.length >= 3 && !t.svg && !t.code && t.chars > 120)
    .map(t => ({ t, cpl: t.chars / (t.lines.length - 1 + t.lines.at(-1).w / t.w) }));
  if (!narrow)
    add(
      "warn",
      "long-lines",
      measured
        .filter(m => m.cpl > (kind === "print" ? 100 : 88))
        .map(m => `${Math.round(m.cpl)} characters a line ${show(m.t)}`),
      "lines too long to follow",
      "narrow the column to 45–80 characters"
    );

  add(
    "warn",
    "tight-leading",
    T.filter(t => t.lines.length >= 3 && t.chars > 120 && t.lh && t.lh < 1.22 && !t.svg).map(t => `${t.lh} ${show(t)}`),
    "running text set too tight",
    "line height 1.35 to 1.6 for paragraphs"
  );

  add(
    "warn",
    "centred-paragraph",
    T.filter(t => t.align === "center" && t.lines.length >= 4 && t.chars > 160 && !t.svg).map(show),
    "long centred paragraph",
    "align it left"
  );

  const sizes = [...new Set(T.filter(t => !t.svg && !t.code).map(t => Math.round(t.size * 2) / 2))]
    .sort((a, b) => a - b);
  add(
    "warn",
    "too-many-sizes",
    sizes.length > (kind === "app" ? 9 : 8) ? [sizes.join(", ")] : [],
    `${sizes.length} type sizes`,
    "keep four to six with clear jumps between them"
  );

  // What is seen first from arm's length: size counts, and so does weight.
  const lines = n => T.filter(t => t.chars > n && !t.svg && !t.code),
    running = lines(60).length >= 4 ? lines(60) : lines(20).length >= 12 ? lines(20) : [],
    textSize = median(running.map(t => t.size)),
    textWeight = median(running.map(t => t.weight || 400)),
    loud = t => (t.size / textSize) * (1 + Math.max(0, (t.weight || 400) - textWeight) / 1000),
    first = T.filter(t => t.chars > 1 && !t.hiddenFromReaders).sort((a, b) => loud(b) - loud(a))[0],
    enough = kind === "app" || narrow ? 3 : 4;
  add(
    "warn",
    "quiet-title",
    running.length && loud(first) < enough ? [`the loudest thing there is ${show(first)}, ${loud(first).toFixed(1)} times the text`] : [],
    "nothing stands out from arm’s length",
    `make the title${kind === "app" ? " or the answer" : ""} at least ${enough} times as loud as the text (its size, and a little for its weight), headings half as large again and heavy, and what the reader looks for as loud as a heading`
  );

  // On a phone a long one has to break somewhere.
  if (!narrow)
    add(
      "warn",
      "broken-formula",
      T.flatMap(t => (t.broken || []).map(b => `“${b}” (${t.at})`)),
      "a formula goes on in the next line",
      "one step of a working to a line, as it would be written down, and a short formula kept whole (white-space: nowrap)"
    );

  const heads = T.filter(t => t.heading && t.lines.length >= 2 && !t.svg),
    lonely = heads.filter(t => {
      const l = t.lines.at(-1);
      return l.w < Math.max(...t.lines.map(q => q.w)) * 0.22 && l.w < t.size * 3.4;
    });
  add(
    "warn",
    "stranded-word",
    lonely.map(show),
    "one short word alone on a heading’s last line",
    "text-wrap: balance, or reword"
  );

  // What stands under a heading may be a picture, a table or a panel, not only text.
  const flow = T.filter(t => !t.svg && !t.cell && !t.rotated && !t.fixed && !t.hiddenFromReaders && !t.offstage),
    things = [
      ...view.texts.filter(t => (t.svg || t.cell || t.math) && !t.offstage),
      ...view.shapes,
      ...view.boxes.filter(b => b.fill || b.bgImage || Math.max(...b.widths) > 0)
    ],
    // Measured from letter to letter, because some faces have line boxes much taller than their letters.
    top = t => t.lines ? t.lines[0].y + t.lines[0].h * (t.ink || [0.12, 0.92])[0] : t.y,
    foot = t => {
      if (!t.lines) return t.y + t.h;
      const end = t.lines.at(-1).y + t.lines.at(-1).h * (t.ink || [0.12, 0.92])[1];
      return t.window ? Math.min(end, t.window.y + t.window.h) : end;
    },
    adrift = [];
  for (const h of flow.filter(t => t.heading && t.heading !== "h1" && t.lines.length < 4)) {
    const col = flow.filter(t => t !== h && overlapX(t, h) > Math.min(t.w, h.w) * 0.5),
      up = col.filter(t => foot(t) <= top(h) + 2).sort((a, b) => foot(b) - foot(a))[0],
      down = col.filter(t => top(t) >= foot(h) - 2).sort((a, b) => top(a) - top(b))[0];
    if (!up || !down || up.heading) continue;
    const over = top(h) - foot(up),
      // a formula or a drawing in the middle of the column stands under the heading too
      belongs = s => overlapX(s, h) > 0 || (s.x >= down.x - 2 && s.x + s.w <= down.x + down.w + 2),
      under = Math.min(...[down, ...things.filter(s => top(s) >= foot(h) - 2 && belongs(s))].map(top)) - foot(h);
    if (under > 6 * u && over < under * 0.95 && over < 60 * u)
      adrift.push(`${Math.round(over / u)} above, ${Math.round(under / u)} below ${show(h)}`);
  }

  add(
    "warn",
    "heading-adrift",
    adrift,
    "heading sits closer to the text above than to its own",
    "at least twice as much space above a heading as below it"
  );

  const straight = T.filter(t =>
    !t.code &&
    fontClass(t.family) !== "mono" &&
    (/\p{L}'\p{L}|\p{L}'(\s|$)|(^|\s)'\p{L}/u.test(t.text) || /(^|[\s(])"\S|\S"([\s).,;:!?]|$)/.test(t.text)) &&
    !/\d['"]/.test(t.text)
  );
  add("fail", "straight-quotes", straight.map(show), "typewriter quotes and apostrophes", "use ’ ‘ “ ”");
  add(
    "warn",
    "low-figures",
    T.filter(t => t.lowFigures && !t.code && !t.smallCaps).map(show),
    "figures that stand as low as small letters, so $500 reads like $5oo",
    "font-variant-numeric: lining-nums. If nothing changes, the face has none: set the figures in another one"
  );
  add(
    "warn",
    "hyphen-minus",
    T.filter(t => !t.code && /(^|[\s(])-[$€£]?\d/.test(t.text)).map(show),
    "hyphen used as a minus sign",
    "use − (U+2212)"
  );

  // A room does not tilt its head. One letter or a unit on an axis is fine.
  if (kind === "slides")
    add(
      "warn",
      "steep-words",
      T.filter(t => t.slope > 30 && t.chars > 4 && !t.hiddenFromReaders).map(t => `${t.slope}° ${show(t)}`),
      "words that stand too steeply to read across a room",
      "set them level, beside their mark, with a line to it if needed"
    );

  const ph = T.filter(t => /lorem ipsum|\bTODO\b|\bTBD\b|\[your |\bplaceholder\b|\bx{3,}\b|[$£€]x+\b|\bxx+\s?%/i.test(t.text) && !t.code);
  add(
    "warn",
    "placeholder",
    ph.map(show),
    "placeholder left in",
    "write the real thing or tell the user it is missing"
  );

  add(
    "fail",
    "missing-font",
    fonts || [],
    "typeface did not load, so a fallback is showing",
    "fix the font link or name; check the weight exists"
  );

  add(
    "fail",
    "broken-image",
    view.shapes.filter(s => s.broken).map(s => s.at),
    "image did not load",
    "fix the path or draw it"
  );

  add(
    "warn",
    "stretched-image",
    view.shapes.filter(s => s.stretched).map(s => s.at),
    "image squashed out of proportion",
    "object-fit: cover or contain"
  );

  add(
    "fail",
    "errors",
    [...new Set(problems.map(p => p.text))].filter(p => !/favicon/i.test(p)),
    "errors while loading",
    "fix them"
  );

  // Edges that nearly line up.
  if (!narrow) {
    const blocks = [
      ...T.filter(t =>
        t.align !== "center" &&
        t.align !== "right" &&
        t.align !== "end" &&
        !t.svg &&
        !t.cell &&
        !t.button &&
        !t.rotated &&
        !t.offstage &&
        t.h > 8 &&
        t.chars > 3
      ),
      ...view.boxes.filter(b => b.w > 60 * u && b.h > 30 * u && !b.cell && !b.inline && !b.control)
    ];
    const xs = new Map();
    for (const b of blocks) {
      const k = Math.round(b.x);
      if (!xs.has(k)) xs.set(k, []);
      xs.get(k).push(b);
    }
    const keys = [...xs.keys()].sort((a, b) => a - b),
      near = [];
    for (let i = 1; i < keys.length; i++) {
      const d = keys[i] - keys[i - 1],
        left = xs.get(keys[i - 1]),
        right = xs.get(keys[i]);
      if (d < 2 * u || d > 5 * u || left.length < 2) continue;

      // Large letters have air of their own on the left, so they are hung out to look level with the text.
      const big = g => Math.max(...g.map(b => b.size || 0)),
        usual = g => Math.min(...g.map(b => b.size || Infinity));
      if (left.every(b => b.size) && big(left) > 3 * usual(right) && usual(left) > 2 * usual(right)) continue;
      near.push(`${d}px between ${left[0].at} and ${right[0].at}`);
    }
    add("warn", "almost-aligned", near, "left edges a few pixels apart", "share one edge exactly");

    // Headings of one kind side by side, most of them on one line and one a little lower, as when columns are centred.
    const kinds = new Map(),
      dropped = [];
    for (const t of T.filter(t => !t.svg && !t.cell && !t.rotated && !t.vertical && !t.fixed && !t.offstage && t.chars > 2)) {
      const k = [t.size.toFixed(1), t.weight, t.family, t.italic].join();
      if (!kinds.has(k)) kinds.set(k, []);
      kinds.get(k).push(t);
    }
    for (const group of kinds.values())
      for (const t of group) {
        const beside = group.filter(o =>
            o !== t && Math.abs(o.y - t.y) < t.size * 1.2 && (o.x + o.w <= t.x || t.x + t.w <= o.x)
          ),
          level = beside.filter(o => Math.abs(o.y - beside[0].y) <= u),
          off = level.length ? t.y - level[0].y : 0;
        if (level.length >= 2 && level.length === beside.length && Math.abs(off) > Math.max(2 * u, t.size * 0.08) && Math.abs(off) < t.size * 0.6)
          dropped.push(`${show(t)} is ${Math.abs(off / u).toFixed(0)}px ${off > 0 ? "lower" : "higher"} than ${show(level[0])}`);
      }
    add("warn", "dropped-one", dropped, "one of a row is not level with the others", "start them all on one line (align-items:start)");
  }

  // Words on a sign, a tile or a box of a drawing that poke out of it at the side.
  add(
    "warn",
    "spilling-label",
    onStage
      .filter(t => t.on && !t.covered && t.on.w > t.w * 0.55 && t.on.h < t.size * 4 && t.on.h > t.size * 0.7)
      .filter(t => Math.max(t.on.x - t.x, t.x + t.w - t.on.x - t.on.w) > Math.max(1.5 * u, t.size * 0.06))
      .map(t => `${show(t)} is ${Math.round(t.w / u)}px wide on a shape of ${Math.round(t.on.w / u)}px`),
    "words wider than what they are written on",
    "make the shape wider or the words smaller"
  );

  if (!framed) {
    if (narrow) {
      const small = view.controls.filter(c =>
        !c.inText && c.w > 0 && (c.h < 24 || c.w < 24) && !/^(checkbox|radio|range)$/.test(c.type || "")
      );
      add(
        "fail",
        "tiny-target",
        small.map(c => `${Math.round(c.w)}×${Math.round(c.h)} ${c.at}`),
        "control too small to tap",
        "at least 44px tall on a phone"
      );

      const snug = view.controls.filter(c =>
        !c.inText && c.h >= 24 && c.h < 40 && (c.tag === "button" || c.tag === "input" || c.tag === "select")
      );
      add(
        "warn",
        "small-target",
        snug.map(c => `${Math.round(c.h)}px ${c.at}`),
        "control under 40px tall on a phone",
        "44px is comfortable"
      );

      add(
        "warn",
        "zooming-input",
        view.controls
          .filter(c =>
            /^(input|select|textarea)$/.test(c.tag) &&
            c.size < 16 &&
            !/^(checkbox|radio|range|button|submit)$/.test(c.type || "")
          )
          .map(c => `${c.size}px ${c.at}`),
        "input under 16px makes phones zoom",
        "font-size: 16px"
      );
    } else {
      add(
        "fail",
        "nameless-control",
        view.controls.filter(c => !c.name && c.tag !== "input").map(c => c.at),
        "control with no name for screen readers",
        "aria-label or visible words"
      );

      if (view.controls.length && view.facts.killsFocus && !view.facts.focus)
        add(
          "fail",
          "no-focus",
          ["outline removed, nothing in its place"],
          "keyboard focus is invisible",
          "style :focus-visible"
        );

      if (view.facts.animates && !view.facts.reducedMotion && view.motion.length)
        add(
          "warn",
          "reduced-motion",
          [`${view.motion.length} animations, no prefers-reduced-motion rule`],
          "motion cannot be turned off",
          "@media (prefers-reduced-motion: reduce)"
        );

      if (!view.title) add("warn", "no-title", ["<title> is empty"], "page has no title", "name it");
      if (!view.viewport)
        add(
          "warn",
          "no-viewport",
          ["no viewport meta"],
          "phones will shrink the page",
          '<meta name="viewport" content="width=device-width, initial-scale=1">'
        );
    }
  }
  return out;
}

// ---------- 3. Have we made this before? ----------
// A coarse description of structure: what kinds of thing appear, in order, down the design.
export function skeleton(view, { u }) {
  const body =
    median(view.texts.filter(t => t.chars > 60).map(t => t.size)) || median(view.texts.map(t => t.size)) || 16;
  const bands = [];

  // H and h are headings, p and s long and short texts, g a picture, t a table cell, b a box.
  const items = [
    ...view.texts.filter(t => !t.hiddenFromReaders).map(t => ({
      y: t.y,
      x: t.x,
      k:
        t.svg ? "g"
        : t.cell ? "t"
        : t.size >= body * 2.2 ? "H"
        : t.size >= body * 1.25 ? "h"
        : t.chars > 90 ? "p"
        : "s"
    })),
    ...view.shapes.filter(s => s.w * s.h > 9000 * u * u).map(s => ({ y: s.y, x: s.x, k: "g" })),
    ...view.boxes
      .filter(b =>
        !b.inline &&
        !b.cell &&
        b.w > 90 * u &&
        b.h > 44 * u &&
        b.w < view.vw * 0.72 &&
        (b.fill || b.shadow || b.widths.filter(w => w > 0).length > 2)
      )
      .map(b => ({ y: b.y, x: b.x, k: "b" }))
  ].sort((a, b) => a.y - b.y);
  for (const it of items) {
    const last = bands.at(-1);
    if (last && it.y - last.y < 26 * u) last.k.push(it.k);
    else bands.push({ y: it.y, k: [it.k] });
  }

  // A short word for each band, such as “hp+”. The same word twice in a row counts once.
  const code = bands.slice(0, 40).map(b => {
    const n = {};
    for (const k of b.k) n[k] = (n[k] || 0) + 1;
    return Object.keys(n).sort().map(k => k + (n[k] > 2 ? "+" : n[k] > 1 ? "2" : "")).join("");
  });
  return code.filter((c, i) => c !== code[i - 1]);
}

// 1 is the same and 0 has nothing in common: how few changes turn one list into the other.
export function sameness(a, b) {
  const m = a.length,
    n = b.length;
  if (!m || !n) return 0;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[m][n] / Math.max(m, n);
}
