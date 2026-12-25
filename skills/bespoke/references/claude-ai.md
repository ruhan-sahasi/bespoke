# Publishing on claude.ai

The hand decides the look. These are the rules of the containers.

## A web page (artifact)

- One HTML document: `<!doctype html>`, `<title>`, viewport meta, and `<meta name="claude:search" content="what the page is and what can be done with it">` of up to 600 characters. Everybody who can open the page can read that, so it says nothing that the page does not show.
- Google Fonts links work. Scripts load from cdnjs, jsdelivr or unpkg. Pictures from other sites are blocked, so draw them or embed them as data URIs.
- Printing, downloads and alert boxes do nothing. For something to print, make a PDF as well.
- It opens in a pane about 720 px wide and on phones, and the viewer may be in dark mode. Fix one palette with `color-scheme` and paint both `html` and `body`.
- Publish with the artifacts server's `publish_files`, then give the link. Republish to the same slug when changing it.

## A slide deck (Slides type)

- Look for the person's own Design System artifacts first. If one fits, it is the brand: use `--brand`.
- `create_from_type`, then `publish_files` with the `base_version` it returned. Files live under `project/`: `deck.json`, `deck.css`, and one `<section id="…">` of 1920×1080 for each file in `slides/`.
- Keep 128 px of padding and text of 24 px or more. Notes go in an `<aside>` inside the section.
- These are dropped, so do not build on them: z-index, float, clip-path, mask, `url()` backgrounds, conic gradients, grid areas, columns, `text-wrap: balance`, and selectors using attributes, `:is`, `:where` or `:has`. Put later things later in the file to have them on top. Words inside an SVG `<text>` are not allowed: lay HTML over the drawing.
- Its own guide suggests typefaces, small labels over titles and coloured bars. That is its house style. Leave it.
- Check the slides before publishing by running `look.mjs` on the folder that holds `project/`. It reads the deck as it is, and also lists the CSS that would be dropped.

## A document (Docs type)

Docs keep their own typography, so the hand can only decide structure: what comes first, what is a table, what is a picture. When the look matters, make a PDF or a page instead, and say why.
