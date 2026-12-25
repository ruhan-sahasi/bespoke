// The sheets of a printed piece: the sizes that its rules ask for, and those that the PDF really has. All in CSS pixels.
export const PX = { px: 1, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6, pt: 96 / 72, pc: 16 };
const NAMED = {
  a3: [297, 420], a4: [210, 297], a5: [148, 210], b4: [250, 353], b5: [176, 250], "jis-b4": [257, 364], "jis-b5": [182, 257],
  letter: [215.9, 279.4], legal: [215.9, 355.6], ledger: [279.4, 431.8]
};

// The usual sheets, upright and lying on their side.
export const usual = Object.values(NAMED).map(sheet => sheet.map(mm => mm * PX.mm)).flatMap(([w, h]) => [[w, h], [h, w]]);

// What every @page rule says, those with a name of their own included.
export const asked = rules =>
  [...rules.matchAll(/@page\b[^{]*\{[^}]*?\bsize\s*:\s*([^;}]+)/gi)].flatMap(([, value]) => {
    const words = value.toLowerCase().trim().split(/\s+/),
      lengths = words.flatMap(w => {
        const [, n, unit] = /^([\d.]+)(px|in|cm|mm|q|pt|pc)$/.exec(w) || [];
        return n ? [n * PX[unit]] : [];
      }),
      [w, h = w] = words.flatMap(w => NAMED[w] || []).map(mm => mm * PX.mm).concat(lengths);
    return w ? [words.includes("landscape") && h > w ? [h, w] : [w, h]] : [];
  });

// Do they give the sheets margins of their own? Then text runs on from sheet to sheet, and no block fills one to its edges.
export const margins = rules => [...rules.matchAll(/@page\b[^{]*\{([^}]*)/gi)].some(([, rule]) => /\bmargin[\w-]*\s*:[^;]*[1-9]/i.test(rule));

// One size for each sheet of the PDF, in its order.
export const sheetsOf = pdf =>
  [...pdf.toString("latin1").matchAll(/\/Type\s*\/Page\b[^]*?\/MediaBox\s*\[\s*([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)/g)]
    .map(([, ...box]) => box.map(n => n * PX.pt))
    .map(([left, foot, right, top]) => [right - left, top - foot]);

export const inMm = ([w, h]) => `${Math.round(w / PX.mm)} × ${Math.round(h / PX.mm)} mm`;
export const mm = px => `${Math.round(2 * px / PX.mm) / 2} mm`;
