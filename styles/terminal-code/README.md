# Terminal / Code

A developer's screen: monospace everywhere, phosphor green on near black, text that types itself.

## The study

Terminal aesthetics come from the real tools: VT100 and later xterm windows, Unix manual pages,
and the dark editor themes of modern developer tools. In film and design the look is shorthand
for "this is serious and technical", from The Matrix's green code rain to Mr. Robot's terminal
scenes.

- **Grids.** A character grid. Everything lives on columns of fixed width, aligned left, with
  prompts, indentation and comments. Headings are made with spacing and weight, not size.
- **Type.** Monospaced faces only: a heavy cut for titles, a regular cut for text, a lighter cut
  for comments. Capitals are rare. Punctuation is part of the design: slashes, brackets, arrows.
- **Color.** Near-black ground, light gray text, one phosphor accent (green or amber), and a dim
  gray for comments. Syntax highlighting adds a few more.
- **Texture.** Scanlines, a soft phosphor glow, a vignette and slight chromatic aberration at the
  edges for the CRT look.
- **Timing and easing.** Text appears the way a terminal prints it: character by character, or line
  by line, on a steady cadence. There are no easings, only steps. Cuts are instant, glitchy or
  wipe-like.

## Design decisions

- **Palette.** Ground `#0d1117`, ink `#e6edf3`, green `#3fb950` and amber `#d29922`. A 5 percent
  scanline pattern sits on top of the ground.
- **Type.** JetBrains Mono Bold for display and IBM Plex Mono for text. Both are OFL. Display
  tracking is minus 0.03 em so a monospace headline does not sprawl.
- **Grid and shape.** Square corners, 2 px strokes, no shadows.
- **Motion.** The type preset runs everywhere: titles at 25 to 40 ms per character, lists line by
  line. Shapes wipe on. Transitions are glitch, wipe, blinds, luma dissolve and flash at 0.4 s.
  No motion blur (shutter 0).
- **Finish.** Green phosphor grade at 90 percent, a 45 percent vignette, 25 percent chromatic
  aberration, 10 percent grain.
- **Sound.** Minimal tech music at 100 bpm, a plain male voice, digital effects.

## Use it for

Developer tools, APIs, changelogs, security and infrastructure products. Avoid it for consumer
or emotional stories.

## Influences, not copies

The pack takes the look of the genre. No specific terminal theme, film or product is copied.
