---
name: bespoke
description: "Use when making, restyling or fixing the look of anything people will see or use, such as slides, decks, PowerPoint files, PDFs, study guides, cheat sheets, flashcards, one-pagers, resumes, posters, menus, invitations, web pages, landing pages, artifacts, diagrams, and every new dashboard, web app, tracker, calculator or other small tool with a screen, even if the request says only what it should do. Load it first, before any skill for the format or for charts (pptx, pdf, docs, dataviz, frontend-design): those are about building the file and do not replace this one. Also use whenever someone wants it beautiful, polished, aesthetic, unique, human, dynamic, animated, interactive or less cluttered, or says a design looks generic, templated, AI-generated or like Claude made it. Not for changes to what an existing page or app does or says."
license: MIT
---

# Bespoke

Left alone, Claude gives everyone the same few designs, because the idea that comes first is the one that always comes first. Trying harder does not change that. Neither does a list of things to avoid: the next most common idea moves in. So here the look comes from outside. One script deals it from real randomness and remembers everything made before, another examines the result, and someone who has not seen the work judges it. Everything between is yours: understand the reader, set true content in the clearest order, draw it well.

**It has to win twice.** Beside the good, ordinary version this person would have got without this skill, the reader is done sooner with yours and would rather look at it. Beside everything else they have ever seen, it could only be this. Clear and forgettable fails; striking and in the way fails too.

**Who decides.** The person's own words come first. Then their brand, template or existing product. Then the hand you are dealt. Guides you load for a format (the artifact and slides guides, pptx, frontend-design, dataviz) decide how the file is built, checked and published. Each of them also carries a house style: take no typeface, colour, layout or opening from them. Step 1 is the brainstorm and step 4 the choice of direction, so no other skill’s questions or approval round comes before or between them unless the person asks for one.

The scripts are in `${CLAUDE_SKILL_DIR}/scripts` (the folder this file is in) and need only Node and Chrome. Run them as shown; each explains itself with `--help`, so there is no need to read their source.

## 1. Write it before you design it

Settle these in writing. Decide what the person left open and say what you assumed at the end; ask only when the answer would change the whole piece.

- **Request.** Save their message in `SCRATCH/request.md`, word for word but without any mention of this skill, then whatever else from the conversation a stranger would need: the full path of every file they gave you, and what stands in those the piece is made from, because most strangers open nothing else. SCRATCH is a temporary folder of yours, a new one for each piece. All your working files go there.
- **Reader.** Who, where, for how long, and the three things they will come to the finished piece for, each concrete enough to have a right answer or a clear end. In a tool the first of the three is what they will do over and over.
- **Order.** Arrange everything for those three. It starts from what the reader has in hand when they come (the question they were asked, the statement in front of them), not from how the subject is organised. Facts that answer each other touch: a goal and its number, a step and its risk, what is in and what is out. Each number carries its own label. Where they would have to choose something or find the words, it is chosen and written for them. A value nobody gave is marked as missing.
- **Words.** All the real content in plain text: headings, sentences, figures, labels. Each part goes under the name its reader would look for. Leave them no gap to fill: the meaning comes before the example, an example shows what goes in, the step and what comes out, and every letter and unit is named. Check every fact. Cut what the reader would not miss, your own additions first: a sum worked out, a remark or a note stays only where it answers one of the three. Invent no people, quotes, logos or results; say what is missing.
- **Job.** The one thing the reader does with it:

| | | | |
|---|---|---|---|
| `recall` know it by heart | `look-up` find one fact fast | `decide` work out which one applies | `rehearse` practise saying it |
| `mechanism` see how it works | `procedure` do the steps | `compare` weigh the options | `persuade` be convinced, often in a room |
| `approve` say yes or no | `monitor` watch it live | `track` keep up their own progress | `explore` look around in data or a collection |
| `navigate` find the way | `story` follow what happened | `launch` want it, come, buy, join | `transact` apply, book, order |
| `code` understand code | | | |

## 2. Be dealt a hand

```bash
node "${CLAUDE_SKILL_DIR}/scripts/deal.mjs" --job recall --as print --tone calm,scholarly --about "organic chemistry reactions sheet"
```

- `--as` `page` (web page, artifact), `app` (a tool or dashboard people work in), `slides` (any deck, .pptx included) or `print` (PDF, handout, poster, document).
- `--tone` how it should sound to this reader where they will use it, which may be far from what the subject is like. One to three of: official, technical, scholarly, civic, industrial, scientific, plain, calm, warm, elegant, luxurious, playful, festive, loud, sporty, handmade, youthful, dramatic, optimistic, serious.
- `--brand "what is fixed"` when they have a template, brand or existing product. `--plain` when they ask for plain, barebones or no design. `--with HAND` for a companion piece, such as the handout to a deck.
- Several options to choose between: one hand for each.

It prints what is known about that kind of job, six design systems in short, what this person has said about earlier work, and what has been made before. If fewer than three of the six could draw this content, `swap` deals six others.

A plain hand has nothing to choose: set it as it says, go to step 7, and hand it over.

## 3. Have the ordinary one made

Yours has to beat what this person would have got anyway, so have that made now, while you design. Start a subagent in the background with this prompt:

> Do what is asked in SCRATCH/request.md. Make it as well as you possibly can and finish it completely. Work alone, without the bespoke skill. If it keeps what people put in, let it open with a few entries that are marked as made up and go with one press, so that it can be seen in use. Save everything in SCRATCH/ordinary, change nothing outside it, publish and send nothing, and answer with only the path of the finished file.

Never open what it makes, because you would drift towards it. Only the script and the strangers of step 8 look at it.

## 4. Propose three, build one

You cannot tell which of your own ideas is the good one, so propose three and let a stranger choose.

**Each is led by one large picture the piece will be remembered by.** It comes out of this content and this reader’s own day: the evidence counted out one by one, the object drawn, the rule worked through, the sheet they will be handed, the shelf they share. Words set huge are not yet a picture: draw the things they name. Asked for a diagram, a map, a chart, a dashboard or a tool, that thing is the picture: all of it, drawn as one scene with its words on it. It shows this reader the main point at a glance (what goes wrong for them, where they said so) and needs no explaining. Three proposals, three different pictures.

**The idea goes on after the first view.** The things in the picture are what the later parts are made with: counted, moved on, opened, marked, measured again, each time doing that part’s own work. A part they never reach could stand in anybody’s document.

**A web page is worked like a thing.** Read `references/live.md` before you write the proposals for one. Its picture is something with parts and weight, and each proposal says four things about it: what it does by itself, how it answers the pointer or a thumb, what scrolling does to it and which part of the page it has turned into by then, and what the visitor sets, drags or tries to get an answer of their own. All four come out of what this thing really does. The words stand ready and still from the start.

**Each is drawn in a system of its own.** A system is a way of drawing and setting words: a line, a light, inks, letters, a page. What it was first used to draw stays behind, and nothing gets drawn that is not in this content. For each picture take the system whose way of drawing shows it best and whose page can carry all the rest. Open the sample pictures of the ones you lean towards first.

Write them in `SCRATCH/proposals.md`, each under a heading with the letter of its system (`## B`), in about 150 words, 200 for a web page: what it is; how it looks (ground, colours, letters, picture); exactly what the reader sees first, with the real words and how much room the picture gets; where every other part goes, and what the things in the picture do there; for a web page the four things above.

```bash
node "${CLAUDE_SKILL_DIR}/scripts/deal.mjs" pick HAND SCRATCH/proposals.md
```

It prints a prompt. Start a new subagent with exactly that. Then `take` the proposal it puts first, which prints that system in full. Build that one, with everything the stranger says must be got right.

## 5. Plan it

```
READER    who, where, how long, what they can do afterwards
FORM      what it is, plainly the thing they asked for, and its parts in the order this reader needs them, each under
          the name they would look for
ANSWERS   for each of the three things they come for, the one place where all of it stands together, labelled in their
          words, and what the eye meets before it gets there. More than two stops: arrange it again
TROUBLE   what they say goes wrong for them, if anything: two things they mix up, a step they forget, a question they
          dread. The first view answers it, and the picture shows it: the trap by its name, the rule in one sentence,
          the reason in words. Where a press can answer, short cases to try come next. Each asks for the whole answer
          they will have to give in earnest, says which part it belongs to, and has nothing beside it that gives it
          away. The reason follows, and the ones they missed can be called up again
AGAIN     in a tool: what they will do over and over (put in a cost, tick a day, find a name), and each thing it asks
          them for then: only what they named themselves. What is nearly always so is filled in (today); what differs
          each time waits empty, so that nobody saves a guess. Beside it stand how to make an exception and what the
          entry will do. The rule that works on it is the one they gave, no finer, in a sentence they could repeat to
          somebody else. Each result has beside it, in figures, what it is made of, so that they can show it to
          somebody who doubts it
FIRST     everything in the first view, top to bottom, as real words and real things: the picture, the title, and only
          what the reader needs in order to start
PICTURE   what is drawn, from which data or measurements, in the system's own way of drawing, in a place of its own:
          40 to 70% of a slide, a poster, a cover or an opening screen, a quarter to a third of anything people read
          or look things up in. The words that say what it shows stand right at it. A row of small icons is not a picture
SHOWN     each other step, amount, date, choice and comparison that is quicker to see than to read, and the small drawing
          that shows it, in the picture’s own hand and often with things out of the picture: counted out, measured off,
          marked, moved on one step. One amount in each drawing. What would need labels of its own to be understood
          stays in words, in rows that read straight across
LIVE      on a web page. ITSELF: what moves in the first view untouched. POINTER: how the thing answers a pointer, and
          a thumb. SCROLL: its states, from which to which, over how many screens, the words at each stop, and which part
          of the page it turns into. HAND: what the visitor sets, drags, opens or tries, and the answer they get, in the
          picture and in a sentence. STILL: what stands there with no script, or for somebody who wants no motion
WORDS     the block or the columns they stand in, and the edges those share. Only short labels go into the picture,
          and they stand level. A sum or a proof of more than one step stands one step to a line, the way they will
          write it down themselves
PARTS     every other part the person asked for: its share of the room, and how the reader gets to it. What they
          need in the moment is in sight, never behind a click. So is the way to each part, on a page longer than
          three screens
LEARN     whatever a stranger would have to work out before using it: a code, a symbol, a fold, one thing drawn as
          another, or drawn otherwise than where they will meet it in earnest (the graph in the exam, the form at the
          counter). Change the plan until this says nothing
LEVELS    face, size and weight of each, so that nobody can confuse them at arm's length: 1 the title, at least four
          times the text; 2 the headings, half as large again as the text and heavy; 3 the one kind of thing this
          reader keeps looking for (the term, the formula, the price, the next step), as loud as a heading wherever
          it stands; 4 the text, in one size; 5 labels, a little smaller
COLOUR    each hex, its share, and what it means: something in this content, the same all the way through. What is read,
          not only glanced at, stands dark on white or on the lightest ground there is
EDGES     which rules, corners and boxes there are, and what each one separates
QUIET     what stays plain so that the picture can be bold
SWAP      another product or subject this could be shipped for, unchanged
```

If SWAP has an answer, change PICTURE until it has none.

## 6. Build it finished

This is the real work, so give it most of the time: every part designed, every state, every label, nothing left as a sketch.

- Give the picture its room first and draw it well. Then set the words in one or two columns, with the same left edges from top to bottom and from page to page. Things of one kind are set in one way, so the eye can run down them and compare.
- Follow the system's letters, colour shares and lines exactly. When it gives no value for something, work it out from the ones it gives.
- Read `references/pictures.md` before drawing anything, and draw with the library it describes (`node "${CLAUDE_SKILL_DIR}/scripts/draw.mjs" --help`). It engraves, hatches, carves, shades, maps and builds solids, so nothing has to be put together from circles and boxes.
- On a web page the thing and its scene come before everything else. Build them with `assets/live.js`, the way `references/live.md` shows, and film them (`node "${CLAUDE_SKILL_DIR}/scripts/film.mjs" page.html --out SCRATCH/film`) until every frame is worth looking at. Only then dress the rest.
- Look at every part while you make it. `node "${CLAUDE_SKILL_DIR}/scripts/snap.mjs" page.html --of "#chart" --zoom 2 --out SCRATCH/now.jpg` pictures any part, at any size, after any press, several on one sheet.
- Make the levels loud: size first, then weight, then the system's strongest colour. Even grey pages are the commonest reason a good idea looks unfinished.
- Say each thing once. What space and position already say needs no box, line or label. Where the reader has to act, the one thing to press is the loudest thing after the title.
- Every heading sits closer to its own text than to what came before. Things that belong together are at least twice as close as things that do not.
- Write like a person who knows the subject talking to this reader: whole sentences, plain verbs, their words.
- Going onto claude.ai as an artifact, deck or doc: read `references/claude-ai.md` first.

## 7. Look at it

```bash
node "${CLAUDE_SKILL_DIR}/scripts/look.mjs" FILE --as print --hand HAND --against SCRATCH/ordinary/FILE
```

It opens the file at every size or page that matters and lists signs of a default look, likeness to earlier designs, and faults. A sign means the decision behind it was weak, so change the decision, not the property. `--keep NAME "why"` (the name as it is printed, brackets included) is for a sign that is truly right here, or for a fault of place, size or colour that the script sees wrongly (two at most). Repeat until it says READY.

In a quiz, a tool or any page that changes when it is used, most of the reader's time goes to what comes after the first press. Have that looked at too, once for each thing a press brings up: `--state "wrong answer" ".choice:nth-child(2)"` (`;` between several presses, `wait 5` in seconds for what a press sets going).

A web page is filmed as well: opening, under the pointer, scrolled from top to bottom, and before and after each thing a visitor can work. Read `film-scroll.jpg` and `film-hand.jpg` like a strip cartoon. Is every frame a finished picture, with words that can be read at that moment? Do the frames alone tell what the thing is and what it does? Is there a moment somebody would show to a friend?

Then open the sheet it made and look at it as a picture. Cover the words (`snap.mjs` with `--no-words`): is what is left worth looking at, and does it still show the main point? From arm's length, can you find the title, every heading, and the thing this reader keeps looking for? Is there one clear place to start, and does the eye know where to go next? Does anything collide, crowd, float or sag? Is any part dull, or drawn worse than the rest? Would the reader want to use it? Fix what you see.

## 8. Hold it against the ordinary one

When READY comes with prompts, start a new subagent for each of them, all at once, with exactly that prompt.

The third checks whether everything yours says, shows and does is right. Look into each thing it reports and correct what is really wrong, whatever the others chose. A plain piece gets only this one.

The first two do the reader’s job with both pieces, without knowing whose is whose. Give the last line of each to the dealer:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/deal.mjs" verdict HAND "FIRST LOOK 2, EASIER 2, BEAUTIFUL 2, MADE FOR THIS 1, SEND 2, K7Q" "FIRST LOOK 1, EASIER 1, BEAUTIFUL 1, MADE FOR THIS 1, SEND 1, M4T"
```

It says whether yours has won, needs another round or needs another idea, and what to do next. Once it has won, ask nobody else which is better: correct what they named, put in what they found missing, and look once more. If that prints one more prompt, for the words that are new since the content was checked, use it and correct what is wrong. Then hand it over.

Until then change it in this order. **First take out** what they never needed, what says something again, and what crowds the things they came for: after a round there is less on each page or screen than before it. What they found missing takes the place of something that went or, in a page or an app, gets a screen of its own. **Then bring together** what they had to collect. Where the other piece got them there sooner, take over how it arranges that part (what stands beside what, and in which order), never its picture or its look. **Only then** enlarge, redraw and reletter, in your own design’s way of drawing. A mistake in the content is corrected whoever finds it and whenever.

With no subagents available there is no ordinary version. Set the same words plainly in `plain.html`, black on white, in the order that serves the reader best, and look with `--beside plain.html`. Then answer the brief’s questions in writing yourself, with the sheet at a third of its size.

## 9. Hand it over

A page, a tool or a deck shown from a browser goes through one more script. It puts the fonts and pictures inside the file, and makes a deck fit any window and move with the arrow keys or a clicker:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/pack.mjs" page.html "the name they would look for.html"
```

A PDF is copied out of the folder `look.mjs` made it in, which is emptied after a day, under a name like that too.

Give them that file, one or two plain sentences on what it is and how to use it, and anything you assumed or could not check. If yours never reached READY, or still lost on something, say so. Leave the ordinary version out of it, unless the dealer said to give them both.

On an iPhone a page opened from Files is only a preview, in which no script runs. If they will use it on a phone, publish it as an artifact where that is possible, or let everything that matters work without a script.

When they react, keep their words, because every later hand will show them:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/deal.mjs" said disliked "too busy, looks like a template" --hand HAND
```

If they do not like it, deal again and build from the words. Recolouring the same design is how the old look comes back.

## When something already exists

A change to a piece you made with this skill stays in its design. `node "${CLAUDE_SKILL_DIR}/scripts/deal.mjs" past` lists those pieces with their hands, and `show HAND` prints one again. Make the change as well as the rest was made, look (step 7), and hand it over. Deal again only when it is the look they do not like.

For anything else, run `look.mjs` on it to see what gives it away. Keep its words, facts and features, and drop its design. If people already use it, also keep their landmarks: names, order, shortcuts. Then start at step 1.

## When a script cannot run

No Node: get random numbers from the shell or Python and use them to draw six systems from `data/systems.json`. What is known about each job is in `data/forms.json`, and the rules for each medium are in `data/rules.json`. No Chrome: take screenshots any way you have, and check them against `references/by-eye.md`.
