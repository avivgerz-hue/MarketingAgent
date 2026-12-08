import { describe, expect, it } from "vitest";
import {
  BONES,
  blinkTimes,
  EXPRESSIONS,
  forwardKinematics,
  GESTURE_NAMES,
  GESTURES,
  gestureSeconds,
  LIMITS,
  limbLengths,
  type Performance,
  POSE_NAMES,
  POSES,
  poseAngles,
  solveRig,
  VISEMES,
} from "../src/index.js";

const base = (over: Partial<Performance> = {}): Performance => ({
  seed: 7,
  expression: "neutral",
  actions: [],
  visemes: [],
  idle: true,
  ...over,
});

describe("rig poses", () => {
  it("has at least twenty poses", () => {
    expect(POSE_NAMES.length).toBeGreaterThanOrEqual(20);
  });

  it("keeps every pose inside the joint limits", () => {
    for (const name of POSE_NAMES) {
      const angles = poseAngles(name);
      for (const bone of BONES) {
        const [lo, hi] = LIMITS[bone];
        expect(angles[bone], `${name}.${bone}`).toBeGreaterThanOrEqual(lo);
        expect(angles[bone], `${name}.${bone}`).toBeLessThanOrEqual(hi);
      }
    }
  });

  it("never changes a limb length, whatever the pose", () => {
    const rest = limbLengths(forwardKinematics(poseAngles("idle")));
    for (const name of POSE_NAMES) {
      const lengths = limbLengths(forwardKinematics(poseAngles(name)));
      for (const [limb, length] of Object.entries(lengths)) {
        expect(length, `${name}.${limb}`).toBeCloseTo(rest[limb] as number, 6);
      }
    }
  });

  it("keeps limb lengths through every frame of every gesture", () => {
    const rest = limbLengths(forwardKinematics(poseAngles("idle")));
    for (const name of GESTURE_NAMES) {
      const performance = base({ actions: [{ at: 0, gesture: name }] });
      for (let t = 0; t < gestureSeconds(name) + 0.5; t += 1 / 30) {
        const state = solveRig(performance, t);
        for (const bone of BONES) {
          const [lo, hi] = LIMITS[bone];
          expect(state.angles[bone], `${name} ${bone} at ${t}`).toBeGreaterThanOrEqual(lo - 1);
          expect(state.angles[bone], `${name} ${bone} at ${t}`).toBeLessThanOrEqual(hi + 1);
        }
        const lengths = limbLengths(forwardKinematics(state.angles));
        for (const [limb, length] of Object.entries(lengths)) {
          expect(length).toBeCloseTo(rest[limb] as number, 6);
        }
      }
    }
  });
});

describe("gestures", () => {
  it("has point, wave, shrug, facepalm, thumbs up and think", () => {
    for (const name of ["point", "wave", "shrug", "facepalm", "thumbs-up", "think"]) {
      expect(GESTURES[name], name).toBeDefined();
    }
  });

  it("only uses poses that exist", () => {
    for (const steps of Object.values(GESTURES)) {
      for (const step of steps) expect(POSES[step.pose]).toBeDefined();
    }
  });

  it("raises the pointing arm and returns to rest", () => {
    const performance = base({ actions: [{ at: 1, gesture: "point" }] });
    const before = solveRig(performance, 0.5).angles.armR;
    const during = solveRig(performance, 1.6).angles.armR;
    const after = solveRig(performance, 4).angles.armR;
    expect(during).toBeGreaterThan(before + 60);
    expect(after).toBeCloseTo(before, 0);
  });
});

describe("walk, blink and face", () => {
  it("walks to the target and swings the legs on the way", () => {
    const performance = base({ actions: [{ at: 0, walk: { to: 120, seconds: 2 } }] });
    expect(solveRig(performance, 2.5).x).toBeCloseTo(120, 5);
    const a = solveRig(performance, 0.4).angles.thighL;
    const b = solveRig(performance, 0.85).angles.thighL;
    expect(Math.abs(a - b)).toBeGreaterThan(8);
  });

  it("blinks on seeded times", () => {
    expect(blinkTimes(3, 30)).toEqual(blinkTimes(3, 30));
    expect(blinkTimes(3, 30)).not.toEqual(blinkTimes(4, 30));
    for (const [i, t] of blinkTimes(3, 30).entries()) {
      if (i > 0) expect(t - (blinkTimes(3, 30)[i - 1] as number)).toBeGreaterThan(2);
    }
  });

  it("closes the eyes in the middle of a blink", () => {
    const [first] = blinkTimes(5, 10);
    const performance = base({ seed: 5 });
    expect(solveRig(performance, (first as number) + 0.07, 10).face.blink).toBeGreaterThan(0.9);
    expect(solveRig(performance, (first as number) - 0.2, 10).face.blink).toBe(0);
  });

  it("is a pure function of time", () => {
    const performance = base({ actions: [{ at: 0, gesture: "wave" }] });
    expect(solveRig(performance, 0.77)).toEqual(solveRig(performance, 0.77));
  });

  it("changes expression and mouth shape", () => {
    expect(EXPRESSIONS.length).toBeGreaterThanOrEqual(6);
    const performance = base({
      actions: [{ at: 1, expression: "angry", reach: 0.1 }],
      visemes: [
        [0.5, "a"],
        [1.5, "mbp"],
      ],
    });
    expect(solveRig(performance, 0.2).face.browTilt).toBe(0);
    expect(solveRig(performance, 1.4).face.browTilt).toBeGreaterThan(15);
    expect(solveRig(performance, 0.2).viseme).toBe("rest");
    expect(solveRig(performance, 1.0).viseme).toBe("a");
    expect(solveRig(performance, 1.6).viseme).toBe("mbp");
    expect(VISEMES).toContain("mbp");
  });
});
