import { test } from "node:test";
import assert from "node:assert/strict";
import { moreToRead, reading } from "../skills/bespoke/scripts/lib/reading.mjs";

const t = (text, x, y, size = 16, more = {}) => ({ text, chars: text.length, x, y, w: 100, h: 20, size, opacity: 1, unseen: false, ...more });

test("on a page only the first screen counts, and nothing that cannot be seen", () => {
  const r = reading(
    { texts: [t("Coffee and cake", 40, 40, 40), t("open until one · on Tuesdays", 40, 200), t("further down", 40, 1200), t("hidden words", 40, 60, 16, { unseen: true }), t("gone", 40, 60, 16, { opacity: 0 })] },
    { kind: "page", vw: 1440, vh: 900 }
  );
  assert.equal(r.words, 8); // the dot is no word
  assert.equal(r.size, 16);
});

test("sheets and slides count one by one, and letters as large as they come out", () => {
  const frames = [{ x: 0, y: 0, w: 408, h: 528 }, { x: 0, y: 560, w: 408, h: 528 }];
  const r = reading({ texts: [t("one two three four", 10, 10, 6), t("five six", 10, 580, 6)] }, { kind: "print", frames, vw: 800, vh: 900 });
  assert.equal(r.words, 3);
  assert.equal(r.size, 12); // drawn at half the width of the sheet
});

test("a text that was kept cut short counts in full", () => {
  const r = reading({ texts: [t("word ".repeat(80).trim(), 0, 0, 16, { chars: 798 })] }, { kind: "page", vw: 1440, vh: 900 });
  assert.equal(r.words, 160);
});

test("as many words as in the ordinary version are pointed out, clearly fewer are not", () => {
  const w = n => ({ words: n, size: 16 });
  assert.match(moreToRead(w(200), w(180), "in the first view").hits[0], /200 words in the first view, the ordinary version has 180/);
  assert.match(moreToRead(w(200), w(180), "in the first view").fix, /about 150/);
  assert.equal(moreToRead(w(150), w(180), "in the first view"), null);
  assert.equal(moreToRead(w(50), w(20), "in the first view"), null, "a menu or an invitation has nothing to lose");
  assert.equal(moreToRead(w(200), w(0), "in the first view"), null);
});
