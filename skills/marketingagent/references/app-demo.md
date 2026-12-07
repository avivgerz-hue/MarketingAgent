# App demos from real screenshots

**Start with the flow route**: `capture <url|folder> --flow flow.yaml` then the `demo` scene, or
`screens ./shots/*.png` for screenshots you already have. Both are in `references/real-material.md`
(cursor on curved paths, auto zoom, typing, scrolls, callouts, `demo plan` for voice timing). This
page is the older `app-shot` route: one screenshot per scene and a hand written step list. It still
works and is the right tool for a single screen with two or three targets.

A demo shows the real interface. `capture` drives a web app with a list of steps, photographs each
screen at twice the display resolution, and measures where every element you will interact with
sits. The `app-shot` template turns those numbers into a cursor that glides to each target, a
camera that zooms in before the click, and a ring that marks what changed.

## 1. Write a capture spec

```json
{
  "serve": "site",
  "viewport": { "width": 1440, "height": 900 },
  "scale": 2,
  "shots": [
    { "name": "week",    "setup": [{ "navigate": "/" }], "then": [{ "click": "#plan", "label": "Auto-plan" }] },
    { "name": "planned", "then": [{ "click": "#share", "label": "Share the plan" }] },
    { "name": "share",   "then": [{ "click": "#copy", "label": "Copy link" }] }
  ]
}
```

- `url` captures a running site (a dev server, a staging URL). `serve` serves a static folder from
  the project on a local port. One of the two is required.
- A **shot** is one screen. `setup` steps bring the page to the state to photograph; the
  photograph is taken; then the `then` steps are **measured and performed**, which leads to the
  next shot. So each shot lists what the film will do on that screen.
- Steps: `{ "navigate": url }`, `{ "click": selector }`, `{ "hover": selector }`,
  `{ "type": [selector, text] }`, `{ "press": key }`, `{ "scroll": pixels or selector }`,
  `{ "wait": ms }`. Add `label` to name a target.
- Use demo data. Hide notifications, keep private names, emails and tokens out of the page.

```bash
marketingagent capture capture.json --out captures
```

It writes `captures/<shot>.png` and `captures/capture.json`: each shot's file and, for each step,
the target as shares of the screen (`x`, `y`, `w`, `h`).

## 2. One scene per screen

```json
{ "id": "plan", "template": "app-shot", "params": {
    "capture": "captures/capture.json", "shot": "week", "device": "browser", "url": "app.orbit.com",
    "screens": [{ "name": "planned", "src": "captures/planned.png" }],
    "steps": [{ "target": { "x": 0.9, "y": 0.037, "w": 0.076, "h": 0.05 }, "label": "Auto-plan",
                "click": true, "zoom": 2.2, "at": 3.4, "then": "planned" }] } }
```

- Without `steps`, the targets recorded by `capture` are used (up to three, with their labels).
- `at` is in seconds after the scene starts. Time it from the voice: `f(word time) - scene start`.
  Give the camera about 2.5 seconds per step and no more than three steps per screen.
- `then` swaps to another screenshot (by name from `screens`) just after the click, so the screen
  after the click appears. Chain screens with scene transitions (push, dissolve).
- `zoom` 1 stays wide, 2 is a close look, 3.4 is the limit. `ring: false` hides the highlight.

## 3. Look at it

`marketingagent sheet --at <times of each click>` for both 16:9 and 9:16. Check the cursor reaches
the target before the click, the ring sits on the element and the zoomed text is sharp. On 9:16 a
desktop screenshot is a wide strip; give it a headline above and consider capturing a phone sized
viewport (`"viewport": { "width": 430, "height": 932 }`) of a responsive site and using
`"device": "phone"`.

Short clips are not supported as video. A clip is a sequence of screenshots: take one shot per
state and swap them with `screens`.
