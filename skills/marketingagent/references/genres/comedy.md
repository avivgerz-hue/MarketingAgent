# Comedy short

A 15 to 45 second comic scene with two original characters talking, in the shot and reverse shot grammar of
a sketch. Use with `marketingagent genres show comedy` and `genres plan comedy --duration 30`.

## How a professional approaches it

Comedy is timing. The rules are in data (`genres/comedy/playbook.json`, the `timing` block) and the tools apply them:
a beat of silence (0.5 s) before the punchline, a hold of 0.6 to 1 s after it, and a sound sting on it.

## Structure

| Beat | Purpose | Template |
| --- | --- | --- |
| Setup | Both characters in the room, one wants something | `comedy-two-shot` |
| Escalate | Each exchange raises the stakes | `comedy-single`, `comedy-reaction` |
| Beat | A look, nothing said | `comedy-reaction` |
| Punchline | The line, then the hold | `comedy-single` |
| Tag | One more small laugh after the big one | `comedy-reaction`, `comedy-title` |

## How to make one

1. Write the script as dialogue lines with `speaker` and a `voice` each (two different voices). Mark the
   punchline `"punchline": true`.
2. `voice` first: it writes the word times, the speaker phonemes and the punchline timing. Scenes must be as long as
   the lines they hold (the `plan` printed by `voice` says how long).
3. Each character layer says `speaks: "<speaker>"`. Add gestures with `actions` (a `shrug`, a `facepalm`, a `recoil`).
4. `music` (the playbook asks for `playful`, steady, 96 to 116 bpm, low under the voices), `sfx`, `mix`, `check`, `critique`. Open the strips: the mouth and the
   reaction must be on the right shot.
5. The timing lint (`punchline-no-beat`, `punchline-no-hold`, `punchline-no-sting`) is the gate.

Characters: `mo`, `juno`, `pip`, `otto`, `ada`, `bix`. Every style pack restyles them. Never write dialogue that
needs a joke explained: if the reader has to be told it is funny, cut it.
