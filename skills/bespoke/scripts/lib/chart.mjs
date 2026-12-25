// Draws the charts of a PowerPoint file as SVG. Quick Look, which draws the rest of a slide on a Mac, leaves them out.
// One unit is one point. It covers columns, bars, lines, areas, pies, rings, points, bubbles and radars.

import { all, colourOf, fillOf, find, fromHsl, kid, kids, lineOf, num, on, parse, parts, toHsl, val } from "./ooxml.mjs";

const fill = f => `fill="${f.c}"${f.a < 1 ? ` fill-opacity="${+f.a.toFixed(3)}"` : ""}`,
  stroke = l =>
    l && l.c !== "none" && l.w
      ? ` stroke="${l.c}" stroke-width="${+l.w.toFixed(2)}"${l.a < 1 ? ` stroke-opacity="${+l.a.toFixed(3)}"` : ""}${l.dash ? ` stroke-dasharray="${l.dash.split(" ").map(d => +(d * l.w).toFixed(2)).join(" ")}"` : ""}`
      : "";

function lettersOf(n, base, theme) {
  const d = find(n, "defRPr") || find(n, "rPr"),
    turn = +(find(n, "bodyPr")?.attrs.rot ?? NaN) / 60000,
    face = kid(d, "latin")?.attrs.typeface;
  return {
    size: d?.attrs.sz ? d.attrs.sz / 100 : base.size,
    bold: d?.attrs.b ? /^(1|true)$/.test(d.attrs.b) : base.bold,
    slope: d?.attrs.i ? /^(1|true)$/.test(d.attrs.i) : base.slope,
    c: fillOf(d, theme)?.c ?? base.c,
    face: !face ? base.face : face.startsWith("+mj") ? theme.major : face.startsWith("+mn") ? theme.minor : face,
    turn: Number.isFinite(turn) && Math.abs(turn) <= 90 ? turn : 0
  };
}

const wordsIn = n => all(n, "p").map(p => all(p, "t").map(t => t.text).join("")).join("\n");

const safe = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"),
  r2 = v => +v.toFixed(2);

// About how wide words are, for keeping room free.
const wide = (t, size) =>
  [...String(t)].reduce((w, c) => w + (/[\d$£€+]/.test(c) ? 0.556 : /[mwMW%@&]/.test(c) ? 0.86 : /[A-Z]/.test(c) ? 0.68 : /[ .,:;'|iljtfr!()-]/.test(c) ? 0.3 : 0.54), 0) * size;

// Words, a line for each paragraph. y is the middle of them all.
const write = (x, y, t, s, anchor = "middle", turn = 0) =>
  String(t).split("\n").map((row, i, rows) => line(x, y + (i - (rows.length - 1) / 2) * s.size * 1.2, row, s, anchor, turn)).join("");

const line = (x, y, t, s, anchor, turn) =>
  `<text x="${r2(x)}" y="${r2(y + s.size * 0.35)}" text-anchor="${anchor}" font-family="'${safe(s.face).replace(/'/g, "")}', Arial, sans-serif" font-size="${s.size}"${s.bold ? ' font-weight="700"' : ""}${s.slope ? ' font-style="italic"' : ""} fill="${s.c}"${turn ? ` transform="rotate(${turn} ${r2(x)} ${r2(y)})"` : ""}>${safe(t)}</text>`;

// Numbers as the file wants them written

const monthNames = "January February March April May June July August September October November December".split(" ");

// A format in its parts. An empty one counts, because it says to write nothing. One with an @ is for words, not for numbers.
const partsOf = code => {
  const list = [[]];
  for (const t of code.match(/"[^"]*"|\\.|[_*].|\[[^\]]*\]|[^]/g)) t === ";" ? list.push([]) : list.at(-1).push(t);
  return list.slice(0, 3).filter(p => !p.includes("@")).map(p => p.join(""));
};

// Which of them is for this number: the first whose condition it meets, like [>=1000]. A part that names no condition is for
// what is above nothing when it comes first, for what is below when it comes second, and the last one is for all the rest.
const meets = { "<": (v, n) => v < n, "<=": (v, n) => v <= n, ">": (v, n) => v > n, ">=": (v, n) => v >= n, "=": (v, n) => v === n, "<>": (v, n) => v !== n };
const partFor = (v, parts) =>
  parts.findIndex((p, i) => {
    const [, sign, n] = /^(?:\[[^\]]*\])*?\[([<>=]+)\s*([-+.\de]+)\]/i.exec(p) || [],
      last = i === parts.length - 1;
    return sign ? meets[sign]?.(v, +n) : last || (i ? v < 0 : v > 0 || (v === 0 && parts.length === 2));
  });

export function show(v, code) {
  if (v === undefined || v === null || !Number.isFinite(+v)) return v === undefined || v === null ? "" : String(v);
  v = +v;
  const parts = partsOf(code || "General"),
    mine = partFor(v, parts);
  let f = parts[mine] ?? (parts.length > 1 ? '"####"' : "General"); // Office fills the place with # when no part is for it
  // A part that only negative numbers come to writes their sign itself.
  if (v < 0 && mine >= 0 && ![0, 1].some(n => partFor(n, parts) === mine)) v = -v;

  // Words in the code are set aside, so that their letters are not read as signs.
  const said = [];
  f = f.replace(/"([^"]*)"|\\(.)|\[\$([^\]-]*)[^\]]*\]|\[[^\]]*\]|_.|\*./g, (m, a, b, c) => {
    const t = a ?? b ?? c;
    if (t === undefined) return m[0] === "_" ? " " : "";
    said.push(t);
    return String.fromCharCode(0xe000 + said.length - 1);
  });
  const back = s => s.replace(/[\ue000-\uf8ff]/g, c => said[c.charCodeAt(0) - 0xe000] ?? "");

  if (!/[#0?]/.test(f) && /[ymd]/i.test(f)) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5),
      y = d.getUTCFullYear(),
      m = d.getUTCMonth(),
      day = d.getUTCDate();
    return back(
      f.replace(/yyyy|yy|mmmm|mmm|mm|m|dd|d/gi, t =>
        ({ yyyy: y, yy: String(y).slice(2), mmmm: monthNames[m], mmm: monthNames[m].slice(0, 3), mm: String(m + 1).padStart(2, "0"), m: m + 1, dd: String(day).padStart(2, "0"), d: day })[t.toLowerCase()]
      )
    );
  }

  for (const _ of f.match(/%/g) || []) v *= 100;
  if (/general/i.test(f)) return back(f.replace(/general/i, +v.toPrecision(10)));
  return back(
    f.replace(/([#0?,]*[#0?])(?:\.([#0?]+))?(,*)/, (_, whole, after = "", thousands) => {
      v /= 1000 ** thousands.length;
      let [n, d = ""] = Math.abs(v).toFixed(after.length).split(".");
      while (d.length > after.replace(/[#?]/g, "").length && d.endsWith("0")) d = d.slice(0, -1);
      n = n.padStart(whole.replace(/[^0]/g, "").length, "0");
      if (n === "0" && !whole.includes("0") && d) n = "";
      if (whole.includes(",")) n = n.replace(/\B(?=(\d{3})+$)/g, ",");
      return `${v < 0 && /[1-9]/.test(n + d) ? "-" : ""}${n}${d ? `.${d}` : ""}`;
    })
  );
}

// Series

// The numbers or names kept in the file, by their place.
function held(n) {
  const ref = n?.kids.find(k => /^(str|num|multiLvlStr)(Ref|Lit)$/.test(k.name)),
    cache = ref?.kids.find(k => /Cache$/.test(k.name)) || ref,
    points = cache && (kid(cache, "lvl") || cache);
  if (!points) return null;
  const list = Array(num(cache, "ptCount") ?? kids(points, "pt").length).fill(undefined);
  for (const p of kids(points, "pt")) list[+p.attrs.idx] = kid(p, "v")?.text ?? "";
  list.code = kid(cache, "formatCode")?.text;
  return list;
}

const numbers = list => (list || []).map(v => (v === undefined || v === "" || Number.isNaN(+v) ? undefined : +v));

function tint(i, theme) {
  const c = parts((theme.colours[`accent${(i % 6) + 1}`] || "#808080").slice(1)),
    round = Math.floor(i / 6);
  if (!round) return { c: `#${c.map(v => v.toString(16).padStart(2, "0")).join("")}`, a: 1 };
  const hsl = toHsl(c);
  hsl[2] = round % 2 ? hsl[2] * 0.6 : hsl[2] + (1 - hsl[2]) * 0.4;
  return { c: `#${fromHsl(hsl).map(v => Math.round(v).toString(16).padStart(2, "0")).join("")}`, a: 1 };
}

// What is written on the points: the series' own word outranks the group's, a point's own word outranks both.
function labelsOf(nodes, base, theme) {
  const one = (n, up) => {
    if (!n) return up;
    if (on(n, "delete")) return null;
    const has = k => (kid(n, k) ? on(n, k) : up?.[k]);
    return {
      showVal: has("showVal"), showCatName: has("showCatName"), showSerName: has("showSerName"), showPercent: has("showPercent"),
      code: kid(n, "numFmt")?.attrs.formatCode ?? up?.code,
      pos: val(n, "dLblPos", up?.pos),
      sep: kid(n, "separator")?.text ?? up?.sep ?? ", ",
      words: kid(n, "txPr") ? lettersOf(kid(n, "txPr"), up?.words || base, theme) : up?.words || base,
      own: kid(n, "tx") ? wordsIn(kid(n, "tx")) : undefined,
      ground: fillOf(kid(n, "spPr"), theme) ?? up?.ground
    };
  };
  let set = null;
  const points = new Map();
  for (const n of nodes)
    if (n) {
      set = one(n, set);
      for (const p of kids(n, "dLbl")) points.set(num(p, "idx"), one(p, set));
    }
  return i => (points.has(i) ? points.get(i) : set);
}

const said = (l, { v, cat, name, share, code }) =>
  l.own ||
  [
    l.showSerName && name,
    l.showCatName && cat,
    l.showVal && show(v, l.code ?? code),
    l.showPercent && show(share, /%/.test(l.code || "") ? l.code : "0%")
  ].filter(t => t || t === 0).join(l.sep);

function readGroup(n, base, theme) {
  const type = n.name.replace(/(3D)?Chart$/, ""),
    list = kids(n, "ser"),
    round = type === "pie" || type === "doughnut",
    vary = round ? on(n, "varyColors", true) : on(n, "varyColors") && list.length === 1;
  return {
    type,
    axes: kids(n, "axId").map(a => a.attrs.val),
    lying: val(n, "barDir") === "bar",
    grouping: val(n, "grouping", "standard"),
    gap: (num(n, "gapWidth") ?? 150) / 100,
    overlap: (num(n, "overlap") ?? 0) / 100,
    first: num(n, "firstSliceAng") ?? 0,
    hole: (num(n, "holeSize") ?? 50) / 100,
    bubble: (num(n, "bubbleScale") ?? 100) / 100,
    vary,
    series: list.map((s, i) => {
      const spPr = kid(s, "spPr"),
        idx = num(s, "idx") ?? i,
        x = held(kid(s, "xVal")),
        cats = held(kid(s, "cat")),
        v = held(kid(s, "val") || kid(s, "yVal")),
        own = new Map(kids(s, "dPt").map(p => [num(p, "idx"), kid(p, "spPr")])),
        plainFill = fillOf(spPr, theme) ?? tint(idx, theme),
        thin = type === "line" || type === "scatter" || type === "radar",
        mark = kid(s, "marker") || (type === "line" && !on(n, "marker", true) ? { name: "", attrs: {}, kids: [{ name: "symbol", attrs: { val: "none" }, kids: [] }] } : null),
        line = lineOf(spPr, theme, thin ? { c: tint(idx, theme).c, w: 2.25, a: 1 } : null);
      return {
        idx,
        name: held(kid(s, "tx"))?.[0] ?? kid(s, "tx", "v")?.text ?? `Series ${idx + 1}`,
        cats, code: v?.code, v: numbers(v), x: x && numbers(x).map((a, k) => a ?? k + 1), size: numbers(held(kid(s, "bubbleSize"))),
        line,
        smooth: on(s, "smooth"),
        fill: k => fillOf(own.get(k), theme) ?? (vary && !own.get(k) ? tint(k, theme) : plainFill),
        edge: k => lineOf(own.get(k), theme, thin ? null : line),
        mark: {
          symbol: val(mark, "symbol", type === "scatter" || type === "line" ? "circle" : "none"),
          size: num(mark, "size") ?? 5,
          fill: fillOf(kid(mark, "spPr"), theme) ?? (thin && line ? { c: line.c, a: 1 } : plainFill),
          line: lineOf(kid(mark, "spPr"), theme, null)
        },
        label: labelsOf([kid(n, "dLbls"), kid(s, "dLbls")], base, theme)
      };
    })
  };
}

// Axes

function readAxis(n, base, theme) {
  const gone = on(n, "delete"),
    words = lettersOf(kid(n, "txPr"), base, theme),
    title = kid(n, "title"),
    fmt = kid(n, "numFmt")?.attrs;
  return {
    id: val(n, "axId"), side: val(n, "axPos", "b"), gone, words,
    names: !/^val/.test(n.name),
    turned: val(kid(n, "scaling"), "orientation") === "maxMin",
    min: num(kid(n, "scaling"), "min"), max: num(kid(n, "scaling"), "max"), log: num(kid(n, "scaling"), "logBase"),
    unit: num(n, "majorUnit"),
    skip: num(n, "tickLblSkip"),
    code: fmt && fmt.sourceLinked !== "1" ? fmt.formatCode : undefined,
    labelled: !gone && val(n, "tickLblPos", "nextTo") !== "none",
    low: val(n, "tickLblPos") === "low",
    far: val(n, "crosses") === "max",
    edgeToEdge: val(n, "crossBetween") === "midCat",
    line: gone ? null : lineOf(kid(n, "spPr"), theme, { c: "#868686", w: 0.75, a: 1 }),
    grid: kid(n, "majorGridlines") && lineOf(kid(n, "majorGridlines", "spPr"), theme, { c: "#868686", w: 0.75, a: 1 }),
    title: title && !gone && { t: wordsIn(title).replace(/\n/g, " "), words: lettersOf(kid(title, "tx") || title, { ...base, bold: true }, theme) }
  };
}

const step = rough => {
  const ten = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5, 10].map(k => k * ten).find(u => u >= rough * 0.999) || 10 * ten;
};

// Where an axis of numbers begins and ends, and its steps, as PowerPoint picks them when nobody says.
function scale(axis, list, most, whole) {
  let lo = Math.min(...list),
    hi = Math.max(...list);
  if (!list.length || !Number.isFinite(lo)) [lo, hi] = [0, 1];
  if (whole) [lo, hi] = [Math.min(0, lo), Math.max(0, hi)];
  if (axis.log) {
    const at = v => Math.log(v) / Math.log(axis.log),
      from = Math.floor(at(axis.min || Math.min(...list.filter(v => v > 0)))),
      to = Math.ceil(at(axis.max || hi));
    return { at: v => (at(Math.max(v, 1e-9)) - from) / (to - from || 1), ticks: Array.from({ length: to - from + 1 }, (_, i) => axis.log ** (from + i)), min: axis.log ** from };
  }
  const calm = lo >= 0 && hi > 0 && (hi - lo) / hi < 1 / 6 && hi > lo;
  let min = axis.min ?? (lo < 0 ? lo - (hi - lo) * 0.05 : calm && !whole ? lo - (hi - lo) / 2 : 0),
    max = axis.max ?? (hi <= 0 ? 0 : whole === 1 ? 1 : hi + (hi - min) * 0.05);
  if (max <= min) max = min + 1;
  const unit = axis.unit || step((max - min) / most);
  if (axis.min === undefined) min = Math.floor(min / unit + 1e-9) * unit;
  if (axis.max === undefined) max = Math.ceil(max / unit - 1e-9) * unit;
  const ticks = [];
  for (let v = min; v <= max + unit * 1e-6 && ticks.length < 60; v += unit) ticks.push(+v.toPrecision(12));
  return { at: v => (v - min) / (max - min), ticks, min, max };
}

// Words of a name, broken to fit.
function folded(t, size, room) {
  const rows = [];
  for (const w of String(t).split(/\s+/)) {
    const last = rows.at(-1);
    if (last !== undefined && wide(`${last} ${w}`, size) <= room) rows[rows.length - 1] = `${last} ${w}`;
    else rows.push(w);
  }
  return rows;
}

// The chart

const flat = ["bar", "line", "area", "scatter", "bubble"],
  shapes = {
    square: (x, y, r) => `M${x - r} ${y - r}h${2 * r}v${2 * r}h${-2 * r}z`,
    diamond: (x, y, r) => `M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}z`,
    triangle: (x, y, r) => `M${x} ${y - r}L${x + r} ${y + r}L${x - r} ${y + r}z`
  };

const dot = (x, y, m, own) => {
  if (m.symbol === "none") return "";
  const r = m.size / 2,
    how = `class="dot" ${fill(own || m.fill)}${stroke(m.line)}`;
  return shapes[m.symbol] ? `<path ${how} d="${shapes[m.symbol](r2(x), r2(y), r)}"/>` : `<circle ${how} cx="${r2(x)}" cy="${r2(y)}" r="${r}"/>`;
};

export function chartSvg(xml, theme, w, h) {
  const space = find(parse(xml), "chartSpace"),
    chart = kid(space, "chart"),
    plot = kid(chart, "plotArea"),
    base = lettersOf(kid(space, "txPr"), { size: 10, bold: false, slope: false, c: theme.colours.tx1 || "#000000", face: theme.minor }, theme),
    groups = (plot?.kids || []).filter(k => /Chart$/.test(k.name)).map(n => readGroup(n, base, theme)),
    axes = new Map((plot?.kids || []).filter(k => /Ax$/.test(k.name)).map(n => [val(n, "axId"), readAxis(n, base, theme)])),
    back = [], under = [], on_ = [], over = [];
  const wrap = body =>
    `<svg class="chart" xmlns="http://www.w3.org/2000/svg" width="${r2(w)}" height="${r2(h)}" viewBox="0 0 ${r2(w)} ${r2(h)}" style="display:block;overflow:visible">${body}</svg>`;
  const known = groups.every(g => flat.includes(g.type) || /^(pie|doughnut|radar)$/.test(g.type)) && groups.some(g => g.series.length);
  if (!known) {
    const name = (groups[0]?.type || "of a kind unknown here").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(),
      s = { ...base, size: 14 };
    return wrap(`<rect x="1" y="1" width="${r2(w - 2)}" height="${r2(h - 2)}" fill="none" stroke="#808080" stroke-dasharray="6 4"/>${write(w / 2, h / 2, `PowerPoint chart (${name}), not drawn here`, s)}`);
  }

  const ground = fillOf(kid(space, "spPr"), theme);
  if (ground && ground.c !== "none") back.push(`<rect width="${r2(w)}" height="${r2(h)}" ${fill(ground)}/>`);
  const edge = lineOf(kid(space, "spPr"), theme, null);
  if (stroke(edge)) back.push(`<rect width="${r2(w)}" height="${r2(h)}" fill="none"${stroke(edge)}/>`);

  // Title and legend take their strips first.
  const free = { x: 0, y: 0, w, h },
    title = kid(chart, "title");
  if (title && !on(chart, "autoTitleDeleted")) {
    const words = lettersOf(kid(title, "tx") || title, { ...base, size: base.size * 1.2, bold: true }, theme),
      t = wordsIn(title) || (groups[0].series.length === 1 ? groups[0].series[0].name : ""),
      deep = words.size * (0.7 + 1.2 * t.split("\n").length);
    if (t) {
      over.push(write(w / 2, deep / 2, t, words));
      if (!on(title, "overlay")) (free.y += deep), (free.h -= deep);
    }
  }

  const round = groups.find(g => g.type === "pie" || g.type === "doughnut"),
    first = groups[0].series[0],
    names = first.cats || first.x || first.v.map((_, i) => i + 1),
    code = first.cats?.code,
    count = Math.max(...groups.flatMap(g => g.series.map(s => Math.max(s.v.length, s.cats?.length || 0)))),
    catName = i => (names[i] === undefined ? "" : code && !Number.isNaN(+names[i]) && names[i] !== "" ? show(names[i], [...axes.values()].find(a => a.names)?.code ?? code) : names[i]);

  const legend = kid(chart, "legend");
  if (legend) {
    const words = lettersOf(kid(legend, "txPr"), base, theme),
      hidden = new Set(kids(legend, "legendEntry").filter(e => on(e, "delete")).map(e => num(e, "idx"))),
      entries = (round || (groups.length === 1 && groups[0].vary)
        ? Array.from({ length: count }, (_, i) => ({ t: catName(i), f: first.fill(i) }))
        : groups.flatMap(g => g.series.map(s => ({ t: s.name, f: s.line && (g.type === "line" || g.type === "scatter" || g.type === "radar") ? { c: s.line.c === "none" ? s.mark.fill.c : s.line.c, a: 1 } : s.fill(-1) })))
      ).filter((_, i) => !hidden.has(i)),
      key = words.size * 0.6,
      one = e => key + words.size * 0.45 + wide(e.t, words.size) + words.size * 1.1,
      side = val(legend, "legendPos", "r"),
      m = kid(legend, "layout", "manualLayout"),
      row = words.size * 1.5;
    const put = (e, x, y) =>
      over.push(`<rect class="key" x="${r2(x)}" y="${r2(y - key / 2)}" width="${r2(key)}" height="${r2(key)}" ${fill(e.f)}/>`, write(x + key + words.size * 0.45, y, e.t, words, "start"));
    if (side === "b" || side === "t") {
      const rows = [[]];
      let used = 0;
      for (const e of entries) {
        if (used + one(e) > w * 0.96 && rows.at(-1).length) rows.push([]), (used = 0);
        rows.at(-1).push(e);
        used += one(e);
      }
      const tall = rows.length * row + words.size * 0.4,
        top = num(m, "y") !== undefined ? num(m, "y") * h : side === "b" ? h - tall : free.y;
      rows.forEach((r, k) => {
        let x = num(m, "x") !== undefined ? num(m, "x") * w : (w - r.reduce((s, e) => s + one(e), 0) + words.size * 1.1) / 2;
        for (const e of r) put(e, x, top + row * (k + 0.5)), (x += one(e));
      });
      if (!on(legend, "overlay")) {
        free.h -= tall;
        if (side === "t") free.y += tall;
      }
    } else {
      const broad = Math.min(w * 0.5, Math.max(...entries.map(one))),
        x = num(m, "x") !== undefined ? num(m, "x") * w : side === "l" ? words.size * 0.5 : w - broad,
        top = num(m, "y") !== undefined ? num(m, "y") * h : side === "tr" ? free.y : free.y + (free.h - entries.length * row) / 2;
      entries.forEach((e, k) => put(e, x, top + row * (k + 0.5)));
      if (!on(legend, "overlay")) {
        free.w -= broad + words.size * 0.5;
        if (side === "l") free.x += broad + words.size * 0.5;
      }
    }
  }

  const m = kid(plot, "layout", "manualLayout"),
    given = num(m, "w") !== undefined && num(m, "h") !== undefined;
  let box = given
    ? { x: (num(m, "x") ?? 0) * w, y: (num(m, "y") ?? 0) * h, w: num(m, "w") * w, h: num(m, "h") * h }
    : { x: free.x + w * 0.02, y: free.y + h * 0.03, w: free.w - w * 0.04, h: free.h - h * 0.05 };
  const inner = given && val(m, "layoutTarget") === "inner";

  const ring = groups.filter(g => !flat.includes(g.type));
  if (!ring.length) drawFlat();
  else for (const g of ring) (g.type === "radar" ? drawRadar : drawRound)(g);
  return wrap([back, under, on_, over].map(l => l.join("")).join(""));

  function drawRound(g) {
    const rings = g.type === "pie" ? g.series.slice(0, 1) : g.series,
      out = rings.some(s => s.v.some((_, i) => s.label(i) && /outEnd|bestFit/.test(s.label(i).pos || ""))) && g.type === "pie",
      R = (Math.min(box.w, box.h) / 2) * (given ? 1 : out ? 0.8 : 0.95),
      hole = g.type === "pie" ? 0 : R * g.hole,
      cx = box.x + box.w / 2,
      cy = box.y + box.h / 2,
      at = (r, a) => `${r2(cx + r * Math.sin(a))} ${r2(cy - r * Math.cos(a))}`;
    rings.forEach((s, k) => {
      const deep = (R - hole) / rings.length,
        r0 = hole + deep * k,
        r1 = r0 + deep,
        sum = s.v.reduce((t, v) => t + Math.abs(v || 0), 0) || 1;
      let a = (g.first * Math.PI) / 180;
      s.v.forEach((v, i) => {
        const share = Math.abs(v || 0) / sum,
          b = a + share * 2 * Math.PI * 0.99999,
          big = share > 0.5 ? 1 : 0,
          mid = (a + b) / 2;
        if (share)
          on_.push(`<path class="slice" ${fill(s.fill(i))}${stroke(s.edge(i))} d="M${at(r1, a)}A${r2(r1)} ${r2(r1)} 0 ${big} 1 ${at(r1, b)}${r0 ? `L${at(r0, b)}A${r2(r0)} ${r2(r0)} 0 ${big} 0 ${at(r0, a)}` : `L${r2(cx)} ${r2(cy)}`}Z"/>`);
        const l = s.label(i),
          t = l && share && said(l, { v, cat: catName(i), name: s.name, share, code: s.code });
        if (t) {
          const outside = g.type === "pie" && /outEnd/.test(l.pos || ""),
            r = outside ? r1 + l.words.size * 0.9 : g.type !== "pie" || l.pos === "ctr" ? (r0 + r1) / (r0 ? 2 : 1.8) : r1 * 0.75;
          over.push(write(cx + r * Math.sin(mid), cy - r * Math.cos(mid), t, l.words, outside ? (Math.sin(mid) > 0.2 ? "start" : Math.sin(mid) < -0.2 ? "end" : "middle") : "middle"));
        }
        a = b;
      });
    });
  }

  function drawRadar(g) {
    const ax = [...axes.values()],
      cat = ax.find(a => a.names),
      value = ax.find(a => !a.names) || { words: base },
      sc = scale(value, g.series.flatMap(s => s.v.filter(v => v !== undefined)), 5, 2),
      size = cat?.words.size || base.size,
      R = Math.min(box.w, box.h) / 2 - size * 1.6,
      cx = box.x + box.w / 2,
      cy = box.y + box.h / 2,
      at = (f, i) => [cx + R * f * Math.sin((i / count) * 2 * Math.PI), cy - R * f * Math.cos((i / count) * 2 * Math.PI)],
      loop = f => Array.from({ length: count }, (_, i) => at(f(i), i).map(r2).join(" ")).join("L");
    if (value.grid) for (const t of sc.ticks) if (sc.at(t) > 0) under.push(`<path class="grid" fill="none"${stroke(value.grid)} d="M${loop(() => sc.at(t))}Z"/>`);
    if (value.labelled) for (const t of sc.ticks) over.push(write(cx - 4, cy - R * sc.at(t), show(t, value.code ?? g.series[0].code), value.words, "end"));
    if (cat?.labelled !== false)
      for (let i = 0; i < count; i++) {
        const [x, y] = at(1 + (size * 0.9) / R, i);
        over.push(write(x, y, catName(i), cat?.words || base, x > cx + 2 ? "start" : x < cx - 2 ? "end" : "middle"));
      }
    for (const s of g.series) {
      const filled = val(kid(plot, "radarChart"), "radarStyle") === "filled";
      on_.push(`<path class="line" ${filled ? fill(s.fill(-1)) : 'fill="none"'}${stroke(s.line)} d="M${loop(i => Math.max(0, sc.at(s.v[i] ?? sc.min)))}Z"/>`);
      if (!filled) s.v.forEach((v, i) => v !== undefined && on_.push(dot(...at(sc.at(v), i), s.mark)));
    }
  }

  function drawFlat() {
    const lying = groups.some(g => g.lying),
      ofGroup = g => {
        const mine = g.axes.map(id => axes.get(id)).filter(Boolean),
          points = g.type === "scatter" || g.type === "bubble",
          cross = points ? mine.find(a => /[bt]/.test(a.side)) : mine.find(a => a.names);
        return { points, cross: cross || mine[0], value: mine.find(a => a !== cross) || mine[1] || mine[0] };
      };
    for (const g of groups) Object.assign(g, ofGroup(g));

    // What each axis of numbers has to hold.
    const loads = new Map();
    for (const g of groups) {
      const list = loads.get(g.value) || loads.set(g.value, { v: [], whole: 0 }).get(g.value);
      if (/tacked/.test(g.grouping)) {
        const full = g.grouping === "percentStacked";
        for (let i = 0; i < count; i++) {
          const col = g.series.map(s => s.v[i] || 0),
            sum = full ? col.reduce((t, v) => t + Math.abs(v), 0) || 1 : 1;
          list.v.push(col.filter(v => v > 0).reduce((t, v) => t + v, 0) / sum, col.filter(v => v < 0).reduce((t, v) => t + v, 0) / sum);
        }
        list.whole = full ? 1 : 2;
        list.full = full;
      } else list.v.push(...g.series.flatMap(s => s.v.filter(v => v !== undefined)));
      if (g.type === "area") list.whole ||= 2;
      if (g.points) {
        const across = loads.get(g.cross) || loads.set(g.cross, { v: [], whole: 0 }).get(g.cross);
        across.v.push(...g.series.flatMap(s => s.x || s.v.map((_, i) => i + 1)));
      }
    }
    const upright = a => (a.names ? lying : /[lr]/.test(a.side) && !lying) || (!a.names && /[lr]/.test(a.side)),
      code = a => a.code ?? (loads.get(a)?.full ? "0%" : groups.find(g => g.value === a)?.series[0].code);

    // Room for the words of the axes, then the scales, since fewer steps fit on a short axis.
    const used = [...new Set(groups.flatMap(g => [g.cross, g.value]))].filter(Boolean),
      rough = a => scale(a, loads.get(a).v, 6, loads.get(a).whole).ticks.map(t => show(t, code(a))),
      room = { l: 0, r: 0, t: 0, b: 0 },
      sideOf = a => (upright(a) ? (a.side === "r" || (a.far && a.side !== "l") ? "r" : "l") : a.side === "t" ? "t" : "b"),
      need = a => {
        if (!a.labelled && !a.title) return 0;
        const titled = a.title ? a.title.words.size * 1.5 : 0;
        if (!a.labelled) return titled;
        const list = a.names || !loads.has(a) ? Array.from({ length: count }, (_, i) => catName(i)) : rough(a);
        if (upright(a)) return titled + Math.min(w * 0.45, Math.max(...list.map(t => wide(t, a.words.size)))) + a.words.size * 0.6;
        return titled + a.words.size * 1.6;
      };
    if (!inner) {
      for (const a of used) room[sideOf(a)] += need(a);
      box = { x: box.x + room.l, y: box.y + room.t + (room.t ? 0 : base.size * 0.4), w: box.w - room.l - room.r - (room.r ? 0 : base.size * 0.4), h: box.h - room.t - room.b - (room.t ? 0 : base.size * 0.4) };
    }

    // Names under the axis: on one line, broken, or at a slant.
    const foot = used.find(a => a.names && !upright(a)),
      cell = box.w / (foot && groups.every(g => g.value.edgeToEdge) ? Math.max(1, count - 1) : count);
    let rows = null,
      slant = 0,
      each = foot?.skip || 1;
    if (foot?.labelled) {
      const list = Array.from({ length: count }, (_, i) => catName(i)),
        size = foot.words.size;
      rows = list.map(t => folded(t, size, cell * 0.96));
      slant = foot.words.turn;
      if (!slant && !foot.skip && rows.some(r => r.some(t => wide(t, size) > cell * 1.02))) {
        if (cell > size * 1.3) slant = -45;
        else each = Math.ceil((Math.max(...list.map(t => wide(t, size))) + size) / cell);
        rows = list.map(t => [t]);
      }
      if (slant) rows = list.map(t => [t]);
      if (!inner) {
        const deep = slant ? Math.max(...list.map(t => wide(t, size))) * Math.abs(Math.sin((slant * Math.PI) / 180)) : (Math.max(...rows.map(r => r.length)) - 1) * size * 1.2;
        box.h -= deep;
      }
    }

    const scales = new Map();
    for (const [a, l] of loads) {
      const long = upright(a) ? box.h : box.w,
        size = a.words.size,
        most = upright(a) ? long / (size * 2.1) : long / (Math.max(...rough(a).map(t => wide(t, size))) + size * 1.6);
      scales.set(a, scale(a, l.v, Math.min(10, Math.max(2, most)), l.whole));
    }
    const put = (a, f) => {
      if (a.turned) f = 1 - f;
      return upright(a) ? box.y + box.h * (1 - f) : box.x + box.w * f;
    };
    // The first name of an upright axis is at the bottom, like the first step of an axis of numbers.
    const slot = (g, i) => (g.value.edgeToEdge || (g.type === "area" && groups.length === 1 && g.value.edgeToEdge !== false && kid(plot, "dateAx")) ? (count > 1 ? i / (count - 1) : 0.5) : (i + 0.5) / count);

    const field = fillOf(kid(plot, "spPr"), theme);
    if (field && field.c !== "none") back.push(`<rect x="${r2(box.x)}" y="${r2(box.y)}" width="${r2(box.w)}" height="${r2(box.h)}" ${fill(field)}/>`);

    const rule = (a, p, how, cls) =>
      stroke(how) && under.push(upright(a) ? `<path class="${cls}"${stroke(how)} fill="none" d="M${r2(box.x)} ${r2(p)}H${r2(box.x + box.w)}"/>` : `<path class="${cls}"${stroke(how)} fill="none" d="M${r2(p)} ${r2(box.y)}V${r2(box.y + box.h)}"/>`);
    for (const a of used) {
      if (!a.grid) continue;
      if (scales.has(a)) for (const t of scales.get(a).ticks) rule(a, put(a, scales.get(a).at(t)), a.grid, "grid");
      else for (let i = 0; i <= count; i++) rule(a, put(a, i / count), a.grid, "grid");
    }

    const order = { area: 0, bar: 1, line: 2, scatter: 3, bubble: 1 };
    for (const g of [...groups].sort((p, q) => order[p.type] - order[q.type])) {
      const sc = scales.get(g.value),
        up = v => put(g.value, Math.min(1.0001, Math.max(-0.0001, sc.at(v)))),
        zero = up(Math.max(sc.min, Math.min(0, sc.max ?? 0))),
        tall = /tacked/.test(g.grouping),
        full = g.grouping === "percentStacked",
        above = Array(count).fill(0),
        below = Array(count).fill(0),
        sum = i => (full ? g.series.reduce((t, s) => t + Math.abs(s.v[i] || 0), 0) || 1 : 1);

      g.series.forEach((s, k) => {
        const label = (i, v, spot) => {
          const l = s.label(i),
            t = l && v !== undefined && said(l, { v, cat: catName(i), name: s.name, share: v / sum(i), code: s.code });
          if (t) spot(l, t);
        };

        if (g.type === "bar") {
          const n = tall ? 1 : g.series.length,
            slotW = (lying ? box.h : box.w) / count,
            ov = tall ? 0 : g.overlap,
            thick = slotW / (n - (n - 1) * ov + g.gap);
          s.v.forEach((v, i) => {
            if (v === undefined) return;
            const from = tall ? (v < 0 ? below : above)[i] : 0,
              to = from + v / sum(i);
            if (tall) (v < 0 ? below : above)[i] = to;
            const a = tall ? up(from) : zero,
              b = up(to),
              mid = put(g.cross, slot({ ...g, value: { edgeToEdge: undefined }, type: "bar" }, i)),
              turn = lying !== !!g.cross.turned ? -1 : 1, // the first series is the lowest bar, unless the axis is turned
              c = mid + turn * (tall ? 0 : (k - (n - 1) / 2) * thick * (1 - ov)),
              rect = lying ? { x: Math.min(a, b), y: c - thick / 2, w: Math.abs(b - a), h: thick } : { x: c - thick / 2, y: Math.min(a, b), w: thick, h: Math.abs(b - a) };
            on_.push(`<rect class="bar" x="${r2(rect.x)}" y="${r2(rect.y)}" width="${r2(rect.w)}" height="${r2(rect.h)}" ${fill(s.fill(i))}${stroke(s.edge(i))}/>`);
            label(i, v, (l, t) => {
              const size = l.words.size,
                pos = l.pos || (tall ? "ctr" : "outEnd"),
                away = Math.sign(b - a) || (lying ? 1 : -1);
              if (lying) {
                const x = pos === "outEnd" ? b + away * size * 0.35 : pos === "inEnd" ? b - away * size * 0.35 : pos === "inBase" ? a + away * size * 0.35 : (a + b) / 2;
                over.push(write(x, c, t, l.words, pos === "ctr" ? "middle" : (pos === "inEnd") === away > 0 ? "end" : "start"));
              } else over.push(write(c, pos === "outEnd" ? b + away * size * 0.72 : pos === "inEnd" ? b - away * size * 0.8 : pos === "inBase" ? a + away * size * 0.8 : (a + b) / 2, t, l.words));
            });
          });
          return;
        }

        // Everything else runs through points.
        const spots = s.v.map((v, i) => {
          if (v === undefined) return null;
          const from = tall ? above[i] : 0,
            to = from + v / sum(i);
          if (tall) above[i] = to;
          const across = g.points ? put(g.cross, scales.get(g.cross).at(s.x ? s.x[i] : i + 1)) : put(g.cross, slot(g, i));
          return { x: across, y: up(to), base: tall ? up(from) : zero, v, i };
        }),
          kept = spots.filter(Boolean),
          path = kept.map((p, i) => {
            if (!i) return `M${r2(p.x)} ${r2(p.y)}`;
            if (!s.smooth) return `L${r2(p.x)} ${r2(p.y)}`;
            const [a, b, c, d] = [kept[i - 2] || kept[i - 1], kept[i - 1], p, kept[i + 1] || p];
            return `C${r2(b.x + (c.x - a.x) / 6)} ${r2(b.y + (c.y - a.y) / 6)} ${r2(c.x - (d.x - b.x) / 6)} ${r2(c.y - (d.y - b.y) / 6)} ${r2(c.x)} ${r2(c.y)}`;
          }).join("");
        if (g.type === "area" && kept.length)
          on_.push(`<path class="area" ${fill(s.fill(-1))}${stroke(s.line)} d="${path}${[...kept].reverse().map(p => `L${r2(p.x)} ${r2(p.base)}`).join("")}Z"/>`);
        else if (g.type === "bubble") {
          const most = Math.max(...g.series.flatMap(q => q.size.filter(Boolean)), 1),
            R = (Math.min(box.w, box.h) / 8) * g.bubble;
          for (const p of kept) on_.push(`<circle class="dot" ${fill(s.fill(p.i))}${stroke(s.edge(p.i))} cx="${r2(p.x)}" cy="${r2(p.y)}" r="${r2(R * Math.sqrt((s.size[p.i] ?? most) / most))}"/>`);
        } else {
          if (stroke(s.line)) on_.push(`<path class="line" fill="none"${stroke(s.line)} stroke-linejoin="round" stroke-linecap="round" d="${path}"/>`);
          for (const p of kept) on_.push(dot(p.x, p.y, s.mark));
        }
        for (const p of kept)
          label(p.i, p.v, (l, t) => {
            const size = l.words.size,
              pos = l.pos || (g.type === "area" ? "ctr" : "r"),
              off = size * 0.4 + s.mark.size / 2;
            if (g.type === "area") over.push(write(p.x, (p.y + p.base) / 2, t, l.words));
            else if (pos === "t" || pos === "b") over.push(write(p.x, p.y + (pos === "t" ? -1 : 1) * (off + size * 0.4), t, l.words));
            else if (pos === "ctr") over.push(write(p.x, p.y, t, l.words));
            else over.push(write(p.x + (pos === "l" ? -off : off), p.y, t, l.words, pos === "l" ? "end" : "start"));
          });
      });
    }

    // The axes themselves: their line, their words, their titles.
    for (const a of used) {
      const side = sideOf(a),
        partner = groups.find(g => g.cross === a || g.value === a),
        cross = partner.cross === a ? partner.value : partner.cross,
        zero = scales.has(cross) && scales.get(cross).min < 0 && !a.far ? put(cross, scales.get(cross).at(0)) : null,
        rim = side === "l" ? box.x : side === "r" ? box.x + box.w : side === "t" ? box.y : box.y + box.h,
        p = zero ?? rim,
        words = a.low ? rim : p;
      if (stroke(a.line)) over.unshift(upright(a) ? `<path class="axis" fill="none"${stroke(a.line)} d="M${r2(p)} ${r2(box.y)}V${r2(box.y + box.h)}"/>` : `<path class="axis" fill="none"${stroke(a.line)} d="M${r2(box.x)} ${r2(p)}H${r2(box.x + box.w)}"/>`);
      const size = a.words.size;
      if (a.labelled && scales.has(a))
        for (const t of scales.get(a).ticks) {
          const q = put(a, scales.get(a).at(t)),
            say = show(t, code(a));
          over.push(upright(a) ? write(words + (side === "r" ? 1 : -1) * size * 0.45, q, say, a.words, side === "r" ? "start" : "end") : write(q, words + (side === "t" ? -1 : 1) * size * 0.95, say, a.words));
        }
      else if (a.labelled && upright(a))
        for (let i = 0; i < count; i++) over.push(write(words + (side === "r" ? 1 : -1) * size * 0.45, put(a, (i + 0.5) / count), catName(i), a.words, side === "r" ? "start" : "end"));
      else if (a.labelled && rows)
        for (let i = 0; i < count; i += each) {
          const x = put(a, slot(partner, i)),
            y = words + (side === "t" ? -1 : 1) * size * 0.95;
          if (slant) over.push(write(x, y - size * 0.1, rows[i][0], a.words, slant < 0 ? "end" : "start", slant));
          else rows[i].forEach((t, k) => over.push(write(x, y + k * size * 1.2, t, a.words)));
        }
      if (a.title?.t) {
        const s = a.title.words;
        if (upright(a)) over.push(write(side === "r" ? w - s.size * 0.7 : Math.max(s.size * 0.7, box.x - need(a) + s.size * 0.6), box.y + box.h / 2, a.title.t, s, "middle", -90));
        else over.push(write(box.x + box.w / 2, side === "t" ? s.size * 0.8 : Math.min(h - s.size * 0.6, box.y + box.h + need(a) - s.size * 0.5), a.title.t, s));
      }
    }
  }
}
