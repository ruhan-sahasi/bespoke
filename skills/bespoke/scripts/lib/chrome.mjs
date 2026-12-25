// Drives an installed Chrome over the DevTools protocol. No dependencies: Node 22+ has WebSocket built in.
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, statSync,
  writeFileSync
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { unescape } from "node:querystring"; // unlike decodeURIComponent it takes a % that is no code

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Whichever comes first. The clock is stopped either way, because no script ends while one is running.
const within = async (ms, wanted, otherwise) => {
  let clock;
  const over = new Promise(r => { clock = setTimeout(r, ms, otherwise); });
  try {
    return await Promise.race([wanted, over]);
  } finally {
    clearTimeout(clock);
  }
};

// How long to wait for one answer from the page. A script that never ends would otherwise hold everything up for good.
const PATIENCE = Number(process.env.BESPOKE_PATIENCE) || 90_000;

const { PROGRAMFILES, LOCALAPPDATA } = process.env,
  PROGRAMFILES_X86 = process.env["PROGRAMFILES(X86)"];

// On a Mac the application itself will do: the program lies inside it, under the same name.
const program = p => (p && /\.app\/?$/.test(p) ? join(p, "Contents/MacOS", basename(p, ".app")) : p);

const CANDIDATES = [
  program(process.env.CHROME_PATH),
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  join(homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
  "/opt/google/chrome/chrome",
  "/usr/bin/microsoft-edge",
  "/usr/bin/microsoft-edge-stable",
  "/opt/microsoft/msedge/msedge",
  "/usr/bin/brave-browser",
  "/usr/bin/brave-browser-stable",
  "/usr/bin/brave",
  "/snap/bin/brave",
  "/opt/brave.com/brave/brave-browser",
  // On Windows a browser is installed for everybody or for one person.
  ...["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe", "BraveSoftware/Brave-Browser/Application/brave.exe"]
    .flatMap(exe => [PROGRAMFILES, PROGRAMFILES_X86, LOCALAPPDATA].map(shelf => shelf && join(shelf, exe))),
];

// Copies that Playwright and Puppeteer keep, newest first. Cloud sandboxes often have only one of these.
const ls = d => {
  try {
    return readdirSync(d);
  } catch {
    return [];
  }
};

export function bundledChromes(home = homedir(), extra = ["/opt/pw-browsers", process.env.PLAYWRIGHT_BROWSERS_PATH]) {
  const bins = [
    "chrome-linux/chrome", "chrome-linux64/chrome", "chrome-linux/headless_shell",
    "chrome-headless-shell-linux64/chrome-headless-shell", "chrome-win/chrome.exe", "chrome-win64/chrome.exe",
    ...["chrome-mac", "chrome-mac-arm64", "chrome-mac-x64"].flatMap(d => [
      `${d}/Chromium.app/Contents/MacOS/Chromium`,
      `${d}/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
      `${d}/headless_shell`
    ])
  ];
  const newest = (a, b) => b.localeCompare(a, undefined, { numeric: true });
  const shelves = [
    ...extra,
    join(home, ".cache/ms-playwright"),
    join(home, "Library/Caches/ms-playwright"),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "ms-playwright"),
    join(home, ".cache/puppeteer/chrome"),
    join(home, ".cache/puppeteer/chrome-headless-shell")
  ].filter(Boolean);
  return shelves
    .flatMap(d =>
      ls(d)
        .filter(f => /^(chromium|chrome|linux|mac|win)/.test(f))
        .sort((a, b) => /headless/.test(a) - /headless/.test(b) || newest(a, b))
        .flatMap(f => bins.map(x => join(d, f, x)))
    )
    .filter(p => existsSync(p));
}

export function findChrome() {
  return CANDIDATES.filter(Boolean).find(p => existsSync(p)) ?? bundledChromes()[0] ?? null;
}

// At most SLOTS copies of Chrome run at once across processes, so several designs can be checked side by side
// on a small laptop without starving it.
const SLOTS = Math.max(1, Number(process.env.BESPOKE_SLOTS) || 2);

const running = pid => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM"; // it is there, and somebody else's
  }
};

export async function takeSlot(dir = join(tmpdir(), "bespoke-slots"), slots = SLOTS, pause = 250, patience = 6000) {
  const mine = String(process.pid),
    owner = slot => {
      try {
        return readFileSync(join(slot, "pid"), "utf8");
      } catch {
        return "";
      }
    },
    since = Date.now(),
    deadline = since + 180_000;
  let told = false;

  while (Date.now() < deadline) {
    for (let i = 0; i < slots; i++) {
      const slot = join(dir, String(i));
      try {
        mkdirSync(dir, { recursive: true });
        mkdirSync(slot);
        writeFileSync(join(slot, "pid"), mine);
        await sleep(20); // another process may have been clearing this place away as it was taken
        if (owner(slot) === mine)
          return () => {
            if (owner(slot) === mine) rmSync(slot, { recursive: true, force: true });
          };
      } catch { /* taken, or cleared from under us */ }

      // Free a place whose owner has died.
      const pid = Number(owner(slot));
      if (pid === process.pid) continue;
      const alive = pid > 0 && running(pid);

      let age = 0;
      try {
        age = Date.now() - statSync(slot).mtimeMs;
      } catch {}
      if (!alive && (pid || age > 5000) && Number(owner(slot)) === pid)
        try {
          rmSync(slot, { recursive: true, force: true });
        } catch {}
    }
    if (!told && Date.now() - since > patience) {
      told = true; // a wait that says nothing looks like a program that hangs
      console.error("Other pages are being pictured on this computer right now. This one waits for its turn.");
    }
    await sleep(pause);
  }
  return () => {};
}

// Chrome sometimes answers a request for a tall picture before its own hidden window has grown to fit, and the first strip
// comes back repeated all the way down. The strip is as tall as the real window. Runs in the page: returns the height of
// the repeat, or 0. `inside` is the real window's height in this picture's pixels.
export async function repeats(b64, type, inside = 0) {
  try {
    const raw = atob(b64),
      bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const im = await createImageBitmap(new Blob([bytes], { type }));
    if (inside && im.height > inside * 1.3) { // is every row the same as the one a window's height below it?
      const W = im.width,
        H = Math.min(im.height, Math.round(inside * 2)),
        pen = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
      pen.drawImage(im, 0, 0);
      const d = pen.getImageData(0, 0, W, H).data;
      for (const p of [Math.round(inside), Math.round(inside) - 1, Math.round(inside) + 1]) {
        let ink = 0,
          off = 0;
        for (let y = 0; y < p && y + p < H; y += 2)
          for (let x = 0; x < W * 4; x += 8) {
            const a = y * W * 4 + x;
            if (Math.abs(d[a] - d[y * W * 4]) > 40) {
              ink++;
              if (Math.abs(d[a] - d[a + p * W * 4]) > 70) off++;
            }
          }
        if (ink > 200 && off / ink < 0.015) return p;
      }
    }

    const W = 48,
      H = Math.min(6000, im.height),
      pen = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
    pen.drawImage(im, 0, 0, W, H);
    const d = pen.getImageData(0, 0, W, H).data;

    const apart = (a, b) => {
      let s = 0;
      for (let i = 0; i < W * 4; i += 4)
        s += Math.abs(d[a * W * 4 + i] - d[b * W * 4 + i]) + Math.abs(d[a * W * 4 + i + 1] - d[b * W * 4 + i + 1]);
      return s / W;
    };

    const rows = [];
    for (let y = 0; y < H - 40; y += Math.max(1, Math.floor(H / 240)))
      if (apart(y, y + 37) > 8) rows.push(y); // rows with something on them
    for (let p = 90; rows.length >= 25 && p < H / 2; p++) {
      let same = 0,
        all = 0;
      for (const y of rows)
        if (y + p < H) {
          all++;
          if (apart(y, y + p) < 5) same++;
          if (all > 12 && same / all < 0.7) break;
        }
      if (all >= 20 && same / all > 0.93) return p;
    }
  } catch {}
  return 0;
}

// Presses one thing after another in a page, and returns the first that is not there.
export async function pressAll(page, presses) {
  for (const what of presses) {
    const pause = /^wait\s+(\d+(?:\.\d+)?)\s*s?$/i.exec(what);
    if (pause) {
      await sleep(Math.min(+pause[1], 60) * 1000);
      continue;
    }
    const spot = await page.eval(`(what => {
      let el = null;
      try { el = [...document.querySelectorAll(what)].find(e => e.getClientRects().length); } catch {}
      if (!el) return null;
      let r = el.getBoundingClientRect();
      if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) {
        el.scrollIntoView({ block: "center", behavior: "instant" });
        r = el.getBoundingClientRect();
      }
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })(${JSON.stringify(what)})`);
    if (!spot) return what;
    await page.press(spot.x, spot.y);
    await sleep(450); // long enough for the usual movement to finish
  }
  return null;
}

// A browser that never opened, or died half way, is mostly a computer short of memory and not a fault in the piece. So
// the command that needed it is run once more, from the start.
class NoBrowser extends Error {}
class Unusable extends Error {} // no second try helps

// A fault of the computer is told in a sentence. Only a fault in these scripts needs to say where in the code it was.
export const inWords = e => (e instanceof NoBrowser || e instanceof Unusable ? e.message : e.stack || e.message);

export function runAgain(e) {
  if (!(e instanceof NoBrowser) || process.env.BESPOKE_AGAIN) return;
  console.error("The browser closed too early. Trying once more.");
  const r = spawnSync(process.execPath, process.argv.slice(1), {
    stdio: "inherit",
    env: { ...process.env, BESPOKE_AGAIN: "1" }
  });
  process.exit(r.status ?? 2);
}

// Where the part that is wanted begins even a hair to the left of the page, as in a deck that centres and scales itself,
// Chrome forgets both the part and its scale. There is nothing to be seen there, so it begins at the edge.
export const onPage = ({ x, width, ...clip }) => ({ ...clip, x: Math.max(0, x), width: Math.max(1, width + Math.min(0, x)) });

// Now and then it hands back less than it was asked for. How large a PNG or a JPEG is stands in its first bytes.
export function cutShort(data, clip, ratio = 1) {
  let w = 0,
    h = 0;
  if (data[0] === 0x89) [w, h] = [data.readUInt32BE(16), data.readUInt32BE(20)];
  else
    for (let i = 2; i < data.length - 9 && !w; i += 2 + data.readUInt16BE(i + 2))
      if (data[i + 1] >= 0xc0 && data[i + 1] <= 0xc2) [h, w] = [data.readUInt16BE(i + 5), data.readUInt16BE(i + 7)];
  const k = (clip.scale || 1) * ratio;
  return w < clip.width * k - 2 || h < clip.height * k - 2;
}

// While other pages open and close, a picture now and then gets no answer at all, and a second request gets one at once.
// So it is asked for once more, and whichever comes first counts.
export async function again(ask, wait = 8000) {
  const first = ask(),
    r = await within(wait, first, again); // no answer is this function
  return r === again ? Promise.race([first, ask()]) : r;
}

// Now and then Chrome refuses a picture or a PDF that it makes a moment later, mostly when the computer is busy.
export async function refused(take, wait = 700) {
  for (let tries = 1; ; tries++)
    try {
      return await take();
    } catch (e) {
      if (!/unable to capture|printing failed/i.test(e.message)) throw e;
      if (tries === 5) throw new NoBrowser("Chrome would not take the picture, which happens when the computer runs out of memory. Try again in a minute.");
      await sleep(wait * tries);
    }
}

// Every folder that the scripts make in the temporary folder holds this empty file. Folders without it belong to others.
export const MARK = ".bespoke";
export function folder(name) {
  const dir = mkdtempSync(join(tmpdir(), `bespoke-${name}-`));
  writeFileSync(join(dir, MARK), "");
  return dir;
}

const real = p => {
    try {
      return realpathSync(p);
    } catch {
      return resolve(p);
    }
  },
  lastTouched = dir =>
    Math.max(...["", ...readdirSync(dir, { recursive: true })].map(f => lstatSync(join(dir, f)).mtimeMs));

// Clears what was left behind in the temporary folder: at once the browser of a script that was stopped too hard to close
// it, and after a day the pictures that were looked at. A folder with something in it that is being worked on stays.
const NOTE = "bespoke-script-and-browser";
function clear(profile, second = secondOf(profile)) {
  try {
    if (readdirSync(second).every(f => /^Singleton(Socket|Cookie)$/.test(f))) rmSync(second, { recursive: true, force: true });
  } catch {}
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}

// Chrome keeps a socket in a second folder, which it leaves behind when it is stopped. Only a link in its profile says
// which folder that is, and once Chrome is asked to quit, the link is the first thing to go.
function secondOf(profile) {
  try {
    return dirname(readlinkSync(join(profile, "SingletonSocket")));
  } catch {}
}

function tidy() {
  let names = [];
  try {
    names = readdirSync(tmpdir()).filter(n => n.startsWith("bespoke-"));
  } catch {}
  const asked = process.argv.slice(2).map(a => real(a.replace(/^--\w+=/, "")));
  for (const n of names)
    try {
      const dir = join(tmpdir(), n),
        note = join(dir, NOTE),
        [script, browser] = existsSync(note) ? readFileSync(note, "utf8").split(" ").map(Number) : [];
      if (script && !running(script)) {
        // the number may have gone to another program since, so its command has to name this very folder
        if (spawnSync("ps", ["-o", "command=", "-p", String(browser)], { encoding: "utf8" }).stdout?.includes(n)) {
          process.kill(browser, "SIGKILL");
          for (let i = 0; i < 40 && running(browser); i++) spawnSync("sleep", ["0.05"]);
        }
      } else if (
        !existsSync(join(dir, MARK)) || Date.now() - lastTouched(dir) < 864e5 || asked.some(f => f.startsWith(real(dir) + sep))
      ) continue;
      clear(dir);
    } catch {} // someone else may be clearing them at the same time
}

export async function launch() {
  if (typeof WebSocket === "undefined")
    throw new Unusable(`This needs Node 22 or later, and this is ${process.version}. Update Node, or check the piece by eye with references/by-eye.md.`);
  const bin = findChrome();
  if (!bin) {
    throw new Unusable("No Chrome, Chromium, Edge or Brave found. Install one, or set CHROME_PATH to its executable.");
  }
  const free = await takeSlot();
  tidy();
  const profile = folder("chrome");
  const args = [
    "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--mute-audio",
    "--disable-extensions", "--disable-background-networking", "--disable-component-update",
    "--disable-sync", "--password-store=basic", "--use-mock-keychain",
    "--font-render-hinting=none",
    "--window-size=1500,6000", // taller than almost any picture asked for, so nothing depends on it growing in time
  ];
  if (process.platform === "linux") args.push("--no-sandbox", "--disable-dev-shm-usage");
  const child = spawn(bin, [...args, "about:blank"], { stdio: "ignore" });
  let failed = null;
  child.on("error", e => (failed = e));
  try {
    writeFileSync(join(profile, NOTE), `${process.pid} ${child.pid}`);
  } catch {}

  let second;
  const cleanup = () => {
    try {
      child.kill("SIGKILL");
    } catch {}
    try {
      clear(profile, second);
    } catch {}
    free();
  };

  process.once("exit", cleanup);
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) // the last one comes when the terminal is closed
    process.once(sig, () => {
      cleanup();
      process.exit(130);
    });

  const portFile = join(profile, "DevToolsActivePort");
  let address = null;
  for (let i = 0; i < 900 && !address && !failed && child.exitCode === null && !child.signalCode; i++) {
    if (existsSync(portFile)) {
      const [port, path] = readFileSync(portFile, "utf8").trim().split("\n");
      if (port && path) address = `ws://127.0.0.1:${port}${path}`;
    }
    if (!address) await sleep(50);
  }

  if (!address) {
    cleanup();
    if (failed) throw new Unusable(`${bin} could not be started (${failed.code}). Set CHROME_PATH to the browser’s own program.`);
    throw new NoBrowser(`${bin} did not start${child.exitCode === null ? " in 45 seconds" : ""}.`);
  }
  second = secondOf(profile);

  const ws = new WebSocket(address);
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = () => fail(new NoBrowser("Could not connect to Chrome."));
  });
  let id = 0;
  const waiting = new Map(),
    listeners = new Set();

  // An answer carries the number of its question. Everything else is news, and goes to every open page.
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id && waiting.has(msg.id)) {
      const { ok, fail, late } = waiting.get(msg.id);
      clearTimeout(late);
      waiting.delete(msg.id);
      msg.error ? fail(new Error(msg.error.message)) : ok(msg.result);
    } else for (const fn of listeners) fn(msg);
  };

  let gone = false;
  const closed = () => new NoBrowser("the browser closed before it was done, which happens when the computer runs out of memory. Run it again.");
  ws.onclose = () => {
    gone = true;
    for (const { fail, late } of waiting.values()) {
      clearTimeout(late);
      fail(closed());
    }
    waiting.clear();
  };

  const send = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      if (gone) return fail(closed());
      const mine = ++id,
        late = setTimeout(() => {
          waiting.delete(mine);
          fail(new Error(`the page stopped answering for ${Math.round(PATIENCE / 1000)} seconds. Look for a script in it that never ends.`));
        }, PATIENCE);
      waiting.set(mine, { ok, fail, late });
      ws.send(JSON.stringify({ id: mine, method, params, sessionId }));
    });

  // A tab of its own, which also collects whatever goes wrong while it loads. A fresh one knows nothing of what a
  // page stored in another. One that only reads may fetch things and send nothing, so that a press changes nothing anywhere.
  async function newPage({ fresh = false, reads = false } = {}) {
    const browserContextId = fresh ? (await send("Target.createBrowserContext")).browserContextId : undefined;
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const cmd = (method, params) => send(method, params, sessionId);
    await Promise.all([cmd("Page.enable"), cmd("Runtime.enable"), cmd("Network.enable"), cmd("Log.enable")]);
    if (reads) await cmd("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
    // Chrome stops drawing whatever it takes for hidden, and that can be a page of ours behind another one. A script that
    // waits for the next picture then waits for good.
    await cmd("Emulation.setFocusEmulationEnabled", { enabled: true });

    // The height of the window that Chrome really opened: repeats() needs it.
    const inside = Number(
      (await cmd("Runtime.evaluate", { expression: "innerHeight", returnByValue: true })).result?.value
    ) || 0;
    const problems = [],
      trouble = text => problems.push({ kind: "network", text }),
      short = url => (/^data:/.test(url) ? "a data: address" : url.slice(0, 140));
    let ratio = 1,
      pending = new Map(), // what has been asked for and has not come yet
      lastNet = Date.now(),
      firstLoad = null;

    const on = msg => {
      if (msg.sessionId !== sessionId) return;
      const p = msg.params;
      switch (msg.method) {
        case "Network.requestWillBeSent":
          pending.set(p.requestId, { url: p.request.url, type: p.type });
          lastNet = Date.now();
          break;
        case "Network.loadingFinished":
          pending.delete(p.requestId);
          lastNet = Date.now();
          break;
        case "Network.loadingFailed": {
          const { url = "" } = pending.get(p.requestId) || {};
          pending.delete(p.requestId);
          lastNet = Date.now();
          if (p.canceled) break;
          if (p.corsErrorStatus && url.startsWith("file:"))
            trouble(`${unescape(basename(url))} was not read: a page that is opened as a file may not read what lies beside it. Put what is in it inside the page.`);
          else trouble(`${p.type} failed to load: ${p.errorText}${url && `, ${short(url)}`}`);
          break;
        }
        case "Network.responseReceived":
          if (p.response.status >= 400)
            trouble(`${p.response.status} for ${short(p.response.url)}`);
          break;
        case "Runtime.exceptionThrown": {
          const d = p.exceptionDetails;
          problems.push({
            kind: "script",
            text: (d.exception?.description || d.text || "script error").split("\n")[0].slice(0, 200)
          });
          break;
        }
        case "Runtime.consoleAPICalled":
          if (p.type === "error")
            problems.push({
              kind: "console",
              text: p.args.map(a => a.value ?? a.description ?? "").join(" ").slice(0, 200)
            });
          break;
        case "Page.loadEventFired":
          firstLoad?.();
          break;
        case "Fetch.requestPaused":
          (/^(GET|HEAD|OPTIONS)$/.test(p.request.method)
            ? cmd("Fetch.continueRequest", { requestId: p.requestId })
            : cmd("Fetch.failRequest", { requestId: p.requestId, errorReason: "BlockedByClient" })
          ).catch(() => {});
          break;
        case "Page.javascriptDialogOpening":
          cmd("Page.handleJavaScriptDialog", { accept: false }).catch(() => {});
          break;
      }
    };

    listeners.add(on);
    const page = {
      cmd,
      problems,
      inside,

      async size(width, height, { dpr = 1, mobile = false } = {}) {
        ratio = dpr;
        await cmd("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile });
        await cmd("Emulation.setTouchEmulationEnabled", { enabled: mobile });
      },

      async media({ scheme = "light", reducedMotion = false, print = false } = {}) {
        await cmd("Emulation.setEmulatedMedia", {
          media: print ? "print" : "screen",
          features: [
            { name: "prefers-color-scheme", value: scheme },
            { name: "prefers-reduced-motion", value: reducedMotion ? "reduce" : "no-preference" },
          ],
        });
      },

      async goto(url, { settle = 400, patience = 20_000 } = {}) {
        problems.length = 0;
        pending = new Map();
        const loaded = new Promise(r => { firstLoad = () => r(true); });
        const nav = await within(patience * 2, cmd("Page.navigate", { url }), { errorText: "it did not answer" });
        if (nav.errorText) throw new Error(`Could not open ${url}: ${nav.errorText}`);

        // An address that never answers can keep a whole page from being drawn. The page is then shown without it.
        const unanswered = wanted => {
          for (const p of pending.values())
            if (wanted.test(p.type)) trouble(`${short(p.url)} did not answer, so the page is shown without it.`);
        };
        const there = await within(patience, loaded);
        if (!there) {
          unanswered(/./);
          await cmd("Page.stopLoading");
        }

        // Fonts and late images: wait for the network to go quiet, but never for long.
        const until = Date.now() + patience * 0.4;
        while (Date.now() < until && (pending.size > 0 || Date.now() - lastNet < 250)) await sleep(60);
        if (there) unanswered(/^(Stylesheet|Font|Image|Script)$/);
        await within(4000, page.eval("document.fonts.ready.then(() => 1)").catch(() => 0));
        await sleep(settle);
      },

      // Lets everything a page does by itself come to its end: what shows on scrolling has been scrolled to, and an
      // opening has played. Something that never stops is not waited for. Answers whether it came to rest.
      async rest(most = 7000) {
        const size = await page.eval(`(async () => {
          if (!document.scripts.length && !document.getAnimations().length) return null;
          const all = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
            start = scrollY;
          if (all > innerHeight * 1.1) {
            for (let y = 0; y < Math.min(all, 100 * innerHeight); y += innerHeight * 0.8) {
              scrollTo({ top: y, behavior: "instant" });
              await new Promise(r => requestAnimationFrame(() => setTimeout(r, 40)));
            }
            scrollTo({ top: start, behavior: "instant" });
          }
          return [innerWidth, innerHeight];
        })()`);
        if (!size) return true;
        const until = Date.now() + most;
        for (let last = "", same = 0; Date.now() < until; await sleep(280)) {
          const now = (await page.shot({ clip: { x: 0, y: 0, width: size[0], height: size[1], scale: 0.25 }, format: "png" }))
            .toString("base64");
          same = now === last ? same + 1 : 0;
          last = now;
          if (same >= 3) return true;
        }
        return false;
      },

      // The rules of all its style sheets as text. A page that is opened as a file may not read those beside it itself.
      async rules() {
        const ids = [],
          hear = m => {
            if (m.sessionId === sessionId && m.method === "CSS.styleSheetAdded") ids.push(m.params.header.styleSheetId);
          };
        listeners.add(hear);
        await cmd("DOM.enable");
        await cmd("CSS.disable");
        await cmd("CSS.enable"); // names every sheet again
        listeners.delete(hear);
        const texts = await Promise.all(
          ids.map(styleSheetId => cmd("CSS.getStyleSheetText", { styleSheetId }).then(r => r.text, () => ""))
        );
        return texts.join("\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/url\(\s*(["']?)data:[^)]*?\1\s*\)/g, "url()");
      },

      async eval(expression) {
        const r = await cmd("Runtime.evaluate", {
          expression,
          returnByValue: true,
          awaitPromise: true,
          userGesture: true
        });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      },

      // A real press of the mouse, so that everything a page may listen for happens in its usual order.
      async press(x, y) {
        for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]])
          await cmd("Input.dispatchMouseEvent", {
            type,
            x,
            y,
            buttons,
            button: type === "mouseMoved" ? "none" : "left",
            clickCount: type === "mouseMoved" ? 0 : 1
          });
      },

      async shot({ clip, format = "jpeg", quality = 82, transparent = false } = {}) {
        clip &&= { scale: 1, ...onPage(clip) };
        if (transparent)
          await cmd("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
        let data;

        // Take it again when it came back too small, or as one strip repeated all the way down.
        for (let tries = 0; tries < 4; tries++) {
          if (tries) await sleep(300 * tries);
          const r = await refused(() => again(() => cmd("Page.captureScreenshot", {
            format,
            ...(format === "png" ? {} : { quality }),
            clip,
            captureBeyondViewport: !!clip,
          })));

          data = Buffer.from(r.data, "base64");
          if (clip && cutShort(data, clip, ratio)) continue;
          if (
            !clip ||
            clip.height < 1200 ||
            !(await page
              .eval(`(${repeats})(${JSON.stringify(r.data)}, "image/${format}", ${inside * (clip.scale || 1)})`)
              .catch(() => 0))
          ) break;
        }

        if (transparent) await cmd("Emulation.setDefaultBackgroundColorOverride", {});
        return data;
      },

      async pdf(options = {}) {
        const r = await refused(() => cmd("Page.printToPDF", {
          printBackground: true,
          preferCSSPageSize: true,
          displayHeaderFooter: false,
          ...options
        }));
        return Buffer.from(r.data, "base64");
      },

      async close() {
        listeners.delete(on);
        await send("Target.closeTarget", { targetId }).catch(() => {});
        if (fresh) await send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
      },
    };
    return page;
  }

  return {
    newPage,

    async close() {
      await within(1500, send("Browser.close").catch(() => {}));
      await sleep(100);
      cleanup();
    },
  };
}
