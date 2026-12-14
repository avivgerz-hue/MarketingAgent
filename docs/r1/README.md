# R1 still strips

Draft frames (540p) of one three scene film in the Y2K Chrome pack, rendered with the code before R1
(`*-before.png`) and with the current code (`*-after.png`).

- `follow-*.png`: lead and follow. Before, "and follow" is on screen at 0.3 s together with the lead word. After, it
  waits 0.25 s and arrives behind it, so the eye has one thing to read first.
- `accent-protection-*.png`, frames 3.0 to 4.7 s: the emphasis beat. After, "slow" swells to 108 percent after its
  line has landed (3.4 s) and settles.
- `accent-protection-*.png`, frames 5.6 to 7.0 s: text protection. After, a soft glow in the pack ground color sits
  behind the dark headline. It is subtle on purpose; the scene also shows the case the `text-over-media` rule exists
  for (a headline across a device), which the rule now reports.

## The two weakest packs

`pack-paper-cutout-*.png` and `pack-y2k-chrome-*.png` are contact sheets of the same six frame film, before and after the
design pass. Paper cutout: the hills no longer muddy the lower third (lighter, lower contrast layers), the tiny script
eyebrow became a readable label, and small print is darker. Y2K chrome: the chrome sheen is calmer behind text, the
eyebrow and source lines pass contrast. Both live in `styles/<pack>/tokens.json` and `motion.json`.
