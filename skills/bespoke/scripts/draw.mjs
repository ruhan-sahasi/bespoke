// Drawing functions that return SVG paths, for Node 22 and browsers.
// HELP is the whole manual. `node draw.mjs --help` prints it.
export const HELP = `draw.mjs: pictures as SVG paths. All cutting is calculated: no clip paths, gradients or filters, so pictures survive PDF and PowerPoint.

FIRST
  A point is [x, y], and y runs down. Angles are in degrees: 0 points right, 90 points down.
  A line or a shape is a list of points or any path string. A list of such lists is a shape with holes.
  Where a shape is asked for, a bare list of points closes by itself, with straight sides. For curve, brush, along and the path in clip
  it is an open line: to close it there, pass poly(points) or curve(points, { close: true }).
  A function returns a path string, to colour with fill (F) or stroke (S), unless its line has "->" and says what else.
  Options come last, in { }, shown here with their defaults: leave out what you do not change. The same seed gives the same picture.
  tone is how dark: a number from 0 (paper) to 1 (ink), a function (x, y) => number, or "round": lit from the top left like a solid body.
  gap is the distance between lines or dots. Start with the width of the picture / 80.

LINES
  curve(points, { close: false })                         F S  smooth line through all the points; a point written twice is a corner
  brush(line, width, { taper: 0.2, wobble: 0, close: false, seed: 1 })  F  pen or brush stroke. width: a number, a list along the line [1, 6, 2], or t => number
      brush and along run a smooth line through bare points. brush gives every piece of a path its own stroke; along and curve take one piece
  along(line, { step: 4, count: 0, close: false })        -> points [x, y, angle], evenly spaced, to set things along a line
  mirror(half, x)                                         -> points: half an outline, from top to bottom, and its mirror image in the upright line at x
SHAPES
  poly(points, { round: 0, open: false })                 F S  straight sides, corners rounded with that radius
  oval(x, y, rx, ry, { turn: 0, from: 0, to: 360 })       -> points of an ellipse, or of the part between two angles; fill and stroke take them as they are
  sector(x, y, inner, outer, from, to)                    F    slice of a ring, or of a pie when inner is 0; -90 is twelve o'clock. This is a path, not points
  clip(path, shape)                                       F S  what lies inside the shape; closed paths stay areas, open lines and bare points stay lines
  distance(shape)                                         -> (x, y) => distance to the outline, above 0 inside; for rims, halos, water lines
TONE
  hatch(shape, { gap: 5, angle: 45, tone: 1, wobble: 0, seed: 1 })           S  pen lines, fewer where the tone is lighter
  engrave(shape, { gap: 5, angle: 20, tone: "round", bend: 0.5, seed: 1 })   F  lines that swell with the tone and bend over the form
  stipple(shape, { gap: 3, size: 0.9, tone: "round", seed: 1 })              F  dots of a fine pen, denser where it is dark
  halftone(shape, { gap: 7, angle: 45, tone: "round" })                      F  dots of a printing screen, larger where it is dark
  carve(shape, { gap: 7, length: 24, angle: 20, tone: "round", seed: 1 })    F  linocut cuts, larger where it is light: fill them with the paper colour
  gouge(from, to, width, bend)                                               F  one such cut
      angle in hatch, engrave and carve: a number, a list [45, -30] to cross lines, or (x, y) => degrees to let them flow
  shade(shape, { light: [-1, -1, 1], bulge: 1 })          -> the tone behind "round", for other light ([1, -1, 1] is top right) or to mix with your own
  scatter(shape, { gap: 12, tone: 1, edge: 0, seed: 1 })  -> points, random but even, at least edge away from the outline
GROUND AND MATERIAL
  contours(height, box, levels = 8, { step })             -> [{ level, d (F), line (S) }], lowest first. height: (x, y) => number; levels: how many, or a list
  stones(shape, { size: 30, gap: 3, flat: 1.5, seed: 1 }) -> [path (F)], one for each stone, to tint each; fill the shape with mortar first
  wood(shape, { gap: 8, angle: 0, knots: [], end: null, seed: 1 })           F  grain of a plank, knots [[x, y, radius]]; end: [x, y] gives the rings of a log
  waves(box, { rows: 6, height: 16, length: 90, seed: 1 }) -> [{ d (F), line (S) }], far to near; draw a boat between two of them
  noise(x, y, seed, octaves)                              -> smooth chance from -1 to 1; divide by the size of the bumps: noise(x / 40, y / 40)
      box is [x, y, width, height]; contours takes a shape as well
SPACE (here y runs up, and z comes towards you)
  camera({ yaw: 35, pitch: 25, scale: 1, at: [0, 0], distance: 0 })          -> cam([x, y, z]) => [x, y, nearness]. at: where [0, 0, 0] lands; distance: 600 gives perspective
  boxes(cam, [[x, y, z, w, h, d], ...])                   -> visible faces { d (F), tone, side, box, points } in drawing order: fill(f.d, mix(light, dark, f.tone))
  extrude(cam, shape, depth, { at: [0, 0, 0], flat: false }) -> the same for any outline, standing with y up; flat: true lays it down as a ground plan
  project(places, box, { pad: 0 })                        -> at(lon, lat) => [x, y]: a map that fits the box; at.km: the length of 1 km
      places: all points [[lon, lat], ...] of a coast, or two corners [[west, south], [east, north]]; for the Pacific [[120, -50], [-70, 60]]. No map data is included
PEOPLE (from the side, facing right)
  figure(pose, { height: 100, at: [0, 0], left: false, hair: "short" })      -> parts { kind, far, d (F), line (S) } in drawing order. at: the ground under the hips
      pose: stand walk run sit work kneel reach point carry push. hair: short long bun. kind: skin top legs shoes hair face (face has only a line)
      draw them: parts.map(p => (p.d && fill(p.d, colours[p.kind])) + stroke(p.line, ink)). Places for props: parts.hand .handFar .seat .head
      own pose, 0 hanging down, 90 forward: { lean: 10, head: 0, armNear: [20, 80], armFar: [5, 20], legNear: [25, 13], legFar: [-13, -43] }
CHARTS AND LABELS
  scale([0, 80], [40, 440])                               -> value => place
  ticks(from, to, about = 5)                              -> round numbers for an axis, about so many
  leader(from, to, { width: 1, dot: 2.4, angle: 45 })     F    line from a label to a part: level, then slanting, with a dot at the end
COLOUR, CHANCE, OUTPUT
  mix(a, b, t = 0.5)                                      -> "#rrggbb" between two such colours
  random(seed)                                            -> r() from 0 to 1, r(a, b) between two numbers, r.pick(list)
  fill(shape, colour, more)   stroke(path, colour, width = 1, more)   svg(width, height, parts, label)    -> SVG text. more: attributes, 'opacity=".5"'

FOUR MANNERS (choose one for the whole piece). s and shadowSide are closed paths, such as poly(points) or curve(points, { close: true })
  flat       fill(s, colour) + fill(clip(shadowSide, s), mix(colour, dark, 0.25))
  pen        fill(brush(s, 2, { wobble: 0.5 }), ink) + stroke(hatch(s, { gap: 3, tone: "round", wobble: 0.4 }), ink, 0.7)
  engraving  fill(s, paper) + fill(engrave(s, { gap: 3 }), ink) + stroke(s, ink, 1)
  linocut    fill(s, ink) + fill(carve(s, { gap: 6 }), paper)

EXAMPLE
import { writeFileSync } from "node:fs";
import { brush, curve, engrave, fill, leader, mirror, oval, stroke, svg } from "./draw.mjs";
const ink = "#2b1d16", paper = "#f4ead6";
const pear = curve(mirror([[108, 50], [122, 56], [131, 84], [147, 112], [167, 146], [162, 188], [136, 210], [108, 207]], 108), { close: true });
const leaf = curve([[114, 44], [114, 44], [136, 20], [174, 18], [174, 18], [152, 44]], { close: true });
writeFileSync("pear.svg", svg(240, 240, [
  fill("M0 0H240V240H0Z", paper),
  fill(engrave(oval(136, 209, 88, 12), { gap: 2.6, angle: 0, tone: 0.6 }), ink),
  fill(pear, "#e2b23e"), fill(engrave(pear, { gap: 3 }), ink), stroke(pear, ink, 1.4),
  fill(leaf, "#86a35a"), fill(engrave(leaf, { gap: 2.4, angle: 70 }), ink), stroke(leaf, ink, 1.2),
  fill(brush([[108, 58], [109, 42], [119, 22]], [4, 3, 6], { taper: 0 }), ink),
  fill(leader([44, 92], [94, 124], { width: 0.8 }), ink), '<text x="22" y="95" font-size="9">Pear</text>',
], "An engraved pear"));`;

const { abs, ceil, cos, floor, hypot, max, min, sin, sqrt } = Math;
const RAD = Math.PI / 180;
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo = 0, hi = 1) => max(lo, min(hi, v));
const sum = list => list.reduce((s, v) => s + v, 0);
const least = list => list.reduce((a, b) => min(a, b), Infinity);
const most = list => list.reduce((a, b) => max(a, b), -Infinity);

const ease = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// Points: how far apart, part of the way from one to the other, and at a distance r in the direction a.
const far = (a, b) => hypot(b[0] - a[0], b[1] - a[1]);
const between = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const polar = (x, y, r, a) => [x + r * cos(a * RAD), y + r * sin(a * RAD)];

// ---------------- mistakes: name the function, show what came in, say what to pass
const show = v => {
  if (typeof v === "function") return "a function";
  const plain = (_, x) => (typeof x === "number" && !Number.isFinite(x) ? `${x}` : x);
  return String(JSON.stringify(v, plain)).slice(0, 70);
};

const fail = (fn, text) => {
  throw new TypeError(`${fn}: ${text}`);
};

const need = (fn, name, v, above = -Infinity) =>
  Number.isFinite(v) && v > above ? v : fail(fn, `${name} must be a number${above > -Infinity ? ` above ${above}` : ""}, got ${show(v)}`);
const all = (v, k) => Array.isArray(v) && v.length >= k && v.every(Number.isFinite);
const pair = (fn, name, v) => (all(v, 2) ? v : fail(fn, `${name} is a place [x, y], got ${show(v)}`));
const boxOf = (fn, v) =>
  all(v, 4) && v[2] > 0 && v[3] > 0 ? v : fail(fn, `the box is [x, y, width, height] with sizes above 0, got ${show(v)}`);
// Options that must be above 0, and options that may be something else than a number although their default is one.
const ABOVE0 = new Set(["gap", "size", "length", "step", "scale", "height", "rows", "width", "flat"]);
const FREE = new Set(["tone", "angle", "taper"]);

// The options given, over the defaults in base. A name that is not in base is a mistake worth stopping for.
function opts(fn, given = {}, base) {
  if (given === null || typeof given !== "object" || Array.isArray(given)) {
    const [name, value] = Object.entries(base)[0];
    fail(fn, `the last argument is an object of options such as { ${name}: ${show(value)} }, got ${show(given)}`);
  }
  for (const [k, v] of Object.entries(given)) {
    if (!(k in base)) fail(fn, `there is no option "${k}". The options are ${Object.keys(base).join(", ")}`);
    if (typeof base[k] === "number" && !FREE.has(k)) need(fn, k, v, ABOVE0.has(k) ? 0 : undefined);
  }
  return { ...base, ...given };
}

// ---------------- points to path text
const r2 = v => Math.round(v * 100) / 100;
const n = v => {
  if (!Number.isFinite(v)) fail("draw", `a coordinate came out as ${v}; look for a missing number in what you passed`);
  return String(r2(v) || 0).replace(/^(-?)0\./, "$1.");
};
const nums = a => a.map(n).join(" ").replace(/ -/g, "-");

// Steps are [end] for a straight line or [handle, handle, end]. They run between rounded places, so rounding never adds up.
function chain(start, steps, close) {
  let x = r2(start[0]), y = r2(start[1]), s = "M" + nums([x, y]), was = "";
  for (const q of steps) {
    const e = q[q.length - 1], X = r2(e[0]), Y = r2(e[1]), op = q.length > 1 ? "c" : "l";
    if (X === x && Y === y) continue;
    const t = nums([...q.slice(0, -1).flatMap(p => [p[0] - x, p[1] - y]), X - x, Y - y]);
    s += op !== was ? op + t : t[0] === "-" ? t : " " + t;
    was = op;
    x = X;
    y = Y;
  }
  return s + (close ? "Z" : "");
}

// Straight lines through the points of p; closed rings.
function trail(p, close) {
  const steps = p.slice(1).map(q => [q]);
  return chain(p[0], steps, close);
}
const trails = rings => rings.map(r => trail(r, true)).join("");

// Leaves out the points that sit within e of the straight line between their neighbours.
function thin(p, e, i = 0, j = p.length - 1) {
  if (j - i < 2) return p.slice(i, j + 1);
  const [x, y] = p[i], dx = p[j][0] - x, dy = p[j][1] - y, L = hypot(dx, dy);
  let worst = e, k = 0;
  for (let q = i + 1; q < j; q++) {
    const d = L < 1e-6 ? far(p[q], p[i]) : abs(dx * (y - p[q][1]) - (x - p[q][0]) * dy) / L;
    if (d > worst) {
      worst = d;
      k = q;
    }
  }
  return k ? [...thin(p, e, i, k), ...thin(p, e, k, j).slice(1)] : [p[i], p[j]];
}

// A dense line as smooth curves, as few as stay within e of it, each starting in the direction the line really has. Sharp turns stay sharp.
function fit(p, e, close) {
  const N = p.length, M = close ? N : N - 1;
  const at = i => p[close ? ((i % N) + N) % N : clamp(i, 0, N - 1)];
  const L = [0], out = [];
  if (N < 3) return trail(p, close);
  for (let i = 1; i <= M; i++) L.push(L[i - 1] + far(at(i - 1), at(i)));
  // The direction of the line at a point, looking ahead (way 1) or back (way -1).
  const look = (i, way) => {
    let k = 1;
    while (k < 12 && far(at(i), at(i + k * way)) < e * 20) k++;
    const a = at(i), b = at(i + k * way), l = far(a, b) * way || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const D = p.map((q, i) => {
    const a = look(i, -1), b = look(i, 1), l = hypot(a[0] + b[0], a[1] + b[1]);
    const end = !close && (i === 0 || i === N - 1), turn = a[0] * b[0] + a[1] * b[1] < 0.6;
    if (end || turn || q[2] !== at(i + 1)[2] || q[2] !== at(i - 1)[2]) return [b, a, true]; // a corner
    const middle = [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
    return [middle, middle];
  });
  // One curve from point i to point j, or two where one is not close enough.
  const piece = (i, j) => {
    const a = at(i), b = at(j), l = L[j] - L[i], u = D[i % N][0], v = D[j % N][1];
    const c = [a[0] + (u[0] * l) / 3, a[1] + (u[1] * l) / 3];
    const d = [b[0] - (v[0] * l) / 3, b[1] - (v[1] * l) / 3], w = [a, c, d, b];
    const off = q => abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / (far(a, b) || 1);
    let worst = e, k = 0;
    for (let q = i + 1; q < j; q++) {
      const t = (L[q] - L[i]) / l, s = 1 - t;
      const B = [0, 1].map(m => s * s * s * a[m] + 3 * s * s * t * c[m] + 3 * s * t * t * d[m] + t * t * t * b[m]);
      const G = [0, 1].map(m => s * s * (c[m] - a[m]) + 2 * s * t * (d[m] - c[m]) + t * t * (b[m] - d[m]));
      const o = abs((at(q)[0] - B[0]) * G[1] - (at(q)[1] - B[1]) * G[0]) / (hypot(...G) || 1);
      if (o > worst) {
        worst = o;
        k = q;
      }
    }
    if (k) {
      piece(i, k);
      piece(k, j);
    } else out.push(off(c) < e && off(d) < e ? [b] : w.slice(1));
  };
  const keys = [0];
  for (let i = 1; i <= M; i++) if (i === M || D[i % N][2]) keys.push(i);
  if (close && keys.length === 2) keys.splice(1, 0, M >> 1);
  for (let k = 1; k < keys.length; k++) piece(keys[k - 1], keys[k]);
  return chain(p[0], out, close);
}

// ---------------- reading shapes
const NUM = /[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/iy, FLAG = /[\s,]*([01])/y;

// Points on an SVG arc: from end points to centre, as the SVG specification does it.
function arcPoints(x1, y1, rx, ry, turn, large, sweep, x2, y2) {
  rx = abs(rx);
  ry = abs(ry);
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x2, y2]];
  const c = cos(turn * RAD), s = sin(turn * RAD), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const xp = c * dx + s * dy, yp = c * dy - s * dx, over = max(1, hypot(xp / rx, yp / ry));
  rx *= over;
  ry *= over;
  const q = (large === sweep ? -1 : 1) * sqrt(max(0, (rx * ry) ** 2 / ((rx * yp) ** 2 + (ry * xp) ** 2) - 1));
  const u = (q * rx * yp) / ry, v = (-q * ry * xp) / rx, a = Math.atan2((yp - v) / ry, (xp - u) / rx);
  let da = Math.atan2((-yp - v) / ry, (-xp - u) / rx) - a;
  if (sweep && da < 0) da += TAU;
  if (!sweep && da > 0) da -= TAU;
  const k = max(2, ceil(sqrt(max(rx, ry) * abs(da)) * 1.7)), cx = c * u - s * v + (x1 + x2) / 2;
  const cy = s * u + c * v + (y1 + y2) / 2;
  return Array.from({ length: k }, (_, i) => {
    if (i === k - 1) return [x2, y2];
    const t = a + (da * (i + 1)) / k, X = rx * cos(t), Y = ry * sin(t);
    return [cx + c * X - s * Y, cy + s * X + c * Y];
  });
}

// Any path string to lists of points: [{ p, closed }].
function flatten(fn, d) {
  const out = [];
  let i = 0, cmd = "", last = "", x = 0, y = 0, start = [0, 0], ctrl = null, run = null;
  const open = () => (run ??= out[out.push({ p: [[x, y]], closed: false }) - 1]);
  const go = (X, Y) => open().p.push([(x = X), (y = Y)]);
  const read = pattern => {
    pattern.lastIndex = i;
    const m = pattern.exec(d);
    if (!m) fail(fn, `the path string cannot be read from "${d.slice(i, i + 20)}" on`);
    i = pattern.lastIndex;
    return +m[1];
  };
  // A Bezier curve of any degree, by de Casteljau's steps.
  const bend = c => {
    const q0 = [[x, y], ...c];
    const k = max(2, ceil(sqrt(sum(c.map((q, j) => far(q0[j], q)))) * 1.7));
    for (let j = 1; j <= k; j++) {
      let q = q0;
      while (q.length > 1) q = q.slice(1).map((b, m) => between(q[m], b, j / k));
      go(...q[0]);
    }
    ctrl = c[c.length - 2];
  };
  for (;;) {
    while (i < d.length && /[\s,]/.test(d[i])) i++;
    if (i >= d.length) return out;
    if (/[a-z]/i.test(d[i])) cmd = d[i++];
    else if (cmd === "M") cmd = "L"; // more numbers after a move are lines
    else if (cmd === "m") cmd = "l";
    else if (!cmd || /z/i.test(cmd)) fail(fn, `this is not a path string: ${show(d)}`);
    const C = cmd.toUpperCase(), X = cmd === C ? 0 : x, Y = cmd === C ? 0 : y;
    const xy = () => [X + read(NUM), Y + read(NUM)];
    const turned = set => (set.includes(last) && ctrl ? [2 * x - ctrl[0], 2 * y - ctrl[1]] : [x, y]);
    if (C === "M") {
      start = [x, y] = xy();
      run = null;
      open();
    } else if (C === "Z") {
      if (run) run.closed = true;
      run = null;
      [x, y] = start;
    } else if (C === "L") go(...xy());
    else if (C === "H") go(X + read(NUM), y);
    else if (C === "V") go(x, Y + read(NUM));
    else if (C === "C") bend([xy(), xy(), xy()]);
    else if (C === "S") bend([turned("CS"), xy(), xy()]);
    else if (C === "Q") bend([xy(), xy()]);
    else if (C === "T") bend([turned("QT"), xy()]);
    else if (C === "A") arcPoints(x, y, read(NUM), read(NUM), read(NUM), read(FLAG), read(FLAG), ...xy()).forEach(p => go(...p));
    else fail(fn, `the path string has a command "${cmd}" that SVG does not know`);
    last = C;
  }
}

// Turns a part with a .d, or a list of path strings or parts, into one path string. Lists of points pass through. So do ovals,
// or one inside another would no longer be a hole; only with `drawn` their own path is taken.
function text(d, drawn) {
  const own = q => (Array.isArray(q) && !drawn ? q : (q?.d ?? q));
  const list = Array.isArray(d) && d.length > 0 && d.every(q => typeof own(q) === "string");
  return list ? d.map(own).join("") : own(d);
}

// The separate lines of a path string, without the moves that draw nothing. With `one`, more than one is a mistake: to follow
// the first and drop the rest would lose part of the picture without a word.
function pieces(fn, d, one) {
  const all = flatten(fn, d), drawn = all.filter(s => s.p.length > 1);
  if (!all.length) fail(fn, "the path string is empty");
  if (one && drawn.length > 1) {
    // A piece that starts with a small m counts from the one before, so there a split does not help.
    const parted = d.split(/(?=M)/).length >= drawn.length;
    const how = parted ? `: path.split(/(?=M)/).map(line => ${fn}(line, ...))` : ", each as a path that starts with M";
    fail(fn, `this path is made of ${drawn.length} separate lines; pass them one by one${how}`);
  }
  return drawn.length ? drawn : all.slice(0, 1);
}

// A list of points out of whatever was passed, checked.
function points(fn, list, fewest = 2) {
  list = text(list);
  if (typeof list === "string") list = pieces(fn, list, true)[0].p;
  if (!Array.isArray(list)) fail(fn, `pass a list of points like [[0, 0], [40, 10], [80, 0]] or a path string, got ${show(list)}`);
  list.forEach((p, i) => {
    if (!all(p?.slice?.(0, 2), 2)) fail(fn, `point ${i} should be [x, y] with two numbers, got ${show(p)}`);
  });
  return list.length >= fewest ? list : fail(fn, `needs at least ${fewest} points, got ${list.length}`);
}

// Rings are lists of points; edges are [x1, y1, x2, y2].
const edgesOf = rings => {
  const edges = rings.flatMap(r => r.map((p, i) => [p[0], p[1], ...r[(i + 1) % r.length].slice(0, 2)]));
  return edges.filter(e => e[0] !== e[2] || e[1] !== e[3]);
};
const area = ring => sum(edgesOf([ring]).map(e => e[0] * e[3] - e[2] * e[1])) / 2; // above 0 when it runs clockwise on the page

// How many times the edges run round the point; 0 is outside.
const winding = (E, x, y) => {
  let w = 0;
  for (let i = 0; i < E.length; i++) {
    const e = E[i], up = e[1] <= y;
    if (up === e[3] <= y) continue;
    const s = (e[2] - e[0]) * (y - e[1]) - (x - e[0]) * (e[3] - e[1]);
    if (up ? s > 0 : s < 0) w += up ? 1 : -1;
  }
  return w;
};

// In a list of rings the inner ones are holes: they are turned the other way, so that the default fill rule leaves them open.
const nest = rings => {
  const E = rings.map(r => edgesOf([r]));
  return rings.map((r, i) => {
    const around = E.filter((e, j) => j !== i && winding(e, r[0][0], r[0][1])).length;
    return area(r) > 0 === (around % 2 === 0) ? r : [...r].reverse();
  });
};

// The rings of a list of outlines, each a list of points or a path. A path may bring several.
const ringsOf = (fn, list) =>
  nest(list.map(q => text(q)).flatMap(q => (typeof q === "string" ? pieces(fn, q).map(s => s.p) : [q])).map(p => points(fn, p, 3)));

// Everything the functions ask of a shape: its rings, edges and box, what is inside, how far away the outline is.
// The last few shapes are remembered, so that asking about the same one again costs nothing.
const seen = new Map();

function region(fn, shape) {
  shape = text(shape);
  const key = typeof shape === "string" ? shape : JSON.stringify(shape);
  if (seen.has(key)) return seen.get(key);
  let rings;
  if (typeof shape === "string") rings = flatten(fn, shape).map(s => s.p);
  else if (Array.isArray(shape?.[0]?.[0])) rings = ringsOf(fn, shape);
  else rings = [points(fn, shape, 3)];
  rings = rings.filter(r => r.length > 2 && abs(area(r)) > 1e-6);
  if (!rings.length) fail(fn, "the shape has no inside; it needs at least three points that are not on one line");
  const E = edgesOf(rings);
  const xs = E.map(e => e[0]);
  const ys = E.map(e => e[1]);
  const box = [least(xs), least(ys), most(xs), most(ys)];
  const inside = (x, y) => winding(E, x, y) !== 0;
  const dist = (x, y) => {
    let m = Infinity;
    for (let i = 0; i < E.length; i++) {
      const e = E[i], dx = e[2] - e[0], dy = e[3] - e[1];
      const t = clamp(((x - e[0]) * dx + (y - e[1]) * dy) / (dx * dx + dy * dy)); // the nearest place on this edge
      const a = e[0] + dx * t - x, b = e[1] + dy * t - y;
      m = min(m, a * a + b * b);
    }
    return sqrt(m) * (inside(x, y) ? 1 : -1);
  };
  const R = { rings, E, box, inside, dist, wide: max(box[2] - box[0], box[3] - box[1]), tones: {} };
  if (seen.size > 7) seen.delete(seen.keys().next().value);
  seen.set(key, R);
  return R;
}

// Stops a gap that would take minutes and megabytes.
function fits(fn, R, gap, name = "gap") {
  const count = ((R.box[2] - R.box[0]) * (R.box[3] - R.box[1])) / gap ** 2;
  if (count > 1e6) fail(fn, `${name} ${gap} is far too small for a shape ${Math.round(R.wide)} wide; try ${n(R.wide / 60)}`);
}

// ---------------- cutting by calculation
// How far along the edge a, and how far along the edge b, they cross; 0 is the start and 1 the end.
const meet = (a, b) => {
  const dx = a[2] - a[0], dy = a[3] - a[1], ex = b[2] - b[0], ey = b[3] - b[1], k = dx * ey - dy * ex;
  const px = b[0] - a[0], py = b[1] - a[1];
  return k ? [(px * ey - py * ex) / k, (px * dy - py * dx) / k] : [-1, -1];
};

// The parts of a line that lie inside R. Extra numbers on its points are carried along.
function within(R, line) {
  const out = [];
  let run = null;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], s = [a[0], a[1], b[0], b[1]], cuts = [1];
    for (const e of R.E) {
      const [t, u] = meet(s, e);
      if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
    }
    let t0 = 0;
    for (const t of cuts.sort((p, q) => p - q)) {
      if (t - t0 < 1e-9) continue;
      const m = between(a, b, (t0 + t) / 2);
      if (R.inside(m[0], m[1])) {
        if (!run) out.push((run = [between(a, b, t0)])); // a new piece starts here
        run.push(between(a, b, t));
      } else run = null;
      t0 = t;
    }
  }
  return out;
}

// Cuts the edges A and B where they cross. Both get the very same point there, so the pieces can be joined up again.
function split(A, B) {
  const ca = A.map(() => []);
  const cb = A === B ? ca : B.map(() => []);
  A.forEach((a, i) => {
    const x0 = min(a[0], a[2]), x1 = max(a[0], a[2]), y0 = min(a[1], a[3]), y1 = max(a[1], a[3]);
    for (let j = A === B ? i + 1 : 0; j < B.length; j++) {
      const b = B[j]; // most pairs are nowhere near each other
      if ((b[0] < x0 && b[2] < x0) || (b[0] > x1 && b[2] > x1) || (b[1] < y0 && b[3] < y0) || (b[1] > y1 && b[3] > y1)) continue;
      const [t, u] = meet(a, b);
      if (t >= 0 && t < 1 && u >= 0 && u < 1) {
        const p = [lerp(a[0], a[2], t), lerp(a[1], a[3], t)];
        ca[i].push([t, p]);
        cb[j].push([u, p]);
      }
    }
  });
  const cut = (E, c) =>
    E.flatMap((e, i) => {
      let p = [e[0], e[1]];
      const out = [];
      for (const [, q] of [...c[i].sort((a, b) => a[0] - b[0]), [1, [e[2], e[3]]]]) {
        if (p[0] !== q[0] || p[1] !== q[1]) out.push([...p, ...q]);
        p = q;
      }
      return out;
    });
  return [cut(A, ca), cut(B, cb)];
}

// The outline of R with the inside always on the same hand, moved by a hair so that it never runs exactly along another line.
function border(R) {
  R.border ??= split(R.E, R.E)[0].flatMap(e => {
    const L = hypot(e[2] - e[0], e[3] - e[1]), x = (e[0] + e[2]) / 2, y = (e[1] + e[3]) / 2;
    const nx = ((e[3] - e[1]) / L) * 1e-5, ny = ((e[0] - e[2]) / L) * 1e-5;
    const here = R.inside(x + nx, y + ny), there = R.inside(x - nx, y - ny);
    if (here === there) return []; // inside on both sides, so not part of the outline
    const m = e.map((v, i) => v + (i % 2 ? 2.3e-7 : 1.7e-7));
    return [here ? [m[2], m[3], m[0], m[1]] : m];
  });
  return R.border;
}

// The overlap of closed rings with R: the parts of each outline that lie inside the other, joined up.
function overlap(rings, R) {
  const whole = border(R), subject = edgesOf(rings), [S, C] = split(subject, whole);
  const next = new Map(), out = []; // the edges to keep, by their starting point
  const add = e => {
    const k = e[0] + "," + e[1], l = next.get(k);
    l ? l.push(e) : next.set(k, [e]);
  };
  const mid = e => [(e[0] + e[2]) / 2, (e[1] + e[3]) / 2];
  for (const e of S) if (winding(whole, ...mid(e))) add(e);
  for (const e of C) {
    for (let w = winding(subject, ...mid(e)); w; w -= Math.sign(w)) add(w > 0 ? e : [e[2], e[3], e[0], e[1]]);
  }
  for (const [k, list] of next) {
    while (list.length) {
      let e = list.pop();
      const ring = [[e[0], e[1]]];
      for (;;) {
        const to = e[2] + "," + e[3];
        if (to === k) break;
        ring.push([e[2], e[3]]);
        e = next.get(to)?.pop();
        if (!e) break;
      }
      if (ring.length > 2 && abs(area(ring)) > 2e-3) out.push(ring);
    }
  }
  return out;
}

// What lies inside the shape: areas are cut as areas, open lines as lines.
export function clip(path, shape) {
  const R = region("clip", shape), p = text(path);
  let parts;
  if (typeof p === "string") parts = flatten("clip", p);
  else if (Array.isArray(p?.[0]?.[0])) parts = ringsOf("clip", p).map(r => ({ p: r, closed: true }));
  else parts = [{ p: points("clip", p), closed: false }];
  const lines = parts.filter(s => !s.closed).flatMap(s => within(R, s.p));
  const areas = parts.filter(s => s.closed && s.p.length > 2).map(s => s.p);
  return lines.map(l => trail(l)).join("") + (areas.length ? trails(overlap(areas, R)) : "");
}

// How far a place is from the outline, above 0 inside.
export function distance(shape) {
  const { dist } = region("distance", shape);
  return (x, y) => (Array.isArray(x) ? dist(x[0], x[1]) : dist(x, y));
}

// ---------------- lines
// Catmull-Rom with centripetal spacing, which does not loop or bulge when the points are uneven. A point given twice is a corner.
export function curve(list, options) {
  const { close } = opts("curve", options, { close: false }), p = [], hard = [];
  for (const q of points("curve", list)) {
    const l = p[p.length - 1];
    if (l && l[0] === q[0] && l[1] === q[1]) hard[p.length - 1] = true;
    else p.push(q);
  }
  if (close && p.length > 2 && far(p[0], p[p.length - 1]) < 1e-9) {
    hard[0] ||= hard[p.length - 1];
    p.pop();
  }
  const N = p.length;
  const at = i => p[(i + N) % N];
  const steps = [];
  if (N < 2) return "";
  for (let i = 0; i < (close ? N : N - 1); i++) {
    const b = at(i), c = at(i + 1), a = hard[i] || (!close && i === 0) ? null : at(i - 1);
    const e = hard[(i + 1) % N] || (!close && i === N - 2) ? null : at(i + 2), h = sqrt(far(b, c));
    // The handle at m on the side of q, when the line comes from o.
    const lean = (o, m, q) => {
      const g = sqrt(far(o, m));
      return [0, 1].map(k => (g * g * q[k] - h * h * o[k] + (2 * g * g + 3 * g * h + h * h) * m[k]) / (3 * g * (g + h)));
    };
    let u = a && lean(a, b, c), v = e && lean(e, c, b); // next to a corner or an end there is only one handle to go by
    if (!u && v) u = [0, 1].map(k => (b[k] + 2 * c[k] + 3 * (v[k] - c[k])) / 3);
    if (!v && u) v = [0, 1].map(k => (c[k] + 2 * b[k] + 3 * (u[k] - b[k])) / 3);
    steps.push(u ? [u, v, c] : [c]);
  }
  return chain(p[0], steps, close);
}

const lengthOf = p => {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += far(p[i - 1], p[i]);
  return s;
};

// The pieces of any line, each as a dense list of points and whether it is closed.
const dense = (fn, line, close, one) => {
  line = text(line);
  if (typeof line !== "string") line = curve(points(fn, line), { close }) || "M" + nums(line[0].slice(0, 2));
  return pieces(fn, line, one).map(({ p, closed }) => [closed || close || p.length < 2 ? [...p, p[0]] : p, closed || close]);
};

// k + 1 evenly spaced points of a dense line, each with the direction in degrees as its last number.
function walk(p, k, close) {
  const L = [0];
  for (let i = 1; i < p.length; i++) L.push(L[i - 1] + far(p[i - 1], p[i]));
  let j = 0;
  const q = Array.from({ length: k + 1 }, (_, i) => {
    const s = (L[L.length - 1] * i) / k;
    while (j < L.length - 2 && L[j + 1] < s) j++;
    return between(p[j], p[j + 1], clamp((s - L[j]) / (L[j + 1] - L[j] || 1)));
  });
  const out = q.map((c, i) => {
    const a = i ? q[i - 1] : close ? q[k - 1] : c, b = i < k ? q[i + 1] : close ? q[1] : c;
    return [...c, Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD];
  });
  if (close) out.pop();
  return out;
}

// Evenly spaced points [x, y, angle], to set things along a line.
export function along(line, options) {
  const o = opts("along", options, { step: 4, count: 0, close: false });
  const [[p, close]] = dense("along", line, o.close, true);
  const steps = o.count ? o.count - (close ? 0 : 1) : lengthOf(p) / o.step;
  return walk(p, max(1, Math.round(steps)), close);
}

// The outline of a pen or brush stroke, one for each piece of the line.
export function brush(line, width, options) {
  const o = opts("brush", options, { taper: null, wobble: 0, close: false, seed: 1 });
  const lines = dense("brush", line, o.close);
  let widthAt; // the width at t, from 0 at the start of the line to 1 at its end
  if (Array.isArray(width) && width.length > 0) {
    width.forEach((w, i) => need("brush", `width ${i}`, w));
    widthAt = t => {
      const k = clamp(t) * (width.length - 1), i = min(width.length - 1, floor(k));
      return lerp(width[i], width[i + 1] ?? width[i], ease(0, 1, k - i));
    };
  } else if (typeof width === "function") widthAt = t => need("brush", `width(${n(t)})`, width(t));
  else {
    need("brush", "width", width, 0);
    widthAt = () => width;
  }
  const shift = random(o.seed)(0, 99);
  return lines.map(([p, close]) => {
    const T = lengthOf(p);
    if (T < 0.01) return "";
    const ends = o.taper ?? (typeof width === "number" && !close ? 0.2 : 0);
    const [first, last] = Array.isArray(ends) ? ends : [ends, ends];
    const big = max(0.1, ...Array.from({ length: 21 }, (_, i) => widthAt(i / 20)));
    const q = walk(p, max(12, min(900, ceil(T / clamp(big * 0.4, 0.8, 4)))), close), N = q.length;
    const thinner = (t, part) => (part && t < part ? sin(((t / part) * Math.PI) / 2) ** 0.8 : 1);
    const sides = q.map(([x, y, a], i) => {
      const t = i / (close ? N : N - 1), s = (t * T) / max(6, big * 4);
      const calm = close ? min(1, 6 * t, 6 * (1 - t)) : 1; // no wobble where a closed line meets itself
      const uneven = 1 + o.wobble * 1.3 * calm * noise(s + shift, 9.1, o.seed);
      const h = ((max(0, widthAt(t)) * thinner(t, first) * thinner(1 - t, last)) / 2) * uneven;
      const off = o.wobble * big * 0.45 * calm * noise(s * 0.7 + shift, 3.3, o.seed);
      return { left: polar(x, y, off + h, a + 90), right: polar(x, y, off - h, a + 90), middle: polar(x, y, off, a + 90), h, a };
    });
    const left = sides.map(s => s.left), right = sides.map(s => s.right).reverse(), e = 0.025 + big * 0.003;
    if (close) return fit(left, e, true) + fit(right, e, true);
    const cap = (s, turn) => (s.h < 0.25 ? [] : [1, 2, 3, 4, 5, 6, 7].map(k => polar(...s.middle, s.h, s.a + turn - k * 22.5))); // round ends
    const outline = [...left, ...cap(sides[N - 1], 90), ...right, ...cap(sides[0], -90)];
    return fit(outline.filter((c, i, l) => !i || far(c, l[i - 1]) > 0.01), e, true);
  }).join("");
}

// Half an outline plus its mirror image. Ends that lie on the mirror line are not doubled.
export function mirror(half, x = 0) {
  need("mirror", "x, the upright line to mirror in,", x);
  const p = points("mirror", half).map(q => [q[0], q[1]]);
  const onLine = i => (i === 0 || i === p.length - 1) && abs(p[i][0] - x) < 1e-6;
  const other = p.filter((_, i) => !onLine(i)).map(q => [2 * x - q[0], q[1]]);
  return [...p, ...other.reverse()];
}

// ---------------- shapes
function corners(p, round, open) {
  const q = p.filter((c, i) => !i || far(c, p[i - 1]) > 1e-6);
  if (!open && q.length > 1 && far(q[0], q[q.length - 1]) < 1e-6) q.pop();
  const N = q.length;
  const steps = q.map((b, i) => {
    const op = i ? "L" : "M", plain = op + nums([b[0], b[1]]);
    if (!round || (open && (i === 0 || i === N - 1))) return plain;
    const a = q[(i + N - 1) % N], c = q[(i + 1) % N], la = far(a, b), lc = far(b, c);
    const u = [(a[0] - b[0]) / la, (a[1] - b[1]) / la], v = [(c[0] - b[0]) / lc, (c[1] - b[1]) / lc];
    const half = Math.tan(Math.acos(clamp(u[0] * v[0] + u[1] * v[1], -1, 1)) / 2);
    const cut = min(round / half, la / 2, lc / 2), r = cut * half; // at most half of each side goes
    if (cut < 0.02 || r > 1e4) return plain;
    const way = u[1] * v[0] - u[0] * v[1] > 0 ? 1 : 0;
    const start = nums([b[0] + u[0] * cut, b[1] + u[1] * cut]);
    return `${op}${start}A${nums([r, r, 0, 0, way, b[0] + v[0] * cut, b[1] + v[1] * cut])}`;
  });
  return steps.join("") + (open ? "" : "Z");
}

// The path around points, around a list of such lists, or around every piece of a path. fill uses it as well.
const straight = (fn, shape, round, open) => {
  const s = text(shape);
  if (Array.isArray(s?.[0]?.[0])) return ringsOf(fn, s).map(r => corners(r, round)).join("");
  const lines = typeof s === "string" ? pieces(fn, s).map(q => q.p) : [s];
  return lines.map(p => corners(points(fn, p, open ? 2 : 3), round, open)).join("");
};

// Straight sides, with round corners if you like.
export function poly(shape, options) {
  const o = opts("poly", options, { round: 0, open: false });
  return straight("poly", shape, o.round, o.open);
}

// Points of an ellipse, or of the part of it between two angles. The list also carries its path as .d, for fill and stroke:
// a whole ellipse is closed, a part of one is an open line.
export function oval(x, y, rx, ry = rx, options) {
  if (typeof ry === "object") {
    options = ry;
    ry = rx;
  }
  const o = opts("oval", options, { turn: 0, from: 0, to: 360 });
  const c = cos(o.turn * RAD), s = sin(o.turn * RAD), part = abs(o.to - o.from) / 360;
  need("oval", "x", x);
  need("oval", "y", y);
  need("oval", "rx", rx, 0);
  need("oval", "ry", ry, 0);
  const k = max(8, ceil(sqrt(max(rx, ry)) * 9 * min(1, part)));
  const p = Array.from({ length: part >= 1 ? k : k + 1 }, (_, i) => {
    const a = lerp(o.from, o.to, i / k) * RAD, X = rx * cos(a), Y = ry * sin(a);
    return [x + c * X - s * Y, y + s * X + c * Y];
  });
  return Object.defineProperty(p, "d", { get: () => corners(p, 0, part < 1) });
}

// A slice of a ring, or of a pie when inner is 0. The arcs go in steps of at most a quarter turn: a longer one would shift
// visibly when its ends are rounded.
export function sector(x, y, inner, outer, from, to) {
  if (from && typeof from === "object") ({ from, to } = opts("sector", from, { from: 0, to: 360 })); // as oval takes them
  Object.entries({ x, y, inner, from, to }).forEach(([k, v]) => need("sector", k, v));
  need("sector", "outer", outer, max(0, inner));
  const arc = (r, a, b) => {
    const steps = max(1, ceil(abs(b - a) / 90)), way = b > a ? 1 : 0;
    const ends = Array.from({ length: steps }, (_, i) => polar(x, y, r, lerp(a, b, (i + 1) / steps)));
    return ends.map(p => `A${nums([r, r, 0, 0, way, ...p])}`).join("");
  };
  const at = (r, a) => nums(polar(x, y, r, a));
  if (abs(to - from) >= 360) {
    const hole = inner > 0 ? `M${at(inner, 0)}${arc(inner, 360, 0)}Z` : ""; // it runs the other way
    return `M${at(outer, 0)}${arc(outer, 0, 360)}Z${hole}`;
  }
  const back = inner > 0 ? at(inner, to) + arc(inner, to, from) : nums([x, y]);
  return `M${at(outer, from)}${arc(outer, from, to)}L${back}Z`;
}

// ---------------- chance and colour
// Numbers that look random but come out the same for the same seed (the mulberry32 generator).
export function random(seed = 1) {
  need("random", "seed", seed);
  let a = floor(seed * 7919) >>> 0;
  const r = (lo = 1, hi) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const v = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return hi === undefined ? v * lo : lerp(lo, hi, v);
  };
  r.pick = list => list[floor(r() * list.length)];
  return r;
}

// A number from 0 to 1 that belongs to the grid point i, j.
const hash = (i, j, s) => {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1440662683)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 1911520717);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// Smooth chance from -1 to 1 (gradient noise). Each further octave adds bumps half as large.
export function noise(x, y = 0, seed = 1, octaves = 1) {
  if (typeof seed === "object") ({ seed, octaves } = opts("noise", seed, { seed: 1, octaves: 1 })); // as the others take a seed
  let s = 0, amp = 1, total = 0;
  const soft = t => t * t * t * (t * (t * 6 - 15) + 10);
  for (let k = 0; k < octaves; k++) {
    const i = floor(x), j = floor(y), u = x - i, v = y - j;
    const g = (a, b) => {
      const h = hash(i + a, j + b, seed + k * 13) * TAU;
      return cos(h) * (u - a) + sin(h) * (v - b);
    };
    s += amp * lerp(lerp(g(0, 0), g(1, 0), soft(u)), lerp(g(0, 1), g(1, 1), soft(u)), soft(v));
    total += amp;
    amp /= 2;
    x = x * 2 + 5.2;
    y = y * 2 + 1.3;
  }
  return clamp((s / total) * 1.5, -1, 1);
}

// Mixing happens in the OKLab colour space, where halfway looks halfway.
const toLab = h => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(h) || fail("mix", `colours are written like "#c33" or "#cc3333", got ${show(h)}`);
  const x = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
  const [r, g, b] = [0, 2, 4].map(i => {
    const v = parseInt(x.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const M = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * M - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * M + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * M - 0.808675766 * s,
  ];
};

// The colour between two colours.
export function mix(a, b, t = 0.5) {
  need("mix", "t, from 0 for the first colour to 1 for the second,", t);
  const [L, A, B] = between(toLab(a), toLab(b), clamp(t));
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const hex = v => {
    const screen = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(clamp(screen) * 255).toString(16).padStart(2, "0");
  };
  return "#" + rgb.map(hex).join("");
}

// ---------------- tone
// Blows the outline up like a balloon and lights it. The surface solves Poisson's equation over a grid, so it has no
// ridges whatever the outline. Returns the tone function, with .height (0 to 1) and .steep for bending lines over it.
function relief(R, light = [-1, -1, 1], bulge = 1) {
  const known = light + "/" + bulge;
  if (R.tones[known]) return R.tones[known];
  const [x0, y0, x1, y1] = R.box;
  const thick = (2 * abs(sum(R.rings.map(area)))) / sum(R.E.map(e => hypot(e[2] - e[0], e[3] - e[1])));
  const h = max(min(R.wide / 64, thick / 7), sqrt(((x1 - x0) * (y1 - y0)) / 30000), R.wide / 400); // the size of a grid cell
  const W = ceil((x1 - x0) / h) + 5, H = ceil((y1 - y0) / h) + 5, X = x0 - 2 * h, Y = y0 - 2 * h;
  const [s, u, gx, gy] = [0, 0, 0, 0].map(() => new Float64Array(W * H)); // distance to the outline, height, slopes
  const on = [], rim = [];
  for (let k = 0; k < W * H; k++) {
    s[k] = R.dist(X + (k % W) * h, Y + floor(k / W) * h) / h;
    if (s[k] > 1e-3) on.push(k);
  }
  for (let t = 0; t < 160; t++) {
    for (const k of on) {
      let a = 0, c = 4;
      for (const o of [k - 1, k + 1, k - W, k + W]) {
        if (s[o] > 1e-3) a += u[o];
        else c += min(3, -s[o] / s[k]); // the height is 0 on the outline, which runs between the two grid points
      }
      u[k] += 1.85 * ((a + 1) / c - u[k]);
    }
  }
  // The surface is carried on past the outline, so that the slope is right up to the edge.
  const near = k => [k - 1, k + 1, k - W, k + W, k - W - 1, k - W + 1, k + W - 1, k + W + 1].filter(o => s[o] > 1e-3);
  for (let k = W + 1; k < W * H - W - 1; k++) {
    const l = s[k] <= 1e-3 ? near(k) : [];
    if (!l.length) continue;
    rim.push([k, l]);
    u[k] = sum(l.map(o => u[o] * max(-3, s[k] / s[o]))) / l.length;
  }
  let top = 0, steep = 0;
  for (const k of on) {
    gx[k] = (u[k + 1] - u[k - 1]) / 2;
    gy[k] = (u[k + W] - u[k - W]) / 2;
    top = max(top, u[k]);
    steep = max(steep, hypot(gx[k], gy[k]));
  }
  for (const [k, l] of rim) {
    gx[k] = sum(l.map(o => gx[o])) / l.length;
    gy[k] = sum(l.map(o => gy[o])) / l.length;
  }
  const read = (f, x, y) => {
    const a = clamp((x - X) / h, 0, W - 1.001), b = clamp((y - Y) / h, 0, H - 1.001);
    const i = floor(a), k = floor(b) * W + i;
    return lerp(lerp(f[k], f[k + 1], a - i), lerp(f[k + W], f[k + W + 1], a - i), b - floor(b));
  };
  const l = hypot(...light);
  const tone = (x, y) => {
    if (Array.isArray(x)) [x, y] = x;
    const a = -read(gx, x, y) * bulge, b = -read(gy, x, y) * bulge, c = sqrt(max(0, read(u, x, y)) * 1.4);
    const lit = (a * light[0] + b * light[1] + c * light[2]) / l / (hypot(a, b, c) || 1);
    const back = 0.3 * ease(-0.1, -0.85, lit); // light thrown back into the shadow
    return clamp((1 - ease(-0.45, 0.98, lit) - back - 0.07) / 0.93);
  };
  R.tones[known] = Object.assign(tone, { height: (x, y) => max(0, read(u, x, y)) / top, steep: steep / top / h });
  return R.tones[known];
}

// The tone of a solid body with this outline.
export function shade(shape, options) {
  const o = opts("shade", options, { light: [-1, -1, 1], bulge: 1 });
  if (!all(o.light, 2)) {
    const how = "[x, y] or [x, y, towards you]; [-1, -1, 1] is from the top left";
    fail("shade", `light is the direction the light comes from, ${how}; got ${show(o.light)}`);
  }
  return relief(region("shade", shape), [o.light[0], o.light[1], o.light[2] ?? 1], o.bulge);
}

// The tone option as a checked function (x, y) => 0 to 1.
function toner(fn, t, R) {
  if (t === "round") return relief(R);
  if (Number.isFinite(t)) return Object.assign(() => clamp(t), { even: true });
  if (typeof t !== "function") {
    fail(fn, `tone is a number from 0 (paper) to 1 (ink), a function (x, y) => number, or "round"; got ${show(t)}`);
  }
  const tone = (x, y) => clamp(need(fn, `tone(${n(x)}, ${n(y)})`, t(x, y)));
  return Object.assign(tone, { height: t.height, steep: t.steep });
}

// Points in square bins, to find neighbours quickly: near(…) says whether hit(point, distance) is true for one of them.
function bins(cell) {
  const m = new Map();
  const at = v => floor(v / cell);
  return {
    add: p => {
      const k = at(p[0]) * 100003 + at(p[1]), l = m.get(k);
      l ? l.push(p) : m.set(k, [p]);
    },
    near: (x, y, r, hit) => {
      for (let i = at(x - r); i <= at(x + r); i++) {
        for (let j = at(y - r); j <= at(y + r); j++) {
          for (const p of m.get(i * 100003 + j) || []) if (hit(p, hypot(p[0] - x, p[1] - y))) return true;
        }
      }
      return false;
    },
  };
}

// Lines that cover R, each point [x, y, room to the next line]: straight and parallel, or bent over the relief `form`.
function strands(fn, R, o, form, bend) {
  fits(fn, R, o.gap);
  if (typeof o.angle === "function") return flow(fn, R, o);
  const { gap } = o, c = cos(o.angle * RAD), s = sin(o.angle * RAD), out = [];
  const U = R.E.map(e => e[0] * c + e[1] * s); // along the lines
  const V = R.E.map(e => e[1] * c - e[0] * s); // across them
  const u0 = least(U) - gap, u1 = most(U) + gap, v0 = least(V), v1 = most(V);
  const count = max(1, Math.round((v1 - v0) / gap)), g = (v1 - v0) / count;
  const B = bend && form ? (bend * 0.62) / form.steep : 0, wob = (o.wobble || 0) * g * 0.7;
  const steps = B || wob || o.fine ? max(2, ceil((u1 - u0) / min(gap, 4))) : 1;
  for (let i = 0; i < count; i++) {
    const line = [], v = v0 + (i + 0.5) * g;
    for (let j = 0; j <= steps; j++) {
      const u = lerp(u0, u1, j / steps), x = u * c - v * s, y = u * s + v * c;
      const lift = d => (B ? B * form.height(x - s * d, y + c * d) : 0);
      const w = v + lift(0) + (wob ? wob * noise(u / g / 9, i * 3.7, o.seed) : 0);
      line.push([u * c - w * s, u * s + w * c, g * (1 + (lift(1) - lift(-1)) / 2)]);
    }
    out.push(line);
  }
  return out;
}

// The same for an angle that is a function: evenly spaced lines that follow it (Jobard and Lefer's method). Each new line
// starts one gap beside a line that is there already, and grows both ways until it comes too close to another.
function flow(fn, R, o) {
  const { gap } = o, [x0, y0, x1, y1] = R.box, r = random(o.seed), h = min(gap / 3, 3), B = bins(gap), out = [], queue = [];
  const dir = (x, y) => polar(0, 0, h, need(fn, `angle(${n(x)}, ${n(y)})`, o.angle(x, y)));
  const free = (x, y) => R.inside(x, y) && !B.near(x, y, gap * 0.96, (_, d) => d < gap * 0.96);
  const grow = (x, y) => {
    let line = [[x, y, gap]];
    const id = out.length;
    for (const way of [1, -1]) {
      for (let k = way, p = [x, y]; abs(k) < 3000; k += way) {
        const a = dir(...p), b = dir(p[0] + (a[0] * way) / 2, p[1] + (a[1] * way) / 2);
        const q = [p[0] + b[0] * way, p[1] + b[1] * way];
        if (B.near(...q, gap * 0.62, (c, d) => d < gap * 0.62 && (c[2] !== id || abs(c[3] - k) > 9))) break;
        line[way > 0 ? "push" : "unshift"]([...q, gap]);
        B.add([...q, id, k]);
        if (!R.inside(...q)) break;
        p = q;
      }
    }
    B.add([x, y, id, 0]);
    if (line.length > 12 && far(line[0], line[line.length - 1]) < gap) {
      const k = floor(r(line.length)); // a ring may start anywhere, so that the starts do not line up
      line = [...line.slice(k), ...line.slice(0, k + 1)];
    }
    if (line.length > 3) {
      out.push(line);
      queue.push(line);
    }
  };
  for (let t = min(4000, 40 + (((x1 - x0) * (y1 - y0)) / gap ** 2) * 2); t > 0; t--) {
    const x = r(x0, x1), y = r(y0, y1);
    if (free(x, y)) grow(x, y);
    while (queue.length) {
      for (const [px, py] of queue.shift().filter((_, i) => i % 2 === 0)) {
        const [a, b] = dir(px, py);
        for (const side of [gap / h, -gap / h]) if (free(px - b * side, py + a * side)) grow(px - b * side, py + a * side);
      }
    }
  }
  return out;
}

// 0, 1/2, 1/4, 3/4, 1/8 …: the order in which lines drop out as the tone gets lighter.
const halves = i => {
  let v = 0;
  for (let f = 0.5; i; i >>= 1, f /= 2) if (i & 1) v += f;
  return v;
};

const angles = (fn, a) => [].concat(a).map(v => (typeof v === "function" ? v : need(fn, "angle", v)));

// Pen lines. Where the tone is lighter some of them stop.
export function hatch(shape, options) {
  const o = opts("hatch", options, { gap: 5, angle: 45, tone: 1, wobble: 0, seed: 1 });
  const R = region("hatch", shape), tone = toner("hatch", o.tone, R), sets = angles("hatch", o.angle), r = random(o.seed);
  let d = "";
  sets.forEach((angle, k) => {
    strands("hatch", R, { ...o, angle }).forEach((line, i) => {
      const rank = halves(i) + r(-0.06, 0.06);
      const dark = (x, y) => {
        const t = tone(x, y) * sets.length - k; // the second set of lines only goes into the darker half
        return t >= 0.999 || t > max(0.02, rank);
      };
      for (const run of within(R, line)) {
        if (tone.even) {
          if (dark()) d += trail(run.length > 2 ? thin(run, 0.02) : run);
          continue;
        }
        let bit = [];
        const done = () => {
          if (bit.length > 1 && lengthOf(bit) > o.gap * 0.6) d += trail(thin(bit, 0.02));
          bit = [];
        };
        for (const p of walk(run, max(1, ceil(lengthOf(run) / 2)))) {
          if (dark(p[0], p[1])) bit.push(p);
          else done();
        }
        done();
      }
    });
  });
  return d;
}

// Lines that swell where it is dark and run thin where it is light, each a closed outline.
export function engrave(shape, options) {
  const o = opts("engrave", options, { gap: 5, angle: 20, tone: "round", bend: 0.5, seed: 1 });
  const R = region("engrave", shape), tone = toner("engrave", o.tone, R), rings = [];
  const form = tone.height ? tone : options?.bend ? relief(R) : null; // a flat tone keeps the lines straight unless bend is given
  angles("engrave", o.angle).forEach((angle, k) => {
    for (const line of strands("engrave", R, { ...o, angle, fine: true }, form, o.bend)) {
      let A = [], B = []; // the two sides of the swelling line
      const point = (x, y) => {
        A.push([x, y]);
        B.push([x, y]);
      };
      const done = () => {
        if (A.length > 2) rings.push([...thin(A, 0.03), ...thin(B, 0.03).reverse()]);
        A = [];
        B = [];
      };
      for (const [x, y, room, a] of walk(line, max(2, ceil(lengthOf(line) / min(o.gap * 0.5, 2.2))))) {
        let t = R.dist(x, y) > -o.gap ? tone(x, y) : 0;
        if (k) t = clamp((t - 0.45) * 1.5); // the second set of lines only goes into the dark
        const w = (max(0, t - 0.04) / 0.96) * room * 0.45;
        if (w >= o.gap * 0.012) {
          A.push(polar(x, y, w, a + 90));
          B.push(polar(x, y, w, a - 90));
          continue;
        }
        if (A.length) point(x, y); // the line ends in a point, and the next one starts in a point
        done();
        if (t > 0) point(x, y);
      }
      done();
    }
  });
  return trails(overlap(rings, R));
}

// Points that are random but never closer than the gap (Bridson's method). A lighter tone makes the gap wider.
function sow(fn, R, tone, o) {
  fits(fn, R, o.gap);
  const r = random(o.seed), [x0, y0, x1, y1] = R.box, B = bins(o.gap), out = [], front = [];
  const put = (x, y) => {
    if (!R.inside(x, y) || (o.edge && R.dist(x, y) < o.edge)) return;
    const t = tone(x, y), q = o.gap / sqrt(t);
    if (t < 0.012 || B.near(x, y, q, (_, d) => d < q)) return;
    out.push([x, y]);
    B.add([x, y]);
    front.push([x, y, q]);
  };
  const nx = ceil((x1 - x0) / o.gap / 1.4), ny = ceil((y1 - y0) / o.gap / 1.4);
  const cells = Array.from({ length: nx * ny }, (_, i) => [r(), i]).sort((a, b) => a[0] - b[0]);
  for (const [, c] of cells) {
    put(lerp(x0, x1, ((c % nx) + r()) / nx), lerp(y0, y1, (floor(c / nx) + r()) / ny));
    while (front.length) {
      const [[x, y, q]] = front.splice(floor(r(front.length)), 1);
      for (let k = 0; k < 22; k++) put(...polar(x, y, q * r(1.0001, 1.3), r(360)));
    }
  }
  return out;
}

// Places for leaves, seeds, birds, stars.
export function scatter(shape, options) {
  const o = opts("scatter", options, { gap: 12, tone: 1, edge: 0, seed: 1 });
  const R = region("scatter", shape);
  return sow("scatter", R, toner("scatter", o.tone, R), o);
}

// A round dot as two half circles. The radius is rounded first: a radius that does not fit its half circle makes an egg.
function dot(x, y, radius) {
  const r = r2(radius);
  return `M${nums([x - r, y])}a${nums([r, r, 0, 1, 1, 2 * r, 0])}a${nums([r, r, 0, 1, 1, -2 * r, 0])}Z`;
}

// Dots like those of a fine pen.
export function stipple(shape, options) {
  const o = opts("stipple", options, { gap: 3, size: 0.9, tone: "round", seed: 1 });
  const R = region("stipple", shape), tone = toner("stipple", o.tone, R), r = random(o.seed + 5);
  const places = sow("stipple", R, tone, { ...o, edge: o.size * 1.1 });
  return places.map(([x, y]) => dot(x, y, o.size * (0.65 + 0.3 * tone(x, y) + r(0.15)))).join("");
}

// The dots of a printing screen. Those on the outline are cut there.
export function halftone(shape, options) {
  const o = opts("halftone", options, { gap: 7, angle: 45, tone: "round" });
  const R = region("halftone", shape), tone = toner("halftone", o.tone, R), [x0, y0, x1, y1] = R.box, edge = [];
  fits("halftone", R, o.gap);
  const [ux, uy] = polar(0, 0, o.gap, need("halftone", "angle", o.angle));
  const m = ceil(hypot(x1 - x0, y1 - y0) / o.gap / 2) + 1;
  let d = "";
  for (let i = -m; i <= m; i++) {
    for (let j = -m; j <= m; j++) {
      const x = (x0 + x1) / 2 + i * ux - j * uy, y = (y0 + y1) / 2 + i * uy + j * ux, room = R.dist(x, y);
      if (room < -o.gap * 0.71) continue;
      const t = tone(x, y);
      const q = o.gap * (t < 0.7 ? sqrt(t / Math.PI) : 0.472 + (t - 0.7) * 0.8); // the share of paper covered is the tone
      if (q < o.gap * 0.08 || room <= -q) continue;
      if (room >= q) d += dot(x, y, q);
      else edge.push(oval(x, y, q));
    }
  }
  return d + (edge.length ? trails(overlap(edge, R)) : "");
}

// One cut of a gouge: it starts in a point, swells, and ends blunt.
export function gouge(from, to, width, bend = 0) {
  const [[x, y], [X, Y]] = points("gouge", [from, to]), h = need("gouge", "width", width, 0) / 2, b = h * 0.34;
  const L = hypot(X - x, Y - y) || 1, nx = (y - Y) / L, ny = (X - x) / L; // across the cut
  const mx = lerp(x, X, 0.56) + nx * bend * 2, my = lerp(y, Y, 0.56) + ny * bend * 2;
  const out = nums([mx + nx * h * 1.75, my + ny * h * 1.75, X + nx * b, Y + ny * b]);
  const back = nums([mx - nx * h * 1.75, my - ny * h * 1.75, x, y]);
  return `M${nums([x, y])}Q${out}L${nums([X - nx * b, Y - ny * b])}Q${back}Z`;
}

// Rows of gouge cuts, the light part of a linocut.
export function carve(shape, options) {
  const o = opts("carve", options, { gap: 7, length: 24, angle: 20, tone: "round", seed: 1 });
  const R = region("carve", shape), tone = toner("carve", o.tone, R), r = random(o.seed + 3);
  let d = "";
  // The cuts along one line. The first is cut short at random, so that neighbours do not line up.
  const row = run => {
    const T = lengthOf(run), p = walk(run, max(2, ceil(T / 2)));
    const at = s => p[clamp(Math.round((s / T) * (p.length - 1)), 0, p.length - 1)];
    for (let s = r(o.gap), first = r(0.35, 1); s < T - o.gap * 0.5; first = 1) {
      const t = tone(...at(s).slice(0, 2));
      const l = min(o.length * first * r(0.6, 1.25) * lerp(1.3, 0.6, t), T - s - o.gap * 0.1);
      const a = at(s), b = at(s + l), m = at(s + l / 2), c = far(a, b);
      const light = 1 - tone(m[0], m[1]), room = R.dist(m[0], m[1]) * 1.9;
      const w = min(o.gap * r(0.85, 1.1) * min(1.2, 1.35 * light ** 0.9), room);
      s += l + o.gap * (t * 1.5 - 0.3) * r(0.7, 1.3);
      if (w < o.gap * 0.16 || c < o.gap * 0.8) continue;
      const bend = ((m[1] - (a[1] + b[1]) / 2) * (b[0] - a[0]) - (m[0] - (a[0] + b[0]) / 2) * (b[1] - a[1])) / c;
      d += gouge(a, b, w, bend);
    }
  };
  for (const angle of angles("carve", o.angle)) {
    const lines = strands("carve", R, { ...o, angle, wobble: 0.15 }, tone.height ? tone : null, 0.5);
    for (const line of lines) for (const run of within(R, line)) if (lengthOf(run) >= o.gap) row(run);
  }
  return d;
}

// ---------------- ground and material
// Marching squares over a grid of heights: dense closed rings around the parts above `level`. Points are
// [x, y, whether they lie on the edge of the grid].
function march(F, nx, ny, level, at) {
  const W = nx + 2;
  const v = (i, j) => (i > 0 && j > 0 && i <= nx && j <= ny ? F[(j - 1) * nx + i - 1] - level : -1e9); // low all around the grid
  const next = new Map(), where = new Map(), out = [];
  const cell = (i, j) => {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [a, b, v(a, b)]), cr = [];
    c.forEach((p, k) => {
      const q = c[(k + 1) % 4];
      if (p[2] > 0 === q[2] > 0) return;
      const [a, b] = k < 2 ? [p, q] : [q, p]; // the same direction from both cells that share this side
      const id = (b[1] > a[1] ? 1 : 0) + 2 * (a[1] * W + a[0]), rim = min(a[2], b[2]) < -1e8;
      const t = rim ? (a[2] > 0 ? 0 : 1) : a[2] / (a[2] - b[2]);
      if (!where.has(id)) where.set(id, [...at(lerp(a[0], b[0], t) - 1, lerp(a[1], b[1], t) - 1), rim]);
      cr.push([id, q[2] > 0]);
    });
    const turn = cr.length === 2 || sum(c.map(q => max(-9, q[2]))) > 0 ? 1 : cr.length - 1; // a saddle joins up on its high side
    cr.forEach(([id, up], k) => {
      if (!up) next.set(id, cr[(k + turn) % cr.length][0]);
    });
  };
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const above = v(i, j) > 0; // most cells lie on one side of the level
      if (v(i + 1, j) > 0 !== above || v(i + 1, j + 1) > 0 !== above || v(i, j + 1) > 0 !== above) cell(i, j);
    }
  }
  while (next.size) {
    const ring = [];
    let id = next.keys().next().value;
    while (next.has(id)) {
      const to = next.get(id), p = where.get(id), l = ring[ring.length - 1];
      next.delete(id);
      if (!l || far(l, p) > 1e-6) ring.push(p);
      id = to;
    }
    if (ring.length > 3) out.push(ring);
  }
  return out;
}

// Areas above each level, and the lines around them.
export function contours(height, box, levels = 8, options) {
  if (levels && typeof levels === "object" && !Array.isArray(levels)) {
    options = levels;
    levels = 8;
  }
  const o = opts("contours", options, { step: null });
  if (typeof height !== "function") fail("contours", `height is a function (x, y) => number, got ${show(height)}`);
  const plain = all(box, 4), R = plain ? null : region("contours", box);
  const [x0, y0, w, h] = plain ? boxOf("contours", box) : [R.box[0], R.box[1], R.box[2] - R.box[0], R.box[3] - R.box[1]];
  const step = o.step === null ? max(w, h) / 110 : need("contours", "step", o.step, 0);
  const nx = ceil(w / step) + 1, ny = ceil(h / step) + 1;
  if (nx * ny > 4e6) fail("contours", `step ${step} is too small for this box`);
  const at = (i, j) => [x0 + (i * w) / (nx - 1), y0 + (j * h) / (ny - 1)];
  const F = Float64Array.from({ length: nx * ny }, (_, k) => {
    const [x, y] = at(k % nx, floor(k / nx));
    return need("contours", `height(${n(x)}, ${n(y)})`, height(x, y));
  });
  if (!Array.isArray(levels)) {
    const count = Math.round(need("contours", "levels", levels, 0)), low = least(F), high = most(F);
    levels = Array.from({ length: count }, (_, i) => lerp(low, high, (i + 0.5) / count));
  }
  return levels.map(level => {
    const e = step * 0.07;
    let d = "", line = "";
    for (const ring of march(F, nx, ny, need("contours", "each level", level), at)) {
      const s = ring.findIndex((p, i) => p[2] && !ring[(i + 1) % ring.length][2]) + 1; // where it leaves the edge of the box
      const p = [...ring.slice(s), ...ring.slice(0, s)];
      d += fit(p, e, true);
      if (!s && !p[0][2]) line += fit(p, e, true);
      for (let i = 0, k; s && i < p.length; i = k) {
        k = i;
        while (k < p.length && p[k][2] === p[i][2]) k++;
        if (!p[i][2] && k - i > 1) line += fit(p.slice(i, k), e); // the line leaves out the edge of the box
      }
    }
    return { level, d: R && d ? clip(d, box) : d, line: R && line ? clip(line, box) : line };
  });
}

// Stones that fit together. Each keeps the ground that is nearer to it than to any other, less half a joint.
export function stones(shape, options) {
  const o = opts("stones", options, { size: 30, gap: 3, flat: 1.5, seed: 1 });
  const R = region("stones", shape), r = random(o.seed), f = sqrt(o.flat), [x0, y0, x1, y1] = R.box;
  fits("stones", R, o.size * 0.1, "size");
  // The middles, [x, y, size], in a space squeezed sideways so that the stones come out wider than tall.
  const B = bins(o.size), middles = [];
  for (const k of [1.35, 1, 0.75, 0.55]) { // large ones first, small ones into what is left
    for (let t = (((x1 - x0) * (y1 - y0)) / o.size ** 2) * 45; t > 0; t--) {
      const x = r(x0, x1), y = r(y0, y1), m = o.size * k * r(0.88, 1.1);
      if (!R.inside(x, y) || B.near(x / f, y * f, o.size * 1.5, (q, d) => d < (m + q[2]) * 0.46)) continue;
      const middle = [x / f, y * f, m];
      middles.push(middle);
      B.add(middle);
    }
  }
  // The outline of a stone with its corners cut round. Where it bends round a corner of the wall it stays sharp, or it would
  // stick out there. `way` is the direction in which the outline runs.
  const roundOff = (q, way) => {
    const big = o.size * 0.42;
    const sides = q.map((p, i) => {
      const a = q[(i + q.length - 1) % q.length], c = q[(i + 1) % q.length];
      const turn = (p[0] - a[0]) * (c[1] - p[1]) - (p[1] - a[1]) * (c[0] - p[0]);
      if (turn * way <= 0) return nums(p);
      const from = between(p, a, min(0.35, big / far(a, p))), to = between(p, c, min(0.35, big / far(p, c)));
      return `${nums(from)}Q${nums([...p, ...to])}`;
    });
    return `M${sides.join("L")}Z`;
  };
  return middles.flatMap(([x, y, m]) => {
    const near = [], s = 3 * o.size;
    B.near(x, y, o.size * 2.6, (q, d) => {
      if (d > 0) near.push([q, d]);
      return false;
    });
    let P = [[x - s, y - s], [x + s, y - s], [x + s, y + s], [x - s, y + s]].map(([a, b]) => [a * f, b / f]);
    for (const [q] of near.sort((a, b) => a[1] - b[1])) { // cut off what is nearer to this neighbour
      const a = (q[0] - x) / f, b = (q[1] - y) * f;
      const c = (q[0] ** 2 + q[1] ** 2 - q[2] ** 2 / 4 - x * x - y * y + (m * m) / 4) / 2 - (o.gap / 2) * hypot(a, b);
      const side = p => a * p[0] + b * p[1] - c;
      P = P.flatMap((p, i) => {
        const t = P[(i + 1) % P.length], u = side(p), v = side(t), kept = u <= 0 ? [p] : [];
        if (u < 0 !== v < 0 && u !== v) kept.push(between(p, t, u / (u - v)));
        return kept;
      });
    }
    if (P.length < 3) return [];
    const way = area(P), pieces = overlap([P], R).filter(q => abs(area(q)) > (area(q) * way > 0 ? o.size ** 2 * 0.04 : 0));
    const drawn = pieces.map(q => roundOff(thin([...q, q[0]], 0.04).slice(0, -1), way));
    return pieces.some(q => area(q) * way < 0) ? [drawn.join("")] : drawn; // a hole in the wall inside one stone stays a hole
  });
}

// The grain of a plank, or the rings on the end of a log: contour lines of a height that rises by 1 from ring to ring.
export function wood(shape, options) {
  const o = opts("wood", options, { gap: 8, end: null, angle: 0, knots: [], seed: 1 });
  const R = region("wood", shape), [x0, y0, x1, y1] = R.box, g = o.gap, seed = o.seed * 7;
  fits("wood", R, g * 0.3);
  if (o.end) pair("wood", "end, the middle of the rings,", o.end);
  const angle = need("wood", "angle", o.angle), c = cos(angle * RAD), s = sin(angle * RAD), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const turn = (x, y) => [(x - cx) * c + (y - cy) * s, (y - cy) * c - (x - cx) * s]; // along and across the plank
  if (!Array.isArray(o.knots)) fail("wood", `knots is a list of [x, y, radius], got ${show(o.knots)}`);
  const knots = o.knots.map(k => (all(k, 3) ? [...turn(k[0], k[1]), k[2]] : fail("wood", `each knot is [x, y, radius], got ${show(k)}`)));
  const uneven = q => q + 0.9 * noise(q * 0.31, 4.4, seed) + 0.35 * noise(q * 0.9, 1.7, seed + 1); // wide and narrow years
  const rings = (x, y) => {
    const a = Math.atan2(y - o.end[1], x - o.end[0]), q = hypot(x - o.end[0], y - o.end[1]) / g;
    const lopsided = 1 - 0.13 * cos(a - 0.6) - 0.03 * cos(3 * a + 1) + 0.05 * noise(cos(a) * 1.7 + 5, sin(a) * 1.7 + q * 0.06, seed);
    return uneven(q * lopsided + 0.13 * noise(cos(a) * 7, sin(a) * 7 + q * 0.3, seed + 2));
  };
  const from = R.wide * (0.5 - 0.9 * noise(seed + 0.5, 0.5, 3));
  const plank = (x, y) => {
    const [u, v0] = turn(x, y);
    let v = v0;
    for (const [ku, kv, kr] of knots) { // the grain flows round a knot like water round a post
      const dv = v - kv, q = hypot((u - ku) * 0.62, dv);
      if (q < kr) return 0.5 + (q / kr) * 2.5 + 0.12 * noise((u / kr) * 2, (v / kr) * 2, seed);
      v = kv + dv * (1 - (kr / q) ** 2 * Math.exp((kr - q) / kr / 5));
    }
    const across = v + g * 2.2 * noise(u / g / 26, 0.5, seed) - g, length = (u + from) * 0.075 + g * 0.8 * noise(u / g / 9, 7.7, seed);
    return uneven(hypot(across, length) / g + 0.1 * noise(u / g / 3, (v / g) * 1.2, seed + 3));
  };
  const height = (x, y) => {
    const q = (o.end ? rings : plank)(x, y);
    return 0.17 + 0.08 * noise(Math.round(q) * 1.37, 2.2, seed) - abs(q - Math.round(q)); // above 0 near each whole number
  };
  const { d } = contours(height, [x0, y0, x1 - x0, y1 - y0], [0], { step: max(g / 7, R.wide / 450) })[0];
  return d && clip(d, shape);
}

// Rows of waves, larger towards the front.
export function waves(box, options) {
  const o = opts("waves", options, { rows: 6, height: 16, length: 90, seed: 1 });
  const [x0, y0, w, h] = boxOf("waves", box), x1 = x0 + w, y1 = y0 + h;
  return Array.from({ length: Math.round(o.rows) }, (_, k) => {
    const big = lerp(0.3, 1, (k + 1) / o.rows), len = o.length * big, H = o.height * big;
    const y = y0 + H + (h - H) * (k / o.rows) ** 1.25, shift = noise(k * 3.1, 0.5, o.seed) * 9 + k * 0.37, p = [];
    for (let x = x0 - len * 0.1; x < x1 + len * 0.2; x += len / 14) {
      const u = x / len, bent = u + shift + 0.3 * noise(u / 1.7, k * 5.3, o.seed);
      const up = 1 - abs(sin(Math.PI * bent)) ** 0.75; // sharp crests, wide troughs
      p.push([x, y - H * up * (0.62 + 0.5 * noise(u / 1.3 + 40, k * 7.7, o.seed))]);
    }
    const line = clip(curve(p), [[x0, y0 - 1e4], [x1, y0 - 1e4], [x1, y1], [x0, y1]]);
    return { d: `${line}L${nums([x1, y1])}L${nums([x0, y1])}Z`, line };
  });
}

// ---------------- space: x to the right, y up, z towards you
// Turns places in space into places in the picture. The third number it gives is the nearness.
export function camera(options) {
  const o = opts("camera", options, { yaw: 35, pitch: 25, scale: 1, at: [0, 0], distance: 0 });
  const [ca, sa, cb, sb] = [o.yaw, o.pitch].flatMap(a => [cos(a * RAD), sin(a * RAD)]);
  const turn = ([x, y, z]) => {
    const Z = sa * x + ca * z;
    return [ca * x - sa * z, cb * y - sb * Z, sb * y + cb * Z];
  };
  pair("camera", "at, where [0, 0, 0] lands in the picture,", o.at);
  const cam = (...place) => {
    const p = Array.isArray(place[0]) ? place[0] : place;
    if (!all(p, 3)) fail("camera", `it turns a point [x, y, z] into a picture point, got ${show(p)}`);
    const [X, Y, Z] = turn(p);
    const k = o.scale * (o.distance ? o.distance / (o.distance - Z) : 1);
    return k > 0 && k < 1e6
      ? [o.at[0] + X * k, o.at[1] - Y * k, Z]
      : fail("camera", `the point ${show(p)} is behind the camera; make distance larger than ${n(Z)}`);
  };
  return Object.assign(cam, { turn, eye: o.distance });
}

const LIGHT = [-0.42, 0.78, 0.46]; // over the viewer's left shoulder
function lens(fn, cam) {
  if (typeof cam !== "function" || !cam.turn) fail(fn, `the first argument is a camera, const cam = camera({ yaw: 35, pitch: 25 }); got ${show(cam)}`);
}

// Can a face through p, looking in the direction m, be seen?
const facing = (cam, m, p) => {
  const N = cam.turn(m), P = cam.turn(p);
  return (cam.eye ? N[2] * (cam.eye - P[2]) - N[0] * P[0] - N[1] * P[1] : N[2]) > 1e-9;
};

const face = (cam, side, p, m, more) => {
  const N = cam.turn(m), q = p.map(a => cam(a).slice(0, 2)), lit = sum(N.map((v, i) => v * LIGHT[i]));
  return { side, ...more, points: q, d: poly(q), tone: r2(clamp(1 - lit)) };
};

// Back to front: under(a, b) says that a has to be drawn before b.
function stack(items, under) {
  const done = new Set(), out = [];
  const visit = q => {
    if (done.has(q)) return;
    done.add(q);
    for (const p of items) if (!done.has(p) && under(p, q)) visit(p);
    out.push(q);
  };
  items.forEach(visit);
  return out;
}

// The visible faces of boxes, from the farthest box to the nearest.
export function boxes(cam, list) {
  lens("boxes", cam);
  if (all(list, 6)) list = [list];
  if (!Array.isArray(list) || !list.length) fail("boxes", `pass a list of boxes [x, y, z, width, height, depth], got ${show(list)}`);
  const names = [["left", "right"], ["bottom", "top"], ["back", "front"]], axes = [0, 1, 2];
  const unit = (k, way) => axes.map(q => (q === k ? way : 0));
  const solid = list.map((b, i) => {
    if (!all(b, 6) || min(b[3], b[4], b[5]) <= 0) fail("boxes", `box ${i} should be [x, y, z, width, height, depth] with sizes above 0, got ${show(b)}`);
    return { i, a: b.slice(0, 3), b: [b[0] + b[3], b[1] + b[4], b[2] + b[5]] }; // two opposite corners
  });
  // q is on the viewer's side of a plane that lies between the two
  const before = (p, q) =>
    axes.some(k => {
      if (p.b[k] <= q.a[k] + 1e-9 && facing(cam, unit(k, 1), p.b)) return true;
      return q.b[k] <= p.a[k] + 1e-9 && facing(cam, unit(k, -1), p.a);
    });
  return stack(solid, (p, q) => before(p, q) && !before(q, p)).flatMap(({ i, a, b }) => {
    const faces = [];
    for (const k of axes) {
      for (const way of [-1, 1]) {
        if (!facing(cam, unit(k, way), way > 0 ? b : a)) continue;
        const [u, v] = axes.filter(q => q !== k);
        const corner = (s, t) => {
          const p = way > 0 ? [...b] : [...a];
          p[u] = s ? b[u] : a[u];
          p[v] = t ? b[v] : a[v];
          return p;
        };
        const square = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
        faces.push(face(cam, names[k][way > 0 ? 1 : 0], square, unit(k, way), { box: i }));
      }
    }
    return faces;
  });
}

// The visible faces of an outline given depth: its walls from the farthest to the nearest, then the face towards the viewer.
export function extrude(cam, shape, depth, options) {
  lens("extrude", cam);
  need("extrude", "depth", depth, 0);
  const o = opts("extrude", options, { at: [0, 0, 0], flat: false }), R = region("extrude", shape);
  if (!all(o.at, 3)) fail("extrude", `at is a place [x, y, z], got ${show(o.at)}`);
  const dir = (x, y, z) => (o.flat ? [x, z, y] : [x, y, z]); // from the outline's own directions to those of space
  const put = (x, y, z) => dir(x, y, z).map((v, i) => v + o.at[i]);
  const walls = []; // each a run of edges: small turns belong to one rounded wall
  for (const ring of R.rings) {
    const p = thin([...ring, ring[0]], 1e-6).slice(0, -1), N = p.length;
    const E = p.map((a, i) => {
      const b = p[(i + 1) % N], L = far(a, b);
      let m = [(b[1] - a[1]) / L, (a[0] - b[0]) / L]; // outward
      if (R.inside((a[0] + b[0]) / 2 + m[0] * 1e-4, (a[1] + b[1]) / 2 + m[1] * 1e-4)) m = [-m[0], -m[1]];
      return { a, b, m, on: facing(cam, dir(m[0], m[1], 0), put(a[0], a[1], depth / 2)) };
    });
    const soft = i => {
      const e = E[(i + N - 1) % N], f = E[i % N];
      return e.on && f.on && e.m[0] * f.m[0] + e.m[1] * f.m[1] > 0.88;
    };
    const start = max(0, p.findIndex((_, i) => !soft(i)));
    let run = null;
    for (let k = 0; k < N; k++) {
      const e = E[(start + k) % N];
      if (!e.on) run = null;
      else if (run && soft(start + k)) run.push(e);
      else walls.push((run = [e]));
    }
  }
  // Seen along the depth, a wall is a line. Where two of them overlap across the view, the nearer one is drawn later.
  const V = [dir(1, 0, 0), dir(0, 1, 0)].map(m => cam.turn(m)[2]), l = hypot(...V) || 1, vx = V[0] / l, vy = V[1] / l;
  const span = ({ a, b }) => {
    const s = a[1] * vx - a[0] * vy, t = b[1] * vx - b[0] * vy; // across the view
    const z = a[0] * vx + a[1] * vy, w = b[0] * vx + b[1] * vy; // nearness
    return s < t ? [s, t, z, w] : [t, s, w, z];
  };
  const under = (P, Q) => {
    for (const e of P) {
      for (const f of Q) {
        const a = span(e), b = span(f), s = max(a[0], b[0]), t = min(a[1], b[1]);
        const z = q => lerp(q[2], q[3], ((s + t) / 2 - q[0]) / (q[1] - q[0]));
        if (t - s > 1e-7) return z(a) < z(b);
      }
    }
    return false;
  };
  const faces = stack(walls, under).map(run => {
    const line = [run[0].a, ...run.map(e => e.b)], m = [0, 1].map(k => sum(run.map(e => e.m[k]))), L = hypot(...m) || 1;
    const low = line.map(p => put(p[0], p[1], 0)), high = line.map(p => put(p[0], p[1], depth));
    return face(cam, "side", [...low, ...high.reverse()], dir(m[0] / L, m[1] / L, 0));
  });
  for (const [z, way, name] of [[depth, 1, o.flat ? "top" : "front"], [0, -1, o.flat ? "bottom" : "back"]]) {
    if (!facing(cam, dir(0, 0, way), put(0, 0, z))) continue;
    const rings = R.rings.map(q => q.map(p => put(p[0], p[1], z)));
    const cap = face(cam, name, rings[0], dir(0, 0, way));
    cap.d = rings.map(q => poly(q.map(cam))).join(""); // with its holes
    faces.push(cap);
  }
  return faces;
}

// A map projection that fits the places in the box: all points of a coast, or two opposite corners of a region. Both
// projections keep areas true.
export function project(places, box, options) {
  const o = opts("project", options, { pad: 0 }), [bx, by, bw, bh] = boxOf("project", box);
  const read = (p, what) => {
    if (!all(p, 2)) fail("project", `${what} should be [longitude, latitude], got ${show(p)}`);
    if (abs(p[1]) > 90 || abs(p[0]) > 360) {
      fail("project", `${what} is ${show(p)}, but a latitude lies between -90 and 90. Write longitude first: [longitude, latitude]`);
    }
    return [p[0] * RAD, p[1] * RAD];
  };
  if (!Array.isArray(places) || places.length < 2) {
    fail("project", `pass at least two places [longitude, latitude] that the map has to hold, got ${show(places)}`);
  }
  let rad = places.map((p, i) => read(p, `place ${i}`)), centre = null;
  if (rad.length === 2) {
    // Two corners stand for the region between them. Its edges are curved on the map, and have to fit as well.
    // Longitudes start again at 180, so from 170 to -170 is the short way, and from 110 to -67 the way over the Pacific. Corners
    // that do not start in the south may be the wrong way round, so there only more than half the globe is taken for a crossing.
    const [[a, b], [c, d]] = rad, wide = c - a < (d > b ? -Math.PI / 2 : -Math.PI) ? c - a + TAU : c - a;
    centre = a + wide / 2;
    const across = min(wide, TAU), west = centre - across / 2; // once round the globe at most, since each place is drawn once
    const steps = Array.from({ length: 25 }, (_, i) => i / 24);
    rad = steps.flatMap(t => [[west + across * t, b], [west + across * t, d], [west, lerp(b, d, t)], [west + across, lerp(b, d, t)]]);
  }
  const ball = rad.map(([a, b]) => [cos(b) * cos(a), cos(b) * sin(a), sin(b)]); // on a globe of radius 1
  const mid = [0, 1, 2].map(k => sum(ball.map(p => p[k]))), m = hypot(...mid) || 1;
  const a0 = Math.atan2(mid[1], mid[0]), b0 = Math.asin(mid[2] / m); // the middle of the places
  const lambert = (a, b) => {
    const k = sqrt(2 / (1 + sin(b0) * sin(b) + cos(b0) * cos(b) * cos(a - a0)));
    return [k * cos(b) * sin(a - a0), -k * (cos(b0) * sin(b) - sin(b0) * cos(b) * cos(a - a0))];
  };
  const equalEarth = (a, b) => {
    // Between two corners a longitude counts from the middle, the short way round; the hair keeps both ends of a world map apart.
    if (centre !== null) a -= centre + TAU * Math.round(((a - centre) / TAU) * (1 - 1e-9));
    const t = Math.asin((sqrt(3) / 2) * sin(b)), q = t * t, s = q * q * q;
    const across = 1.340264 - 0.243318 * q + s * (0.006251 + 0.034164 * q), up = 1.340264 - 0.081106 * q + s * (0.000893 + 0.003796 * q);
    return [(2 * sqrt(3) * a * cos(t)) / 3 / across, -t * up];
  };
  const wide = ball.some(p => sum(p.map((v, k) => v * mid[k])) / m < 0.2); // much of the world
  const flat = wide ? equalEarth : lambert, p = rad.map(q => flat(...q));
  const xs = p.map(q => q[0]), ys = p.map(q => q[1]), x0 = least(xs), x1 = most(xs), y0 = least(ys), y1 = most(ys);
  const k = min((bw - 2 * o.pad) / (x1 - x0 || 1e-9), (bh - 2 * o.pad) / (y1 - y0 || 1e-9));
  const at = (lon, lat) => {
    const q = flat(...read(Array.isArray(lon) ? lon : [lon, lat], "the place"));
    return [bx + bw / 2 + (q[0] - (x0 + x1) / 2) * k, by + bh / 2 + (q[1] - (y0 + y1) / 2) * k];
  };
  return Object.assign(at, { km: k / 6371 });
}

// ---------------- people
// All lengths are in hundredths of the figure's height. A pose is in degrees: 0 hangs down, 90 points forward.
// Arms are [upper, lower, hand], legs [thigh, shin, foot]; hand and foot may be left out.
const POSES = {
  stand: { lean: 1, head: 0, armNear: [-2, 10], armFar: [5, 18], legNear: [-1, -3], legFar: [5, 0] },
  walk: { lean: 4, head: 0, armNear: [-26, -8], armFar: [26, 44], legNear: [25, 13, 106], legFar: [-13, -43, 60] },
  run: { lean: 12, head: -8, armNear: [-50, 40], armFar: [48, 130], legNear: [62, -20, 82], legFar: [-30, -88, 20] },
  sit: { lean: -3, head: 4, armNear: [16, 66], armFar: [22, 72], legNear: [87, 4], legFar: [84, -19] },
  work: { lean: 12, head: 14, armNear: [32, 82, 92], armFar: [48, 88, 94], legNear: [86, 6], legFar: [84, -16] },
  kneel: { lean: 10, head: 14, armNear: [40, 70], armFar: [50, 80], legNear: [88, 0], legFar: [-4, -84, -75] },
  reach: { lean: 4, head: -20, armNear: [148, 164], armFar: [126, 146], legNear: [-4, -9], legFar: [6, -7] },
  point: { lean: 0, head: -2, armNear: [88, 92, 92], armFar: [4, 14], legNear: [-1, -3], legFar: [5, 0] },
  carry: { lean: -5, head: 6, armNear: [2, 80], armFar: [8, 84], legNear: [18, 5, 99], legFar: [-13, -35, 66] },
  push: { lean: 22, head: -14, armNear: [74, 84, 140], armFar: [80, 90, 140], legNear: [36, -10], legFar: [-24, -47, 62] },
};

// Limbs: how far along the two bones (1 is the joint, 2 the end), then the room to the front and to the back.
const LEG = [
  [0.02, 6.3, 7], [0.3, 6.1, 6.4], [0.62, 5.2, 5], [0.86, 4.5, 4.2], [1, 4.3, 3.9], [1.2, 3.9, 4.4], [1.45, 3.4, 4.6], [1.75, 3.2, 3.8], [1.97, 3.7, 3.7],
];
const ARM = [
  [0.12, 4, 4.1], [0.45, 3.6, 3.8], [0.8, 3.1, 3.4], [1, 2.9, 3.2], [1.2, 3.1, 3.3], [1.55, 2.8, 2.9], [1.93, 2.5, 2.4],
];
// Outlines as [towards the front, down]; for the trunk [towards the front, up from the hips].
const TOP = [
  [3.2, 31.6], [3.2, 31.6], [5.2, 28.6], [6.9, 23], [7, 17.5], [6.3, 10], [6.5, 1.6], [6.5, 1.6], [-6.9, 1.2],
  [-6.9, 1.2], [-5.7, 9], [-6, 16], [-7.3, 22.5], [-6.5, 28], [-3.8, 31.9], [-3.8, 31.9], [-0.4, 31],
];
const HAND = [
  [-2, -1.6], [2.4, -2.2], [5.4, -1.9], [8, -1], [9.1, 0.1], [8.4, 0.9], [5.4, 1.2], [5.4, 1.2], [6.2, 2.3],
  [5.5, 3], [3.3, 2.7], [1.1, 1.8], [-2, 1.6],
];
const SHOE = [
  [-3.7, 0], [-3.7, 0], [-4.3, 1.4], [-3.7, 3.4], [-3.4, 5.6], [-3.4, 5.6], [2.6, 5.8], [2.6, 5.8], [5, 4],
  [8.4, 2.9], [10.8, 1.9], [11.3, 0.6], [10.7, 0], [10.7, 0],
];
const HEAD = [
  [-4.4, 2.6], [-4.4, 2.6], [-1.9, 1.6], [-1.9, 1.6], [-0.6, 5], [1.8, 6], [4.1, 6.75], [5.3, 6.5], [5.75, 5.5],
  [5.3, 4.55], [5.75, 3.95], [5.5, 3.45], [6, 2.9], [5.7, 2.2], [5.95, 1.75], [7.05, 1.3], [6.95, 0.75], [6.05, -0.9],
  [5.45, -2], [5.75, -3.1], [5, -5], [2.6, -6.9], [-0.8, -7.4], [-4, -6.2], [-6, -3.2], [-6, 0.2],
];
const HAIR = {
  short: [
    [4.9, -4.4], [4.9, -4.4], [3.6, -4.1], [2.6, -3.1], [1.5, -2.8], [1.1, -0.9], [0.5, 0.5], [-0.4, 0.3], [-0.9, -1.1],
    [-2.2, -1.2], [-2.7, 0.4], [-2.6, 2], [-3.8, 3.6], [-5.3, 2.8], [-6.7, 0.2], [-6.9, -3.2], [-5, -6.7], [-1.2, -8.5],
    [2.8, -7.9], [5.2, -6.2],
  ],
  long: [
    [5.4, -4.2], [5.4, -4.2], [3.4, -4.6], [1.6, -3.4], [0.9, -0.6], [0.6, 3], [-0.6, 7.4], [-1.6, 11], [-3.2, 13.4],
    [-3.2, 13.4], [-6.6, 11.6], [-7.8, 6], [-7.6, 0], [-7.2, -4], [-4.8, -7.4], [-0.8, -8.8], [3.2, -8], [5.4, -6],
  ],
  bun: [
    [5.2, -4.2], [5.2, -4.2], [3.6, -4.3], [2.2, -3.2], [1.2, -1.4], [-0.6, -1.2], [-2.3, -1], [-3, 0.8], [-4.4, 2.2],
    [-6, 0.6], [-6.6, -1.2], [-8.6, -0.6], [-10.6, -2], [-10.8, -4.6], [-9, -6.2], [-7, -5.6], [-5, -7.2], [-1.2, -8.5],
    [2.8, -7.9], [5.2, -6.2],
  ],
};

// A person seen from the side, as parts in drawing order.
export function figure(pose, options) {
  const o = opts("figure", options, { height: 100, at: [0, 0], left: false, hair: "short" });
  pair("figure", "at, the ground under the hips,", o.at);
  if (!HAIR[o.hair]) fail("figure", `hair is one of ${Object.keys(HAIR).join(", ")}, got ${show(o.hair)}`);
  if (typeof pose === "string" && !POSES[pose]) fail("figure", `there is no pose "${pose}". The poses are ${Object.keys(POSES).join(", ")}`);
  const P = typeof pose === "string" ? POSES[pose] : { ...POSES.stand, ...opts("figure", pose, POSES.stand) };
  for (const k of ["armNear", "armFar", "legNear", "legFar"]) {
    if (!all(P[k], 2)) fail("figure", `${k} is a pair of angles such as [${POSES.stand[k]}], got ${show(P[k])}`);
    if (k.startsWith("leg") && P[k][1] > P[k][0] + 5) {
      fail("figure", `the knee of ${k} bends the wrong way: the shin angle must not be larger than the thigh angle, got ${show(P[k])}`);
    }
  }
  const parts = [];
  const add = (kind, isFar, list, more) => parts.push({ kind, far: isFar, list, ...more });
  // From p a length l in the direction a, and f to the front of that direction.
  const go = (p, a, l, f = 0) => [p[0] + sin(a * RAD) * l + cos(a * RAD) * f, p[1] + cos(a * RAD) * l - sin(a * RAD) * f];
  const bow = u => 180 - P.lean * (0.5 + u / 33); // the back bends more the higher up
  const spine = (f, u) => {
    let p = [0, 0];
    for (let i = 0.5; i < 12; i++) p = go(p, bow((u * i) / 12), u / 12);
    return go(p, bow(u), 0, -f);
  };
  // The smooth outline around two bones of lengths la and lb, in the directions p and q. A bent joint gets a crease on its
  // inner side. The top is round; the line of a sleeve leaves that part out, since it lies on the trunk.
  const limb = (kind, isFar, a, [p, q], la, lb, girth, cap) => {
    const b = go(a, p, la), h = abs(q - p) / 2;
    const side = front => {
      const inner = front !== q < p;
      return girth.flatMap(([s, before, behind]) => {
        const w = front ? before : -behind, l = s < 1 ? la * (1 - s) : lb * (s - 1);
        if (s === 1) {
          const c = go(b, (p + q) / 2, 0, inner ? w / cos(h * RAD) : w);
          return inner && h > 20 ? [c, c] : [c];
        }
        if (inner && l < abs(w) * Math.tan(h * RAD) + 1) return []; // inside the crease
        return [s < 1 ? go(b, p, -l, w) : go(b, q, l, w)];
      });
    };
    const f = side(true), r = side(false).reverse(), line = [...f, f[f.length - 1], r[0], ...r];
    const round = [go(a, p, -cap * 0.7, -cap * 0.75), go(a, p, -cap), go(a, p, -cap * 0.7, cap * 0.75)];
    add(kind, isFar, [...line, ...round], kind === "top" ? { open: line } : {});
    return go(b, q, lb);
  };
  const arm = ([a, b, c = b + 6], isFar) => {
    const shoulder = spine(isFar ? 1.4 : -0.2, 28.6 + 2.6 * ease(70, 150, a)); // it rises with the arm
    const wrist = go(go(shoulder, a, 17), b, 14), hand = HAND.map(q => go(wrist, c, ...q));
    add("skin", isFar, hand);
    limb("top", isFar, shoulder, [a, b], 17, 14, ARM, 4.1);
    return go(wrist, c, 4);
  };
  const leg = ([a, b, c = 90], isFar) => {
    const hip = [isFar ? 0.4 : 0, 0], ankle = go(go(hip, a, 23.5), b, 22.5), shoe = SHOE.map(([x, y]) => go(ankle, c, x, y - 4.4));
    add("shoes", isFar, shoe);
    limb("legs", isFar, hip, [a, b], 23.5, 22.5, LEG, 6.6);
  };
  const tilt = P.lean * 1.5 + P.head, skull = go(spine(0, 33), 180 - tilt, 9, -0.6);
  const onHead = ([x, y]) => go(skull, 180 - tilt, -y, -x);
  const neck = [spine(3, 29.5), onHead([2.2, 4]), onHead([-5.2, -0.5]), spine(-3.4, 30)];
  const eye = [[3.5, -0.8], [4.5, -1.1], [5.1, -0.7]], brow = [[3.3, -2.4], [4.4, -2.9], [5.3, -2.5]];
  const handFar = arm(P.armFar, true);
  leg(P.legFar, true);
  leg(P.legNear, false);
  add("skin", false, neck.flatMap(q => [q, q]));
  add("top", false, TOP.map(q => spine(...q)));
  add("skin", false, HEAD.map(onHead));
  add("face", false, eye.map(onHead), { stroke: true });
  add("face", false, brow.map(onHead), { stroke: true });
  add("hair", false, HAIR[o.hair].map(onHead));
  const hand = arm(P.armNear, false);
  // The lowest point stands on the ground.
  const k = o.height / 100, ground = most(parts.flatMap(p => p.list.map(q => q[1])));
  const put = q => [o.at[0] + q[0] * (o.left ? -k : k), o.at[1] + (q[1] - ground) * k];
  const drawn = parts.map(({ kind, far: isFar, list, open, stroke: only }) => {
    const d = curve(list.map(put), { close: !only });
    return { kind, far: isFar, d: only ? "" : d, line: open ? curve(open.map(put)) : d };
  });
  return Object.assign(drawn, { hand: put(hand), handFar: put(handFar), seat: put([-0.5, 6.8]), head: put(skull) });
}

// ---------------- charts and labels
// Puts values where they belong on an axis.
export function scale(from, to) {
  for (const v of [from, to]) {
    if (!all(v, 2)) fail("scale", `both arguments are pairs of numbers: scale([0, 80], [40, 440]) puts 0 at 40 and 80 at 440; got ${show(v)}`);
  }
  if (from[0] === from[1]) fail("scale", `the values run from ${from[0]} to ${from[1]}, which is no range`);
  return v => lerp(to[0], to[1], (need("scale", "the value", v) - from[0]) / (from[1] - from[0]));
}

// Round numbers between two values.
export function ticks(from, to, about = 5) {
  need("ticks", "the start", from);
  need("ticks", "the end", to);
  need("ticks", "how many", about, 0);
  const lo = min(from, to), hi = max(from, to);
  if (lo === hi) return [lo];
  const raw = (hi - lo) / about, ten = 10 ** floor(Math.log10(raw)), miss = step => abs(Math.log(step / raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * ten).reduce((a, b) => (miss(b) < miss(a) ? b : a));
  const first = ceil(lo / step - 1e-9), count = floor(hi / step + 1e-9) - first + 1;
  return Array.from({ length: count }, (_, i) => +((first + i) * step).toPrecision(12) || 0);
}

// The line from a label to what it names. Its bars, joint and dot all turn the same way, so they merge into one shape.
export function leader(from, to, options) {
  const o = opts("leader", options, { width: 1, dot: 2.4, angle: 45 }), h = o.width / 2;
  const [[x, y], [X, Y]] = points("leader", [from, to]), dx = X - x, dy = Y - y;
  const slope = Math.tan(clamp(need("leader", "angle", o.angle), 5, 85) * RAD), run = abs(dy) / slope;
  const bend = run <= abs(dx) ? [X - Math.sign(dx) * run, y] : [X, y + Math.sign(dy) * abs(dx) * slope]; // level first, or slanting first when it is steep
  const p = [[x, y], bend, [X, Y]].filter((q, i, a) => !i || far(q, a[i - 1]) > 0.01);
  const bar = (a, b) => {
    const c = Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD;
    return trail([polar(...a, h, c - 90), polar(...b, h, c - 90), polar(...b, h, c + 90), polar(...a, h, c + 90)], true);
  };
  const bars = p.slice(1).map((b, i) => bar(p[i], b)).join("");
  return bars + (p.length > 2 ? dot(...p[1], h) : "") + (o.dot > 0 ? dot(X, Y, o.dot) : "");
}

// ---------------- the last step: SVG text
// Checks a path and a colour before they are written down.
function sound(fn, d, colour) {
  d = text(d, true);
  if (typeof d !== "string") {
    const hint = Array.isArray(d) ? "; turn points into one with curve(points) or poly(points)" : "";
    fail(fn, `the first argument is a path string, got ${show(d)}${hint}`);
  }
  const bad = /NaN|undefined|null|Infinity/.exec(d);
  if (bad) fail(fn, `there is ${bad[0]} in the path`);
  if (typeof colour !== "string") fail(fn, `the second argument is a colour such as "#c33", got ${show(colour)}`);
  return d;
}

export function fill(d, colour, more = "") {
  d = sound("fill", Array.isArray(d?.[0]) ? straight("fill", d) : d, colour);
  if (d && !/z/i.test(d)) {
    const why = "this path is made of open lines, so there is nothing to fill; use stroke(path, colour, width), or end the path with Z";
    fail("fill", `${why}. To clip an area given as points, write clip(poly(points), shape)`);
  }
  return d && `<path d="${d}" fill="${colour}"${more && " " + more}/>`;
}

export function stroke(d, colour, width = 1, more = "") {
  d = sound("stroke", d, colour);
  need("stroke", "width", width, 0);
  const look = `stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"`;
  return d && `<path d="${d}" fill="none" stroke="${colour}" ${look}${more && " " + more}/>`;
}

// The whole picture. Parts may be nested lists; empty ones are left out.
export function svg(width, height, parts, label = "") {
  need("svg", "width", width, 0);
  need("svg", "height", height, 0);
  const body = [parts].flat(9).filter(p => p !== "" && p !== false && p !== null && p !== undefined);
  body.forEach((p, i) => {
    if (typeof p !== "string") fail("svg", `part ${i} should be SVG text from fill(...) or stroke(...), got ${show(p)}`);
    if (/^\s*M[^<]*$/.test(p)) fail("svg", `part ${i} is a bare path; wrap it in fill(path, colour) or stroke(path, colour, width)`);
  });
  const name = String(label).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(width)} ${n(height)}" role="img"`;
  return `${open}${name && ` aria-label="${name}"`}>${body.join("")}</svg>`;
}

// Run directly, not imported: print the manual, with an import line that works from any folder.
const script = typeof process === "undefined" ? null : process.argv[1];
if (script && import.meta.filename) {
  const disk = process.getBuiltinModule?.("node:fs");
  const real = disk?.existsSync(script) ? disk.realpathSync(script) : script;
  if (real === import.meta.filename) console.log(HELP.replace('"./draw.mjs"', JSON.stringify(import.meta.url)));
}
