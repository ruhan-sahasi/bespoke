#!/usr/bin/env node
// Puts everything a page needs inside the page, and makes a deck that fits any window.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve, sep } from "node:path";

const HELP = `node pack.mjs <page.html> <out.html>

  Fonts, pictures, styles and scripts go inside the file, so it can be emailed, opened offline or shown anywhere.
  A deck (sections of one fixed size) also gets what it needs to be shown from a browser: each slide fits the window,
  the arrow keys, space, page keys or a clicker move on, F fills the screen, N shows what the speaker says, and it
  prints one slide to a page.

  Typefaces come from Google Fonts, so packing contacts fonts.googleapis.com and fonts.gstatic.com, and nothing else
  unless the page itself links to it.

Exit code 0: all inside. 1: written, but something it names is not inside. 2: nothing written.`;

const args = process.argv.slice(2),
  [from, to] = args.filter(a => !a.startsWith("--")),
  strange = args.find(a => a.startsWith("--") && a !== "--help");
if (strange) {
  console.error(`bespoke pack: There is no ${strange}. See --help`);
  process.exit(2);
}
if (!from || !to) {
  console.log(HELP);
  process.exit(process.argv.includes("--help") ? 0 : 2);
}
if (!existsSync(from)) {
  console.error(`bespoke pack: Nothing at ${from}`);
  process.exit(2);
}

const here = dirname(resolve(from)),
  missing = [],
  inside = [],
  far = new Set();
let html = readFileSync(from, "utf8");

// ---------- the page in pieces ----------
// Comments, styles and scripts are each one piece, so nothing written inside them is taken for a tag. A ">" between
// quotes does not end a tag.
const ATTRS = `[^>=]*(?:=(?:\\s*"[^"]*"|\\s*'[^']*'|(?!\\s*["']))[^>=]*)*`,
  PIECE = new RegExp(
    `<!--[\\s\\S]*?-->|(<(style|script|textarea|title)\\b${ATTRS}>)([\\s\\S]*?)</\\2\\s*>|</?([a-z][\\w:-]*)${ATTRS}>`,
    "gi"
  ),
  ATTR = /([^\s"'=<>/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;

const plain = s => (s || "").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&");
const attr = (tag, name) => {
  for (const [, n, a, b, c] of tag.matchAll(ATTR)) if (n.toLowerCase() === name) return plain(a ?? b ?? c);
  return "";
};

// make() answers with the new value of an attribute, or with nothing to keep it as it is.
const setAttrs = (tag, make) =>
  tag.replace(ATTR, (all, n, a, b, c) => {
    const now = make(n.toLowerCase(), plain(a ?? b ?? c));
    return now ? `${n}="${now.replace(/"/g, "&quot;")}"` : all;
  });

const atEnd = (page, text) => {
  const end = [...page.matchAll(PIECE)].findLast(m => /^<\/body/i.test(m[0]))?.index ?? page.length;
  return `${page.slice(0, end)}${text}\n${page.slice(end)}`;
};

// ---------- things kept beside the page ----------
const MIME = {
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff",
  ".ttf": "font/ttf", ".otf": "font/otf", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".webm": "video/webm"
};

const isFile = path => statSync(path, { throwIfNoEntry: false })?.isFile();

// An address as the name of a file. What is no code stays as it is, like the % in "50% off".
const decoded = address =>
  address.replace(/(?:%[\da-f]{2})+/gi, codes => {
    try {
      return decodeURIComponent(codes);
    } catch {
      return codes;
    }
  });
const pathOf = (ref, base) => resolve(base, decoded(ref.replace(/^file:\/\//, "").replace(/[?#].*$/, "")));

const local = (ref, base = here) => {
  if (/^(https?:)?\/\//i.test(ref) && !/fonts\.googleapis\.com/.test(ref)) far.add(ref);
  // A drawing refers to its own parts as url(#name), which is %23name when the drawing is written inside an address.
  if (!ref || /^(data:|https?:|blob:|about:|mailto:|tel:|javascript:|\/\/|#|%23)/i.test(ref)) return null;
  const full = pathOf(ref, base);
  if (isFile(full)) return full;
  missing.push(`${ref} (no such file)`);
  return null;
};

const outside = (ref, why = "could not go inside, so it has to be sent along with the page") => missing.push(`${decoded(ref)} (${why})`);

// A file that a link leads to, or that a script names in its words. Only what is really there counts, because most words
// in a script are no files.
const beside = ref => {
  if (/^(?!file:)[a-z][\w+.-]*:|^\/\/|^#/i.test(ref)) return null;
  const path = pathOf(ref, here);
  return isFile(path) && ![from, to].some(f => resolve(f) === path) ? path : null;
};
const holdsAny = ref => {
  // "pictures/" + name, or `pictures/${name}.jpg`
  const parts = decoded(ref).split(/\$\{[^}]*\}/),
    [, dir, start] = /^(.*\/)?([^/]*)$/.exec(parts[0]),
    full = resolve(here, dir || "."),
    fits = f => f.startsWith(start) && (parts.length < 2 || f.endsWith(parts.at(-1)));
  if (parts.length < 2 ? !dir || start : !/\.\w+$/.test(ref)) return false;
  return (full + sep).startsWith(here + sep) && (parts.length > 1 || full !== here) && existsSync(full) && readdirSync(full).some(fits);
};
const mentions = js => {
  for (const [ref] of [...js.matchAll(/(?<=["'`])[^"'`\n]{1,300}(?=["'`])/g), ...js.matchAll(/(?<=url\()[^"'`\n()]{1,300}(?=\))/gi)]) {
    if (!/\.\w{2,5}(?:[?#].*)?$|\/$/.test(ref)) continue;
    const path = beside(ref);
    if (path ? asked.has(path) : !holdsAny(ref)) continue;
    if (path) asked.add(path);
    outside(ref, "a script names it: send it along with the page, or write it into the page itself");
  }
};

const asText = path => {
  inside.push(path.split("/").pop());
  return readFileSync(path, "utf8");
};

const asData = path => {
  inside.push(path.split("/").pop());
  return `data:${MIME[extname(path).toLowerCase()] || "application/octet-stream"};base64,${readFileSync(path).toString("base64")}`;
};

// A comment, an address or a string, whichever starts first: an address may hold brackets when it is in quotes.
const CSS = /\/\*[\s\S]*?\*\/|url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s][^)]*))\s*\)|"[^"\\]*(?:\\[\s\S][^"\\]*)*"|'[^'\\]*(?:\\[\s\S][^'\\]*)*'/gi;
// image-set("a.png" 1x) names a picture without url().
const bare = css =>
  css.replace(/image-set\((?:[^()"']|"[^"]*"|'[^']*'|\([^()]*\))*\)/gi, set =>
    set.replace(/(?<!type)([(,]\s*)("[^"]*"|'[^']*')(?!\s*\))/g, "$1url($2)")
  );
const packCss = (css, base) =>
  bare(css).replace(CSS, (all, a, b, c) => {
    const ref = (a ?? b ?? c)?.trim(),
      path = ref && local(ref, base);
    return path ? `url("${asData(path)}")` : all;
  });

// A browser reads @import only at the top of a sheet, so that is the only place to look for it.
const IMPORT = /\/\*[\s\S]*?\*\/|@import\s*(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)?([^;]*)(?:;|$)/gi,
  TOP = /^(?:\s+|\/\*[\s\S]*?\*\/|@charset[^;]*;|@layer[^;{}]*;|@import\s*(?:url\(\s*)?(?:"[^"]*"|'[^']*'|[^"')\s]+)\s*\)?[^;{}]*(?:;|$))*/i;

// What follows the address says when the styles hold: layer(name) supports(...) and a kind of screen or paper.
const WHEN = /^(layer\b(?:\(([^)]*)\))?)?\s*(?:supports\(((?:[^()]|\([^()]*\))*)\))?\s*([\s\S]*)$/i;
const under = (when, css) => {
  const [, layer, name, able, media] = WHEN.exec(when);
  if (media) css = `@media ${media}{\n${css}\n}`;
  if (able) css = `@supports (${able}){\n${css}\n}`;
  return layer ? `@layer ${name || ""}{\n${css}\n}` : css;
};

// The sheets it brings in are written out after its top, where an @import that needs the internet still has to stand.
const sheet = (css, base, within = []) => {
  const top = TOP.exec(css)[0],
    brought = [],
    kept = top.replace(IMPORT, (all, a, b, c, when) => {
      const ref = a ?? b ?? c,
        path = ref && local(ref, base);
      if (!path) return ref ? all.replace(/;?$/, ";") : all;
      if (within.includes(path)) return "";
      const [above, below] = sheet(asText(path), dirname(path), [...within, path]);
      brought.push(under(when.trim(), below));
      return (above.match(IMPORT) || []).filter(i => i[0] === "@").map(i => i.replace(/;$/, `${when};`)).join("\n");
    });
  return [kept, [...brought, packCss(css.slice(top.length), base)].join("\n")];
};

// A sheet that is fetched without holding up the page says "print" at first, and its real kind once it is there.
const styleTag = (tag, css) => {
  const media = /this\.media\s*=\s*["']([^"']*)/.exec(attr(tag, "onload"))?.[1] ?? attr(tag, "media");
  return `<style${media && media !== "all" ? ` media="${media.replace(/"/g, "&quot;")}"` : ""}>\n${css}\n</style>`;
};

// A script asks for these while it runs. They are only looked for in the files that are there.
const asked = new Set();
const FROM = /(?:^|[;}\n]|\*\/)\s*(?:import\s*(?:[\w$*{][^"'`;]*?\bfrom\s*)?|export\s*[*{][^"'`;]*?\bfrom\s*)["']([^"'\n]+)["']/g;
const imports = (js, base, module) => {
  const found = [...js.matchAll(/\bimport\s*\(\s*["'`]([^"'`\n]+)["'`]/g), ...(module ? js.matchAll(FROM) : [])];
  for (const [, ref] of found) {
    if (/^(https?:)?\/\//i.test(ref)) far.add(ref);
    const path = /^\.{0,2}\//.test(ref) && pathOf(ref, base);
    if (!path || asked.has(path) || !isFile(path)) continue;
    asked.add(path);
    outside(ref);
    imports(readFileSync(path, "utf8"), dirname(path), true);
  }
};

const late = [],
  coded = [];
let waits = false;
const packScript = (all, open, js) => {
  const src = attr(open, "src"),
    path = src && local(src),
    module = /^module$/i.test(attr(open, "type")),
    names = open.replace(/"[^"]*"|'[^']*'/g, '""'),
    async = /\sasync(?=[\s=>/])/i.test(names),
    defer = !async && /\sdefer(?=[\s=>/])/i.test(names),
    after = waits;
  if (!async && (module || (src && !path && defer))) waits = true;
  if (src && !path) return all;
  if (path) js = asText(path);
  if (/^importmap$/i.test(attr(open, "type")))
    for (const [, ref] of js.matchAll(/:\s*"([^"]+)"/g)) imports(`import("${ref}")`, here);
  else imports(js, path ? dirname(path) : here, module);
  mentions(js);
  if (!path) return all;
  // One that comes after a script that still waits has to wait as well, and a browser lets it if it has an address.
  if (defer && !module && after) {
    coded.push(js);
    const data = `data:text/javascript;charset=utf-8;base64,${Buffer.from(js).toString("base64")}`;
    return `${setAttrs(open, n => n === "src" && data)}</script>`;
  }
  // A script that mentions its own closing tag would end there.
  const body = js.replace(/<\/(script)/gi, "<\\/$1"),
    made = `${open.replace(ATTR, (a, n) => (n.toLowerCase() === "src" ? "" : a))}\n${body}\n</script>`;
  // Only a script with an address can wait for the page, so one that did goes to the end of it.
  if (module || !(defer || async)) return made;
  late.push(made);
  return "";
};

// Some links become a sheet only once the file is there: onload="this.rel='stylesheet'".
const isSheet = tag => /\bstylesheet\b/i.test(`${attr(tag, "rel")} ${attr(tag, "onload")}`);

const packTag = (tag, name) => {
  if (name === "link") {
    const rel = attr(tag, "rel"),
      href = attr(tag, "href");
    if (isSheet(tag)) {
      const path = local(href);
      return path ? styleTag(tag, sheet(asText(path), dirname(path), [path]).join("")) : tag;
    }
    // Asking early for a file is of no use once it is inside. A link to Google goes later, when its font is.
    if (/\b(preload|modulepreload|prefetch)\b/i.test(rel)) return href && !/fonts\.gstatic\.com/.test(href) && local(href) ? "" : tag;
    if (!/\bicon\b/i.test(rel)) return tag;
  }
  const shows = /^(img|source|image|feimage|video|audio|input)$/.test(name);
  return setAttrs(tag, (n, ref) => {
    if (n === "style") return /url\(|image-set\(/i.test(ref) ? packCss(ref, here) : null;
    if (shows && n === "srcset")
      return ref.replace(/(\S*[^\s,])((?:\s+[^\s,]+)?\s*(?:,|$))/g, (all, one, size) => {
        const path = local(one);
        return path ? asData(path) + size : all;
      });
    if (shows ? /^(src|href|xlink:href|poster)$/.test(n) : name === "link" && n === "href") {
      const path = local(ref);
      return path && asData(path);
    }
    // A page in a frame has files of its own, and no browser takes a part of a drawing from an address like ours.
    const stays = /^(iframe|frame|embed|object|track|use)$/.test(name) && /^(src|data|href|xlink:href)$/.test(n),
      leads = (/^(a|area)$/.test(name) && /^(xlink:)?href$/.test(n)) || /^data-/.test(n);
    if (stays ? local(ref) : leads && beside(ref)) outside(ref);
    if (/^on/.test(n)) mentions(ref);
  });
};

html = html.replace(PIECE, (all, open, raw, text, name) => {
  if (/^style$/i.test(raw)) return `${open}${sheet(text, here).join("")}</style>`;
  if (/^script$/i.test(raw)) return packScript(all, open, text);
  return name && all[1] !== "/" ? packTag(all, name.toLowerCase()) : all;
});
if (late.length) html = atEnd(html, late.join("\n"));

// ---------- fonts from Google ----------
// Every character the page may show: what is written, what is written as a code, and the common names of signs.
const NAMED = {
  larr: 0x2190, uarr: 0x2191, rarr: 0x2192, darr: 0x2193, harr: 0x2194, le: 0x2264, ge: 0x2265, ne: 0x2260,
  asymp: 0x2248, infin: 0x221e, radic: 0x221a, sum: 0x2211, prod: 0x220f, int: 0x222b, part: 0x2202, Delta: 0x394,
  delta: 0x3b4, pi: 0x3c0, sigma: 0x3c3, mu: 0x3bc, lambda: 0x3bb, theta: 0x3b8, alpha: 0x3b1, beta: 0x3b2,
  gamma: 0x3b3, Omega: 0x3a9, omega: 0x3c9, epsilon: 0x3b5, phi: 0x3c6, check: 0x2713
};

const written = [html.replace(/base64,[A-Za-z0-9+/=]+/g, ""), ...coded].join("\n");
const used = new Set([...written].map(c => c.codePointAt(0)));
for (const m of written.matchAll(/&#x([0-9a-f]+);|&#(\d+);|\\u\{?([0-9a-f]{4,6})\}?|\\([0-9a-f]{4,6})\b/gi))
  used.add(m[2] ? +m[2] : parseInt(m[1] || m[3] || m[4], 16));
for (const m of written.matchAll(/&(\w+);/g)) if (NAMED[m[1]]) used.add(NAMED[m[1]]);

const needed = range =>
  !range ||
  range.split(",").some(part => {
    const [a, b] = part.trim().replace(/^U\+/i, "").split("-"),
      lo = parseInt(a.replace(/\?/g, "0"), 16),
      hi = b ? parseInt(b, 16) : parseInt(a.replace(/\?/g, "F"), 16);
    for (const c of used) if (c >= lo && c <= hi) return true;
    return false;
  });

const get = async (url, as) => {
  // Google sends the small, current kind of font file only to a browser it knows.
  const r = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" },
    signal: AbortSignal.timeout(20_000)
  });
  if (!r.ok) throw new Error(`${r.status}`);
  return as === "text" ? r.text() : Buffer.from(await r.arrayBuffer());
};

// The file that a face names goes where its address stood. A face with an alphabet that no word needs is not wanted.
const FILE = /(?:https?:)?\/\/fonts\.gstatic\.com\/[^"')\s]+/gi;
const wanted = face => needed(/unicode-range\s*:\s*([^;}]+)/i.exec(face)?.[1]);
const files = new Map();
const filled = face =>
  swap(face, FILE, async ([src]) => {
    if (!files.has(src)) files.set(src, get(src.replace(/^\/\//, "https://")).then(d => d.toString("base64")));
    return `data:${MIME[extname(src)] || "font/woff2"};base64,${await files.get(src)}`;
  });

let left = 0;
async function fontCss(url) {
  url = url.replace(/^\/\//, "https://");
  const names = [...new URL(url).searchParams.getAll("family")].map(f => f.split(":")[0]),
    label = names.join(", ") || url;
  try {
    const css = await get(url, "text"),
      FACE = /@font-face\s*\{[^}]*\}/g,
      blocks = (css.match(FACE) || []).filter(wanted),
      rules = css.replace(FACE, "").replace(/\/\*[\s\S]*?\*\//g, "").trim(); // a sheet of icons brings a class for them
    if (!blocks.length) throw new Error("nothing in it for these words");
    const out = await Promise.all(blocks.map(filled));
    inside.push(...names);
    return [...out, rules].filter(Boolean).join("\n");
  } catch (e) {
    missing.push(`${label}: the font could not be fetched (${e.message}), so its link stays`);
    left++;
    return null;
  }
}

const swap = async (text, pattern, make) => {
  const found = [...text.matchAll(pattern)],
    made = await Promise.all(found.map(m => make(m)));
  let out = "",
    last = 0;
  found.forEach((m, i) => {
    out += text.slice(last, m.index) + (made[i] ?? m[0]);
    last = m.index + m[0].length;
  });
  return out + text.slice(last);
};

// A style may name the files of a typeface itself, instead of asking for Google's sheet.
async function ownFace([face]) {
  const theirs = face.match(FILE);
  if (!theirs) return face;
  for (const src of theirs) far.delete(src);
  if (face[0] === "/") return face; // a comment
  if (!wanted(face)) return "";
  const name = /font-family\s*:\s*["']?([^"';}]+)/i.exec(face)?.[1].trim() || "a typeface";
  try {
    const now = await filled(face);
    inside.push(name);
    return now;
  } catch (e) {
    missing.push(`${name}: the font could not be fetched (${e.message}), so its address stays`);
    left++;
    return face;
  }
}

// The faces go below the top of a sheet, so that any other @import stays where it is read.
const withFonts = async text => {
  const faces = [],
    css = await swap(text, /\/\*[\s\S]*?\*\/|@font-face\s*\{[^}]*\}/gi, ownFace),
    rest = await swap(css, IMPORT, async ([all, a, b, c, when]) => {
      const ref = a ?? b ?? c ?? "",
        face = /^(https?:)?\/\/fonts\.googleapis\.com\//i.test(ref) && (await fontCss(ref));
      if (!face) return all;
      faces.push(under(when.trim(), face));
      return "";
    });
  const top = TOP.exec(rest)[0];
  return faces.length ? [top, ...faces, rest.slice(top.length)].join("\n") : css;
};

html = await swap(html, PIECE, async ([all, open, raw, text, name]) => {
  if (/^style$/i.test(raw)) return `${open}${await withFonts(text)}</style>`;
  if (!/^link$/i.test(name) || !/^(https?:)?\/\/fonts\.googleapis\.com\//i.test(attr(all, "href"))) return all;
  if (!isSheet(all)) return "";
  const css = await fontCss(attr(all, "href"));
  return css && styleTag(all, css);
});

if (!left)
  html = html.replace(PIECE, (all, open, raw, text, name) =>
    /^link$/i.test(name) && /fonts\.(gstatic|googleapis)\.com/.test(attr(all, "href")) ? "" : all
  );

// ---------- showing a deck ----------
// The page is scaled so that one slide fits the window, and each slide gets the rest of the window as black around it.
const SHOW = `<style data-deck>
@media screen{
html.deck-on{zoom:var(--deck-fit,1);background:#000!important;scroll-snap-type:y mandatory;overflow-x:hidden}
html.deck-on.deck-tall{scroll-snap-type:none}
.deck-on body,.deck-holds{display:flex!important;flex-direction:column!important;align-items:center!important;gap:0!important;width:auto!important;max-width:none!important;margin:0!important;padding:0!important;background:none!important}
.deck-on [data-slide]{flex:none!important;margin:var(--deck-gap,0px) 0!important;scroll-snap-align:center}
.deck-on [data-slide]>aside{display:none!important}
#deck-says{all:initial;position:fixed;left:0;right:0;bottom:0;zoom:calc(1/var(--deck-fit,1));box-sizing:border-box;max-height:45vh;overflow:auto;padding:18px 24px;background:#fff;color:#111;font:18px/1.5 system-ui,sans-serif;white-space:pre-line}
#deck-says[hidden]{display:none}
}
@media print{html.deck-on,.deck-on body{background:none!important;margin:0!important}.deck-on [data-slide]{break-after:page;margin:0!important}.deck-on [data-slide]:last-of-type{break-after:auto}.deck-on [data-slide]>aside,#deck-says{display:none!important}}
</style>
<script data-deck>
(() => {
  let W = WIDTH, H = HEIGHT;
  const root = document.documentElement, all = [...document.querySelectorAll("section,.slide")];
  // What is seen behind each slide is read before the black takes its place: every picture and see-through colour, the
  // slide's own first, down to the nearest colour that hides the rest.
  const clear = c => /^rgba\\(.*, 0\\)$|\\/ 0\\)$|^transparent$/.test(c), thin = c => clear(c) || /^rgba|\\//.test(c);
  const behind = new Map(all.map(s => {
    const layers = [];
    let ground;
    for (let p = s; p && !ground; p = p.parentElement) {
      const c = getComputedStyle(p), colour = c.backgroundColor;
      if (c.backgroundImage !== "none") layers.push([c.backgroundImage, c.backgroundSize, c.backgroundPosition, c.backgroundRepeat]);
      if (!thin(colour)) ground = colour;
      else if (!clear(colour)) layers.push(["linear-gradient(" + colour + "," + colour + ")", "auto", "0% 0%", "repeat"]);
    }
    return [s, { layers, ground }];
  }));
  root.classList.add("deck-on");
  // The slides are the ones of the size the page gives them. Inner space can make them all a little larger than that.
  const like = (w, h) => all.filter(s => Math.abs(s.offsetWidth - w) < 3 && Math.abs(s.offsetHeight - h) < 3);
  let same = like(W, H);
  if (!same.length) {
    for (const s of all.filter(s => s.offsetWidth >= W && s.offsetHeight >= H)) {
      const set = like(s.offsetWidth, s.offsetHeight);
      if (set.length > same.length) [same, W, H] = [set, s.offsetWidth, s.offsetHeight];
    }
  }
  const slides = same.filter(s => !same.some(o => o !== s && o.contains(s)));
  if (!slides.length) return root.classList.remove("deck-on");
  for (const s of slides) {
    const c = getComputedStyle(s), { layers, ground = "#fff" } = behind.get(s);
    if (thin(c.backgroundColor)) {
      s.style.backgroundColor = ground;
      if (layers.length > (c.backgroundImage !== "none"))
        ["Image", "Size", "Position", "Repeat"].forEach((n, i) => { s.style["background" + n] = layers.map(l => l[i]).join(); });
    }
    s.setAttribute("data-slide", "");
    for (let p = s.parentElement; p && p !== document.body; p = p.parentElement) p.classList.add("deck-holds");
  }
  const page = document.createElement("style");
  page.textContent = "@page{size:" + W + "px " + H + "px;margin:0}";
  document.head.append(page);
  const says = document.createElement("div");
  says.id = "deck-says";
  says.hidden = true;
  document.body.append(says);
  let at = Math.min(slides.length, Math.max(1, parseInt(location.hash.slice(1)) || 1)) - 1;
  const tell = () => { says.textContent = [...slides[at].children].filter(e => e.tagName === "ASIDE").map(e => e.textContent.trim()).join("\\n") || "Nothing written for this slide."; };
  const go = (i, quiet) => {
    at = Math.max(0, Math.min(slides.length - 1, i));
    slides[at].scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    tell();
    if (!quiet) try { history.replaceState(null, "", "#" + (at + 1)); } catch {}
  };
  const fit = () => {
    const w = innerWidth, h = innerHeight, k = Math.min(w / W, h / H), tall = h > w;
    root.classList.toggle("deck-tall", tall);
    root.style.setProperty("--deck-fit", k);
    root.style.setProperty("--deck-gap", (tall ? 12 : Math.max(0, h - H * k) / 2) / k + "px");
    go(at, true);
  };
  addEventListener("resize", fit);
  // Scrolling by hand moves on once the slide it was at is out of sight. A tall window can show several.
  const shown = new Set();
  const watch = new IntersectionObserver(seen => {
    for (const e of seen) shown[e.isIntersecting ? "add" : "delete"](e.target);
    if (!shown.size || shown.has(slides[at])) return;
    at = slides.findIndex(s => shown.has(s));
    tell();
  }, { threshold: 0.6 });
  slides.forEach(s => watch.observe(s));
  const busy = e => e.target.closest?.("a,button,input,select,textarea,summary,[contenteditable],[tabindex]");
  addEventListener("keydown", e => {
    if (e.metaKey || e.ctrlKey || e.altKey || (busy(e) && !/^(Arrow(Left|Right)|Page)/.test(e.key))) return;
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, PageDown: at + 1, " ": at + (e.shiftKey ? -1 : 1), Enter: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, PageUp: at - 1, Backspace: at - 1, Home: 0, End: slides.length - 1 }[e.key];
    if (to !== undefined) go(to);
    else if (/^f$/i.test(e.key)) document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.().catch(() => {});
    else if (/^n$/i.test(e.key)) { says.hidden = !says.hidden; tell(); }
    else return;
    e.preventDefault();
  });
  addEventListener("click", e => { if (document.fullscreenElement && !busy(e)) go(at + 1); });
  fit();
  document.fonts?.ready.then(() => go(at, true));
})();
</script>`;

// ---------- is it a deck ----------
// The parts of the page, each with the one that holds it.
const parts = [];
let holds = null;
for (const [tag, , , , found] of html.matchAll(PIECE)) {
  const name = found?.toLowerCase();
  if (!name) continue;
  if (tag[1] === "/") {
    let p = holds;
    while (p && p.name !== name) p = p.up;
    if (p) holds = p.up;
    continue;
  }
  if (holds?.name === "p" && /^(section|div|main|article|header|footer|aside|h\d|p|ul|ol)$/.test(name)) holds = holds.up;
  const part = { name, tag, up: holds, id: attr(tag, "id"), classes: attr(tag, "class").split(/\s+/) };
  parts.push(part);
  if (!/^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/.test(name) && !tag.endsWith("/>")) holds = part;
}
const isIn = (p, q) => !!p.up && (p.up === q || isIn(p.up, q));

const commas = list => list.split(/,(?![^(]*\))/);

// Does a selector pick this part? One word of it at a time: a name, .class, #id, [attribute] or :state.
const fits = (part, word) =>
  (word.match(/\[[^\]]*\]|::?[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?|[.#]?[\w-]+|\*/g) || []).every(w => {
    if (w[0] === ".") return part.classes.includes(w.slice(1));
    if (w[0] === "#") return part.id === w.slice(1);
    if (w[0] === "[") return new RegExp(`\\s${/[\w-]+/.exec(w)?.[0]}(?=[\\s=>/])`, "i").test(part.tag);
    const [, state, inner] = /^:([\w-]+)\((.*)\)$/.exec(w) || [];
    if (/^(is|where|not)$/.test(state)) return commas(inner).some(x => fits(part, x.trim())) !== (state === "not");
    if (w[0] === ":") return w === ":root" ? part.name === "html" : !/^::|^:(before|after)/.test(w);
    return w === "*" || part.name === w.toLowerCase();
  });
const picks = (part, words) => {
  const last = words.at(-1),
    sign = /^[>+~]$/.test(words.at(-2)) ? words.at(-2) : "",
    rest = words.slice(0, sign ? -2 : -1);
  if (!fits(part, last)) return false;
  if (!rest.length) return true;
  if (sign === "+" || sign === "~") return parts.some(p => p !== part && p.up === part.up && picks(p, rest));
  for (let p = part.up; p; p = sign ? null : p.up) if (picks(p, rest)) return true;
  return false;
};
const words = selector =>
  selector
    .replace(/\((?:[^()]|\([^()]*\))*\)/g, m => m.replace(/\s+/g, ""))
    .replace(/\s*([>+~])\s*(?![^(]*\))/g, " $1 ")
    .trim()
    .split(/\s+/);

// Every rule that gives a width or a height in pixels, for a screen, with the rules it is written inside.
const css = [...html.matchAll(PIECE)]
  .filter(m => /^style$/i.test(m[2]) && !/^\s*print\s*$/i.test(attr(m[1], "media")))
  .map(m => m[3].replace(CSS, s => (s[0] === "/" || /[;{}]/.test(s) ? "" : s)))
  .join("\n");
// The first value of a name counts, because the later ones are for other screens.
const named = new Map([...css.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)].reverse().map(m => [m[1], m[2].trim()]));
const pixels = (text, side) => {
  const all = text.replace(/var\(\s*(--[\w-]+)\s*(?:,([^()]*))?\)/g, (_, n, or) => named.get(n) ?? or ?? "");
  return +new RegExp(`(?<![-\\w])(?:${side})\\s*:\\s*(\\d+)px`, "i").exec(all)?.[1] || 0;
};
// Some slides are only told how high they are at least.
const HIGH = "height|min-height";
const rules = [],
  open = [];
let run = "";
for (const [bit] of css.matchAll(/[{};]|[^{};]+/g)) {
  if (bit === "{") {
    const outer = open.at(-1)?.selectors || [""],
      own = run.trim();
    const full = x => outer.map(o => (x.includes("&") ? x.replaceAll("&", o) : `${o} ${x}`).trim());
    open.push({
      text: "",
      paper: open.at(-1)?.paper || /^@media\s+(only\s+)?print\b[^,]*$/i.test(own),
      selectors: own[0] === "@" ? outer : commas(own).flatMap(full)
    });
  } else if (open.length) open.at(-1).text += run + ";";
  if (bit === "}" && open.length) {
    const { text, paper, selectors } = open.pop(),
      w = pixels(text, "width"),
      h = pixels(text, HIGH);
    if ((w || h) && !paper) rules.push({ w, h, selectors: selectors.filter(Boolean).map(words) });
  }
  run = /[{};]/.test(bit) ? "" : bit;
}

// A deck gives its slides one fixed size: 1920 by 1080, or another of the same kind. They are most of the sections there
// are, and a single one stands next to nothing that belongs to an ordinary page.
const isSize = p => [1920, 1280, 1080, 960].includes(p.w) && [1080, 720, 1350, 1920, 540].includes(p.h);
const isSlide = p => p.name === "section" || p.classes.includes("slide");
const scripts = [...html.matchAll(PIECE)].filter(m => /^script$/i.test(m[2])).map(m => m[3]);
const slideSize = () => {
  const all = parts.filter(isSlide);
  for (const p of all) {
    // A slide may also take its size from a frame that holds nothing else like it.
    const framed = all.length > 1 && p.up && !all.some(q => q !== p && q.up === p.up);
    for (const q of framed ? [p.up, p] : [p]) {
      const own = attr(q.tag, "style"),
        found = rules.filter(r => r.selectors.some(s => picks(q, s)));
      for (const r of [...found, { w: pixels(own, "width"), h: pixels(own, HIGH) }]) {
        p.w = r.w || p.w;
        p.h = r.h || p.h;
      }
    }
  }
  const sized = all.filter(isSize),
    slides = sized.filter(p => !sized.some(q => isIn(p, q))),
    others = all.filter(p => !isSize(p) && !slides.some(q => isIn(p, q) || isIn(q, p)));
  if (!slides.length) {
    // The slides may be written by a script, and then only the rule for them can be seen.
    const made = scripts.some(js => /<section\b|\bslide\b|["']section["']/.test(js));
    const theirs = r => r.selectors.some(s => /^section\b|\.slide(?![\w-])/.test(s.at(-1)));
    return made && !others.length && rules.find(r => isSize(r) && theirs(r));
  }
  const beside = p => /^(header|main|footer)$/.test(p.name) && slides.some(s => s.up === p.up);
  if (others.length >= slides.length || (slides.length === 1 && parts.some(beside))) return null;
  const alike = p => slides.filter(q => q.w === p.w && q.h === p.h).length;
  return slides.reduce((a, b) => (alike(b) > alike(a) ? b : a));
};

const size = !/@page\b[^{]*\{[^}]*\b(letter|a4|a5|legal)\b/i.test(css) && slideSize();
let deck = "";
if (size) {
  if (/requestFullscreen/.test(written)) deck = "It has a way of its own to be shown, so that was left alone.";
  else {
    const show = SHOW.replace("WIDTH", size.w).replace("HEIGHT", size.h);
    html = atEnd(html, show);
    deck = "Deck: fits any window. Arrow keys, space or a clicker move on, F fills the screen, N shows the notes, and it prints one slide to a page.";
  }
}

try {
  mkdirSync(dirname(resolve(to)), { recursive: true });
  writeFileSync(to, html);
} catch (e) {
  console.error(`bespoke pack: Nothing was written. ${e.message}`);
  process.exit(2);
}
const now = inside.length ? `with ${[...new Set(inside)].slice(0, 12).join(", ")} inside` : `nothing ${missing.length ? "could" : "had to"} be put inside`;
console.log(
  [
    `${to}: ${Math.round(html.length / 1024)} KB, ${now}.`,
    deck,
    ...[...new Set(missing)].map(m => `  ✗ ${m}`),
    ...[...far].map(u => `  · still needs the internet for ${u}`)
  ].filter(Boolean).join("\n")
);
process.exit(missing.length ? 1 : 0);
