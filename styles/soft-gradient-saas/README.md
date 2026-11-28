# Soft Gradient SaaS

A sunrise instead of the usual purple haze: apricot, rose and sage on warm white, soft cards, round type.

## The study

The soft gradient look came out of the 2018 to 2023 wave of software marketing: Stripe-era mesh
gradients, glassy cards, and rounded geometric sans. It succeeded because it signals "friendly and
modern" at a glance, and it is now so common that its default palette (violet into blue) has become
a cliche that makes products look interchangeable.

- **Grids.** A centered column with a very clear hierarchy: a small label, a big headline, one line
  of support, a product card floating below it. Cards have generous padding and large radii.
- **Type.** Rounded or geometric sans in heavy weights for headlines (Circular, Inter Display,
  Plus Jakarta), regular weight for text. Tight tracking at display sizes, plenty of leading in
  body copy.
- **Color.** Mesh gradients: three or four soft color blobs on a light ground, always analogous
  or near-analogous so they blend without turning muddy. The cliche is cool violet and blue. The
  alternative used here is warm: apricot into rose, balanced by a cool sage, which reads as
  optimistic and human instead of generic.
- **Depth.** Soft, large, low-opacity shadows; cards lift off the ground by a few pixels of blur
  rather than hard edges. Glass is used sparingly.
- **Timing and easing.** Smooth springs with a very small overshoot, content that fades up with a
  touch of blur, a floating camera that drifts a few percent. Transitions are dissolves, soft
  luminance mattes and zooms. Durations of 0.8 to 1 s, nothing abrupt.

## Design decisions

- **Palette.** Warm white `#fbf6f0`, aubergine-brown ink `#2a1f1d`, vermilion `#d9472b` and teal
  `#0f7a74` as accents. The mesh is apricot and rose with a hint of sage. Nothing in the palette
  is purple or blue.
- **Type.** Plus Jakarta Sans 800 for display and 500 for text, with Instrument Sans for tiny
  labels. Display is at minus 0.04 em.
- **Grid and shape.** 3 percent margins, 26 px gutter, a 30 percent corner radius, soft depth
  shadows on filled shapes.
- **Motion.** Display and headlines arrive from a 30 px blur, support text rises through a mask,
  shapes pop with a small spring. The camera drifts and pushes in 4 percent with strong parallax
  and a shallow depth of field in the finishing pass. Transitions: luma dissolve, mask wipe, zoom
  through, light sweep and dissolve.
- **Finish.** A warm, slightly lifted grade, soft light leaks, depth of field at 40 percent.
- **Sound.** Uplifting corporate music at 118 bpm, a warm voice, soft effects.

## Use it for

SaaS product tours, onboarding, feature announcements, anything that should feel approachable.
Avoid it when you want grit or authority.

## Influences, not copies

The pack is built from the genre's ingredients and deliberately steps away from its default palette.
