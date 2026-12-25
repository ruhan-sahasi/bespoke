// PowerPoint brings its own typefaces, which a browser cannot see. This finds them and lends them to the page,
// so a slide drawn in HTML shows the same face PowerPoint will use.
import { closeSync, existsSync, openSync, readFileSync, readdirSync, readSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";

const FOLDERS = [
  "/Applications/Microsoft PowerPoint.app/Contents/Resources/DFonts",
  join(homedir(), "Applications/Microsoft PowerPoint.app/Contents/Resources/DFonts"),
  "/Applications/Microsoft Word.app/Contents/Resources/DFonts",
];
const SYSTEM = ["/System/Library/Fonts/Supplemental", "/Library/Fonts", join(homedir(), "Library/Fonts")];

// Read just enough of a font file to learn its family, weight and slope.
function describe(path) {
  const fd = openSync(path, "r");
  try {
    const at = (pos, len) => {
      const b = Buffer.alloc(len);
      readSync(fd, b, 0, len, pos);
      return b;
    };

    let start = 0;
    const head = at(0, 16);
    if (head.toString("latin1", 0, 4) === "ttcf") start = head.readUInt32BE(12);

    // A font file starts with a list of its tables: a name of four letters, then where it is and how long.
    const n = at(start, 12).readUInt16BE(4),
      dir = at(start + 12, n * 16),
      table = {};
    for (let i = 0; i < n; i++)
      table[dir.toString("latin1", i * 16, i * 16 + 4)] = [dir.readUInt32BE(i * 16 + 8), dir.readUInt32BE(i * 16 + 12)];
    if (!table.name) return null;
    const t = at(...table.name),
      count = t.readUInt16BE(2),
      base = t.readUInt16BE(4),
      names = {};

    // Name 1 is the family and name 2 the style. Only the English ones, as Windows or a Mac would read them.
    for (let i = 0; i < count; i++) {
      const o = 6 + i * 12,
        platform = t.readUInt16BE(o),
        lang = t.readUInt16BE(o + 4),
        id = t.readUInt16BE(o + 6),
        len = t.readUInt16BE(o + 8),
        off = base + t.readUInt16BE(o + 10);
      if (![1, 2, 16, 17].includes(id) || (platform === 3 && lang !== 0x409) || (platform === 1 && lang !== 0))
        continue;
      const raw = t.subarray(off, off + len);
      const text = platform === 1 ? raw.toString("latin1") : Buffer.from(raw).swap16().toString("utf16le");
      if (platform === 3 || !names[id]) names[id] = text;
    }

    const os2 = table["OS/2"] ? at(table["OS/2"][0], 64) : null,
      sel = os2 ? os2.readUInt16BE(62) : 0;
    return {
      family: names[1],
      bold: !!(sel & 32) || /bold/i.test(names[2] || ""),
      italic: !!(sel & 1) || /italic|oblique/i.test(names[2] || "")
    };
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

let known = null;

export function officeFonts() {
  if (known) return known;
  const folder = FOLDERS.find(f => existsSync(f));
  if (!folder) return (known = new Map());
  const cache = join(tmpdir(), "bespoke-office-fonts.json"),
    stamp = `2 ${statSync(folder).mtimeMs}`;
  try {
    const c = JSON.parse(readFileSync(cache, "utf8"));
    if (c.stamp === stamp) return (known = new Map(c.fonts));
  } catch {}
  known = new Map();
  for (const f of readdirSync(folder)) {
    if (!/\.(ttf|ttc|otf)$/i.test(f)) continue;
    const d = describe(join(folder, f));
    if (!d?.family) continue;
    const key = d.family.toLowerCase();
    if (!known.has(key)) known.set(key, { family: d.family, files: [] });
    known.get(key).files.push({ path: join(folder, f), bold: d.bold, italic: d.italic });
  }

  // Some faces come with macOS, and PowerPoint adds only their italics (Arial Narrow, Trebuchet). Lent alone, these would
  // slant every word, so the upright ones are fetched from there.
  const lacks = f => !f.files.some(x => !x.bold && !x.italic),
    short = [...known.values()].filter(lacks);
  for (const at of SYSTEM.filter(f => existsSync(f)))
    for (const f of readdirSync(at)) {
      if (!/\.(ttf|ttc|otf)$/i.test(f) || !short.some(s => f.toLowerCase().startsWith(s.family.toLowerCase().split(" ")[0]))) continue;
      const d = describe(join(at, f)),
        s = short.find(s => s.family.toLowerCase() === d?.family?.toLowerCase());
      if (s && !s.files.some(x => x.bold === d.bold && x.italic === d.italic)) s.files.push({ path: join(at, f), bold: d.bold, italic: d.italic });
    }

  try {
    writeFileSync(cache, JSON.stringify({ stamp, fonts: [...known] }));
  } catch {}
  return known;
}

// Lend the page any Office face it names. Returns the families lent.
export async function lendOfficeFonts(page) {
  const all = officeFonts();
  if (!all.size) return [];
  const named = await page.eval(`(() => { const s = new Set(); for (const el of document.querySelectorAll("*")) for (const f of getComputedStyle(el).fontFamily.split(",")) s.add(f.trim().replace(/^["']|["']$/g, "")); return [...s]; })()`);
  const lent = named.map(n => all.get(n.toLowerCase())).filter(Boolean);
  if (!lent.length) return [];
  const css = lent
    .flatMap(f => f.files.map(x => `@font-face{font-family:${JSON.stringify(f.family)};src:url(${JSON.stringify(pathToFileURL(x.path).href)});font-weight:${x.bold ? 700 : 400};font-style:${x.italic ? "italic" : "normal"}}`))
    .join("");
  await page.eval(`(async () => { const s = document.createElement("style"); s.id = "bespoke-office-fonts"; s.textContent = ${JSON.stringify(css)}; document.head.prepend(s); document.body.offsetHeight; await document.fonts.ready; await Promise.all([...document.fonts].map(f => f.status === "loading" ? f.loaded.catch(() => {}) : 0)); })()`);
  await new Promise(r => setTimeout(r, 120));
  return lent.map(f => f.family);
}
