// Each sign of a default look gets a page that should trip it and a near miss that should not.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { P, four, quiet, trips, view } from "./page.mjs";

// Several at a time in one Chrome.
describe("signs of a default look", { concurrency: 5 }, () => {
  trips(
    "signs: eyebrow",
    [
      `<p class="e">How it works</p><h2>Three steps to a better day</h2><p>${P}</p>`,
      ".e{font-size:12px;letter-spacing:.12em;text-transform:uppercase;margin:0}h2{margin:4px 0}"
    ],
    [`<h2>Three steps to a better day</h2><p>${P}</p><p>Opened in 1931.</p>`, ""]
  );

  trips(
    "signs: side-stripe",
    [
      `<div class="c"><b>Note</b><p>${P}</p></div><div class="c"><b>Tip</b><p>${P}</p></div>`,
      ".c{border-left:4px solid #c33;padding:10px 16px;margin:20px 0;background:#faf3f3}"
    ],
    [
      `<div class="c"><b>Note</b><p>${P}</p></div><div class="c"><b>Tip</b><p>${P}</p></div>`,
      ".c{border:1px solid #333;padding:10px 16px;margin:20px 0}"
    ]
  );

  trips(
    "signs: card-grid",
    [
      four("c"),
      ".row{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}.c{border:1px solid #ddd;border-radius:12px;padding:16px}"
    ],
    [four("c"), ".row{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}"]
  );

  trips(
    "signs: pills",
    [
      `<p>${["Fast", "Private", "Open source", "Free"].map(t => `<span class="p">${t}</span>`).join(" ")}</p>`,
      ".p{display:inline-block;border-radius:99px;background:#eee;padding:4px 12px;font-size:13px}"
    ],
    [`<p>Fast, private, open source and free.</p>`, ""]
  );

  trips(
    "signs: mono-labels",
    [
      `<p class="m">status report</p><p>${P}</p><p class="m">last updated</p><p class="m">release notes</p>`,
      ".m{font:12px Menlo,monospace}"
    ],
    [
      `<p>${P}</p><pre>const a = 1;</pre><p>Use <code>npm install</code> first.</p>`,
      "pre,code{font:13px Menlo,monospace}"
    ]
  );

  trips(
    "signs: near-black",
    [`<h1>Hello</h1><p>${P}</p><p style="color:#22dd88">Ready</p>`, "body{background:#0f1512;color:#e8efe9}"],
    [`<h1>Hello</h1><p>${P}</p>`, "body{background:#1b3fae;color:#fff}"]
  );

  // Four grounds one under another, and the darkest is the one behind the page: it covers a quarter, not everything.
  quiet(
    "a dark ground that covers a quarter of the page is not a dark page",
    "signs: near-black",
    ["#3a2113;color:#fff", "#e0a030", "#2f7f6a;color:#fff", "#b8452c;color:#fff"].map(c => `<section style="background:${c}"><h2>The river in spring</h2><p>${P}</p></section>`).join(""),
    "body{margin:0;background:#3a2113}section{height:400px;padding:40px;box-sizing:border-box}h2{font-size:60px;margin:0}"
  );

  trips(
    "signs: cream-paper",
    [
      `<h1 style="font-family:Georgia,serif;font-size:48px">Slow coffee</h1><p style="color:#b5532f">Since 1984</p><p>${P}</p>`,
      "body{background:#f4f1ea}"
    ],
    [`<h1>Slow coffee</h1><p>${P}</p>`, "body{background:#fff}"]
  );

  trips(
    "signs: gradient-text",
    [
      `<h1 class="g">Build faster</h1>`,
      ".g{background:linear-gradient(90deg,#60f,#f0a);-webkit-background-clip:text;-webkit-text-fill-color:transparent;font-size:60px}"
    ],
    [`<h1>Build faster</h1>`, "h1{color:#306;font-size:60px}"]
  );

  trips(
    "signs: gradient-wash",
    [
      `<div class="g"><h1>Hello</h1></div>`,
      ".g{height:500px;background:linear-gradient(135deg,#667eea,#764ba2);color:#fff}"
    ],
    [`<div class="g"><h1>Hello</h1></div>`, ".g{height:500px;background:#0a6b4f;color:#fff}"]
  );

  trips(
    "signs: one-word-accent",
    [`<h1>Interviews that <em>actually</em> listen</h1><p>${P}</p>`, "h1{font-size:60px}em{color:#d33}"],
    [`<h1>Interviews that actually listen</h1><p>${P}</p>`, "h1{font-size:60px}"]
  );

  // A colour that marks every time on the page has a meaning. One word picked out of a headline has none.
  const timed = (names, css = "") => [
    names.map(([a, b, c = ""]) => `<h2>${a} <b>${b}</b>${c}</h2><p>${P}</p>`).join(""),
    `h2{font-size:30px;color:#111}b{color:#f04a00}${css}`
  ];
  trips(
    "signs: one-word-accent",
    timed([["Reads", "faster"], ["Built for", "you"], ["Always", "on"], ["Never", "late"]]),
    timed([["LLM", "900 ms"], ["Expo", "about 1 s"], ["Redis", "1 ms"], ["The feed", "up to 15 s", " of waiting"]])
  );
  test("one figure picked out of a headline is still an accent", async () => {
    const v = await view(`<h1>Grow <b>10x</b> faster today</h1><p>${P}</p>`, { css: "h1{font-size:60px}b{color:#d33}" });
    assert.ok(v.signs["one-word-accent"]);
  });

  // Dates on a calendar and marks on a scale are numbers over labels too, but they are the content.
  trips(
    "signs: stat-strip",
    [
      `<div class="r">${[["412", "seats"], ["36", "crew"], ["9", "years"]].map(([a, b]) => `<div><p class="l">${b}</p><p class="n">${a}</p></div>`).join("")}</div><p>${P}</p>`,
      ".r{display:flex;gap:80px}.n{font-size:44px;margin:0}.l{font-size:14px;margin:0}"
    ],
    [
      `<div class="r">${[15, 16, 17, 18, 19, 22, 23].map(d => `<div><p class="l">Sept</p><p class="n">${d}</p></div>`).join("")}</div><p>${P}</p>`,
      ".r{display:flex;gap:80px}.n{font-size:44px;margin:0}.l{font-size:14px;margin:0}"
    ]
  );

  trips(
    "signs: eyebrow",
    [
      `<p class="e">Our weeks</p><h2>Six of training, eight with a client</h2><p>${P}</p>`,
      ".e{font-size:12px;color:#b3261e;margin:0}h2{margin:4px 0}"
    ],
    [`<p class="e">Week</p><h2>1</h2><p>${P}</p>`, ".e{font-size:12px;color:#b3261e;margin:0}h2{margin:4px 0}"]
  );

  trips(
    "signs: stat-strip",
    [
      `<div class="r">${[["40k", "users"], ["99.9%", "uptime"], ["3x", "faster"]].map(([a, b]) => `<div><p class="n">${a}</p><p class="l">${b}</p></div>`).join("")}</div><p>${P}</p>`,
      ".r{display:flex;gap:80px}.n{font-size:44px;margin:0}.l{font-size:14px;margin:0}"
    ],
    [
      `<p>It serves 40k people, was up 99.9% of last year and answers three times faster than before.</p><p>${P}</p>`,
      ""
    ]
  );

  trips(
    "signs: index-numerals",
    [["01", "02", "03"].map(x => `<p class="i">${x}</p><h3>Step</h3><p>${P}</p>`).join(""), ".i{font-size:13px}"],
    [`<ol><li>${P}</li><li>${P}</li><li>${P}</li></ol>`, ""]
  );

  // A page that moves its words one by one has each in an element of its own.
  quiet(
    "the word I is not a numeral",
    "signs: index-numerals",
    `<h1>How it went</h1><p>${"I tested the checkout myself, and I showed her, and I said that I was worried".split(" ").map(w => `<span>${w}</span> `).join("")}</p><p>${P}</p>`,
    "span{display:inline-block}"
  );

  trips(
    "signs: dot-strings",
    [`<p>2019 · Saratoga</p><p>5 min read · Design</p><p>${P}</p>`, ""],
    [`<p>Founded in Saratoga in 2019.</p><p>${P}</p>`, ""]
  );

  trips(
    "signs: emoji",
    [`<h3>🚀 Fast</h3><p>${P}</p><h3>🔒 Private</h3><p>${P}</p>`, ""],
    [`<h3>Fast</h3><p>${P}</p><h3>✓ Private</h3><p>${P}</p>`, ""]
  );

  trips(
    "signs: worn-face",
    [`<h1>Hello</h1><p>${P}</p>`, "body{font-family:Inter,sans-serif}"],
    [`<h1>Hello</h1><p>${P}</p>`, "body{font-family:Georgia,serif}"]
  );

  trips(
    "signs: stock-opening",
    [
      `<div class="h"><span class="e">New in 2026</span><h1>Grow without limits</h1><p class="s">${P}</p><button>Get started</button> <button>Learn more</button></div>`,
      ".h{text-align:center;padding-top:80px}.e{font-size:12px;text-transform:uppercase;letter-spacing:.1em;display:block}h1{font-size:72px;margin:8px 0}.s{color:#888;max-width:600px;margin:0 auto 24px}button{padding:12px 20px;background:#111;color:#fff;border:0;border-radius:8px}"
    ],
    [
      `<h1>Tonight at the Rialto</h1><table><tr><td>6.15</td><td>The Third Man</td></tr><tr><td>9.00</td><td>Playtime</td></tr></table>`,
      "h1{font-size:72px}td{padding:8px 20px;border-bottom:1px solid #000}"
    ]
  );

  trips(
    "signs: pastel-coding",
    [
      `<div class="a">Alpha section text</div><div class="b">Beta section text</div><div class="c">Gamma section text</div><div class="d">Delta section text</div>`,
      "div{padding:20px;margin:10px}.a{background:#fde8e8}.b{background:#e8f0fd}.c{background:#e8fdec}.d{background:#fdf9e0}"
    ],
    [
      `<div class="a">Alpha section text</div><div class="b">Beta section text</div>`,
      "div{padding:20px;margin:10px}.a{background:#fff0a8}.b{background:#fff0a8}"
    ]
  );

  trips(
    "signs: poster-copy",
    [`<h1>Built for people, not for metrics</h1><p>${P}</p>`, ""],
    [`<h1>Reading room opening hours</h1><p>${P}</p>`, ""]
  );

  trips(
    "signs: glass",
    [
      `<div class="g"><h2>Panel</h2><p>${P}</p></div>`,
      "body{background:#79a}.g{backdrop-filter:blur(12px);background:rgba(255,255,255,.3);padding:20px}"
    ],
    [`<div class="g"><h2>Panel</h2><p>${P}</p></div>`, "body{background:#79a}.g{background:#fff;padding:20px}"]
  );

  trips(
    "signs: one-voice",
    [
      `<h1>Values from filings</h1><p>${P}</p>`,
      "body{font-family:Arial,sans-serif}h1{font-size:52px;font-weight:800;letter-spacing:-.03em}"
    ],
    [`<h1>Values from filings</h1><p>${P}</p>`, "body{font-family:Arial,sans-serif}h1{font:400 52px Georgia,serif}"]
  );

  quiet(
    "a headline in the text face at its normal spacing was not tightened",
    "signs: one-voice",
    `<h1>Values from filings</h1><p>${P}</p>`,
    "body{font-family:Arial,sans-serif}h1{font-size:52px;font-weight:700;letter-spacing:-.005em}"
  );

  const boxes = `<h1>Sunday</h1>${`<div class="b"><p>${P}</p></div>`.repeat(3)}`,
    box = shadow => `.b{width:300px;margin:24px 0;background:#fff;box-shadow:${shadow}}`;
  trips("signs: soft-shadow", [boxes, box("0 2px 10px rgba(0,0,0,.1)")], [boxes, box("0 0 0 1.5px rgba(0,0,0,.1)")]);
  quiet("a rim inside a box is not a shadow", "signs: soft-shadow", boxes, box("inset 0 0 0 6px rgba(0,0,0,.12)"));
  quiet(
    "a system with one typeface speaks in one voice on purpose",
    "signs: one-voice",
    `<h1>Values from filings</h1><p>${P}</p>`,
    "body{font-family:Arial,sans-serif}h1{font-size:52px;font-weight:800;letter-spacing:-.03em}",
    { voices: 1 }
  );

  trips(
    "signs: number-tiles",
    [
      ["31", "225", "18", "97"].map(n => `<div><p class="n">$${n}</p><p class="l">a share</p></div>`).join("") +
        `<p>${P}</p>`,
      ".n{font-size:30px;margin:20px 0 0}.l{font-size:13px;margin:0}"
    ],
    [
      `<p class="n">$225</p><p class="l">a share, at the close</p><p>${P}</p>`,
      ".n{font-size:30px;margin:0}.l{font-size:13px;margin:0}"
    ]
  );

  trips(
    "signs: arrows",
    [
      `<p>${P}</p><p><a href="#a">Read the report <svg width="16" height="16" viewBox="0 0 16 16"><path d="M2 8h12M9 3l5 5-5 5" stroke="#000" fill="none"/></svg></a></p><p><a class="q" href="#b">See the prices</a></p><p><a href="#c">Ask a question →</a></p>`,
      ".q::after{content:' →'}"
    ],
    [
      `<p>${P}</p><p><a href="#a">Read the report</a></p><p><a href="#b">See the prices</a></p><p><button>Close <svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7"/><path d="M2 2l12 12M14 2L2 14"/></svg></button></p>`,
      ""
    ]
  );

  trips(
    "signs: no-face",
    [`<h1>Bus times</h1><p>${P}</p>`, "body{font-family:system-ui,sans-serif}h1{font-size:60px}"],
    [`<h1>Bus times</h1><p>${P}</p>`, "body{font-family:Georgia,serif}h1{font-size:60px}"]
  );

  trips(
    "signs: flat-field",
    [
      `<div class="f"><h1>Bins that sort themselves</h1></div><p>${P}</p>`,
      "body{margin:0}.f{background:#1f7a4d;color:#fff;height:760px;padding:60px}h1{font:800 88px 'Avenir Next',sans-serif}"
    ],
    [
      `<div class="f"><h1>Bins that sort themselves</h1></div><p>${P}</p>`,
      "body{margin:0}.f{background:#1f7a4d;color:#fff;height:300px;padding:60px}h1{font:800 88px 'Avenir Next',sans-serif}"
    ]
  );

  trips(
    "signs: toy-scene",
    [
      `<svg width="1000" height="620" viewBox="0 0 100 62"><rect width="100" height="62" fill="#8cf"/><circle cx="80" cy="12" r="7" fill="#fd3"/><rect x="10" y="30" width="20" height="25" fill="#e53"/><rect x="34" y="22" width="16" height="33" fill="#35c"/><rect x="60" y="36" width="22" height="19" fill="#393"/><circle cx="20" cy="56" r="4" fill="#222"/><circle cx="44" cy="58" r="5" fill="#222"/><rect y="59" width="100" height="3" fill="#555"/></svg>`,
      ""
    ],
    [
      `<svg width="1000" height="620" viewBox="0 0 100 62">${[30, 44, 12, 51, 22, 38, 47, 9].map((v, i) => `<rect x="${i * 12 + 2}" y="${60 - v}" width="8" height="${v}" fill="${["#246", "#c52", "#7a3"][i % 3]}"/>`).join("")}<path d="M0 60H100" stroke="#000"/></svg>`,
      ""
    ]
  );

  // Icons beside rows of text, against one drawing that leads, and against a field of marks that are counted.
  const drawn = (w, h) => `<svg width="${w}" height="${h}" viewBox="0 0 10 10" preserveAspectRatio="none"><path d="M1 9L5 1L9 9Z"/><path d="M2 5H8"/><path d="M5 1V9"/></svg>`,
    rows = (n, w) => Array.from({ length: n }, (_, i) => `<p>${drawn(w, w)} Step ${i + 1} of the errand, in a few words.</p>`).join("");
  trips("signs: small-pictures", [`<h1>Sunday</h1>${rows(6, 80)}`, ""], [`<h1>Sunday</h1>${drawn(1100, 420)}${rows(6, 80)}`, ""]);
  quiet("a field of small marks is one picture", "signs: small-pictures", `<h1>Forty questions</h1>${drawn(60, 60).repeat(40)}`);

  trips(
    "signs: card-in-card",
    [
      `<div class="o"><h2>Orders</h2><div class="i"><h3>Today</h3><p>Twelve boxes went out before noon today.</p></div><div class="i"><h3>Tomorrow</h3><p>Nine boxes are packed and wait by the door.</p></div></div>`,
      ".o{background:#f3f3f3;border-radius:16px;padding:24px}.i{background:#fff;border-radius:12px;padding:16px;margin:12px 0}"
    ],
    [
      `<div class="o"><h2>Orders</h2><div class="i"><h3>Today</h3><p>Twelve boxes went out before noon today.</p></div></div>`,
      ".o{background:#f3f3f3;border-radius:16px;padding:24px}.i{padding:16px 0}"
    ]
  );

  trips(
    "signs: stock-words",
    [
      `<h1>Supercharge your mornings</h1><p>Trusted by 10,000+ teams</p><p><a href="#a">Learn more</a></p>`,
      ""
    ],
    [`<h1>Bread from six in the morning</h1><p>${P}</p><p><a href="#a">Today’s loaves and prices</a></p>`, ""]
  );

  trips(
    "signs: cool-paper",
    [
      `<h1>Ferry fares</h1><p>${P}</p><p class="s">Ticket</p>`,
      "body{background:#eef3f6}h1{font:700 60px Georgia,serif;color:#12304a}.s{background:#f2b434;width:500px;height:200px}"
    ],
    [
      `<h1>Ferry fares</h1><p>${P}</p><p class="s">Ticket</p>`,
      "body{background:#fff}h1{font:700 60px Georgia,serif;color:#12304a}.s{background:#f2b434;width:500px;height:200px}"
    ]
  );

  trips(
    "signs: text-left-picture-right",
    [
      `<div class="r"><h1>Sharper knives by Friday</h1><img alt="" width="560" height="520" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='560' height='520'%3E%3Cpath d='M0 0h560v520H0z' fill='%23777'/%3E%3C/svg%3E"></div><p>${P}</p>`,
      ".r{display:grid;grid-template-columns:1fr 1fr;gap:60px}h1{font-size:70px}"
    ],
    [
      `<img alt="" width="1300" height="520" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1300' height='520'%3E%3Cpath d='M0 0h1300v520H0z' fill='%23777'/%3E%3C/svg%3E"><h1>Sharper knives by Friday</h1><p>${P}</p>`,
      "h1{font-size:70px}"
    ]
  );

  // Mathematics and pages that repeat a layout look like some of these signs and are not.
  const page = i =>
    `<div class="page"><h2>Topic ${i}</h2><p>${P}</p><div class="b"><p>One worked example, set apart on this page.</p></div></div>`;
  const PAGE = ".page{height:1000px;padding:40px}.b{background:#0b7a5e;color:#fff;width:500px;height:150px;border-radius:8px}";
  quiet("one panel on each page is not a grid", "signs: card-grid", [1, 2, 3, 4].map(page).join(""), PAGE, {
    kind: "print",
    u: 96 / 72
  });
  quiet(
    "products of numbers are not facts strung together",
    "signs: dot-strings",
    `<p>3 medals, 10 runners: 10 · 9 · 8 = 720</p><p>n · (n − 1) ways</p><p>2 · 3 = 6</p><p>k · 4 and m · n</p><p>a · b</p>`
  );
  quiet(
    "a small page number beside a title is not an accent",
    "signs: one-word-accent",
    `<h1>Induction <i>1 of 4</i></h1><p>${P}</p>`,
    "h1{font-size:60px}i{font-size:18px}"
  );
  quiet(
    "a few ruled rows on each of several pages are not a newspaper",
    "signs: broadsheet",
    [1, 2, 3, 4]
      .map(i => `<div class="page"><h1>Topic ${i}</h1>${`<div class="r"><p>Independent events multiply.</p></div>`.repeat(4)}</div>`)
      .join(""),
    ".page{height:1000px;padding:40px}h1{font-size:60px}.r{border-bottom:1px solid #222;width:900px}",
    { kind: "print", u: 96 / 72 }
  );
  quiet("letter pairs are not a placeholder", "craft: placeholder", `<p>EE EF EG XX</p><p>${P}</p><p>Size XXL</p>`);

  // How much of a page something covers does not depend on how many pages there are.
  const deck = (n, css) => [
    Array.from({ length: n }, (_, i) => `<div class="page"><h2>Topic ${i + 1}</h2><p>${P}</p></div>`).join(""),
    `body{margin:0}.page{height:810px;padding:0 40px;overflow:hidden;${css}}`
  ];
  trips(
    "signs: grid-texture",
    deck(12, "background:radial-gradient(#999 1px,#fff 1px) 0 0/20px 20px"),
    deck(12, "background:#fff"),
    { kind: "slides", u: 1.5 }
  );
  trips(
    "signs: gradient-wash",
    deck(28, "background:linear-gradient(135deg,#667eea,#764ba2);color:#fff"),
    deck(28, "background:#0a6b4f;color:#fff"),
    { kind: "slides", u: 1.5 }
  );

  // A stripe runs down the edge of its box. Marks on a scale and rules between columns do not.
  const scale = `<p>${P}</p><div class="s">Minutes${[20, 70, 120, 170, 220].map(x => `<i style="left:${x}px"></i>`).join("")}</div>`;
  for (const height of [60, 120])
    quiet(
      `marks along a scale ${height}px tall are not stripes`,
      "signs: side-stripe",
      scale,
      `.s{position:relative;width:400px;height:${height}px;background:#fd3}i{position:absolute;bottom:0;width:3px;height:40px;background:#111}`
    );
  const columns = `<div class="r"><div>${P}</div><div>${P}</div><div>${P}</div></div>`;
  trips(
    "signs: side-stripe",
    [columns, ".r{display:flex;gap:20px}.r>div{flex:1;padding-left:16px;border-left:3px solid #888}"],
    [columns, ".r{display:flex;gap:20px}.r>div{flex:1}.r>div+div{padding-left:16px;border-left:2px solid #111}"]
  );
  trips(
    "signs: side-stripe",
    [
      `<div class="c"><i></i><p>${P}</p></div><div class="c"><i></i><p>${P}</p></div>`,
      ".c{display:flex;gap:14px;padding:16px;background:#f3f3f3;margin:20px 0}i{width:4px;background:#c33}"
    ],
    [
      `<div class="c"><i></i><p>${P}</p></div><div class="c"><i></i><p>${P}</p></div>`,
      ".c{display:flex;gap:14px;padding:16px;background:#f3f3f3;margin:20px 0}i{width:4px;height:22px;background:#c33;margin-left:200px}"
    ]
  );

  test("a flat disc is not a blurred glow, whatever its colour", async () => {
    const sun = async stops =>
      (await view(`<div class="g"></div><p>${P}</p>`, { css: `.g{width:500px;height:500px;background:radial-gradient(circle,${stops})}` })).signs["gradient-wash"];
    for (const c of ["#fc0", "#fc1"]) assert.equal((await sun(`${c} 0 60%,#fff 60%`)).points, 0.5, c);
    for (const c of ["rgba(255,204,0,0)", "transparent"]) assert.equal((await sun(`#fc0,${c}`)).points, 2, c);
  });

  // A face this design was told to use was chosen, however often it turns up elsewhere.
  test("a dealt face is neither worn nor missing", async () => {
    const page = `<h1>Bus times</h1><p>${P}</p>`,
      worn = "h1{font:400 60px 'Playfair Display',serif}body{font-family:Inter,sans-serif}",
      plain = "h1{font:400 60px 'Helvetica Neue',sans-serif}";
    const [both, one, neither, chosen] = await Promise.all([
      view(page, { css: worn }),
      view(page, { css: worn, dealt: ["inter"] }),
      view(page, { css: worn, dealt: ["inter", "playfair display"] }),
      view(page, { css: plain, dealt: ["helvetica neue"] })
    ]);
    assert.equal(both.signs["worn-face"].count, 2);
    assert.deepEqual(one.signs["worn-face"]?.hits, ["Playfair Display"]);
    assert.ok(!neither.signs["worn-face"] && !neither.signs["no-face"]);
    assert.ok(!chosen.signs["no-face"]);
  });

  // A second face may have few letters and still have a job of its own.
  const VOICE = "body{font-family:Arial,sans-serif}h1{font-size:52px;font-weight:800;letter-spacing:-.03em}h2{font-size:26px}",
    long = `<p>${P} ${P} ${P}</p>`.repeat(4);
  trips(
    "signs: one-voice",
    [`<h1>Values from filings</h1>${long}<button>Go</button>`, VOICE + "button{font:14px Verdana,sans-serif}"],
    [`<h1>Values from filings</h1>${long}<p class="n">412</p>`, VOICE + ".n{font:40px Georgia,serif}"]
  );
  quiet(
    "a large figure inside a sentence can be the second voice",
    "signs: one-voice",
    `<h1>Values from filings</h1>${long}<p><b>412</b> readers came on the first day.</p>`,
    VOICE + "b{font:40px Georgia,serif}"
  );
  quiet(
    "short captions in a face of their own are the second voice",
    "signs: one-voice",
    `<h1>Values from filings</h1>${long}<h6>In June</h6><h6>In July</h6><h6>In August</h6>`,
    VOICE + "h6{font:italic 14px Georgia,serif}"
  );
});
