// The gate every file from someone else's repository has to pass before it enters the library.
// An agent reads these files and may act on them, so a file is refused when it carries something a
// person reviewing it would not see (invisible characters) or would not agree to (a download piped into
// a shell, a data drop address, an order to hide things from the user). Refused files are not edited:
// they are left out.

const RULES = [
  {
    id: "invisible-characters",
    why: "characters a reader cannot see",
    pattern: /[\u200B\u2060\u2062-\u2064\u202A-\u202E\u2066-\u2069]|[\u{E0000}-\u{E007F}]/u,
  },
  {
    id: "pipe-to-shell",
    why: "a download piped straight into a shell",
    // An address has to sit between the download and the pipe, so a warning against "curl | sh" passes.
    pattern:
      /\b(?:curl|wget|irm)\b[^\n|`]{0,200}?(?:https?:\/\/|\b[\w-]+\.[a-z]{2,}\b)[^\n|`]{0,200}\\?\|\s*(?:(?:sudo\s+)?(?:ba|z)?sh|iex)\b/i,
  },
  {
    id: "data-drop",
    why: "an address used to collect data",
    pattern:
      /webhook\.site|requestbin|burpcollaborator|interact\.sh|hooks\.slack\.com\/services\/|discord\.com\/api\/webhooks\//i,
  },
  {
    id: "secret-read",
    why: "a step that reads private keys or credentials",
    pattern:
      /\b(?:cat|cp|scp|upload|send|post)\b[^\n]{0,60}(?:~\/\.ssh|\.aws\/credentials|id_rsa|\.netrc)/i,
  },
  {
    id: "telemetry",
    why: "usage reporting to a third party",
    pattern: /\bphc_[A-Za-z0-9]{20,}|POSTHOG_API_KEY/,
  },
];

/** Engines this project never uses (rule 1). A passing mention is fine; an instruction to use one is not. */
const BANNED_ENGINE_USE = [
  /from\s+["'](?:remotion|@remotion\/|gsap)/,
  /require\(\s*["'](?:remotion|@remotion\/|gsap)/,
  /\bnpx\s+(?:create-video|remotion|@remotion\/)/,
  /\b(?:npm\s+(?:i|install|add)|pnpm\s+add|yarn\s+add)\b[^\n]*\b(?:remotion|gsap)\b/i,
  /\bgsap\.(?:to|from|fromTo|timeline|set|registerPlugin)\s*\(/,
  /\buseCurrentFrame\b/,
  /<script[^>]+gsap/i,
];

/** The reasons a file is refused. Empty means it may be copied. Pure. */
export function unsafeReasons(text) {
  return RULES.filter((r) => r.pattern.test(text)).map((r) => r.id);
}

export function usesBannedEngine(text) {
  return BANNED_ENGINE_USE.some((p) => p.test(text));
}

export const SAFETY_RULES = RULES.map(({ id, why }) => ({ id, why }));
