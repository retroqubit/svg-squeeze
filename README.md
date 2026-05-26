# SVG Squeeze

Drop an SVG, see exactly what was removed and what it saved, and compare the before and after side by side. Nothing is uploaded — the file is read with `FileReader` and parsed in the tab.

**Live:** https://retroqubit.github.io/svg-squeeze/

## Why

Most SVG optimisers report one number. "42% smaller" tells you nothing about *what went*, and the difference matters: a stripped comment and a stripped `<title>` are not the same event — one is dead weight and the other is an accessibility regression for anyone using a screen reader.

SVG Squeeze reports a line per pass:

```
comments removed ×1
editor attributes and metadata removed ×7
empty groups removed ×2
path data rounded to 2dp ×2  −64 chars
attributes already at their default removed ×4
```

## What it will not do

Nothing here rewrites geometry beyond rounding. Merging adjacent paths, converting shapes to paths and collapsing transforms save real bytes, and they are also where optimisers start drawing subtly different pictures — a hairline that vanishes at one zoom level, a join that changes shape. The passes that stay are the ones where the rendered result is provably identical.

The same rule governs attribute removal. `fill-rule="nonzero"` is the initial value, so it looks safe to delete — but it is *inherited*, so deleting it from a child whose parent group sets `fill-rule="evenodd"` changes the picture. Inherited attributes are only removed when no ancestor sets them.

## The path scanner

The `d` attribute is where the bytes are, and it is also where a careless optimiser breaks a file. `js/pathdata.js` is a character scanner rather than a regex, because path data has three details that regexes get wrong:

- **Commands repeat implicitly.** `M0 0 10 10 20 20` is a move followed by two line-tos — and `m` repeats as `l`, not as another `m`.
- **Arc flags are single characters** and may be packed against their neighbours: `a5 5 0 015 5` is `0 1 5 5`, not `0 15 5`.
- **Numbers need no separators** when the sign or decimal point already ends the previous one. `1-2` is two numbers, `.5.5` is two numbers, and `1e-7` is one.

The writer applies those rules in reverse to drop every separator that is not doing work:

```
M 10.00001 20.5 L 30.123456 -40.7   →   M10 20.5L30.12-40.7
```

## Features

- **Drag and drop**, file picker or paste.
- **Precision slider**, 0 to 5 decimal places, applied to path data and numeric attributes.
- **Keep or drop `<title>` and `<desc>`** — on by default, and the status bar nags if the file has no title at all.
- **Side-by-side preview** rendered from the real markup, so a broken result looks broken instead of blank.
- **Per-pass report** with counts and characters saved.

## Running locally

No build step, no dependencies:

```bash
git clone https://github.com/retroqubit/svg-squeeze.git
cd svg-squeeze
python3 -m http.server 8000
# open http://localhost:8000
```

## Project layout

```
index.html        markup and layout
css/style.css     theming via custom properties
js/pathdata.js    the path data scanner, rounder and writer
js/optimise.js    the document passes and the report
js/app.js         file handling, previews, wiring
```

## License

MIT — see [LICENSE](LICENSE).
