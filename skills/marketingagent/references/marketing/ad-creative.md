# Ad creative: a paid film is a test, not a masterpiece

Paid placements reward one thing: a clear reason to stop. Make several short versions and let numbers pick.

## Structure (15 s default)

| Seconds | Job |
| --- | --- |
| 0 to 1.5 | hook: the pain or the result, on screen, moving |
| 1.5 to 8 | the promise shown, not told: one real screen or one number |
| 8 to 12 | proof: a customer name, a count, a result |
| 12 to 15 | one action, the same words as the landing page button |

## Make a test set

- Three hooks (see `hooks.md`) on the same body: `marketingagent variants`.
- Two lengths: 6 s (hook, promise, action) and 15 s.
- Two aspects: 9:16 and 1:1 (`--aspect all`).
- Name each file by hook and aspect so results map back.

## Rules

- Only claims you can prove on screen. No "best", no "#1" without a source.
- Match the ad to the landing page: same promise words, same action words.
- Respect the safe areas (`marketingagent check` does); platform buttons cover the edges.
- Sound optional: captions on, music under the voice.

## Reading results

Kill a version when its hook gets no stops after a fair sample; keep the one with the highest hold, change
only the hook next round. Record the winner with `marketingagent context learn`.

Sources: informed by ad-creative practice in coreyhaines31/marketingskills (MIT). The text here is our own.
