// The motion kit (assets/live.js) in a real browser: node tests/live.test.mjs
import { mkdtempSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launch } from "../skills/bespoke/scripts/lib/chrome.mjs";

const here = dirname(fileURLToPath(import.meta.url)), kit = join(here, "../skills/bespoke/assets/live.js"),
  dir = mkdtempSync(join(tmpdir(), "bespoke-live-")), wait = ms => new Promise(r => setTimeout(r, ms));
let good = 0, bad = 0;
const ok = (what, yes, more = "") => { yes ? good++ : bad++; if (!yes) console.log(`  ✗ ${what} ${more}`); };

copyFileSync(kit, join(dir, "live.js"));
writeFileSync(join(dir, "page.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>kit</title>
<style>body{margin:0;font:18px/1.4 sans-serif}canvas{display:block;width:100%;height:100%}.stage h1{position:absolute;top:0}#knob{width:400px;height:60px;background:#ddd}#fold{height:500px}#dots{height:300px}#up{width:60px;height:200px;background:#ccc}</style>
<section id="s"><div class="stage"><canvas id="c"></canvas><h1>Pip</h1></div></section>
<div id="knob"></div><div id="up"></div><p id="n">0</p>
<svg viewBox="0 0 100 100" width="200"><path class="ln" d="M0 0L100 100" stroke="#000"/><path class="ln" d="M0 100L100 0" stroke="#000"/><path id="m" d=""/></svg>
<div id="fold"></div><canvas id="dots"></canvas><section id="pass" style="height:90vh"><p>by</p></section>
<script src="live.js"></script><script>
window.T={heard:[],draws:[]};
const sp=T.sp=live.space("#c",{tones:["#ffffff","#ff0000","#550000"],ink:"#000",line:2});
T.pot=sp.turned([[0,-100],[60,-90],[80,80],[0,100]],{name:"pot"});T.lid=sp.box(60,20,60,{name:"lid",tones:["#00ff00"]}).at(0,-120,0);
sp.tube([[70,-60,0],[120,-40,0],[120,40,0],[75,50,0]],8);sp.pushed([[-140,-40],[-90,-60],[-90,20]],20,{tones:["#00f",sp.hatch({gap:5}),sp.hatch({dots:true})]});sp.ground(101,"#ccc");
T.sc=live.scene("#s",{length:3,stops:[0,.5,1],draw(p,s){T.draws.push(p);sp.view({tilt:-15,turn:20+p*90,size:s.h/420,x:s.narrow?.5:.6,y:.5}).draw()}});
T.eye=live.look("#s");
T.d=live.drag("#knob",{range:[0,10],start:3,step:1,label:"Size",say:v=>v+" cups",on:v=>T.heard.push(v)});
T.u=live.drag("#up",{axis:"y",range:[0,1],start:.5,label:"Height",on:v=>T.up=v});
T.f=live.fold("#fold",{name:"front",w:200,h:150,on:"<b id='w'>Words</b>",fill:"#fff",kids:[{name:"right",side:"right",w:100,h:150},{name:"left",side:"left",w:100,h:150},{name:"top",side:"top",w:200,h:80},{name:"bottom",side:"bottom",w:200,h:80}]});T.f.view({x:400,y:250});
T.c=live.crowd("#dots",{count:50,colour:"#123"}).place("heap",(i,w,h)=>[w/2+i%7,h/2+i%5]).place("row",(i,w,h)=>[10+i*12,20,4]);
T.go=live.morph("#m","M10 10H90V90H10Z","M50 5L95 95H5Z");T.go(0);
T.pass=live.scene("#pass",{pin:false,draw(p){T.passed=p}});
</script></html>`);

const browser = await launch(), page = await browser.newPage();
await page.size(1200, 800);
await page.goto(pathToFileURL(join(dir, "page.html")).href);
await wait(300);
ok("nothing goes wrong on the page", !page.problems.length, JSON.stringify(page.problems));

// scenes
const at = async y => { await page.eval(`scrollTo(0,${y})`); await wait(700); };
ok("a scene is as long as it was asked to be", Math.abs((await page.eval(`document.querySelector("#s").offsetHeight`)) - 2400) < 4);
ok("it begins at 0", (await page.eval("T.sc.now")) === 0);
await at(800);
ok("half way down it is at a half", Math.abs((await page.eval("T.sc.now")) - 0.5) < 0.01, await page.eval("T.sc.now"));
ok("its stage stands still meanwhile", Math.abs(await page.eval(`document.querySelector(".stage").getBoundingClientRect().top`)) < 1);
ok("it was drawn on the way, softly", (await page.eval("T.draws.filter(p=>p>.02&&p<.48).length")) > 4);
const n = await page.eval("T.draws.length"); await wait(300);
ok("and not again while nothing moves", (await page.eval("T.draws.length")) === n);
await at(1700);
ok("it ends at 1", (await page.eval("T.sc.now")) === 1);
await at(0);

// solids
const pixel = (x, y) => page.eval(`(()=>{const c=document.querySelector("#c"),d=c.width/c.clientWidth;return [...c.getContext("2d").getImageData(${x}*d,${y}*d,1,1).data].slice(0,4).join()})()`);
const spot = await page.eval(`T.sp.where(T.pot,[0,0,75])`);
ok("a solid is drawn where it says it is", /^(255,255,255|255,0,0|85,0,0),255$/.test(await pixel(...spot)), await pixel(...spot));
ok("the part under a point is found", (await page.eval(`T.sp.hit(${spot})===T.pot`)) === true);
ok("and nothing where nothing is", (await page.eval(`T.sp.hit(3,3)`)) === null);
const top = await page.eval(`T.sp.where(T.lid,[0,0,30])`);
ok("the lid is in front of the pot where it sits on it", /^0,255,0/.test(await pixel(...top)), await pixel(...top));
ok("a point on the right of a thing is on the right", (await page.eval(`(T.sp.view({turn:0,tilt:0}),T.sp.where(T.pot,[50,0,0])[0]>T.sp.where(T.pot,[0,0,0])[0]&&T.sp.where(T.pot,[0,50,0])[1]>T.sp.where(T.pot)[1])`)) === true);

// folding
const turned = name => page.eval(`(()=>{const m=T.f.${name}.matrix;return [m.m31,m.m32,m.m33].map(v=>+v.toFixed(2)).join()})()`);
for (const side of ["right", "left", "top", "bottom"]) await page.eval(`T.f.${side}.bend(90)`);
ok("the four walls of a box look outwards", (await turned("right")) === "1,0,0" && (await turned("left")) === "-1,0,0" && (await turned("top")) === "0,-1,0" && (await turned("bottom")) === "0,1,0",
  [await turned("right"), await turned("left"), await turned("top"), await turned("bottom")].join(" | "));
const drawn = await page.eval(`(()=>{const m=new DOMMatrix(getComputedStyle(T.f.right.el).transform);return [m.m31,m.m33].map(v=>+v.toFixed(2)).join()})()`);
ok("and the page shows them so", drawn === "1,0" , drawn);
await page.eval(`for(const s of ["right","left","top","bottom"])T.f[s].bend(0)`); await wait(60);
ok("flat again, they lie side by side", Math.abs(await page.eval(`T.f.right.el.getBoundingClientRect().left-T.f.front.el.getBoundingClientRect().right`)) < 1);
ok("the words on a panel are real", (await page.eval(`document.querySelector("#w").textContent`)) === "Words");

// hands
ok("a slider says what it is", (await page.eval(`(e=>[e.getAttribute("role"),e.getAttribute("aria-valuenow"),e.getAttribute("aria-valuetext"),e.getAttribute("aria-label"),e.tabIndex].join("|"))(document.querySelector("#knob"))`)) === "slider|3|3 cups|Size|0");
ok("it tells its first value", (await page.eval("T.heard[0]")) === 3);
const key = k => page.eval(`document.querySelector("#knob").dispatchEvent(new KeyboardEvent("keydown",{key:"${k}",bubbles:true,cancelable:true}))`);
await key("ArrowRight"); await key("ArrowRight"); await wait(700);
ok("the arrow keys move it by a step", Math.abs((await page.eval("T.d.value")) - 5) < 0.01 && (await page.eval(`document.querySelector("#knob").getAttribute("aria-valuetext")`)) === "5 cups", await page.eval("T.d.value"));
await key("End"); await key("ArrowRight"); await wait(900);
ok("it stops at its end", Math.abs((await page.eval("T.d.value")) - 10) < 0.01 && (await page.eval("Math.max(...T.heard)")) <= 10);
await page.eval(`document.querySelector("#knob").scrollIntoView({block:"center"})`); await wait(500);
const box = await page.eval(`(r=>({x:r.left,y:r.top,w:r.width,h:r.height}))(document.querySelector("#knob").getBoundingClientRect())`);
const mouse = (type, x, y) => page.cmd("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
await mouse("mousePressed", box.x + 300, box.y + 30);
for (let i = 1; i <= 10; i++) { await mouse("mouseMoved", box.x + 300 - i * 20, box.y + 30); await wait(16); }
await wait(120);
const mid = await page.eval("T.d.value");
await mouse("mouseMoved", box.x + 100, box.y + 30); await mouse("mouseReleased", box.x + 100, box.y + 30); await wait(900);
ok("the mouse drags it", Math.abs(mid - 5) < 0.3, mid);
ok("and lets it rest on a step", Math.abs((await page.eval("T.d.value")) % 1) < 0.01 || Math.abs((await page.eval("T.d.value")) % 1) > 0.99, await page.eval("T.d.value"));
const tall = await page.eval(`(document.querySelector("#up").scrollIntoView({block:"center"}),(r=>({x:r.left,y:r.top}))(document.querySelector("#up").getBoundingClientRect()))`);
await wait(300);
const t2 = await page.eval(`(r=>({x:r.left,y:r.top}))(document.querySelector("#up").getBoundingClientRect())`);
await mouse("mousePressed", t2.x + 20, t2.y + 150); for (let i = 1; i <= 5; i++) { await mouse("mouseMoved", t2.x + 20, t2.y + 150 - i * 10); await wait(16); }
const upp = await page.eval("T.up"); await mouse("mouseReleased", t2.x + 20, t2.y + 100);
ok("upwards is more", upp > 0.7 && upp < 0.8, upp);
await at(0); await mouse("mouseMoved", 1150, 700); await wait(600);
ok("the pointer is followed on the stage, however long the scene", (await page.eval("T.eye.x")) > 0.7 && (await page.eval("T.eye.y")) > 0.5, await page.eval("[T.eye.x,T.eye.y]"));

// counted things, lines, figures, outlines
await page.eval(`document.querySelector("#dots").scrollIntoView()`); await wait(300);
await page.eval(`T.c.to("row")`); await wait(1700);
ok("a crowd arrives where it was sent", (await page.eval(`T.c.marks.every((m,i)=>Math.abs(m.x-(10+i*12))<.5&&Math.abs(m.y-20)<.5&&m.r===4)`)) === true);
ok("the mark under a point is found", (await page.eval("T.c.at(10+12*7,21)")) === 7);
await page.eval(`T.c.between("heap","row",0)`);
ok("and goes back with the scroll", (await page.eval(`Math.abs(T.c.marks[0].x-document.querySelector("#dots").clientWidth/2)<.5`)) === true);
await page.eval(`live.count("#n",1000)`); await wait(100);
const running = await page.eval(`document.querySelector("#n").textContent`);
await page.eval(`live.count("#n",2400)`); await wait(300);
const between = await page.eval(`document.querySelector("#n").textContent`); await wait(700);
ok("figures run to their value and stop there", (await page.eval(`document.querySelector("#n").textContent`)) === "2,400" && between !== "2,400", [running, between]);
await page.eval(`live.trace(".ln",0)`);
ok("a line begins with nothing", (await page.eval(`getComputedStyle(document.querySelector(".ln")).visibility`)) === "hidden");
await page.eval(`live.trace(".ln",1)`);
ok("and ends whole", (await page.eval(`[...document.querySelectorAll(".ln")].every(e=>+e.style.strokeDashoffset===0)`)) === true);
const boxOf = p => page.eval(`(T.go(${p}),(b=>[b.x,b.y,b.width,b.height].map(Math.round).join())(document.querySelector("#m").getBBox()))`);
ok("one outline turns into the other", (await boxOf(0)) === "10,10,80,80" && /^5,5,90,90$|^[56],[56],(89|90),(89|90)$/.test(await boxOf(1)), [await boxOf(0), await boxOf(1)].join(" "));
await page.eval(`scrollTo(0,document.body.scrollHeight)`); await wait(600);
ok("a scene that is not held runs while it passes", (await page.eval("T.passed")) > 0.4);

// a phone, no motion, no script
const phone = await browser.newPage(); await phone.size(390, 844, { dpr: 2, mobile: true });
await phone.goto(pathToFileURL(join(dir, "page.html")).href); await wait(400);
ok("on a phone it is told so", (await phone.eval("T.sc.narrow")) === true && !phone.problems.length, JSON.stringify(phone.problems));
ok("on a phone what follows the pointer drifts by itself", await (async () => { const a = await phone.eval("T.eye.x"); await wait(500); return a !== (await phone.eval("T.eye.x")); })());
const thumb = (type, x, y) => phone.cmd("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
await thumb("touchStart", 60, 500); await wait(400);
const pressed = await phone.eval("[T.eye.x,T.eye.over]");
for (let i = 1; i <= 8; i++) { await thumb("touchMove", 60 + i * 35, 502); await wait(20); }
await wait(400);
const slid = await phone.eval("T.eye.x"); await thumb("touchEnd"); await wait(900);
ok("a thumb counts as a pointer while it is down", pressed[0] < -0.5 && pressed[1] === true && slid > 0.6 && Math.abs(await phone.eval("T.eye.x")) < 0.4 && (await phone.eval("T.eye.over")) === false, [pressed, slid, await phone.eval("T.eye.x")]);
const calm = await browser.newPage(); await calm.size(1200, 800); await calm.media({ reducedMotion: true });
await calm.goto(pathToFileURL(join(dir, "page.html")).href); await wait(300);
await calm.eval("scrollTo(0,650)"); await wait(400);
ok("without motion a scene goes from stop to stop", (await calm.eval("T.sc.now")) === 0.5 && (await calm.eval("T.draws.every(p=>[0,.5,1].includes(p))")) === true, await calm.eval("T.sc.now"));
ok("and nothing drifts", (await calm.eval("Math.abs(T.eye.x)")) < 0.01);
await browser.close();
rmSync(dir, { recursive: true, force: true });
console.log(`${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
