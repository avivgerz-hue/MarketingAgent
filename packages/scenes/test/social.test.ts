import type { Layer, VideoJson } from "@marketingagent/schema";
import { describe, expect, it } from "vitest";
import { expandVideo } from "../src/index.js";
import { arrivals } from "../src/templates/social.js";

const film = (template: string, params: unknown, extra: Partial<VideoJson> = {}): VideoJson =>
  ({
    schema: 1,
    meta: { id: "s", title: "s", fps: 30, aspects: ["9:16"], seed: 1 },
    style: { pack: "neo-brutalist" },
    scenes: [{ id: "a", template, params }],
    ...extra,
  }) as VideoJson;

const layers = (video: VideoJson): Layer[] => {
  const out = expandVideo(video);
  expect(out.diagnostics).toEqual([]);
  return out.video.scenes[0]?.layers ?? [];
};

const chat = {
  messages: [
    { from: "me", text: "Can we get a launch video?" },
    { from: "them", text: "Sure. Three weeks." },
  ],
  headline: "Or **just ask**",
};

describe("story templates", () => {
  it("brings each piece in once the one before has had time to be read", () => {
    const t = arrivals(["one two three four five six", "seven", "eight"], 0.1);
    expect(t.at[0]).toBe(0.1);
    expect((t.at[1] as number) - (t.at[0] as number)).toBeGreaterThan(
      (t.at[2] as number) - (t.at[1] as number),
    );
    expect(t.end).toBeGreaterThan(t.at[2] as number);
  });

  it("spreads the pieces over a scene that states its length", () => {
    const t = arrivals(["a", "b", "c"], 0.1, 9);
    expect(t.end).toBe(9);
    expect(t.at[2]).toBeCloseTo(9 * 0.66, 1);
  });

  it("turns to the big line only after the last message, and clears the pile first", () => {
    const [, pile, headline] = layers(film("chat-story", chat));
    const turn = headline?.in?.at as number;
    const last = pile?.during?.at(-1)?.at as number;
    expect(turn).toBeGreaterThan(last);
    expect(pile?.out?.at as number).toBeLessThan(turn);
  });

  it("uses the whole stage on 9:16 when no captions are burned in", () => {
    const pile = layers(film("chat-story", chat))[1];
    expect(pile?.layout?.at?.["9:16"]?.frame).toBe("full");
  });

  it("keeps the caption rows free on 9:16 when the film has a voice", () => {
    const voiced = film("chat-story", chat, { audio: { voice: { provider: "kokoro" } } } as never);
    const pile = layers(voiced)[1];
    expect(pile?.layout?.at?.["9:16"]?.frame).toBe("social");
    expect(pile?.layout?.at?.["9:16"]?.box?.rows).toBe(9);
  });

  it("builds every story template from its example without a camera push", () => {
    for (const id of [
      "chat-story",
      "notification-pile",
      "search-hook",
      "comment-reply",
      "strike-swap",
      "reaction-shot",
    ]) {
      const out = expandVideo(
        film(
          id,
          {
            "chat-story": chat,
            "notification-pile": {
              notifications: [
                { app: "Mail", title: "Quote: $3,000" },
                { app: "Editor", title: "Export failed" },
              ],
            },
            "search-hook": { query: "how to make a video for free" },
            "comment-reply": { comment: "no way", answer: "**Watch** this" },
            "strike-swap": { old: "Three weeks", now: "**Three minutes**" },
            "reaction-shot": {
              character: "mo",
              notifications: [
                { app: "Calendar", title: "Launch is tomorrow" },
                { app: "Boss", title: "Where is the video?" },
              ],
            },
          }[id],
        ),
      );
      expect(out.diagnostics, id).toEqual([]);
      expect(out.video.scenes[0]?.duration, id).toBeGreaterThan(1);
      expect(out.video.scenes[0]?.camera, id).toBeUndefined();
    }
  });
});
