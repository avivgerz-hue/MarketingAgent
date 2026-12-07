# Layout

Layout is constraints, never pixels. One layer description reflows to 16:9, 9:16 and 1:1.

## The grid

Every layer sits on a 12 column by 12 row grid inside a safe frame:

| `frame` | Size | Use |
| --- | --- | --- |
| `title` (default) | 80 percent of the canvas, less the style margin | Text and anything important |
| `action` | 90 percent | Shapes and images that may run nearer the edge |
| `full` | The whole canvas | Deliberate bleeds. Exempt from the safe area check |
| `social` | On 9:16: about 11 to 72 percent of the width and 15 to 65 percent of the height. On other shapes: same as `title` | Vertical film for TikTok, Reels or Shorts, which draw buttons, captions and profile bars over the edges. Use it in `layout.at["9:16"]` |

`layout.box` is `{ "col": 1, "span": 12, "row": 3, "rows": 8 }`: first column, number of
columns, first row, number of rows. The default is the whole frame.

## Anchors

`layout.align` (`start`, `center`, `end`) places the content horizontally inside its box and
`layout.valign` vertically. Text aligns by its optical edges: the top of the first line's capital
letters and the baseline of the last line, so a headline lines up with the grid and with a
label above it, not with its line box.

Text alignment inside the block follows `props.align` (`left`, `center`, `right`), which defaults
to match `layout.align`.

## One layer, three shapes

`layout.at` overrides the layout for a single aspect. Anything left out stays as written:

```json
"layout": {
  "box": { "col": 1, "span": 12, "row": 3, "rows": 8 },
  "valign": "center",
  "at": { "9:16": { "box": { "row": 4, "rows": 6 } }, "1:1": { "box": { "row": 3, "rows": 7 } } }
}
```

Type sizes are the same in every aspect (they come from the style), so narrower shapes break
text into more lines. A portrait film needs taller boxes for the same words. Check them all:
`marketingagent check`.

## When text does not fit

`check` reports `text-overflow` with the aspect. Fixes, in order of preference:

1. Give the layer more rows or columns for that aspect with `layout.at`.
2. Cut words, or use a smaller `role`.
3. Add `"fit": "shrink"` to the props: the size reduces up to about half until it fits, and
   `check` notes it as `text-shrunk`.
4. Use `props.scale` below 1 for that layer.

A single word that is wider than the box at the smallest size is always an error. Rewrite it.

## Vertical film for social platforms

TikTok, Instagram Reels and YouTube Shorts cover the top, the bottom and the right edge with their
own interface. `check --browser` warns (`outside_safe_zone`) about text in those zones. For a 9:16
cut meant for them, set `"frame": "social"` in each layer's `layout.at["9:16"]` and choose boxes
inside it. The grid then covers only the clear area, so the same type is smaller and rows are
shorter. `examples/hello` does this.

## Overlap and safe areas

Layers on screen at the same time must not overlap: `check` reports `overlap`. Layers that are
never on screen together (one leaves before the other arrives) are fine. Set `layout.overlap` to
`true` only when the overlap is the design. Content outside the action safe area is
`outside-safe`, unless `layout.frame` is `full`.

## Stacking

Later layers are on top. Backgrounds always go underneath, and layers with `"camera": false`
stay above the moving ones.

## Common patterns

- **Label above a headline:** label `row` 1 `rows` 1, headline `row` 3 `rows` 8, `valign` center.
- **A rule under a headline:** a `shape` of kind `line` at `row` 11, `valign` center, `grow` in.
- **Big type bottom left:** headline `valign` `end`, `align` `start`.
- **Centered outro:** `align` `center`, `props.align` `center`, a smaller label below.
