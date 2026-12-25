# Bespoke

A skill for Claude Code that stops everything Claude designs from looking the same.

Ask for slides, a study sheet, a web page, a dashboard or a PDF, start the message with `/bespoke`, and you get something made for that job, that does not look like the last one, and that has been looked at before it reaches you.

<table>
<tr><th width="50%">Claude without the skill</th><th width="50%">The same Claude with it</th></tr>
<tr><td colspan="2"><sub>our community choir needs singers for spring, can you make a nice web page, one html file. people open it on their phone from our instagram …</sub></td></tr>
<tr><td><img src="docs/pictures/tuesday-choir-ten-more-without.jpg" alt="Choir page, made without the skill"></td><td><img src="docs/pictures/tuesday-choir-ten-more-with.jpg" alt="Choir page, made with the skill"></td></tr>
<tr><td colspan="2"><sub>need a powerpoint for stats class, 5 to 7 slides … its about the 1936 literary digest poll …</sub></td></tr>
<tr><td><img src="docs/pictures/literary-digest-poll-ten-more-without.jpg" alt="Slides about an election poll, made without the skill"></td><td><img src="docs/pictures/literary-digest-poll-ten-more-with.jpg" alt="Slides about an election poll, made with the skill"></td></tr>
<tr><td colspan="2"><sub>i need a dashboard for our campus food pantry, one html file. the coordinator opens it on a laptop every monday to decide what to ask donors for …</sub></td></tr>
<tr><td><img src="docs/pictures/food-pantry-weekly-ten-more-without.jpg" alt="Food pantry dashboard, made without the skill"></td><td><img src="docs/pictures/food-pantry-weekly-ten-more-with.jpg" alt="Food pantry dashboard, made with the skill"></td></tr>
<tr><td colspan="2"><sub>make a one page site for our repair cafe. people bring small broken electronics and volunteers fix them with you …</sub></td></tr>
<tr><td><img src="docs/pictures/repair-cafe-final-test-without.jpg" alt="Repair café page, made without the skill"></td><td><img src="docs/pictures/repair-cafe-final-test-with.jpg" alt="Repair café page, made with the skill"></td></tr>
<tr><td colspan="2"><sub>2 page pdf study guide on SN1, SN2, E1 and E2 for my orgo midterm …</sub></td></tr>
<tr><td><img src="docs/pictures/sn1-sn2-guide-final-test-without.jpg" alt="Chemistry study guide, made without the skill"></td><td><img src="docs/pictures/sn1-sn2-guide-final-test-with.jpg" alt="Chemistry study guide, made with the skill"></td></tr>
<tr><td colspan="2"><sub>make a printed program for my sister’s wedding, one letter page folded in half …</sub></td></tr>
<tr><td><img src="docs/pictures/wedding-day-final-test-without.jpg" alt="Wedding program, made without the skill"></td><td><img src="docs/pictures/wedding-day-final-test-with.jpg" alt="Wedding program, made with the skill"></td></tr>
</table>

All of these were requests the skill had never been tried on, with one try each. The first three were made with a slightly older version of the skill, the other three with one older still. [All thirty requests are shown here](docs/final-test.md), with the ones that lost.

```
/bespoke a one page pdf of the circle theorems, i want to spot which one it is in the exam
/bespoke 6 slides about the 1783 laki eruption for my earth science class
/bespoke this page looks so ai generated, same content but make it look like a person designed it
```

You can also just ask. In a test with twelve plain requests for things to look at or use, Opus 5.5 and Opus 5.6 both loaded the skill by themselves all twelve times, and neither did for eight questions and file jobs that are not about design. Typing `/bespoke` makes sure.

## Web pages that are worked like a thing

![A page about a student council’s budget, being scrolled: a striped tower of 48,000 dollars comes apart into five stacks, and further down the visitor sets a guess](docs/pictures/live-council.gif)
![A page for a night market, being scrolled: the evening goes from yellow to dark and the string of bulbs lights up](docs/pictures/live-market.gif)

A web page made with it is built round one real thing from its subject, and that thing does four things:

- **It moves by itself**, a little, as soon as the page is open.
- **It answers the pointer or the thumb** at once.
- **Scrolling works it.** It is folded, filled, taken apart, sorted or lit while you scroll, and ends as the next part of the page.
- **You can try something.** There is one thing to drag, set or press that gives you an answer of your own, in the picture and in words.

The words stand still, and name, price or date and the one button are there before anything has moved. Pages that people come back to, such as study sheets and trackers, have no scroll scene in the way. For anybody who has motion switched off, everything stands in its finished state.

Claude does not write this from nothing each time. It has [a small kit](skills/bespoke/assets/live.js) for scroll scenes, solids that turn and come apart, panels that fold, dragging with weight, and crowds of counted things that sort themselves. And the finished page is filmed, so that the script and the readers judge it in motion.

**How that turned out.** Nine pages were made from everyday requests and compared, on film, with the ordinary version by two new Claudes each that did not know which was which. 16 of 18 found the page made with the skill more beautiful, 16 of 18 more alive, 16 of 18 would rather show it to a friend, and 15 of 18 would put it online. For getting a visitor to what they came for sooner it was 9½ of 18. The numbers for each page, what the judges held against them, and what this does not show are in [the test report](docs/final-test.md#web-pages-that-move).

## Why it is needed

Ask Claude for a design and it gives you the idea that comes to mind first. It is nearly the same idea every time, for everyone. Asking it to try harder does not change that, and neither does a list of things to avoid, because the second most common idea moves in. So this skill does not ask Claude for a fresh idea. It gives it one, from outside:

1. **The words come first.** Claude settles who will read it, what they will do with it, and every sentence and figure it needs, before any design. If you say what goes wrong for you (two things you mix up, a step you forget), that is what the first view and the picture are about.
2. **It is dealt a hand.** A script draws six of 64 working design systems by people who got it right (record sleeves, book series, sea charts, wall charts, film and opera posters), with real randomness, away from anything used lately.
3. **The ordinary version gets made too.** A second Claude makes what you would have got without the skill. Yours never sees it, but has to beat it.
4. **Three designs are proposed, and a stranger chooses.** Claude writes three, each led by a different picture made of your content and drawn in a different one of the six systems. A third Claude that has seen nothing else picks the one to make and says what must be got right.
5. **It is drawn properly.** A small drawing library engraves, hatches, carves, maps and builds solids in perspective, so pictures are not put together from circles and boxes.
6. **A script looks at the result** in Chrome at every size or page that matters, and at what a press brings up in a quiz or a tool. It fails designs that carry the marks of a default look, that resemble earlier pieces, or that have faults: overlaps, faint text, missing fonts, cut-off words. Smaller things, such as a half-empty page or a title that does not stand out, it points out. A web page is filmed too: while it opens, under the pointer, scrolled from top to bottom, and with everything on it that can be pressed or dragged. If nothing moves, nothing is worked by scrolling or there is nothing to try, it is not ready.
7. **It is held against the ordinary version, blind.** Two more Claudes that have seen neither look at both, every section behind a menu included, and then do the reader’s job with both, without knowing which is which. They say which one looked quicker, with which they were done sooner, which is more beautiful and which they would send, and also what the other one lets you do that yours does not. While yours does not win, it is changed in a fixed order: what those readers never needed comes out, what was missing takes its place, what they had to collect is brought together, and only then is anything made larger or drawn better. Two new ones compare again. When nobody would send it, polishing stops: the idea is dropped and another one is built.
8. **What it says is checked too.** Another Claude that does not care how it looks counts what is drawn, works every sum out again, looks up what you did not say yourself, tries every control, and makes sure that no quiz gives its answers away. What goes in after that is checked again.

Your own words, brand or template always outrank the hand.

## Install

```bash
claude plugin marketplace add ruhan-sahasi/bespoke
```

```bash
claude plugin install bespoke@bespoke
```

Installed this way it is called `/bespoke:bespoke`. To call it `/bespoke`, copy the folder `skills/bespoke` into `~/.claude/skills/` instead.

It needs [Node](https://nodejs.org) 22 or later and Google Chrome (or Chromium, Edge or Brave; set `CHROME_PATH` if yours is somewhere unusual). It was made and tested on a Mac, where there is nothing else to install. Linux and Windows are untried: there, looking at a PDF should also need poppler, and looking at a PowerPoint file LibreOffice and poppler.

Typefaces come from Google Fonts, so checking or packing a page contacts `fonts.googleapis.com` and `fonts.gstatic.com`. The scripts contact nothing else, unless the page itself links to it. Chrome also calls a few Google addresses of its own whenever it starts, to ask for the time, for example. Nothing from your page is in those calls.

## Telling it what you think

Say what you like or do not like in your own words. Claude records it, and every later hand is dealt with your words in view. A look you disliked is not dealt again.

The record is a few small files in `~/.bespoke` on your computer: what was made, how it was planned, in which look, a small picture of it, and what you said about it. It is kept nowhere else. Claude is shown the names, the small pictures and your remarks again with every later piece, though, so those are sent along like the rest of a conversation. Delete the folder to start over.

## What was measured

Twenty requests that had not been used while the skill was being made were each done twice by the same model, once with the skill and once without. New Claudes that knew nothing of a skill then compared the two from pictures, each pair both ways round. After that the skill was improved where it had been weak, and ten more new requests were done in the same way. The goals in brackets were set before anything was made.

| | Opus 5.5, first test | Opus 5.5, second test | Opus 5.6, first test | Opus 5.6, second test |
|---|---|---|---|---|
| Made for this request and no other | 18 of 20 (goal: 14) | **10 of 10** (goal: 7) | 14½ of 20 (goal: 14) | **8½ of 10** (goal: 7) |
| The one they would send | 14 of 20 (goal: 12) | **9 of 10** | 10 of 20 (goal: 12) | **6½ of 10** (goal: 6) |
| More beautiful | 16½ of 20 | **9 of 10** | 14 of 20 | **8½ of 10** |
| The reader's jobs done sooner with the skill's piece, and without it | 63, 49 | **37, 20** | 55, 58 | **39, 16** |
| Serious mistakes in the content with the skill, and without it | 15, 20 | **1, 4** | 3, 1 | **0, 0** |

Ten requests are few. The leads on Opus 5.5 are very unlikely to be luck. On Opus 5.6, the 6½ of 10 for “the one they would send” could still be.

At the very end seventeen more pieces were made, one to five at a time, and compared with every section in view. Each of the 88 times that a new Claude compared two, it would have sent the skill’s piece and found it more beautiful. As a tool it was behind at first: in the first three, readers did 8 jobs sooner with the skill’s piece and 16 with the ordinary one. The skill was then changed in seven steps. In thirteen pieces made along the way, each against its own ordinary version, they did 97 sooner with the skill’s and 57 with the ordinary one, with 14 level. An app for four housemates and slides on smallpox stayed slower to use than the ordinary ones. What was changed, and what came of it, is [told here](docs/final-test.md#the-last-trial-runs).

The judges are Claudes too, so take this as a sign and look at the pairs yourself. How it was done, which pieces lost and why, and what has changed since: [docs/final-test.md](docs/final-test.md).

## What it cannot do

- It cannot promise you will like every piece, or that every piece beats the ordinary one. It can promise that each one starts somewhere different and has been checked, and that you are told when its readers still preferred the ordinary one. If none of them would ever have sent the new one, you get both.
- Its pieces do not look alike, but they do have a hand: one large drawing that carries the facts, strong flat colours, hard edges, few words. Somebody who has seen many of them would know a new one.
- A Claude checked the facts, not a person. Read anything important yourself.
- It takes longer than a quick answer. In the tests Opus 5.5 took 19 to 36 minutes for a piece, where most took 4 to 6 without the skill. Opus 5.6 at its highest effort setting took between 1¼ and nearly 4 hours, where most took 30 to 65 minutes without. Ten were being made at once on one laptop. With one to five at a time, Opus 5.5 took 16 to 43 minutes, and six slides took Opus 5.6, one effort setting lower, 53.
- Decks are drawn as HTML and turned into PowerPoint files with editable text, tables and shapes. Drawings go in as pictures. The files were taken apart and looked at with the preview that macOS has built in, but not yet opened in PowerPoint itself.
- Moving pages were made and tested in Chrome, at the size of a laptop and of a phone. They have not been tried in Safari, in Firefox or on a real phone.
- Without Chrome the checks cannot run, and Claude works through a written checklist instead.

## What is in here

| | |
|---|---|
| `skills/bespoke/SKILL.md` | what Claude reads |
| `skills/bespoke/data` | the design systems with a sample picture of each, what is known about 84 forms people already use for 17 kinds of job, typefaces, and rules for each medium |
| `skills/bespoke/scripts/deal.mjs` | deals a hand and keeps the record |
| `skills/bespoke/scripts/draw.mjs` | the drawing library |
| `skills/bespoke/assets/live.js` | the kit for pages that move and answer |
| `skills/bespoke/scripts/look.mjs` | opens the finished piece and reports on it |
| `skills/bespoke/scripts/film.mjs` | films a page as it opens, under the pointer, scrolled and worked |
| `skills/bespoke/scripts/snap.mjs` | pictures any part of a piece while it is being made |
| `skills/bespoke/scripts/to-pptx.mjs` | turns HTML slides into an editable PowerPoint file |
| `skills/bespoke/scripts/pack.mjs` | puts the fonts and pictures inside a page, and makes a deck that can be shown from any browser |
| `skills/bespoke/evals` | test requests in the layout `claude plugin eval` reads |
| `tests` | tests for the scripts: `node --test tests/*.test.mjs` |

## Credits and licence

MIT. The scripts bundle [PptxGenJS](https://github.com/gitbrent/PptxGenJS) by Brent Ely and [JSZip](https://github.com/Stuk/jszip) by Stuart Knightley, which contains [pako](https://github.com/nodeca/pako) by Vitaly Puzrin and Andrei Tuputcyn. All three are under MIT (parts of pako under the zlib licence), with their licences beside them. The design systems are described in our own words from published sources, which are linked in `data/systems.json`; the originals belong to their makers. The sample pictures were drawn for this project and show each system carrying some other subject.
