// Colour maths and just enough PNG reading to sample a screenshot.
import { inflateSync } from "node:zlib";

export function decodePng(buf) {
  let o = 8,
    w = 0,
    h = 0,
    type = 6;
  const parts = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o),
      kind = buf.toString("latin1", o + 4, o + 8),
      d = buf.subarray(o + 8, o + 8 + len);
    if (kind === "IHDR") {
      w = d.readUInt32BE(0);
      h = d.readUInt32BE(4);
      type = d[9];
      if (d[8] !== 8) throw new Error("8-bit PNG only");
    } else if (kind === "IDAT") parts.push(d);
    else if (kind === "IEND") break;
    o += 12 + len;
  }

  // Bytes to a pixel: colour with transparency, colour, or grey.
  const n = type === 6 ? 4 : type === 2 ? 3 : type === 0 ? 1 : 0;
  if (!n) throw new Error("unsupported PNG colour type");
  const raw = inflateSync(Buffer.concat(parts)),
    stride = w * n,
    out = Buffer.allocUnsafe(h * stride);

  // The first byte of a row says how it was packed: as differences from the pixel before, the row above, or both.
  for (let y = 0, p = 0; y < h; y++) {
    const f = raw[p++],
      row = y * stride,
      up = row - stride;
    for (let x = 0; x < stride; x++, p++) {
      const a = x >= n ? out[row + x - n] : 0,
        b = y ? out[up + x] : 0,
        c = x >= n && y ? out[up + x - n] : 0;
      let v = raw[p];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const q = a + b - c,
          pa = Math.abs(q - a),
          pb = Math.abs(q - b),
          pc = Math.abs(q - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[row + x] = v & 255;
    }
  }

  return {
    w,
    h,
    n,
    data: out,

    at(x, y) {
      const i = (Math.min(h - 1, Math.max(0, y | 0)) * w + Math.min(w - 1, Math.max(0, x | 0))) * n;
      return n === 1 ? [out[i], out[i], out[i]] : [out[i], out[i + 1], out[i + 2]];
    }
  };
}

// From the numbers in a file (sRGB) to amounts of light; gam goes back.
const lin = v => {
  v /= 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

const gam = v =>
  Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));

export const luminance = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);

export const contrast = (a, b) => {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

// OKLCH describes a colour as the eye sees it: L lightness, C strength, h hue in degrees.
export function oklch([r, g, b]) {
  const R = lin(r),
    G = lin(g),
    B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B),
    m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B),
    s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    C = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, C), h: (Math.atan2(C, A) * 180 / Math.PI + 360) % 360 };
}

export function fromOklch({ L, C, h }) {
  const a = C * Math.cos(h * Math.PI / 180),
    b = C * Math.sin(h * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  ];
  return { rgb: rgb.map(gam), inGamut: rgb.every(v => v > -0.002 && v < 1.002) };
}

export const hex = c => "#" + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, "0")).join("");

export const parseHex = s => {
  const h = s.replace("#", "");
  const f = h.length === 3 ? [...h].map(c => c + c).join("") : h;
  return [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16));
};

export const hueGap = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

export function hueName({ L, C, h }) {
  if (C < 0.022) return L > 0.93 ? "white" : L < 0.22 ? "black" : "grey";
  return [
    [15, "pink"], [36, "red"], [75, "orange"], [115, "yellow"], [165, "green"], [220, "teal"], [280, "blue"],
    [318, "purple"], [345, "magenta"], [361, "pink"]
  ].find(([u]) => h < u)[1];
}

// Colours by area. Samples a grid, buckets coarsely, then merges buckets a person would call the same colour.
export function palette(img, { step = 0 } = {}) {
  const s = step || Math.max(1, Math.round(Math.sqrt(img.w * img.h / 60000))),
    bins = new Map();
  let total = 0;
  for (let y = 0; y < img.h; y += s)
    for (let x = 0; x < img.w; x += s) {
      const c = img.at(x, y),
        k = (c[0] >> 3) << 10 | (c[1] >> 3) << 5 | c[2] >> 3;
      total++;
      const b = bins.get(k);
      if (b) {
        b.n++;
        b.r += c[0];
        b.g += c[1];
        b.b += c[2];
      } else bins.set(k, { n: 1, r: c[0], g: c[1], b: c[2] });
    }

  const list = [...bins.values()]
      .sort((a, b) => b.n - a.n)
      .slice(0, 400)
      .map(b => ({ n: b.n, rgb: [b.r / b.n, b.g / b.n, b.b / b.n] })),
    out = [];
  for (const b of list) {
    const o = oklch(b.rgb),
      near = out.find(p =>
        Math.abs(p.o.L - o.L) < 0.06 &&
        Math.hypot(
          p.o.C * Math.cos(p.o.h / 57.3) - o.C * Math.cos(o.h / 57.3),
          p.o.C * Math.sin(p.o.h / 57.3) - o.C * Math.sin(o.h / 57.3)
        ) < 0.035
      );
    if (near) near.n += b.n;
    else out.push({ n: b.n, rgb: b.rgb.map(Math.round), o });
  }

  return out
    .sort((a, b) => b.n - a.n)
    .map(p => ({ rgb: p.rgb, hex: hex(p.rgb), share: +(p.n / total).toFixed(4), ...p.o }));
}

// Makes every word invisible and nothing else, so that a picture shows only what is behind the words.
// The text colour itself stays, because fills and borders may be painted in it (currentColor), and so does an outline
// painted under a word in a drawing, because it is there to clear the ground around the word.
const HIDE = `*,*::before,*::after,*::placeholder{-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important;text-decoration-color:transparent!important;-webkit-text-stroke-color:transparent!important;transition:none!important}*::marker{color:transparent!important}svg text,svg tspan{fill:transparent!important}svg :is(text,tspan):not([data-bespoke-clear]){stroke:transparent!important}`;
export const hideWords = `(() => {
  for (const e of document.querySelectorAll("svg text, svg tspan")) {
    const s = getComputedStyle(e);
    if (s.paintOrder.startsWith("stroke") && parseFloat(s.strokeWidth) > 1) e.setAttribute("data-bespoke-clear", "");
  }
  const s = document.createElement("style");
  s.id = "bespoke-hide";
  s.textContent = ${JSON.stringify(HIDE)};
  document.head.append(s);
})()`;
export const showWords = `(() => {
  document.getElementById("bespoke-hide").remove();
  for (const e of document.querySelectorAll("[data-bespoke-clear]")) e.removeAttribute("data-bespoke-clear");
})()`;
