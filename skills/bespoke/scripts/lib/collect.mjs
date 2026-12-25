// Runs inside the page and measures what is really drawn. It reports; it never judges (see judge.mjs).
async function collect({ root: rootSelector = null, limit = 6000, rules: sheet = "", unseen = 0, press = "", what = "" } = {}) {
  const root = rootSelector ? document.querySelector(rootSelector) : document.body;
  if (!root) return null;
  const sx = scrollX,
    sy = scrollY;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const seen = new Map();

  // Any CSS colour (rgb, oklch, color-mix…) to [r, g, b, a] by painting it.
  const rgba = c => {
    if (seen.has(c)) return seen.get(c);
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "#000";
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data,
      v = [d[0], d[1], d[2], +(d[3] / 255).toFixed(3)];
    seen.set(c, v);
    return v;
  };

  const over = (top, under) => {
    const a = top[3];
    return [0, 1, 2].map(i => Math.round(top[i] * a + under[i] * (1 - a))).concat(1);
  };

  const inlineish = /^(inline|contents|ruby)$/;
  const styles = new WeakMap();

  const css = el => {
    let s = styles.get(el);
    if (!s) styles.set(el, s = getComputedStyle(el));
    return s;
  };

  // The back of a flip card, while the front is showing.
  const away = el => {
    if (css(el).backfaceVisibility !== "hidden") return false;
    let m = new DOMMatrix();
    for (let p = el; p && (p === el || css(p).transformStyle === "preserve-3d"); p = p.parentElement) {
      const { rotate, transform } = css(p),
        axis = rotate.split(" "),
        angle = axis.pop(),
        round = { "": "0,0,1", x: "1,0,0", y: "0,1,0" }[axis.join()] || axis.join(),
        turns = [rotate !== "none" && `rotate3d(${round},${angle})`, transform !== "none" && transform];
      m = new DOMMatrix(turns.filter(Boolean).join(" ")).multiply(m);
    }
    return m.inverse().m33 < 0;
  };

  // What is placed inside an element like this is held by it, wherever it was placed from.
  const anchors = s =>
    [s.transform, s.translate, s.filter, s.backdropFilter, s.perspective].some(v => v !== "none") ||
    /paint|layout|strict|content/.test(s.contain) ||
    /transform|translate|filter|perspective/.test(s.willChange);

  // The boxes that hold an element, from itself outwards. What is placed on the page from further out is not held by
  // those in between.
  const held = el => {
    const out = [];
    let placed = "";
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const s = css(p);
      if ((placed === "fixed" || (placed === "absolute" && s.position === "static")) && !anchors(s)) continue;
      placed = s.position;
      out.push(p);
    }
    return out;
  };

  // Is it in a closed panel, one taken down to no height or no width? An element that has collapsed itself hides its
  // words but not its own border (`itself`).
  const shut = (el, itself = true) =>
    held(el).some(p => {
      if (p === document.body || (p === el && !itself)) return false;
      const s = css(p);
      if (!/hidden|clip/.test(s.overflow) || inlineish.test(s.display) || !(p instanceof HTMLElement)) return false;
      const r = p.getBoundingClientRect();
      return (
        (p.clientHeight < 1 && r.height < 3 && s.overflowY !== "visible") ||
        (p.clientWidth < 1 && r.width < 3 && s.overflowX !== "visible")
      );
    });

  const shown = new WeakMap();

  const present = el => {
    if (shown.has(el)) return shown.get(el);
    let v = true;
    if (el !== document.documentElement) {
      const s = css(el);
      if (s.display === "none" || s.visibility !== "visible" || +s.opacity < 0.04) v = false;
      else if (
        /^inset\((49|5\d|[6-9]\d|100)(\.\d+)?%/.test(s.clipPath) ||
        /^rect\((0|1)px, (0|1)px, (0|1)px, (0|1)px\)$/.test(s.clip) ||
        (s.overflow === "hidden" && el.offsetWidth <= 1 && el.offsetHeight <= 1)
      ) v = false; // words kept for screen readers only
      else if (el.checkVisibility && !el.checkVisibility()) v = false; // closed <details>, content-visibility: hidden
      else if (away(el)) v = false;
      else if (el.parentElement) v = present(el.parentElement);
    }

    shown.set(el, v);
    return v;
  };

  const visible = el => present(el) && !shut(el);

  const label = el => {
    if (!el || el === document.documentElement) return "html";
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
    return el.tagName.toLowerCase() + (el.id ? `#${el.id}` : cls.length ? "." + cls.join(".") : "");
  };

  const where = el => {
    const up = el.parentElement && el.parentElement !== document.body ? label(el.parentElement) + " > " : "";
    return up + label(el);
  };

  const box = r => ({
    x: +(r.left + sx).toFixed(1),
    y: +(r.top + sy).toFixed(1),
    w: +r.width.toFixed(1),
    h: +r.height.toFixed(1)
  });

  // The colour behind something: all see-through layers, painted over the first solid one below them.
  const backdrop = el => {
    const layers = [];
    let image = null;
    for (let n = el; n; n = n.parentElement) {
      const s = css(n);
      if (!image && s.backgroundImage !== "none" && s.backgroundClip !== "text" && s.webkitBackgroundClip !== "text")
        image = s.backgroundImage.slice(0, 200);
      const c = rgba(s.backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 0.99) break;
    }

    let base = [255, 255, 255, 1];
    for (const c of layers.reverse()) base = over(c, base);
    return { color: base, image };
  };

  // Is this drawn at an angle, by itself or by anything around it?
  const turned = el => {
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const q = css(p);
      if (q.rotate && q.rotate !== "none") return true;
      if (q.transform !== "none") {
        const m = new DOMMatrix(q.transform);
        if (Math.abs(m.b) > 0.01 || Math.abs(m.c) > 0.01) return true;
      }
    }
    return false;
  };

  // The four corners of one line of words in a drawing, from the top of its small letters to the line they stand on.
  const corners = el => {
    if (!el.getBBox || el.querySelector("textPath, tspan[x], tspan[y], tspan[dy]")) return null;
    const b = el.getBBox(),
      m = el.getScreenCTM(),
      [top, foot] = [b.y + b.height * 0.25, b.y + b.height * 0.8];
    return [[b.x, top], [b.x + b.width, top], [b.x + b.width, foot], [b.x, foot]].map(([x, y]) => [
      m.a * x + m.c * y + m.e + scrollX,
      m.b * x + m.d * y + m.f + scrollY
    ]);
  };

  // The same four corners for every letter of words on a curve. The box around all of them is mostly empty.
  const curved = el => {
    if (!el.querySelector("textPath")) return null;
    const m = el.getScreenCTM(),
      tall = parseFloat(css(el.querySelector("textPath")).fontSize) * 0.6,
      said = el.textContent.replace(/\s+/g, " ").trim(),
      out = [];
    for (let i = 0; i < Math.min(el.getNumberOfChars(), 400); i++) {
      const { width, height } = el.getExtentOfChar(i);
      if (said[i] === " " || (!width && !height)) continue; // what does not fit on its curve is not drawn
      const [a, b] = [el.getStartPositionOfChar(i), el.getEndPositionOfChar(i)],
        turn = el.getRotationOfChar(i) * Math.PI / 180,
        [x, y] = [Math.sin(turn) * tall, -Math.cos(turn) * tall];
      out.push([[a.x + x, a.y + y], [b.x + x, b.y + y], [b.x, b.y], [a.x, a.y]].map(([x, y]) => [
        +(m.a * x + m.c * y + m.e + sx).toFixed(1),
        +(m.b * x + m.d * y + m.f + sy).toFixed(1)
      ]));
    }
    return out;
  };

  // How far from level its words stand, in degrees: 90 is on their side, and upside down counts as level.
  const slope = el => {
    let turn = css(el).writingMode === "horizontal-tb" ? 0 : 90;
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const q = css(p);
      if (q.rotate && q.rotate !== "none") turn += parseFloat(q.rotate) || 0;
      if (q.transform !== "none") {
        const m = new DOMMatrix(q.transform);
        turn += Math.atan2(m.b, m.a) * 180 / Math.PI;
      }
    }
    const off = ((turn % 180) + 180) % 180;
    return Math.round(Math.min(off, 180 - off));
  };

  // How much of an element is left after its own opacity and that of everything around it.
  const strength = el => {
    let o = 1;
    for (let p = el; p; p = p.parentElement) o *= +css(p).opacity;
    return o;
  };

  // The colour letters are filled with. In a drawing it can be thinned once more.
  const tint = (s, svg) => {
    const [r, g, b, a] = rgba(svg ? s.fill : s.webkitTextFillColor || s.color);
    return [r, g, b, svg ? +(a * s.fillOpacity).toFixed(3) : a];
  };

  // Letters filled with a gradient. It can also be set on something around them, and shows where they are see-through.
  const gilded = el => {
    for (let p = el; p; p = p.parentElement) {
      const s = css(p);
      if (s.backgroundClip === "text" || s.webkitBackgroundClip === "text") return p === el || tint(css(el))[3] < 0.05;
    }
    return false;
  };

  // Letters that leave no mark: no fill to speak of, and no outline, shadow or gradient that shows them all the same.
  const traceless = (el, svg) => {
    const s = css(el);
    if (svg) return (s.fill === "none" || tint(s, svg)[3] * strength(el) < 0.05) && s.stroke === "none";
    return (
      tint(s)[3] * strength(el) < 0.05 &&
      !(parseFloat(s.webkitTextStrokeWidth) > 0) &&
      s.textShadow === "none" &&
      !gilded(el)
    );
  };

  const hides = v => v === "hidden" || v === "clip",
    scrolls = v => v === "auto" || v === "scroll";

  // What stands on the body holds for the window, unless the root says something itself.
  const de = document.documentElement,
    ruler = css(de).overflowX === "visible" ? document.body : de,
    fast = hides(css(ruler).overflowX); // nobody can scroll this page sideways

  // Is this a card on a track, one of several blocks alike, side by side, with another of them wholly in the box?
  // Panels one above the other have to be as tall as the box, or a list that was cut short would pass for them. Where
  // more of them stand in the same column it is a table.
  const turns = (a, box, q, wide) => {
    const [long, from, to, top, foot] = wide
      ? ["offsetWidth", "left", "right", "top", "bottom"]
      : ["offsetHeight", "top", "bottom", "left", "right"];
    if (!a[long] || inlineish.test(css(a).display) || (!wide && a[long] < (q.bottom - q.top) * 0.9)) return false;
    const r = a.getBoundingClientRect(),
      track = a.parentElement,
      alike = (track === box ? [track] : [...track.parentElement.children])
        .flatMap(o => [...o.children])
        .filter(o => o !== a && Math.abs(o[long] - a[long]) <= a[long] * 0.04)
        .map(o => o.getBoundingClientRect()),
      level = o => o[top] < r[foot] && r[top] < o[foot];
    return (
      !alike.some(o => !level(o) && Math.abs(o[from] - r[from]) < 3) &&
      alike.some(o => level(o) && o[from] >= q[from] - 3 && o[to] <= q[to] + 3)
    );
  };

  // Something that was set outside a box as a whole, like a drawer that is closed.
  const aside = (a, q) => {
    const { position, translate, transform } = css(a),
      m = new DOMMatrix(transform === "none" ? "" : transform),
      r = a.getBoundingClientRect();
    return (
      (/absolute|fixed/.test(position) || translate !== "none" || Math.hypot(m.e, m.f) > 1) &&
      (r.right <= q.left + 1 || r.left >= q.right - 1 || r.bottom <= q.top + 1 || r.top >= q.bottom - 1)
    );
  };

  // What shows of some words through all the boxes around them, the first box that cuts them off, and the first that
  // has them scrolled away. What is cut off is `meant` when it only waits outside. The stage of a deck cuts nothing
  // off, because its slides are brought up one by one.
  const sight = (el, words, size) => {
    const show = { ...words },
      frame = el.closest("[data-bespoke-frame]"),
      chain = held(el),
      pinned = css(chain.at(-1)).position === "fixed",
      boxes = chain
        .filter(p => p !== ruler && (css(p).overflowX !== "visible" || css(p).overflowY !== "visible"))
        .filter(p => !(p instanceof HTMLElement && inlineish.test(css(p).display)))
        .map(p => ({ p, q: p.getBoundingClientRect(), x: css(p).overflowX, y: css(p).overflowY, by: label(p) }));
    if (!frame && (pinned || fast))
      boxes.push({
        q: { left: 0, top: 0, right: de.clientWidth, bottom: innerHeight },
        x: "hidden",
        y: pinned ? "hidden" : "visible",
        by: "the edge of the window"
      });
    let clip = null,
      cutter = null,
      scroller = null,
      offstage = null;
    for (const { p, q, x, y, by } of boxes) {
      const dx = x === "visible" ? 0 : Math.max(q.left - show.l, show.r - q.right, 0),
        dy = y === "visible" ? 0 : Math.max(q.top - show.t, show.b - q.bottom, 0),
        low = hides(y) && dy > Math.max(4, size * 0.3);
      if (dx) [show.l, show.r] = [Math.max(show.l, q.left), Math.min(show.r, q.right)];
      if (dy) [show.t, show.b] = [Math.max(show.t, q.top), Math.min(show.b, q.bottom)];
      const thin = show.r - show.l <= 1,
        gone = thin || show.b - show.t <= 1;
      if (!clip && !scroller && (frame ? frame.contains(p) : p || !pinned)) {
        if ((hides(x) && dx > 3) || low) {
          const inner = (p ? chain.slice(0, chain.indexOf(p)) : chain).filter(a => a !== document.body),
            card = wide => !inner.some(a => /^table/.test(css(a).display)) && inner.some(a => turns(a, p, q, wide));
          clip = { by, dx: Math.round(dx), dy: Math.round(dy) };
          clip.meant = gone ? inner.some(a => aside(a, q)) || card(thin) : !low && card(true);
          cutter = p;
        } else if ((scrolls(x) && dx > 3) || (scrolls(y) && dy > 3)) scroller = by;
      } else if (gone) clip = null; // it is judged once it comes into sight
      if (gone) {
        offstage = by;
        break;
      }
    }
    const part = ["l", "t", "r", "b"].some(k => show[k] !== words[k]) && !offstage,
      { l: left, t: top, r: right, b: bottom } = show;
    return {
      cutter,
      clip,
      scroller,
      offstage,
      window: part ? box({ left, top, width: right - left, height: bottom - top }) : null
    };
  };

  const ids = new Map(),
    idOf = el => {
      if (!ids.has(el)) ids.set(el, ids.size);
      return ids.get(el);
    };

  // Words that have their place on the page and no strength to be seen there, although it was scrolled through. `unseen` is
  // how high the window of a reader is. What waits for a press, a hover, an answer or its turn is left out: it lies over
  // the page or shares its place with something else, it is shut, or something small that can be pressed belongs to it.
  const missing = async high => {
    const PRESS = "button,input,select,textarea,label,summary,[role=button],[onclick]",
      WAITS = "[aria-hidden=true],[aria-live],[inert],[popover],dialog,output,[role=tooltip],[role=menu],[role=dialog],[role=status],[role=alert],[role=tabpanel]",
      SHOWS = /:(hover|focus(-within|-visible)?|active|checked|target)/g,
      asked = [...sheet.matchAll(/([^{};]+)\{([^{}]*)\}/g)]
        .filter(([, to, does]) => to.search(SHOWS) >= 0 && /opacity|visibility/.test(does))
        .flatMap(([, to]) => to.replace(SHOWS, "").replaceAll("&", "*").split(",")),
      // What its scripts wait for. One that lies elsewhere cannot be read, and is taken for one that hears the scrolling.
      script = [
        ...[...document.scripts].filter(s => !s.type || /javascript|module/.test(s.type)).map(s => (s.src ? "onscroll" : s.textContent)),
        document.querySelector("[onclick],[onchange],[oninput]") ? "click" : ""
      ].join("\n").trim(),
      answers = e => asked.some(to => { try { return e.matches(to); } catch { return false; } }),
      gone = e => +css(e).opacity < 0.04 || css(e).visibility !== "visible",
      pause = ms => new Promise(r => setTimeout(r, ms)),
      parts = new Map(),
      there = []; // where words can be seen
    let shown = 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode());) {
      const el = n.parentElement,
        said = n.nodeValue.trim().replace(/\s+/g, " ");
      if (!said || !el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TITLE|DESC|OPTION|TEXTAREA)$/i.test(el.tagName)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const { left: l, top: t, right: r, bottom: b } = range.getBoundingClientRect();
      if (r - l < 1 || b - t < 1) continue;
      if (visible(el)) {
        shown += said.length;
        if (!held(el).some(p => /fixed|sticky/.test(css(p).position))) there.push([(l + r) / 2 + sx, (t + b) / 2 + sy]);
        continue;
      }
      const chain = [];
      for (let p = el; p; p = p.parentElement) chain.push(p);
      let off = true; // a child can be visible in something that is not
      const top = chain.filter(p => (off &&= css(p).visibility !== "visible") || +css(p).opacity < 0.04).at(-1);
      if (!top || top.closest("svg") || shut(el) || away(el) || el.closest(WAITS) || top.closest(`${PRESS},[tabindex="0"]`)) continue;
      if (chain.slice(0, chain.indexOf(top) + 1).some(p => /absolute|fixed/.test(css(p).position))) continue;
      if (css(top).cursor === "pointer" && !top.closest("a[href]")) continue;
      if (answers(top) || sight(el, { l, t, r, b }, 16).offstage) continue;
      let part = top; // the block that they stand in
      while (inlineish.test(css(part).display) && part !== root) part = part.parentElement;
      if (!parts.has(part)) parts.set(part, { part, tops: new Set(), text: "", letters: 0 });
      const p = parts.get(part);
      p.tops.add(top);
      p.text += `${said} `;
      p.letters += said.length;
    }

    const pressed = e => [...e.querySelectorAll(PRESS)].some(visible),
      list = [...parts.values()].map(p => ({ ...p, ...box(p.part.getBoundingClientRect()) }));
    let left = list.filter(p => {
      const across = q => Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x),
        down = q => Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
      if (there.some(([x, y]) => x > p.x && x < p.x + p.w && y > p.y && y < p.y + p.h)) return false;
      if (list.some(q => q !== p && across(q) > p.w / 2 && down(q) > p.h / 2)) return false;
      let card = script && p.part.parentElement;
      while (card && !pressed(card)) card = card.parentElement;
      return !card || card.getBoundingClientRect().height > high * 1.5;
    });
    const told = p => ({ at: where(p.part), text: p.text.trim().slice(0, 400), letters: p.letters, h: Math.round(p.h) }),
      by = !script || /IntersectionObserver|["'`]scroll["'`]|onscroll|scroll\(\)/.test(script) ? "scrolling"
        : pressed(root) || /click|pointer|key(down|up|press)|touch/.test(script) ? "a press"
        : "time"; // what should have brought them up
    if (!left.length || by === "a press") return { shown, never: left.map(told), passing: [], by };

    // Each of them gets a second chance in the middle of the window, because the first may have gone by too quickly.
    const FEW = 8;
    for (const p of left.slice(0, FEW)) {
      if (p.came) continue;
      p.part.scrollIntoView({ block: "center", behavior: "instant" });
      for (let i = 0; i < 6 && !p.came; i++) {
        await pause(120);
        for (const q of left) q.came ||= ![...q.tops].every(gone);
      }
    }
    scrollTo({ left: sx, top: sy, behavior: "instant" });
    if (left.some(p => p.came)) {
      left = left.filter((p, i) => p.came || i < FEW);
      await pause(120);
      const moves = document.getAnimations().filter(a => a.timeline === document.timeline && a.effect?.getComputedTiming().endTime < 5000);
      await Promise.race([Promise.allSettled(moves.map(a => a.finished)), pause(2000)]);
    }

    return { shown, never: left.filter(p => !p.came).map(told), passing: left.filter(p => p.came && [...p.tops].every(gone)).map(told), by };
  };
  if (unseen) return missing(unseen);

  // How everything looks that can be seen, its own words first. Where it stands does not count, because whatever opens moves
  // all that is below it.
  const looks = () => {
    const out = new Map(),
      of = "color,backgroundColor,backgroundImage,borderColor,borderWidth,boxShadow,outline,opacity,fill,stroke,strokeDashoffset,transform,translate,scale,rotate,left,top,fontWeight,textDecorationLine".split(","),
      drawn = el => { try { return el.toDataURL?.(); } catch { return ""; } };
    for (const el of [root, ...root.querySelectorAll("*")].filter(visible).slice(0, limit)) {
      const s = css(el),
        r = el.getBoundingClientRect(),
        svg = el.ownerSVGElement?.getBoundingClientRect(),
        words = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join(" ").replace(/\s+/g, " ").trim(),
        size = svg || (!words && !el.children.length) ? [r.width, r.height, svg && r.left - svg.left, svg && r.top - svg.top].map(Math.round) : "";
      out.set(el, [words, ...of.map(k => s[k]), el.value, el.checked, el.currentSrc, el.scrollLeft, el.scrollTop, el.getAttribute("d"), size, drawn(el)].join("\n"));
    }
    return out;
  };

  // The three steps around a press. `find` brings what is pressed into sight, `note` keeps how everything looks, and what
  // has changed by itself since the last time, like a clock. `compare` finds what the press has changed and shows it.
  const pressing = () => {
    const find = () => { try { return [...document.querySelectorAll(what)].find(e => e.getClientRects().length); } catch {} },
      at = el => el.getBoundingClientRect(),
      inside = r => r.top >= 0 && r.bottom <= innerHeight,
      spot = el => ({ x: at(el).left + at(el).width / 2, y: at(el).top + at(el).height / 2 });
    if (press === "find") {
      const el = find();
      if (!el) return null;
      if (!inside(at(el)) || at(el).left < 0 || at(el).right > innerWidth) el.scrollIntoView({ block: "center", behavior: "instant" });
      return spot(el);
    }
    const now = looks(),
      { was, alone = new Set() } = window.bespokeLooks || {},
      control = find();
    if (press === "note") {
      for (const [el, l] of was || []) if (now.has(el) && now.get(el) !== l && !el.contains(control) && !control?.contains(el)) alone.add(el);
      window.bespokeLooks = { was: now, alone };
      return null;
    }
    if (!was) return { same: false }; // it has led to another page

    // Many pages draw everything anew after each press. What looks as something did that is gone has not changed.
    const lost = new Map();
    for (const [el, l] of was) if (!now.has(el)) lost.set(l, (lost.get(l) || 0) + 1);
    const fresh = [...now].filter(([el, l]) => {
      if (was.has(el)) return was.get(el) !== l && !alone.has(el);
      const n = lost.get(l);
      if (n) lost.set(l, n - 1);
      return !n;
    }).map(([el]) => el);

    // The largest block of new words comes first, then a new picture, then whatever has changed. A count that goes on is no
    // new word. What was pressed is in sight already.
    const words = l => l.split("\n", 1)[0],
      plain = l => words(l).replace(/[\d\s.,:]+/g, ""),
      said = new Set([...was.values()].map(plain)),
      other = fresh.filter(el => !control?.contains(el)),
      letters = list => {
        const out = new Map();
        for (const el of list) for (let p = el; p; p = p.parentElement) out.set(p, (out.get(p) || 0) + words(now.get(el)).length);
        return out;
      },
      spoken = other.filter(el => plain(now.get(el)) && !said.has(plain(now.get(el)))),
      [some, all] = [letters(spoken), letters(now.keys())],
      block = el => {
        const up = el.parentElement;
        return el === root || up === root || up.contains(control || root) || some.get(up) < all.get(up) * 0.6 ? el : block(up);
      },
      main = spoken.map(block).sort((a, b) => some.get(b) - some.get(a))[0],
      far = el => Math.abs(at(el).top - (control ? at(control).top : 0)),
      nearest = list => {
        const drawn = list.filter(el => at(el).height);
        return drawn.some(el => at(el).bottom > 0 && at(el).top < innerHeight) ? null : drawn.sort((a, b) => far(a) - far(b))[0];
      },
      pictures = other.filter(el => !was.has(el) && !words(now.get(el))),
      show = main || nearest(pictures.length ? pictures : fresh),
      tall = show && at(show).height > innerHeight * 0.9,
      moved = !!show && !(tall ? at(show).top >= 0 && at(show).top < innerHeight / 2 : inside(at(show)));
    if (moved) {
      show.scrollIntoView({ block: tall ? "start" : "center", inline: "nearest", behavior: "instant" });
      const both = [show, ...(control && now.has(control) ? [control] : [])].map(at),
        [top, foot] = [Math.min(...both.map(r => r.top)), Math.max(...both.map(r => r.bottom))];
      if (tall) scrollBy({ top: innerHeight * -0.06, behavior: "instant" });
      else if (foot - top < innerHeight * 0.9) scrollBy({ top: (top + foot - innerHeight) / 2, behavior: "instant" });
    }
    return {
      same: !fresh.length && ![...lost.values()].some(n => n),
      moved,
      more: main ? Math.max(0, Math.round(at(main).bottom - innerHeight)) : 0, // how far its words go on below the window
      pointer: control && inside(at(control)) ? spot(control) : { x: 0, y: 0 }
    };
  };
  if (press) return pressing();

  const every = [root, ...root.querySelectorAll("*")],
    all = every.slice(0, limit + 1);

  // --- text, one record per block that directly holds words ---
  const blocks = new Map();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const raw = n.nodeValue;
    if (!raw.trim()) continue;
    const el = n.parentElement;
    if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TITLE|DESC|OPTION|TEXTAREA)$/i.test(el.tagName) || !visible(el))
      continue;
    let block = el;
    if (el.namespaceURI === "http://www.w3.org/2000/svg") block = el.closest("text") || el;
    else if (el.closest("math")) block = el.closest("math"); // a formula is one thing, laid out by its own rules
    else
      while (block.parentElement && block !== root && inlineish.test(css(block).display)) block = block.parentElement;
    const range = document.createRange();
    range.selectNodeContents(n);
    const rects = [...range.getClientRects()].filter(r => r.width > 0.5 && r.height > 0.5);
    if (!rects.length) continue;
    if (!blocks.has(block)) blocks.set(block, []);
    blocks.get(block).push({ el, node: n, text: raw.replace(/\s+/g, " "), rects });
  }

  // Where the letters themselves start and stop inside their line: line boxes overlap all the time, letters should not.
  const pen = document.createElement("canvas").getContext("2d"),
    inked = new Map();

  const ink = (s, text) => {
    const key = s.fontStyle + s.fontWeight + s.fontFamily + "|" + text.slice(0, 80);
    if (inked.has(key)) return inked.get(key);
    pen.font = `${s.fontStyle} ${s.fontWeight} 100px ${s.fontFamily}`;
    const m = pen.measureText(text.slice(0, 80)),
      all = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
    const v =
      all > 20
        ? [
            Math.max(0, (m.fontBoundingBoxAscent - m.actualBoundingBoxAscent) / all),
            Math.min(1, (m.fontBoundingBoxAscent + m.actualBoundingBoxDescent) / all)
          ].map(n => +n.toFixed(3))
        : [0.12, 0.92];
    inked.set(key, v);
    return v;
  };

  // Old-style figures stand as low as small letters, so an amount or a time set in them reads like a word.
  const stands = new Map(),
    lowFigures = (s, text) => {
      const digits = (text.match(/\d/g) || []).length;
      if (!digits || (!/[$€£¥]\s?\d|\d\s?%/.test(text) && (text.length > 24 || digits < 0.4 * text.replace(/\s/g, "").length))) return false;
      if (/lining-nums/.test(s.fontVariantNumeric) || /["']lnum["'](?!\s*(0|off))/.test(s.fontFeatureSettings)) return false;
      const key = s.fontStyle + s.fontWeight + s.fontFamily;
      if (!stands.has(key)) {
        pen.font = `${s.fontStyle} ${s.fontWeight} 100px ${s.fontFamily}`;
        const [zero, small, large] = ["0", "x", "H"].map(c => pen.measureText(c).actualBoundingBoxAscent);
        stands.set(key, large > small * 1.15 && zero < (small + large) / 2);
      }
      return stands.get(key);
    };

  // So many lines, and so many pieces that are set differently, are measured in one passage.
  const MANY = 400;
  const texts = [],
    owner = new Map(),
    endless = [],
    cut = [];
  for (const [el, runs] of blocks) {
    const rects = runs.flatMap(r => r.rects).sort((a, b) => a.top - b.top || a.left - b.left);

    // Boxes that share more than half of their height are on the same line.
    const lines = [];
    for (const r of rects) {
      const l = lines.find(l => Math.min(l.b, r.bottom) - Math.max(l.t, r.top) > 0.5 * Math.min(l.b - l.t, r.height));
      if (l) {
        l.l = Math.min(l.l, r.left);
        l.r = Math.max(l.r, r.right);
        l.t = Math.min(l.t, r.top);
        l.b = Math.max(l.b, r.bottom);
      } else lines.push({ l: r.left, r: r.right, t: r.top, b: r.bottom });
    }

    const main = runs.reduce((a, b) => (b.text.length > a.text.length ? b : a));
    const s = css(main.el),
      bs = css(el);

    // Letters inside a drawing are scaled with it, so their size on the page is not the one that was set.
    const set = parseFloat(s.fontSize),
      m = main.el.closest("text,foreignObject")?.getScreenCTM?.(),
      zoom = m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1,
      size = set * zoom;
    const x = Math.min(...lines.map(l => l.l)),
      y = Math.min(...lines.map(l => l.t));
    const w = Math.max(...lines.map(l => l.r)) - x,
      h = Math.max(...lines.map(l => l.b)) - y;
    if (x + w < -4 || y + h + sy < -4) continue; // parked off the page
    const text = runs.map(r => r.text).join("").trim();
    const svg = el.namespaceURI === "http://www.w3.org/2000/svg";

    const { cutter, ...shows } = sight(el, { l: x, t: y, r: x + w, b: y + h }, size);
    if (shows.clip && !shows.clip.meant) cut.push([shows.clip, runs[0].node, cutter]);
    if (Math.max(lines.length, runs.length) > MANY) endless.push(where(el));

    const spacing = s.letterSpacing === "normal" ? 0 : parseFloat(s.letterSpacing) / set;
    const letters = text.replace(/[^\p{L}]/gu, "");
    const caps =
      s.textTransform === "uppercase" ||
      (letters.length > 2 && letters === letters.toUpperCase() && letters !== letters.toLowerCase());
    const bg = backdrop(el);

    // Each word with the line it stands on.
    const worded = () =>
      runs.flatMap(r =>
        [...r.node.nodeValue.matchAll(/\S+/g)].map(m => {
          const range = document.createRange();
          range.setStart(r.node, m.index);
          range.setEnd(r.node, m.index + m[0].length);
          const q = range.getClientRects()[0],
            i = q ? lines.findIndex(l => q.top + q.height / 2 >= l.t && q.top + q.height / 2 <= l.b) : -1;
          return { word: m[0], i, r, from: m.index, to: m.index + m[0].length };
        })
      );

    // In a large title each line is measured by itself, because letters that hang down may be in only one of them.
    const words = lines.length > 1 && lines.length < 7 && size >= 28 && text.length < 200 ? lines.map(() => "") : null;
    if (words) for (const { word, i } of worded()) if (i >= 0) words[i] += ` ${word}`;

    // Where a formula goes on in the next line although nobody put a break there: a sign at the end of the one or at the
    // start of the other, between two numbers or letters. Beside an equals sign anything may stand.
    const broken = [];
    if (lines.length > 1 && !svg && text.length < 3000 && /[=≈≠≤≥]/.test(text) && !main.el.closest("pre,code")) {
      const all = worded(),
        sign = /^[=≈≠≤≥+×÷·−±-]$/,
        part = /\d|^[([√]*\p{L}{1,3}[′'’]?[)\],.;:]*$/u;
      all.forEach((b, n) => {
        const a = all[n - 1];
        if (!a || a.i < 0 || b.i <= a.i) return;
        const at = sign.test(a.word) ? n - 1 : sign.test(b.word) ? n : -1,
          [left, right] = [all[at - 1], all[at + 1]];
        if (at < 0 || !left || !right) return;
        if (!/[=≈≠≤≥]/.test(all[at].word) && !(part.test(left.word) && part.test(right.word))) return;
        const gap = document.createRange();
        gap.setStart(a.r.node, a.to);
        gap.setEnd(b.r.node, b.from);
        if (gap.cloneContents().querySelector("br") || (/pre/.test(css(a.r.el).whiteSpace) && /\n/.test(gap.toString()))) return;
        broken.push(`${all.slice(Math.max(0, n - 3), n).map(w => w.word).join(" ")} / ${all.slice(n, n + 3).map(w => w.word).join(" ")}`);
      });
    }
    const inkOf = t => ink(s, s.textTransform === "uppercase" ? t.toUpperCase() : t);

    texts.push({
      id: idOf(el),
      tag: el.tagName.toLowerCase(),
      at: where(el),
      text: text.slice(0, MANY * 100),
      chars: text.length,
      x: +(x + sx).toFixed(1),
      y: +(y + sy).toFixed(1),
      w: +w.toFixed(1),
      h: +h.toFixed(1),
      lines: lines.slice(0, MANY).map((l, i) => ({
        x: +(l.l + sx).toFixed(1),
        y: +(l.t + sy).toFixed(1),
        w: +(l.r - l.l).toFixed(1),
        h: +(l.b - l.t).toFixed(1),
        ...(words?.[i] && { ink: inkOf(words[i].trim()) })
      })),
      ink: inkOf(text),

      // The words alone, where something else stands between them on the same line.
      bits:
        rects.length > lines.length && rects.length < 60
          ? rects.map(r => ({ x: r.left + sx, y: r.top + sy, w: r.width, h: r.height }))
          : null,
      size: +size.toFixed(2),
      family: s.fontFamily,
      weight: +s.fontWeight || 400,
      italic: s.fontStyle !== "normal",
      spacing: +spacing.toFixed(3),
      caps,
      smallCaps: /small-caps/.test(s.fontVariantCaps),
      lowFigures: runs.some(r => lowFigures(css(r.el), r.text.trim())),
      align: bs.textAlign,
      lh: s.lineHeight === "normal" ? null : +(parseFloat(s.lineHeight) / set).toFixed(2),
      color: tint(s, svg),
      opacity: +strength(main.el).toFixed(2),
      // Words of a scene that is worked by scrolling: they are on their way in or out, and stand in full at their own stop.
      waits: strength(main.el) < 0.6 && (() => { for (let p = main.el; p; p = p.parentElement) if (css(p).position === "sticky" && p.offsetHeight > 300) return true; return false; })(),
      unseen: runs.every(r => traceless(r.el, svg)),
      bg: bg.color,
      bgImage: bg.image,
      clipText: gilded(main.el),
      ...shows,
      svg,
      math: el.tagName.toLowerCase() === "math",
      vertical: s.writingMode !== "horizontal-tb",
      rotated: turned(el),
      corners: svg && turned(el) ? corners(el) : null,
      letters: svg ? curved(el) : null,
      slope: slope(el),
      ellipsis: bs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1,
      ...(broken.length && { broken: broken.slice(0, 4) }),
      heading: (el.closest("h1,h2,h3,h4,h5,h6") || {}).tagName?.toLowerCase() || null,
      link: !!el.closest("a[href]") || (runs.length === 1 && !!main.el.closest("a")),
      button: !!el.closest("button,[role=button],input[type=submit]"),
      disabled: !!el.closest(":is(button,[role=button]):is(:disabled,[aria-disabled=true])"),
      code: !!main.el.closest("pre,code,kbd,samp,.math,.katex,math,mjx-container"),
      cell: el.closest("td,th")?.tagName.toLowerCase() || null,
      nav: !!el.closest("nav,[role=navigation]"),
      list: !!el.closest("li"),
      hiddenFromReaders: !!el.closest("[aria-hidden=true]"),
      fixed: (() => {
        for (let p = el; p; p = p.parentElement) {
          const v = css(p).position;
          if (v === "fixed" || v === "sticky") return true;
        }
        return false;
      })(),

      // The blocks of words it sits in, so that nobody takes the two for an overlap.
      within: (() => {
        const up = [];
        if (/absolute|fixed/.test(bs.position)) return up;
        for (let p = el.parentElement; p && up.length < 6; p = p.parentElement)
          if (blocks.has(p)) up.push(idOf(p));
        return up;
      })(),
      runs:
        runs.length > 1
          ? runs.slice(0, MANY).map(r => {
              const q = css(r.el);
              return {
                text: r.text.trim().slice(0, 80),
                at: r.rects.slice(0, MANY).map(b => ({ x: b.left + sx, y: b.top + sy, w: b.width, h: b.height })),
                color: tint(q, svg),
                italic: q.fontStyle !== "normal",
                weight: +q.fontWeight || 400,
                family: q.fontFamily,
                size: parseFloat(q.fontSize) * zoom,
                tag: r.el.tagName.toLowerCase(),
                clipText: gilded(r.el),
                underline: /underline/.test(q.textDecorationLine),
                link: !!r.el.closest("a[href]"),
                code: !!r.el.closest("code,kbd,samp,.math,.katex,math"),
                hl: rgba(q.backgroundColor)[3] > 0.05 && r.el !== el
              };
            })
          : [],
    });
    owner.set(texts.at(-1), el);
  }

  // The letters in the fields of a form, and the hint that stands there until something is typed. They are drawn by the
  // browser, so where they stand has to be worked out. What is typed into a password field is nobody's business.
  const fields = [];
  for (const el of root.querySelectorAll("input,textarea,select")) {
    if (/^(hidden|checkbox|radio|range|color|file|image)$/.test(el.type) || el.matches(":disabled") || !visible(el))
      continue;
    const s = css(el),
      r = el.getBoundingClientRect(),
      px = k => parseFloat(s[k]) || 0,
      left = r.left + px("borderLeftWidth") + px("paddingLeft"),
      right = r.right - px("borderRightWidth") - px("paddingRight"),
      top = r.top + px("borderTopWidth") + px("paddingTop"),
      foot = r.bottom - px("borderBottomWidth") - px("paddingBottom"),
      size = px("fontSize"),
      middle = el.tagName === "TEXTAREA" ? top + (px("lineHeight") || size * 1.2) / 2 : (top + foot) / 2,
      far = s.textAlign === "right" || s.textAlign === (s.direction === "rtl" ? "start" : "end"),
      said =
        el.options ? (el.selectedOptions[0] || el.options[0])?.text.trim()
        : el.type === "password" ? el.value && "••••"
        : el.value.trim() || { submit: "Submit", reset: "Reset" }[el.type],
      hint = !el.value && el.placeholder?.trim(),
      written = [[said || "what is typed here", s]];
    if (right - left < 4 || right + sx < 0 || foot + sy < 0 || (el.type === "button" && !said)) continue;
    if (hint) written.push([hint, getComputedStyle(el, "::placeholder")]);
    pen.font = `${s.fontStyle} ${s.fontWeight} ${size}px ${s.fontFamily}`;
    for (const [text, look] of written) {
      const w = Math.min(pen.measureText(text).width, right - left),
        x = s.textAlign === "center" ? (left + right - w) / 2 : far ? right - w : left,
        line = { x: x + sx, y: middle - size * 0.6 + sy, w, h: size * 1.2 },
        [red, green, blue, a] = tint(look),
        alpha = look === s ? a : a * look.opacity,
        { window, offstage } = sight(el, { l: x, t: middle - size * 0.6, r: x + w, b: middle + size * 0.6 }, size);
      fields.push({
        field: true,
        at: where(el),
        text: text.slice(0, 400),
        chars: text.length,
        ...line,
        lines: [line],
        size,
        weight: +s.fontWeight || 400,
        color: [red, green, blue, alpha],
        opacity: +strength(el).toFixed(2),
        unseen: alpha * strength(el) < 0.05,
        bg: backdrop(el).color,
        window,
        offstage,
        rotated: turned(el),
        hiddenFromReaders: !!el.closest("[aria-hidden=true]")
      });
      owner.set(fields.at(-1), el);
    }
  }

  // A line that runs brings all of its words past, and a script can move it as well as a style sheet. So what is cut
  // off is looked at again a moment later. What grows and shrinks moves its two ends apart.
  if (cut.length) {
    const ends = () => cut.map(([, node, by]) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect(),
          q = by?.getBoundingClientRect() || { left: 0, top: 0 };
        return [r.left - q.left, r.right - q.left, r.top - q.top, r.bottom - q.top];
      }),
      before = ends();
    await new Promise(r => setTimeout(r, 160));
    ends().forEach((now, i) => {
      const [clip] = cut[i],
        by = now.map((v, k) => v - before[i][k]),
        [a, b] = clip.dx > 3 ? by : by.slice(2);
      if (Math.abs(a) > 0.2 && Math.abs(a - b) < 0.2) clip.meant = true;
    });
  }

  // Behind an open dialog the page is dimmed and waits. When there are several, the one on top is open.
  const opened = [...document.querySelectorAll("dialog:modal,:popover-open")].filter(d =>
      d.matches("dialog:modal") || rgba(getComputedStyle(d, "::backdrop").backgroundColor)[3] > 0.02
    ),
    onTop = d => {
      const r = d.getBoundingClientRect();
      return d.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    },
    front = opened.filter(onTop).at(-1) || opened.at(-1),
    pressed = performance.eventCounts.get("pointerdown") > 0;
  if (front)
    for (const t of [...texts, ...fields])
      if (!front.contains(owner.get(t))) Object.assign(t, { offstage: "an open dialog", clip: null, window: null });

  // --- what lies over the words ---
  const stays = every.filter(n => /fixed|sticky/.test(css(n).position) && visible(n)),
    staying = n => stays.findLast(s => s.contains(n)),
    fills = n => {
      const r = n.getBoundingClientRect();
      return r.width >= innerWidth * 0.95 && r.height >= innerHeight * 0.95;
    };

  // The least and the most that a box takes away of what is behind it, from 0 to 1. A picture may have gaps anywhere.
  const veils = new Map(),
    veil = n => {
      if (veils.has(n)) return veils.get(n);
      const s = css(n),
        drawn = s.backgroundImage,
        colours = /url|image/.test(drawn) ? null : drawn.match(/\b(rgba?|color|(ok)?(lab|lch))\([^()]*\)/g),
        stops = drawn === "none" ? [0] : colours?.map(c => rgba(c)[3]) || [0, 1],
        whole = /^(auto|cover|100% 100%)$/.test(s.backgroundSize),
        fill = rgba(s.backgroundColor)[3];
      let [least, most] = [Math.max(fill, whole ? Math.min(...stops) : 0), Math.max(fill, ...stops)];
      if (s.backgroundClip === "text") least = most = 0;
      for (let p = n; least && p; p = p.parentElement)
        if (css(p).mixBlendMode !== "normal" || css(p).maskImage !== "none") least = 0;
      veils.set(n, [least * strength(n), most * strength(n)]);
      return veils.get(n);
    },
    layers = every.filter(n => veil(n)[0] >= 0.3),
    covering = n => veil(n)[0] >= 0.99 && !staying(n),
    pictured = n => /^(IMG|CANVAS|VIDEO)$/.test(n.tagName) && strength(n) >= 0.99 && !staying(n), // it may have gaps
    covers = every.filter(n => covering(n) || pictured(n)).map(n => [n, box(n.getBoundingClientRect())]);

  // What clicks pass through has to be found as well. And an area that was opened to its full length ended above the
  // bars that lie over its end now, so meanwhile the page goes on below it.
  const open = document.createElement("style"),
    room = document.createElement("i"),
    asked = [...texts, ...fields].filter(t => !t.offstage || t.offstage === t.scroller);
  open.textContent = "*{pointer-events:auto!important}";
  room.style = `position:absolute;top:${de.scrollHeight + innerHeight}px;width:1px;height:1px`;
  if (layers.length || stays.length || covers.length) document.documentElement.append(open);
  if ([...document.querySelectorAll("[data-bespoke-area]")].some(a => a.clientHeight > innerHeight))
    document.documentElement.append(room);

  // A bar that stays on the screen lies over other words at every turn of the wheel, so what is under it right now is
  // noted, and those words are not judged against the bar. A tint over the whole window is part of every ground.
  const murky = new Set();
  if (stays.length) {
    const paints = n => {
      const most = n.closest("svg,img,canvas,video") ? strength(n) : veil(n)[1];
      return most > (fills(n) ? 0.3 : 0.02);
    };
    for (const t of [...texts, ...fields]) {
      if (t.fixed) continue;
      const el = owner.get(t),
        above = new Set();
      for (const l of t.lines)
        for (const a of [0.04, 0.5, 0.96])
          for (const b of [0.3, 0.55, 0.8]) {
            const pile = document.elementsFromPoint(l.x + l.w * a - scrollX, l.y + l.h * b - scrollY),
              own = pile.findIndex(n => el.contains(n) || n.contains(el));
            for (const n of pile.slice(0, Math.max(0, own))) if (paints(n) && staying(n)) above.add(n);
          }
      for (const n of above) if (fills(n) && veil(n)[0] < 0.3) murky.add(n);
      if (above.size)
        t.under = [...above].map(n => {
          const r = n.getBoundingClientRect();
          return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
        });
    }
  }

  // Three places in each stretch of the words that show.
  const spots = t => (t.bits || t.lines)
    .flatMap(l => [0.1, 0.5, 0.9].map(k => [l.x + l.w * k, l.y + l.h / 2]))
    .filter(([x, y]) => {
      const q = t.window;
      return !q || (x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.h);
    });

  // Where such a place is on the screen now, and where once it has been scrolled to a part of the height of the boxes
  // and the window around it: 0 is the top and 1 is the foot.
  const from = new Map(asked.map(t => [t, owner.get(t).getBoundingClientRect()])),
    wheels = new Map(), // how far the boxes around the words were scrolled
    wheeled = t => held(owner.get(t))
      .filter(p => p !== ruler && scrolls(css(p).overflowY) && p.scrollHeight > p.clientHeight),
    now = (t, [x, y]) => {
      const [r, f] = [owner.get(t).getBoundingClientRect(), from.get(t)];
      return [x - sx + r.left - f.left, y - sy + r.top - f.top];
    },
    bring = (t, spot, part) => {
      const half = t.lines[0].h / 2,
        inner = wheeled(t);
      for (const p of inner) {
        if (!wheels.has(p)) wheels.set(p, [p.scrollLeft, p.scrollTop]);
        const r = p.getBoundingClientRect();
        p.scrollBy({ top: now(t, spot)[1] - r.top - half - (r.height - 2 * half) * part, behavior: "instant" });
      }
      // What sticks to the window does not move along, so its place on the page counts.
      const [x, y] = inner.length ? [spot[0], now(t, spot)[1] + scrollY] : spot,
        left = x < sx + innerWidth ? sx : x - innerWidth / 2;
      scrollTo({ left, top: y - half - (innerHeight - 2 * half) * part, behavior: "instant" });
      return now(t, spot);
    };

  // The boxes that lie over a place, or nothing at all where the words themselves are not there. An empty box that
  // stretches a link over its card is found as the link, and covers nothing.
  const lids = (t, [x, y]) => {
      const el = owner.get(t),
        pile = document.elementsFromPoint(x, y),
        own = pile.findIndex(n => el.contains(n)),
        there = r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      return own < 0 ? null : pile.slice(0, own).filter(n => !n.contains(el) && [...n.getClientRects()].some(there));
    },
    overhead = (t, spot) => lids(t, now(t, spot)) || lids(t, bring(t, spot, 0.5)) || [];

  // Words under something solid that is part of the page, like every card of a pile but the top one. Under a picture
  // they may show or not, which only another picture can tell.
  for (const t of asked) {
    if (t.fixed || t.offstage) continue;
    const el = owner.get(t),
      near = covers.some(([n, r]) =>
        r.x < t.x + t.w && t.x < r.x + r.w && r.y < t.y + t.h && t.y < r.y + r.h && !n.contains(el) && !el.contains(n)
      ),
      places = near ? spots(t) : [];
    let [solid, under] = [places.length > 0, places.length > 0];
    for (const spot of places) {
      const over = overhead(t, spot);
      solid &&= over.some(covering);
      under &&= over.some(n => covering(n) || pictured(n));
      if (!under) break;
    }
    t.covered = solid;
    t.beneath = under && !solid;
  }

  // Words under something that stays on the screen come out when somebody scrolls. They are hidden for good only when
  // it lies over them wherever they are scrolled to. Through four fifths of its strength they are too faint to read, and
  // behind frosted glass they blur. A dialog or a menu that stands open is closed again and a notice is sent away; after
  // a press anything may be one.
  const PASSING = ["dialog", "details", "[popover]", "[aria-modal=true]"]
      .concat(["dialog", "alertdialog", "menu", "listbox", "status", "alert"].map(role => `[role=${role}]`)).join(),
    CLOSE = /^\s*[×✕✖]\s*$|\b(close|dismiss|accept|got it|ok)\b/i,
    passes = n => n.closest(PASSING) || [...staying(n).querySelectorAll("button,[role=button]")]
      .some(b => visible(b) && CLOSE.test(b.ariaLabel || b.innerText)),
    shuts = n => veil(n)[0] >= (/blur\(([4-9]|\d\d)/.test(css(n).backdropFilter) ? 0.5 : 0.8),
    bars = layers
      .filter(n => staying(n) && (fills(n) || (!pressed && shuts(n) && !passes(n))))
      .map(n => [n, n.getBoundingClientRect()]),
    lost = (t, spot) => {
      const lid = n => bars.some(([b]) => b === n) && !staying(n).contains(owner.get(t));
      let by = overhead(t, spot).find(lid);
      for (const part of [0.5, 1, 0]) by &&= lids(t, bring(t, spot, part))?.find(lid);
      return by;
    };

  // Can some words be brought to the middle of their box? They are clear there of all but a bar as tall as the window.
  const central = t => {
    const p = wheeled(t)[0],
      start = p ? p.getBoundingClientRect().top + scrollY - (wheels.get(p)?.[1] ?? p.scrollTop) : 0,
      long = p ? p.scrollHeight : Math.max(de.scrollHeight, document.body.scrollHeight),
      half = (p ? p.clientHeight : innerHeight) / 2;
    return t.y - start > half && t.y + t.h - start < long - half;
  };

  // What fills the window is no bar but a start screen or the dimmed ground of a dialog: the page waits behind it, or a
  // slide that waits for its turn. Words that were moved under a bar are a menu that is closed.
  const curtains = new Set(),
    moved = s => /absolute|fixed/.test(s.position) && (s.translate !== "none" || s.transform !== "none");
  for (const t of asked) {
    const near = bars.filter(([, r]) => r.left < t.x + t.w - sx && t.x - sx < r.right);
    if (t.covered || !near.length) continue;

    // What fills the window covers all of the words or none, so there one place tells.
    const full = near.some(([n]) => fills(n)),
      tall = near.some(([n, r]) => r.height > innerHeight * 0.9 && !fills(n)),
      places = tall || !central(t) ? spots(t) : spots(t).slice(0, full ? 1 : 0);
    let by = null;
    for (const spot of places) if ((by = lost(t, spot))) break;
    if (!by) continue;
    if (fills(by)) {
      if (!t.fixed) curtains.add(by);
      Object.assign(t, { offstage: `behind ${label(by)}`, clip: null, window: null });
    } else if (!t.fixed && !held(owner.get(t)).some(p => moved(css(p)))) t.hidden = where(by);
  }
  for (const [p, [left, top]] of wheels) p.scrollTo({ left, top, behavior: "instant" });
  scrollTo({ left: sx, top: sy, behavior: "instant" });
  open.remove();
  room.remove();

  // Words with a drawing lying across them. Only plain solid shapes count: what fades or shines through may be meant.
  const drawings = [...root.querySelectorAll("svg")].filter(d => !d.parentElement?.closest("svg") && visible(d)),
    across = texts.filter(t => !t.fixed && !t.svg && !t.covered && !t.rotated).flatMap(t => {
      const el = owner.get(t);
      return drawings.some(d => {
        if (el.contains(d) || d.contains(el)) return false;
        const r = d.getBoundingClientRect();
        return r.left + sx < t.x + t.w && t.x < r.right + sx && r.top + sy < t.y + t.h && t.y < r.bottom + sy;
      })
        ? [[t, el]]
        : [];
    });
  if (across.length) {
    const go = (left, top) => scrollTo({ left, top, behavior: "instant" }),
      hit = document.createElement("style");
    hit.textContent = "svg,svg *{pointer-events:visiblePainted!important}";
    document.documentElement.append(hit);
    const solid = n => {
      const s = css(n);
      for (let p = n; p; p = p.parentElement) if (css(p).mixBlendMode !== "normal") return false;
      return n.namespaceURI === "http://www.w3.org/2000/svg" && n.tagName !== "svg" && !n.closest("text") &&
        !/^(none|url)/.test(s.fill) && rgba(s.fill)[3] * s.fillOpacity >= 0.9 && strength(n) >= 0.9;
    };
    for (const [t, el] of across.slice(0, 80)) {
      let under = 0;
      for (const l of t.lines.slice(0, 12))
        for (let i = 1; i < 20; i++) {
          const px = l.x + l.w * i / 20,
            py = l.y + l.h * 0.55;
          if (px < scrollX || px >= scrollX + innerWidth || py < scrollY || py >= scrollY + innerHeight)
            go(px - innerWidth / 2, py - innerHeight / 2);
          const pile = document.elementsFromPoint(px - scrollX, py - scrollY),
            at = pile.findIndex(n => el.contains(n));
          if (at > 0 && pile.slice(0, at).some(solid)) under++;
        }
      t.drawnOver = under >= 2;
    }
    hit.remove();
    go(sx, sy);
  }

  // The shape that a word in a drawing is written on, like the board of a sign.
  const labels = texts.filter(t => t.svg && !t.fixed && !t.rotated && t.lines.length === 1).slice(0, 200);
  if (labels.length) {
    const hit = document.createElement("style");
    hit.textContent = "svg,svg *{pointer-events:visiblePainted!important}svg text,svg text *{pointer-events:none!important}";
    document.documentElement.append(hit);
    for (const t of labels) {
      const px = t.x + t.w / 2,
        py = t.y + t.h / 2;
      if (px < scrollX || px >= scrollX + innerWidth || py < scrollY || py >= scrollY + innerHeight)
        scrollTo({ left: px - innerWidth / 2, top: py - innerHeight / 2, behavior: "instant" });
      const n = document.elementFromPoint(px - scrollX, py - scrollY);
      if (!n || !/^(rect|path|polygon|circle|ellipse)$/.test(n.tagName) || rgba(css(n).fill)[3] < 0.5) continue;
      const r = n.getBoundingClientRect();
      t.on = { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
    }
    hit.remove();
    scrollTo({ left: sx, top: sy, behavior: "instant" });
  }

  // Outlines and words that a drawing's own frame shaves off. Running off a page or a panel is meant, and so is a line
  // that ends at the edge.
  const cutBy = (svg, parts, r) => {
    if (svg.parentElement?.closest("svg") || !/hidden|clip/.test(css(svg).overflow)) return null;
    const open = { left: r.left > 2, right: r.right < innerWidth - 2, top: true, bottom: true };
    for (let a = svg.parentElement; a; a = a.parentElement) {
      const s = css(a),
        painted =
          a.hasAttribute("data-bespoke-frame") ||
          rgba(s.backgroundColor)[3] > 0.05 ||
          s.backgroundImage !== "none" ||
          parseFloat(s.borderTopWidth) > 0;
      if (!painted || a === document.body || a === document.documentElement) continue;
      const q = a.getBoundingClientRect();
      for (const k in open) if (Math.abs(q[k] - r[k]) < 3) open[k] = false;
    }

    let worst = null;
    for (const p of parts) {
      const s = css(p),
        text = p.tagName === "text",
        width = s.stroke !== "none" && rgba(s.stroke)[3] > 0.1 ? parseFloat(s.strokeWidth) || 0 : 0;
      if (!text && !width || p.tagName === "line" || +s.opacity < 0.1 || s.visibility === "hidden") continue;
      if (p.closest("defs,clipPath,mask,pattern,marker,symbol,[clip-path],[mask]")) continue;
      const m = p.getScreenCTM?.(),
        b = p.getBBox?.();
      if (!m || !b || b.width < 1 && b.height < 1) continue;

      // Where the shape lies on the page, and half of its line beyond that.
      const line = width * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)),
        corners = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]
          .map(([x, y]) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f }));
      const xs = corners.map(c => c.x),
        ys = corners.map(c => c.y),
        half = line / 2;
      const over = {
        left: r.left - Math.min(...xs) + half,
        right: Math.max(...xs) + half - r.right,
        top: r.top - Math.min(...ys) + half,
        bottom: Math.max(...ys) + half - r.bottom
      };
      const ends = text || !p.getTotalLength || /z\s*$/i.test(p.getAttribute("d") || "z") ? []
        : [0, p.getTotalLength()].map(n => p.getPointAtLength(n).matrixTransform(m));
      for (const k in over) {
        const px = over[k];
        if (!open[k] || px < 1.2 || !text && px > half + 1) continue;
        if (ends.some(e => Math.abs((k === "left" || k === "right" ? e.x : e.y) - r[k]) < half + 1)) continue;
        if (!worst || px > worst.px) worst = { px: +px.toFixed(1), side: k, what: text ? "words" : "an outline" };
      }
    }
    return worst;
  };

  // Is its left border only the rule between two columns? Then the row starts further left, without one.
  const divides = (el, r) => {
    const start = [...(el.parentElement?.children || [])]
      .map(c => ({ c, q: c.getBoundingClientRect() }))
      .filter(({ q }) => q.width > 0 && Math.abs(q.top - r.top) < 3 && q.right <= r.left + 2)
      .sort((a, b) => a.q.left - b.q.left)[0];
    if (!start) return false;
    const s = css(start.c);
    return !(parseFloat(s.borderLeftWidth) > 0 && rgba(s.borderLeftColor)[3] >= 0.04);
  };

  // What a speaker says is hidden on the slide, so it is none of the words in the box around it.
  const wordsIn = el =>
    [...el.querySelectorAll("aside")].reduce((t, a) => (visible(a) ? t : t.replace(a.textContent, "")), el.textContent || "").trim();

  // --- painted boxes, thin rules, small dots ---
  const boxes = [],
    shapes = [],
    // After a press the page behind has been looked at before.
    skipped = pressed ? [] : [
      ...[front, ...curtains].filter(Boolean).map(n => `the page behind ${where(n)}, which lies over it`),
      ...[...murky].map(n => `the contrast of the words under ${where(n)}, which lies over the whole window`),
      ...endless.map(at => `what comes after the first ${MANY} lines or pieces of ${at}`),
      ...(every.length > all.length ? [`the boxes and drawings after the first ${limit} elements`] : [])
    ];
  for (const el of all) {
    if (!present(el) || shut(el, false)) continue;
    const s = css(el),
      r = el.getBoundingClientRect();

    // Nothing here looks inside a frame or a web component. One that is closed only shows by having a size and nothing
    // in it.
    if (/^(IFRAME|OBJECT|EMBED)$/.test(el.tagName) && r.width > 1 && r.height > 1)
      skipped.push(`the frame ${where(el)}`);
    else if (
      el.shadowRoot ||
      (customElements.get(el.localName) && !el.childNodes.length && r.width > 1 && r.height > 1)
    ) skipped.push(`the web component ${where(el)}`);

    if (el.namespaceURI === "http://www.w3.org/2000/svg") {
      if (el.tagName === "svg") {
        const parts = [...el.querySelectorAll("path,rect,circle,ellipse,line,polyline,polygon,text,use")]
            .slice(0, 1500),
          rects = parts.filter(p => p.tagName === "rect").map(p => p.getBoundingClientRect()),
          tally = (list, f) => {
            const m = new Map();
            for (const x of list) m.set(f(x), (m.get(f(x)) || 0) + 1);
            return Math.max(0, ...m.values());
          };

        shapes.push({
          kind: "svg",
          at: where(el),
          ...box(r),
          cut: cutBy(el, parts, r),
          parts: parts.length,
          hidden: el.getAttribute("aria-hidden") === "true",
          plain: parts.filter(p => /^(rect|circle|ellipse)$/.test(p.tagName)).length,
          words: parts.filter(p => p.tagName === "text").length,
          drawn: parts.reduce(
            (n, p) => n + (
              p.tagName === "path" ? (p.getAttribute("d") || "").length
              : p.tagName.startsWith("poly") ? (p.getAttribute("points") || "").length
              : 0
            ),
            0
          ),
          fills: new Set(parts.map(p => css(p).fill).filter(f => f !== "none" && rgba(f)[3] > 0.1)).size,
          // How many of the rectangles share an edge or a size, as they do in a bar chart.
          bars:
            rects.length > 2
              ? Math.max(
                  ...[
                    q => [q.bottom, q.width],
                    q => [q.left, q.height],
                    q => [q.left, q.width],
                    q => [q.top, q.height],
                    q => [q.width, q.height]
                  ].map(f => tally(rects, q => f(q).map(Math.round).join()))
                ) / rects.length
              : 0
        });
      }
      continue;
    }

    if (el.tagName === "IMG" || el.tagName === "VIDEO" || el.tagName === "CANVAS" || el.tagName === "PICTURE") {
      if (el.tagName !== "PICTURE")
        shapes.push({
          kind: el.tagName.toLowerCase(),
          at: where(el),
          ...box(r),
          broken: el.tagName === "IMG" && el.complete && el.naturalWidth === 0,
          alt: el.getAttribute("alt"),
          stretched:
            el.tagName === "IMG" &&
            el.naturalWidth > 0 &&
            r.height > 0 &&
            css(el).objectFit === "fill" &&
            Math.abs(el.naturalWidth / el.naturalHeight / (r.width / r.height) - 1) > 0.04
        });
      continue;
    }

    if (r.width < 2 || r.height < 0.5) continue;
    const bg = rgba(s.backgroundColor);
    const widths = ["Top", "Right", "Bottom", "Left"].map(k =>
      s[`border${k}Style`] === "none" || rgba(s[`border${k}Color`])[3] < 0.04 ? 0 : parseFloat(s[`border${k}Width`])
    );
    const radius = Math.max(
      ...["TopLeft", "TopRight", "BottomRight", "BottomLeft"].map(k => {
        const v = s[`border${k}Radius`];
        return v.includes("%") ? parseFloat(v) / 100 * Math.min(r.width, r.height) : parseFloat(v) || 0;
      })
    );
    const gradient = /gradient/.test(s.backgroundImage) ? s.backgroundImage.slice(0, 400) : null;
    const shadow =
      s.boxShadow !== "none" && !/^rgba?\(0, 0, 0, 0\)/.test(s.boxShadow) ? s.boxShadow.slice(0, 160) : null;
    const glass =
      (s.backdropFilter && s.backdropFilter !== "none") ||
      (s.webkitBackdropFilter && s.webkitBackdropFilter !== "none");

    // A fill only counts when it can be told apart from what is under it.
    const under = el.parentElement ? backdrop(el.parentElement).color : [255, 255, 255, 1];
    const fill = bg[3] > 0 ? over(bg, under) : null;
    const filled = fill && [0, 1, 2].some(i => Math.abs(fill[i] - under[i]) > 3);
    const pseudo = [];
    for (const p of ["::before", "::after"]) {
      const q = getComputedStyle(el, p);
      if (!q.content || q.content === "none" || q.content === "normal" || q.display === "none") continue;
      const pc = rgba(q.backgroundColor);
      pseudo.push({
        which: p,
        w: parseFloat(q.width) || 0,
        h: parseFloat(q.height) || 0,
        bg: pc[3] > 0.05 ? pc : null,
        image: q.backgroundImage !== "none" ? q.backgroundImage.slice(0, 120) : null,
        content: q.content.slice(0, 40),
        left: parseFloat(q.left),
        top: parseFloat(q.top),
        position: q.position,
        radius: parseFloat(q.borderTopLeftRadius) || 0,
        moving: q.animationName !== "none"
      });
    }

    if (
      filled || widths.some(w => w > 0) || shadow || glass || gradient || pseudo.length || s.backgroundImage !== "none"
    ) {
      boxes.push({
        id: idOf(el),
        parent: el.parentElement ? idOf(el.parentElement) : -1,
        tag: el.tagName.toLowerCase(),
        at: where(el),
        ...box(r),
        fill: filled ? fill : null,
        under,
        widths,
        divides: widths[3] > 0 && divides(el, r),
        colors: ["Top", "Right", "Bottom", "Left"].map(k => rgba(s[`border${k}Color`])),
        radius: +radius.toFixed(1),
        shadow,
        glass: !!glass,
        gradient,
        bgImage: s.backgroundImage !== "none" && !gradient ? s.backgroundImage.slice(0, 80) : null,
        bgSize: s.backgroundSize,
        pseudo,
        chars: wordsIn(el).length,
        head: !!el.querySelector("h1,h2,h3,h4,h5,h6,strong,b,dt"),
        control:
          /^(A|BUTTON|INPUT|SELECT|TEXTAREA|LABEL|SUMMARY)$/.test(el.tagName) || el.getAttribute("role") === "button",
        moving: s.animationName !== "none",
        inline: inlineish.test(s.display),
        cell: /^(TD|TH|TR|TABLE|THEAD|TBODY)$/.test(el.tagName),
        code: !!el.closest("pre,code,kbd"),
        display: s.display,
      });
    }
  }

  // --- controls ---
  const controls = [
    ...root.querySelectorAll(
      "a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[tabindex]:not([tabindex='-1'])"
    )
  ]
    .filter(visible)
    .slice(0, 400)
    .map(el => {
      const r = el.getBoundingClientRect(),
        s = css(el);

      // An arrow after the words, however it is made: typed, added by CSS, or a small drawing to their right.
      const said = (el.innerText || "").trim(),
        ARROW = /[→↗➔➜⟶›»]\s*["']?$/,
        icon = [...el.querySelectorAll("svg")].pop(),
        q = icon?.getBoundingClientRect();
      const d = icon
        ? [...icon.querySelectorAll("path,polyline,line")]
            .map(p => p.getAttribute("d") || p.getAttribute("points") || "l")
            .join("")
        : "";
      const arrow =
        said.length > 1 &&
        (ARROW.test(said) ||
          ARROW.test(getComputedStyle(el, "::after").content) ||
          [...el.children].some(c => ARROW.test((c.textContent || "").trim()) && c.textContent.trim().length < 3) ||
          (q &&
            q.width >= 7 &&
            q.width <= 30 &&
            q.left > r.left + r.width * 0.4 &&
            d.length > 3 &&
            d.length < 110 &&
            !icon.querySelector("circle,rect")));
      return {
        arrow: !!arrow,
        at: where(el),
        tag: el.tagName.toLowerCase(),
        type: el.type || null,
        ...box(r),
        size: parseFloat(s.fontSize),
        inText: s.display === "inline" && !!el.closest("p,li,td,dd,figcaption,blockquote"),
        name: (
          (el.getAttribute("aria-labelledby") || "")
            .split(/\s+/)
            .map(id => document.getElementById(id)?.textContent || "")
            .join(" ")
            .trim() ||
          el.getAttribute("aria-label") ||
          el.innerText ||
          el.value ||
          el.title ||
          el.getAttribute("placeholder") ||
          el.querySelector?.("img[alt],svg[aria-label]")?.getAttribute("alt") ||
          el.querySelector?.("[aria-label]")?.getAttribute("aria-label") ||
          el.querySelector?.("svg title")?.textContent ||
          (el.labels?.[0]?.innerText) ||
          ""
        ).trim().slice(0, 60)
      };
    });

  // --- motion and stylesheet facts ---
  const script = [...document.scripts].filter(s => !s.src && !/json/.test(s.type)).map(s => s.textContent).join("\n");
  const motion = document.getAnimations({ subtree: true }).slice(0, 200).map(a => {
    let frames = [];
    try {
      frames = a.effect.getKeyframes();
    } catch {}
    const f0 = frames[0] || {},
      t = a.effect?.getComputedTiming?.() || {};
    return {
      name: a.animationName || a.transitionProperty || "script",
      loops: t.iterations === Infinity,
      fadeUp: String(f0.opacity) === "0" && /translate(Y|3d|\()/.test(f0.transform || f0.translate || ""),
      at: a.effect?.target ? where(a.effect.target) : ""
    };
  });
  return {
    title: document.title,
    lang: de.lang || "",
    viewport: !!document.querySelector("meta[name=viewport]"),
    vw: innerWidth,
    vh: innerHeight,
    // Only as far as somebody can scroll it: the body can do so by itself when the root holds the window.
    sw:
      !fast ? Math.max(de.scrollWidth, document.body.scrollWidth)
      : ruler === de && scrolls(css(document.body).overflowX) ? document.body.scrollWidth
      : innerWidth,
    sh: Math.max(de.scrollHeight, document.body.scrollHeight),
    ground: backdrop(document.body).color,
    groundImage:
      css(document.body).backgroundImage !== "none" ? css(document.body).backgroundImage.slice(0, 300) : null,
    texts,
    fields,
    pressed,
    boxes,
    shapes,
    skipped,
    controls,
    motion,
    facts: {
      twoThemes: /prefers-color-scheme:\s*(dark|light)|light-dark\(|color-scheme:\s*(light dark|dark light)/.test(sheet),
      reducedMotion: /prefers-reduced-motion/.test(sheet) || /prefers-reduced-motion/.test(script),
      focus: /:focus(-visible|-within)?\b/.test(sheet),
      killsFocus: /outline:\s*(none|0)/.test(sheet.replace(/:focus:not\(:focus-visible\)[^}]*\}/g, "")),
      revealOnScroll:
        /IntersectionObserver/.test(script) && /opacity:\s*0[;\s}]/.test(sheet) && /translate(Y|3d|\()/.test(sheet),
      pageRule: /@page/.test(sheet),
      animates: /@keyframes|animation:|requestAnimationFrame|\.animate\(/.test(sheet + script),
      scripts: script.length,
    },
  };
}

const source = `(${collect.toString()})`;

// Runs in the page. What moves along with the scrolling is taken to its end and held there, so that everything looks as it
// does to somebody who has scrolled past. What has faded or been moved off by then was on its way out. It stands as if
// nothing moved it, or as it was when it could be seen best.
function past() {
  const look = a => {
    const { target, pseudoElement } = a.effect,
      s = getComputedStyle(target, pseudoElement),
      r = target.getBoundingClientRect();
    return {
      seen: +s.opacity,
      moved: [s.transform, s.translate, s.scale, s.rotate].some(v => !/^(none|0px|0deg|1|matrix\(1, 0, 0, 1, 0, 0\))$/.test(v)),
      place: [r.left, r.top, r.right, r.bottom]
    };
  };
  for (const a of document.getAnimations()) {
    const end = a.effect?.getComputedTiming().endTime;
    // a page that does not scroll moves nothing, and then what is hidden stays hidden
    if (!a.effect?.target || !a.timeline || a.timeline === document.timeline || a.currentTime === null || !end?.value) continue;
    const at = part => {
      a.pause();
      a.currentTime = CSS.percent(end.value * part / 20);
      return look(a);
    };
    let best = 20,
      most = at(best);
    for (let part = 19; part >= 0 && most.seen < 1; part--) {
      const now = at(part);
      if (now.seen > most.seen) [best, most] = [part, now];
    }
    a.cancel();
    const still = look(a);
    if (still.seen < most.seen || (best === 20 && !(most.moved && most.place.some((v, i) => Math.abs(v - still.place[i]) > 2)))) at(best);
  }
}

export const scrolledPast = `(${past.toString()})()`;

// What cannot be seen on a page although it was scrolled through, in a window of that height.
export async function neverSeen(page, high) {
  return page.eval(`${source}(${JSON.stringify({ rules: await page.rules(), unseen: high })})`);
}

// Notes how a page looks before something on it is pressed. What it gives back is called after the press: it brings what
// has changed into sight, and tells whether anything has.
export async function beforePress(page, what) {
  const step = press => page.eval(`${source}(${JSON.stringify({ press, what })})`),
    pause = ms => new Promise(r => setTimeout(r, ms)),
    point = ({ x, y }) => page.cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, buttons: 0, button: "none" }),
    spot = await step("find");
  if (spot) await point(spot); // how it looks under the pointer is no answer to a press
  for (let i = 0; i < 2; i++) {
    await pause(250);
    await step("note");
  }
  const before = await page.shot();
  return async () => {
    const { same, moved, more, pointer } = await step("compare");
    if (moved) {
      await point(pointer);
      await pause(300);
    }
    return { same: same && before.equals(await page.shot()), more };
  };
}

export async function measure(page) {
  return page.eval(`${source}(${JSON.stringify({ rules: await page.rules() })})`);
}
