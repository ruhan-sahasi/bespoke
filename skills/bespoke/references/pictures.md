# Drawing it

Pictures give generated work away faster than anything else. A scene put together from circles and rectangles tells everyone that nobody looked at the real thing. A good picture here comes from numbers or from structure. Choose it by what the content has.

| The content has | Draw | How |
|---|---|---|
| figures | the figures, plotted | every value on one scale, labels on the marks instead of a legend, the one that matters in the strong colour with a sentence beside it |
| an equation, rule or algorithm | its real output | compute it, 200 points or more for a curve, and use that path; put the case that goes wrong next to the one that goes right |
| a place or a route | a map from coordinates | real latitudes and longitudes; keep only what the reader needs; or a schematic at 0, 45 and 90 degrees |
| a thing | the thing, whole or cut open | from its measured parts, in the view it is known by |
| people doing something | the action, from the side | one or two figures and what they hold; the object between them is larger than their faces |
| steps | the same frame again and again | only the part that moved is in colour |
| a comparison | both at one scale, side by side | mark the difference and nothing else |
| a collection | every item as one mark | position means something, nothing is sampled |
| words only | the words | one phrase set to fill the width, or a real sentence taken apart |

If nothing in the table fits, use no picture and give the room to the type. A missing picture looks deliberate. A weak one never does.

## What makes a picture look made by someone

1. Every mark counts something or is a true part of the thing. A mark that counts nothing goes.
2. One picture leads. On a poster, a cover, a slide or a first screen it takes 40 to 70% of the area and may run off an edge. In something people read or look things up in, a quarter to a third, in a place of its own: beside the words or above them, never between them. Several small ones of equal size turn into clip art.
3. One drawing rule holds everywhere: one kind of line, one tilt, one way of shading. The second idiom is what breaks it.
4. Shade comes from the drawing itself: strokes, hatching, overlapping inks, solid black. A lighter and a darker tint of one colour on every surface is how generated pictures shade.
5. Colour follows one rule you could say in a sentence, and no colour appears that the rule does not produce. It lies in areas, not only in thin lines.
6. Things touch, overlap and differ in size. Equal items with equal gaps look automatic.
7. It rewards a second look: real ticks, seams, joints, courses, stitches.
8. Each label sits on, in or beside its thing, clear of every line, in the text typeface, never outlined.

## The drawing library

`node scripts/draw.mjs --help` (in this skill's folder) prints a small library and everything needed to use it: brush and pen lines, hatching, engraving, linocut, halftone, stones, wood, water, contours, solids and ground plans in perspective, figures in ten poses, maps, scales and labels. It returns plain SVG paths, so pictures survive PDF and PowerPoint. Write a short script that imports it, and draw the whole piece in the manner of its design system.

## Drawing a real thing so it looks finished

1. Look first. Find a photograph or a plan if you can, and write down the parts and their sizes. Everything is drawn from that list at one scale.
2. Take the view it is known by: a bicycle from the side, a violin from the front, a valve cut through the middle, a bird or a dog in profile.
3. Plot the outline: 20 to 60 points around the real silhouette, turned into one closed curve. The outline carries the likeness, so get it right as a plain black shape before any shading.
4. Draw half of anything symmetrical and mirror it.
5. Use three line weights at about 4 : 2 : 1 for outline, edges and detail.
6. Work from back to front. Where a line passes behind another, first draw the front one wider in the ground colour, then in ink, so the crossing reads.
7. Light comes from one side in every picture of the piece. No gradients.
8. Leader lines share one angle and end on the part.

Render each picture alone and open it at twice its size before it goes into the page (`node scripts/snap.mjs drawing.svg --zoom 2 --out now.jpg`): a touching label or a clipped leg never shows in the overview. Then cover the labels. Someone who knows the thing should name it in two seconds. If they could not, go back to the outline, change the view, or change the picture.

## Diagrams

A diagram is followed with a finger, so it stands on a grid.

- Every node shares a row or a column with another one. Notes share two or three left edges and one width, and none is squeezed in between lines.
- What always happens is the widest and straightest line, and it runs the way people read. What happens only sometimes branches off it and comes back.
- Lines run straight and turn once. One thickness and one colour for each meaning.
- Every label keeps the same distance from its thing. Times and amounts sit on the line they belong to.
- Empty room is at the edges. A hole in the middle, or a label floating in it, reads as unfinished.

## Plotting

- Generate the marks with a small script and check two of them by hand against the source.
- Start axes where the comparison is honest. Bars start at zero.
- Write the scale on the picture itself: two or three ticks with units, not a grid.
- Direct every label at the reader's question. “Rent, 41% of pay” rather than “Rent”.
- When several plots appear together they share one scale, or they say in words that they do not.
