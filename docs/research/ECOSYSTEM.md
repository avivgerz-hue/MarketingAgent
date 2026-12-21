# The skill ecosystem, and how MarketingAgent grows from it

Researched 2026-12-21 with GitHub search (stars and licenses as GitHub reports them that day). Three
repositories were cloned and read: `latent-spaces/brag`, `coreyhaines31/marketingskills` and
`iart-ai/motion-skills`. The rest are judged from their listing only, and marked as such.

## The rule that decides what we may use

MarketingAgent is free, local and permissively licensed. So:

- **MIT, Apache 2.0, BSD, ISC, CC0:** we may adapt the ideas, structure and text, with the copyright
  notice kept (`THIRD_PARTY_NOTICES.md`, one row per source).
- **AGPL, no license, "NOASSERTION":** study only. Never copy a line. A repository with no license
  grants no rights at all.
- **Needs a paid API or key** (Higgsfield, Seedance, Renoise, FLUX): left out, even when the license is
  MIT. A skill that cannot run offline for free does not belong here.
- **Needs Remotion or GSAP:** their terms conflict with our goals. We may learn from the design thinking
  in these skills but copy none of the code.

## What exists

### Marketing and strategy

| Repository | Stars | License | What it is | Read? |
| --- | --- | --- | --- | --- |
| coreyhaines31/marketingskills | 67.5k | MIT | 53 skills: copywriting, CRO, SEO, ads, launch, pricing, social, video, email, onboarding, positioning | yes |
| alirezarezvani/claude-skills | 31.5k | MIT | 410 skills and agents across many fields | listing only |
| wondelai/skills | 3.7k | MIT | Marketing, UX and business frameworks from well known books | listing only |
| AgriciDaniel/claude-blog | 3.2k | MIT | Blog writer that researches sources | listing only |
| kostja94/marketing-skills | 1.2k | MIT | 160+ skills for SEO, social, influencer | listing only |

What the marketing skills do well, from `copywriting` and the repository layout:

- They begin by reading a shared **product marketing context** file, so the audience, promise and tone
  are written down once and every later skill uses them.
- They **diagnose the input first** (a blank brief, a draft, a page) and choose the path from that.
- They keep a **learnings log**, so angles already tested are not proposed again.
- Each skill is small and loaded when its description matches. There are 53 of them, not one giant file.

### Video, motion and animation

| Repository | Stars | License | What it is | Read? |
| --- | --- | --- | --- | --- |
| heygen-com/hyperframes | 111k | Apache 2.0 | The HTML to video engine MarketingAgent renders with | engine only |
| latent-spaces/brag | 24.6k | MIT | Project or URL in, a 20 second launch video and share copy out | yes |
| iart-ai/motion-skills | 3.5k | MIT | 10 skills: animation principles, explainer, lower thirds, chart animation, motion art direction, repo launch video | yes |
| artemnovitckii/claude-animation-skills | 3.4k | MIT | 16 skills for reels with no footage | listing only |
| nexu-io/html-video | 5.0k | Apache 2.0 | Programmatic video from HTML for coding agents | listing only |
| Tejashmakwana/motionmaxxing | 2.3k | Apache 2.0 | Turns plain AI videos into films | listing only |
| charlie947/motion-graphics-skills | 1.1k | MIT | 13 skills for launch grade motion graphics | listing only |
| Melvynx/video-agent-skills | 335 | MIT | Script, edit and publish shorts, reels and TikToks | listing only |
| DojoCodingLabs/remotion-superpowers | 227 | MIT | Video studio built on Remotion | listing only, Remotion |
| haidrrrry/claude-remotion-skill | 1.9k | MIT | Teaches an agent Remotion | listing only, Remotion |

### Study only, never copy

zhuyansen/awesome-claude-video-skills (NOASSERTION), Vincentwei1021/video-talkcraft (NOASSERTION),
nateherkai/herk-edit-kit (NOASSERTION), 0xsline/OpenChatCut (AGPL 3.0), machina-exm/film-studio-skills
(no license), the Higgsfield and Seedance sets (no license, paid API), andyhuo520/digital-human-koubo
and black-forest-labs/skills (MIT, but they call paid generation services).

## What brag does, and what it teaches us

Read from its README and `skills/brag-slim/SKILL.md`.

- **One command, one clear job:** a project or a website becomes a 20 second launch video, with share
  copy. People understand it in one sentence.
- **Real material:** it reads the project (or loads the live site) and reuses its real colors, fonts,
  components and screenshots, not generic stock.
- **Creative laws in the skill itself:** short (18 to 22 seconds), clear to a stranger who never heard of
  the product, lead with what it does and not how it is built, hook in the first 2 to 3 seconds.
- **Safety rules:** never carry secrets, keys, internal URLs or personal data into a public video.
- **A hosted version** (letsbrag.app) next to the free skill, and a slim variant that trusts the model
  more.

Where MarketingAgent already matches: `repo`, `capture`, `brand --from <url>`, `demo`, `critique`,
the 12 style packs and 11 genres. Where brag is ahead: it is a single memorable command, it writes the
share copy, and it is installed through three plugin marketplaces.

## What we do with it

One product, not a pile. Merging hundreds of skills into one file would make the agent slow and
contradictory. Instead:

1. **Keep the engine as the moat.** Deterministic renders, the critique tools, the style packs and the
   sound pipeline are what no prompt-only skill has.
2. **Add a strategy stage in front.** Before any film, a short product marketing context (audience,
   promise, proof, tone, one call to action) is written once, then used by `intake`, `concepts` and the
   copy lint. Distilled from the marketing skills, adapted, with notices.
3. **Add a distribution stage after.** A launch kit from the same context: titles and posts for X,
   Threads, Hacker News, Reddit and LinkedIn, a thumbnail, captions, and several hook variants to test.
4. **One command for the whole thing.** `marketingagent launch "<product>"` runs strategy, film and kit,
   and writes everything into one folder.
5. **Adopt brag's creative laws as lint rules**, not prose: duration window, hook in the first 2 seconds,
   stranger test, secret scrub. (The first two already exist.)

## Order of work

1. This research, plus `THIRD_PARTY_NOTICES.md`. (done in this commit)
2. Product marketing context: a file format, an `init` step, and `intake` reading it.
3. Marketing playbooks as references (positioning, hooks, launch, social, ad creative, copy editing),
   each short and loaded on demand, each with its source credited.
4. The launch kit command, with tests and a real example.
5. Motion craft references from the MIT motion skills (animation principles, art direction, lower thirds,
   chart animation), checked against our engine.
6. A second research pass on the repositories marked "listing only", reading before borrowing anything.

Every step ends the way every session ends: a real film or launch kit, looked at, and sent to the owner.

## Second pass (step 6): the video and motion repos, read

Cloned shallow and read: Tejashmakwana/motionmaxxing (Apache 2.0), nexu-io/html-video (Apache 2.0),
charlie947/motion-graphics-skills (MIT), Melvynx/video-agent-skills (MIT), artemnovitckii/claude-animation-skills
(MIT). Licenses were checked in each LICENSE file. Nothing was copied. The marketing and SEO repos
(alirezarezvani/claude-skills, wondelai/skills, AgriciDaniel/claude-blog, kostja94/marketing-skills) stay
"listing only": they are about SEO, blogs and general business frameworks, not video, so they do not change
this product.

| Repo | What it really is | Verdict |
| --- | --- | --- |
| motionmaxxing | A review system for AI films: a "never ship" list, twelve default reaches, six gates, "what good is" judgments from ranked human films | Best source of taste rules. Ideas adopted below |
| html-video | HTML to video with 14 agent backends; its best idea is turning a link (article, repo) into a content graph, then into frames | We already have `repo`, `capture` and `brand --from`. An article reader is the gap |
| motion-graphics-skills | 15 skills, each for one deliverable (milestone reveal, looping cover, newsletter promo, model showdown), plus a brand intake that writes `brand.md` and `MOTION.md` | The deliverables are the idea. Our context file and `brand` already do the intake |
| video-agent-skills | Editing footage a person recorded: cut shorts, b-roll, publish, translate | A different product (it edits footage; we generate films). Not pursued |
| claude-animation-skills | Looks borrowed from named channels and games (stick figure, low poly, Sims) | We have 12 style packs; copying a named creator's look is not a direction we want |

### What the read taught us (ranked by what it would change)

1. **Chrome is a tell.** Corner counters ("02 / 05"), step numbers, timecodes, film names in a corner, and
   scene labels are the most common mark of a machine made film. We say this in `motion-direction.md` but
   nothing enforces it. A copy lint rule `copy-chrome` would (small, pure, testable).
2. **States instead of events.** Plans that describe end states ("a phone showing the toggle") make slideshows;
   plans that say what happens make films. A line in the `concepts` scaffold hint and `director.md` would do
   it; a check is hard to make honest, so this stays advice.
3. **Invented proof.** Already handled for posts (`launch-number`). The same check on a film's on-screen numbers
   against `marketing-context.json` proof is a small extension.
4. **The article gap.** Turning a link into a film is what people ask for first. `repo` covers repositories;
   a `marketingagent article <url>` (authoring time, opt in, like `capture`) would read a page into the brief.
5. **Deliverables people post.** A milestone film ("1,000 stars": points that gather into the number), a
   measured seamless loop for GIFs and covers, and a newsletter promo. The milestone is the best fit for
   launch marketing.

### Not adopted, on purpose

- Anything that edits recorded footage (a different product).
- A named creator's look.
- Their hosted or paid parts. Their backends need agents we do not depend on.

### Proposed next steps (the owner picks)

A. `copy-chrome` rule with a museum film, tests and a row in `critique.md` (about one session of care).
B. `marketingagent article <url>` to read a page into a brief.
C. A `milestone` template and genre, for "we hit N" films.
D. A measured loop for GIF and cover exports.
