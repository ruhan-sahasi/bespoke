// Remembers what has been made, so the next design can be something else. One JSON object per line.
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

export const home = () => process.env.BESPOKE_HOME || join(homedir(), ".bespoke");

const lines = name => {
  try {
    return readFileSync(join(home(), name), "utf8")
      .split("\n")
      .map(l => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .filter(e => e && typeof e === "object" && !Array.isArray(e));
  } catch {
    return [];
  }
};

const add = (name, entry) => {
  const f = join(home(), name);
  mkdirSync(home(), { recursive: true });
  appendFileSync(f, (ended(f) ? "" : "\n") + JSON.stringify(entry) + "\n");
};

// After a line that was cut off, or an edit by hand, the last line may not have ended.
const ended = f => {
  try {
    const all = readFileSync(f);
    return !all.length || all.at(-1) === 10;
  } catch {
    return true;
  }
};

// Oldest first. A later line with the same key (the hand, file or URL being made) replaces the earlier one, so
// reworking a design never counts as repeating it. Lines are only ever added, so two pieces made at once cannot
// wipe out each other's record.
export function read() {
  const m = new Map();
  for (const e of lines("ledger.jsonl"))
    if (e.key) {
      m.delete(e.key);
      m.set(e.key, e);
    }
  return [...m.values()];
}

export function save(entry) {
  try {
    add("ledger.jsonl", entry);
    const f = join(home(), "ledger.jsonl");
    if (statSync(f).size > 1_500_000)
      writeFileSync(f, read().slice(-200).map(e => JSON.stringify(e)).join("\n") + "\n");
    return true;
  } catch {
    return false;
  }
}

// Every command after the deal has to find its hand again, so a hand goes to the temporary folder when the home folder
// cannot be written. Only hands do: past designs that can still be read stay where they are.
const handFolders = () => [join(home(), "hands"), join(tmpdir(), "bespoke")];

export const handFile = (id, folder = handFolders()[0]) =>
  join(folder, String(id).replace(/[^a-z0-9]/g, "") + ".json");

const changed = f => {
  try {
    return statSync(f).mtimeMs;
  } catch {
    return 0;
  }
};

// Readers are asked three times at most. An idea dropped after the second time leaves only one, too few for a new idea.
export const roundsFor = rounds => (rounds?.[1]?.dropped ? 4 : 3);

// Says where the hand was saved, or null when it could not be. It is written beside the old one first, so that a disk that
// fills up half way leaves the old one whole.
export function saveHand(h) {
  for (const folder of handFolders()) {
    const f = handFile(h.id, folder),
      half = `${f}.${process.pid}`;
    try {
      mkdirSync(folder, { recursive: true });
      writeFileSync(half, JSON.stringify(h));
      renameSync(half, f);
      return f;
    } catch {
      try {
        rmSync(half, { force: true });
      } catch {}
    } // the next folder may do
  }
  return null;
}

// The newer copy counts, because a hand from the home folder may have been changed after that folder was closed.
// The next request is saved as request.md too, so each hand gets its own words, in a file beside it. The record only says
// where they are.
export function ownWords(id, file) {
  const from = resolve(file),
    to = join(dirname(from), `request-${id}.md`);
  if (basename(from) !== "request.md") return from;
  try {
    copyFileSync(from, to);
    return to;
  } catch {
    return from;
  }
}

export function readHand(id) {
  const copies = handFolders().map(folder => handFile(id, folder));
  for (const f of copies.sort((a, b) => changed(b) - changed(a)))
    try {
      return JSON.parse(readFileSync(f, "utf8"));
    } catch {} // missing or broken
  return null;
}

// The hands of the last day, newest first.
export function recentHands() {
  const at = new Map();
  for (const folder of handFolders()) {
    let names = [];
    try {
      names = readdirSync(folder).filter(f => f.endsWith(".json"));
    } catch {} // nothing kept there
    for (const f of names) at.set(f, Math.max(at.get(f) || 0, changed(join(folder, f))));
  }
  return [...at]
    .filter(([, t]) => Date.now() - t < 864e5)
    .sort((a, b) => b[1] - a[1])
    .map(([f]) => readHand(f.slice(0, -5)))
    .filter(Boolean);
}

// What the person said about finished work, in their words.
export const heard = () => lines("taste.jsonl").filter(e => e.words);
export const hear = entry => add("taste.jsonl", { when: new Date().toISOString().slice(0, 10), ...entry });
