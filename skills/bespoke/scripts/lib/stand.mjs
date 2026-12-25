// An .svg file opened by itself is no page: it has no body, and nothing on it could be measured. So a drawing is given a small
// page to stand on.
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { PX } from "./paper.mjs";
import { address } from "./sources.mjs";

const HUGE = 5000; // the longer side of the largest sheet there is, and a little more

// The drawing in a file as it goes into a page, and its size in CSS pixels. One that gives no size, or one that depends on its
// page, stands at the size of its viewBox.
export function drawing(path) {
  const svg = readFileSync(path, "utf8").replace(/^\s*<\?xml[^>]*>|<!DOCTYPE[^>]*>/gi, ""),
    [tag] = /<svg\b[^>]*>/i.exec(svg) || [];
  if (!tag) throw new Error(`There is no drawing in ${basename(path)}. Give an .svg file with an <svg> in it.`);
  const own = ["width", "height"].map(k => new RegExp(`\\s${k}\\s*=\\s*["']\\s*([\\d.]+)(${Object.keys(PX).join("|")})?\\s*["']`, "i").exec(tag)),
    box = /viewBox\s*=\s*["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i.exec(tag),
    full = own.every(Boolean) ? own.map(([, n, unit = "px"]) => n * PX[unit.toLowerCase()]) : box ? box.slice(1).map(Number) : [300, 150],
    [w, h] = full.map(px => px * Math.min(1, HUGE / Math.max(...full))),
    bare = tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, "");
  return { w, h, svg: svg.replace(tag, () => bare.replace(/<svg/i, `<svg width="${w}" height="${h}"${box ? "" : ` viewBox="0 0 ${full.join(" ")}"`}`)) };
}

// The same source with that page in its place, which goes into `dir`. Printed, it is one sheet as large as the drawing.
export function stand(source, dir) {
  const { w, h, svg } = drawing(source.path),
    file = join(dir, "stand.html");
  writeFileSync(
    file,
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=${Math.ceil(w)}"><title>${source.name}</title><base href="${address(source.path)}">` +
      `<style>@page{size:${w}px ${h}px;margin:0}body{margin:0;background:#fff}figure{margin:0}svg{display:block}</style><figure>${svg}</figure>`
  );
  return { ...source, url: pathToFileURL(file).href, frame: [Math.ceil(w), Math.min(Math.ceil(h), 1300)] };
}
