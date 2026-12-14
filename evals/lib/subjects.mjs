/**
 * Five fictional campaigns. Each one carries the copy every genre needs, so a brief is a genre,
 * a campaign, a shape, a length and a style. Nothing here is a real product.
 */
const chartRows = (key, values) => values.map(([year, n]) => ({ year, [key]: n }));

export const SUBJECTS = {
  lumen: {
    name: "Lumen",
    pitch: "a lamp that wakes the house with sunrise light",
    tagline: "Wake up to light.",
    trailer: {
      open: "Mornings begin in darkness.",
      cards: ["Dark gives way", "slowly", "Then all at once", "Every morning", "Begins in light"],
      title: "LUMEN",
      tagline: "Wake up to light",
      stinger: "Spring 2027",
    },
    comedy: { title: "Please insert coffee" },
    board: {
      title: "How Lumen works",
      points: [
        { text: "It learns your morning", mark: "check" },
        { text: "The light rises slowly", mark: "arrow" },
        { text: "You wake up rested", mark: "circle" },
      ],
    },
    invite: {
      open: { format: "birthday", title: "Mia turns thirty", host: "Hosted by the whole family" },
      details: { date: "Saturday, 14 June", time: "6 pm", place: "The Garden Room, Elm Street" },
      rsvp: { rsvp: "RSVP to Sam by 1 June", signoff: "We cannot wait to celebrate with you" },
    },
  },
  tessera: {
    name: "Tessera",
    pitch: "a calendar app that plans your week for you",
    tagline: "Your week, fitted.",
    problem: {
      statement: "Your week is a **puzzle**.",
      points: ["Double bookings", "Endless back and forth", "Zero focus time"],
    },
    features: [
      {
        title: "It finds the **best time**",
        short: "Finds the best time",
        body: "Tessera reads every calendar and proposes the slot that costs the least focus.",
        icon: "calendar",
      },
      {
        title: "It **protects** deep work",
        short: "Protects focus",
        body: "Focus blocks are respected, so meetings stop eating your mornings.",
        icon: "shield-check",
      },
      {
        title: "It **replies** for you",
        short: "Replies for you",
        body: "Short invites get answered before you open your inbox.",
        icon: "message-circle",
      },
    ],
    proof: {
      value: 3.2,
      suffix: "x",
      decimals: 1,
      label: "faster scheduling",
      source: "1,200 teams",
    },
    cta: { headline: "Plan less. **Do more.**", action: "Try Tessera free", url: "tessera.app" },
    compare: {
      left: ["Ten emails to book one call", "Meetings eat the mornings", "Time zones by hand"],
      right: ["One link", "Focus blocks stay free", "Zones handled for you"],
    },
    device: { kind: "laptop", screen: "dashboard" },
    chart: {
      kind: "bar",
      insight: "Weekly focus time grew **3x** in a year",
      title: "Focus hours per week, per person",
      rows: chartRows("hours", [
        ["2023", 6],
        ["2024", 11],
        ["2025", 19],
      ]),
      format: "number",
      unit: " h",
      highlight: "2025",
      source: "Tessera customer data",
    },
    bigNumber: {
      value: 19,
      prefix: "",
      label: "focus hours a week",
      change: { text: "+8 hours vs last year", direction: "up" },
      context: "Measured across 1,200 teams.",
    },
    insight: {
      statement: "Planning keeps **19 hours** a week for deep work.",
      detail: "It comes back from meetings with no reply chain.",
      icon: "trending-up",
    },
    concept: {
      term: "**Time** blocking",
      definition: "A fixed calendar slot for every task.",
      icon: "calendar",
    },
    diagram: {
      kind: "flow",
      headline: "How a meeting **gets booked**",
      steps: [
        { label: "Request", icon: "send" },
        { label: "Best slot", icon: "calendar" },
        { label: "Confirmed", icon: "shield-check" },
      ],
    },
    grid: {
      title: "Three kinds of **time**",
      items: [
        { icon: "zap", label: "Fixed", caption: "Meetings" },
        { icon: "infinity", label: "Flexible", caption: "Tasks" },
        { icon: "shield-check", label: "Protected", caption: "Focus" },
      ],
    },
    metaphor: {
      a: { icon: "calendar", label: "A calendar" },
      b: { icon: "house", label: "A tidy house" },
      relation: "is like",
      caption: "Every task has a room.",
    },
    recap: {
      title: "What to **remember**",
      points: ["Slot tasks", "Protect focus", "Delegate haggling"],
    },
    kinetic: {
      statement: "Your **week** is a **puzzle**.",
      lines: ["Plan", "less", "do more"],
      words: ["Calm", "Fitted", "Yours"],
      swap: {
        lead: "A week that feels",
        words: ["calm", "fitted", "yours"],
        tail: "Tessera plans it.",
      },
      split: { left: "Chaos", right: "**Tessera**", versus: "vs" },
    },
    short: {
      tag: "Stop scrolling",
      hook: "Your calendar is **lying** to you",
      payoff: "Plan the **week**, not the day",
      beats: [
        {
          headline: "It hides the **real cost**",
          support: "Meetings steal prep time.",
        },
        { headline: "It never says **no**", support: "Free is not free." },
        { headline: "It needs a **plan**", support: "Focus first, meetings second." },
      ],
      handle: "@tessera.app",
      action: "Follow for part 2",
      loop: "And that is why your mornings vanish...",
    },
    logo: {
      text: "Tessera",
      d: "M 14 14 L 86 14 L 86 86 L 14 86 Z M 14 50 L 86 50 M 50 14 L 50 86",
      tagline: "Your week, fitted.",
      url: "tessera.app",
    },
    code: {
      file: "book.ts",
      lang: "ts",
      headline: "Book a slot in **three lines**",
      code: 'import { tessera } from "tessera";\n\nconst slot = await tessera.bestSlot(team, 30);\nawait tessera.book(slot);',
      focus: [
        { lines: [[3, 3]], at: 1.4, note: "Ask for the best slot" },
        { lines: [[4, 4]], at: 2.8, note: "Book it" },
      ],
      diff: " async function book(team) {\n-  const slot = team[0].freeSlots[0];\n+  const slot = await tessera.bestSlot(team, 30);\n   return tessera.book(slot);\n }",
      terminal: {
        title: "zsh",
        commands: [
          {
            cmd: "npx tessera plan --week",
            output: ["Reading 4 calendars", "Booked 9 slots, 3 hours protected"],
          },
        ],
      },
      tree: ["tessera.json", "plans/week.json", "out/summary.md"],
      tex: "T = \\frac{n(n-1)}{2}",
      caption: "Every pair is one more thing.",
    },
  },
  ledgerly: {
    name: "Ledgerly",
    pitch: "invoicing software for freelancers who hate chasing payments",
    tagline: "Get paid on time.",
    problem: {
      statement: "Chasing **invoices** is not your job.",
      points: ["Awkward reminders", "Late payments", "Spreadsheets of who owes what"],
    },
    features: [
      {
        title: "Invoices that **send themselves**",
        short: "Invoices send themselves",
        body: "Finish a project and the invoice is on its way before you close the tab.",
        icon: "send",
      },
      {
        title: "Reminders with **good manners**",
        short: "Polite reminders",
        body: "Ledgerly nudges late payers politely, in your voice, on a schedule you set.",
        icon: "message-circle",
      },
      {
        title: "One view of what is **owed**",
        short: "One view of what is owed",
        body: "See every client, every amount and every due date on a single screen.",
        icon: "database",
      },
    ],
    proof: {
      value: 12,
      suffix: " days",
      decimals: 0,
      label: "faster payment",
      source: "Ledgerly data",
    },
    cta: { headline: "Send it. **Get paid.**", action: "Start free", url: "ledgerly.io" },
    compare: {
      left: ["Invoices built by hand", "Reminders you forget", "Month end panic"],
      right: ["Invoices from the project", "Reminders on schedule", "A calm month end"],
    },
    device: { kind: "laptop", screen: "list" },
    chart: {
      kind: "line",
      insight: "Payment times **halved** in a year",
      title: "Average days to payment",
      rows: chartRows("days", [
        ["Q1", 34],
        ["Q2", 27],
        ["Q3", 21],
        ["Q4", 17],
      ]),
      format: "number",
      unit: " d",
      highlight: "Q4",
      source: "Ledgerly customer data",
    },
    bigNumber: {
      value: 2400000,
      prefix: "$",
      label: "collected for freelancers last month",
      change: { text: "+22% vs last month", direction: "up" },
      context: "Across 9,000 independent businesses.",
    },
    insight: {
      statement: "Automated reminders get you paid **12 days** sooner.",
      detail: "Politeness on a schedule beats a hard word.",
      icon: "trending-up",
    },
    concept: {
      term: "**Net 30** terms",
      definition: "A promise to pay within thirty days.",
      icon: "calendar",
    },
    diagram: {
      kind: "flow",
      headline: "How an invoice **gets paid**",
      steps: [
        { label: "Project done", icon: "check" },
        { label: "Invoice sent", icon: "send" },
        { label: "Paid", icon: "database" },
      ],
    },
    grid: {
      title: "Three kinds of **invoice**",
      items: [
        { icon: "zap", label: "One off", caption: "A single job" },
        { icon: "infinity", label: "Recurring", caption: "Every month" },
        { icon: "database", label: "Milestone", caption: "In stages" },
      ],
    },
    metaphor: {
      a: { icon: "send", label: "An invoice" },
      b: { icon: "house", label: "A bill at a cafe" },
      relation: "is like",
      caption: "Asking politely gets you paid.",
    },
    recap: {
      title: "What to **remember**",
      points: ["Invoice instantly", "Remind politely", "Watch dashboards"],
    },
    kinetic: {
      statement: "Chasing **payments** is not your **job**.",
      lines: ["Send", "it", "get paid"],
      words: ["Paid", "On time", "Calm"],
      swap: {
        lead: "Invoicing that feels",
        words: ["automatic", "polite", "done"],
        tail: "Ledgerly sends it.",
      },
      split: { left: "Late", right: "**Paid**", versus: "vs" },
    },
    short: {
      tag: "Freelancers",
      hook: "Stop **chasing** invoices",
      payoff: "Let the **reminders** chase",
      beats: [
        {
          headline: "Send at **project end**",
          support: "Ready before they reply.",
        },
        { headline: "Remind with **manners**", support: "Three nudges, one firm." },
        { headline: "Watch **one screen**", support: "Everything owed, one place." },
      ],
      handle: "@ledgerly.io",
      action: "Follow for part 2",
      loop: "And that is how you get paid on time...",
    },
    logo: {
      text: "Ledgerly",
      d: "M 20 10 L 80 10 L 80 90 L 20 90 Z M 32 30 L 68 30 M 32 50 L 68 50 M 32 70 L 56 70",
      tagline: "Get paid on time.",
      url: "ledgerly.io",
    },
    code: {
      file: "invoice.js",
      lang: "js",
      headline: "An invoice from **one call**",
      code: 'const invoice = await ledgerly.invoices.create({\n  client: "acme",\n  amount: 4800,\n  due: "net30",\n});\nawait invoice.send();',
      focus: [
        { lines: [[1, 5]], at: 1.4, note: "Describe the work" },
        { lines: [[6, 6]], at: 3, note: "Send it" },
      ],
      diff: " const reminders = [3, 7, 14];\n-await ledgerly.remind(invoice, 14);\n+await ledgerly.remind(invoice, reminders);",
      terminal: {
        title: "zsh",
        commands: [
          {
            cmd: "npx ledgerly send acme-march",
            output: ["Invoice 0147 sent to acme", "Reminders set: day 3, 7, 14"],
          },
        ],
      },
      tree: ["ledgerly.json", "clients/acme.json", "out/0147.pdf"],
      tex: "d = \\frac{a}{r}",
      caption: "Reminders shorten the wait.",
    },
  },
  pulsebeat: {
    name: "Pulsebeat",
    pitch: "an observability tool that finds the slow query before your users do",
    tagline: "See the slow part.",
    problem: {
      statement: "Your app is **slow**. Why?",
      points: [
        "Graphs without answers",
        "Alerts at three in the morning",
        "Guessing which query to blame",
      ],
    },
    features: [
      {
        title: "Traces that **explain**",
        short: "Traces that explain",
        body: "Every slow request shows the one query and the one line of code that caused it.",
        icon: "zap",
      },
      {
        title: "Alerts you can **act on**",
        short: "Alerts you can act on",
        body: "One message, one owner, one suggested fix. No wall of red.",
        icon: "shield-check",
      },
      {
        title: "A deploy **timeline**",
        short: "A deploy timeline",
        body: "See exactly which release made it worse, and roll it back in a click.",
        icon: "globe",
      },
    ],
    proof: {
      value: 68,
      suffix: "%",
      decimals: 0,
      label: "less time hunting",
      source: "User survey",
    },
    cta: { headline: "Find it. **Fix it.**", action: "Try Pulsebeat free", url: "pulsebeat.dev" },
    compare: {
      left: ["Dashboards nobody reads", "Pages at 3 am", "Blame by guesswork"],
      right: ["One trace per problem", "Alerts with a fix", "Blame by evidence"],
    },
    device: { kind: "laptop", screen: "chart" },
    chart: {
      kind: "area",
      insight: "Median response time fell **4x**",
      title: "Median response time, milliseconds",
      rows: chartRows("ms", [
        ["Jan", 820],
        ["Mar", 540],
        ["May", 310],
        ["Jul", 205],
      ]),
      format: "number",
      unit: " ms",
      highlight: "Jul",
      source: "Pulsebeat benchmark, 2025",
    },
    bigNumber: {
      value: 204,
      prefix: "",
      label: "milliseconds median response",
      change: { text: "down from 820 ms", direction: "down" },
      context: "After one week with Pulsebeat.",
    },
    insight: {
      statement: "Ninety percent of slowness comes from **one query**.",
      detail: "Pulsebeat names it on the first trace.",
      icon: "zap",
    },
    concept: {
      term: "**Latency**",
      definition: "The wait between a request and its answer.",
      icon: "zap",
    },
    diagram: {
      kind: "flow",
      headline: "How a request **travels**",
      steps: [
        { label: "Browser", icon: "globe" },
        { label: "Server", icon: "database" },
        { label: "Response", icon: "send" },
      ],
    },
    grid: {
      title: "Three kinds of **signal**",
      items: [
        { icon: "zap", label: "Metrics", caption: "How much" },
        { icon: "database", label: "Logs", caption: "What happened" },
        { icon: "globe", label: "Traces", caption: "Where it went" },
      ],
    },
    metaphor: {
      a: { icon: "database", label: "A database" },
      b: { icon: "house", label: "A busy kitchen" },
      relation: "is like",
      caption: "One slow dish stalls every table.",
    },
    recap: {
      title: "What to **remember**",
      points: ["Measure medians", "Trace slow ones", "Fix causes"],
    },
    kinetic: {
      statement: "Every **millisecond** is a **choice**.",
      lines: ["Find", "the slow", "part"],
      words: ["Fast", "Clear", "Fixed"],
      swap: {
        lead: "Software that feels",
        words: ["fast", "calm", "quick"],
        tail: "Pulsebeat finds the slow part.",
      },
      split: { left: "Slow", right: "**Fast**", versus: "vs" },
    },
    short: {
      tag: "Developers",
      hook: "Your app is **slow** for one reason",
      payoff: "Find the **one query**",
      beats: [
        { headline: "It is **one query**", support: "One query drags everything." },
        { headline: "It hides in **averages**", support: "Check the slowest percent." },
        { headline: "It ships in **a deploy**", support: "Check the timeline first." },
      ],
      handle: "@pulsebeat.dev",
      action: "Follow for part 2",
      loop: "And that is why the graph looked fine...",
    },
    logo: {
      text: "Pulsebeat",
      d: "M 6 50 L 30 50 L 40 20 L 56 80 L 66 50 L 94 50",
      tagline: "See the slow part.",
      url: "pulsebeat.dev",
    },
    code: {
      file: "trace.py",
      lang: "python",
      headline: "Trace a slow request in **two lines**",
      code: "from pulsebeat import trace\n\n@trace(slow_ms=200)\ndef checkout(cart):\n    return charge(cart)",
      focus: [
        { lines: [[3, 3]], at: 1.4, note: "Mark the slow limit" },
        { lines: [[4, 5]], at: 2.8, note: "Everything inside is traced" },
      ],
      diff: ' def checkout(cart):\n-    return db.query("select * from orders")\n+    return db.query("select id from orders limit 50")',
      terminal: {
        title: "zsh",
        commands: [
          {
            cmd: "pulsebeat top --slow",
            output: ["checkout  412 ms  select * from orders", "login     96 ms"],
          },
        ],
      },
      tree: ["pulsebeat.toml", "traces/checkout.json", "out/report.html"],
      tex: "p_{99} = x_{\\lceil 0.99n \\rceil}",
      caption: "Users remember the slowest one percent.",
    },
  },
  fernly: {
    name: "Fernly",
    pitch: "a plant care app that tells you exactly when each plant needs water",
    tagline: "Plants that thrive.",
    problem: {
      statement: "You **love plants**. They die.",
      points: ["Overwatering", "Forgotten schedules", "Mystery yellow leaves"],
    },
    features: [
      {
        title: "A schedule for **every plant**",
        short: "A schedule per plant",
        body: "Fernly learns each plant's light and pot, then reminds you only when it matters.",
        icon: "calendar",
      },
      {
        title: "Identify **any leaf**",
        short: "Identify any leaf",
        body: "Point your camera at a sad leaf and get the cause and the fix.",
        icon: "zap",
      },
      {
        title: "A **calm** home",
        short: "A calm home",
        body: "Group plants by room and see the whole week on one screen.",
        icon: "house",
      },
    ],
    proof: {
      value: 4.6,
      suffix: "x",
      decimals: 1,
      label: "more plants alive",
      source: "Member survey",
    },
    cta: { headline: "Grow **more**.", action: "Get Fernly free", url: "fernly.app" },
    compare: {
      left: ["Water by guess", "Sticky notes for schedules", "Plants that sulk"],
      right: ["Water when needed", "One calm schedule", "Plants that thrive"],
    },
    device: { kind: "phone", screen: "list" },
    chart: {
      kind: "bar",
      insight: "Members keep **4.6x** more plants alive",
      title: "Plants alive after twelve months, per household",
      rows: chartRows("plants", [
        ["Before", 2],
        ["With Fernly", 9],
      ]),
      format: "number",
      unit: "",
      highlight: "With Fernly",
      source: "Fernly member survey",
    },
    bigNumber: {
      value: 48000,
      prefix: "",
      label: "plants watered on time this week",
      change: { text: "+12% vs last week", direction: "up" },
      context: "In 31 countries.",
    },
    insight: {
      statement: "Most houseplants die from **too much water**.",
      detail: "A light-aware schedule beats a fixed one.",
      icon: "trending-up",
    },
    concept: {
      term: "**Overwatering**",
      definition: "Watering before the soil has dried.",
      icon: "cloud",
    },
    diagram: {
      kind: "cycle",
      headline: "How a plant **drinks**",
      steps: [
        { label: "Soil dries", icon: "house" },
        { label: "Roots drink", icon: "cloud" },
        { label: "Leaves grow", icon: "trending-up" },
      ],
    },
    grid: {
      title: "Three kinds of **light**",
      items: [
        { icon: "zap", label: "Bright", caption: "A sunny sill" },
        { icon: "cloud", label: "Medium", caption: "A bright room" },
        { icon: "house", label: "Low", caption: "A shady corner" },
      ],
    },
    metaphor: {
      a: { icon: "cloud", label: "Watering" },
      b: { icon: "house", label: "Feeding a pet" },
      relation: "is like",
      caption: "Right amount, right time.",
    },
    recap: {
      title: "What to **remember**",
      points: ["Check soil", "Match light", "Plan watering"],
    },
    kinetic: {
      statement: "Plants **thrive** when you **plan**.",
      lines: ["Water", "when", "needed"],
      words: ["Green", "Calm", "Alive"],
      swap: {
        lead: "A home that feels",
        words: ["alive", "calm", "green"],
        tail: "Fernly keeps it that way.",
      },
      split: { left: "Wilted", right: "**Thriving**", versus: "vs" },
    },
    short: {
      tag: "Plant parents",
      hook: "You are **overwatering** it",
      payoff: "Water **less**, check more",
      beats: [
        { headline: "Check the **soil**", support: "Two knuckles dry? Water." },
        { headline: "Match the **light**", support: "Bright windows drink faster." },
        { headline: "Use a **schedule**", support: "An app can remind." },
      ],
      handle: "@fernly.app",
      action: "Follow for part 2",
      loop: "And that is why your fern keeps dropping leaves...",
    },
    logo: {
      text: "Fernly",
      d: "M 50 92 L 50 20 M 50 70 Q 22 66 14 36 M 50 50 Q 78 46 86 20",
      tagline: "Plants that thrive.",
      url: "fernly.app",
    },
    code: {
      file: "water.ts",
      lang: "ts",
      headline: "A watering rule in **four lines**",
      code: "export function needsWater(soil: number, light: number) {\n  const dry = soil < 0.3;\n  const thirsty = light > 0.6 ? dry : soil < 0.15;\n  return thirsty;\n}",
      focus: [
        { lines: [[2, 2]], at: 1.4, note: "Is the soil dry?" },
        { lines: [[3, 3]], at: 2.8, note: "Bright light drinks faster" },
      ],
      diff: " function needsWater(soil) {\n-  return soil < 0.5;\n+  return soil < 0.3;\n }",
      terminal: {
        title: "zsh",
        commands: [
          { cmd: "npx fernly today", output: ["Water: monstera, fern", "Skip: cactus, pothos"] },
        ],
      },
      tree: ["fernly.json", "rooms/kitchen.json", "out/week.pdf"],
      tex: "w = k \\cdot L \\cdot (1 - s)",
      caption: "Water follows light and soil.",
    },
  },
  northwind: {
    name: "Northwind Vault",
    pitch: "encrypted backups that restore in minutes, not days",
    tagline: "Back up. Breathe.",
    problem: {
      statement: "Backups matter on the **worst day**.",
      points: ["Restores that take days", "Keys nobody can find", "Backups nobody tested"],
    },
    features: [
      {
        title: "Restore in **minutes**",
        short: "Restore in minutes",
        body: "Pick a point in time and the whole system comes back while you watch.",
        icon: "zap",
      },
      {
        title: "**Encrypted** end to end",
        short: "Encrypted end to end",
        body: "Only you hold the keys, and Vault never sees your data.",
        icon: "shield-check",
      },
      {
        title: "Tests itself **every week**",
        short: "Tests itself weekly",
        body: "A weekly dry run proves the backup works before you need it.",
        icon: "check",
      },
    ],
    proof: {
      value: 7,
      suffix: " min",
      decimals: 0,
      label: "median full restore",
      source: "Status data",
    },
    cta: {
      headline: "Rest **easy.**",
      action: "Start a free trial",
      url: "northwind.cloud",
    },
    compare: {
      left: ["Restores take days", "Keys in a drawer", "Untested backups"],
      right: ["Restores take minutes", "Keys you control", "Weekly dry runs"],
    },
    device: { kind: "laptop", screen: "dashboard" },
    chart: {
      kind: "hbar",
      insight: "Restore time dropped to **minutes**",
      title: "Median restore time, minutes",
      rows: chartRows("minutes", [
        ["Tape", 2880],
        ["Cloud copy", 240],
        ["Vault", 7],
      ]),
      format: "number",
      unit: " min",
      highlight: "Vault",
      source: "Northwind Vault status data",
    },
    bigNumber: {
      value: 99.99,
      prefix: "",
      label: "percent of restores succeed first time",
      change: { text: "+0.4 points vs last year", direction: "up" },
      context: "Across 14 million restores.",
    },
    insight: {
      statement: "A backup you never tested is **a hope**.",
      detail: "Vault restores weekly and tells you.",
      icon: "shield-check",
    },
    concept: {
      term: "**RTO**",
      definition: "How long you can be down.",
      icon: "zap",
    },
    diagram: {
      kind: "flow",
      headline: "How a backup **comes back**",
      steps: [
        { label: "Snapshot", icon: "database" },
        { label: "Encrypt", icon: "shield-check" },
        { label: "Restore", icon: "cloud" },
      ],
    },
    grid: {
      title: "Three kinds of **backup**",
      items: [
        { icon: "database", label: "Full", caption: "Everything" },
        { icon: "zap", label: "Incremental", caption: "What changed" },
        { icon: "cloud", label: "Offsite", caption: "Far away" },
      ],
    },
    metaphor: {
      a: { icon: "database", label: "A backup" },
      b: { icon: "house", label: "A spare key" },
      relation: "is like",
      caption: "Worthless until you are locked out.",
    },
    recap: {
      title: "What to **remember**",
      points: ["Test restores", "Hold keys", "Keep copies"],
    },
    kinetic: {
      statement: "Every **backup** is a **promise**.",
      lines: ["Back", "it", "up"],
      words: ["Safe", "Fast", "Yours"],
      swap: {
        lead: "Data that feels",
        words: ["safe", "fast", "yours"],
        tail: "Vault keeps it so.",
      },
      split: { left: "Lost", right: "**Restored**", versus: "vs" },
    },
    short: {
      tag: "Founders",
      hook: "Your backup is **untested**",
      payoff: "Restore it **this week**",
      beats: [
        { headline: "Test the **restore**", support: "Untested is a guess." },
        { headline: "Hold your **keys**", support: "Lost keys, lost data." },
        { headline: "Keep a copy **far away**", support: "One site, one failure." },
      ],
      handle: "@northwind.cloud",
      action: "Follow for part 2",
      loop: "And that is why the restore failed...",
    },
    logo: {
      text: "Northwind",
      d: "M 50 8 L 90 24 L 90 54 Q 90 80 50 94 Q 10 80 10 54 L 10 24 Z",
      tagline: "Back up. Breathe.",
      url: "northwind.cloud",
    },
    code: {
      file: "restore.sh",
      lang: "bash",
      headline: "Restore in **one command**",
      code: 'vault restore --at "2025-03-01 09:00" \\\n  --to ./recovered\nvault verify ./recovered',
      focus: [
        { lines: [[1, 2]], at: 1.4, note: "Pick a point in time" },
        { lines: [[3, 3]], at: 3, note: "Check it matches" },
      ],
      diff: " vault backup --encrypt\n-vault backup --keys-in-cloud\n+vault backup --keys-local",
      terminal: {
        title: "zsh",
        commands: [
          { cmd: "vault restore --latest", output: ["Restoring 412 GB", "Done in 6 min 48 s"] },
        ],
      },
      tree: ["vault.toml", "keys/local.key", "out/restore.log"],
      tex: "RTO = t_{restore} + t_{verify}",
      caption: "Downtime is restore plus proof.",
    },
  },
};

/**
 * More of the same campaigns, for the long briefs. A 90 or 120 second film needs more to say than
 * a 30 second one; without this the stand in agent would repeat itself (R1, D113).
 */
Object.assign(SUBJECTS.pulsebeat, {
  features: [
    ...SUBJECTS.pulsebeat.features,
    {
      title: "Budgets for **every route**",
      short: "Budgets per route",
      body: "Give checkout 200 ms and search 400 ms. Pulsebeat warns before a route goes over.",
      icon: "target",
    },
    {
      title: "Slow queries, **ranked**",
      short: "Slow queries ranked",
      body: "One list, sorted by the time it costs your users, not by how often it runs.",
      icon: "database",
    },
    {
      title: "Compare **two releases**",
      short: "Compare two releases",
      body: "Put Tuesday next to Wednesday and see the one span that grew.",
      icon: "layers",
    },
    {
      title: "Works with **your stack**",
      short: "Works with your stack",
      body: "Python, Node, Go and Ruby in one line of setup. No agent to babysit.",
      icon: "code",
    },
  ],
  concepts: [
    {
      term: "**p99**",
      definition: "The time the slowest one percent take.",
      icon: "target",
    },
  ],
  diagrams: [
    {
      kind: "flow",
      headline: "Where the **time goes**",
      steps: [
        { label: "Request", icon: "globe" },
        { label: "Query", icon: "database" },
        { label: "Render", icon: "layers" },
      ],
    },
    {
      kind: "flow",
      headline: "How a trace **finds it**",
      steps: [
        { label: "Span", icon: "zap" },
        { label: "Compare", icon: "layers" },
        { label: "Culprit", icon: "target" },
      ],
    },
    {
      kind: "flow",
      headline: "From alert to **fix**",
      steps: [
        { label: "Alert", icon: "zap" },
        { label: "Trace", icon: "layers" },
        { label: "Patch", icon: "check" },
      ],
    },
  ],
  charts: [
    {
      kind: "bar",
      insight: "Slow routes cost **real orders**",
      title: "Checkout completion by response time, percent",
      rows: [
        { year: "Under 200 ms", pct: 94 },
        { year: "200 to 500 ms", pct: 81 },
        { year: "Over 500 ms", pct: 62 },
      ],
      format: "number",
      unit: " %",
      highlight: "Over 500 ms",
      source: "Pulsebeat benchmark, 2025",
    },
    {
      kind: "bar",
      insight: "Checkout is **four times** slower than the rest",
      title: "p99 latency by route, milliseconds",
      rows: [
        { year: "Login", ms: 120 },
        { year: "Search", ms: 210 },
        { year: "Cart", ms: 180 },
        { year: "Checkout", ms: 820 },
      ],
      format: "number",
      unit: " ms",
      highlight: "Checkout",
      source: "Pulsebeat benchmark, 2025",
    },
    {
      kind: "line",
      insight: "Slow pages **lose buyers** fast",
      title: "Conversion by page load, percent",
      rows: chartRows("pct", [
        ["1 s", 4.2],
        ["2 s", 3.1],
        ["3 s", 2.2],
        ["4 s", 1.5],
      ]),
      format: "number",
      unit: " %",
      highlight: "4 s",
      source: "Pulsebeat customer data, 2025",
    },
    {
      kind: "bar",
      insight: "One query costs **more** than the rest combined",
      title: "Time spent per request, by query, milliseconds",
      rows: [
        { year: "orders", ms: 410 },
        { year: "users", ms: 60 },
        { year: "carts", ms: 45 },
        { year: "prices", ms: 30 },
      ],
      format: "number",
      unit: " ms",
      highlight: "orders",
      source: "Pulsebeat benchmark, 2025",
    },
  ],
  insights: [
    {
      statement: "Users feel the **slowest** request, not the average.",
      detail: "That is why Pulsebeat sorts by p99, not by the mean.",
      icon: "target",
    },
  ],
});
Object.assign(SUBJECTS.pulsebeat.short, {
  beats: [
    ...SUBJECTS.pulsebeat.short.beats,
    { headline: "Averages **lie**", support: "Means hide who left." },
    { headline: "Logs **are not** traces", support: "Traces say where." },
    { headline: "Set a **budget**", support: "200 ms, then alert." },
    { headline: "Watch the **deploy**", support: "Slowdowns follow releases." },
  ],
});
Object.assign(SUBJECTS.pulsebeat.code, {
  blocks: [
    {
      file: "budget.py",
      lang: "python",
      headline: "Give a route a **budget**",
      code: "from pulsebeat import budget\n\n@budget(p99_ms=200)\ndef search(query):\n    return index.find(query)",
      focus: [
        { lines: [[3, 3]], at: 1.4, note: "The slowest one percent" },
        { lines: [[4, 5]], at: 2.8, note: "Alerts past 200 ms" },
      ],
    },
    {
      file: "compare.sh",
      lang: "bash",
      headline: "Compare **two releases**",
      code: "pulsebeat diff v1.8 v1.9 \\\n  --route /checkout\npulsebeat blame --slowest",
      focus: [
        { lines: [[1, 2]], at: 1.4, note: "Same route, two releases" },
        { lines: [[3, 3]], at: 3, note: "The span that grew" },
      ],
    },
    {
      file: "pulsebeat.toml",
      lang: "toml",
      headline: "Alert the **right person**",
      code: '[alerts.checkout]\nowner = "payments-team"\np99_ms = 200\nsuggest_fix = true',
      focus: [
        { lines: [[2, 2]], at: 1.4, note: "One owner per route" },
        { lines: [[3, 4]], at: 3, note: "A limit and a suggested fix" },
      ],
    },
  ],
});
Object.assign(SUBJECTS.pulsebeat.kinetic, {
  statements: ["The **slowest** request is the one they **remember**."],
  stacks: [["Trace", "it.", "Fix it."]],
  punches: [["Measure", "Trace", "Fix"]],
});

Object.assign(SUBJECTS.northwind, {
  features: [
    ...SUBJECTS.northwind.features,
    {
      title: "Keys that **stay yours**",
      short: "Keys that stay yours",
      body: "Your keys live on your machines. Lose our servers and your data is still yours.",
      icon: "lock",
    },
  ],
  concepts: [
    {
      term: "**RPO**",
      definition: "How much recent work you can lose.",
      icon: "clock",
    },
  ],
  diagrams: [
    {
      kind: "flow",
      headline: "Three copies, **two places**",
      steps: [
        { label: "Laptop", icon: "monitor" },
        { label: "Office", icon: "house" },
        { label: "Cloud", icon: "cloud" },
      ],
    },
    {
      kind: "flow",
      headline: "A restore, start to **finish**",
      steps: [
        { label: "Pick a day", icon: "calendar" },
        { label: "Decrypt", icon: "lock" },
        { label: "Back online", icon: "check" },
      ],
    },
  ],
  charts: [
    {
      kind: "bar",
      insight: "Restore time **drops** with practice",
      title: "Minutes to restore, by drills run",
      rows: [
        { year: "No drills", min: 240 },
        { year: "Quarterly", min: 95 },
        { year: "Monthly", min: 22 },
      ],
      format: "number",
      unit: " min",
      highlight: "Monthly",
      source: "Northwind Vault status data",
    },
    {
      kind: "bar",
      insight: "Untested backups fail one in **five**",
      title: "Restores that worked first time, percent",
      rows: [
        { year: "Never tested", pct: 79 },
        { year: "Tested yearly", pct: 93 },
        { year: "Tested weekly", pct: 99.9 },
      ],
      format: "number",
      unit: " %",
      highlight: "Tested weekly",
      source: "Northwind Vault status data",
    },
  ],
  insights: [
    {
      statement: "Downtime costs more than **storage** ever will.",
      detail: "An hour down outweighs a year of backups for most teams.",
      icon: "clock",
    },
  ],
});
Object.assign(SUBJECTS.northwind.short, {
  beats: [
    ...SUBJECTS.northwind.short.beats,
    { headline: "Time the **restore**", support: "Know your restore minutes." },
    { headline: "Encrypt **before** upload", support: "The cloud sees noise." },
  ],
});
Object.assign(SUBJECTS.northwind.code, {
  blocks: [
    {
      file: "schedule.sh",
      lang: "bash",
      headline: "Test it **every week**",
      code: 'vault schedule --dry-run \\\n  --every "mon 03:00"\nvault report --last',
      focus: [
        { lines: [[1, 2]], at: 1.4, note: "A restore nobody waits for" },
        { lines: [[3, 3]], at: 3, note: "Proof it worked" },
      ],
    },
    {
      file: "vault.toml",
      lang: "toml",
      headline: "Keep a copy **far away**",
      code: '[copies]\nlocal = "/backups"\noffsite = "eu-north"\nkeep_days = 90',
      focus: [
        { lines: [[2, 3]], at: 1.4, note: "Two places, never one" },
        { lines: [[4, 4]], at: 3, note: "Three months of history" },
      ],
    },
  ],
});

Object.assign(SUBJECTS.pulsebeat.code, {
  blocks: [
    ...SUBJECTS.pulsebeat.code.blocks,
    {
      file: "sample.py",
      lang: "python",
      headline: "Sample the **slow ones** only",
      code: "from pulsebeat import sample\n\nsample.slowest(percent=1)\nsample.keep(days=14)",
      focus: [
        { lines: [[3, 3]], at: 1.4, note: "Keep only the slowest one percent" },
        { lines: [[4, 4]], at: 2.8, note: "Two weeks of history" },
      ],
    },
    {
      file: "tag.py",
      lang: "python",
      headline: "Tag a route with its **owner**",
      code: '@trace(owner="payments")\ndef refund(order):\n    return gateway.refund(order)',
      focus: [
        { lines: [[1, 1]], at: 1.4, note: "The alert goes to payments" },
        { lines: [[2, 3]], at: 2.8, note: "The code stays as it was" },
      ],
    },
    {
      file: "gate.sh",
      lang: "bash",
      headline: "Fail a build on a **slow route**",
      code: "pulsebeat gate --route /checkout \\\n  --p99 200\necho $?",
      focus: [
        { lines: [[1, 2]], at: 1.4, note: "A limit in milliseconds" },
        { lines: [[3, 3]], at: 3, note: "A non zero exit stops the deploy" },
      ],
    },
    {
      file: "export.yaml",
      lang: "yaml",
      headline: "Send traces **anywhere**",
      code: "export:\n  otlp: https://collector.internal\n  sample: 0.05",
      focus: [
        { lines: [[2, 2]], at: 1.4, note: "Your own collector" },
        { lines: [[3, 3]], at: 3, note: "Five percent of traffic" },
      ],
    },
  ],
});
Object.assign(SUBJECTS.pulsebeat, {
  features: [
    ...SUBJECTS.pulsebeat.features,
    {
      title: "Alerts that name **a fix**",
      short: "Alerts name a fix",
      body: "Every alert points at the span that grew and the release that grew it.",
      icon: "bell",
    },
  ],
});
Object.assign(SUBJECTS.pulsebeat, {
  charts: [
    ...SUBJECTS.pulsebeat.charts,
    {
      kind: "line",
      insight: "Pages at night fell by **half**",
      title: "Night pages per week",
      rows: chartRows("pages", [
        ["Jan", 18],
        ["Feb", 14],
        ["Mar", 11],
        ["Apr", 9],
      ]),
      format: "number",
      unit: "",
      highlight: "Apr",
      source: "Pulsebeat customer data",
    },
  ],
});
Object.assign(SUBJECTS.northwind.code, {
  blocks: [
    ...SUBJECTS.northwind.code.blocks,
    {
      file: "schedule.toml",
      lang: "toml",
      headline: "Back up on a **schedule**",
      code: '[schedule]\nevery = "6h"\nkeep_days = 30',
      focus: [
        { lines: [[2, 2]], at: 1.4, note: "Every six hours" },
        { lines: [[3, 3]], at: 3, note: "A month of history" },
      ],
    },
    {
      file: "drill.sh",
      lang: "bash",
      headline: "Run a **restore drill**",
      code: "vault drill --sandbox\nvault drill --report",
      focus: [
        { lines: [[1, 1]], at: 1.4, note: "A copy, never your live data" },
        { lines: [[2, 2]], at: 3, note: "A report you can file" },
      ],
    },
  ],
});
Object.assign(SUBJECTS.ledgerly.code, {
  blocks: [
    {
      file: "remind.js",
      lang: "js",
      headline: "A **polite** reminder rule",
      code: 'ledgerly.remind(invoice, {\n  days: [3, 7, 14],\n  tone: "friendly",\n});',
      focus: [
        { lines: [[2, 2]], at: 1.4, note: "Three nudges" },
        { lines: [[3, 3]], at: 3, note: "Firm only at the end" },
      ],
    },
  ],
});
Object.assign(SUBJECTS.fernly.code, {
  blocks: [
    {
      file: "schedule.ts",
      lang: "ts",
      headline: "Water by the **calendar**",
      code: 'const plan = fernly.week(home);\nplan.skip("cactus");\nplan.send();',
      focus: [
        { lines: [[1, 1]], at: 1.4, note: "One plan for the week" },
        { lines: [[2, 3]], at: 2.8, note: "Skip what is fine, send the rest" },
      ],
    },
  ],
});
Object.assign(SUBJECTS.ledgerly, {
  charts: [
    {
      kind: "bar",
      insight: "Reminders cut late **payments**",
      title: "Invoices paid late, percent",
      rows: [
        { year: "No reminders", pct: 41 },
        { year: "One reminder", pct: 26 },
        { year: "Three reminders", pct: 12 },
      ],
      format: "number",
      unit: " %",
      highlight: "Three reminders",
      source: "Ledgerly customer data",
    },
  ],
});

Object.assign(SUBJECTS.pulsebeat.code, {
  blocks: [
    ...SUBJECTS.pulsebeat.code.blocks,
    {
      file: "baseline.py",
      lang: "python",
      headline: "Compare to a **baseline**",
      code: 'from pulsebeat import baseline\n\nbaseline.set("checkout", days=7)\nbaseline.alert(over=1.5)',
      focus: [
        { lines: [[3, 3]], at: 1.4, note: "A week of normal" },
        { lines: [[4, 4]], at: 2.8, note: "Alert at one and a half times" },
      ],
    },
    {
      file: "mute.sh",
      lang: "bash",
      headline: "Mute a **known** slow job",
      code: "pulsebeat mute nightly-report \\\n  --until friday\npulsebeat list --muted",
      focus: [
        { lines: [[1, 2]], at: 1.4, note: "Quiet until Friday" },
        { lines: [[3, 3]], at: 3, note: "Nothing is hidden for good" },
      ],
    },
  ],
});
Object.assign(SUBJECTS.northwind.code, {
  blocks: [
    ...SUBJECTS.northwind.code.blocks,
    {
      file: "verify.sh",
      lang: "bash",
      headline: "Prove every backup **works**",
      code: "vault verify --all\nvault verify --report ./proof.pdf",
      focus: [
        { lines: [[1, 1]], at: 1.4, note: "Every backup, checked" },
        { lines: [[2, 2]], at: 3, note: "A report for the auditor" },
      ],
    },
  ],
});
Object.assign(SUBJECTS.pulsebeat, {
  charts: [
    ...SUBJECTS.pulsebeat.charts,
    {
      kind: "bar",
      insight: "One deploy caused **most slowdowns**",
      title: "Slow requests by cause, percent",
      rows: [
        { year: "A release", pct: 58 },
        { year: "Traffic", pct: 23 },
        { year: "Hardware", pct: 11 },
      ],
      format: "number",
      unit: " %",
      highlight: "A release",
      source: "Pulsebeat customer data",
    },
  ],
});

Object.assign(SUBJECTS.pulsebeat.code, {
  blocks: [
    ...SUBJECTS.pulsebeat.code.blocks,
    {
      file: "release.py",
      lang: "python",
      headline: "Tag every **release**",
      code: 'from pulsebeat import release\n\nrelease.tag("v1.9")\nrelease.compare("v1.8")',
      focus: [
        { lines: [[3, 3]], at: 1.4, note: "Name what shipped" },
        { lines: [[4, 4]], at: 2.8, note: "See what got slower" },
      ],
    },
  ],
});
Object.assign(SUBJECTS.northwind.code, {
  blocks: [
    ...SUBJECTS.northwind.code.blocks,
    {
      file: "retain.toml",
      lang: "toml",
      headline: "Keep what the **law** asks",
      code: "[retention]\nyears = 7\nlock = true",
      focus: [
        { lines: [[2, 2]], at: 1.4, note: "Seven years" },
        { lines: [[3, 3]], at: 3, note: "Locked against deletion" },
      ],
    },
  ],
});

Object.assign(SUBJECTS.pulsebeat.code, {
  blocks: [
    ...SUBJECTS.pulsebeat.code.blocks,
    {
      file: "cost.py",
      lang: "python",
      headline: "Price a **slow query**",
      code: 'from pulsebeat import cost\n\ncost.of("select-orders")\ncost.per_day()',
      focus: [
        { lines: [[3, 3]], at: 1.4, note: "What one query costs" },
        { lines: [[4, 4]], at: 2.8, note: "Multiplied by a day of traffic" },
      ],
    },
  ],
});

// Lines the stand in agent uses where a campaign needs a second thing to say besides its tagline
// and its feature titles (a reveal's subhead, the points of a benefit list).
const SECOND_LINES = {
  lumen: {
    shortCompare: { left: ["Alarm shock", "Darkness"], right: ["Slow sunrise", "Calm"] },
    reveal: "Light that follows you",
    benefits: ["Sunrise on a schedule", "Warm at night", "One tap dim", "Quiet by design"],
  },
  tessera: {
    shortCompare: {
      left: ["Email ping pong", "Lost mornings"],
      right: ["One shared slot", "Mornings back"],
    },
    reveal: "Every meeting finds a slot",
    benefits: ["Fewer emails", "Mornings back", "Zones handled", "One shared view"],
  },
  ledgerly: {
    shortCompare: {
      left: ["Chasing payments", "Month end panic"],
      right: ["Auto reminders", "Calm books"],
    },
    reveal: "Invoices that chase themselves",
    benefits: ["Paid sooner", "No awkward emails", "Clear month end", "Taxes sorted"],
  },
  pulsebeat: {
    shortCompare: {
      left: ["Guessing slow", "Night pages"],
      right: ["Named causes", "Quiet nights"],
    },
    reveal: "Slow queries, found fast",
    benefits: ["Fewer 3am pages", "Fixes, not noise", "Costs you can see", "Quiet dashboards"],
  },
  fernly: {
    shortCompare: {
      left: ["Water by guess", "Yellow leaves"],
      right: ["Water on time", "Green leaves"],
    },
    reveal: "Every plant on schedule",
    benefits: ["Water on time", "Light that fits", "Fewer lost plants", "Calm shelves"],
  },
  northwind: {
    shortCompare: {
      left: ["Days to restore", "Keys in drawers"],
      right: ["Minutes to restore", "Keys you hold"],
    },
    reveal: "Backups you can trust",
    benefits: ["Calm on bad days", "Proven restores", "Keys you hold", "Nothing to babysit"],
  },
};
for (const [id, lines] of Object.entries(SECOND_LINES))
  if (SUBJECTS[id]) Object.assign(SUBJECTS[id], lines);

export const SUBJECT_IDS = Object.keys(SUBJECTS);
