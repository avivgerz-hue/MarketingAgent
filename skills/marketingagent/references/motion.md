# Motion runtime (`MA`)

Compositions load `assets/ma-motion.js`, which defines the global `MA`. Everything is a pure
function of time: the timeline recomputes absolute values on every seek and remembers nothing.

```js
var tl = new MA.Timeline({ duration: 5 });
tl.fromTo("#headline", { opacity: 0, y: 24 }, { opacity: 1, y: 0 },
          { at: 0.4, duration: 0.8, ease: "out" });
tl.to("#headline", { opacity: 0 }, { at: 4.4, duration: 0.5, ease: "in" });
tl.set("#cta", { opacity: 1 }, 3);                 // step at an instant
window.__timelines = window.__timelines || {};
window.__timelines["my-scene"] = tl;               // write this line literally, the linter reads it
tl.time(0);
```

## API

- `new MA.Timeline({ duration })`, then `fromTo(targets, from, to, opts)`, `to(targets, to, opts)`,
  `set(targets, props, at)`. `opts` is `{ at, duration, ease?, stagger? }`. `at` is absolute
  seconds from the start of the composition.
- `targets`: a CSS selector, an element, an array or NodeList, or any object (animates its
  properties directly, useful for canvas).
- Properties: any CSS property in camelCase. Numbers get `px` except `opacity`, `zIndex`,
  `fontWeight`, `lineHeight`, `flexGrow`, `flexShrink`, `order`. Strings blend when their numbers
  match (`"blur(8px)"` to `"blur(0px)"`), colors blend in OKLab. Transform shorthands: `x y
  xPercent yPercent rotate skewX skewY scale scaleX scaleY`, composed into one `transform`.
- `stagger`: seconds between targets, or `{ each, from: "start" | "end" | "center" }`.
- Two tweens must not overlap on the same property of the same element. That throws.
- Before a tween starts the property holds its `from` value, after it ends it holds its `to`.
- `MA.splitText(el, { mode: "chars" | "words", mask: true })` returns `{ pieces, words }`. With
  `mask`, each piece sits in a clipping box so it can rise from an invisible line (pair with
  `yPercent: 115` to `0`).
- `MA.createRandom(seed)` gives `next()`, `range(a, b)`, `int(a, b)`, `pick(list)`, `shuffle(list)`,
  `fork(label)`. This is the only allowed randomness.

## Easings

| Name | Use |
| --- | --- |
| `out` | The default for things entering. Fast start, long soft landing |
| `standard` | General movement within the frame |
| `outSoft`, `outQuart`, `outCubic` | Gentler entrances |
| `outExpo` | Sharp reveals, rules and lines drawing |
| `in`, `inExpo` | Things leaving |
| `inOut`, `inOutQuart` | Moving between two resting positions |
| `backOut` | A small overshoot. One per scene at most |
| `spring`, `springSoft`, `springBouncy` | Playful styles. Rare |
| `drift` | Constant speed. Only for continuous mechanical motion such as a slow push in |

There is no `linear`, and the linter rejects the string `"linear"`.

## Do not

Call `setTimeout`, `requestAnimationFrame`, `Date.now`, `Math.random`, `fetch`, or use CSS
`transition` or `@keyframes`. The linter fails all of them.
