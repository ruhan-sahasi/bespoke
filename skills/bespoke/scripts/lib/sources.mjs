// Turns whatever was made (page, URL, slide folder, .pptx, .pdf) into something Chrome can open.
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, extname, join, posix, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { folder } from "./chrome.mjs";
import { themeOf } from "./ooxml.mjs";
import { mendScript, mendStyle, putCharts, ready } from "./quicklook.mjs";

const run = (cmd, args, opts = {}) =>
  new Promise((ok, fail) =>
    execFile(cmd, args, { maxBuffer: 1 << 26, timeout: 120_000, ...opts }, (e, out, err) =>
      (e ? fail(new Error((err || e.message).toString().split("\n")[0])) : ok(out))
    )
  );

const has = cmd => {
  try {
    execFileSync(process.platform === "win32" ? "where" : "which", [cmd], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

// A folder for what is needed only while a script runs. It goes when the script ends, unless it is to stay.
const passing = [];
export function scratch(name, { stay = false } = {}) {
  const dir = folder(name);
  if (!stay && !passing.length) // a script that is stopped ends without a word, unless it listens for that
    for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(sig, () => process.exit(130));
  if (!stay) passing.push(dir);
  return dir;
}
process.on("exit", () => {
  for (const dir of passing)
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {} // a leftover folder is no reason to fail
});

// Of a PDF only the pages are drawn whose number is wanted.
export async function open(target, wanted) {
  if (/^https?:\/\//i.test(target)) return { url: target, name: new URL(target).hostname, type: "url" };
  const path = resolve(target);
  if (!existsSync(path)) throw new Error(`Nothing at ${target}`);
  if (statSync(path).isDirectory()) return openSlideFolder(path);
  const ext = extname(path).toLowerCase(),
    name = basename(path, ext);
  if ([".html", ".htm", ".svg", ".xhtml"].includes(ext))
    return { url: pathToFileURL(path).href, path, name, type: ext === ".svg" ? "svg" : "html" };
  if (ext === ".pptx" || ext === ".potx") return openPptx(path, name, wanted);
  if (ext === ".pdf") return { path, name, type: "pdf", pages: await rasterPdf(path, wanted) };
  if ([".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)) return { path, name, type: "image", pages: [path] };
  throw new Error(
    `Cannot open ${ext || "this"} files. Give an .html or .svg file, a URL, a .pptx, a .pdf, or a folder of slides.`
  );
}

// What kind of thing it is, when nobody says.
export function guess(s) {
  if (s.selector) return "slides";
  if (s.type !== "html") return "page";
  const text = readFileSync(s.path, "utf8");
  // A deck often has a rule for printing too, so slides come first.
  if (/<style data-deck|class="[^"]*\bslide\b/.test(text) || /(?<![-\w])width:\s*1920px/.test(text)) return "slides";
  if (/@page\b/.test(text)) return "print";
  return "page";
}

// The address of a file, as it is written in a page.
export const address = path => pathToFileURL(path).href.replace(/&/g, "&amp;");

// A Claude Slides folder: project/deck.json, project/deck.css, project/slides/<id>.html.
function openSlideFolder(dir) {
  const root = existsSync(join(dir, "project", "slides")) ? join(dir, "project") : dir;
  const slides = join(root, "slides");
  if (!existsSync(slides)) {
    if (existsSync(join(dir, "index.html")))
      return {
        url: pathToFileURL(join(dir, "index.html")).href,
        path: join(dir, "index.html"),
        name: basename(dir),
        type: "html"
      };
    throw new Error(`${dir} has neither slides/ nor index.html`);
  }

  let deck = {};
  try {
    deck = JSON.parse(readFileSync(join(root, "deck.json"), "utf8"));
  } catch {}
  const files = readdirSync(slides).filter(f => f.endsWith(".html")).map(f => f.replace(/\.html$/, ""));
  const order = [
    ...(deck.order || []).filter(id => files.includes(id)),
    ...files.filter(id => !(deck.order || []).includes(id)).sort()
  ];
  const [a, b] = String(deck.size || "16:9").split(":").map(Number),
    W = a >= b ? Math.round(1080 * a / b) : 1080,
    H = a >= b ? 1080 : Math.round(1080 * b / a);
  const sheet = join(root, "deck.css"),
    css = existsSync(sheet) ? readFileSync(sheet, "utf8") : "";
  const links = Object.values(deck.faces || {})
    .filter(f => f.href)
    .map(f => `<link rel="stylesheet" href="${f.href}">`)
    .join("");
  const body = order.map(id => readFileSync(join(slides, `${id}.html`), "utf8")).join("\n");

  // Stands in for the style sheet that Claude Slides adds by itself. What the speaker says is not on the slide.
  const base = `*{margin:0}body{margin:0;font-family:Arial,sans-serif}section{position:relative;width:${W}px;height:${H}px;box-sizing:border-box;overflow:hidden;font-size:32px}h1{font-size:96px;font-weight:600}h2{font-size:64px;font-weight:600}h3{font-size:44px;font-weight:600}p,li{font-size:inherit}table{border-collapse:collapse}td,th{padding:.35em .6em;text-align:left;border-bottom:1px solid currentColor}x-shape,x-icon,x-connector{display:block}x-shape[kind=ellipse]{border-radius:50%}x-shape[kind=diamond]{clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}x-icon{background:currentColor;border-radius:20%}aside{display:none!important}`;
  // This page lies somewhere else, but what a slide names lies beside the slide, and what deck.css names beside deck.css.
  const out = join(scratch("deck"), "deck.html"),
    linked = css && `<link rel="stylesheet" href="${address(sheet)}">`;
  writeFileSync(out, `<!doctype html><html lang="en"><meta charset="utf-8"><base href="${address(`${slides}/`)}"><meta name="viewport" content="width=${W}"><title>${deck.title || basename(dir)}</title>${links}<style>${base}</style>${linked}<body>${body}</body></html>`);

  // Properties Claude Slides drops when it reads a deck.
  const styled = css + body.replace(/<aside[\s\S]*?<\/aside>|data-[a-z-]+="[^"]*"/g, "");
  const lost = [
    ["z-index", /z-index\s*:/],
    ["float", /float\s*:/],
    ["clip-path or mask (outside keyframes)", /(?<!@keyframes[^}]*)(clip-path|mask)\s*:(?!\s*none)/],
    ["background url()", /background[^;:{}]*:[^;{}]*url\(/],
    ["conic-gradient", /conic-gradient/],
    ["grid-template-areas", /grid-template-areas|grid-area/],
    ["text-wrap: balance", /text-wrap\s*:\s*balance/],
    ["<text> inside <svg>", /<text[\s>]/],
    ["columns", /(^|[;{\s])columns\s*:/],
    [":is, :where, :has or attribute selectors", /:(is|where|has)\(|\[[a-z-]+(=|\])[^{}]*\{/]
  ]
    .filter(([, re]) => re.test(styled))
    .map(([n]) => n);
  return {
    url: pathToFileURL(out).href,
    path: root,
    name: deck.title || basename(dir),
    type: "deck-folder",
    frame: [W, H],
    selector: "body > section",
    lost
  };
}

// Does up to n things at a time.
async function pool(n, list, work) {
  const queue = [...list.entries()],
    out = [];
  await Promise.all(
    Array.from({ length: n }, async () => {
      for (let next; (next = queue.shift());) out[next[0]] = await work(next[1], next[0]);
    })
  );
  return out;
}

// The parts of a deck, what each of them refers to, and its slides in the order they are shown in.
async function unzip(path) {
  const JSZip = createRequire(import.meta.url)("../vendor/jszip.cjs"),
    bytes = readFileSync(path),
    zip = await JSZip.loadAsync(bytes).catch(() => {
      throw new Error(`${basename(path)} could not be opened. The file is damaged, or it asks for a password.`);
    }),
    read = n => zip.file(n)?.async("string") ?? "",
    targets = async rels =>
      [...(await read(rels)).matchAll(/<Relationship\b[^>]*>/g)].map(([r]) => ({
        id: r.match(/\bId="([^"]+)"/)?.[1],
        part: posix.join(dirname(dirname(rels)), r.match(/\bTarget="([^"]+)"/)?.[1] || "").replace(/^.*\/(?=ppt\/)/, "")
      }));

  const pres = await read("ppt/presentation.xml"),
    list = pres.match(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>/)?.[0],
    entries = list?.match(/<p:sldId\b[^>]*?(?:\/>|>[\s\S]*?<\/p:sldId>)/g) || [],
    parts = await targets("ppt/_rels/presentation.xml.rels"),
    relsOf = part => posix.join(posix.dirname(part), "_rels", `${posix.basename(part)}.rels`),
    slides = entries.map(e => parts.find(r => r.id === e.match(/r:id="([^"]+)"/)?.[1])?.part);
  return { JSZip, bytes, zip, read, targets, pres, list, entries, relsOf, slides };
}

// Neither Quick Look nor LibreOffice draws a hidden slide, and then those after it would be taken for the ones before them.
// So the copy that is drawn shows every slide, and the hidden ones are named.
async function showAll(path, copy) {
  const { bytes, zip, read, slides } = await unzip(path),
    hidden = [];
  for (const [i, part] of slides.entries()) {
    const xml = part ? await read(part) : "",
      shown = xml.replace(/(<p:sld\b[^>]*?)\s+show=(["'])(?:0|false)\2/, "$1");
    if (shown === xml) continue;
    zip.file(part, shown);
    hidden.push(i + 1);
  }
  writeFileSync(copy, hidden.length ? await zip.generateAsync({ type: "nodebuffer", compression: "STORE" }) : bytes);
  return hidden;
}

// One copy of the deck for each slide, holding that slide alone and only the media it uses, readied for Quick Look.
async function oneSlideEach(path, dir) {
  const { JSZip, bytes, zip, read, targets, pres, list, entries, relsOf, slides } = await unzip(path);
  if (!slides.length || slides.some(s => !s)) return [{ file: path, charts: [], wrong: {} }];

  // A slide's theme is that of its master, two steps away.
  const next = async (part, kind) => (await targets(relsOf(part))).find(r => r.part.includes(`/${kind}/`))?.part,
    themeFor = async slide => {
      const layout = await next(slide, "slideLayouts"),
        master = layout && (await next(layout, "slideMasters")),
        theme = master && (await next(master, "theme"));
      return themeOf(await read(theme || "ppt/theme/theme1.xml"), master ? await read(master) : "");
    };
  const readied = async slide => {
    const rels = await targets(relsOf(slide));
    return ready(await read(slide), await themeFor(slide), id => read(rels.find(r => r.id === id)?.part));
  };

  const uses = await Promise.all(slides.map(async s => new Set((await targets(relsOf(s))).map(r => r.part)))),
    mine = new Set(slides.map(relsOf)),
    shared = new Set();
  for (const n of Object.keys(zip.files))
    if (n.endsWith(".rels") && !mine.has(n)) for (const r of await targets(n)) shared.add(r.part);

  return pool(2, entries, async (entry, i) => {
    const one = await JSZip.loadAsync(bytes),
      out = join(dir, `s${i + 1}.pptx`),
      { xml, charts, wrong } = await readied(slides[i]);
    one.file(slides[i], xml);
    for (const [k, set] of uses.entries())
      if (k !== i)
        for (const part of set)
          if (part.startsWith("ppt/media/") && !uses[i].has(part) && !shared.has(part)) one.remove(part);
    one.file(
      "ppt/presentation.xml",
      pres.replace(list, `<p:sldIdLst>${entry}</p:sldIdLst>`).replace(/<p14:sectionLst\b[\s\S]*?<\/p14:sectionLst>/, "")
    );
    writeFileSync(out, await one.generateAsync({ type: "nodebuffer", compression: "STORE" }));
    return { file: out, charts, wrong };
  });
}

// PowerPoint. macOS Quick Look turns a slide into positioned HTML, so the same audit works on it; elsewhere LibreOffice makes a PDF.
// Given a whole deck, Quick Look puts pictures of one slide on another, a different few each time, so it gets one slide at a time.
async function openPptx(path, name, wanted) {
  const dir = scratch("pptx"),
    copy = join(dir, "deck.pptx"),
    hidden = await showAll(path, copy);
  if (process.platform === "darwin") {
    const files = await oneSlideEach(copy, dir);
    const drawn = await pool(3, files, async ({ file, ...rest }) => {
      const folder = join(dir, `${basename(file)}.qlpreview`),
        page = join(folder, "Preview.html");
      for (let tries = 0; tries < 3 && !existsSync(page); tries++)
        await run("qlmanage", ["-p", "-o", dir, file]).catch(() => {});
      const html = existsSync(page) ? readFileSync(page, "utf8") : "";
      return /<div class="slide"/.test(html) ? { folder, ...rest, html } : null;
    });
    const missed = drawn.findIndex(d => !d);
    if (missed >= 0 && !has("soffice") && !has("libreoffice"))
      throw new Error(
        `Quick Look did not draw slide ${missed + 1}. Run this again when the computer is less busy; if it fails again, the file is damaged.`
      );
    if (missed < 0) {
      // Quick Look hands over drawings as PDF, which Chrome will not show in an <img>.
      const pdfs = drawn.flatMap(d => readdirSync(d.folder).filter(f => /\.pdf$/i.test(f)).map(f => join(d.folder, f)));
      await pool(6, pdfs, f =>
        run("sips", [
          "-s", "format", "png", "--resampleHeightWidthMax", "1400", f, "--out", f.replace(/\.pdf$/i, ".conv.png")
        ]).catch(() => {})
      );

      // Every preview numbers its styles from zero, so each slide's get a name of their own.
      const body = drawn.map(({ folder, charts, html }, i) =>
        putCharts(html, charts)
          .slice(html.indexOf("<body>") + 6)
          .replace(/<\/body>[\s\S]*$/, "")
          .replace(/<style[^>]*>[\s\S]*?<\/style>/g, css => mendStyle(css).replace(/\.s(?=\d+\b)/g, `.p${i}s`))
          .replace(/ class="([^"]*)"/g, (_, c) => ` class="${c.replace(/\bs(?=\d+\b)/g, `p${i}s`)}"`)
          .replace(/ src="(?!data:)([^"]+)"/g, (_, f) => ` src="${basename(folder)}/${f.replace(/\.pdf$/i, ".conv.png")}"`)
          .replace(/<div class="loading-slide"[^>]*><\/div>/g, "")
      );

      // It takes a font's normal line to be 1.2 times the letter size. PowerPoint uses the font's own, which is often more.
      // It also sets the spacing on the paragraph, so words in a second face grow the line, which they do not in PowerPoint.
      const spacing = `<script>for (const p of document.querySelectorAll("div.slide p")) {
        const set = getComputedStyle(p), share = parseFloat(set.getPropertyValue("--share")), given = set.lineHeight, spans = [...p.children];
        if (!given.endsWith("px") || !spans.some(e => e.textContent.trim())) continue;
        for (const e of spans) {
          let h = e.textContent.trim() ? given : 0;
          if (h && share) {
            const x = e.appendChild(document.createElement("span"));
            x.style.cssText = "display:inline-block;line-height:normal"; x.textContent = "x";
            h = share * Math.max(x.getBoundingClientRect().height, 1.2 * parseFloat(getComputedStyle(e).fontSize)) + "px";
            x.remove();
          }
          e.dataset.h = h;
        }
        p.style.lineHeight = 0;
        for (const e of spans) { e.style.lineHeight = e.dataset.h; delete e.dataset.h; }
      }</script>`;
      const head = drawn[0].html.slice(0, drawn[0].html.indexOf("</head>")),
        own = "<style>body{background:#fff!important;margin:0}div.slide{margin:0!important;box-shadow:none!important;-webkit-box-shadow:none!important}</style>",
        html = `${head}${own}</head><body>${body.join("")}${mendScript(drawn.map(d => d.wrong))}${spacing}</body></html>`.replace(
          /line-height:(\d*\.\d+);/g,
          (all, n) => `${all} --share:${(n / 1.2).toFixed(4)};`
        );
      const out = join(dir, "slides.html"),
        m = html.match(/div\.slide, div\.loading-slide \{ width: (\d+)(?:px)?; height: (\d+)/);
      writeFileSync(out, html);
      return {
        url: pathToFileURL(out).href,
        path,
        name,
        type: "pptx",
        selector: "div.slide",
        frame: m ? [+m[1], +m[2]] : [960, 540],
        hidden
      };
    }
  }

  if (has("soffice") || has("libreoffice")) {
    await run(has("soffice") ? "soffice" : "libreoffice", ["--headless", "--convert-to", "pdf", "--outdir", dir, copy]);
    return { path, name, type: "pdf", from: "pptx", pages: await rasterPdf(join(dir, "deck.pdf"), wanted), hidden };
  }
  throw new Error(
    "Cannot draw .pptx here: it needs macOS or LibreOffice. Check the HTML the deck was built from instead."
  );
}

// Numbers that follow each other, as the first and the last of them: 2, 5, 6 and 7 are [2, 2] and [5, 7].
const spans = (numbers, longest = Infinity) =>
  numbers.reduce((all, n) => {
    const last = all.at(-1);
    if (last?.[1] === n - 1 && n - last[0] < longest) last[1] = n;
    else all.push([n, n]);
    return all;
  }, []);

export const spelled = numbers => spans(numbers).map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`)).join(", ");

// What reads a PDF: poppler when it is there, or else what every Mac has. The latter keeps the memory of every page it has
// drawn, about 20 MB for each, until it ends, so it is started again after a few of them.
const DPI = 132,
  MAC = `ObjC.import("PDFKit");ObjC.import("AppKit");function run([pdf,dir,from,to]){const d=$.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(pdf)),k=${DPI}/72;if(d.isLocked)return 0;for(let i=+from;i<=+to;i++){const p=d.pageAtIndex(i-1),r=p.boundsForBox($.kPDFDisplayBoxMediaBox),m=p.thumbnailOfSizeForBox($.NSMakeSize(r.size.width*k,r.size.height*k),$.kPDFDisplayBoxMediaBox),b=$.NSBitmapImageRep.imageRepWithData(m.TIFFRepresentation);b.representationUsingTypeProperties($.NSBitmapImageFileTypePNG,$()).writeToFileAtomically(dir+"/p-"+i+".png",true)}return d.pageCount}`,
  mac = (pdf, dir, from, to, timeout = 120_000) => run("osascript", ["-l", "JavaScript", "-e", MAC, pdf, dir, `${from}`, `${to}`], { timeout }),
  readers = {
    poppler: {
      count: async pdf => /^Pages:\s*(\d+)/m.exec(await run("pdfinfo", [pdf]))?.[1],
      draw: (pdf, dir, from, to, timeout) => run("pdftoppm", ["-r", `${DPI}`, "-png", "-f", `${from}`, "-l", `${to}`, pdf, join(dir, "p")], { timeout })
    },
    mac: { count: pdf => mac(pdf, "", 1, 0), draw: mac, most: 5 }
  };

// One picture for each page that is wanted, in their order. The list also says how many pages the file holds, the number of
// each page that is in it, and which are missing because they could not be drawn in two minutes.
export async function rasterPdf(pdf, wanted = () => true) {
  const reader = has("pdftoppm") && has("pdfinfo") ? readers.poppler : process.platform === "darwin" && readers.mac;
  if (!reader) throw new Error("No PDF renderer found. Install poppler (pdftoppm).");
  const dir = scratch("pdf"),
    held = +(await reader.count(pdf).catch(() => 0)) || 0,
    asked = Array.from({ length: held }, (_, i) => i + 1).filter(n => wanted(n)),
    until = Date.now() + 120_000;
  if (!held) throw new Error(`No page of ${basename(pdf)} could be drawn. The file is damaged, or it asks for a password.`);
  for (const [from, to] of spans(asked, reader.most)) {
    const left = until - Date.now();
    if (left > 0) await reader.draw(pdf, dir, from, to, left).catch(() => {});
  }

  // When the time is over, the page that is being written then ends too early.
  const whole = f => readFileSync(join(dir, f)).subarray(-8, -4).toString() === "IEND",
    drawn = new Map(readdirSync(dir).filter(f => f.endsWith(".png") && whole(f)).map(f => [parseInt(f.match(/(\d+)\.png$/)[1]), join(dir, f)])),
    numbers = asked.filter(n => drawn.has(n)),
    missing = asked.filter(n => !drawn.has(n));
  if (missing.length && !numbers.length)
    throw new Error(`Page${missing.length > 1 ? "s" : ""} ${spelled(missing)} of ${basename(pdf)} could not be drawn. Run this again when the computer is less busy; if it fails again, the file is damaged.`);
  return Object.assign(numbers.map(n => drawn.get(n)), { held, numbers, missing });
}

export const ensureDir = d => (mkdirSync(d, { recursive: true }), d);
