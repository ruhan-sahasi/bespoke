# A page that is worked like a thing

People keep a page open when it behaves like an object on a table: it is there, it has weight, it answers. That takes one thing drawn well and four answers from it, and the same thing all the way down the page.

| | What happens | How much |
|---|---|---|
| **by itself** | in the first view the thing breathes: it sways, steam rises, a needle trembles, the light moves on | slow and small, 2 to 6 seconds a turn |
| **under the pointer** | it turns towards the hand, lifts its lid, shows its other side. A thumb gets the same by dragging or pressing | within a tenth of a second, with weight |
| **under the scroll** | it is opened, pressed flat, taken apart, filled, cut, lit, travelled along, and ends as the next part, with that part’s words on it or beside it | one scene of 2 or 3 screens, sometimes two |
| **in the hand** | the visitor sets, drags, sorts, opens or tries something, and gets an answer of their own, in the picture and in a sentence | the one thing they will tell somebody about |

Take all four out of what the thing really does. A carton unfolds into the sheet it was cut from, and the sheet carries the explanation. A lock fills and lifts the boat into the next part. A printing press comes down and leaves the words. A cello is strung, tuned and bowed. If the thing could do the same on somebody else’s page, look for what only this one does.

| The page is about | The thing | Scrolling | In the hand |
|---|---|---|---|
| a product | the product, solid, from measured parts | takes it apart and names each part, sets it up, fills it, uses it | its size, colour or load; what it saves them |
| an app or a service | the object its user holds today (the key ring, the paper form, the shoebox, the queue), never a phone with a screen in it | works through that object until it is done | their own number, and what comes of it |
| an event or a place | the ground, the hall or the street at that hour | time passes: it fills, gets dark, starts | the hour, the way there, what they will find |
| how something works | the mechanism, cut open | one stage at a time, only the moving part in colour | the one quantity everything depends on |
| a person or a studio | the work itself, in the round | each piece does what it is known for | turn it, open it, try it |
| figures or a budget | the things that are counted, as many as there are | the heap sorts itself into its parts | take one away, change one, see the rest answer |
| a group or a cause | what they moved, saved or made, piece by piece | piles up to what it is by now | what one more person adds |

A page people come back to, to look something up, learn it by heart, run code from it or enter something, opens on what they need. It has no scene in the way: the thing moves and answers at the top, and what they do on the page (turn the card, set the value, try the step) is done to the thing itself.

## Order of work

1. **The thing alone.** One canvas or one folded sheet on the page’s ground, nothing else. Give it 8 to 30 parts with true sizes, the system’s inks as its tones, its line, and a shadow where it stands. Turn it (`snap.mjs --of`) until somebody would know it from its outline.
2. **Its scene.** Write the states down first (closed, open, flat) and the stops with their words. Then film it: `node "${CLAUDE_SKILL_DIR}/scripts/film.mjs" page.html --out SCRATCH/film`, and look at the frames in order. Each stop has to be a finished picture.
3. **The answer in the hand.**
4. **The words and the rest of the page**, in the same inks and the same line, with smaller things out of the same picture.

## The kit

`assets/live.js` in this skill’s folder. Copy it beside the page and load it with `<script src="live.js"></script>`; `pack.mjs` puts it inside the file. It asks for nothing from the internet. Write your own drawing with it, not a demo of it.

```html
<section id="open"><div class="stage">            <!-- the first child stands still on the screen while the section scrolls -->
  <canvas id="cup" aria-label="The folding cup, standing open"></canvas>
  <h1>…</h1> <p class="stop" data-at="0">…</p> <p class="stop" data-at=".5">…</p>
</div></section>
<style>#open canvas { position: absolute; inset: 0; width: 100%; height: 100% } #open h1, #open p { position: absolute }</style>
<script src="live.js"></script>
<script>
const s = live.space("#cup", { tones: ["#fff6d8", "#e4572e", "#8f2416"], ink: "#1b1510", line: 2 });   // light, middle, dark
const tall = [[0,-120],[52,-118],[70,-60],[84,100],[0,114]], flat = [[0,-10],[52,-8],[96,8],[84,112],[0,114]];
const body = s.turned(tall), base = s.turned([[0,116],[92,122],[90,134],[0,136]], { tones: ["#777","#333","#111"] });
s.ground(136, "#d9a514");
const eye = live.look("#open"), sc = live.scene("#open", { length: 3, stops: [0, .5, 1] });
live.loop("#open", () => {                         // one drawing function that hears everything
  const q = live.part(sc.now, .15, .7);            // 0 before .15, 1 after .7, eased between: the rest is time to read
  body.shape(tall.map(([r, y], i) => [live.mix(r, flat[i][0], q), live.mix(y, flat[i][1], q)]));
  s.view({ tilt: -20 - eye.y * 8, turn: 30 + eye.x * 28 + sc.now * 120, size: sc.h / 420, x: sc.narrow ? .5 : .66, y: .54 }).draw();
});
</script>
```

- `live.scene(section, { length, stops, draw(p, s), pin })`: `p` runs from 0 to 1, softened. `length` is in screens. `s.part(a, b)`, `s.w`, `s.h`, `s.narrow`, `s.go(p)`. No parent may have `overflow: hidden`; use `clip`. With reduced motion it goes from stop to stop.
- `live.look(el)`: `x`, `y` from -1 to 1, `over`. A thumb that presses or slides sideways on it counts as the pointer. With neither it drifts a little, so what follows it is alive on a phone too.
- `live.drag(el, { axis, range, start, step, snap, label, say: v => "words", on(v) })`: mouse, thumb and arrow keys, with weight and a throw. `label` and `say` are for people who hear the page. `.go(v)` moves it. The page still scrolls under a thumb.
- `live.space(canvas, { tones, ink, line, light, eye })`: `box(w, h, d)`, `turned([[radius, y], …])` (a lathe: cups, lamps, wheels, bottles), `pushed([[x, y], …], depth)` (any outline cut from a board: letters, tools, houses), `tube([[x, y, z], …], r)`, `solid(corners, faces)`. y grows downwards. Options for each: `{ tones, ink, line, open: true for thin shells, paint: i => tones of face i }`. A part has `.at(x, y, z)`, `.turn(x, y, z)`, `.size(k)`, `.shape(profile)`, `.show(0…1)`. `s.ground(y, colour)` for its shadow, `s.where(part, [x, y, z])` for where a label belongs, `s.hit(e.clientX, e.clientY)` for the part under the pointer, `s.hatch({ gap, line, angle, dots })` for a tone in lines or dots. `line: 0` for systems without outlines.
- `live.fold(el, tree)`: panels hinged at their edges with real words on them. `{ name, w, h, on: "#id or markup", fill, inside, kids: [{ side: "right", … }] }`, then `.name.bend(90)` and `.view({ x, y, size, tilt, turn })`. 0 is flat.
- `live.crowd(canvas, { count, mark(g, i, r), colour })`: `.place("rows", (i, w, h) => [x, y, r])`, then `.between("heap", "rows", p)` for scrolling and `.to("rows")` for a press. Every mark is one of the things counted.
- `live.spring(0, { on })`, `live.count(el, value)`, `live.trace(".line", p)`, `live.morph(path, d1, d2)`, `live.loop(el, fn)`, `live.still` (true when motion is not wanted).

A flat system stays flat: SVG that is traced, morphed, cut and slid is as alive as a solid. Choose what the system’s drawing can do.

## What makes it good

- **It is large.** In the first view the thing is at least half as high as the window, larger than anything else on the page. Several things in a row leave each one too small to look at: one leads, the others help it.
- **What it is known for happens first.** If it folds, it folds once by itself in the first seconds, before anybody has scrolled. And what the visitor can try stands in the first view or straight after the scene, never at the foot of the page, and before its answer has been given away.
- **It is all there at once.** Name, what it is, price or date and the one button stand in the first view before anything has moved, The button, or a link next to it, goes straight past the scene. Nobody waits for an opening, and nobody has to scroll through a scene to get an answer: the three answers also stand in plain sight further down.
- **The words can be read beside it.** Next to a large thing 16 px looks like small print. On a desk what the visitor came for is 28 px or more, text 20 px or more, a label 16 px or more; on a phone 22, 17 and 14.
- **Something new every half screen.** Two screens are enough for most scenes, three when there are three things to show. A scene that holds the same words while only the picture changes is too long by half.
- **No empty stretches.** Where the thing comes to rest, the next part begins. Between two parts there is never more than a fifth of a window with neither words nor picture, on a phone either.
- **Time to read.** The thing moves between stops and rests at them. Each stop’s words stay for at least half a screen of scrolling, and one leaves before the next comes.
- **Words hold still, in a column of their own** that the thing never enters, at any stop and at any width: its shadow, its ruler and its loose parts count too. What moves is the thing. A label may follow its part with `s.where`, level, beside it and never over it. Look for this in every frame of the film.
- **It ends somewhere.** The last state of a scene is the first of the next part: the unfolded sheet is the explanation, the last stone laid is the first line of the list. Same ground, no gap.
- **One light, one line, one set of inks**, in the thing, in the small pictures and in the controls. A slider is a part of the drawing (the lever, the latch, the tide), not a grey bar.
- **Weight.** Heavy things start slowly and settle. Small ones snap. Nothing runs at an even speed.
- **Every press answers** where the eye is: the button goes down, the figure runs to its new value, the picture changes, and a sentence says what that means.
- **On a phone** the thing gets the lower two thirds of the first view, and the scene is shorter (2 screens). Words, buttons and labels stand above or below it, never on it, at every stop. Nothing depends on hovering.
- **Without a script or with reduced motion** each part stands in its best state: write that state in the HTML and CSS, and let the script move away from it.

Never: text that fades or slides in as the page goes by, cards that tilt, confetti, running tickers, a cursor of its own, a loader, sound by itself, particles that count nothing, a scene that holds the reader longer than it has something to say.
