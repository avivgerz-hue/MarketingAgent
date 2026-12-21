# The director's desk

Great videos are decided before the first frame: the idea, the hook, the words, the pace. The tools
here make that fast to do and impossible to skip. They give structure and validation. **The words are
yours**, and this page teaches how to write them well.

```text
intake "<brief>"          what the brief already says; at most 3 questions, each with a default
concepts "<brief>"        three directions, structure from the genre playbook, a scaffold to fill in
concepts --check          refuses until the three are real and different
storyboard                one board image: 6 to 9 captioned keyframes per concept, real scenes and pack
concepts --pick <id>      the chosen concept becomes the project's video.json
variants <scene> --n 4    four versions of one scene, scored, drawn as strips; --apply v3 keeps one
voice, retime             the script is spoken; scenes start just before their line
check, copy               fit, reading time, copy craft and pacing
```

## 1. Intake: at most three questions

`intake` reads the brief and keeps only the questions the brief does not answer, from three: who it is
for and what they want most, where it plays, what it should feel like. Each has a default, and the
default is what you use when the user says "whatever" or is not there.

Good: "Who is Streakly for, and what do they want most? [default: people building daily habits]" and
"Where will it play? [default: 16:9 and 9:16 for the web and social]". Ask all of them in one message.
Bad: asking about fonts, colors or music (you decide those), asking a question the brief answers, asking
one question at a time over five turns.

**Just make it.** When the user says so, ask nothing. State every decision in one sentence ("Making a
30 s launch film for Streakly, 16:9 and 9:16, soft-gradient-saas, voice af_heart, corporate uplifting
music; I picked the problem-first concept") and go.

## 1b. The product marketing context: ask once, not every film

A product needs its facts said once. `marketingagent context init "<product>"` writes
`marketing-context.json` (it is found from the film's folder or any folder above it, so one file can serve
many films). Fill it from the user and the README, never from guesses:

| Field | What goes in it |
| --- | --- |
| `product` | name, category (habit tracker app), one plain sentence of what it does |
| `audience` | `who`, `pain` (what is hard today), `desire` |
| `promise` | one sentence the viewer could repeat, 3 to 20 words |
| `proof` | true facts only: a number, a customer, a result |
| `tone` | playful, premium, serious, bold or calm |
| `platforms` | tiktok, reels, shorts, youtube, linkedin, twitter, landing page |
| `cta` | the one action after watching, 6 words or fewer |
| `avoid` | words and claims the product never uses |
| `learnings` | what worked and what did not (`context learn "<note>"`) |

`context check` lists what is missing; `context show` prints it as short markdown. With the file present,
`intake` does not ask what it already answers (audience, platform, tone), the product name wins over a
guess, and the brief still wins over the file. `concepts` prints the promise, call to action and avoid
list to write toward, and `concepts --check` fails a concept that says an avoided word (`context-avoid`).
After a film is posted, add what happened with `context learn`; read the learnings before the next film.

The marketing playbooks sit beside this file in `references/marketing/`: read `positioning.md` before writing
concepts, `hooks.md` before the hook, `copy-editing.md` before `concepts --check`, and `launch.md`,
`social.md` or `ad-creative.md` when the user asks where and how to post. They are advice; the linter and
the context file are what is enforced.

## 2. Concepts: three genuinely different films

`concepts` writes `concepts.json` with the structure already filled from the genre playbook: the
beats, their lengths, a template for each, a style pack per concept and an energy curve. The three
angles are different on purpose:

| Angle | Opens on | Spends its time on | Energy |
| --- | --- | --- | --- |
| problem first | the pain the viewer feels today | the turn at the reveal | quiet, then a drop on the reveal |
| transformation | a before and an after | the change, shown side by side | a steady build, proof lands high |
| bold claim | one number or one big promise | the proof, fast | loud from the first second |
| scroll stopper | something already happening: a chat, a search, a pile of alerts | the turn at the reveal | interrupts, then lands |

The scroll stopper is offered second for `vertical-short` and `product-launch`, the genres watched in
a feed. It uses the story templates (`search-hook` or `chat-story`, `notification-pile`,
`comment-reply`; see [templates.md](templates.md)). Every chat, comment and notification in them is
an illustration you write or words the user gave you: never a real person's or company's mouth, never
a real app's name or look, and never an invented customer as proof. Other genres get the first three
angles only.

**What holds a viewer in a feed**, in the order it matters:

1. The first frame is already in motion, with words the viewer would say about their own problem.
2. Something new lands every 2 to 4 seconds (`nothing-new` warns when it does not).
3. One interruption about halfway: the pile clears, a comment doubts, a line gets struck out.
4. The last second points back to the first, or asks for one thing.

You write, for each concept: `title`, `logline` (one sentence, 6 to 30 words: who, what changes, why
it matters), `hook.text`, `metaphor`, and every scene's `params` copy and spoken `line`.
`concepts --check` fails while any of it is empty, while a scene still has the template's example copy,
while two concepts open the same way, and while a scene's params are not valid.

**A strong hook** is read in 1.5 seconds: at most 7 words, a pain, a promise or a number, never an
introduction. **A strong metaphor** is one image the film is built around, something you could draw.

| | Hook | Why |
| --- | --- | --- |
| good | "You broke your streak. Again." | the viewer's own pain, five words, no name yet |
| good | "Day 1. Day 100." | two numbers and a story |
| good | "21 days. One tap." | a number and a promise |
| bad | "Welcome to Streakly, the all in one habit platform" | an introduction, nine words, jargon |
| bad | "Introducing a smarter way to build better habits" | filler adjectives, nothing to see |
| bad | "Have you ever wondered why habits are hard?" | a throat clearing question with no stakes |

| | Metaphor | Why |
| --- | --- | --- |
| good | "A chain of lit links that snaps in two, then re-forms longer than before." | it moves, it has a before and after, it is the logo |
| good | "A calendar that lights up square by square." | the product is the picture |
| bad | "Growth" | an idea, not an image |
| bad | "A person using a phone happily" | a stock photo, not a concept |

**Edit `concepts.json` directly**: a scene's copy is under `concepts[].scenes[].params` and what the voice says is its `line`. **Scenes made from one template start with identical copy**, labels included ("Before", "With X"): rewrite all of them. **Fill in every param**, not only the headline: the scaffold's `write.keys` lists them, and `templates show <id>` gives limits and valid icon names. Keep a hook title to about 4 words and a feature body to about 8. `concepts --check` builds each concept and reports what does not fit before the storyboard does.

**Three concepts, not one concept three times.** Change the story, the first image and the pack, not
the adjectives. If your logline for B could replace A's without anyone noticing, B is not a concept.

## 3. The storyboard: choose by looking

`storyboard` renders each concept with its real scenes in its real pack: the hook twice (at 0.5 s and
settled, to show what the first second is), every other scene once, each with its time and its spoken
line. Open `storyboard.png`. Judge: does the hook read at a glance? Is the product visible by the
middle? Do the three look different? Is the call to action the last thing on screen? Give the user the
board when they are there. Say in one line why the winner won ("A: the broken chain is relatable in
1.5 s and its metaphor carries to the logo").

## 4. Copy craft: rules the linter enforces

Words per second: about 2.4 spoken words per second for a product film (the genre playbook sets it),
so a 4 second scene carries 8 words. One idea per scene: one sentence of big text. Concrete nouns and
numbers over adjectives. `check` and `copy` report these, each with a rewrite rule:

| Rule | Bad | Good | Rewrite rule |
| --- | --- | --- | --- |
| `copy-filler` | "It is really just a very simple app" | "Check in with one tap" | delete it; if the line dies, it needed a number |
| `copy-passive` | "Habits are tracked by Streakly" | "Streakly tracks your habits" | actor first, active verb |
| `copy-jargon` | "Leverage a holistic solution" | "Cut ten steps to two" | what it does, in a customer's words |
| `copy-empty-adjective` | "Amazing, powerful productivity" | "Two extra hours a day" | the number or object it stands for |
| `copy-repeated-word` | "Build habits / Habits that stick / Your habits" | each scene a different word | say it once, where it matters |
| `copy-line-break` | "Stop losing your / habits to the" | "Stop losing / your habits" | break at a phrase, never after a, the, of, to |
| `copy-hook-long` | a 9 word opener | a 5 word opener | keep the noun and the verb |
| `copy-hook-intro` | "Meet Streakly" in scene one | "Meet Streakly" in the reveal | open on the reason to watch |
| `copy-hook-slow` | first text at 2 s | first text at 0.2 s | start the headline at 0 to 0.4 s |
| `copy-cta-missing`, `copy-cta-weak` | "Learn more" | "Start your streak free" at streakly.app | a verb, a reward, a place |
| `copy-word-budget` | 14 words in 4 s | 9 words in 4 s | cut adjectives, then the second clause |
| `copy-one-idea` | three sentences in one scene | one sentence, the rest its own scene | one scene, one idea |
| `copy-no-number` | no digit in the film | "2 seconds a day" | one real number per film |

**Hook patterns** (from the playbook): the sting (names a pain), the promise (states a result), the
number (specific and checkable). **Call to action pattern**: a verb, a reward, a place, held at least
3 seconds. **Line length**: 20 to 32 characters a line in big text; two lines beats three; the
type engine breaks at sentence ends and never leaves a small word at a line end when it can help it.

Do not repeat the spoken sentence as big text when captions are on: show the key word, the number, the
mark. The caption carries the sentence.

## 5. Variants: best of N (optional, once, on the hook)

`variants hook --n 4` makes the hook in four ways (other templates for the same words, tones, layouts,
exits), renders four moments of each as a strip with its score, and prints the numbers. The score is
measured: compile errors and warnings, motion lint on that scene, and a bonus for the first text
arriving within 0.4 s. It cannot see taste. **Open the image, choose with your eyes, and say why**, then
`variants hook --apply v3`. Only the hook is worth doing by default; stop when the top two are within five points of each other and pick by eye. With no facts given, invent plausible features and a web address, and say in the delivery which ones are placeholders.

## 6. Pacing

`check` and `critique` compare the film's measured energy (motion from the animation plans, plus
loudness once there is a mix) with the genre's target curve. `pacing-flat` means the film never changes
gear: give it a quiet stretch and a loud one. `pacing-peak-misplaced` means its busiest moment is not
where the genre puts it: move the reveal or quiet the wrong stretch. `timeline.png` plots both curves.

## 7. What to say at the end

The files; the concept and why it won; the pack, voice and mood; the measured loudness, true peak,
sync and critique result; three specific follow ups that work today. Never "let me know".
