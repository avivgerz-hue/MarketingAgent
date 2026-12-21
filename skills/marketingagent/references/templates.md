# Scene templates

Every template builds one scene from a few params and lays it out for 16:9, 9:16 and 1:1. Use them first; write layers by hand only for what they do not cover. `marketingagent templates show <id>` prints the full params as JSON Schema; the example below each is a working scene.

Times inside params (`at`, `time`) take seconds, or a marker like `{ "word": 12 }` so a part lands on the word that names it. Mark the word to light with **double asterisks**. `tone` (ground, lift, accent, accent2, ink) sets the background color. Never put sizes or colors in params: the style pack decides.

## Story templates (formats people stop for)

`chat-story`, `notification-pile`, `search-hook`, `comment-reply`, `strike-swap` and `reaction-shot` open a
film on something already happening and turn it with one big line. In a film with no captions they use a
taller, wider stage on 9:16, so set the voice before judging the vertical layout. Rules:

- Every message, comment, search and notification is an illustration you write, or words the user gave
  you. Never a real person's or company's mouth, never a real app's name or look, never an invented
  customer as proof.
- Keep each bubble to a few words. Two to four pieces beat six.
- Use one, at most two, per film: the second interruption is half as strong.

## app-demo

### `app-shot`

A real screenshot in a device frame. A cursor glides to each target and clicks, the camera zooms in, rings highlight what matters.

**Use:** One scene per screen. Capture the screenshots with `capture` (it also reports where each element is, so you can pass `capture` and `shot` instead of numbers). Two or three steps per screen at most; the camera needs about two and a half seconds per step. Use a push or dissolve transition between screens.

Example params: `{"src":"assets/shots/dashboard.png","device":"browser","url":"app.orbit.com","headline":"Plan the week in **one click**","steps":[{"target":{"x":0.62,"y":0.2,"w":0.3,"h":0.1},"label":"Auto-plan","click":true}]}`

### `demo`

A real product on a device: a cursor on curved paths with human timing, clicks, typing in the app's own pixels, smooth scrolls, an auto zoom camera that eases toward each action and back out, and callouts that mark the elements you named.

**Use:** Run `capture <url|folder> --flow flow.yaml` first, then point `capture` at its manifest.json. One scene can show the whole flow, or use `range` to split it over several scenes. Labels in the flow become callouts. Tell the agent how long the scene must be with `demo plan`; the scene needs at least the plan's duration. On 9:16, `captions: "upper"` (with `captions.position: "upper"`) puts the device low and big under the captions.

Example params: `{"capture":"assets/capture/fieldnotes/manifest.json","device":"browser","url":"fieldnotes.app","headline":"Capture a thought in **seconds**","overrides":{"new":{"label":"Start a note"}}}`

## code-walkthrough

### `code-block`

Highlighted code in an editor window, typed in with a human rhythm or shown whole, with focus stepping through the lines.

**Use:** One idea per block, at most 14 lines of 50 characters. Focus steps tell the story in order: each step lights some lines and dims the rest, timed to what the narration says about them. Use `typing` for short snippets (under 8 lines).

Example params: `{"file":"greet.ts","lang":"ts","headline":"A **function** in four lines","code":"export function greet(name: string) {\n  const hello = `Hello, ${name}!`;\n  console.log(hello);\n  return hello;\n}","focus":[{"lines":[[2,2]],"at":1.5,"note":"Build the message"},{"lines":[[3,4]],"at":3,"note":"Print it, then hand it back"}]}`

### `code-compare`

Two code blocks side by side (stacked in 9:16), for before and after or this approach and that one.

**Use:** Under 8 short lines each. Give both the same `lang`. The right block arrives after the left so the eye reads in order.

Example params: `{"headline":"Callbacks vs **async/await**","lang":"js","left":{"file":"before.js","code":"fetch(url, (err, res) => {\n  if (err) return fail(err);\n  done(res);\n});"},"right":{"file":"after.js","code":"const res = await fetch(url);\ndone(res);"}}`

### `code-diff`

A change shown as a diff: removed lines in red, added lines sliding in in green.

**Use:** Show a fix or a refactor. Write the change as a unified diff body (lines starting with +, - or a space). Keep it under 12 lines. The new lines arrive at `at`; the old ones fade back.

Example params: `{"file":"total.ts","lang":"ts","headline":"One line to **fix the bug**","diff":" function total(items: number[]) {\n-  return items.reduce((a, b) => a + b);\n+  return items.reduce((a, b) => a + b, 0);\n }","at":1.8}`

### `file-tree`

A folder tree drawn from a list of paths, building row by row, with chosen files highlighted.

**Use:** Orient the viewer before diving into code: where things live. Up to 14 paths. Highlight the files you are about to open.

Example params: `{"root":"my-film","headline":"What is **in the folder**","paths":["video.json","assets/logo.svg","audio/voice.wav","out/launch.mp4"],"highlight":["video.json"]}`

### `math-formula`

An equation typeset with KaTeX, large, with a one line explanation.

**Use:** Math inside a technical film: a loss, a complexity bound, a formula. One equation per scene. Escape backslashes in JSON (write \\frac).

Example params: `{"headline":"The **cost** of a loop","tex":"T(n) = \\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}","caption":"Quadratic: double the input, quadruple the time."}`

### `terminal-run`

A terminal where commands are typed with a human rhythm and their output arrives line by line.

**Use:** Install steps, a build, a test run. Up to three commands. Output lines should be short; keep the one that matters (the result) last. `size` (0.5 to 1.8) scales the text: use 1.4 or more when there are only a few short lines, so the window fills the frame.

Example params: `{"title":"zsh","headline":"Three commands, one **film**","commands":[{"cmd":"npx marketingagent init launch","output":["Created launch/video.json"]},{"cmd":"npx marketingagent render","output":["Rendering 16:9","Done: launch/out/launch.mp4"]}]}`

## data-story

### `big-number`

One huge number that counts up, what it measures, and an optional change pill.

**Use:** When one number is the whole point. Round it. Say what it measures in plain words. A change pill (+18% vs last year) gives it context.

Example params: `{"value":48200,"prefix":"$","label":"monthly recurring revenue","change":{"text":"+18% vs last month","direction":"up"},"context":"Crossed the target three weeks early."}`

### `chart`

One chart (bar, horizontal bar, line, area, donut, bar race or world map) under a one sentence insight.

**Use:** One insight per scene. The `insight` is the sentence the viewer should leave with, with the key number **marked**. Highlight the bar, point or slice that proves it and let the rest fade back. Data comes inline or from a .csv or .json file.

Example params: `{"kind":"bar","insight":"Revenue grew **3x** in two years","title":"Annual revenue, millions of dollars","data":[{"year":"2022","revenue":12},{"year":"2023","revenue":21},{"year":"2024","revenue":36}],"format":"currency","unit":"M","highlight":"2024","source":"Company filings"}`

### `insight-callout`

A single sentence in large type with the number lit, an accent rule beside it and a line of detail.

**Use:** The sentence between charts that says what it means. Put the number in **double asterisks**. Then say why it matters in one line.

Example params: `{"statement":"Customers who onboard in a day stay **4x longer**.","detail":"Speed to first value is the strongest predictor of retention.","icon":"trending-up"}`

## explainer

### `concept-card`

A big icon, a term and a one sentence definition.

**Use:** Introduce one idea at a time. The term is two or three words; the definition is one plain sentence a ten year old could repeat.

Example params: `{"eyebrow":"Idea 1","term":"**Compound** interest","definition":"Interest that earns interest, so growth speeds up over time.","icon":"trending-up"}`

### `diagram`

A flow, cycle, timeline or stack of two to six steps, each arriving at its own time.

**Use:** Explain a process or a structure. Give every step an `at` that lands on the word naming it in the voiceover, or leave it out for an even rhythm. Labels are two to four words.

Example params: `{"kind":"flow","headline":"How a **request** travels","steps":[{"label":"Browser","icon":"globe"},{"label":"Server","icon":"database"},{"label":"Response","icon":"send"}]}`

### `icon-grid`

A heading and a grid of three to six icons with labels, arriving one by one.

**Use:** Lists of parts, types or examples. One word or two per label. Give each item an `at` to land it on the word it names in the voiceover.

Example params: `{"title":"Three kinds of **memory**","items":[{"icon":"zap","label":"Short term","caption":"Seconds"},{"icon":"database","label":"Working","caption":"Minutes"},{"icon":"infinity","label":"Long term","caption":"Years"}]}`

### `metaphor`

Two big icons with a relation between them: the abstract thing and the everyday thing it resembles.

**Use:** When a concept needs an analogy. Left is the hard thing, right is the familiar one. The relation is two or three words.

Example params: `{"a":{"icon":"cloud","label":"The cloud"},"b":{"icon":"house","label":"A rented storage unit"},"relation":"is like","caption":"You pay for the space, someone else keeps the building."}`

### `recap`

A heading and the two to five things to remember, as a numbered list that builds.

**Use:** The last content scene of an explainer. Repeat the takeaways in the same words used earlier. Each point is a short phrase.

Example params: `{"title":"What to **remember**","points":["Interest earns interest","Start early","Time does the heavy lifting"]}`

### `whiteboard-board`

A heading and up to four points written with a marker by a hand that follows the pen, each with a check, circle, arrow or underline drawn beside it.

**Use:** Explaining a few ideas the way a teacher does at a board. Works in every style pack; in whiteboard-sketch it is at home. Keep each point under eight words.

Example params: `{"title":"How it works","points":[{"text":"You write the idea","mark":"check"},{"text":"The agent draws it","mark":"arrow"},{"text":"You share the video","mark":"circle"}]}`

## kinetic-type

### `along-path`

Text set along an arc, wave, diagonal or loop, with the curve drawing itself beneath it.

**Use:** A flourish for one short phrase, a transition between ideas or a title with energy. Keep it to eight words.

Example params: `{"text":"everything in motion","shape":"wave"}`

### `kinetic-stack`

Two to six lines stacked and set to fill the width, each landing on its own beat.

**Use:** The classic kinetic type scene. Give each line an `at` from the voice markers. Make one line the accent. Short lines of one to three words fill best.

Example params: `{"lines":[{"text":"Make"},{"text":"motion","accent":true},{"text":"matter"}]}`

### `scale-punch`

One huge word at a time, punched in on its beat and replaced by the next.

**Use:** Rapid emphasis: a sentence delivered one word per beat. Time each word to the voice. Two to ten words.

Example params: `{"words":[{"text":"Fast"},{"text":"Simple"},{"text":"Yours","accent":true}]}`

### `split-screen`

The frame splits in two colored halves (stacked in 9:16) with a statement on each.

**Use:** Contrast: before and after, this and that, old and new. Few words per half. The halves wipe in from opposite sides.

Example params: `{"left":{"text":"Slow","tone":"ink"},"right":{"text":"**Fast**","tone":"accent"},"versus":"vs"}`

### `statement-reveal`

A sentence that arrives word by word with its key words in the accent color.

**Use:** A line of narration shown as type. Mark the key words with **double asterisks**. Slow the stagger for a thoughtful line, speed it up for a punchy one.

Example params: `{"text":"Every **frame** is a pure function of **time**.","stagger":0.14}`

### `word-swap`

A fixed phrase and one word that swaps through a list, rising through a mask.

**Use:** For lists said fast: 'We make it fast / simple / yours'. Three to six words, an interval of 0.6 to 1.2 seconds.

Example params: `{"lead":"Software that feels","words":["fast","calm","yours"],"tail":"That is the whole idea."}`

### `strike-swap`

The old way appears, gets struck through, and the new way slams in under it.

**Use:** A pattern interrupt for the turn: 'Three weeks' becomes 'Three minutes'. Keep both lines short and parallel so the swap reads at a glance.

Example params: `{"old":"Three weeks","now":"**Three minutes**"}`

## logo-sting

### `logo-outro`

The closing logo with a line and a URL, holding, then leaving the way it came in.

**Use:** The last scene of a film. The logo is already there; it holds for most of the scene and then reverses its reveal in the last second. Use the same `style` as the opening sting.

Example params: `{"style":"stroke","text":"Orbit","d":"M 50 8 A 42 42 0 1 1 49.9 8","url":"orbit.app","tone":"ground"}`

### `logo-reveal`

A logo revealed six possible ways (stroke draw, shape assemble, mask, glitch, 3D turn, particle form), landing on a musical downbeat.

**Use:** The whole sting, or the last scene of a longer film. Give `at` the downbeat of the music (for example { bar: 1 }) so the reveal lands on the hit. `stroke` is elegant, `assemble` is playful, `mask` is corporate, `glitch` is tech, `turn` is solid, `particles` is magical. Give a mark (`d` or `src`), a wordmark (`text`) or both.

Example params: `{"style":"stroke","text":"Orbit","d":"M 50 8 A 42 42 0 1 1 49.9 8 M 50 30 A 20 20 0 1 0 50.1 30","tagline":"Plan less. Do more.","at":1.4}`

### `made-with`

A small closing credit: Made with, and the tool's name, with where to find it. Off by default; the repo command adds it.

**Use:** The very last scene, one to two seconds, after the call to action. Leave it out of client work unless the client agrees.

Example params: `{"name":"Orbit","url":"github.com/you/orbit"}`

## product-launch

### `benefit-list`

A headline and up to four benefits, each with an icon, a short title and a line of detail.

**Use:** When the product has several small wins rather than one big one. Three is the sweet spot.

Example params: `{"title":"Why teams **switch**","items":[{"title":"Setup in a minute","body":"Connect a calendar and you are done.","icon":"zap"},{"title":"No more back and forth","body":"It proposes, they pick.","icon":"message-circle"},{"title":"Protects deep work","body":"Focus blocks are respected.","icon":"shield-check"}]}`

### `comparison`

Two columns of short points, the old way and the new way, building row by row.

**Use:** Show the gap between the old way and the product. Same number of points on both sides, three at most, parallel wording.

Example params: `{"title":"Before and after","leftLabel":"Before","rightLabel":"With Orbit","left":["Ten emails to book one call","Meetings eat the mornings","Time zones by hand"],"right":["One link","Focus blocks stay free","Zones handled for you"]}`

### `cta-end-card`

The closing card: a line, the one thing to do, and where to do it.

**Use:** The last scene. One action only. Make the URL or command impossible to miss and hold it for at least three seconds.

Example params: `{"headline":"Plan less. **Do more.**","action":"Try Orbit free","url":"orbit.app","tone":"accent"}`

### `feature-callout`

One feature with an icon or a device, in three layouts: split, reverse and stacked.

**Use:** One scene per feature, three at most per film. Name the benefit in the title, say how in the body. `split` and `reverse` alternate nicely across features; `stacked` suits a feature with no visual.

Example params: `{"variant":"split","eyebrow":"Feature 01","title":"It finds the **best time**","body":"Orbit reads everyone's calendar and proposes the slot that costs the least focus.","icon":"calendar"}`

### `hero-title`

A big opening title with an optional eyebrow above and subtitle below.

**Use:** The first scene of a launch or brand film. Keep the title to 2 to 6 words; put the proof in the subtitle.

Example params: `{"eyebrow":"Introducing","title":"Meet **Orbit**","subtitle":"The calendar that plans itself.","tone":"ground"}`

### `logo-wall`

A heading and a grid of customer or partner logos. Only the logo files you provide are used.

**Use:** Social proof. Four to eight logos, all in one color or one style. Never draw or invent a logo; put the files in the project.

Example params: `{"title":"Trusted by teams at","logos":["assets/logos/a.svg","assets/logos/b.svg","assets/logos/c.svg","assets/logos/d.svg"]}`

### `problem-statement`

A large statement of the problem with up to three pain points underneath.

**Use:** Scene two of a launch: make the viewer nod. One sentence, in their words. Pain points are fragments, not sentences.

Example params: `{"statement":"Your week is a **puzzle** nobody asked you to solve.","points":["Double bookings","Endless back and forth","Zero focus time"]}`

### `product-reveal`

A device rises into frame with the product on its screen, next to a headline.

**Use:** The first look at the product. Use a real screenshot when you have one (`screenshot`); otherwise the device shows a generic interface drawn from the style.

Example params: `{"headline":"Everything in **one view**","subhead":"Calendar, tasks and focus time together.","device":"laptop","screen":"dashboard"}`

### `stat-proof`

A big number that counts up, a label, and an optional source or customer quote.

**Use:** Proof. One number per scene. Round it, name what it measures in plain words, and cite where it came from.

Example params: `{"value":3.2,"suffix":"x","decimals":1,"label":"faster scheduling for teams that switch","source":"Based on 1,200 teams, 2025","tone":"accent"}`

### `notification-pile`

Notifications pile up one by one, then one big line says what it feels like.

**Use:** The problem beat, shown not told: the deadline, the bill, the failed export. Two to four notifications. Invent the apps ('Calendar', 'Mail'); never imitate a real product's name or logo.

Example params: `{"notifications":[{"app":"Calendar","title":"Launch in 3 days","icon":"calendar","time":"now"},{"app":"Mail","title":"Video quote: $3,000","icon":"mail","time":"2m"},{"app":"Editor","title":"Export failed","icon":"film","time":"5m"}],"headline":"Every **single** launch"}`

## vertical-short

### `beat-card`

One punchy point: an optional number or icon, a few big words and a small line of support.

**Use:** The body of a short, one card per point, two to three seconds each. Keep the headline under seven words. A number badge makes a countdown or a list feel finished.

Example params: `{"number":1,"headline":"Cut the **first three seconds**","support":"Start on the answer, not the setup."}`

### `follow-card`

A closing card: one line, the handle, and a pill that says what to do.

**Use:** End a short that teaches something and has a series. One action. Keep the handle readable at arm's length.

Example params: `{"line":"That was **part one**.","handle":"@orbit.app","action":"Follow for part 2","tone":"accent"}`

### `hook-card`

The opening card of a short: a bold claim, question or POV in huge type, on screen from the first frame.

**Use:** Always scene one. Three hook patterns work: a surprising claim ('You are charging too little'), a question the viewer answers in their head, or a 'POV:' that puts them inside a situation. Eight words at most. Nothing fades in slowly.

Example params: `{"pattern":"claim","tag":"Stop scrolling","hook":"Your videos are **too slow**","tone":"accent"}`

### `loop-card`

The last card: it sets the hook up again as a question or a half sentence, so the replay flows into the first frame.

**Use:** End a short that should loop. Write the last line so it leads into the hook ('...and that is why' into 'Your videos are too slow'). Do not add a call to action; the replay is the call.

Example params: `{"text":"And that is exactly why...","hook":"Your videos are **too slow**","tone":"accent"}`

### `chat-story`

A short chat that arrives bubble by bubble, with an optional big line after it.

**Use:** A hook or a problem told as a conversation: the ask, the painful reply, the turn. Two to four messages, a few words each. Written by you as an illustration or taken from the user's own words, never put in a real person's or company's mouth.

Example params: `{"contact":"Video agency","messages":[{"from":"me","text":"Can we get a launch video?"},{"from":"them","text":"Sure. Three weeks."},{"from":"me","text":"We launch Friday."}],"headline":"Or **just ask**"}`

### `comment-reply`

A doubtful comment pops in, then the answer lands in huge type.

**Use:** Opens on an objection, so the viewer wants to see it answered. Write the comment as an illustration from 'a viewer' or a made up handle, or use a real one the user gave you with permission.

Example params: `{"comment":"no way one prompt made this","answer":"**Watch** this"}`

### `search-hook`

A search bar types the viewer's own question, then suggestions drop in.

**Use:** An opening that names what the viewer is looking for in their words. A query of 3 to 8 words and up to three suggestions, the last one the answer.

Example params: `{"query":"how to make a video for free","suggestions":["without editing skills","without a camera","by asking your AI agent"]}`

## trailer

### `trailer-cold-open`

An atmosphere with no title: a slow push through dust, a monolith or an empty horizon, and at most one quiet line.

**Use:** The first shot of a trailer. Nothing is explained. Let it breathe, then cut to the first card.

Example params: `{"atmosphere":"monolith","line":"Some things are built to last."}`

### `title-name-cards`

Opening credits: a role and a name at a time, over the dark, over a slow picture or on extruded 3D type, each card cutting straight to the next.

**Use:** The title sequence. Three to six cards. The most important name goes last. Keep names to a line.

Example params: `{"cards":[{"role":"A film by","names":["Mara Voss"]},{"role":"Starring","names":["Ilan Reyes","June Okafor"]}],"over":"3d"}`

### `trailer-card`

A few words on black that arrive on a slam cut, with a slow push while they are read.

**Use:** The beat between pictures. Write it as a claim or a question, three to six words. It holds for its reading time, never less.

Example params: `{"text":"Every second counts","emphasis":"second","kicker":"This winter"}`

### `trailer-title-3d`

The title in extruded 3D on a mirror floor: it rises out of the dark, a bar of light sweeps across it, the camera dollies in, and the tagline follows.

**Use:** The reveal. Put it right after a breath of silence. Keep the title to a few letters wide: it reads as a logo.

Example params: `{"title":"Nightfall","tagline":"Coming this winter"}`

### `trailer-stinger`

The last hit after the title: one line slams in with a flash and holds, with a small line under it.

**Use:** The very end: the release date, or the one line you want remembered. Hold it for a second after it lands.

Example params: `{"line":"This winter","sub":"Only in cinemas"}`

### `credits-crawl`

The end credits: headings and names rise through the frame at a steady pace and leave at the top.

**Use:** After the end card, or as the last scene of a title sequence. Plain and slow; it is read by few and must not distract from the music.

Example params: `{"sections":[{"heading":"Directed by","names":["Mara Voss"]},{"heading":"Music","names":["Tobias Lind"]}]}`

## comedy

### `comedy-two-shot`

Both characters in the room, facing each other, each with their own voice.

**Use:** Opens a scene and sets up who is talking to whom. Cut to singles for the jokes.

Example params: `{"left":{"character":"mo","speaker":"mo","expression":"happy"},"right":{"character":"bix","speaker":"bix","gesture":{"name":"shrug","at":2.5}}}`

### `comedy-single`

One character, large, speaking or listening, with a slow push in.

**Use:** The shot of whoever is talking. For shot and reverse shot, put the next speaker on the other side.

Example params: `{"character":{"character":"juno","speaker":"juno","expression":"worried"},"side":"left"}`

### `comedy-reaction`

The listener takes it in: a look, a held expression and perhaps a small gesture.

**Use:** The beat before a punchline, and the hold after it. A look is often funnier than a line.

Example params: `{"character":{"character":"pip","expression":"surprised","gesture":{"name":"recoil","at":0.3}},"side":"right","duration":1.8}`

### `comedy-title`

A title in big type, with one character beside it who reacts to it.

**Use:** The first shot, or the last: the title, the tag line, the sign off.

Example params: `{"title":"Please insert coffee","character":{"character":"bix","expression":"happy"}}`

### `reaction-shot`

A character takes in a pile of notifications and reacts.

**Use:** The problem with a face on it. The character starts neutral and changes expression as the pile grows; one gesture at the end (facepalm, recoil) is the punchline.

Example params: `{"character":"mo","notifications":[{"app":"Calendar","title":"Launch is tomorrow","icon":"calendar"},{"app":"Boss","title":"Where is the video?","icon":"message-circle"}]}`

## invitation

### `invitation-open`

The event's name large, a small line above it, the host below, and the celebration around it.

**Use:** The first shot of an invitation. The name of the event is the whole shot.

Example params: `{"format":"birthday","title":"Mia turns thirty","host":"Hosted by the whole family"}`

### `invitation-details`

Date, time and place, each with its icon, arriving one after the other.

**Use:** The second shot. Three lines only: when, what time, where.

Example params: `{"date":"Saturday, 14 June","time":"6 pm","place":"The Garden Room, 12 Elm Street"}`

### `invitation-rsvp`

RSVP and how to reply, with a warm sign off, as the celebration returns.

**Use:** The last shot. One way to reply, one line of warmth.

Example params: `{"rsvp":"RSVP to Sam by 1 June","signoff":"We cannot wait to celebrate with you"}`
