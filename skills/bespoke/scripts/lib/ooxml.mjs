// Reads the XML of a PowerPoint file: its elements, its theme, and what colour or line something has.

const named = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
const plain = s =>
  s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) =>
    e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : named[e] ?? all
  );

export function parse(xml) {
  const top = { name: "", attrs: {}, kids: [], text: "" },
    stack = [top],
    piece = /<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (const [, end, name, attrs, alone, text] of xml.matchAll(piece)) {
    const at = stack.at(-1);
    if (text !== undefined) at.text += plain(text);
    else if (end) stack.length > 1 && stack.pop();
    else {
      const node = { name: name.replace(/^.*:/, ""), attrs: {}, kids: [], text: "" };
      for (const [, k, a, b] of attrs.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))
        node.attrs[k.replace(/^.*:/, "")] = plain(a ?? b);
      at.kids.push(node);
      if (!alone) stack.push(node);
    }
  }
  return top;
}

export const kid = (n, ...names) => names.reduce((at, name) => at?.kids.find(k => k.name === name), n),
  kids = (n, name) => (n ? n.kids.filter(k => k.name === name) : []),
  val = (n, name, none) => kid(n, name)?.attrs.val ?? none,
  num = (n, name) => (kid(n, name) ? +val(n, name) : undefined),
  on = (n, name, none = false) => (kid(n, name) ? !/^(0|false)$/.test(val(n, name, "1")) : none);

export function find(n, name) {
  if (!n) return;
  if (n.name === name) return n;
  for (const k of n.kids) {
    const got = find(k, name);
    if (got) return got;
  }
}

export const all = (n, name) => (n ? [...(n.name === name ? [n] : []), ...n.kids.flatMap(k => all(k, name))] : []);

// The names a theme gives its colours and typefaces.
export function themeOf(themeXml, masterXml = "") {
  const theme = parse(themeXml || ""),
    colours = {},
    face = n => kid(find(theme, n), "latin")?.attrs.typeface || "Arial";
  for (const k of find(theme, "clrScheme")?.kids || []) {
    const c = k.kids[0];
    if (c) colours[k.name] = `#${c.attrs.lastClr || c.attrs.val}`;
  }
  const names = find(parse(masterXml), "clrMap")?.attrs || {};
  for (const [k, v] of Object.entries({ bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2", ...names }))
    colours[k] = colours[v] ?? colours[k];
  return { colours, major: face("majorFont"), minor: face("minorFont") };
}

export const parts = hex => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) || 0);

const presets = { black: "000000", white: "ffffff", red: "ff0000", green: "008000", blue: "0000ff", gray: "808080", yellow: "ffff00", orange: "ffa500" },
  linear = v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  curved = v => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export function toHsl([r, g, b]) {
  [r, g, b] = [r / 255, g / 255, b / 255];
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b),
    d = hi - lo,
    l = (hi + lo) / 2;
  if (!d) return [0, 0, l];
  const h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h, d / (1 - Math.abs(2 * l - 1)), l];
}

export function fromHsl([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s,
    x = c * (1 - Math.abs((h % 2) - 1)),
    m = l - c / 2;
  return [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h) % 6].map(v => (v + m) * 255);
}

// A colour element with the changes the theme asks for.
export function colourOf(n, theme) {
  if (!n) return;
  const known = n.name === "schemeClr" ? theme.colours[n.attrs.val]?.slice(1) : n.name === "prstClr" ? presets[n.attrs.val] : n.attrs.lastClr || n.attrs.val;
  let rgb = parts(known || "808080"),
    a = 1;
  for (const { name, attrs } of n.kids) {
    const v = +attrs.val / 100000;
    if (name === "alpha") a = v;
    else if (name === "shade") rgb = rgb.map(c => curved(linear(c) * v));
    else if (name === "tint") rgb = rgb.map(c => curved(linear(c) * v + 1 - v));
    else if (/^(lum|sat)(Mod|Off)$/.test(name)) {
      const hsl = toHsl(rgb),
        i = name.startsWith("lum") ? 2 : 1;
      hsl[i] = Math.min(1, Math.max(0, name.endsWith("Mod") ? hsl[i] * v : hsl[i] + v));
      rgb = fromHsl(hsl);
    }
  }
  return { c: `#${rgb.map(c => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("")}`, a };
}

// What a shape is filled with; undefined when nothing is said.
export function fillOf(n, theme) {
  for (const k of n?.kids || []) {
    if (k.name === "noFill") return { c: "none", a: 1 };
    if (k.name === "solidFill") return colourOf(k.kids[0], theme);
    if (k.name === "pattFill") return colourOf(kid(k, "fgClr")?.kids[0], theme);
    if (k.name === "gradFill") {
      const stops = kids(kid(k, "gsLst"), "gs");
      return colourOf(stops[Math.floor(stops.length / 2)]?.kids[0], theme);
    }
  }
}

const dashes = { dash: "4 3", sysDash: "3 1", dot: "1 3", sysDot: "1 1", lgDash: "8 3", dashDot: "4 3 1 3", lgDashDot: "8 3 1 3" };

export function lineOf(spPr, theme, none) {
  const ln = kid(spPr, "ln");
  if (!ln) return none;
  const c = fillOf(ln, theme);
  return { c: c?.c ?? none?.c ?? "#808080", a: c?.a ?? 1, w: ln.attrs.w ? ln.attrs.w / 12700 : none?.w ?? 0.75, dash: dashes[val(ln, "prstDash")] };
}
