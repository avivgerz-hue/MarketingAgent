# Goals: work toward one number

A goal is one number the owner wants by a date ("100 customers by 2027-03-31"). The agent's job is to choose
bets that move it, make the films and posts for them, and learn from what happened. `goal.json` sits next to
`marketing-context.json` (found from any folder below it). The tool records and advises; **the owner posts**.

## The weekly loop

1. `marketingagent goal next` says what to do and why. Read it before anything else.
2. **Count.** Ask the owner for today's number (or read it from a place they name) and `goal set <n>`.
3. **Collect numbers.** For each post that is out, ask the owner what it got and record it:
   `goal bet results <id> --views 1200 --clicks 40 --signups 6`.
4. **Close old bets.** A bet that has run 7 days gets judged: `goal bet end <id> --result worked|partly|failed
   --note "<numbers>"`. The lesson is copied into the context learnings.
5. **Plan the week.** `goal week` ranks formats and channels by what finished bets got (signups per 1000
   views, else clicks, else the share that worked), proposes repeating the best and trying one thing never
   tried, and writes `week.md` with a day by day plan. `--channels x,reddit` limits it to where the owner
   can post. `--add` records the proposed bets. It keeps at most two bets open at once (more cannot be
   read cleanly). A bet of your own: `goal bet add "<what>" --why "<reason>" --metric "<number>"
   [--channel x] [--format screen-demo]`; name the channel and format so it can be ranked later.
6. **Work the plan.** Make the film (`references/director.md`, or `clip --auto-zoom` for the real
   product), the post (`marketingagent launch`), hand both to the owner, then `goal bet start <id>`.
7. Say in one short paragraph what you did, what you need from the owner, and when to look again.

Small numbers mislead: one post with 6 signups is not a proven channel. Say how many bets and views a
ranking rests on.

## Rules

- A bet without a reason or a metric is not a bet (`goal check` refuses it).
- Never state a result you were not given. A note needs the real numbers.
- "Behind" is only called after a week of data. Before that the answer is to wait, not to add bets.
- Research before planning bets: `marketingagent research "<the audience's problem or the product category>"`
  reads Hacker News, GitHub and Reddit (public, no keys). For X, LinkedIn or Instagram, ask the owner to copy a
  few posts they see into a text file and run `research --paste file.txt`; never log in as the owner. Read
  `research.json`: what did best, the words and openings that recur. It is a sample, not proof: say how many
  items it rests on, and turn each pattern into a bet to test, not a fact. If a source failed, say so.
- Posting, paying and logging in to anything are the owner's. Offer the draft; do not send it.

## Commands

```bash
marketingagent goal init "customers" --target 100 --by 2027-03-31 [--now 0]
marketingagent research "<topic>" [--sources hackernews,github,reddit] [--paste file.txt]
marketingagent goal show | next | check
marketingagent goal set <count>
marketingagent goal week [--channels x,linkedin] [--add]
marketingagent goal bet add "<what>" --why "<reason>" --metric "<number>" [--channel <name>] [--format <name>]
marketingagent goal bet results <id> [--views <n>] [--clicks <n>] [--signups <n>]
marketingagent goal bet start <id>
marketingagent goal bet end <id> --result worked|partly|failed|dropped --note "<numbers>"
```
`--today 2027-01-09` pretends it is another day (planning, tests).
