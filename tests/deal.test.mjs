// The dealer: outside randomness, memory of past designs, and hands that differ when several are dealt at once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, utimesSync,
  writeFileSync
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmp } from "./tmp.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../skills/bespoke"),
  script = join(root, "scripts/deal.mjs"),
  data = f => JSON.parse(readFileSync(join(root, "data", f), "utf8"));

const fresh = () => tmp("deal");

const runIn = (home, tmp, ...a) =>
  spawnSync(process.execPath, [script, ...a], {
    env: { ...process.env, BESPOKE_HOME: home, TMPDIR: tmp },
    encoding: "utf8"
  });

// The temporary folder is the home too, so a test never meets the hands of another.
const run = (home, ...a) => runIn(home, home, ...a);

const deal = (home, over = {}) => {
  const o = { job: "recall", as: "print", tone: "calm,plain", about: "exam sheet for discrete maths", ...over };
  const r = run(home, ...Object.entries(o).flatMap(([k, v]) => v === true ? [`--${k}`] : [`--${k}`, v]));
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(readFileSync(join(home, "hands", /^HAND (\w+)/m.exec(r.stdout)[1] + ".json"), "utf8"));
};

const why = "a graph is dots and lines, and so is this";

const shapes = {
  A: "One sheet with a row for each proof, its first line at the right.",
  B: "A folded card where every truth table fills a whole panel.",
  C: "Two pages that work one long proof, with the mistakes beside it."
};

// A proposal of ordinary length: it opens with what the piece is, then says how it looks and what is seen first.
const proposal = (letter, text = shapes[letter] || `A design with the look of ${letter}.`) =>
  `## ${letter}\n${text} ${"Its ground is pale, its letters are heavy and its picture is the proof itself drawn large. ".repeat(4)}\n`;

// What the stranger is given to read.
const told = r => readFileSync(/Read (\/.+\.md) and do what it says/.exec(r.stdout)?.[1] || assert.fail(r.stdout), "utf8");

const kept = (home, h) => JSON.parse(readFileSync(join(home, "hands", h.id + ".json"), "utf8"));

const ASKED = "can you make me a sheet for the discrete maths final? no colour printer";

// Writes the request and the proposals to files, as the skill says to, and has them put to a stranger.
const pick = (home, h, letters = h.systems.length > 1 ? "ABC" : "AAA", go = (...a) => run(home, ...a), asked = ASKED) => {
  const file = join(fresh(), "proposals.md");
  if (asked !== null) writeFileSync(join(dirname(file), "request.md"), asked);
  writeFileSync(file, Array.isArray(letters) ? letters.join("\n") : [...letters].map(l => proposal(l)).join("\n"));
  return go("pick", h.id, file);
};

// Takes the proposal drawn in one system, whichever number the shuffle gave it.
const take = (home, h, letter = "B") => {
  const all = [...new Set([letter, ..."ABCDEF"])].slice(0, 3).sort().join("");
  const r = pick(home, h, h.systems.length > 1 ? all : "AAA");
  assert.equal(r.status, 0, r.stderr);
  const at = kept(home, h).proposals.findIndex(p => p.system === h.systems["ABCDEF".indexOf(letter)]);
  return run(home, "take", h.id, String(at + 1));
};

// Records a hand as a finished design, the way look.mjs does.
const finish = (home, h, i = 0) =>
  appendFileSync(
    join(home, "ledger.jsonl"),
    JSON.stringify({
      key: `hand:${h.id}`,
      hand: h.id,
      name: h.about,
      system: h.systems[i],
      form: shapes.A,
      job: h.job,
      at: new Date().toISOString()
    }) + "\n"
  );

test("every job and medium can be dealt", () => {
  const home = fresh();
  for (const job of Object.keys(data("forms.json")))
    for (const as of ["page", "app", "slides", "print"]) {
      const h = deal(home, { job, as });
      assert.equal(h.systems.length, 6);
      assert.equal(new Set(h.systems).size, 6);
    }
});

test("a hand is short: enough to choose by, and nothing to copy from yet", () => {
  const home = fresh(),
    r = run(home, "--job", "recall", "--as", "print", "--tone", "calm,plain", "--about", "exam sheet"),
    all = data("systems.json"),
    h = kept(home, { id: /^HAND (\w+)/m.exec(r.stdout)[1] });
  assert.deepEqual([...r.stdout.matchAll(/^([A-F])\. /gm)].map(m => m[1]), ["A", "B", "C", "D", "E", "F"]);
  for (const id of h.systems) {
    const s = all.find(x => x.id === id);
    assert.ok(r.stdout.includes(s.name) && r.stdout.includes(s.needs), id);
  }
  assert.doesNotMatch(r.stdout, /css2:|#[0-9a-f]{6}|undefined|null/i);
  assert.match(r.stdout, /deal\.mjs" pick /);
  assert.match(r.stdout, /deal\.mjs" swap /);
  assert.ok(r.stdout.length < 9000, String(r.stdout.length));
  for (const f of data("forms.json").recall.forms)
    assert.ok(r.stdout.includes(f.name), `${f.name}: what people already use for this job is worth knowing`);
});

test("taking a proposal prints it with its system in full and the rules for the medium", () => {
  const home = fresh(),
    h = deal(home),
    r = take(home, h, "D"),
    all = data("systems.json"),
    mine = all.find(s => s.id === h.systems[3]);
  assert.equal(r.status, 0, r.stderr);
  for (const part of [
    mine.name, mine.type.display.web, mine.colour.ground.hex, mine.picture, mine.signature, mine.leave
  ]) assert.ok(r.stdout.includes(part), part);
  for (const id of h.systems.filter(x => x !== mine.id))
    assert.ok(!r.stdout.includes(all.find(s => s.id === id).name), `${id} is still in the way`);
  assert.match(r.stdout, /RULES FOR PRINT/);
  assert.match(r.stdout, /look\.mjs.*--hand .*--against SCRATCH\/ordinary\/FILE/);
  assert.doesNotMatch(r.stdout, /undefined|null/);
  const k = kept(home, h);
  assert.equal(k.system, mine.id);
  assert.equal(k.form, "A design with the look of D.", "what it is, for the record of past designs");
  assert.ok(r.stdout.includes(proposal("D").split("\n")[1].trim()), "the whole proposal comes back");
  assert.ok(!r.stdout.includes(shapes.A) && !r.stdout.includes(shapes.B), "the others stay behind");
  assert.equal(run(home, "show", h.id).stdout, r.stdout);
});

test("hands dealt side by side do not share systems", () => {
  const home = fresh(),
    seen = [];
  for (let i = 0; i < 4; i++) {
    const h = deal(home);
    take(home, h, "A");
    assert.ok(!h.systems.some(s => seen.includes(s)), "a system taken for one piece was dealt again at once");
    seen.push(h.systems[0]);
  }
});

test("a finished design rests its system", () => {
  const home = fresh(),
    used = [];
  for (let i = 0; i < 4; i++) {
    const h = deal(home);
    for (const s of used) assert.ok(!h.systems.includes(s.systems[0]), "a system came back within four designs");
    take(home, h, "A");
    finish(home, h);
    used.push(h);
  }
});

test("three proposals are shuffled, numbered and put to a stranger", () => {
  const home = fresh(),
    orders = new Set(),
    all = data("systems.json");
  for (let i = 0; i < 10; i++) {
    const h = deal(home),
      r = pick(home, h, "DAF");
    assert.equal(r.status, 0, r.stderr);
    const brief = told(r),
      numbers = [...brief.matchAll(/^\s*([1-3])\. A design with the look of ([DF])\.|^\s*([1-3])\. One sheet with a row/gm)];
    assert.equal(numbers.length, 3, brief);
    const k = kept(home, h);
    assert.deepEqual(k.proposals.map(p => p.system).sort(), [0, 3, 5].map(n => h.systems[n]).sort());
    orders.add(k.proposals.map(p => h.systems.indexOf(p.system)).join());
    for (const id of h.systems) assert.ok(!brief.includes(all.find(s => s.id === id).name), "the stranger should judge the design, not its source");
    assert.doesNotMatch(brief, /^## |system [A-F]\b|undefined|null|REQUEST/m);
    assert.ok(brief.includes(ASKED));
    assert.match(r.stdout, new RegExp(`deal\\.mjs" take ${h.id} 1`));
  }
  assert.ok(orders.size >= 3, "always the same order");
});

test("nothing is put to a stranger without the words of the request", () => {
  const home = fresh(),
    h = deal(home),
    go = (...a) => run(home, ...a);
  for (const asked of [null, " \n"]) {
    const r = pick(home, h, "ABC", go, asked);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /request\.md/);
    assert.match(r.stderr, /word for word/i);
  }
  assert.equal(kept(home, h).proposals, undefined);
});

test("the three have to be three different designs, each written out", () => {
  const home = fresh(),
    h = deal(home);
  for (const [text, say] of [
    ["AB", /three/i],
    ["AAB", /system of its own/i],
    [[proposal("A"), proposal("B"), "## C\nA nice sheet."], /C .*too short|say more/i],
    [[proposal("A"), proposal("B"), proposal("Z")], /A to F/i],
    [["no headings here at all, only words"], /heading/i]
  ]) {
    const r = pick(home, h, text);
    assert.notEqual(r.status, 0, String(text));
    assert.match(r.stderr, say);
  }
  assert.equal(kept(home, h).proposals, undefined, "a list that was turned down is not kept");
  const gone = run(home, "pick", h.id, join(home, "no-such-file.md"));
  assert.notEqual(gone.status, 0);
  assert.match(gone.stderr, /no-such-file\.md/);
});

test("a proposal may say anything: money, quotes, bars, formulas and headings of its own", () => {
  const home = fresh(),
    h = deal(home),
    odd = "The slide rule reads $118 | $131, P(A|B) and “n = 2k + 1”, and it’s 40% of the page.",
    r = pick(home, h, [proposal("a", odd), proposal("**B**"), "## Proposal C: the long one\n" + proposal("C").split("\n")[1] + "\n\n### First\nThe title.\n"]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(told(r).includes(odd));
  assert.ok(told(r).includes("The title."), "a smaller heading belongs to the proposal it stands in");
  assert.equal(kept(home, h).proposals.length, 3);
  // what the maker leans towards stays out of it
  const own = pick(home, h, [proposal("A"), proposal("B"), proposal("C"), "## My own favourite\nB, because it shows the point soonest.\n"]);
  assert.equal(own.status, 0, own.stderr);
  assert.doesNotMatch(told(own), /favourite|soonest\./);
  assert.match(own.stdout, /left out.*“My own favourite”/i);
  // and a heading nobody can read is named
  const strange = pick(home, h, [proposal("A"), proposal("B").replace("## B", "## B Idea B"), proposal("C")]);
  assert.equal(strange.status, 2);
  assert.match(strange.stderr, /“B Idea B”/);
});

test("a companion proposes three pictures in the one system it shares", () => {
  const home = fresh(),
    a = deal(home, { job: "persuade", as: "slides", tone: "calm" });
  take(home, a, "C");
  const b = deal(home, { job: "look-up", with: a.id }),
    r = pick(home, b, "AAA");
  assert.equal(r.status, 0, r.stderr);
  const t = run(home, "take", b.id, "2");
  assert.equal(t.status, 0, t.stderr);
  assert.equal(kept(home, b).system, a.systems[2]);
});

test("bad calls say what to do instead", () => {
  const home = fresh(),
    h = deal(home);
  for (const [args, say] of [
    [["--job", "nonsense", "--as", "page", "--tone", "calm", "--about", "x y z"], /job/i],
    [["--job", "recall", "--as", "poster", "--tone", "calm", "--about", "x"], /as/i],
    [["take", h.id, "1"], /pick/i],
    [["take", "zzzzzz", "1"], /hand/i],
    [["pick", h.id], /file/i],
    [["pick", "zzzzzz", "x.md"], /hand/i],
    [["swap", h.id, "no"], /why/i]
  ]) {
    const r = run(home, ...args);
    assert.notEqual(r.status, 0, args.join(" "));
    assert.match(r.stderr + r.stdout, say);
  }

  pick(home, h);
  for (const n of ["4", "0", "B", ""]) {
    const r = run(home, "take", h.id, n);
    assert.notEqual(r.status, 0, n);
    assert.match(r.stderr, /1, 2 or 3/);
  }
});

test("a swap clears what was proposed in the systems that went back", () => {
  const home = fresh(),
    h = deal(home);
  take(home, h);
  assert.equal(run(home, "swap", h.id, why).status, 0);
  const k = kept(home, h);
  assert.deepEqual([k.system, k.form, k.proposals], [null, null, null]);
  assert.match(run(home, "take", h.id, "1").stderr, /pick/);
});

test("swaps are limited", () => {
  const home = fresh(),
    h = deal(home);
  const seen = new Set(h.systems);
  for (let i = 0; i < 2; i++) {
    assert.equal(run(home, "swap", h.id, why).status, 0);
    for (const s of kept(home, h).systems) {
      assert.ok(!seen.has(s), "a swap brought back a system already turned down");
      seen.add(s);
    }
  }
  assert.notEqual(run(home, "swap", h.id, why).status, 0);
});

test("it still deals when nothing can be saved", () => {
  const home = fresh();
  chmodSync(home, 0o500);
  const r = run(join(home, "deeper"), "--job", "decide", "--as", "page", "--tone", "calm", "--about", "a b c");
  chmodSync(home, 0o700);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /SYSTEM/);
});

test("a broken record does not stop it", () => {
  const home = fresh();
  writeFileSync(join(home, "ledger.jsonl"), "{not json\n\n[1,2]\nnull\n");
  deal(home);
});

test("a house style or a plain request changes what is dealt", () => {
  const home = fresh(),
    b = run(
      home, "--job", "persuade", "--as", "slides", "--tone", "serious", "--about", "club deck", "--brand",
      "navy and Garamond from the club template"
    );
  assert.match(b.stdout, /navy and Garamond/);
  const p = run(home, "--job", "recall", "--as", "print", "--tone", "plain", "--about", "bare answers", "--plain");
  assert.equal(p.status, 0, p.stderr);
  assert.doesNotMatch(p.stdout, /^A\. /m);

  // Plain is quick: how to set it and how to save it, nothing to choose and nothing to dress it with.
  for (const as of ["page", "app", "slides", "print"]) {
    const q = run(home, "--job", "look-up", "--as", as, "--about", "bare answers", "--plain");
    assert.match(q.stdout, /PLAIN/);
    assert.match(q.stdout, /look\.mjs/);
    assert.doesNotMatch(
      q.stdout,
      /FORM|SYSTEM|propos|deal\.mjs" (pick|take)|four times|fills at least half|undefined/
    );
    assert.ok(q.stdout.length < 2650, `${as}: ${q.stdout.length}`);
    assert.match(q.stdout, /--request SCRATCH\/request\.md/, "whoever checks a plain piece needs the words of the request too");
  }
});

test("what the person said is remembered, and a disliked system stays away", () => {
  const home = fresh(),
    h = deal(home);
  assert.equal(take(home, h, "B").status, 0);
  const r = run(home, "said", "disliked", "way too busy, looks like a template", "--hand", h.id);
  assert.equal(r.status, 0, r.stderr);
  for (let i = 0; i < 8; i++) {
    const n = run(home, "--job", "recall", "--as", "print", "--tone", "calm", "--about", "another sheet");
    assert.match(n.stdout, /way too busy, looks like a template/);
    const id = /^HAND (\w+)/m.exec(n.stdout)[1];
    assert.ok(!JSON.parse(readFileSync(join(home, "hands", id + ".json"), "utf8")).systems.includes(h.systems[1]));
  }
  assert.notEqual(run(home, "said", "meh", "words").status, 0);
});

test("what they never want again is shown however old it is, and what is left out is named", () => {
  const home = fresh(),
    dealt = () => run(home, "--job", "recall", "--as", "page", "--tone", "calm").stdout,
    like = (from, to) => { for (let i = from; i <= to; i++) run(home, "said", "liked", `remark number ${i}.`); };
  assert.equal(run(home, "said", "disliked", "never use yellow, I cannot read it").status, 0);
  like(1, 12);
  const few = dealt();
  assert.match(few, /disliked: “never use yellow, I cannot read it”/);
  assert.match(few, /remark number 1\./);
  assert.doesNotMatch(few, /older/);
  like(13, 15);
  const many = dealt();
  assert.match(many, /disliked: “never use yellow, I cannot read it”/);
  assert.match(many, /remark number 15\./);
  assert.doesNotMatch(many, /remark number [123]\./);
  assert.ok(many.includes(`3 older ones are in ${join(home, "taste.jsonl")}`), many.slice(0, 900));
});

test("two records written at once both survive, and a rework replaces its own", async () => {
  const home = fresh();
  process.env.BESPOKE_HOME = home;
  const L = await import("../skills/bespoke/scripts/lib/ledger.mjs");
  L.save({ key: "a", name: "first" });
  L.save({ key: "b", name: "second" });
  L.save({ key: "a", name: "first, again" });
  assert.deepEqual(L.read().map(e => e.name), ["second", "first, again"]);
  delete process.env.BESPOKE_HOME;
});

test("a companion piece shares the system and gets its own form", () => {
  const home = fresh(),
    a = deal(home, { job: "persuade", as: "slides", tone: "calm" });
  take(home, a, "C");
  const b = deal(home, { job: "look-up", as: "print", tone: "calm", with: a.id });
  assert.deepEqual(b.systems, [a.systems[2]]);
  assert.equal(b.series, a.id);
});

test("a dealt system points to its sample picture only when there is one", () => {
  // A copy of the skill, so the test can add and leave out samples without touching the real ones.
  const copy = join(fresh(), "bespoke");
  cpSync(root, copy, { recursive: true, filter: f => !/data\/samples/.test(f) });
  const at = join(copy, "scripts/deal.mjs");

  const go = () =>
    spawnSync(process.execPath, [at, "--job", "recall", "--as", "print", "--tone", "calm", "--about", "a sheet"], {
      env: { ...process.env, BESPOKE_HOME: fresh() },
      encoding: "utf8"
    }).stdout;

  assert.doesNotMatch(go(), /\.jpg|undefined/);
  mkdirSync(join(copy, "data/samples"), { recursive: true });
  for (const x of data("systems.json")) writeFileSync(join(copy, "data/samples", `${x.id}.jpg`), "");
  const out = go(),
    folder = /Pictures of them are in (.+?)\/ \(/.exec(out)?.[1],
    named = [...out.matchAll(/^\s+Picture\s+(\S+\.jpg)$/gm)].map(m => m[1]);
  assert.equal(named.length, 6);
  assert.ok(folder, out.slice(0, 400));
  for (const f of named) assert.ok(existsSync(join(folder, f)), f);
});

test("a companion and the piece it goes with carry the same series", () => {
  const home = fresh(),
    a = deal(home, { job: "persuade", as: "slides", tone: "calm" });
  take(home, a, "C");
  assert.equal(kept(home, a).series, null);
  const b = deal(home, { job: "look-up", with: a.id }),
    c = deal(home, { job: "recall", with: b.id });
  for (const h of [a, b, c]) assert.equal(kept(home, h).series, a.id);
});

test("a companion keeps the brand of the piece it goes with", () => {
  const home = fresh(),
    a = deal(home, { job: "persuade", as: "slides", brand: "navy #14284b and Garamond" });
  take(home, a, "C");
  const b = deal(home, { with: a.id }),
    own = deal(home, { with: a.id, brand: "the green handout template" });
  assert.equal(b.brand, "navy #14284b and Garamond");
  assert.match(run(home, "show", b.id).stdout, /THE BRAND fixes navy #14284b and Garamond/);
  assert.match(take(home, b, "A").stdout, /the brand fixes navy #14284b and Garamond/);
  assert.equal(own.brand, "the green handout template");
});

test("a companion waits until the piece it goes with has a system", () => {
  const home = fresh(),
    a = deal(home, { job: "persuade", as: "slides" }),
    r = run(home, "--job", "look-up", "--as", "print", "--with", a.id);
  assert.notEqual(r.status, 0, "it was tied to system A, whatever the first piece takes later");
  assert.match(r.stderr, new RegExp(`take a system for hand ${a.id} first`));
  assert.equal(kept(home, a).series, null);

  // A companion that has not been taken yet has only one system, so there is nothing to wait for.
  take(home, a, "D");
  const b = deal(home, { with: a.id });
  assert.deepEqual(deal(home, { with: b.id }).systems, [a.systems[3]]);
});

test("a companion to a plain piece is plain too, in the same typeface", () => {
  const home = fresh(),
    faces = data("fonts.json").plain;
  for (let i = 0; i < 3; i++) {
    const a = deal(home, { as: "slides", plain: true }),
      b = deal(home, { job: "look-up", as: "print", with: a.id }),
      out = run(home, "show", b.id).stdout;
    assert.equal(b.plain, true);
    assert.deepEqual(b.systems, []);
    assert.match(out, /PLAIN/);
    assert.ok(out.includes(a.id), "it does not say which piece it goes with");
    const f = faces.find(x => out.includes(`“${x.web}” (css2: ${x.spec})`));
    assert.ok(a.plainFace.startsWith(f?.office), `${a.plainFace} became ${b.plainFace}`);
    assert.ok(deal(home, { as: "slides", with: b.id }).plainFace.startsWith(f.office));
  }
});

test("a plain companion to a designed piece needs no system and claims no shared typeface", () => {
  const home = fresh(),
    a = deal(home, { job: "persuade", as: "slides" }),
    b = deal(home, { plain: true, with: a.id });
  assert.equal(b.series, a.id);
  assert.doesNotMatch(run(home, "show", b.id).stdout, /same as hand|undefined|null/);

  // The typeface is shared from the plain piece on, not with the designed one before it.
  const c = run(home, "show", deal(home, { with: b.id }).id).stdout;
  assert.ok(c.includes(`the same as hand ${b.id}.`), c);
});

test("a plain piece keeps the brand it was given", () => {
  const home = fresh(),
    r = run(home, "--job", "look-up", "--as", "print", "--plain", "--brand", "Garamond and navy from the firm");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /THE BRAND fixes Garamond and navy from the firm/);
  assert.match(r.stdout, /PLAIN/);
  assert.doesNotMatch(r.stdout, /Typeface: |black text, one typeface, no colour,|undefined|null/);

  const id = /^HAND (\w+)/m.exec(r.stdout)[1],
    mate = run(home, "show", deal(home, { as: "page", with: id }).id).stdout;
  assert.match(mate, new RegExp(`THE BRAND fixes Garamond and navy from the firm\\. .*as in hand ${id}`));
});

test("a plain companion with a brand of its own does not claim to share it", () => {
  const home = fresh(),
    a = deal(home, { as: "slides", plain: true }),
    b = deal(home, { with: a.id, brand: "the green handout template" }),
    out = run(home, "show", b.id).stdout;
  assert.match(out, /THE BRAND fixes the green handout template\. It stays exactly as it is\. /);
  assert.ok(!out.includes(`as in hand ${a.id}`), "the first piece has no brand");
});

test("the system just used rests, however many hands are unfinished", () => {
  const home = fresh(),
    h = deal(home, { tone: "calm" });
  take(home, h, "A");
  finish(home, h);
  for (let i = 0; i < 12; i++)
    assert.ok(!deal(home, { tone: "calm" }).systems.includes(h.systems[0]), `it came back after ${i} unfinished hands`);
});

test("hands of the last day come newest first", async () => {
  const home = fresh(),
    old = deal(home),
    mid = deal(home),
    young = deal(home);
  [[old, 30], [mid, 5], [young, 1]].forEach(([h, hours]) => {
    const at = Date.now() / 1000 - hours * 3600;
    utimesSync(join(home, "hands", h.id + ".json"), at, at);
  });
  const env = { home: process.env.BESPOKE_HOME, tmp: process.env.TMPDIR };
  process.env.BESPOKE_HOME = process.env.TMPDIR = home;
  try {
    const L = await import("../skills/bespoke/scripts/lib/ledger.mjs");
    assert.deepEqual(L.recentHands().map(h => h.id), [young.id, mid.id]);
  } finally {
    delete process.env.BESPOKE_HOME;
    delete process.env.TMPDIR;
    if (env.home) process.env.BESPOKE_HOME = env.home;
    if (env.tmp) process.env.TMPDIR = env.tmp;
  }
});

test("a piece is never told to differ from itself or from its companion", () => {
  const home = fresh(),
    a = deal(home, { job: "persuade", as: "slides", about: "club deck" });
  take(home, a, "C");
  const s = data("systems.json").find(x => x.id === a.systems[2]),
    record = (h, more) =>
      appendFileSync(
        join(home, "ledger.jsonl"),
        JSON.stringify({ key: `hand:${h.id}`, hand: h.id, name: h.about, series: null, ...more }) + "\n"
      ),
    faces = { display: s.type.display.web, text: s.type.text.web };
  record(a, faces);
  const b = deal(home, { with: a.id });
  assert.doesNotMatch(run(home, "show", b.id).stdout, /ALREADY MADE/);
  assert.doesNotMatch(take(home, b, "A").stdout, /used recently/);
  assert.doesNotMatch(run(home, "show", a.id).stdout, /used recently/);
  record(b, { ...faces, series: a.id });
  assert.doesNotMatch(run(home, "show", a.id).stdout, /used recently/);

  // Any other design in those letters still counts, and a face that does both jobs is named once.
  record({ id: "abc123", about: "tea menu" }, { display: s.type.display.web });
  const said = run(home, "show", b.id).stdout;
  assert.ok(said.includes(`(${s.type.display.web} used recently`), /\(.*used recently.*/.exec(said)?.[0]);
  assert.match(run(home, "--job", "recall", "--as", "print").stdout, /ALREADY MADE.*tea menu.*club deck/);
});

test("a typeface used for both jobs is named once", () => {
  const home = fresh(),
    s = data("systems.json").find(x => x.type.display.web === x.type.text.web),
    h = deal(home);
  writeFileSync(join(home, "hands", h.id + ".json"), JSON.stringify({ ...h, systems: [s.id], system: s.id, form: shapes.A, proposal: proposal("A") }));
  appendFileSync(
    join(home, "ledger.jsonl"),
    JSON.stringify({ key: "x", name: "tea menu", display: s.type.display.web }) + "\n"
  );
  assert.ok(run(home, "show", h.id).stdout.includes(`(${s.type.display.web} used recently`));
});

test("the last swap does not offer another", () => {
  const home = fresh(),
    h = deal(home);
  assert.match(run(home, "swap", h.id, why).stdout, /deal\.mjs" swap /);
  const last = run(home, "swap", h.id, why);
  assert.equal(last.status, 0, last.stderr);
  assert.doesNotMatch(last.stdout, /deal\.mjs" swap /);
  assert.match(last.stdout, /deal\.mjs" pick /);
});

test("a hand can be used when the home folder cannot be written", () => {
  const home = fresh(),
    tmp = fresh(),
    go = (...a) => runIn(home, tmp, ...a),
    early = deal(home, { about: "dealt before the folder was closed" });
  writeFileSync(join(home, "ledger.jsonl"), JSON.stringify({ key: "x", name: "an older tea menu" }) + "\n");
  for (const f of [join(home, "hands", early.id + ".json"), join(home, "hands"), home]) chmodSync(f, 0o500);
  try {
    const r = go("--job", "recall", "--as", "print", "--tone", "calm", "--about", "a sheet");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /an older tea menu/, "past designs that can be read still count");
    assert.match(r.stdout, /will not be remembered/);
    const id = /^HAND (\w+)/m.exec(r.stdout)[1];

    // The hand from before is changed too: the newer copy is the one that counts.
    for (const x of [id, early.id]) {
      assert.equal(go("swap", x, why).status, 0);
      const p = pick(home, { id: x, systems: "ABCDEF" }, "ABC", go);
      assert.equal(p.status, 0, p.stderr);
      for (const a of [["take", x, "3"], ["show", x]]) {
        const s = go(...a);
        assert.equal(s.status, 0, `${a[0]}: ${s.stderr}`);
      }
      assert.ok(existsSync(join(tmp, "bespoke", x + ".json")));
    }
    assert.equal(go("--job", "look-up", "--as", "print", "--with", id).status, 0);
  } finally {
    for (const f of [home, join(home, "hands")]) chmodSync(f, 0o700);
  }
});

test("when no folder can be written it says how to go on", () => {
  const home = fresh();
  chmodSync(home, 0o500);
  const r = run(join(home, "deeper"), "--job", "decide", "--as", "page", "--tone", "calm", "--about", "a b c");
  chmodSync(home, 0o700);
  assert.match(r.stdout, /BESPOKE_HOME=\S+ in front of every command/);
});

test("Mac typefaces are offered only on a Mac", () => {
  const home = fresh(),
    on = (platform, ...a) =>
      spawnSync(
        process.execPath,
        [
          "--import",
          `data:text/javascript,${encodeURIComponent(`Object.defineProperty(process, "platform", { value: "${platform}" })`)}`,
          script,
          ...a
        ],
        { env: { ...process.env, BESPOKE_HOME: home, TMPDIR: home }, encoding: "utf8" }
      ).stdout,
    h = deal(home),
    f = join(home, "hands", `${h.id}.json`);
  take(home, h);
  writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), system: data("systems.json").find(s => s.type.display.mac).id }));
  for (const a of [["show", h.id], ["--job", "recall", "--as", "print", "--plain"]]) {
    assert.match(on("darwin", ...a), /on this Mac “[^”]+”/);
    for (const other of ["linux", "win32"]) {
      const out = on(other, ...a);
      assert.match(out, /css2: /);
      assert.doesNotMatch(out, /on this Mac|Mac face named above/);
      assert.match(out, /the Mac face, if one is named above/);
    }
  }
});

test("no stock typeface is offered in place of the dealt one", () => {
  // Claude sets in these when nobody chose. A hand that offers one gives the ordinary look back.
  const stock = /^(arial( black)?|helvetica( neue)?|avenir( next)?|times( new roman)?|system-ui|sf pro.*)$/i;
  for (const s of data("systems.json"))
    for (const t of [s.type.display, s.type.text]) assert.doesNotMatch(t.mac || "", stock, s.id);
  for (const t of data("fonts.json").plain) assert.doesNotMatch(t.mac || "", stock, t.web);
});

test("only a tool is told to have its presses looked at", () => {
  const home = fresh(),
    next = as => {
      return /look\.mjs.*/.exec(take(home, deal(home, { as, job: "decide" }), "A").stdout)[0];
    };
  assert.match(next("app"), /--against SCRATCH\/ordinary\/FILE --state /);
  assert.doesNotMatch(next("page"), /--state/);
});

// ---------- the verdicts of the readers ----------
// Who is done sooner with a piece mostly thought so at the first look, unless a test says otherwise.
const said = (e, b, m, s, code = "", f = e) => `FIRST LOOK ${f}, EASIER ${e}, BEAUTIFUL ${b}, MADE FOR THIS ${m}, SEND ${s}${code && `, ${code}`}`;

// A hand whose checker has just asked two readers: ours is piece 2 for the first and piece 1 for the second.
const asked = (home, more = {}) => {
  const h = { ...deal(home), readers: { K7Q: { yours: 2 }, M4T: { yours: 1 } }, ...more };
  writeFileSync(join(home, "hands", h.id + ".json"), JSON.stringify(h));
  return h;
};

test("two readers who choose it end the rounds, in whatever order their answers are given", () => {
  const home = fresh(),
    h = asked(home),
    r = run(home, "verdict", h.id, said(2, 1, 1, 1, "M4T"), `**${said(2, 2, 2, 2, "K7Q")}**`);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^WON/m);
  assert.match(r.stdout, /no more readers/i);
  assert.match(r.stdout, /other Claudes[^\n]*never people/);
  assert.equal(kept(home, h).rounds.length, 1);
  assert.equal(kept(home, h).rounds[0].won, true);
});

test("a split verdict says what was lost, and asks for another round", () => {
  const home = fresh(),
    h = asked(home),
    r = run(home, "verdict", h.id, said(1, 2, 2, 1, "K7Q"), said(1, 1, 1, 1, "M4T"));
  assert.match(r.stdout, /NOT YET.*round 1 of 3/);
  assert.match(r.stdout, /K7Q.*piece 2.*lost on first look, easier, send/i);
  assert.match(r.stdout, /M4T.*piece 1.*won everything/i);
  assert.match(r.stdout, /copy/);
  assert.doesNotMatch(r.stdout, /^WON/m);
});

test("quicker for nobody is not won yet", () => {
  const home = fresh(),
    h = asked(home);
  assert.match(run(home, "verdict", h.id, said(1, 2, 2, 2, "K7Q"), said(2, 1, 1, 1, "M4T")).stdout, /NOT YET/);
});

test("a piece that looks like more work to both is sent back once, however well it works once it is known", () => {
  const home = fresh(),
    h = asked(home),
    r = run(home, "verdict", h.id, said(2, 2, 2, 2, "K7Q", 1), said(1, 1, 1, 1, "M4T", 2));
  assert.match(r.stdout, /NOT YET/);
  assert.match(r.stdout, /K7Q.*lost on first look$/im);
  // one of the two is enough
  assert.match(run(home, "verdict", h.id, said(2, 2, 2, 2, "K7Q", 1), said(1, 1, 1, 1, "M4T")).stdout, /^WON/m);
  // and after one more round the first look alone is no reason for another
  const late = asked(home, { rounds: [{ readers: ["A2A", "A3A"], got: [[false, true, true, true, true], [false, true, true, true, true]], won: false }] });
  assert.match(run(home, "verdict", late.id, said(2, 2, 2, 2, "K7Q", 1), said(1, 1, 1, 1, "M4T", 2)).stdout, /^WON/m);
});

test("what has to go comes before what has to be better", () => {
  const home = fresh(),
    h = asked(home),
    told = run(home, "verdict", h.id, said(1, 2, 2, 1, "K7Q"), said(1, 1, 1, 1, "M4T")).stdout;
  assert.match(told, /1\. OUT:[^]*2\. TOGETHER:[^]*3\. BETTER:/);
});

test("what they found missing goes in, and only a piece on a screen can give it a screen of its own", () => {
  const home = fresh(),
    told = (as, ...lines) => run(home, "verdict", asked(home, { as }).id, ...lines).stdout,
    split = [said(1, 2, 2, 1, "K7Q"), said(1, 1, 1, 1, "M4T")],
    won = [said(2, 2, 2, 2, "K7Q"), said(1, 1, 1, 1, "M4T")];
  for (const as of ["page", "app"]) {
    assert.match(told(as, ...split), /found missing[^]*a screen of its own[^]*less on each screen/, as);
    assert.match(told(as, ...won), /^WON[^]*found missing[^]*a screen of its own/m, as);
  }
  for (const as of ["print", "slides"]) {
    assert.match(told(as, ...split), /found missing takes the place of something[^]*less in the piece/, as);
    for (const lines of [split, won]) assert.doesNotMatch(told(as, ...lines), /a screen of its own/, as);
  }
});

test("when both prefer the other piece in everything, it is the idea that has to change", () => {
  const home = fresh(),
    h = asked(home);
  assert.match(verdict(home, h, "", ""), /idea is wrong[^]*step 5/i);
  // later on it is a worse version, and the better one was kept
  assert.doesNotMatch(verdict(home, h, "", ""), /idea is wrong/i);
});

// What two readers say when ours won exactly these points: "SBMG" is everything, "" nothing.
// Every round has two readers of its own.
const PAIRS = [["K7Q", "M4T"], ["B3X", "D8N"], ["F5R", "G2W"], ["H6Y", "J9L"]];
const ask = (home, h, [a, b]) => {
  const now = kept(home, h);
  writeFileSync(join(home, "hands", h.id + ".json"), JSON.stringify({ ...now, readers: { ...now.readers, [a]: { yours: 2 }, [b]: { yours: 1 } } }));
};
const verdict = (home, h, a, b) => {
  const line = (won, yours, code) => said(...[..."SBMG"].map(c => (won.includes(c) ? yours : 3 - yours)), code),
    two = PAIRS[kept(home, h).rounds?.length || 0];
  ask(home, h, two);
  return run(home, "verdict", h.id, line(a, 2, two[0]), line(b, 1, two[1])).stdout;
};

test("a piece that only looks better is a wrong idea too", () => {
  const home = fresh(),
    h = asked(home),
    r = verdict(home, h, "B", "B");
  assert.match(r, /idea is wrong[^]*step 5/i);
  assert.match(r, /round 1 of 3/);
  assert.match(r, /copy/);
  // the new one has two rounds of its own, and a second new idea is not asked for
  assert.match(verdict(home, h, "B", ""), /NOT YET.*round 2 of 3/);
  assert.match(verdict(home, h, "SBM", "BM"), /LAST ROUND/);
});

test("made for the request, but sent by nobody twice running: then the idea is dropped as well", () => {
  const home = fresh(),
    h = asked(home);
  assert.match(verdict(home, h, "BM", "BM"), /NOT YET.*round 1 of 3/);
  assert.match(verdict(home, h, "SM", "BM"), /idea is wrong.*round 2 of 4[^]*step 5/i);
  assert.match(verdict(home, h, "SMG", "BM"), /NOT YET.*round 3 of 4/);
  const last = verdict(home, h, "BM", "BM");
  assert.match(last, /LAST ROUND/);
  assert.match(last, /other Claudes[^\n]*never people/);
  assert.match(last, /version of round 3 did best/);
});

test("one reader who would send it is reason enough to go on with the idea", () => {
  const home = fresh(),
    h = asked(home);
  verdict(home, h, "BM", "BMG");
  assert.match(verdict(home, h, "BM", "BM"), /NOT YET.*round 2 of 3/);
  assert.match(verdict(home, h, "SBMG", "BMG"), /^WON/m);
});

test("after the third round the version that did best is handed over", () => {
  const home = fresh(),
    h = asked(home);
  verdict(home, h, "BM", "B");
  verdict(home, h, "SBM", "BMG");
  const last = verdict(home, h, "BM", "");
  assert.match(last, /LAST ROUND/);
  assert.match(last, /version of round 2 did best/);
  assert.match(last, /send/i);
  assert.doesNotMatch(last, /two new/);
});

test("when both would have sent the other one to the end, the person gets both", () => {
  const home = fresh(),
    h = asked(home, { rounds: [1, 2].map(() => ({ got: [[false, false, true, false, false], [false, false, false, false, false]], won: false })) }),
    r = run(home, "verdict", h.id, said(1, 1, 1, 1, "K7Q"), said(2, 1, 2, 2, "M4T"));
  assert.match(r.stdout, /both files/);
});

test("a code is found wherever the reader wrote it, and never guessed from the order", () => {
  const ours = { K7Q: 2, M4T: 1 },
    ways = [
      (v, c) => `${v}, code ${c}`,
      (v, c) => `${v}. Code: ${c}`,
      (v, c) => `${c}: ${v}`,
      (v, c) => `${v} (piece ${ours[c]}), ${c}`,
      (v, c) => `**${v}**, **${c.toLowerCase()}**`,
      (v, c) => `${v}\n\n${c}`
    ];
  for (const way of ways) {
    const home = fresh(),
      h = asked(home),
      [a, b] = ["M4T", "K7Q"].map(c => way(said(ours[c], ours[c], ours[c], ours[c]), c)); // the second reader answered first
    assert.match(run(home, "verdict", h.id, a, b).stdout, /^WON/m, a);
  }
});

test("a line without a code, or with one of another hand, is sent back instead of guessed", () => {
  const home = fresh(),
    h = asked(home),
    back = (a, b, what) => {
      const r = run(home, "verdict", h.id, a, b);
      assert.equal(r.status, 2, r.stdout);
      assert.match(r.stderr, what);
      assert.equal(kept(home, h).rounds, undefined);
    };
  back(said(2, 2, 2, 2), said(1, 1, 1, 1), /reader-1\.md.*K7Q.*reader-2\.md.*M4T/s);
  back(said(2, 2, 2, 2, "K7Q"), said(1, 1, 1, 1), /K7Q.*M4T/s);
  back(said(2, 2, 2, 2, "Z9Z"), said(1, 1, 1, 1, "M4T"), /Z9Z/);
  back(said(2, 2, 2, 2, "K7Q"), said(1, 1, 1, 1, "K7Q"), /same reader/);
  back("they both liked it", said(1, 1, 1, 1, "M4T"), /“they both liked it”.*FIRST LOOK n, EASIER n, BEAUTIFUL n, MADE FOR THIS n, SEND n, CODE/s);
  back("EASIER 2, BEAUTIFUL 2, MADE FOR THIS 2, SEND 2, K7Q", said(1, 1, 1, 1, "M4T"), /does not say 1 or 2 for FIRST LOOK\./);
  assert.equal(run(home, "verdict", h.id, said(2, 2, 2, 2, "K7Q")).status, 2);
  // nobody was asked about this one
  assert.match(run(home, "verdict", deal(home).id, said(2, 2, 2, 2, "K7Q"), said(1, 1, 1, 1, "M4T")).stderr, /no reader/);
});

test("a tie is no vote, and the last line counts when a reader’s words hold more than one", () => {
  for (const tie of ["1/2", "2/1", "1 = 2", "1 or 2"]) {
    const home = fresh(),
      h = asked(home),
      r = run(home, "verdict", h.id, said(2, 2, 2, 2, "K7Q"), said(1, 1, 1, tie, "M4T"));
    assert.equal(r.status, 2, tie);
    assert.match(r.stderr, /does not say 1 or 2 for SEND\./);
    assert.equal(kept(home, h).rounds, undefined);
  }
  const home = fresh(),
    h = asked(home),
    r = run(home, "verdict", h.id, said(2, 2, 2, 2, "K7Q"), `${said(2, 2, 2, 2)} was my first thought, but it is easier 2 scan in the end.\n\n${said(1, 1, 1, 1, "M4T")}`);
  assert.match(r.stdout, /^WON/m, r.stderr);
});

test("the same two readers count once, however often their answers are given", () => {
  const home = fresh(),
    h = asked(home),
    lost = [said(1, 2, 2, 1, "K7Q"), said(2, 1, 1, 2, "M4T")];
  for (let n = 0; n < 4; n++) assert.match(run(home, "verdict", h.id, ...lost).stdout, /NOT YET.*round 1 of 3/);
  assert.equal(kept(home, h).rounds.length, 1);
  // a slip of the pen is put right by giving the lines again
  assert.match(run(home, "verdict", h.id, said(2, 2, 2, 2, "K7Q"), said(1, 1, 1, 1, "M4T")).stdout, /^WON/m);
  assert.equal(kept(home, h).rounds.length, 1);
});

test("answers of an earlier round, or of two different rounds, are not taken for the new ones", () => {
  const home = fresh(),
    h = asked(home);
  verdict(home, h, "BM", "BMG");
  verdict(home, h, "BM", "BMG");
  const old = run(home, "verdict", h.id, said(1, 2, 2, 1, "K7Q"), said(2, 1, 1, 1, "M4T"));
  assert.equal(old.status, 2, old.stdout);
  assert.match(old.stderr, /round 1/);
  ask(home, h, PAIRS[2]);
  const mixed = run(home, "verdict", h.id, said(2, 2, 2, 2, "F5R"), said(1, 1, 1, 1, "D8N"));
  assert.equal(mixed.status, 2, mixed.stdout);
  assert.match(mixed.stderr, /F5R and G2W/);
  assert.equal(kept(home, h).rounds.length, 2);
});

// ---------- what goes wrong around it ----------
test("two options in one folder get two briefs", () => {
  const home = fresh(),
    folder = fresh(),
    [x, y] = [deal(home), deal(home)];
  writeFileSync(join(folder, "request.md"), ASKED);
  const at = [x, y].map((h, n) => {
    const file = join(folder, `proposals-${n + 1}.md`);
    writeFileSync(file, [..."ABC"].map(l => proposal(l, `Option ${n + 1}, design ${l}.`)).join("\n"));
    return run(home, "pick", h.id, file);
  });
  assert.match(told(at[0]), /Option 1/);
  assert.doesNotMatch(told(at[0]), /Option 2/);
  assert.match(told(at[1]), /Option 2/);
});

test("a hand that cannot be written stays whole, and it says so", () => {
  const home = fresh(),
    h = deal(home);
  assert.equal(pick(home, h).status, 0);
  const file = join(home, "hands", h.id + ".json"),
    before = readFileSync(file, "utf8"),
    // a disk that is full after one block of the file
    full = (...a) =>
      spawnSync("/bin/bash", ["-c", `ulimit -f 1; exec "$0" "$@"`, process.execPath, script, ...a], {
        env: { ...process.env, BESPOKE_HOME: home, TMPDIR: home }, encoding: "utf8"
      });
  assert.ok(before.length > 1024, `only ${before.length} bytes`);
  const file2 = join(fresh(), "proposals.md");
  writeFileSync(join(dirname(file2), "request.md"), ASKED);
  writeFileSync(file2, [..."DEF"].map(l => proposal(l)).join("\n"));
  for (const a of [["take", h.id, "2"], ["pick", h.id, file2]]) {
    const r = full(...a);
    assert.notEqual(r.status, 0, a[0]);
    assert.match(r.stderr, /could not (be saved|save)/i, a[0]);
    assert.equal(readFileSync(file, "utf8"), before, a[0]);
  }
  assert.equal(run(home, "take", h.id, "2").status, 0);
  assert.equal(readdirSync(join(home, "hands")).length, 1); // nothing half written is left
});

test("what the person said is kept whole, after a line that was cut off too", () => {
  const home = fresh(),
    long = `I like the picture very much, but ${"the words are hard to read for me, ".repeat(9)}and whatever you do next time, do NOT use green on red.`;
  run(home, "said", "liked", "love the big drawing");
  const f = join(home, "taste.jsonl");
  writeFileSync(f, readFileSync(f, "utf8").trimEnd()); // edited by hand, with no new line at the end
  run(home, "said", "disliked", long);
  appendFileSync(f, '{"verdict":"liked","words":"cut o');
  run(home, "said", "disliked", "never pink again");
  const h = run(home, "--job", "recall", "--as", "print").stdout;
  for (const words of ["love the big drawing", long, "never pink again"]) assert.ok(h.includes(words), words.slice(-40));
  const novel = run(home, "said", "liked", "very ".repeat(900));
  assert.equal(novel.status, 2);
  assert.match(novel.stderr, /2000/);
});

test("proposals and reasons may be in any language", () => {
  const home = fresh(),
    h = deal(home),
    chinese = "一张印在白纸上的复习卡片，每个证明都画成一条路，起点在左边，终点在右边，最重要的一步用红色标出来。".repeat(5),
    r = pick(home, h, [..."ABC"].map(l => `## ${l}\n${chinese}\n`));
  assert.equal(r.status, 0, r.stderr);
  assert.match(pick(home, h, [..."ABC"].map(l => `## ${l}\n一张卡片。\n`)).stderr, /too short/);
  assert.equal(run(home, "swap", h.id, "这六个都不能画出分子结构").status, 0);
  assert.equal(run(home, "swap", h.id, "cannot draw molecules").status, 0);
  assert.match(run(home, "swap", deal(home).id, "no").stderr, /three words/);
});

test("a narrow tone still gives six systems, however many are resting", () => {
  for (const over of [{ as: "app", tone: "calm" }, { as: "print", tone: "scholarly" }]) {
    const home = fresh();
    for (let n = 1; n < 5; n++) assert.equal(new Set(deal(home, { job: "track", ...over }).systems).size, 6, `${over.as}, hand ${n}`);
  }
});

test("an option may carry its value with it, and one that does not exist is named", () => {
  const home = fresh(),
    r = run(home, "--job=recall", "--as=print", "--tone=calm", "--plain");
  assert.match(r.stdout, /PLAIN: they asked for plain/);
  for (const [a, what] of [[["--job", "recall", "--as", "print", "--tones", "calm"], /--tones/], [["--job", "recall", "--as"], /--as/], [["--job", "--as", "print"], /--job/]]) {
    const bad = run(home, ...a);
    assert.equal(bad.status, 2);
    assert.match(bad.stderr.split("\n")[0], what);
  }
});

test("the hand of a finished piece can be found again in a later conversation", () => {
  const home = fresh(),
    [a, b] = [deal(home, { about: "allotment society sheet" }), deal(home, { about: "bakery launch page" })];
  finish(home, a);
  finish(home, b);
  const all = run(home, "past").stdout;
  assert.ok(all.indexOf(b.id) < all.indexOf(a.id), all); // newest first
  assert.match(all, new RegExp(`${a.id}.*allotment society sheet`));
  assert.doesNotMatch(all, /older/);
  for (let i = 0; i < 31; i++) finish(home, deal(home, { about: `leaflet ${i}` }));
  const cut = run(home, "past").stdout;
  assert.doesNotMatch(cut, /allotment/);
  assert.match(cut, /3 older ones are not shown.*word/);
  const some = run(home, "past", "allotment").stdout;
  assert.match(some, new RegExp(a.id));
  assert.doesNotMatch(some, new RegExp(b.id));
  assert.match(run(home, "past", "zebra").stdout, /nothing/i);
  // whoever asks for a hand that is not there is told where to look, and not to start over
  for (const id of [[], ["allotment society sheet"]]) {
    const r = run(home, "show", ...id);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /deal\.mjs"? past/);
  }
  // a remark without its hand is kept, but it cannot keep the look away
  assert.match(run(home, "said", "disliked", "too bare").stdout, /--hand/);
  assert.doesNotMatch(run(home, "said", "disliked", "too bare", "--hand", a.id).stdout, /--hand/);
});
