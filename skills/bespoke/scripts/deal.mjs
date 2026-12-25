#!/usr/bin/env node
// Deals a starting point for a design from real randomness, away from everything made lately.
// Claude left to itself lands on the same few answers every time; a script does not.
import { randomInt, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as ledger from "./lib/ledger.mjs";
import { hueName, oklch, parseHex } from "./lib/pixels.mjs";

const here = dirname(fileURLToPath(import.meta.url)),
  load = f => JSON.parse(readFileSync(join(here, "..", "data", f), "utf8"));

const forms = load("forms.json"),
  systems = load("systems.json"),
  rules = load("rules.json");

const JOBS = Object.keys(forms),
  MEDIA = ["page", "app", "slides", "print"],
  TONES = [...new Set(systems.flatMap(s => s.tone))].sort();

const HELP = `node deal.mjs --job JOB --as MEDIUM --tone A,B --about "five plain words"      deals six design systems, in short
node deal.mjs pick HAND proposals.md      writes a brief for a stranger who chooses among three proposals
node deal.mjs take HAND 2      prints proposal 2 and its system in full
node deal.mjs swap HAND "why these will not do"      deals six others, twice at most
node deal.mjs verdict HAND "last line of one reader" "last line of the other"      says whether the piece has won
node deal.mjs said liked|disliked "their words" --hand HAND      (what the person said about the finished piece)
node deal.mjs past "a word of its name"      lists finished pieces with their hands, newest first
node deal.mjs show HAND      prints a hand again

  --job    what the reader does with it: ${JOBS.join(", ")}
  --as     ${MEDIA.join(", ")}
  --tone   one to three of: ${TONES.join(", ")}
  --about  the subject in a few general words, no names (kept in the record of past designs)
  --brand  "what is fixed": the person's own template, colours or typefaces. Then only the structure is dealt
  --plain  they asked for something plain: no system, just good typesetting
  --with   HAND: a companion to a piece already dealt (the handout to a deck). Same system, its own form.
           Take a system for that one first

  proposals.md holds three designs, each under a heading with the letter of its system (## B) and about
  150 words long: what it is, how it looks, what the reader sees first, where the rest goes.
  Beside it stands request.md: the person’s message word for word, and what else a stranger has to know`;

const stop = m => {
  console.error(`bespoke deal: ${m}`);
  process.exit(2);
};

const args = process.argv.slice(2),
  opt = {},
  rest = [],
  OPTION = /^--(job|as|tone|about|brand|with|hand|plain|help)(?:=([^]*))?$/;

for (let i = 0; i < args.length; i++) {
  const [, name, value] = OPTION.exec(args[i]) || [];
  if (!name) {
    if (/^--[a-z]/.test(args[i])) stop(`there is no option ${args[i].split("=")[0]}. node deal.mjs --help lists them.`);
    rest.push(args[i]);
  } else if (name === "plain" || name === "help") opt[name] = true;
  else {
    if (value === undefined && (i + 1 >= args.length || OPTION.test(args[i + 1]))) stop(`--${name} needs something after it. node deal.mjs --help shows what.`);
    opt[name] = value ?? args[++i];
  }
}

if (opt.help) {
  console.log(HELP);
  process.exit(0);
}

// ---------- memory ----------
const recall = id =>
  (id && ledger.readHand(id)) ||
  stop(`${id ? `no hand called ${id}` : "say which hand"}. To list the finished pieces with their hands: node "${join(here, "deal.mjs")}" past`);

const keep = h =>
  ledger.saveHand(h) ||
  stop("the hand could not be saved: neither the home folder nor the temporary one can be written, or the disk is full. Make room, or put BESPOKE_HOME=/A/FOLDER/YOU/CAN/WRITE in front of every command and deal again.");

// Words are counted in any language: Chinese and Japanese put no spaces between them.
const wordsIn = s => [...new Intl.Segmenter(undefined, { granularity: "word" }).segment(s)].filter(w => w.isWordLike).length;

// Hands dealt in the last day that have not become a finished design yet, so two pieces in progress never share a start.
const open = built => {
  const done = new Set(built.map(e => e.hand).filter(Boolean));
  return ledger.recentHands().filter(h => !done.has(h.id));
};

// Past designs this hand has to differ from: not itself, and not the pieces it was dealt to match.
const others = h =>
  ledger
    .read()
    .reverse()
    .filter(e => e.hand !== h.id && !(h.series && (e.hand === h.series || e.series === h.series)));

const shuffle = a => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

const groundOf = hex => {
  const o = oklch(parseHex(hex));
  return `${o.L > 0.85 ? "light" : o.L < 0.32 ? "dark" : "mid"} ${hueName(o)}`;
};

// Closes the most recently used part of a pool: no early repeats, always a real choice left.
const rested = (pool, used, id = x => x) => {
  const shut = new Set();
  for (const u of used) {
    if (shut.size >= Math.floor(pool.length / 2)) break;
    if (pool.some(p => id(p) === u)) shut.add(u);
  }
  return pool.filter(p => !shut.has(id(p)));
};

// How likely a system is to be dealt: more so when it suits the job, and for every word of tone it shares.
function weigh(s, { job, tone }) {
  let w = 1;
  if (s.jobs.includes(job)) w += 1;
  const shared = s.tone.filter(t => tone.includes(t)).length;
  return (w + shared * 1.5) * (s.weight || 1);
}

function draw(pool, n, how) { // weighted, without replacement, no two on the same ground
  const out = [];
  let left = [...pool];
  while (out.length < n && left.length) {
    const total = left.reduce((a, s) => a + weigh(s, how), 0);
    let r = randomInt(1_000_000) / 1_000_000 * total,
      i = 0;
    while (i < left.length - 1 && (r -= weigh(left[i], how)) > 0) i++;
    const s = left[i];
    out.push(s);
    left = left.filter(x => x !== s && groundOf(x.colour.ground.hex) !== groundOf(s.colour.ground.hex));
    if (!left.length && out.length < n) left = pool.filter(x => !out.includes(x));
  }
  return out;
}

function pickSystems({ as, job, tone, built, busy, not = [] }) {
  const shunned = new Set(ledger.heard().filter(e => e.verdict === "disliked").map(e => e.system).filter(Boolean)),
    able = systems.filter(s => s.media.includes(as) && !not.includes(s.id)),
    liked = able.filter(s => !shunned.has(s.id));

  // What they disliked, the tone, the grounds used lately: each of these gives way when it leaves too few systems.
  // Only half the pool can rest, so the latest finished designs go before the hands in progress.
  const fits = liked.length >= 8 ? liked : able,
    done = built.map(e => e.system).filter(Boolean),
    used = [...done.slice(0, 3), ...busy.flatMap(h => h.system ? [h.system] : h.systems || []), ...done.slice(3)];
  let pool = tone.length ? fits.filter(s => s.tone.some(t => tone.includes(t))) : fits;
  if (pool.length < 8) pool = fits;
  pool = rested(pool, used, s => s.id);
  const lately = new Set(built.slice(0, 3).map(e => e.ground)),
    fresh = pool.filter(s =>
      !lately.has(groundOf(s.colour.ground.hex)) || groundOf(s.colour.ground.hex) === "light white"
    );
  if (fresh.length >= 5) pool = fresh;
  const six = draw(pool, 6, { job, tone });
  // Few systems share a narrow tone, and half of those may be resting. Then the others fill the hand.
  if (six.length < 6)
    six.push(...draw(rested(fits.filter(s => !six.includes(s)), used, s => s.id), 6 - six.length, { job, tone }));
  return six;
}

// ---------- what gets printed ----------
const mac = r => process.platform === "darwin" && r.mac ? ` or on this Mac “${r.mac}”` : "";

const face = (r, as) =>
  as === "slides" ? `${r.office} for .pptx, “${r.web}” for a web deck (css2: ${r.spec})`
  : as === "print" ? `“${r.web}” (css2: ${r.spec})${mac(r)}`
  : `“${r.web}” (css2: ${r.spec})`;

function brief(s, n) {
  return [
    `${n}. ${s.name}. ${s.where}, ${s.when}`,
    `   Look      ${s.look}`,
    `   Needs     ${s.needs}`,
    ...(existsSync(sample(s.id)) ? [`   Picture   ${s.id}.jpg`] : [])
  ].join("\n");
}

function full(s, as, spent) {
  const f = [...new Set([s.type.display.web, s.type.text.web])].filter(x => spent.has(x.toLowerCase()));
  return [
    s.name,
    `${s.by}, ${s.where}, ${s.when}`,
    `  Look      ${s.look}`,
    `  Layout    ${s.layout}`,
    `  Letters   ${s.type.voice}`,
    `    large   ${face(s.type.display, as)}. ${s.type.display.set}`,
    `    text    ${face(s.type.text, as)}. ${s.type.text.set}`,
    ...(f.length
      ? [`    (${f.join(" and ")} used recently: find another face with the same build in data/fonts.json)`]
      : []),
    `  Colour    ground ${s.colour.ground.hex}, ${s.colour.ground.share}% of the area; ${s.colour.inks.map(i => `${i.hex} ${i.share}% ${i.job}`).join("; ")}`,
    `    swap    ${s.colour.swap}`,
    `  Lines     ${s.lines}`,
    `  Pictures  ${s.picture}`,
    `  The move  ${s.signature}`,
    `  Leave     ${s.leave}`,
    ...(existsSync(sample(s.id))
      ? [
          `  Sample    ${sample(s.id)}`,
          `Open the sample. It shows this system carrying some other subject. Match how finished it is, how it is spaced and how its picture is drawn. Take none of its content, and draw your own picture from your own subject.`
        ]
      : [])
  ].join("\n");
}

const samples = resolve(here, "..", "data", "samples");
function sample(id) { return join(samples, `${id}.jpg`); }

// The hand: what to decide, six systems in short, what this person said before, and the command that comes next.
function print(h) {
  const built = others(h),
    F = forms[h.job],
    L = [];
  L.push(`HAND ${h.id}   ${h.as}, ${h.job}${h.plain ? ", plain" : h.tone.length ? ", " + h.tone.join(" and ") : ""}`);
  // What they did not want counts for good. Of what they liked, the latest tell enough, and the rest is named.
  const all = ledger.heard().reverse(),
    newest = (which, n) => all.filter(e => (e.verdict === "liked") === which).slice(0, n),
    heard = new Set([...newest(false, 40), ...newest(true, 12)]),
    older = all.length - heard.size,
    words = heard.size
      ? `\nWHAT THIS PERSON HAS SAID about earlier work. It outranks everything in the hand:\n${all.filter(e => heard.has(e)).map(e => `- ${e.verdict}: “${e.words}”${e.about ? ` (${e.about})` : ""}`).join("\n")}${older ? `\n  ${older} older ones are in ${join(ledger.home(), "taste.jsonl")}` : ""}`
      : null;
  if (h.plain) { // quick on purpose: how to set it and how to save it
    // A companion may have been given a brand of its own.
    const first = h.series && h.series !== h.id ? ledger.readHand(h.series) : null,
      mate = first?.brand === h.brand ? `, as in hand ${h.series}` : "",
      setting = "no ornament, and no title if they said so. All the quality is in the setting: lines of 60 to 70 characters, line height 1.45 to 1.55, clear space between items and twice as much between groups, hanging numbers, questions told apart from answers by weight or indent alone. Break no line by hand.";
    L.push(
      h.brand
        ? `\nTHE BRAND fixes ${h.brand}. It stays exactly as it is${mate}. Where it names no typeface, use an ordinary one.\n\nPLAIN: they asked for plain, so add nothing to what the brand fixes. Otherwise white page, black text, one typeface, no other colour, no boxes, ${setting}`
        : `\nPLAIN: they asked for plain. White page, black text, one typeface, no colour, no boxes, ${setting}`,
      ...(h.brand ? [] : [`Typeface: ${h.plainFace}.`]),
      `Read: ${F.setting}`
    );
    if (words) L.push(words);
    L.push(`\n${rules[h.as].title}`);
    for (const r of rules[h.as].plain) L.push(`- ${r}`);
    L.push(`\nNEXT: there is nothing to choose. Set it, then\n  node "${join(here, "look.mjs")}" YOUR_FILE --as ${h.as} --hand ${h.id} --request SCRATCH/request.md`);
    console.log(L.join("\n"));
    return;
  }

  L.push(`\nFORM: yours to decide. Which arrangement gets this reader through the job soonest and holds everything they asked for? It must still be plainly the thing they asked for.`);
  L.push(`People already use: ${F.forms.map(f => `${f.name} (${f.why.replace(/\.$/, "")})`).join("; ")}. Take one, join two, or do better.`);
  L.push(`Read: ${F.setting}`);
  L.push(`Numbers: ${F.numbers}`, `Leave out: ${F.leave}`, `It works if: ${F.test}`);
  if (h.brand)
    L.push(`\nTHE BRAND fixes ${h.brand}. It stays exactly as it is; the system you take lends only layout, lines, pictures and its move.`);
  L.push(
    h.series && h.systems.length === 1
      ? `\nSYSTEM: the same as hand ${h.series}, so the two pieces are plainly a pair.`
      : `\nSYSTEM: six working design systems by people who got it right. Each is a way of drawing and setting words: a line, a light, inks, letters, a page. What it was first used to draw stays behind. You will propose three designs, each led by a different picture made of this content. For each picture take the system whose way of drawing shows it best and whose page can carry all the rest.`
  );
  if (h.systems.some(id => existsSync(sample(id))))
    L.push(`Pictures of them are in ${samples}/ (each shows its system carrying some other subject). Open the ones you lean towards before you choose.`);
  h.systems.forEach((id, i) => L.push(brief(systems.find(s => s.id === id), "ABCDEF"[i])));
  if (words) L.push(words);
  if (built.length)
    L.push(`\nALREADY MADE, do not echo: ${built.slice(0, 6).map(e => [e.name, e.systemName, e.ground && `${e.ground} ground`, e.display].filter(Boolean).join(", ")).join("; ")}`);
  const me = `node "${join(here, "deal.mjs")}"`;
  L.push(
    `\nNEXT: ${h.as === "page" ? `read ${join(here, "../references/live.md")}, then ` : ""}write three proposals in SCRATCH/proposals.md, ${h.systems.length > 1 ? "each in a system of its own, under a heading with its letter (## B)" : "three different pictures in this one system, each under the heading ## A"}. Then\n  ${me} pick ${h.id} SCRATCH/proposals.md`
  );
  if (h.systems.length > 1 && (h.swaps || []).length < 2)
    L.push(`or, when fewer than three of these could draw this content, deal six others\n  ${me} swap ${h.id} "why these will not do"`);
  console.log(L.join("\n"));
}

// The one system that was taken, in full, with the rules for its medium.
function printTaken(h) {
  const s = systems.find(x => x.id === h.system),
    spent = new Set(
      others(h)
        .slice(0, 8)
        .flatMap(e => [e.display, e.text])
        .filter(Boolean)
        .map(x => x.toLowerCase())
    ),
    L = [];
  L.push(`HAND ${h.id}   ${h.as}, ${h.job}`, `\nTHE DESIGN:\n${h.proposal || h.form}`);
  L.push(
    h.brand
      ? `\nSYSTEM: the brand fixes ${h.brand}. Keep that exactly. From the system below take only layout, lines, pictures and the move.`
      : h.series && h.series !== h.id
        ? `\nSYSTEM: the same as hand ${h.series}. Same letters, colours and lines; the layout follows the form.`
        : `\nSYSTEM: use it whole, because its proportions, letters, colour shares and lines belong together. It is a way of drawing and setting words, not a subject: with its line, its shading and its inks you draw what is in this content and nothing else. (A ski map lends its painted light and its thick coloured line, never a mountain.) The picture gets its room first; the words stand in the order this reader needs them, in columns that share their edges. Each level of the words is loud enough to find at arm’s length: where the system is quieter than the rules below ask for, raise it by size first, then weight, then its strong colour. Each colour takes on a meaning from this content and keeps it all the way through. The large face is for the title, the headings and a few big figures; everything else, however short, is set in a face made for reading: where the text face below is handwriting, condensed or decorative, take the plain one nearest to it. The sizes in the rules below outrank the system’s own. Whatever would only be a code or an ornament here stays behind, with the period costume.`,
    full(s, h.as, spent)
  );

  L.push(`\n${rules[h.as].title}`);
  for (const r of rules[h.as].list) L.push(`- ${r}`);
  L.push(`\nNEXT: write the plan, build it to a finished standard, then\n  node "${join(here, "look.mjs")}" YOUR_FILE --as ${h.as} --hand ${h.id} --against SCRATCH/ordinary/FILE${h.as === "app" ? ` --state "WHAT COMES UP" "SELECTOR OF WHAT TO PRESS"` : ""}`);
  console.log(L.join("\n"));
}

// ---------- commands ----------
const [command, id, ...more] = rest;
if (command === "show") {
  const h = recall(id);
  if (h.system && h.form) printTaken(h);
  else print(h);
  process.exit(0);
}

if (command === "past") {
  const look = [id, ...more].filter(Boolean).join(" ").toLowerCase(),
    all = ledger.read().reverse().filter(e => e.hand && ledger.readHand(e.hand)),
    some = all.filter(e => [e.name, e.file, e.systemName].some(s => s?.toLowerCase().includes(look))),
    older = some.length - 30;
  console.log(
    some.length
      ? some.slice(0, 30).map(e => `${e.hand}  ${[e.when, e.name, e.kind, e.systemName, e.file].filter(Boolean).join(", ")}`).join("\n") + (older > 0 ? `\n${older} older ones are not shown. Put a word of the name after past to find one.` : "")
      : `There is nothing${look && all.length ? ` called “${look}”. Without a word it lists all ${all.length}` : " in the record yet"}.`
  );
  process.exit(0);
}

if (command === "said") {
  const words = more.join(" ").trim();
  if (!/^(liked|disliked)$/.test(id || "") || !words)
    stop('say liked or disliked, then the person’s own words in quotes');
  if (words.length > 2000) stop(`that is ${words.length} characters. Give the sentences that matter, word for word, in at most 2000.`);
  const h = opt.hand ? recall(opt.hand) : null,
    made = h && ledger.read().find(e => e.hand === h.id);
  try {
    ledger.hear({
      verdict: id,
      words,
      about: h ? [h.about, h.as].filter(Boolean).join(", ") : opt.about || null,
      hand: h?.id || null,
      system: h?.system || null,
      form: h?.form || made?.form || null
    });
  } catch (e) {
    stop(`could not save that: ${e.message}`);
  }

  console.log(
    id === "liked"
      ? "Noted. It will be shown with every later hand. The look itself still rests, so the next piece is its own."
      : `Noted.${h?.system ? " That system will not be dealt again." : ""} For another try, deal a new hand; do not recolour the old one.`,
    h ? "" : `It names no hand, so its look can still come back. If this was about a finished piece, find its hand with\n  node "${join(here, "deal.mjs")}" past\nand say it again with --hand.`
  );
  process.exit(0);
}

// ---------- what the two readers of a comparison answered ----------
const POINTS = ["first look", "easier", "beautiful", "made for this", "send"],
  [FIRST, SOONER, BEAUTY, MADE, SEND] = POINTS.keys();

// The answers in what a reader said, 1 or 2 for each point, from the last line that has them. A tie is no answer.
function answers(text) {
  const last = text.slice(Math.max(0, text.toUpperCase().lastIndexOf(POINTS[0].toUpperCase())));
  return POINTS.map(p => +(new RegExp(`${p}\\W*([12])(?!\\s*(?:/|=|or|and)\\s*[12])`, "i").exec(last)?.[1] || 0));
}

if (command === "verdict") {
  const h = recall(id),
    known = h.readers || {},
    names = Object.keys(known), // noted two by two, one pair for every look
    latest = names.slice(-2);
  if (!latest.length) stop("no reader has been asked about this hand. Run look.mjs with --hand and --against first.");
  const said = more.map(answers),
    how = `Give the last line of each of the two readers, in quotes, as they wrote it:\nnode deal.mjs verdict ${h.id} "FIRST LOOK n, EASIER n, BEAUTIFUL n, MADE FOR THIS n, SEND n, CODE" "FIRST LOOK n, …"`;
  if (said.length !== 2) stop(`there are two readers. ${how}`);
  for (const [i, a] of said.entries())
    if (a.includes(0)) stop(`“${more[i].trim().slice(-160)}” does not say 1 or 2 for ${POINTS.filter((_, n) => !a[n]).join(", ").toUpperCase()}. When it is a tie, ask that reader to decide. ${how}`);

  // Which piece was ours depends on the reader. Readers finish in any order, so a line without its code is never guessed at.
  const who = `The reader of reader-1.md has the code ${latest[0]}, the reader of reader-2.md has ${latest[1]}.`,
    codes = more.map(l => {
      const all = [...new Set((l.toUpperCase().match(/\b[A-Z]\d[A-Z]\b/g) || []))],
        mine = all.filter(c => known[c]);
      if (mine.length === 1) return mine[0];
      stop(`${mine.length ? `“${l.trim()}” has two codes` : all.length ? `no reader of this hand has the code ${all.join(" or ")}` : `“${l.trim()}” has no code`}. ${who} Put the right one at the end of each line.`);
    }),
    pair = c => names.indexOf(c) >> 1,
    before = h.rounds || [],
    same = before.findIndex(r => r.readers?.some(c => codes.includes(c)));
  if (codes[0] === codes[1]) stop(`both lines come from the same reader (${codes[0]}).`);
  if (same >= 0 && same < before.length - 1) stop(`those are the answers of round ${same + 1}. The last two readers were ${latest.join(" and ")}.`);
  if (pair(codes[0]) !== pair(codes[1])) stop(`${codes.join(" and ")} did not read the same version. The last two readers were ${latest.join(" and ")}.`);

  const yours = codes.map(c => known[c].yours),
    got = said.map((a, i) => a.map(n => n === yours[i])),
    sooner = got.filter(g => g[SOONER]).length,
    earlier = same < 0 ? before : before.slice(0, same), // the same two again, to put a slip right, are no new round
    // Tried on 34 pairs that blind judges had decided, this let through 11 pieces, and the judges had sent every one of them.
    // Without the first look it is 18, and they had sent 16. So the first look alone is worth one round and no more.
    won = got.every(g => g[BEAUTY] && g[SEND]) && sooner > 0 && (!!earlier.length || got.some(g => g[FIRST])),
    now = { readers: codes, got, won },
    // In testing, no polish ever turned round a piece that neither reader found made for the request, or that nobody wanted
    // to send twice running. A new idea did. It is asked for once: the second idea is the last.
    first = !earlier.length,
    nobody = (r, n) => r.got.every(g => !g[n]),
    dropped = !won && earlier.length < 2 && !earlier.some(r => r.dropped) && nobody(now, SEND) && (first ? nobody(now, MADE) : nobody(earlier[0], SEND)),
    rounds = [...earlier, dropped ? { ...now, dropped } : now],
    limit = ledger.roundsFor(rounds),
    wins = r => r.got.flat().filter(Boolean).length,
    best = rounds.reduce((a, r, i) => (wins(r) >= wins(rounds[a]) ? i : a), 0),
    lost = g => POINTS.filter((_, n) => !g[n]).join(", "),
    each = got.map((g, i) => `  ${codes[i]} had yours as piece ${yours[i]}: ${lost(g) ? `lost on ${lost(g)}` : "won everything"}`);
  keep({ ...h, rounds });

  // Only what is used on a screen can grow by a part without anything else getting fuller.
  const screens = h.as === "page" || h.as === "app",
    tidy = `Correct what they named, wherever that only makes the same design clearer, and anything wrong in the content. What they found missing goes in too${screens ? ", on a screen of its own if it would crowd what is there" : ", if it crowds nothing"}.`;
  // Without this, 18 of 41 messages in the tests called these readers people or testers.
  const called = " If your message mentions these readers, call them what they are: other Claudes that had not seen the piece, never people or testers.";
  if (won)
    console.log(`WON\n${each.join("\n")}\n\nBoth would send yours and find it the more beautiful, and ${sooner === 2 ? "both were" : "one was"} done sooner with it. No more readers. ${tidy} Look once more: that shows whether anything broke, and has what you put in checked. Then hand it over.${called}`);
  else if (rounds.length >= limit) {
    const top = rounds[best],
      missed = [...new Set(top.got.flatMap(g => POINTS.filter((_, n) => !g[n])))].join(", ");
    console.log(`THAT WAS THE LAST ROUND\n${each.join("\n")}\n\nThe version of round ${best + 1} did best, so hand over that one. ${tidy} It lost on: ${missed}. Say so when you hand it over.${called}${top.got.every(g => !g[SEND]) ? "\nBoth readers would still have sent the other piece. Say that too, and give the person both files, so that they can choose." : ""}`);
  } else if (dropped)
    console.log(`THE IDEA IS WRONG, not its details (round ${rounds.length} of ${limit})\n${each.join("\n")}\n\n${!wins(rounds[0]) ? "Both prefer the other piece in everything." : first ? "Neither would send it, and neither thinks it was made for this request." : "Twice running nobody would have sent it, and more polish does not change that."} Keep a copy of this version, in case the new one does worse. Then go back to step 5 with what they told you, and plan a new picture and a new page in the same system. This time the picture is the reader’s own thing, shown directly, so that nothing has to be worked out first. Then look again, with new readers.`);
  else
    console.log(`NOT YET (round ${rounds.length} of ${limit})\n${each.join("\n")}\n\nKeep a copy of this version, in case a later one does worse. Then change it in this order.\n1. OUT: take out what they never needed, what says something again, and what crowds the things they came for. What they found missing takes the place of something that went${screens ? ", or gets a screen of its own" : ""}. When you are done there is clearly less ${screens ? "on each screen" : "in the piece"} than before.\n2. TOGETHER: bring together what they had to collect. Where they were done sooner with the other piece, take over how it arranges that part: what stands beside what, and in which order. Its picture and its look stay its own.\n3. BETTER: then enlarge, redraw and reletter, in this design’s own way of drawing. An idea that had to be worked out first is replaced by the reader’s own thing, shown directly.\nThen look again, with new readers.`);
  process.exit(0);
}

// Three designs in one file, each under a heading that holds the letter of its system. Any other heading as large as those
// ends the design above it.
function readProposals(text) {
  const HEAD = /^#{1,2}\s*(?:(?:proposal|system)\s+)?\**([A-Z])\**(?:\s*[.:,)|–—-]\s*(.*)|\s+(?=[^a-z\s])(.*)|\s*)$/i,
    out = [];
  for (const line of text.split(/\r?\n/)) {
    const m = HEAD.exec(line.trim());
    if (m) {
      const title = (m[2] || m[3] || "").replace(/^\**|[\s*.]*$/g, "");
      out.push({ letter: m[1].toUpperCase(), level: /^#+/.exec(line.trim())[0].length, lines: title ? [`${title[0].toUpperCase()}${title.slice(1)}.`] : [] });
      continue;
    }
    const [, marks, title] = /^\s*(#+)\s+(.+?)[\s#]*$/.exec(line) || [];
    if (marks?.length <= (out.at(-1)?.level ?? 0)) out.push({ title, level: marks.length, lines: [] });
    else out.at(-1)?.lines.push(line);
  }
  return {
    all: out.filter(p => p.letter).map(p => ({ letter: p.letter, text: p.lines.join("\n").trim().replace(/\n{3,}/g, "\n\n") })),
    others: out.filter(p => !p.letter).map(p => `“${p.title}”`)
  };
}

if (command === "pick") {
  const h = recall(id);
  if (h.plain) stop("a plain hand has nothing to choose. Set it as it says.");
  const file = more[0];
  if (!file) stop(`name the file with the three proposals: node deal.mjs pick ${h.id} proposals.md`);
  if (!existsSync(file)) stop(`there is no file ${file}. Write three proposals in it, each under a heading with the letter of its system (## B).`);
  const { all, others } = readProposals(readFileSync(file, "utf8")),
    last = "ABCDEF"[h.systems.length - 1];
  if (!all.length) stop(`${file} has no proposals in it. Put each under a heading with the letter of its system, such as ## B.`);
  for (const p of all) {
    if (!h.systems["ABCDEF".indexOf(p.letter)])
      stop(h.systems.length > 1 ? `this hand has the systems A to ${last}, not ${p.letter}.` : `this hand has one system, so each proposal goes under ## A, not ## ${p.letter}.`);
    if (wordsIn(p.text) < 60)
      stop(`proposal ${p.letter} is too short to choose by. Say what it is, how it looks, exactly what the reader sees first, and where every other part goes.`);
  }
  if (all.length !== 3) stop(`write three proposals; ${file} has ${all.length}.${others.length ? ` The heading ${others[0]} is not one: after ## comes only the letter, or the letter and a full stop, as in ## B. The loaf.` : ""}`);
  if (h.systems.length > 1 && new Set(all.map(p => p.letter)).size < 3)
    stop("each proposal is drawn in a system of its own. Two of these share a letter.");
  const asked = join(dirname(resolve(file)), "request.md"),
    request = existsSync(asked) && readFileSync(asked, "utf8").trim();
  if (!request)
    stop(`there is nothing in ${asked}. Save what the person asked for in it: their message word for word, without any mention of this skill, then whatever else from the conversation a stranger would need.`);

  h.proposals = shuffle(all).map(p => ({ system: h.systems["ABCDEF".indexOf(p.letter)], text: p.text }));
  h.form = h.system = h.proposal = null;
  h.request = ledger.ownWords(h.id, asked);
  keep(h);
  const brief = join(dirname(asked), `pick-${h.id}.md`); // several hands may share a folder
  writeFileSync(
    brief,
    [
      `You are an art director choosing which design gets made. What the client asked for:\n\n<request>\n${request}\n</request>${h.brand ? `\n\nIt stays in their own brand: ${h.brand}.` : ""}\n`,
      `Three proposals, in no order:\n`,
      ...h.proposals.map((p, i) => `${i + 1}. ${p.text.replace(/\n/g, "\n   ")}\n`),
      `Picture each one finished by a good studio, in this reader’s hands. For each, say in one line what it does best and what is wrong with it. Then rank them in the order you would commission them for this reader. First comes the one that gets this reader’s job done soonest, shows the main point of this content (what goes wrong for this reader, where they said so) at a glance with nothing to decode, and could only have been made from this content. ${h.as === "page" ? "It is a web page, which its visitors scroll and handle: the one to make is led by a real thing that does what it really does, in the first view, under the scroll and in the hand, so that somebody would show it to a friend. " : ""}Last come the ones you have seen many times. For the one you put first, say what must be got right, and anything in it that is false, missing, hard to read or unclear. Open no other files. Under 250 words.\n`
    ].join("\n")
  );
  if (others.length) console.log(`(Left out, because it stands under a heading of its own: ${others.join(", ")}.)\n`);
  console.log(
    [
      `Start a new subagent that has seen nothing else, with exactly this prompt:\n\n  Read ${brief} and do what it says.\n`,
      `Build the one it puts first, with what it says must be got right. With no subagents, read it yourself and rank them by the same rule.`,
      `\nNEXT: take that one by its number (1 is only an example)\n  node "${join(here, "deal.mjs")}" take ${h.id} 1`
    ].join("\n")
  );
  process.exit(0);
}

if (command === "take") {
  const h = recall(id);
  if (h.plain) stop("a plain hand has nothing to take. Set it as it says.");
  if (!h.proposals) stop(`put three proposals to a stranger first: node deal.mjs pick ${h.id} proposals.md`);
  const p = /^[123]$/.test(more[0] || "") && h.proposals[more[0] - 1];
  if (!p) stop("say 1, 2 or 3: the number of the proposal the stranger put first.");
  h.system = p.system;
  h.proposal = p.text;
  h.form = (/^[^]*?[.!?](?=\s|$)/.exec(p.text)?.[0] || p.text).replace(/\s+/g, " ").slice(0, 200); // what it is, for the record
  keep(h);
  printTaken(h);
  process.exit(0);
}

if (command === "swap") {
  const h = recall(id),
    why = more.join(" ").trim();
  if (h.plain || h.systems.length < 2) stop("there is nothing to swap in this hand.");
  if (wordsIn(why) < 3) stop("say why these will not do, in quotes and in at least three words. Taste is not a reason.");
  h.swaps = h.swaps || [];
  if (h.swaps.length >= 2)
    stop("two swaps used. Propose with these, and keep of each system only what helps the content.");
  const built = ledger.read().reverse(),
    busy = open(built).filter(x => x.id !== h.id);
  h.swaps.push(why);

  // Nothing that this hand has shown before comes back.
  h.systems = pickSystems({ as: h.as, job: h.job, tone: h.tone, built, busy, not: h.seen || h.systems }).map(s => s.id);
  h.seen = [...new Set([...(h.seen || []), ...h.systems])];
  h.form = h.system = h.proposal = h.proposals = null;
  keep(h);
  print(h);
  process.exit(0);
}

if (command) stop(`unknown command ${command}\n\n${HELP}`);

// No command: deal a new hand.
if (!JOBS.includes(opt.job)) stop(`--job must be one of: ${JOBS.join(", ")}`);
if (!MEDIA.includes(opt.as)) stop(`--as must be one of: ${MEDIA.join(", ")}`);
const said = (opt.tone || "").toLowerCase().split(/[,\s]+/).filter(Boolean),
  tone = said.filter(t => TONES.includes(t)),
  odd = said.filter(t => !TONES.includes(t));

if (odd.length)
  console.log(`(Tone “${odd.join(", ")}” is not one this knows, so it was left out. It knows: ${TONES.join(", ")}.)\n`);

const built = ledger.read().reverse(),
  busy = open(built);

const pair = opt.with ? recall(opt.with) : null,
  plain = !!(opt.plain || pair?.plain); // what goes with a plain piece is plain too

if (pair && !plain && !pair.system && pair.systems.length > 1)
  stop(`take a system for hand ${pair.id} first, so that this one can match it.`);

// A plain piece gets one typeface, and not one that was used lately. A companion to a plain piece gets the same one.
const plainFaces = load("fonts.json").plain,
  faces = rested(
    plainFaces.filter(f => opt.as !== "slides" || f.office),
    built.map(e => e.text).filter(Boolean),
    f => f.web
  ),
  same = pair?.plain && plainFaces.find(f => f.web === pair.plainWeb && (opt.as !== "slides" || f.office)),
  pf = plain ? same || faces[randomInt(faces.length)] : null;

// A companion takes the system of the piece it goes with, and the two share a series.
const shared = pair && (pair.system || pair.systems[0]);

if (pair && !pair.series) {
  pair.series = pair.id;
  keep(pair);
}

const hand = {
  id: randomBytes(3).toString("hex"),
  series: pair?.series || null,
  at: new Date().toISOString(),
  job: opt.job,
  as: opt.as,
  tone,
  about: opt.about || null,
  brand: opt.brand || pair?.brand || null,
  plain,
  plainWeb: pf?.web || null,
  plainFace:
    pf &&
    (opt.as === "slides" ? pf.office : `“${pf.web}” (css2: ${pf.spec})${opt.as === "print" ? mac(pf) : ""}`) +
      (same ? `, the same as hand ${pair.id}` : ""),
  systems:
    plain ? []
    : shared ? [shared]
    : pickSystems({ as: opt.as, job: opt.job, tone, built, busy }).map(s => s.id)
};

hand.seen = hand.systems;
const saved = ledger.saveHand(hand);
print(hand);
if (!saved)
  console.log(
    "\n(This hand could not be saved, so the commands above will not find it. Put BESPOKE_HOME=/A/FOLDER/YOU/CAN/WRITE in front of every command, this one too, and deal again.)"
  );
else if (saved !== ledger.handFile(hand.id))
  console.log(
    `\n(${ledger.home()} cannot be written, so this hand is in a temporary folder. The commands above work, but what you make will not be remembered.)`
  );
