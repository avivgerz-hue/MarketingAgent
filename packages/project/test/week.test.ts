import { describe, expect, it } from "vitest";
import { type Bet, type Goal, newGoal } from "../src/goal.js";
import { planWeek, scores, weekMarkdown } from "../src/week.js";

const TODAY = "2027-01-04";

const done = (id: string, format: string, channel: string, views: number, clicks: number): Bet => ({
  id,
  title: `bet ${id}`,
  why: "research said so",
  metric: "clicks",
  status: "done",
  result: "partly",
  note: "numbers",
  format,
  channel,
  results: { views, clicks },
});

const goal = (bets: Bet[]): Goal => ({
  ...newGoal("customers", 100, "2027-03-31", "2027-01-01"),
  bets,
});

describe("the week plan", () => {
  it("ranks by clicks per thousand views when every finished bet has them", () => {
    const ranked = scores(
      [done("b1", "chat-story", "x", 1000, 5), done("b2", "screen-demo", "x", 2000, 60)],
      "format",
    );
    expect(ranked.map((s) => [s.name, s.rate])).toEqual([
      ["screen-demo", 30],
      ["chat-story", 5],
    ]);
  });

  it("repeats what worked and tries something never tried", () => {
    const plan = planWeek(goal([done("b1", "screen-demo", "linkedin", 1000, 40)]), TODAY, {
      channels: ["x", "linkedin"],
      product: "Orbit",
    });
    expect(plan.bets.map((b) => [b.role, b.format, b.channel])).toEqual([
      ["repeat", "screen-demo", "linkedin"],
      ["explore", "chat-story", "x"],
    ]);
    expect(plan.bets[0]?.why).toContain("40 clicks per 1000 views");
    expect(plan.bets[0]?.command).toContain("clip <recording.mp4>");
    expect(plan.days[0]?.date).toBe(TODAY);
    expect(plan.days.at(-1)?.date).toBe("2027-01-10");
  });

  it("starts nothing new while two bets are open, and asks for their numbers", () => {
    const running = (id: string): Bet => ({
      id,
      title: `bet ${id}`,
      why: "research said so",
      metric: "clicks",
      status: "running",
      startedOn: "2027-01-02",
    });
    const plan = planWeek(goal([running("b1"), running("b2")]), TODAY);
    expect(plan.bets).toEqual([]);
    expect(plan.days.filter((d) => d.command?.includes("bet results"))).toHaveLength(2);
    expect(weekMarkdown(goal([]), plan)).toContain("Two bets are already open");
  });

  it("schedules a bet that is planned and not made before anything new", () => {
    const planned: Bet = {
      id: "b1",
      title: "a search short about Orbit",
      why: "research said so",
      metric: "clicks",
      status: "planned",
      format: "screen-demo",
      channel: "reddit",
    };
    const plan = planWeek(goal([planned]), TODAY, { product: "Orbit" });
    expect(plan.bets).toHaveLength(1);
    const films = plan.days.filter((d) => d.task.startsWith("Make the film"));
    expect(films[0]?.task).toContain(planned.title);
    expect(films[0]?.command).toContain("clip <recording.mp4>");
    expect(films).toHaveLength(2);
    expect(plan.days.some((d) => d.command?.endsWith("--for reddit"))).toBe(true);
  });
});
