# Code walkthrough

Teach a piece of code or a command line workflow: highlighted code, line by line focus, typed commands, diffs, diagrams of how files fit together. Calm, precise, readable at a glance.

Use with `marketingagent genres show code-walkthrough` (the full playbook) and `genres plan code-walkthrough --duration N` (a scene list for a length).

## How a professional approaches it

A code walkthrough is a guided reading. Professionals pick one snippet that fits the screen, orient the viewer with the file tree, then move focus line by line in the order the narration reads. They show the diff rather than describing it, and they run the code to prove the result.

## Structure

Default length 60 s (allowed: 30, 45, 60, 90, 120). One snippet, one idea. If it does not fit in 14 lines, split it.

| Beat | Purpose | Templates | Seconds |
| --- | --- | --- | --- |
| The problem | What the code is for, or what went wrong. | `hero-title`, `problem-statement` | 3 to 5 |
| Where it lives (optional) | The files and folders involved, so the viewer is oriented. | `file-tree` | 3 to 6 |
| Walkthrough | The code, typed or shown, with focus stepping line by line in time with the narration. | `code-block`, `terminal-run` | 7 to 14 |
| The change (optional) | The fix or the refactor as a diff, or two versions side by side. | `code-diff`, `code-compare` | 5 to 9 |
| The result | Run it: terminal output or the number that improved. | `terminal-run`, `big-number` | 4 to 7 |
| Recap | The rule to remember. | `recap`, `cta-end-card` | 3 to 5 |

## An example sequence

1. `hero-title` (4 s): the problem.
2. `file-tree` (4 s): where the code lives.
3. `code-block` (12 s): the code, `typing` on if it is short, `focus` steps timed to the narration.
4. `code-diff` (7 s): the fix.
5. `terminal-run` (6 s): run it; the output is the proof.
6. `recap` (4 s): the rule to remember.

## Pacing and sound

- Average scene 5 to 9 s; text holds at least 2.5 s; no scene over 14 s.
- Transitions that suit it: dissolve, push, dip. Code needs time to be read: show it, then focus on lines as the narration reaches them.
- Voiceover: **always**. The narration points: 'this line', 'now the return'. Time focus steps to those phrases.
- Music: `lo-fi`, energy `calm`, 70 to 90 bpm. Sound effects: `sparse`. Captions: optional.
- Styles: `terminal-code`, `cinematic-dark`, `swiss-minimal`, `soft-gradient-saas`. Quiet grounds and a restrained palette keep the syntax colors meaningful.

## Hooks

The hook has 4 seconds.

- **The bug**: "This one line returns the wrong total." A concrete failure draws the viewer into the fix.
- **The result first**: "From 12 seconds to 80 milliseconds." Shows the prize, then earns it.

## The script

Formula: **Problem, code, change, result**. About 12 to 32 words per scene.

1. State the problem
2. Orient with the file tree
3. Walk the code in execution order
4. Show the change as a diff
5. Run it and show the result

## Assets

Needed: The code (inline or a file); What it does and why it matters. Helpful: The project's file list; The command and its output; Brand color.

## Common mistakes

- More than 14 lines on screen
- Lines longer than 50 characters
- Code that is dimmed or small on a phone
- Typing too fast to follow
- Highlighting every token the same way
- A walkthrough with no result

## Before you call it done

- [ ] Is every line readable at 540 pixels wide?
- [ ] Does focus move in the order the narration reads?
- [ ] Is the code correct and runnable as shown?
- [ ] Is the result shown for real, not described?
- [ ] Are secrets and personal paths out of the code?
