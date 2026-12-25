// Quick Look, which draws a deck on a Mac, makes mistakes that would be blamed on the deck. This readies a slide for it,
// and afterwards puts right what it still got wrong, from what the file says. One unit is one point.
import { chartSvg } from "./chart.mjs";
import { all, colourOf, fillOf, find, kid, kids, parse } from "./ooxml.mjs";

// It leaves charts out. A text box stands on the slide where a chart was, so that the drawing can take its place and its
// turn among the shapes.
const chart = "BESPOKECHART",
  standIn = (n, frame) =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${9000 + n}" name="chart"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm>${frame}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="800"/><a:t>${chart}${n}</a:t></a:r></a:p></p:txBody></p:sp>`;

// It sets raised and lowered letters like the rest, so they carry a sign that is taken off again.
const raised = "\ue0f0",
  lowered = "\ue0f1";

const bare = s => s.replace(/[\s\u00a0\ue0f0\ue0f1]+/g, "");

// A number of a list as PowerPoint writes it.
const ROMAN = { m: 1000, cm: 900, d: 500, cd: 400, c: 100, xc: 90, l: 50, xl: 40, x: 10, ix: 9, v: 5, iv: 4, i: 1 };
function numeral(type, n) {
  let text = `${n}`;
  if (/^alpha/.test(type)) text = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26));
  if (/^roman/.test(type)) {
    text = "";
    for (const [letters, worth] of Object.entries(ROMAN))
      for (; n >= worth; n -= worth) text += letters;
  }
  return /Uc/.test(type) ? text.toUpperCase() : text;
}

// It counts the paragraphs of every text box from one. The file says where to start, and like paragraphs run on from
// there.
function counted(body) {
  const how = all(body, "p").map(p => {
    const { type, startAt = 1 } = kid(p, "pPr", "buAutoNum")?.attrs || {};
    return type && { type, startAt, like: `${type} ${startAt} ${kid(p, "pPr").attrs.lvl}` };
  });
  return how.map((h, i) => {
    let first = i;
    while (h && how[first - 1]?.like === h.like) first--;
    return h ? numeral(h.type, +h.startAt + i - first) : "";
  });
}

// What the page has to know about a shape or picture that Quick Look gets wrong.
function describe(n, place, theme) {
  const pr = kid(n, "spPr"),
    form = kid(pr, "xfrm"),
    [o, e] = [kid(form, "off")?.attrs, kid(form, "ext")?.attrs];
  if (!o || !e) return null; // it takes its place from the layout
  const box = place([+o.x, +o.y, +e.cx, +e.cy]).map(v => +(v / 12700).toFixed(2)),
    kind = kid(pr, "prstGeom")?.attrs.prst,
    turn = ((+form.attrs.rot || 0) / 60000 + 360) % 360;

  if (n.name === "pic") {
    const cut = kid(n, "blipFill", "srcRect")?.attrs || {},
      sides = ["t", "r", "b", "l"].map(k => (+cut[k] || 0) / 100000),
      round = +(find(kid(pr, "prstGeom"), "gd")?.attrs.fmla?.match(/\d+/)?.[0] ?? 16667) / 100000,
      s = {
        pic: true, box, turn,
        cut: sides.some(v => v > 0.001) && sides.every(v => v >= 0) && sides,
        radius: kind === "ellipse" ? "50%" : kind === "roundRect" ? `${+(Math.min(box[2], box[3]) * round).toFixed(1)}px` : "",
        fade: +(find(kid(n, "blipFill", "blip"), "alphaModFix")?.attrs.amt ?? 100000) / 100000,
        flip: ["flipH", "flipV"].map(k => (/^(1|true)$/.test(form.attrs[k]) ? -1 : 1))
      };
    return s.cut || s.radius || s.turn || s.fade < 1 || s.flip.includes(-1) ? s : null;
  }

  const body = kid(n, "txBody"),
    how = kid(body, "bodyPr")?.attrs || {},
    said = all(body, "t").map(t => bare(t.text)).find(Boolean)?.slice(0, 60),
    ln = kid(pr, "ln"),
    colour = kind === "rect" && ln && fillOf(ln, theme),
    s = {
      box, turn, said,
      line: colour && colour.c !== "none" ? [+((ln.attrs.w ?? 9525) / 12700).toFixed(2), colour.c] : null,
      up: { vert270: -90, vert: 90 }[how.vert] || 0,
      single: how.wrap === "none",
      numbers: counted(body)
    };
  return s.line || (said && (turn || s.up || s.single || s.numbers.some(Boolean))) ? s : null;
}

// The columns and rows of a table, and for each cell that shows its margins and the width they leave for its words.
function gridOf(table) {
  const usual = { marT: 45720, marR: 91440, marB: 45720, marL: 91440 },
    cols = kids(kid(table, "tblGrid"), "gridCol").map(c => c.attrs.w / 12700);
  const cell = (tc, at) => {
    if ([tc.attrs.hMerge, tc.attrs.vMerge].some(v => /^(1|true)$/.test(v))) return []; // another cell lies over it
    const own = kid(tc, "tcPr")?.attrs,
      margin = Object.entries(usual).map(([k, v]) => (own?.[k] ?? v) / 12700),
      wide = cols.slice(at, at + (+tc.attrs.gridSpan || 1)).reduce((sum, w) => sum + w, 0);
    return { margin, w: Math.max(0, wide - margin[1] - margin[3]) };
  };
  return { cols, rows: kids(table, "tr").map(tr => ({ h: tr.attrs.h / 12700, cells: kids(tr, "tc").flatMap(cell) })) };
}

// Gives the slide as Quick Look should get it, its charts drawn, and what has to be put right on the page afterwards.
export async function ready(xml, theme, chartPart) {
  const charts = [],
    tables = [];

  for (const [frame] of xml.matchAll(/<p:graphicFrame\b[\s\S]*?<\/p:graphicFrame>/g)) {
    // It makes a table as tall as its frame and shares that out evenly, cuts the columns down to whole points and gives
    // all cells the same margins. PowerPoint goes by the rows, the columns and the cells.
    const table = find(parse(frame), "tbl");
    if (table) tables.push(gridOf(table));

    const id = frame.match(/<c:chart\b[^>]*\br:id="([^"]+)"/)?.[1],
      place = frame.match(/<p:xfrm\b[^>]*>([\s\S]*?)<\/p:xfrm>/)?.[1],
      [, w, h] = place?.match(/<a:ext cx="(\d+)" cy="(\d+)"/) || [];
    if (!id || !w) continue;
    try {
      charts.push(chartSvg(await chartPart(id), theme, w / 12700, h / 12700));
      xml = xml.replace(frame, () => standIn(charts.length - 1, place));
    } catch {} // a chart that cannot be read is left out, as it would be anyway
  }

  // It draws an outline in black when the colour is one of the theme's.
  xml = xml.replace(/<a:schemeClr\b[^>]*?(?:\/>|>[\s\S]*?<\/a:schemeClr>)/g, c => {
    const node = parse(c).kids[0];
    if (!theme.colours[node.attrs.val]) return c;
    const { c: hex, a } = colourOf(node, theme);
    return `<a:srgbClr val="${hex.slice(1).toUpperCase()}">${a < 1 ? `<a:alpha val="${Math.round(a * 100000)}"/>` : ""}</a:srgbClr>`;
  });
  xml = xml.replace(/<a:r>[\s\S]*?<\/a:r>/g, r => {
    const off = +r.match(/<a:rPr\b[^>]*?\bbaseline="(-?\d+)"/)?.[1] || 0;
    return off ? r.replace("<a:t>", `<a:t>${off > 0 ? raised : lowered}`) : r;
  });

  // Every shape and picture, those in groups at the place the group gives them.
  const shapes = [],
    walk = (n, place) => {
      for (const k of n?.kids || []) {
        if (k.name === "sp" || k.name === "pic") shapes.push(describe(k, place, theme));
        if (k.name !== "grpSp") continue;
        const form = kid(k, "grpSpPr", "xfrm"),
          [o, e, co, ce] = ["off", "ext", "chOff", "chExt"].map(p => kid(form, p)?.attrs),
          [sx, sy] = ce ? [e.cx / (+ce.cx || 1), e.cy / (+ce.cy || 1)] : [1, 1];
        walk(k, co ? ([x, y, w, h]) => place([+o.x + (x - co.x) * sx, +o.y + (y - co.y) * sy, w * sx, h * sy]) : place);
      }
    };
  walk(find(parse(xml), "spTree"), box => box);
  return { xml, charts, wrong: { shapes: shapes.filter(Boolean), tables } };
}

// It leaves the margins of a text box around it instead of taking them off its size, so words in the middle or at the foot
// sit too low and too far right. Words that are too many spill over evenly when they are in the middle, not all below.
export const mendStyle = css =>
  css
    .replace(
      /margin-top:([\d.]+)px; margin-left:([\d.]+)px; margin-bottom:([\d.]+)px; margin-right:([\d.]+)px; display:table;( top:-10000; left:0;)? width:([\d.]+); height:([\d.]+);( position:absolute;)?/g,
      (_, t, l, b, r, foot, w, h) =>
        `margin:${t}px ${r}px ${b}px ${l}px; display:flex; flex-direction:column; justify-content:${foot ? "flex-end" : "center"}; width:${Math.max(0, w - l - r)}px; height:${Math.max(0, h - (foot ? 10000 : 0) - t - b)}px;`
    )
    .replace(/display:table-cell; vertical-align:(?:middle|bottom);/g, "");

export const putCharts = (html, charts) =>
  html.replace(new RegExp(`<p\\b[^>]*>(?:<span\\b[^>]*>)?${chart}(\\d+)(?:</span>)?</p>`, "g"), (_, n) => charts[n]);

// Runs in the page, once, with what is wrong on each slide.
function mendPage(slides) {
  const n = v => parseFloat(v) || 0,
    set = (e, box) => ["left", "top", "width", "height"].forEach((k, i) => (e.style[k] = `${box[i]}px`)),
    bare = s => s.replace(/[\s\u00a0\ue0f0\ue0f1]+/g, "");

  document.querySelectorAll("div.slide").forEach((slide, i) => {
    const free = new Set(slide.children);
    const take = (tag, box, also) => {
      for (const e of free) {
        const s = e.style;
        if (e.tagName !== tag || ![s.left, s.top, s.width, s.height].every((v, k) => Math.abs(n(v) - box[k]) < 1.5) || !also(e)) continue;
        free.delete(e);
        return e;
      }
    };

    const { shapes = [], tables = [] } = slides[i] || {};
    slide.querySelectorAll("table").forEach((e, k) => {
      const { cols, rows } = tables[k] || {};
      if (rows?.length !== e.rows.length) return;
      e.style.height = "auto";
      e.style.tableLayout = "fixed";
      e.style.width = `${cols.reduce((sum, w) => sum + w, 0)}px`;
      e.querySelectorAll("col").forEach((col, c) => (col.style.width = `${cols[c]}px`));
      rows.forEach(({ h, cells }, r) => {
        const row = e.rows[r];
        row.style.height = `${h}px`;
        if (cells.length !== row.cells.length) return;
        cells.forEach(({ margin, w }, c) => {
          const cell = row.cells[c],
            { style } = cell.firstElementChild;
          cell.style.padding = 0;
          style.margin = margin.map(v => `${v}px`).join(" ");
          style.width = `${w + 0.2}px`; // a file may round both margins by a twentieth of a point
        });
      });
    });

    for (const s of shapes) {
      const [x, y, w, h] = s.box;
      if (s.pic) {
        let e = take("IMG", s.box, () => true);
        if (!e) continue;
        if (s.cut) {
          const [t, r, b, l] = s.cut,
            frame = document.createElement("div"),
            [fw, fh] = [w / (1 - l - r), h / (1 - t - b)];
          frame.style.cssText = "position:absolute;overflow:hidden";
          e.replaceWith(frame);
          frame.append(e);
          set(frame, s.box);
          set(e, [-l * fw, -t * fh, fw, fh]);
        }
        if (s.fade < 1) e.style.opacity = s.fade;
        if (s.cut) e = e.parentElement;
        e.style.borderRadius = s.radius;
        if (s.turn || s.flip.includes(-1)) e.style.transform = `rotate(${s.turn}deg) scale(${s.flip})`;
        continue;
      }

      const ours = e => (s.said ? bare(e.textContent).includes(s.said) : /solid|dash|dot/.test(e.style.borderStyle)),
        across = [x + w / 2 - h / 2, y + h / 2 - w / 2, h, w], // where it puts something turned on its side
        e = take("DIV", s.box, ours) || (s.turn && take("DIV", across, ours));
      if (!e) continue;
      const marks = [...e.querySelectorAll("p")].map(p => p.firstElementChild);
      if (marks.length === s.numbers.length)
        s.numbers.forEach((n, i) => {
          if (n && marks[i]) marks[i].textContent = marks[i].textContent.replace(/[\da-z]+/i, n);
        });
      const inner = e.firstElementChild,
        c = inner && getComputedStyle(inner),
        side = c && ["Top", "Right", "Bottom", "Left"].map(k => n(c[`margin${k}`]));

      if (inner && s.said && (s.turn || s.up || s.single)) {
        const [t, r, b, l] = side,
          [iw, ih] = [w - l - r, h - t - b],
          size = s.up ? [l + (iw - ih) / 2, t + (ih - iw) / 2, ih, iw] : [l, t, iw, ih];
        inner.style.cssText = `position:absolute;margin:0;display:flex;flex-direction:column;justify-content:${c.display === "flex" ? c.justifyContent : "flex-start"}`;
        set(inner, size);
        if (s.up) inner.style.transform = `rotate(${s.up}deg)`;
        if (s.turn) {
          set(e, s.box);
          e.style.transform = `rotate(${s.turn}deg)`;
        }
        if (s.single) {
          const align = getComputedStyle(inner.querySelector("p")).textAlign;
          inner.style.whiteSpace = "nowrap";
          if (inner.children.length > 1) {
            const all = document.createElement("div");
            all.append(...inner.childNodes);
            inner.append(all);
          }
          inner.style.alignItems = { center: "center", right: "flex-end" }[align] || "flex-start";
        }
      }

      // Every outline comes out one thin line, whatever its thickness.
      if (s.line && /solid|dash|dot/.test(e.style.borderStyle)) {
        const [wide, colour] = s.line;
        e.style.borderWidth = `${wide}px`;
        e.style.borderColor = colour;
        set(e, [x - wide / 2, y - wide / 2, w - wide, h - wide]);
        if (inner && getComputedStyle(inner).position !== "absolute")
          ["Top", "Right", "Bottom", "Left"].forEach((k, j) => (inner.style[`margin${k}`] = `${side[j] - wide / 2}px`));
        else if (inner) {
          inner.style.left = `${n(inner.style.left) - wide / 2}px`;
          inner.style.top = `${n(inner.style.top) - wide / 2}px`;
        }
      }
    }
  });

  // The mark before a line stands one step too far left, and after a number the words start too far right.
  for (const p of document.querySelectorAll("div.slide p")) {
    const dot = p.firstElementChild,
      step = -n(getComputedStyle(p).textIndent);
    if (step > 0 && dot && n(getComputedStyle(dot).marginLeft) < 0)
      dot.style.cssText = `display:inline-block;margin-left:0;padding-right:0;text-indent:0;white-space:nowrap;min-width:${step}px`;
  }

  const walk = document.createTreeWalker(document.body, 4),
    off = [];
  while (walk.nextNode()) if (/[\ue0f0\ue0f1]/.test(walk.currentNode.data)) off.push(walk.currentNode);
  for (const t of off) {
    const e = t.parentElement,
      up = t.data.includes("\ue0f0");
    t.data = t.data.replace(/[\ue0f0\ue0f1]/g, "");
    e.style.fontSize = `${n(getComputedStyle(e).fontSize) * (2 / 3)}px`;
    e.style.position = "relative";
    e.style.top = up ? "-.45em" : ".25em";
  }
}

export const mendScript = slides =>
  `<script>(${mendPage})(${JSON.stringify(slides).replace(/</g, "\\u003c")})</script>`;
