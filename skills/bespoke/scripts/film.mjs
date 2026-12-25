#!/usr/bin/env node
// Films a page: while it opens, under the pointer, scrolled from top to bottom, and before and after each thing to work.
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launch, runAgain } from "./lib/chrome.mjs";
import { film, sheets, told } from "./lib/film.mjs";
import { ensureDir, open } from "./lib/sources.mjs";

const HELP = `node film.mjs PAGE.html --out FOLDER [--size 1440x900] [--phone]

  PAGE          .html file or a URL
  --out FOLDER  gets film-scroll.jpg (opening, pointer, then scrolled from top to bottom) and film-hand.jpg (before and
                after each thing a visitor can work)
  --size WxH    the window, 1440x900 when left out
  --phone       also at 390x844, as film-phone.jpg`;

const args = process.argv.slice(2),
  opt = {},
  rest = [];
for (let i = 0; i < args.length; i++) {
  if (/^--(phone|help)$/.test(args[i])) opt[args[i].slice(2)] = true;
  else if (/^--(out|size)$/.test(args[i])) opt[args[i].slice(2)] = args[++i];
  else rest.push(args[i]);
}

const stop = message => {
  console.error(`bespoke film: ${message}`);
  process.exit(2);
};
if (opt.help || rest.length !== 1) {
  console.log(HELP);
  process.exit(opt.help ? 0 : 2);
}
if (rest[0].startsWith("--")) stop(`there is no ${rest[0]}. See --help`);
if (!opt.out) stop("--out says where the sheets go, like --out film");
const [width, height] = String(opt.size || "1440x900").split("x").map(Number);
if (!(width > 0 && height > 0)) stop(`--size takes a width and a height, like 1440x900, so it is not ${opt.size}`);

let browser;
try {
  const source = await open(rest[0]);
  if (source.pages || !source.url) throw new Error("only a web page can be filmed");
  browser = await launch();
  const out = ensureDir(resolve(opt.out));
  for (const size of [{ width, height }, ...(opt.phone ? [{ width: 390, height: 844, mobile: true, hands: false }] : [])]) {
    const f = await film(browser, source.url, size);
    for (const line of told(f)) console.log(line);
    for (const [name, data] of Object.entries(await sheets(browser, f))) {
      writeFileSync(join(out, name), data);
      console.log(`  ${join(out, name)}`);
    }
  }
} catch (e) {
  await browser?.close();
  runAgain(e);
  stop(e.message);
}
await browser.close();
