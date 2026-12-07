# Data and chart story

One insight per scene. Each chart is typeset like a good newspaper graphic: the story in the headline, the proof in the highlighted mark, numbers formatted for people, a source underneath.

Use with `marketingagent genres show data-story` (the full playbook) and `genres plan data-story --duration N` (a scene list for a length).

## How a professional approaches it

A data film argues one point at a time. Professionals write the headline as a sentence that is true of the chart, pick the chart form from the question, highlight only the mark that proves the point, mute the rest, format numbers for people, and cite the source. They never put two insights on one chart.

## Structure

Default length 45 s (allowed: 20, 30, 45, 60, 90). Three insights is plenty. A fourth belongs in a second film.

| Beat | Purpose | Templates | Seconds |
| --- | --- | --- | --- |
| Frame | Say what the data is about and why anyone should care. | `hero-title`, `big-number` | 3 to 5 |
| Evidence | The main chart, with the one thing to see highlighted. | `chart` | 6 to 10 |
| The turn | A second chart or callout that complicates or deepens the first. | `chart`, `insight-callout` | 5 to 9 |
| So what | What the numbers mean for the viewer. | `insight-callout`, `comparison`, `big-number` | 4 to 7 |
| Close (optional) | Source and a final line. | `cta-end-card`, `hero-title` | 3 to 4.5 |

## An example sequence

1. `hero-title` or `big-number` (4 s): the finding.
2. `chart` kind `line` (8 s): the trend, with a note on the turning point.
3. `chart` kind `hbar` (8 s): who leads, the leader highlighted.
4. `chart` kind `donut` or `map` (7 s): share or geography.
5. `insight-callout` (6 s): what it means.
6. `cta-end-card` (4 s): source and next step.

Data can be a CSV or JSON file: `"src": "data/users.csv"`.

## Pacing and sound

- Average scene 5 to 8 s; text holds at least 2.5 s; no scene over 12 s.
- Transitions that suit it: dissolve, push, luma-dissolve. Give a chart time to draw (about 1.5 seconds), time to read (three seconds), then move on. Races and maps need up to six seconds.
- Voiceover: **usually**. Narration reads the chart for the viewer: what to look at, then what it means.
- Music: `minimal-tech`, energy `calm`, 88 to 108 bpm. Sound effects: `sparse`. Captions: optional.
- Styles: `swiss-minimal`, `soft-gradient-saas`, `editorial-serif`, `flat-explainer`. Clean, neutral grounds keep color for meaning. Editorial serif gives data a newspaper authority.

## Hooks

The hook has 4 seconds.

- **The surprising number**: "Revenue grew 3x in two years." Lead with the finding; the chart is the proof.
- **The contrast**: "Everyone is growing. Only one is profitable." Sets up a chart that separates them.

## The script

Formula: **Finding, evidence, complication, meaning**. About 12 to 30 words per scene.

1. State the finding first
2. Show the chart and name the mark to look at
3. Add the complication
4. Say what it means
5. Cite the source

## Assets

Needed: Data as CSV or JSON, or the numbers inline; What the data is and where it came from. Helpful: Brand colors; Logo.

## Common mistakes

- Two insights on one chart
- Highlighting nothing, so the eye wanders
- Axes that start somewhere misleading for bars
- Pie charts with more than five slices
- Raw numbers (4813200) instead of formatted ones (4.8M)
- No source

## Before you call it done

- [ ] Is the headline a sentence that is true of the chart?
- [ ] Is exactly the mark that proves it highlighted?
- [ ] Do bars start at zero?
- [ ] Are numbers formatted for people, with units?
- [ ] Is the source named?
