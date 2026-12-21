import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addBet,
  checkGoal,
  endBet,
  findGoalFile,
  GOAL_FILE,
  type Goal,
  newGoal,
  nextActions,
  progress,
  readGoal,
  recordCount,
  startBet,
  writeGoal,
} from "../src/index.js";

const make = () => newGoal("customers", 100, "2027-04-10", "2027-01-01", 0);
let work: string;
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "ma-goal-"));
});
afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

describe("goal", () => {
  it("refuses a goal that cannot be a goal", () => {
    expect(() => newGoal("", 100, "2027-04-10", "2027-01-01")).toThrow();
    expect(() => newGoal("users", 10, "2027-04-10", "2027-01-01", 10)).toThrow(/above/);
    expect(() => newGoal("users", 10, "2026-12-01", "2027-01-01")).toThrow(/after today/);
    expect(() => newGoal("users", 10, "April", "2027-01-01")).toThrow(/Dates/);
  });

  it("measures progress, pace and the projected finish", () => {
    let g = make(); // 99 days
    g = recordCount(g, 10, "2027-01-11");
    const p = progress(g, "2027-01-11");
    expect(p.now).toBe(10);
    expect(p.percent).toBe(10);
    expect(p.daysLeft).toBe(89);
    expect(p.pace).toBe(1);
    expect(p.projected).toBe(99);
    expect(p.state).toBe("behind");
    expect(progress(recordCount(make(), 1, "2027-01-04"), "2027-01-04").state).toBe("on-track"); // under a week: too early to call
    g = recordCount(g, 40, "2027-01-21");
    expect(progress(g, "2027-01-21").state).toBe("ahead");
    expect(progress(recordCount(g, 100, "2027-02-01"), "2027-02-01").state).toBe("reached");
    expect(progress(g, "2027-05-01").state).toBe("overdue");
  });

  it("a second count on the same day replaces the first", () => {
    const g = recordCount(recordCount(make(), 5, "2027-01-02"), 7, "2027-01-02");
    expect(g.history.filter((h) => h.date === "2027-01-02")).toEqual([
      { date: "2027-01-02", value: 7 },
    ]);
  });

  it("checks bets: a reason, a metric, and a note once it is over", () => {
    let g = addBet(make(), { title: "A film on X", why: "x", metric: "n" }).goal;
    expect(checkGoal(g).map((p) => p.field)).toEqual(
      ["bets.b1.title", "bets.b1.why", "bets.b1.metric"].filter((f) => f !== "bets.b1.title"),
    );
    g = addBet(make(), {
      title: "A 15 s film on X and LinkedIn",
      why: "competitors get replies to numbers",
      metric: "link clicks",
    }).goal;
    expect(checkGoal(g)).toEqual([]);
  });

  it("runs a bet through its life and keeps the lesson", () => {
    let g: Goal = addBet(make(), {
      title: "A 15 s film on X and LinkedIn",
      why: "numbers get replies",
      metric: "clicks",
    }).goal;
    g = startBet(g, "b1", "2027-01-05");
    expect(g.bets[0]?.status).toBe("running");
    expect(() => startBet(g, "b1", "2027-01-06")).toThrow();
    expect(() => endBet(g, "b1", "2027-01-12", "worked", "ok")).toThrow(/numbers/);
    g = endBet(g, "b1", "2027-01-12", "worked", "212 clicks, 9 signups");
    expect(g.bets[0]).toMatchObject({ status: "done", result: "worked", endedOn: "2027-01-12" });
    expect(() => endBet(g, "b1", "2027-01-13", "failed", "later thoughts here")).toThrow(/already/);
    expect(() => startBet(g, "nope", "2027-01-05")).toThrow(/no bet/);
  });

  it("says what to do: plan, start, close, wait, and what next once reached", () => {
    let g = make();
    expect(nextActions(g, "2027-01-01").map((a) => a.id)).toEqual(["plan-bets"]);
    g = addBet(g, {
      title: "A 15 s film on X and LinkedIn",
      why: "numbers get replies",
      metric: "clicks",
    }).goal;
    expect(nextActions(g, "2027-01-01").map((a) => a.id)).toEqual(["start-bet"]);
    g = startBet(g, "b1", "2027-01-01");
    expect(nextActions(g, "2027-01-02").map((a) => a.id)).toEqual(["wait"]);
    expect(nextActions(g, "2027-01-09").map((a) => a.id)).toEqual([
      "update-count",
      "close-b1",
      "plan-bets",
    ]); // a week in, no count, behind: plan more bets too
    const done = recordCount(g, 100, "2027-02-01");
    expect(nextActions(done, "2027-02-01").map((a) => a.id)).toEqual(["set-next-goal"]);
  });

  it("round trips through a file and is found from a folder below", async () => {
    const g = make();
    await writeGoal(join(work, GOAL_FILE), g);
    const deep = join(work, "a", "b");
    await mkdir(deep, { recursive: true });
    expect(findGoalFile(deep)).toBe(join(work, GOAL_FILE));
    expect(await readGoal(join(work, GOAL_FILE))).toEqual(g);
    await expect(readGoal(join(work, "nope.json"))).rejects.toThrow(/goal init/);
  });
});
