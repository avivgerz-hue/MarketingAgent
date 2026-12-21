# Goals: work toward one number

A goal is one number the owner wants by a date ("100 customers by 2027-03-31"). The agent's job is to choose
bets that move it, make the films and posts for them, and learn from what happened. `goal.json` sits next to
`marketing-context.json` (found from any folder below it). The tool records and advises; **the owner posts**.

## The weekly loop

1. `marketingagent goal next` says what to do and why. Read it before anything else.
2. **Count.** Ask the owner for today's number (or read it from a place they name) and `goal set <n>`.
3. **Close old bets.** A bet that has run 7 days gets judged: `goal bet end <id> --result worked|partly|failed
   --note "<numbers>"`. The lesson is copied into the context learnings.
4. **Plan bets** when `next` says so: at most three. Each has one sentence of what will be done and where
   (`"A 15 s film with the 40,000 users number, on X and LinkedIn"`), a reason that comes from research or a
   past learning (never "it feels right"), and one number that will judge it.
   `goal bet add "<what>" --why "<reason>" --metric "<number>"`.
5. **Start at most two at once** (more cannot be read cleanly): make the film (`references/director.md`), the
   posts (`marketingagent launch`), hand the drafts to the owner, then `goal bet start <id>`.
6. Say in one short paragraph what you did, what you need from the owner, and when to look again.

## Rules

- A bet without a reason or a metric is not a bet (`goal check` refuses it).
- Never state a result you were not given. A note needs the real numbers.
- "Behind" is only called after a week of data. Before that the answer is to wait, not to add bets.
- If research is possible (a tool the owner has installed, or pages the owner pastes), use it to find what the
  audience asks for and what competitors do. If not, say that the reasons are from the context file only.
- Posting, paying and logging in to anything are the owner's. Offer the draft; do not send it.

## Commands

```bash
marketingagent goal init "customers" --target 100 --by 2027-03-31 [--now 0]
marketingagent goal show | next | check
marketingagent goal set <count>
marketingagent goal bet add "<what>" --why "<reason>" --metric "<number>"
marketingagent goal bet start <id>
marketingagent goal bet end <id> --result worked|partly|failed|dropped --note "<numbers>"
```
`--today 2027-01-09` pretends it is another day (planning, tests).
