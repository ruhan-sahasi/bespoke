/* live.js: what a page needs to be worked like a thing. One loop, scenes that scrolling drives, a pointer that is answered,
   dragging with keys and weight, springs, panels that fold, solids that turn and come apart, crowds of counted marks.
   How to use it stands in references/live.md. It needs nothing else, and pack.mjs puts it inside the page. */
const live = (() => {
  const calm = matchMedia("(prefers-reduced-motion: reduce)"),
    $ = (s, at = document) => (typeof s === "string" ? at.querySelector(s) : s),
    clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
    mix = (a, b, t) => a + (b - a) * t,
    ease = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
    out = t => 1 - (1 - t) ** 3,
    over = t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2, // goes a little too far and comes back
    // the part of p between a and b, eased: 0 before a, 1 after b
    part = (p, a = 0, b = 1, how = ease) => how(clamp((p - a) / (b - a || 1e-6))),
    RAD = Math.PI / 180;

  // ---- one loop for everything
  const tasks = new Set();
  let last = 0;
  const tick = now => {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    for (const t of tasks) t(dt, now);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  // Runs fn(seconds since the last time, milliseconds) while the element is on the screen.
  function loop(target, fn) {
    const el = $(target);
    let seen = true;
    new IntersectionObserver(e => (seen = e.at(-1).isIntersecting), { rootMargin: "20%" }).observe(el);
    const t = (dt, now) => seen && fn(dt, now);
    tasks.add(t);
    return () => tasks.delete(t);
  }

  // ---- a value with weight: const x = live.spring(0); x.to(1); x.now
  function spring(start = 0, { stiff = 170, damp = 24, on } = {}) {
    const s = {
      now: start, goal: start, speed: 0,
      to(v) { s.goal = v; if (calm.matches) s.set(v); else tasks.add(step); return s; },
      set(v) { s.now = s.goal = v; s.speed = 0; on?.(v); return s; },
    };
    const step = dt => {
      for (let k = 0, n = Math.ceil(dt / 0.008), h = dt / n; k < n; k++) {
        s.speed += ((s.goal - s.now) * stiff - s.speed * damp) * h;
        s.now += s.speed * h;
      }
      if (Math.abs(s.goal - s.now) < 1e-4 * (1 + Math.abs(s.goal)) && Math.abs(s.speed) < 1e-3) {
        s.now = s.goal; s.speed = 0; tasks.delete(step);
      }
      on?.(s.now);
    };
    return s;
  }

  // ---- a scene that scrolling drives. The section grows to `length` screens and its first child stands still on the
  // screen while p goes from 0 to 1. pin: false leaves both alone, and p runs while the section passes by.
  function scene(target, { length = 2, pin = true, draw, stops = [0, 1], soft = 0.09 } = {}) {
    const el = $(target), stage = el.firstElementChild;
    if (pin) {
      el.liveStage = stage;
      el.style.height = `${length * 100}vh`;
      el.style.height = `${length * 100}svh`;
      Object.assign(stage.style, { position: "sticky", top: "0", height: "100vh" });
      stage.style.height = "100svh";
    }
    const s = { el, stage, now: -1, raw: 0, w: 0, h: 0, narrow: false, part: (a, b, how) => part(s.now, a, b, how) };
    const where = () => {
      const r = el.getBoundingClientRect(), h = stage.offsetHeight || innerHeight;
      return pin ? clamp(-r.top / Math.max(1, r.height - h)) : clamp((innerHeight - r.top) / (innerHeight + r.height));
    };
    // To the place on the page at which p is v: for a button that says “next”, or for keys.
    s.go = v => scrollTo({
      top: scrollY + el.getBoundingClientRect().top + v * (el.offsetHeight - stage.offsetHeight),
      behavior: calm.matches ? "auto" : "smooth",
    });
    let size = "";
    tasks.add(dt => {
      const r = el.getBoundingClientRect(), near = r.bottom > -innerHeight && r.top < 2 * innerHeight;
      if (!near && s.now >= 0) return;
      s.raw = where();
      let p = s.now < 0 ? s.raw : s.now + (s.raw - s.now) * (1 - Math.exp(-dt / soft));
      if (Math.abs(s.raw - p) < 4e-4) p = s.raw;
      if (calm.matches) p = stops.reduce((a, b) => (Math.abs(b - s.raw) < Math.abs(a - s.raw) ? b : a));
      const now = `${innerWidth} ${innerHeight}`;
      if (p === s.now && now === size) return;
      size = now; s.now = p; s.w = stage.clientWidth; s.h = stage.clientHeight; s.narrow = innerWidth <= 760;
      draw?.(p, s);
    });
    return s;
  }

  // ---- where the pointer is, seen from an element: x and y from -1 to 1, softly. A thumb on it counts as one, and can still
  // scroll the page. Without a pointer it drifts a little.
  function look(target, { idle = 0.3, soft = 0.12, far = 1 } = {}) {
    const el = $(target), s = { x: 0, y: 0, over: false };
    let gx = 0, gy = 0, here = false;
    const hear = e => {
      if (e.pointerType === "touch" && !el.contains(e.target)) return;
      const r = (el.liveStage || el).getBoundingClientRect(); // of a scene, what stands on the screen
      gx = clamp((e.clientX - r.left - r.width / 2) / (r.width / 2) / far, -1, 1);
      gy = clamp((e.clientY - r.top - r.height / 2) / (r.height / 2) / far, -1, 1);
      s.over = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      here = true;
    };
    el.style.touchAction ||= "pan-y";
    for (const n of ["pointermove", "pointerdown"]) addEventListener(n, hear, { passive: true });
    for (const n of ["pointerup", "pointercancel"]) addEventListener(n, e => { if (e.pointerType === "touch") here = s.over = false; });
    document.documentElement.addEventListener("pointerleave", () => { here = s.over = false; });
    loop(el, (dt, now) => {
      const drift = calm.matches || here ? 0 : idle, k = 1 - Math.exp(-dt / soft);
      s.x += ((here ? gx : drift * Math.sin(now / 1700)) - s.x) * k;
      s.y += ((here ? gy : drift * 0.6 * Math.sin(now / 2300 + 1)) - s.y) * k;
    });
    return s;
  }

  // ---- a thing that is dragged, by hand or with the arrow keys. It has weight, and it says its value to a screen reader.
  function drag(target, { axis = "x", range = [0, 1], start = range[0], size, step = 0, snap, label, say, on } = {}) {
    const el = $(target), [lo, hi] = range, keys = step || (hi - lo) / 20,
      flat = axis === "x" ? "clientX" : "clientY",
      tell = v => {
        el.setAttribute("aria-valuenow", +v.toFixed(3));
        if (say) el.setAttribute("aria-valuetext", say(v));
      },
      rest = v => {
        if (snap) return snap.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
        return step ? lo + Math.round((v - lo) / step) * step : v;
      };
    let held = null, sent = null;
    const s = spring(start, { on: v => { s.value = clamp(v, lo, hi); if (s.value !== sent) on?.((sent = s.value), s); } });
    s.value = start;
    const to = v => { const g = clamp(rest(v), lo, hi); tell(g); s.to(g); };
    s.go = to;
    el.setAttribute("role", "slider");
    if (!el.hasAttribute("tabindex")) el.tabIndex = 0;
    if (label) el.setAttribute("aria-label", label);
    if (axis === "y") el.setAttribute("aria-orientation", "vertical");
    el.setAttribute("aria-valuemin", lo); el.setAttribute("aria-valuemax", hi);
    tell(start);
    Object.assign(el.style, { touchAction: axis === "x" ? "pan-y" : "pan-x", cursor: "grab", userSelect: "none" });
    el.addEventListener("pointerdown", e => {
      if (e.button) return;
      try { el.setPointerCapture(e.pointerId); } catch { /* a press that a script made has no pointer to hold */ }
      el.style.cursor = "grabbing";
      const r = el.getBoundingClientRect();
      held = { from: e[flat], v: s.value, len: size || (axis === "x" ? r.width : r.height), t: e.timeStamp, at: e[flat], speed: 0 };
      s.down = true;
    });
    el.addEventListener("pointermove", e => {
      if (!held) return;
      const dt = Math.max(1, e.timeStamp - held.t);
      held.speed = mix(held.speed, (e[flat] - held.at) / dt, 0.4);
      held.t = e.timeStamp; held.at = e[flat];
      s.set(clamp(held.v + ((e[flat] - held.from) / held.len) * (hi - lo) * (axis === "y" ? -1 : 1), lo, hi));
    });
    const let_go = () => {
      if (!held) return;
      const v = s.value + ((held.speed * 160) / held.len) * (hi - lo) * (axis === "y" ? -1 : 1);
      held = null; s.down = false; el.style.cursor = "grab";
      to(v);
    };
    for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(n, let_go);
    el.addEventListener("keydown", e => {
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key];
      const v = d ? s.goal + d * keys : e.key === "Home" ? lo : e.key === "End" ? hi : null;
      if (v === null) return;
      e.preventDefault();
      to(v);
    });
    queueMicrotask(() => on?.(start, s));
    return s;
  }

  // ---- figures that run to their new value, lines that draw themselves, outlines that turn into one another
  function count(target, to, { time = 0.6, as = v => Math.round(v).toLocaleString("en-US") } = {}) {
    const el = $(target), from = el.liveValue ?? to;
    el.liveValue = to;
    el.liveStop?.();
    if (calm.matches || from === to) return void (el.textContent = as(to));
    let t = 0;
    const step = dt => {
      t = Math.min(1, t + dt / time);
      el.textContent = as(t === 1 ? to : mix(from, to, out(t)));
      if (t === 1) tasks.delete(step);
    };
    el.liveStop = () => tasks.delete(step);
    tasks.add(step);
  }
  function trace(paths, p, { overlap = 0.5 } = {}) {
    const all = typeof paths === "string" ? [...document.querySelectorAll(paths)] : [...paths],
      each = 1 / (1 + (all.length - 1) * (1 - overlap));
    all.forEach((el, i) => {
      const q = clamp((p - i * each * (1 - overlap)) / each);
      el.setAttribute("pathLength", 1);
      el.style.strokeDasharray = "1 1.01";
      el.style.strokeDashoffset = 1 - q;
      el.style.visibility = q ? "visible" : "hidden"; // a round cap would show as a dot
    });
  }
  function morph(target, a, b, n = 180) {
    const el = $(target), ruler = document.createElementNS("http://www.w3.org/2000/svg", "path"),
      points = d => {
        ruler.setAttribute("d", d);
        const all = ruler.getTotalLength();
        return Array.from({ length: n }, (_, i) => { const q = ruler.getPointAtLength((all * i) / n); return [q.x, q.y]; });
      },
      A = points(a);
    let B = points(b);
    const turning = P => P.reduce((s, [x, y], i) => { const [u, v] = P[(i + 1) % n]; return s + x * v - u * y; }, 0);
    if (turning(A) * turning(B) < 0) B.reverse();
    let best = 0, least = Infinity;
    for (let k = 0; k < n; k += 3) {
      let d = 0;
      for (let i = 0; i < n; i += 6) d += (A[i][0] - B[(i + k) % n][0]) ** 2 + (A[i][1] - B[(i + k) % n][1]) ** 2;
      if (d < least) [least, best] = [d, k];
    }
    B = B.map((_, i) => B[(i + best) % n]);
    return p => el.setAttribute("d", `M${A.map(([x, y], i) => `${mix(x, B[i][0], p).toFixed(1)} ${mix(y, B[i][1], p).toFixed(1)}`).join("L")}Z`);
  }

  // ---- panels joined at their edges, with real words on them: boxes, books, maps, cards, tents
  // live.fold("#carton", { name: "front", w: 300, h: 200, on: "#front", kids: [{ name: "lid", side: "top", w: 300, h: 120 }] })
  function fold(target, tree, { eye = 1400, light = [-0.4, -0.7, 0.6], shade = "#000", deep = 0.5 } = {}) {
    if (!$("style[data-live]")) {
      const css = document.createElement("style");
      css.dataset.live = "";
      css.textContent = `.live-rig,.live-panel{position:absolute;transform-style:preserve-3d}.live-panel{box-sizing:border-box}
.live-panel>.live-face{position:absolute;inset:0;overflow:hidden;backface-visibility:hidden}
.live-panel>.live-face.back{transform:rotateY(180deg)}
.live-panel>.live-face::after{content:"";position:absolute;inset:0;pointer-events:none;background:var(--live-shade);opacity:var(--dark,0)}`;
      document.head.append(css);
    }
    const el = $(target), rig = document.createElement("div"), all = {}, list = [],
      L = Math.hypot(...light);
    rig.className = "live-rig";
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    el.style.perspective = `${eye}px`;
    el.style.setProperty("--live-shade", shade);
    const face = (what, back) => {
      const f = document.createElement("div");
      f.className = `live-face${back ? " back" : ""}`;
      if (what?.nodeType) f.append(what);
      else if (/^[#.]/.test(what || "")) f.append($(what));
      else f.innerHTML = what || "";
      return f;
    };
    const make = (t, into, up) => {
      const d = document.createElement("div"), side = t.side;
      d.className = "live-panel";
      Object.assign(d.style, { width: `${t.w}px`, height: `${t.h}px` });
      if (up) {
        const along = t.shift || 0;
        Object.assign(d.style, side === "right" ? { left: "100%", top: `${along}px`, transformOrigin: "0 50%" }
          : side === "left" ? { right: "100%", top: `${along}px`, transformOrigin: "100% 50%" }
          : side === "top" ? { bottom: "100%", left: `${along}px`, transformOrigin: "50% 100%" }
          : { top: "100%", left: `${along}px`, transformOrigin: "50% 0" });
      } else Object.assign(d.style, { left: `${-t.w / 2}px`, top: `${-t.h / 2}px` });
      const f = face(t.on), b = face(t.back, true);
      if (t.fill) f.style.background = t.fill;
      b.style.background = t.inside || t.fill || "";
      d.append(f, b);
      into.append(d);
      const turnAxis = side === "left" || side === "right" ? "Y" : "X", sign = side === "right" || side === "top" ? 1 : -1;
      const me = {
        el: d, face: f, inside: b, up, deg: 0,
        // 0 lies flat with its neighbour, 90 stands away from you, -90 comes towards you
        bend(v) { me.deg = v; if (up) d.style.transform = `rotate${turnAxis}(${sign * v}deg)`; dirty = true; return me; },
        get matrix() {
          const own = new DOMMatrix().rotateAxisAngle(turnAxis === "X" ? 1 : 0, turnAxis === "Y" ? 1 : 0, 0, up ? sign * me.deg : 0);
          return up ? up.matrix.multiply(own) : own;
        },
      };
      list.push(me);
      if (t.name) all[t.name] = me;
      for (const k of t.kids || []) make(k, d, me);
      return me;
    };
    let dirty = true, turn = [0, 0, 0];
    el.append(rig);
    make(tree, rig, null);
    // Each panel is darkened by how far it turns away from the light, so that the eye reads the fold.
    const light_up = () => {
      if (!dirty) return;
      dirty = false;
      const world = new DOMMatrix().rotateAxisAngle(1, 0, 0, turn[0]).rotateAxisAngle(0, 1, 0, turn[1]).rotateAxisAngle(0, 0, 1, turn[2]);
      for (const p of list) {
        const m = world.multiply(p.matrix), dot = (m.m31 * light[0] + m.m32 * light[1] + m.m33 * light[2]) / L,
          flat = light[2] / L;
        p.face.style.setProperty("--dark", (clamp((flat - dot) / (1 + flat)) * deep).toFixed(3));
        p.inside.style.setProperty("--dark", (clamp((flat + dot) / (1 + flat)) * deep).toFixed(3));
      }
    };
    tasks.add(light_up);
    return Object.assign(all, {
      rig, all: list,
      // where its middle stands in the element, how large, and how it is turned, in degrees
      view({ x = 0, y = 0, size = 1, tilt = 0, turn: t = 0, roll = 0 } = {}) {
        rig.style.transform = `translate(${x}px,${y}px) scale(${size}) rotateX(${tilt}deg) rotateY(${t}deg) rotateZ(${roll}deg)`;
        turn = [tilt, t, roll];
        dirty = true;
      },
    });
  }

  // ---- solids drawn in a few flat tones and an ink line on a canvas. They turn, change shape and come apart.
  function space(target, { eye = 1100, light = [-0.5, -0.8, 0.7], tones = ["#ffffff", "#cccccc", "#888888"], ink = "#000000", line = 1.6, crease = 34 } = {}) {
    const cv = $(target), g = cv.getContext("2d"), parts = [], L = Math.hypot(...light), lit = light.map(v => v / L);
    let W = 0, H = 0, dpr = 1, tilt = -18, turn = 28, size = 1, cx = 0, cy = 0, floor = null, drawn = [];
    const fit = () => {
      const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1);
      if (w === W && h === H && d === dpr) return;
      W = w; H = h; dpr = d; cv.width = w * d; cv.height = h * d;
    };
    const rot = ([x, y, z], rx, ry, rz) => {
      let c = Math.cos(rz), s = Math.sin(rz); [x, y] = [x * c - y * s, x * s + y * c];
      c = Math.cos(ry); s = Math.sin(ry); [x, z] = [x * c + z * s, -x * s + z * c];
      c = Math.cos(rx); s = Math.sin(rx); [y, z] = [y * c - z * s, y * s + z * c];
      return [x, y, z];
    };
    const stood = (p, v) => {
        const q = rot([v[0] * p.k[0], v[1] * p.k[1], v[2] * p.k[2]], p.r[0] * RAD, p.r[1] * RAD, p.r[2] * RAD);
        return [q[0] + p.o[0], q[1] + p.o[1], q[2] + p.o[2]];
      },
      seen = q => rot(q, tilt * RAD, turn * RAD, 0),
      world = (p, v) => seen(stood(p, v)),
      glow = n => clamp((n[0] * lit[0] + n[1] * lit[1] + n[2] * lit[2] + 0.35) / 1.35),
      // the piece of a polygon in which it is no lighter than the limit
      darker = (P, B, limit) => {
        const Q = [];
        P.forEach((a, i) => {
          const j = (i + 1) % P.length, b = P[j], x = B[i] - limit, y = B[j] - limit;
          if (x <= 0) Q.push(a);
          if (x < 0 !== y < 0 && x !== y) { const t = x / (x - y); Q.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
        });
        return Q;
      },
      fill = (P, c) => {
        if (P.length < 3) return;
        g.beginPath();
        P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
        g.fillStyle = g.strokeStyle = c;
        g.fill();
        g.stroke(); // closes the hairlines between neighbours
      };
    // y grows downwards and z comes towards the eye, as on the screen
    const flat = ([x, y, z]) => { const f = (eye ? eye / Math.max(40, eye - z * size) : 1) * size; return [cx + x * f, cy + y * f]; };
    const add = (mesh, o = {}) => {
      const p = {
        ...mesh, tones: o.tones || (o.colour ? [o.colour] : tones), ink: o.ink ?? ink, line: o.line ?? line, open: !!o.open, paint: o.paint, name: o.name,
        o: [0, 0, 0], r: [0, 0, 0], k: [1, 1, 1], shown: 1, lift: o.lift || 0, smooth: o.smooth ?? mesh.smooth,
        at(x = 0, y = 0, z = 0) { p.o = [x, y, z]; return p; },
        turn(x = 0, y = 0, z = 0) { p.r = [x, y, z]; return p; },
        size(x, y = x, z = x) { p.k = [x, y, z]; return p; },
        show(v) { p.shown = v; return p; },
      };
      const edges = new Map();
      p.f.forEach((f, i) => f.forEach((a, k) => {
        const b = f[(k + 1) % f.length], key = a < b ? `${a} ${b}` : `${b} ${a}`;
        edges.get(key)?.push(i) || edges.set(key, [i]);
      }));
      p.next = p.f.map((f, i) => f.map((a, k) => {
        const b = f[(k + 1) % f.length], e = edges.get(a < b ? `${a} ${b}` : `${b} ${a}`);
        return e.length > 1 ? (e[0] === i ? e[1] : e[0]) : -1;
      }));
      parts.push(p);
      return p;
    };
    const s = {
      canvas: cv, parts,
      // x, y: where its middle stands on the canvas, from 0 to 1. size: canvas pixels for one unit
      view({ tilt: a = tilt, turn: b = turn, size: c = size, x = 0.5, y = 0.5 } = {}) { fit(); tilt = a; turn = b; size = c; cx = W * x; cy = H * y; return s; },
      // a tone made of lines or dots, for systems that shade that way: tones: ["#fff", s.hatch({ gap: 7 }), s.hatch({ gap: 4 })]
      hatch({ ink: c = ink, ground = "#fff", gap = 6, line: w = 1.4, angle = 45, dots = false } = {}) {
        const t = document.createElement("canvas"), k = 4, q = t.getContext("2d");
        t.width = t.height = gap * k;
        q.scale(k, k);
        if (ground) { q.fillStyle = ground; q.fillRect(0, 0, gap, gap); }
        q.fillStyle = c;
        if (dots) { q.beginPath(); q.arc(gap / 2, gap / 2, w, 0, 7); q.fill(); } else q.fillRect(0, (gap - w) / 2, gap, w);
        const made = g.createPattern(t, "repeat");
        made.setTransform(new DOMMatrix().rotate(angle).scale(1 / k));
        return made;
      },
      // the part under a point of the window (event.clientX, event.clientY), or null
      hit(x, y) {
        const r = cv.getBoundingClientRect();
        x -= r.left; y -= r.top;
        for (let i = drawn.length - 1; i >= 0; i--) {
          const { p, f, S } = drawn[i];
          let inside = false;
          for (let a = 0, b = f.length - 1; a < f.length; b = a++) {
            const [ax, ay] = S[f[a]], [bx, by] = S[f[b]];
            if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
          }
          if (inside) return p;
        }
        return null;
      },
      // the height at which it stands, and the colour of the shadow it throws there. null takes it away
      ground(y, colour = "#00000033") { floor = y === null ? null : { y, colour }; return s; },
      // turned on a lathe: [[radius, height], …] from the top down. shape(profile) gives it another one with as many points
      turned(profile, o = {}) {
        const n = o.n || 40, ring = P => P.flatMap(([r, y]) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI; return [Math.max(r, 0.01) * Math.cos(a), y, Math.max(r, 0.01) * Math.sin(a)]; })),
          f = [];
        for (let j = 0; j < profile.length - 1; j++) for (let i = 0; i < n; i++) f.push([j * n + i, (j + 1) * n + i, (j + 1) * n + ((i + 1) % n), j * n + ((i + 1) % n)]);
        if (!o.open) f.push(Array.from({ length: n }, (_, i) => i), Array.from({ length: n }, (_, i) => profile.length * n - 1 - i));
        const p = add({ v: ring(profile), f, smooth: true }, o);
        p.shape = P => { p.v = ring(P); return p; };
        return p;
      },
      box(w, h, d, o) {
        const [x, y, z] = [w / 2, h / 2, d / 2];
        return add({ v: [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z], [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z]],
          f: [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [4, 5, 1, 0], [3, 2, 6, 7]] }, o);
      },
      // an outline pushed into depth: [[x, y], …], in order round the edge
      pushed(outline, depth, o) {
        const area = outline.reduce((t, [x, y], i) => { const [u, v] = outline[(i + 1) % outline.length]; return t + x * v - u * y; }, 0),
          P = area < 0 ? [...outline].reverse() : outline, n = P.length, z = depth / 2;
        return add({ v: [...P.map(([x, y]) => [x, y, z]), ...P.map(([x, y]) => [x, y, -z])],
          f: [P.map((_, i) => i), P.map((_, i) => 2 * n - 1 - i), ...P.map((_, i) => [(i + 1) % n, i, n + i, n + ((i + 1) % n)])] }, o);
      },
      // a rod or a cord along points [[x, y, z], …]
      tube(line3, r, o = {}) {
        const n = o.n || 12, v = [], f = [], P = line3;
        if (!o.straight && P.length > 2) // round its corners
          line3 = P.flatMap((p, i) => i === P.length - 1 ? [p] : Array.from({ length: 6 }, (_, k) => {
            const t = k / 6, a = P[Math.max(0, i - 1)], b = P[i + 1], c = P[Math.min(P.length - 1, i + 2)];
            return p.map((x, d) => 0.5 * (2 * x + (b[d] - a[d]) * t + (2 * a[d] - 5 * x + 4 * b[d] - c[d]) * t * t + (3 * x - a[d] - 3 * b[d] + c[d]) * t ** 3));
          }));
        let u = null;
        line3.forEach((p, j) => {
          const a = line3[Math.max(0, j - 1)], b = line3[Math.min(line3.length - 1, j + 1)];
          let d = b.map((x, i) => x - a[i]); const l = Math.hypot(...d) || 1; d = d.map(x => x / l);
          u ||= Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
          const e = u[0] * d[0] + u[1] * d[1] + u[2] * d[2];
          u = u.map((x, i) => x - e * d[i]);
          const m = Math.hypot(...u) || 1; u = u.map(x => x / m);
          const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
          for (let i = 0; i < n; i++) { const t = (i / n) * 2 * Math.PI; v.push(p.map((x, k) => x + r * (Math.cos(t) * u[k] + Math.sin(t) * w[k]))); }
        });
        for (let j = 0; j < line3.length - 1; j++) for (let i = 0; i < n; i++) f.push([j * n + i, j * n + ((i + 1) % n), (j + 1) * n + ((i + 1) % n), (j + 1) * n + i]);
        f.push(Array.from({ length: n }, (_, i) => n - 1 - i), Array.from({ length: n }, (_, i) => (line3.length - 1) * n + i));
        return add({ v, f, smooth: true }, o);
      },
      // any other solid: corners, and faces as lists of corners
      solid(v, f, o) { return add({ v, f }, o); },
      // where a point of a part is on the canvas, in CSS pixels, for a label or a leader line
      where(p, v = [0, 0, 0]) { return flat(world(p, v)); },
      draw() {
        fit();
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, W, H);
        g.lineJoin = g.lineCap = "round";
        g.lineWidth = 0.7;
        if (floor) { // thrown along the light, which stays where it is while the thing turns
          let d = rot(lit.map(v => -v), -tilt * RAD, 0, 0);
          d = rot(d, 0, -turn * RAD, 0);
          if (d[1] > 0.08)
            for (const p of parts) {
              if (p.shown <= 0) continue;
              const S = p.v.map(v => { const q = stood(p, v), t = Math.max(0, (floor.y - q[1]) / d[1]); return flat(seen([q[0] + d[0] * t, floor.y, q[2] + d[2] * t])); });
              g.fillStyle = floor.colour;
              g.beginPath();
              for (const f of p.f) {
                let ar = 0;
                f.forEach((k, i) => { const [x, y] = S[k], [q, r] = S[f[(i + 1) % f.length]]; ar += x * r - q * y; });
                (ar > 0 ? f : [...f].reverse()).forEach((k, i) => (i ? g.lineTo(...S[k]) : g.moveTo(...S[k])));
                g.closePath();
              }
              g.fill();
            }
        }
        const all = [], sharp = Math.cos(crease * RAD);
        for (const p of parts) {
          if (p.shown <= 0) continue;
          p.round ||= p.smooth && p.v.map((_, k) => p.f.flatMap((f, i) => (f.length < 5 && f.includes(k) ? [i] : [])));
          const V = p.v.map(v => world(p, v)), S = V.map(flat), front = [], N = [];
          p.f.forEach((f, i) => {
            const a = V[f[0]], b = V[f[1]], c = V[f[Math.min(2, f.length - 1)]], d = V[f[f.length - 1]];
            let u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
            if (Math.hypot(...u) < 0.05) u = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
            const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
            N[i] = n.map(x => x / l);
            let ar = 0;
            for (let k = 0; k < f.length; k++) { const [x, y] = S[f[k]], [q, r] = S[f[(k + 1) % f.length]]; ar += x * r - q * y; }
            front[i] = ar > 0;
          });
          p.f.forEach((f, i) => {
            if (!front[i] && !p.open) return;
            let z = 0; for (const k of f) z += V[k][2];
            all.push({ p, i, f, S, N, front, z: z / f.length + p.lift });
          });
        }
        all.sort((a, b) => a.z - b.z);
        drawn = all;
        for (const { p, i, f, S, N, front } of all) {
          const T = (p.paint && p.paint(i, p.f.length)) || p.tones, set = typeof T === "string" ? [T] : T, m = set.length,
            P = f.map(k => S[k]), side = front[i] ? 1 : -1, which = b => Math.min(m - 1, Math.floor((1 - b) * m));
          g.globalAlpha = p.shown;
          g.lineWidth = 0.7;
          if (p.round && f.length < 5 && m > 1) { // the edge between two tones runs smoothly across the faces
            const B = f.map(k => {
              const n = [0, 0, 0];
              for (const j of p.round[k]) if (N[i][0] * N[j][0] + N[i][1] * N[j][1] + N[i][2] * N[j][2] > sharp) for (let d = 0; d < 3; d++) n[d] += N[j][d] * side;
              const l = Math.hypot(...n) || 1;
              return glow(n.map(x => x / l));
            }), lo = Math.min(...B.map(which)), hi = Math.max(...B.map(which));
            fill(P, set[lo]);
            for (let t = lo + 1; t <= hi; t++) fill(darker(P, B, 1 - t / m), set[t]);
          } else fill(P, set[which(glow(N[i].map(x => x * side)))]);
          if (!p.line) continue;
          g.strokeStyle = p.ink;
          f.forEach((a, k) => {
            const j = p.next[i][k], c = f[(k + 1) % f.length];
            const rim = j < 0 || front[j] !== front[i],
              fold = !rim && N[i][0] * N[j][0] + N[i][1] * N[j][1] + N[i][2] * N[j][2] < sharp;
            if (!rim && !fold) return;
            g.lineWidth = rim ? p.line * 1.5 : p.line * 0.8;
            g.beginPath(); g.moveTo(...S[a]); g.lineTo(...S[c]); g.stroke();
          });
        }
        g.globalAlpha = 1;
        return s;
      },
    };
    fit();
    return s;
  }

  // ---- counted things that move from one arrangement to the next, each mark one of them
  // const c = live.crowd("#people", { count: 212, mark: (g, i, r) => g.arc(0, 0, r, 0, 7) }); c.place("rows", (i, w, h) => [x, y, radius])
  function crowd(target, { count: n, mark, colour = "#000", size = 5, spread = 0.5 } = {}) {
    const cv = $(target), g = cv.getContext("2d"), ways = {}, seat = [];
    let W = 0, H = 0, dpr = 1, a = null, b = null, p = 1, anim = null;
    for (let i = 0; i < n; i++) seat.push({ late: ((i * 0.618034) % 1) * spread });
    const where = (way, i) => { const [x, y, r = size, t = 0, c = null] = ways[way](i, W, H, n); return [x, y, r, t, c]; };
    const draw = () => {
      const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1);
      if (w !== W || h !== H || d !== dpr) { W = w; H = h; dpr = d; cv.width = w * d; cv.height = h * d; }
      if (!a) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      for (let i = 0; i < n; i++) {
        const q = ease(clamp((p * (1 + spread) - seat[i].late) / 1)), A = where(a, i), B = where(b, i),
          bow = Math.sin(q * Math.PI) * Math.min(60, Math.hypot(B[0] - A[0], B[1] - A[1]) * 0.12) * (i % 2 ? 1 : -1);
        const x = mix(A[0], B[0], q), y = mix(A[1], B[1], q) - Math.abs(bow), r = mix(A[2], B[2], q), t = mix(A[3], B[3], q);
        seat[i].x = x; seat[i].y = y; seat[i].r = r;
        g.save();
        g.translate(x, y); g.rotate(t);
        g.fillStyle = (q > 0.5 ? B[4] : A[4]) || (typeof colour === "function" ? colour(i) : colour);
        g.beginPath();
        if (mark) mark(g, i, r); else g.arc(0, 0, r, 0, 7);
        g.fill();
        g.restore();
      }
    };
    new ResizeObserver(draw).observe(cv);
    return {
      marks: seat, draw,
      place(name, fn) { ways[name] = fn; if (!a) { a = b = name; } draw(); return this; },
      between(from, to, q) { anim && tasks.delete(anim); a = from; b = to; p = clamp(q); draw(); return this; }, // for scrolling
      to(name, { time = 1.1 } = {}) { // for a press
        anim && tasks.delete(anim);
        a = p < 0.5 ? a : b; b = name;
        if (calm.matches) { p = 1; draw(); return this; }
        p = 0;
        anim = dt => { p = Math.min(1, p + dt / time); draw(); if (p === 1) tasks.delete(anim); };
        tasks.add(anim);
        return this;
      },
      at(x, y, far = 14) { let k = -1, m = far; seat.forEach((s, i) => { const d = Math.hypot(s.x - x, s.y - y) - s.r; if (d < m) [m, k] = [d, i]; }); return k; },
    };
  }

  return { get still() { return calm.matches; }, clamp, mix, ease, out, over, part, loop, spring, scene, look, drag, count, trace, morph, fold, space, crowd };
})();
