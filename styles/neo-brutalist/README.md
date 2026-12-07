# Neo-Brutalist

Flat saturated color, black outlines, hard offset shadows and type that slams into place.

## The study

Neo-brutalism in digital design (roughly 2019 onward, seen in indie tools, Gumroad-style stores
and Figma community files) borrows from brutalist architecture's honesty and from 1990s web
pages that looked like nobody had touched them. It is a reaction against the glassy, soft,
safe look of venture-funded interfaces.

- **Grids.** A visible, chunky structure: cards with thick borders sitting edge to edge, slightly
  rotated stickers, elements that overlap their neighbors on purpose. Alignment exists but is
  allowed to be broken for effect.
- **Type.** Heavy grotesques and monospaced faces, big and tight, often in black on a loud
  background. Mono is used for labels and metadata to signal "this is a system". No light weights.
- **Color.** Cream or pastel yellow ground, pure black ink, then a few raw flat colors: hot pink,
  electric blue, lime. No gradients, no transparency. Everything is a block of color.
- **Shape.** 3 to 6 px black outlines and a hard, unblurred drop shadow offset down and to the
  right: the shape looks like a physical sticker or a stacked card.
- **Timing and easing.** It moves like an arcade game: snappy, stepped, overshooting. Things punch
  in, cards slam down, nothing eases politely. Durations are short, 0.2 to 0.5 s, with a spring
  that overshoots on landing.

## Design decisions

- **Palette.** Butter yellow ground `#fff4c2`, pure black ink and line, hot pink `#d6006f` and
  electric blue `#2646e6` as the two accents, white cards. Ink is 19:1 on the ground, and the
  accents clear 4.5:1 so they can carry type.
- **Type.** Space Grotesk 700 for display at minus 0.04 em, Space Grotesk 500 for text and Space
  Mono Bold for tiny uppercase labels. Display is set very large and tight.
- **Grid and shape.** A 2 percent margin, a 20 px gutter, a 12 percent corner radius, 6 px
  strokes and a hard shadow derived from the ink color. Halftone dots give the ground a printed feel.
- **Motion.** Display words punch in from 170 percent scale on a spring, headlines slam as lines,
  labels type on, lists pop item by item. Exits are quick wipes, as if cards were swiped off the
  table. Transitions: cover, push, wipe, white flash and blinds at 0.45 s. No motion blur
  (shutter 0), because crisp is the point.
- **Finish.** Almost none. A little grain and a punchy grade (high saturation, higher contrast).
- **Sound.** Playful 124 bpm music, a youthful voice, rich punchy effects.

## Use it for

Indie product launches, creator tools, anything that wants to feel honest, human and a little
rebellious. Avoid it for finance, healthcare or any premium positioning.

## Influences, not copies

The style is a shared genre vocabulary. No specific site's layout, brand color or mascot is used.
