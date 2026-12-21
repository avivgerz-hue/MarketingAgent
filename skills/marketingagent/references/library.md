# The library: skills by other authors

`skills/marketingagent/library/` holds 100 skills written by other people and published under MIT or Apache 2.0.
We copied the text unchanged and kept each license next to it, so one agent can use all of them from one place.
`INDEX.md` lists them. Sources and what each one is good for:

| Source | Good for |
| --- | --- |
| marketingskills (Corey Haines, MIT) | 53 marketing skills: copywriting, copy editing, CRO, SEO, AI SEO, ads, ad creative, launch, pricing, offers, email, cold email, referrals, onboarding, analytics, A/B tests, positioning, PR, community, influencer marketing, free tools, marketing psychology |
| motion-graphics-skills (Charlie Hills, MIT) | Briefs for launch films, milestone reveals, title sequences, loops, newsletter promos, model showdowns |
| motion-skills (iart.ai, MIT) | Animation principles, lower thirds, talking head B-roll |
| video-agent-skills (Melvyn Malherbe, MIT) | Shorts and reels: scripts, editing, clips, B-roll, outlier research, publishing |
| claude-animation-skills (Artem Novitckii, MIT) | Looks for reels: sims, maps, breakdowns |
| brag (latent-spaces, MIT) | Project or site in, a 20 second launch film and share copy out |
| html-video (nexu-io, Apache 2.0) | Directions for logo outros, stat cards, glitch titles, light leaks |
| motionmaxxing (Tejashmakwana, Apache 2.0) | What separates a film from a slideshow |

## How to use it

1. `marketingagent library search "<what you need>"` ranks the skills by name and description.
2. `marketingagent library show <source>/<skill>` prints the skill. It lists the other files it comes with; read one
   with `--file references/<name>.md`.
3. Take the method (the questions it asks, the checklists, the taste) and write the result with our commands.

## Rules that stay in force

- These skills were written for other tools. Where one says to run `hyperframes`, use Remotion or GSAP, or call a paid
  service, do not: use `marketingagent` commands, and say which step you replaced. `library show` prints this warning
  on every skill. Files that told the agent to use Remotion or GSAP were not copied.
- Free, local and deterministic still apply. A step that needs an account, a key or a login is the owner's to do by
  hand; say so and offer the nearest thing that works here.
- Copy for a real person still goes through `launch --check` and `copy`. A library skill never overrides a check.
- To refresh the library from the upstream repositories: `node scripts/vendor-library.mjs <folder of clones>`.
