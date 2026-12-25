// Tests for draw.mjs. Paths are read back with a small parser of their own, and places are checked with geometry of their
// own, so that the library never marks its own work.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as draw from "../skills/bespoke/scripts/draw.mjs";

const script = fileURLToPath(new URL("../skills/bespoke/scripts/draw.mjs", import.meta.url));
const functions = Object.keys(draw).filter(k => typeof draw[k] === "function");

// ---------------- reading paths back
function bezier(p) {
  return Array.from({ length: 10 }, (_, i) => {
    const t = (i + 1) / 10;
    let q = p;
    while (q.length > 1) q = q.slice(1).map((b, k) => [q[k][0] + (b[0] - q[k][0]) * t, q[k][1] + (b[1] - q[k][1]) * t]);
    return q[0];
  });
}

function arc([x, y], r, large, sweep, [X, Y]) {
  const L = Math.hypot(X - x, Y - y),
    h = Math.sqrt(Math.max(0, r * r - (L * L) / 4)) * (large === sweep ? -1 : 1);
  const cx = (x + X) / 2 - ((Y - y) / L) * h,
    cy = (y + Y) / 2 + ((X - x) / L) * h;
  const a = Math.atan2(y - cy, x - cx);
  let b = Math.atan2(Y - cy, X - cx);
  if (sweep && b < a) b += 2 * Math.PI;
  if (!sweep && b > a) b -= 2 * Math.PI;
  return Array.from({ length: 32 }, (_, i) => {
    const t = a + ((b - a) * (i + 1)) / 32;
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  });
}

// Path text to [{ points, closed }]. It knows only what the library writes, and stops at anything else.
function read(d) {
  const tokens = d.match(/[a-z]|-?\d*\.?\d+/gi) ?? [],
    out = [];
  let i = 0,
    at = [0, 0],
    run;

  const number = () => {
    const v = Number(tokens[i++]);
    assert.ok(Number.isFinite(v), `a number is missing in ${d.slice(0, 80)}`);
    return v;
  };

  while (i < tokens.length) {
    const op = tokens[i++],
      relative = op === op.toLowerCase();
    const pair = () => (relative ? [at[0] + number(), at[1] + number()] : [number(), number()]);
    if (op === "Z") {
      run.closed = true;
      continue;
    }
    if (op === "M") {
      at = pair();
      run = { points: [at], closed: false };
      out.push(run);
      continue;
    }

    while (i < tokens.length && !/[a-z]/i.test(tokens[i])) {
      const kind = op.toUpperCase();
      let next;
      if (kind === "L") next = [pair()];
      else if (kind === "C") next = bezier([at, pair(), pair(), pair()]);
      else if (kind === "Q") next = bezier([at, pair(), pair()]);
      else if (kind === "A") {
        const [r, , , large, sweep] = [number(), number(), number(), number(), number()];
        next = arc(at, r, large, sweep, pair());
      } else assert.fail(`"${op}" does not belong in a path`);

      run.points.push(...next);
      at = next[next.length - 1];
    }
  }
  return out;
}

// ---------------- geometry
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lengthOf = p => p.slice(1).reduce((s, q, i) => s + far(p[i], q), 0);
const areaOf = p => p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0) / 2;
const inkOf = d => Math.abs(read(d).reduce((s, r) => s + areaOf(r.points), 0));

function inside(rings, [x, y]) {
  let odd = false;
  for (const r of rings) {
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) odd = !odd;
    });
  }
  return odd;
}

function edgeDistance(rings, p) {
  let least = Infinity;
  for (const r of rings) {
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
      least = Math.min(least, far(p, [a[0] + dx * t, a[1] + dy * t]));
    });
  }
  return least;
}

function assertInside(d, rings, slack, what) {
  const runs = read(d);
  assert.ok(runs.length > 3, `${what} drew almost nothing`);
  for (const p of runs.flatMap(r => r.points)) {
    assert.ok(
      inside(rings, p) || edgeDistance(rings, p) <= slack,
      `${what} leaves the shape at ${p.map(v => v.toFixed(2))}`
    );
  }
}

// ---------------- shapes to try everything on
const L = [[20, 20], [160, 20], [160, 70], [80, 70], [80, 160], [20, 160]];
const frame = [[[10, 10], [170, 10], [170, 150], [10, 150]], [[50, 50], [120, 50], [120, 110], [50, 110]]];
const star = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 32 : 80,
    a = (i * Math.PI) / 5;
  return [90 + r * Math.sin(a), 85 - r * Math.cos(a)];
});

const blob = "M40 20C90 0 150 30 160 80S120 170 80 160Q20 150 15 100T40 20Z";
const blobRing = draw.along(blob, { step: 0.5 }).map(p => [p[0], p[1]]);
const shapes = {
  "a convex shape": [draw.oval(90, 85, 80, 60)],
  "an L": [L],
  "a star": [star],
  "a frame with a hole": frame,
  "a curved path": [blobRing]
};

const passed = { "a curved path": blob, "a frame with a hole": frame };
const shapeFor = name => passed[name] ?? shapes[name][0];
const view = { yaw: 35, pitch: 25 };
const row = (cam, k) => [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(e => cam(e)[k] * (k === 1 ? -1 : 1));

describe("the manual", () => {
  const signature = /(?:^ {2}|\) {3})([a-z]\w*)\(/gm;
  const listed = [...draw.HELP.split("FOUR MANNERS")[0].matchAll(signature)].map(m => m[1]);

  test("lists every function once, and nothing else", () => {
    assert.deepEqual([...listed].sort(), [...functions].sort());
  });

  test("shows the options that the functions really take", () => {
    const calls = {
      curve: o => draw.curve(L, o),
      brush: o => draw.brush(L, 3, o),
      along: o => draw.along(L, o),
      poly: o => draw.poly(L, o),
      oval: o => draw.oval(5, 5, 5, 5, o),
      hatch: o => draw.hatch(L, o),
      engrave: o => draw.engrave(L, o),
      stipple: o => draw.stipple(L, o),
      halftone: o => draw.halftone(L, o),
      carve: o => draw.carve(L, o),
      shade: o => draw.shade(L, o),
      scatter: o => draw.scatter(L, o),
      contours: o => draw.contours(() => 1, [0, 0, 9, 9], 1, o),
      stones: o => draw.stones(L, o),
      wood: o => draw.wood(L, o),
      waves: o => draw.waves([0, 0, 9, 9], o),
      camera: o => draw.camera(o),
      extrude: o => draw.extrude(draw.camera(), L, 5, o),
      project: o => draw.project([[0, 0], [1, 1]], [0, 0, 9, 9], o),
      figure: o => draw.figure("walk", o),
      leader: o => draw.leader([0, 0], [9, 9], o),
    };
    for (const [name, call] of Object.entries(calls)) {
      const line = draw.HELP.split("\n").find(l => l.startsWith(`  ${name}(`));
      const shown = /\{ (.*?) \}\)/
        .exec(line)[1]
        .replace(/\[[^\]]*\]/g, "")
        .split(",")
        .map(s => s.split(":")[0].trim());
      let message = "";
      assert.throws(() => call({ nonsense: 1 }), e => ((message = e.message), true), name);
      assert.deepEqual(shown.sort(), /The options are (.*)$/.exec(message)[1].split(", ").sort(), name);
    }
  });

  test("is what --help prints, and its example runs from another folder", () => {
    const help = spawnSync(process.execPath, [script, "--help"], { encoding: "utf8" });
    assert.equal(help.status, 0, help.stderr);
    assert.equal(help.stdout.replace(/from "file:[^"]*draw\.mjs"/, 'from "./draw.mjs"').trimEnd(), draw.HELP);
    const folder = mkdtempSync(join(tmpdir(), "draw-test-"));
    try {
      writeFileSync(join(folder, "example.mjs"), help.stdout.split("\nEXAMPLE\n")[1]);
      const run = spawnSync(process.execPath, ["example.mjs"], { cwd: folder, encoding: "utf8" });
      assert.equal(run.status, 0, run.stderr);
      const picture = readFileSync(join(folder, "pear.svg"), "utf8");
      assert.match(picture, /^<svg [^>]*viewBox="0 0 240 240"[^>]*aria-label="An engraved pear">.*<\/svg>$/s);
      assert.doesNotMatch(picture, /NaN|undefined/);
      assert.ok(picture.match(/<path /g).length >= 9);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

describe("points and paths are both welcome", () => {
  test("the four manners of the manual run, with a shape made as it says", () => {
    const [says, ...manners] = draw.HELP.split("FOUR MANNERS")[1].split("\n\nEXAMPLE")[0].split("\n");
    const makes = says.match(/(?:poly|curve)\(points.*?\)/g);
    assert.deepEqual(makes, ["poly(points)", "curve(points, { close: true })"]);
    const names = [...functions, "points", "shadowSide", "s", "ink", "paper", "colour", "dark"];
    const run = (code, s) =>
      new Function(...names, `return ${code}`)(...functions.map(k => draw[k]), L, blob, s, "#111111", "#ffffff", "#cc3333", "#222222");
    assert.equal(manners.length, 4);
    for (const make of makes)
      for (const line of manners) assert.match(run(line.slice(13), run(make)), /^(<path [^<]*\/>){2,3}$/, line);
    const [outer, inner] = read(draw.brush(draw.poly(L), 2, { wobble: 0.5 })).map(r => Math.abs(areaOf(r.points)));
    const area = Math.abs(areaOf(L));
    assert.ok(Math.max(outer, inner) > area && Math.min(outer, inner) < area, "a line around the shape, closed");
  });

  test("fill takes a shape as points, with its holes, as the other functions do", () => {
    assert.equal(draw.fill(L, "#123"), draw.fill(draw.poly(L), "#123"));
    assert.equal(draw.fill(frame, "#123"), draw.fill(draw.poly(frame), "#123"));
    assert.throws(() => draw.fill([[0, 0], [NaN, 3], [4, 4]], "#123"), /^TypeError: fill: point 1 should be \[x, y\]/);
  });

  test("an oval can be coloured at once, and is still a list of points", () => {
    const whole = draw.oval(50, 50, 40, 20),
      part = draw.oval(50, 50, 40, 20, { from: 0, to: 90 });
    assert.equal(draw.fill(whole, "#123"), draw.fill(draw.poly(whole), "#123"));
    assert.equal(draw.stroke(whole, "#123"), draw.stroke(draw.poly(whole), "#123"));
    assert.equal(draw.stroke(part, "#123"), draw.stroke(draw.poly(part, { open: true }), "#123"), "a part stays open");
    const copy = whole.map(p => p);
    assert.deepEqual(whole, copy);
    for (const f of [draw.hatch, draw.curve, s => draw.brush(s, 3), s => draw.clip(s, L)])
      assert.equal(f(whole), f(copy));
  });

  test("an oval inside an oval is a hole", () => {
    const ovals = [draw.oval(90, 75, 70, 55), draw.oval(90, 75, 30, 22)],
      ring = draw.poly(ovals),
      size = Math.PI * (70 * 55 - 30 * 22);
    assert.ok(Math.abs(inkOf(ring) / size - 1) < 0.01);
    for (const f of [draw.poly, draw.hatch, draw.engrave, draw.wood, s => draw.clip(s, L), s => draw.fill(s, "#123")])
      assert.equal(f(ovals), f(ovals.map(o => o.map(p => p))));
    assert.ok(draw.distance(ovals)(90, 75) < 0);
    assert.equal(draw.stroke(ovals, "#123").match(/Z/g).length, 2);
  });

  test("a path of several pieces counts whole in a list of outlines", () => {
    const outer = draw.oval(90, 75, 70, 55),
      ring = draw.poly([draw.oval(90, 75, 50, 40), draw.oval(90, 75, 30, 22)]),
      three = [outer, draw.oval(90, 75, 50, 40), draw.oval(90, 75, 30, 22)];
    for (const f of [draw.poly, s => draw.fill(s, "#123"), s => draw.clip(s, L)])
      assert.ok(Math.abs(inkOf(f([outer, ring]).match(/M[^"]*/)[0]) - inkOf(f(three).match(/M[^"]*/)[0])) < 1);
    const deep = draw.distance([outer, ring]);
    assert.ok(deep(90, 75) > 0 && deep(130, 75) < 0 && deep(150, 75) > 0, "ink, a gap, ink");
  });

  test("close works for a path as it does for points", () => {
    const open = draw.poly(L, { open: true });
    assert.equal(draw.brush(open, 3, { close: true }), draw.brush(draw.poly(L), 3));
    assert.deepEqual(draw.along(open, { count: 7, close: true }), draw.along(draw.poly(L), { count: 7 }));
  });

  test("a place is two numbers or a point, whoever asks for it", () => {
    const cam = draw.camera(view),
      at = draw.project([[0, 0], [9, 9]], [0, 0, 90, 90]);
    assert.deepEqual(cam(1, 2, 3), cam([1, 2, 3]));
    assert.deepEqual(at([3, 4]), at(3, 4));
    assert.equal(draw.distance(L)([30, 40]), draw.distance(L)(30, 40));
    assert.equal(draw.shade(L)([30, 40]), draw.shade(L)(30, 40));
  });

  test("options are read as options where the neighbours have them", () => {
    const hill = (x, y) => x * y,
      box = [0, 0, 90, 60];
    assert.equal(draw.sector(50, 50, 10, 40, { from: 0, to: 90 }), draw.sector(50, 50, 10, 40, 0, 90));
    assert.equal(draw.noise(1.3, 2.7, { seed: 4, octaves: 2 }), draw.noise(1.3, 2.7, 4, 2));
    assert.deepEqual(draw.contours(hill, box, { step: 3 }), draw.contours(hill, box, 8, { step: 3 }));
  });
});

describe("numbers", () => {
  const cam = draw.camera({ ...view, at: [100, 100], distance: 600 });
  const everything = {
    curve: [
      draw.curve(L),
      draw.curve(L, { close: true }),
      draw.curve([[0, 0], [0, 0], [5, 9], [5, 9], [20, 4]]),
      draw.curve([[1, 1], [2, 2]])
    ],
    brush: [
      draw.brush(L, 6),
      draw.brush(blob, [1, 5, 2], { wobble: 1 }),
      draw.brush(L, t => 1 + t, { taper: [0, 0.5] }),
      draw.brush([[3, 3], [3, 3]], 4)
    ],
    along: [draw.along(blob, { step: 7 }), draw.along(L, { count: 5 }), draw.along([[4, 4], [4, 4]])],
    mirror: [draw.mirror(L, 90)],
    poly: [draw.poly(L, { round: 9 }), draw.poly(frame, { round: 4 }), draw.poly(L, { open: true })],
    oval: [draw.oval(9, 9, 5), draw.oval(9, 9, 5, 2, { turn: 30, from: 20, to: 200 })],
    sector: [
      draw.sector(50, 50, 20, 40, -90, 45),
      draw.sector(50, 50, 0, 40, 0, 360),
      draw.sector(50, 50, 0, 40, 200, 10)
    ],
    clip: [draw.clip("M0 0L200 200M0 80H200V120H0Z", star), draw.clip(L, frame)],
    distance: [draw.distance(L)(30, 30), draw.distance(blob)(0, 0)],
    hatch: [
      draw.hatch(L, { tone: "round", wobble: 1, angle: [20, -50] }),
      draw.hatch(star, { angle: (x, y) => x + y })
    ],
    engrave: [
      draw.engrave(frame),
      draw.engrave(star, { tone: (x, y) => x / 180, angle: [0, 90] }),
      draw.engrave(blob, { angle: (x, y) => y })
    ],
    stipple: [draw.stipple(star, { gap: 5 })],
    halftone: [draw.halftone(blob)],
    carve: [draw.carve(L), draw.carve(blob, { angle: (x, y) => y })],
    gouge: [draw.gouge([0, 0], [20, 5], 4, 3), draw.gouge([1, 1], [1, 1], 4)],
    shade: [draw.shade(L)(50, 50), draw.shade(L)(-900, 900)],
    scatter: [draw.scatter(frame, { edge: 4 })],
    contours: [
      draw.contours((x, y) => Math.sin(x / 9) * y, [0, 0, 90, 60], 5),
      draw.contours((x, y) => x * y, star, [100, 9e9])
    ],
    stones: [draw.stones(L), draw.stones(frame, { size: 18, flat: 1 })],
    wood: [draw.wood(L, { knots: [[50, 50, 6]], angle: 80 }), draw.wood(blob, { end: [90, 80] })],
    waves: [draw.waves([0, 0, 200, 90]), draw.waves([0, 0, 200, 90], { rows: 1 })],
    noise: [draw.noise(1.5), draw.noise(-7.3, 2.2, 5, 4)],
    camera: [cam([1, 2, 3])],
    boxes: [draw.boxes(cam, [[0, 0, 0, 9, 9, 9], [20, 0, 0, 5, 40, 5]])],
    extrude: [draw.extrude(cam, frame, 30), draw.extrude(cam, blob, 30, { flat: true, at: [5, 5, 5] })],
    project: [
      draw.project([[-24, 63], [-13, 67]], [0, 0, 90, 60])(-20, 65),
      draw.project([[-170, -60], [170, 70]], [0, 0, 90, 60])(0, 0)
    ],
    figure: ["stand", "run", "kneel"].map(p => draw.figure(p, { hair: "bun", left: true })),
    scale: [draw.scale([0, 9], [90, 0])(3)],
    ticks: [draw.ticks(0, 87), draw.ticks(-1, 1, 9), draw.ticks(4, 4)],
    leader: [draw.leader([0, 0], [50, 20]), draw.leader([0, 0], [0, 0]), draw.leader([0, 0], [1, 90])],
    mix: [draw.mix("#c33", "#FFFFFF", 0.4)],
    random: [draw.random(5)(), draw.random(0)(3, 9)],
    fill: [draw.fill(draw.poly(L), "#123")],
    stroke: [draw.stroke(blob, "#123", 1.23456)],
    svg: [draw.svg(10, 10, [])],
  };

  test("are never NaN, undefined or infinite, in any function", () => {
    assert.deepEqual(Object.keys(everything).sort(), [...functions].sort(), "every function is tried here");
    for (const [name, results] of Object.entries(everything)) {
      results.forEach((v, i) =>
        assert.doesNotMatch(JSON.stringify(v), /NaN|undefined|null|Infinity/, `${name}, call ${i}`)
      );
    }
  });

  test("have at most two decimals in path text", () => {
    const seen = JSON.stringify(everything).match(/M-?[\d.][^"]*/g);
    assert.ok(seen.length > 60);
    for (const d of seen) assert.doesNotMatch(d, /\.\d{3}/, d.slice(0, 60));
  });
});

describe("tone stays inside the shape", () => {
  for (const [name, rings] of Object.entries(shapes)) {
    const shape = shapeFor(name),
      area = Math.abs(areaOf(rings[0])) - (rings[1] ? Math.abs(areaOf(rings[1])) : 0);

    test(`lines, in ${name}`, () => {
      assertInside(draw.hatch(shape), rings, 0.05, "hatch");
      assertInside(
        draw.hatch(shape, { gap: 4, angle: [30, -40], tone: "round", wobble: 0.6 }),
        rings,
        0.05,
        "a wobbly cross hatch"
      );

      assertInside(draw.hatch(shape, { angle: (x, y) => x + y }), rings, 0.05, "a flowing hatch");
      assertInside(draw.engrave(shape), rings, 0.05, "engrave");
      assertInside(draw.engrave(shape, { tone: 0.7, bend: 1, angle: 70 }), rings, 0.05, "a bent engraving");
    });

    test(`dots and cuts, in ${name}`, () => {
      assertInside(draw.stipple(shape, { gap: 4 }), rings, 0, "stipple");
      assertInside(draw.halftone(shape), rings, 0.05, "halftone");
      const middles = read(draw.carve(shape)).map(r =>
        r.points.reduce((s, p) => [s[0] + p[0] / r.points.length, s[1] + p[1] / r.points.length], [0, 0])
      );
      assert.ok(middles.length > 20);
      for (const p of middles) assert.ok(inside(rings, p), `a cut lies outside at ${p}`);
      const places = draw.scatter(shape, { gap: 9, edge: 3 });
      assert.ok(places.length > 40);
      for (const p of places) assert.ok(inside(rings, p) && edgeDistance(rings, p) >= 3 - 1e-9);
    });

    test(`and nothing is missing, in ${name}`, () => {
      const hatched = read(draw.hatch(shape, { gap: 2 })).reduce((s, r) => s + lengthOf(r.points), 0) * 2;
      assert.ok(Math.abs(hatched / area - 1) < 0.04, `hatch lines cover ${(hatched / area).toFixed(3)} of the shape`);
      const printed = inkOf(draw.halftone(shape, { gap: 4, tone: 0.4 })) / area;
      assert.ok(Math.abs(printed - 0.4) < 0.01, `a halftone of 0.4 prints ${printed.toFixed(3)}`);
      const [light, dark] = [0.3, 0.8].map(tone => inkOf(draw.engrave(shape, { gap: 3, tone })) / area);
      assert.ok(
        light > 0.2 && light < 0.32 && dark > 0.65 && dark < 0.82,
        `engravings of 0.3 and 0.8 print ${light.toFixed(3)} and ${dark.toFixed(3)}`
      );
    });
  }

  test("dots keep their distance", () => {
    const p = draw.scatter(L, { gap: 8 });
    for (let i = 0; i < p.length; i++)
      for (let j = 0; j < i; j++) assert.ok(far(p[i], p[j]) >= 8 - 1e-9);
  });

  test("dots are round, however small", () => {
    for (const size of [0.63, 1.4273, 2.006]) {
      const p = read(draw.leader([0, 0], [50, 0], { dot: size })).at(-1).points,
        xs = p.map(q => q[0]),
        ys = p.map(q => q[1]);
      const wide = Math.max(...xs) - Math.min(...xs),
        tall = Math.max(...ys) - Math.min(...ys);
      assert.ok(
        Math.abs(wide - 2 * size) < 0.011 && Math.abs(tall - wide) < 0.03,
        `${wide.toFixed(3)} wide, ${tall.toFixed(3)} tall`
      );
    }
  });

  test("round light comes from where it should", () => {
    const ball = draw.oval(100, 100, 50),
      lit = draw.shade(ball),
      right = draw.shade(ball, { light: [1, -1, 1] });
    assert.ok(lit(80, 80) < 0.1 && lit(130, 130) > 0.6, "from the top left");
    assert.ok(right(120, 80) < 0.1 && right(70, 130) > 0.6, "from the top right");
  });
});

describe("cutting", () => {
  const square = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

  test("areas are cut exactly, also when edges lie on each other", () => {
    assert.ok(Math.abs(inkOf(draw.clip(draw.poly(square(0, 0, 100)), square(50, 60, 100))) - 50 * 40) < 0.1);
    assert.ok(Math.abs(inkOf(draw.clip(draw.poly(square(0, 0, 100)), square(0, 0, 100))) - 1e4) < 0.1);
    assert.ok(Math.abs(inkOf(draw.clip(draw.poly(square(0, 0, 200)), frame)) - (160 * 140 - 70 * 60)) < 0.1);
    assert.equal(draw.clip(draw.poly(square(0, 0, 10)), square(50, 50, 10)), "");
  });

  test("open lines stay lines", () => {
    const runs = read(draw.clip("M0 80H200", frame));
    assert.deepEqual(runs.map(r => [r.closed, r.points[0][0], r.points.at(-1)[0]]), [
      [false, 10, 50],
      [false, 120, 170]
    ]);
  });

  test("distance has the right sign and size", () => {
    const d = draw.distance(frame);
    assert.deepEqual([d(30, 80), d(85, 80), d(0, 80)].map(v => Math.round(v * 1e6) / 1e6), [20, -30, -10]);
  });
});

describe("lines and shapes", () => {
  test("a long path ends exactly where it should: rounding does not add up", () => {
    const p = Array.from({ length: 400 }, (_, i) => [i * 0.505, 30 * Math.sin(i / 7) + (i % 3) * 0.125]);
    for (const d of [
      draw.poly(p, { open: true }),
      draw.curve(p),
      draw.clip(draw.curve(p), [[-9, -99], [999, -99], [999, 99], [-9, 99]])
    ]) {
      assert.ok(far(read(d)[0].points.at(-1), p.at(-1)) < 0.008, "at most the rounding of one number");
    }
  });

  test("a curve runs through its points, and a doubled point is a corner", () => {
    const p = [[0, 0], [40, 30], [90, 10], [120, 60]],
      line = read(draw.curve(p))[0].points;
    for (const q of p) assert.ok(edgeDistance([line], q) < 0.02);
    const corner = draw.curve([[0, 0], [50, 40], [50, 40], [100, 0]]);
    assert.equal(corner, "M0 0l50 40 50-40");
    assert.ok(read(draw.curve(p, { close: true }))[0].closed);
  });

  test("along spaces evenly and gives the direction", () => {
    const p = draw.along("M0 0H100", { step: 10 });
    assert.deepEqual([p.length, p[3], draw.along(L, { count: 9 }).length], [11, [30, 0, 0], 9]);
    const round = draw.along(draw.poly(draw.oval(0, 0, 50)), { count: 12 });
    assert.equal(round.length, 12);
    round.forEach((a, i) => assert.ok(Math.abs(far(a, round[(i + 1) % 12]) - 25.9) < 0.3));
  });

  test("a brush stroke has the width it was given", () => {
    const flat = read(draw.brush([[0, 0], [100, 0]], 10, { taper: 0 }))[0].points.map(p => p[1]);
    assert.ok(Math.abs(Math.max(...flat) - 5) < 0.1 && Math.abs(Math.min(...flat) + 5) < 0.1);
    const wedge = 500 + (Math.PI * 25) / 2; // with the round end
    assert.ok(Math.abs(inkOf(draw.brush([[0, 0], [100, 0]], [0, 10])) - wedge) < 5);
  });

  test("brush and poly draw every piece of a path", () => {
    const line = draw.contours((x, y) => Math.sin(x / 9) * Math.cos(y / 9), [0, 0, 120, 90], [0.3])[0].line,
      pieces = read(line).length;
    assert.ok(pieces > 5);
    const around = read(draw.brush(line, 2)).map(r => r.points);
    for (const { points } of read(line)) {
      const middle = points[points.length >> 1];
      assert.ok(around.some(r => edgeDistance([r], middle) < 1.2), `no stroke at ${middle}`);
    }
    const discs = [draw.oval(40, 90, 20), draw.oval(150, 90, 30)].map(o => o.d).join("");
    const two = read(draw.brush(draw.clip("M0 90H200", discs), 4));
    assert.deepEqual(two.map(r => Math.round(Math.min(...r.points.map(p => p[0])))), [20, 120]);
    assert.equal(read(draw.brush(draw.poly(frame), 2)).length, 4, "two sides for each of the two outlines");
    assert.equal(read(draw.poly(draw.poly(frame), { round: 5 })).length, 2);
    assert.ok(Math.abs(inkOf(draw.poly(draw.poly(frame), { round: 5 })) - inkOf(draw.poly(frame, { round: 5 }))) < 0.1);
  });

  test("a move that draws nothing is no piece of a path", () => {
    assert.equal(draw.brush("M5 5M0 0H50", 3), draw.brush("M0 0H50", 3));
    assert.equal(draw.along("M0 0H50M9 9", { count: 3 }).length, 3);
  });

  test("mirror is symmetric and does not double the middle", () => {
    const p = draw.mirror([[50, 0], [80, 20], [50, 60]], 50);
    assert.deepEqual(p, [[50, 0], [80, 20], [50, 60], [20, 20]]);
  });

  test("sectors, ovals and round corners have the right area", () => {
    for (const [from, to] of [[0, 90], [-90, 89], [10, 190], [200, 21], [0, 300], [0, 360]]) {
      const share =
        inkOf(draw.sector(7.123, 3.456, 30.111, 50.117, from, to)) / (Math.PI * (50.117 ** 2 - 30.111 ** 2));
      assert.ok(
        Math.abs(share - Math.abs(to - from) / 360) < 0.002,
        `a sector from ${from} to ${to} covers ${share.toFixed(4)}`
      );
    }

    assert.ok(Math.abs(Math.abs(areaOf(draw.oval(0, 0, 40, 20, { turn: 30 }))) - Math.PI * 800) < 10);
    assert.ok(Math.abs(inkOf(draw.poly(square100, { round: 20 })) - (1e4 - (4 - Math.PI) * 400)) < 5);
  });

  const square100 = [[0, 0], [100, 0], [100, 100], [0, 100]];
});

describe("ground and material", () => {
  test("contours close and lie where the height is", () => {
    const hill = (x, y) => 100 - Math.hypot(x - 100, y - 80);
    for (const { level, d, line } of draw.contours(hill, [0, 0, 200, 160], [40, 60, 80])) {
      const runs = read(d);
      assert.ok(runs.length === 1 && runs[0].closed);
      assert.ok(
        Math.abs(Math.abs(areaOf(runs[0].points)) / (Math.PI * (100 - level) ** 2) - 1) < 0.01,
        `level ${level}`
      );
      assert.equal(line, d, "a ring that does not touch the box");
    }
  });

  test("contour lines leave out the edge of the box, areas run along it", () => {
    const [{ d, line }] = draw.contours(x => x, [0, 0, 100, 60], [50]);
    assert.ok(Math.abs(inkOf(d) - 50 * 60) < 1);
    const runs = read(line);
    assert.ok(runs.length === 1 && !runs[0].closed);
    for (const p of runs[0].points) assert.ok(Math.abs(p[0] - 50) < 0.1);
  });

  test("a number of levels is spread over the heights", () => {
    const found = draw.contours(x => x, [0, 0, 100, 60], 4).map(c => c.level);
    assert.deepEqual(found, [12.5, 37.5, 62.5, 87.5]);
  });

  test("stones lie inside, apart, and fill most of the wall", () => {
    for (const [name, rings] of Object.entries(shapes)) {
      const laid = draw.stones(shapeFor(name)).map(d => read(d)[0].points);
      const area = Math.abs(areaOf(rings[0])) - (rings[1] ? Math.abs(areaOf(rings[1])) : 0);
      for (const p of laid.flat()) assert.ok(inside(rings, p) || edgeDistance(rings, p) < 0.05, `${name} at ${p}`);
      const share = laid.reduce((s, p) => s + Math.abs(areaOf(p)), 0) / area;
      assert.ok(share > 0.6 && share < 0.95, `${name}: ${share.toFixed(2)} of the wall is stone`);
      laid.forEach((a, i) =>
        laid.slice(0, i).forEach(b => assert.ok(!a.some(p => inside([b], p)), `${name}: two stones overlap`))
      );
    }
  });

  test("a small hole inside one stone stays a hole", () => {
    const wall = [[[0, 0], [60, 0], [60, 40], [0, 40]], [[28, 18], [32, 18], [32, 22], [28, 22]]];
    const laid = draw.stones(wall, { size: 80 });
    assert.equal(laid.length, 1);
    const [outer, hole] = read(laid[0]).map(r => areaOf(r.points));
    assert.ok(outer * hole < 0 && Math.abs(Math.abs(hole) - 16) < 0.2);
  });

  test("wood stays inside, and waves run from side to side", () => {
    for (const [name, rings] of Object.entries(shapes))
      assertInside(draw.wood(shapeFor(name), { knots: [[60, 60, 5]] }), rings, 0.05, `wood in ${name}`);
    const rows = draw.waves([10, 20, 200, 100]);
    assert.equal(rows.length, 6);
    for (const { d, line } of rows) {
      const p = read(line)[0].points;
      assert.ok(Math.abs(p[0][0] - 10) < 0.02 && Math.abs(p.at(-1)[0] - 210) < 0.02 && read(d)[0].closed);
    }
  });
});

describe("the same seed gives the same picture", () => {
  const seeded = {
    brush: seed => draw.brush(L, 5, { wobble: 1, seed }),
    hatch: seed => draw.hatch(L, { tone: 0.5, seed }),
    engrave: seed => draw.engrave(L, { angle: (x, y) => x, seed }),
    stipple: seed => draw.stipple(L, { seed }),
    carve: seed => draw.carve(L, { seed }),
    scatter: seed => JSON.stringify(draw.scatter(L, { seed })),
    stones: seed => draw.stones(L, { seed }).join(""),
    wood: seed => draw.wood(L, { seed }),
    waves: seed => JSON.stringify(draw.waves([0, 0, 90, 60], { seed })),
    noise: seed => String(draw.noise(1.3, 2.7, seed)),
    random: seed => String(draw.random(seed)()),
  };

  for (const [name, make] of Object.entries(seeded)) {
    test(name, () => {
      assert.equal(make(3), make(3));
      assert.notEqual(make(3), make(4));
    });
  }
});

describe("space", () => {
  // The ray through a place in the picture: a point on it, and the direction towards the viewer.
  const ray = (cam, [px, py]) => {
    const [r0, r1, r2] = [0, 1, 2].map(k => row(cam, k));
    return { from: r0.map((v, k) => v * px - r1[k] * py), towards: r2 };
  };

  const grid = (faces, step) => {
    const all = faces.flatMap(f => f.points),
      xs = all.map(p => p[0]),
      ys = all.map(p => p[1]),
      out = [];
    for (let x = Math.min(...xs) + 0.37; x < Math.max(...xs); x += step)
      for (let y = Math.min(...ys) + 0.41; y < Math.max(...ys); y += step) out.push([x, y]);
    return out.filter(p => faces.every(f => edgeDistance([f.points], p) > 0.4));
  };

  const onTop = (faces, p) => faces.findLast(f => inside([f.points], p));

  test("a box shows the faces that look at the viewer, and no others", () => {
    const sides = (yaw, pitch) =>
      draw.boxes(draw.camera({ yaw, pitch }), [0, 0, 0, 30, 20, 10]).map(f => f.side).sort().join(" ");

    assert.equal(sides(35, 25), "front right top");
    assert.equal(sides(-35, 25), "front left top");
    assert.equal(sides(145, -20), "back bottom right");
    assert.equal(sides(0, 0), "front");
  });

  test("boxes are drawn in the right order: at every place the nearest one is on top", () => {
    const list = [
      [0, 0, 0, 40, 30, 20],
      [45, 0, -5, 20, 60, 40],
      [0, 30, 0, 20, 20, 20],
      [-30, 0, 25, 28, 25, 25],
      [10, 0, 40, 30, 12, 12],
      [-20, 0, -40, 90, 45, 20]
    ];
    for (const [yaw, pitch] of [[35, 25], [-50, 15], [120, 40], [200, 5], [80, -30]]) {
      const cam = draw.camera({ yaw, pitch }),
        faces = draw.boxes(cam, list),
        places = grid(faces, 5);
      assert.ok(places.length > 150);
      for (const p of places) {
        const { from, towards } = ray(cam, p);
        let best = { z: -Infinity };
        list.forEach(([x, y, z, w, h, d], i) => {
          const low = [x, y, z],
            high = [x + w, y + h, z + d];
          let enter = -Infinity,
            leave = Infinity,
            axis = 0;
          for (let k = 0; k < 3; k++) {
            const [s, t] = [(low[k] - from[k]) / towards[k], (high[k] - from[k]) / towards[k]].sort((a, b) => a - b);
            enter = Math.max(enter, s);
            if (t < leave) [leave, axis] = [t, k];
          }
          if (enter < leave && leave > best.z)
            best = {
              z: leave,
              box: i,
              side: [["left", "right"], ["bottom", "top"], ["back", "front"]][axis][towards[axis] > 0 ? 1 : 0]
            };
        });

        const drawn = onTop(faces, p);
        assert.deepEqual([drawn?.box, drawn?.side], [best.box, best.side], `yaw ${yaw}, pitch ${pitch}, at ${p}`);
      }
    }
  });

  test("an outline given depth hides what is behind, also around corners and through a hole", () => {
    for (const [name, rings] of [["an L", [L]], ["a frame", frame], ["a star", [star]]]) {
      for (const [yaw, pitch] of [[35, 25], [-40, -20], [20, 50], [-65, 10]]) {
        const depth = 40,
          cam = draw.camera({ yaw, pitch }),
          faces = draw.extrude(cam, rings.length > 1 ? rings : rings[0], depth),
          what = `${name}, yaw ${yaw}, pitch ${pitch}`;
        const { towards } = ray(cam, [0, 0]);
        const walls = rings.flatMap(r => r.map((a, i) => ({ a, b: r[(i + 1) % r.length] })));
        const seen = walls.filter(({ a, b }) => {
          const m = [b[1] - a[1], a[0] - b[0]],
            l = Math.hypot(...m),
            out = inside(rings, [(a[0] + b[0]) / 2 + (m[0] / l) * 0.01, (a[1] + b[1]) / 2 + (m[1] / l) * 0.01])
              ? -1
              : 1;
          return (m[0] * towards[0] + m[1] * towards[1]) * out > 1e-9;
        });
        assert.equal(
          faces.filter(f => f.side === "side").length,
          seen.length,
          `${what}: walls that face away are left out`
        );
        assert.deepEqual(faces.filter(f => f.side !== "side").map(f => f.side), ["front"], what);
        for (const p of grid(faces, 11)) {
          const { from } = ray(cam, p),
            at = z => from.map((v, k) => v + towards[k] * z);
          let hit = null;
          for (let z = 260; z > -260 && !hit; z -= 0.2) {
            const q = at(z);
            if (q[2] >= 0 && q[2] <= depth && inside(rings, q)) hit = q;
          }
          const cover = faces.filter(f =>
              inside(f.side === "front" ? rings.map(r => r.map(c => cam([...c, depth]))) : [f.points], p)
            ),
            top = cover.at(-1);
          assert.equal(Boolean(top), Boolean(hit), `${what}, at ${p}`);
          if (!hit || Math.abs(hit[2] - depth) < 0.5) continue;
          const wall = walls.reduce((s, w) =>
            (edgeDistance([[w.a, w.b]], hit) < edgeDistance([[s.a, s.b]], hit) ? w : s)
          );
          assert.equal(top.side, "side", `${what}, at ${p}`);
          for (const c of [wall.a, wall.b])
            assert.ok(top.points.some(q => far(q, cam([...c, 0])) < 0.01), `${what}: another wall is on top at ${p}`);
        }
      }
    }
  });

  test("a ground plan lies down with its near side towards the viewer", () => {
    const faces = draw.extrude(draw.camera(view), L, 20, { flat: true });
    assert.ok(faces.some(f => f.side === "top") && !faces.some(f => f.side === "bottom"));
    const cam = draw.camera(view);
    assert.ok(cam([0, 0, 50])[1] > cam([0, 0, 0])[1], "z comes towards you, so it runs down the page");
    assert.ok(cam([0, 50, 0])[1] < cam([0, 0, 0])[1], "y runs up");
  });

  test("a map fits its box, with north up and a true scale", () => {
    const coast = [[-24.3, 65.5], [-13.5, 65], [-18, 66.5], [-19, 63.4]],
      at = draw.project(coast, [10, 20, 200, 120], { pad: 5 });
    for (const p of coast) {
      const [x, y] = at(...p);
      assert.ok(x >= 15 - 1e-6 && x <= 205 + 1e-6 && y >= 25 - 1e-6 && y <= 135 + 1e-6);
    }
    assert.ok(at(-19, 66)[1] < at(-19, 64)[1] && at(-23, 65)[0] < at(-15, 65)[0]);
    assert.ok(Math.abs(far(at(-19, 64.5), at(-19, 65.5)) / at.km / 111.2 - 1) < 0.01, "one degree north is 111 km");
  });

  test("a large map across 180 degrees holds every place in it, however its longitude is written", () => {
    const places = { Tokyo: [139.7, 35.7], Honolulu: [-157.9, 21.3], "Los Angeles": [-118.2, 34.1], Lima: [-77, -12] };
    for (const [west, east] of [[120, -70], [110, -67], [120, 290], [-240, -70]]) {
      const corners = [[west, -50], [east, 60]],
        at = draw.project(corners, [0, 0, 800, 400]);
      const found = Object.values(places).map(p => at(p));
      found.forEach(([x, y], i) =>
        assert.ok(x > 0 && x < 800 && y > 0 && y < 400, `${Object.keys(places)[i]} at ${x}, ${y} from ${west} to ${east}`)
      );
      found.slice(1).forEach((p, i) => assert.ok(p[0] > found[i][0], "from west to east"));
      Object.values(places).forEach(([lon, lat], i) => {
        const again = at(lon + (lon < 0 ? 360 : -360), lat);
        assert.ok(far(again, found[i]) < 1e-6, "the same place, counted the other way round the globe");
      });
    }
  });

  test("a map of more than the whole globe holds every place once", () => {
    for (const [west, east] of [[-180, 190], [-200, 200], [-40, 350]]) {
      const at = draw.project([[west, -60], [east, 75]], [0, 0, 800, 400]);
      for (let lon = -180; lon <= 180; lon += 5) {
        const [x] = at(lon, 0);
        assert.ok(x > -1 && x < 801, `${lon} at ${x} from ${west} to ${east}`);
      }
    }
  });

  test("maps that do not cross 180 degrees stay as they are", () => {
    const wide = draw.project([[-170, -60], [170, 70]], [0, 0, 800, 400]),
      world = draw.project([[-180, -85], [180, 85]], [0, 0, 800, 400]);
    assert.ok(Math.abs(wide(0, 0)[0] - 400) < 1e-6 && Math.abs(world(0, 0)[0] - 400) < 1e-6);
    assert.ok(world(-180, 0)[0] < 1 && world(180, 0)[0] > 799, "both ends of the world");
    const list = draw.project([[20, 60], [200, -60], [290, 10], [100, 0]], [0, 0, 800, 400]);
    assert.ok(list(200, 0)[0] > list(100, 0)[0] && list(290, 0)[0] > list(200, 0)[0], "places are taken as written");
  });

  test("two corners stand for everything between them", () => {
    const regions = {
      world: [[-180, -85], [180, 85]],
      Iceland: [[-24.5, 63.3], [-13.4, 66.6]],
      "New Zealand and Fiji, across 180 degrees": [[166, -48], [-178, -15]]
    };
    for (const [name, [[west, south], [east, north]]] of Object.entries(regions)) {
      const at = draw.project([[west, south], [east, north]], [0, 0, 300, 200]),
        wide = east < west ? east - west + 360 : east - west;
      const p = Array.from({ length: 21 * 21 }, (_, i) =>
        at(west + (wide * (i % 21)) / 20, south + ((north - south) * Math.floor(i / 21)) / 20)
      );
      const xs = p.map(q => q[0]),
        ys = p.map(q => q[1]),
        low = [Math.min(...xs), Math.min(...ys)],
        high = [Math.max(...xs), Math.max(...ys)];
      assert.ok(
        low[0] > -0.1 && low[1] > -0.1 && high[0] < 300.1 && high[1] < 200.1,
        `${name} runs from ${low} to ${high}`
      );
      assert.ok(high[0] - low[0] > 299 || high[1] - low[1] > 199, `${name} fills the box one way`);
    }
    assert.ok(far(draw.project(regions.world, [0, 0, 300, 200])(0, 0), [150, 100]) < 0.01);
  });
});

describe("people", () => {
  const poses = ["stand", "walk", "run", "sit", "work", "kneel", "reach", "point", "carry", "push"];

  test("stand on the ground at the height asked for, in every pose", () => {
    for (const pose of poses) {
      const who = draw.figure(pose, { height: 200, at: [50, 300] }),
        p = who.flatMap(q => read(q.line)).flatMap(r => r.points);
      const ys = p.map(q => q[1]),
        low = Math.max(...ys),
        tall = low - Math.min(...ys);
      assert.ok(Math.abs(low - 300) < 1, `${pose} stands at ${low.toFixed(1)}`);
      if (pose === "stand") assert.ok(Math.abs(tall - 200) < 8, `standing height ${tall.toFixed(1)}`);
      else assert.ok(tall > 110 && tall < 260, `${pose} is ${tall.toFixed(1)} tall`);
      assert.deepEqual([...new Set(who.map(q => q.kind))].sort(), ["face", "hair", "legs", "shoes", "skin", "top"]);
      assert.deepEqual(who.slice(-2).map(q => q.kind), ["skin", "top"], "the near arm comes last");
      for (const part of who) assert.equal(part.d === "", part.kind === "face");
      assert.ok(who.hand.length === 2 && who.seat.length === 2);
    }
  });

  test("face left as a mirror image", () => {
    const [a, b] = [false, true].map(left => read(draw.figure("walk", { at: [0, 0], left })[0].d)[0].points);
    a.forEach((p, i) => assert.ok(Math.abs(p[0] + b[i][0]) < 0.02 && Math.abs(p[1] - b[i][1]) < 0.02));
  });

  test("take their own angles", () => {
    const up = draw.figure({ armNear: [170, 175] }),
      down = draw.figure({ armNear: [5, 10] });
    assert.ok(up.hand[1] < up.head[1] && down.hand[1] > down.head[1] + 30);
  });
});

describe("charts, labels, colour, chance", () => {
  test("scale and ticks", () => {
    assert.deepEqual([0, 40, 80].map(draw.scale([0, 80], [440, 40])), [440, 240, 40]);
    assert.deepEqual(draw.ticks(0, 87), [0, 20, 40, 60, 80]);
    assert.deepEqual(draw.ticks(0.12, 0.2), [0.12, 0.14, 0.16, 0.18, 0.2]);
    assert.deepEqual(draw.ticks(-3, 12, 4), [0, 5, 10]);
  });

  test("a leader leaves the label level and ends in a dot", () => {
    const [level, slant, , dot] = read(draw.leader([10, 10], [80, 40], { width: 2 })).map(r => r.points);
    assert.deepEqual(
      [Math.min(...level.map(p => p[1])), Math.max(...level.map(p => p[1])), Math.max(...level.map(p => p[0]))],
      [9, 11, 50]
    );
    assert.ok(slant.length === 4 && Math.abs(Math.max(...dot.map(p => p[0])) - 82.4) < 0.02);
  });

  test("mix goes from one colour to the other", () => {
    assert.deepEqual([draw.mix("#c33", "#0a0b0c", 0), draw.mix("#c33", "#0a0b0c", 1)], ["#cc3333", "#0a0b0c"]);
    assert.equal(draw.mix("#000000", "#ffffff"), "#636363");
  });

  test("random numbers stay in their range", () => {
    const r = draw.random(9),
      v = Array.from({ length: 500 }, () => r(2, 5));
    assert.ok(Math.min(...v) >= 2 && Math.max(...v) < 5 && Math.max(...v) - Math.min(...v) > 2.8);
    assert.ok(["a", "b"].includes(r.pick(["a", "b"])));
    for (let i = 0; i < 500; i++) assert.ok(Math.abs(draw.noise(i * 0.37, i * 0.21, 2, 3)) <= 1);
  });
});

describe("output", () => {
  test("lists of paths and parts can be coloured in one go", () => {
    const faces = draw.boxes(draw.camera(view), [0, 0, 0, 9, 9, 9]);
    assert.equal(draw.fill(faces, "#123").match(/M/g).length, 3);
    assert.equal(draw.fill("", "#123"), "", "nothing to draw is no element");
    assert.match(
      draw.stroke(draw.hatch(L), "#123", 0.7, 'opacity=".5"'),
      /^<path d="M[^"]*" fill="none" stroke="#123" stroke-width=".7" [^>]*opacity="\.5"\/>$/
    );
  });

  test("svg nests, skips what is empty and escapes the label", () => {
    const picture = draw.svg(20, 10, [["<g/>", [false, "", null]], undefined, "<g/>"], 'A "b" <c> & d');
    assert.equal(picture, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10" role="img" aria-label="A &quot;b&quot; &lt;c> &amp; d"><g/><g/></svg>');
  });
});

describe("a mistake gives an error that says what to pass", () => {
  const cam = draw.camera();
  const mistakes = {
    "an unknown option": [
      () => draw.hatch(L, { spacing: 3 }),
      /^hatch: there is no option "spacing"\. The options are gap, angle/
    ],
    "a missing number": [() => draw.curve([[0, 0], [NaN, 3]]), /^curve: point 1 should be \[x, y\] with two numbers/],
    "a flat list": [() => draw.curve([1, 2, 3, 4]), /^curve: point 0 should be \[x, y\]/],
    "no list at all": [() => draw.curve(), /^curve: pass a list of points like \[\[0, 0\]/],
    "a gap of nothing": [() => draw.hatch(L, { gap: 0 }), /^hatch: gap must be a number above 0, got 0/],
    "a gap that would never end": [
      () => draw.stipple(L, { gap: 0.001 }),
      /^stipple: gap 0\.001 is far too small for a shape 140 wide; try/
    ],
    "a tone in words": [
      () => draw.engrave(L, { tone: "dark" }),
      /^engrave: tone is a number from 0 \(paper\) to 1 \(ink\)/
    ],
    "a tone that gives nothing": [
      () => draw.engrave(L, { tone: () => undefined }),
      /^engrave: tone\(.*\) must be a number, got undefined/
    ],
    "options that are no object": [
      () => draw.poly(L, 5),
      /^poly: the last argument is an object of options such as \{ round: 0 \}/
    ],
    "a line where a shape belongs": [() => draw.hatch([[0, 0], [5, 5], [10, 10]]), /^hatch: the shape has no inside/],
    "path text with a hole in it": [
      () => draw.clip("M0 0L NaN 5", L),
      /^clip: the path string cannot be read from " NaN 5" on/
    ],
    "no path at all": [() => draw.clip("hello", L), /^clip: /],
    "a brush without width": [() => draw.brush(L), /^brush: width must be a number above 0, got undefined/],
    "a height that is no function": [
      () => draw.contours(3, [0, 0, 9, 9]),
      /^contours: height is a function \(x, y\) => number, got 3/
    ],
    "a box without size": [
      () => draw.waves([0, 0, 0, 5]),
      /^waves: the box is \[x, y, width, height\] with sizes above 0/
    ],
    "no camera": [
      () => draw.boxes({}, [0, 0, 0, 1, 1, 1]),
      /^boxes: the first argument is a camera, const cam = camera\(/
    ],
    "a flat box": [
      () => draw.boxes(cam, [[0, 0, 0, 1, 1]]),
      /^boxes: box 0 should be \[x, y, z, width, height, depth\]/
    ],
    "a place behind the camera": [
      () => draw.camera({ distance: 10 })([0, 0, 50]),
      /is behind the camera; make distance larger than/
    ],
    "latitude first": [
      () => draw.project([[64, -120], [66, 100]], [0, 0, 9, 9]),
      /Write longitude first: \[longitude, latitude\]/
    ],
    "a pose that is not there": [
      () => draw.figure("fly"),
      /^figure: there is no pose "fly"\. The poses are stand, walk/
    ],
    "a knee bent forwards": [
      () => draw.figure({ legNear: [10, 40] }),
      /^figure: the knee of legNear bends the wrong way/
    ],
    "a scale over nothing": [() => draw.scale([1, 1], [0, 5]), /^scale: the values run from 1 to 1, which is no range/],
    "a colour name": [() => draw.mix("red", "#fff"), /^mix: colours are written like "#c33" or "#cc3333", got "red"/],
    "points where a path belongs": [
      () => draw.stroke(L, "#123"),
      /^stroke: the first argument is a path string.*curve\(points\) or poly\(points\)/
    ],
    "filling open lines": [
      () => draw.fill(draw.hatch(L), "#123"),
      /^fill: this path is made of open lines.*use stroke/
    ],
    "filling a bare list that was clipped": [
      () => draw.fill(draw.clip(L, frame), "#123"),
      /^fill: this path is made of open lines.*clip\(poly\(points\), shape\)/
    ],
    "a path in pieces where one line is followed": [
      () => draw.along(draw.poly(frame)),
      /^along: this path is made of 2 separate lines.*path\.split\(\/\(\?=M\)\/\)/
    ],
    "a path in pieces that a split at M does not part": [
      () => draw.along("M0 0l50 0m20 20l50 0"),
      /^along: this path is made of 2 separate lines; pass them one by one, each as a path that starts with M$/
    ],
    "a path in pieces for a curve": [() => draw.curve(draw.poly(frame)), /^curve: this path is made of 2 separate lines/],
    "a path in pieces for a mirror": [() => draw.mirror(draw.poly(frame), 9), /^mirror: this path is made of 2 separate/],
    "no colour": [
      () => draw.stroke(draw.poly(L)),
      /^stroke: the second argument is a colour such as "#c33", got undefined/
    ],
    "a bare path in the picture": [
      () => draw.svg(9, 9, [draw.poly(L)]),
      /^svg: part 0 is a bare path; wrap it in fill\(path, colour\)/
    ],
    "something else in the picture": [
      () => draw.svg(9, 9, ["<g/>", { d: "M0 0" }]),
      /^svg: part 1 should be SVG text from fill/
    ],
  };

  for (const [name, [call, message]] of Object.entries(mistakes))
    test(name, () => assert.throws(call, { name: "TypeError", message }));
});
