import { describe, expect, it } from "vitest";
import { type PlanAnimation, type PlanLayer, runScene } from "../src/index.js";

function el(attrs: Record<string, string> = {}) {
  const css = new Map<string, string>();
  return {
    css,
    attrs,
    textContent: "" as string | null,
    getAttribute: (n: string) => attrs[n] ?? null,
    style: {
      setProperty: (n: string, v: string) => void css.set(n, v),
      getPropertyValue: (n: string) => css.get(n) ?? "",
    },
  };
}

const anim = (over: Partial<PlanAnimation>): PlanAnimation => ({
  preset: "fade",
  at: 1,
  duration: 1,
  ease: "drift",
  unit: "items",
  ...over,
});

function run(units: ReturnType<typeof el>[], layerExtra: Partial<PlanLayer>) {
  const layer: PlanLayer = {
    id: "l",
    selector: "#l",
    size: { width: 800, height: 400 },
    units: { items: "#l [data-i]" },
    ...layerExtra,
  };
  return runScene(
    { duration: 6, offset: 0, layers: [layer] },
    { resolve: (s) => (s === "#l [data-i]" ? units : s === "#l" ? [el()] : []) },
  );
}

describe("units that arrive on their own cues", () => {
  it("a during animation with enter plays hidden to shown, only on the indexes asked for", () => {
    const a = el();
    const b = el();
    const tl = run([a, b], {
      during: [anim({ preset: "pop", only: [1], enter: true, at: 2 })],
    });
    tl.time(0);
    expect(b.css.get("transform")).toBe("scale(0)");
    expect(a.css.get("transform")).toBeUndefined();
    tl.time(3.2);
    expect(b.css.get("transform")).toBe("none");
  });

  it("fade starts from the opacity in scale and ends at to.opacity", () => {
    const a = el();
    const tl = run([a], {
      during: [
        anim({ preset: "fade", enter: true, scale: 0, to: { opacity: 1 }, at: 1, duration: 1 }),
      ],
    });
    tl.time(0);
    expect(a.css.get("opacity")).toBe("0");
    tl.time(2);
    expect(a.css.get("opacity")).toBe("1");
    const dim = el();
    const tl2 = run([dim], {
      in: anim({ preset: "fade", to: { opacity: 0.3 }, at: 0, duration: 1 }),
    });
    tl2.time(0);
    expect(dim.css.get("opacity")).toBe("0");
  });
});

describe("track and race", () => {
  it("track follows keyframes at constant speed, from the start of the animation", () => {
    const cursor = el({
      "data-kf": JSON.stringify([
        [0, 0, 0, 1, 1, 0],
        [2, 100, 50, 1, 1, 0],
      ]),
      "data-ease": "linear",
    });
    const tl = run([cursor], { in: anim({ preset: "track", at: 1, duration: 2 }) });
    tl.time(2);
    expect(cursor.css.get("transform")).toBe(
      "translate(50.00px, 25.00px) rotate(0.00deg) scale(1.0000)",
    );
    tl.time(0.5);
    expect(cursor.css.get("transform")).toBe(
      "translate(0.00px, 0.00px) rotate(0.00deg) scale(1.0000)",
    );
    tl.time(5);
    expect(cursor.css.get("transform")).toContain("translate(100.00px, 50.00px)");
  });

  it("race places each bar by rank, widens it and counts its value", () => {
    const root = {
      getAttribute: (n: string) =>
        n === "data-years"
          ? JSON.stringify([
              [0, "2020"],
              [2, "2021"],
            ])
          : null,
      querySelector: () => year,
    };
    const year = { textContent: "" as string | null };
    const bar = el();
    const value = { textContent: "" as string | null };
    const row = {
      ...el({
        "data-kf": JSON.stringify([
          [0, 0, 100, 10],
          [2, 80, 300, 50],
        ]),
        "data-dec": "0",
        "data-pre": "$",
        "data-suf": "",
      }),
      closest: () => root,
      querySelector: (s: string) => (s === "[data-bar]" ? bar : s === "[data-v]" ? value : null),
    };
    const tl = run([row as unknown as ReturnType<typeof el>], {
      in: anim({ preset: "race", at: 0, duration: 2 }),
    });
    tl.time(1);
    expect(row.css.get("transform")).toBe("translateY(40.00px)");
    expect(bar.css.get("width")).toBe("200.00px");
    expect(value.textContent).toBe("$30");
    tl.time(2);
    expect(year.textContent).toBe("2021");
  });
});

describe("logo reveals", () => {
  it("assemble flies pieces in from where the markup says and settles them", () => {
    const piece = el({ "data-fx": "120", "data-fy": "-40", "data-fr": "30", "data-fs": "0.5" });
    const tl = run([piece], { in: anim({ preset: "assemble", at: 0, duration: 1 }) });
    tl.time(0);
    expect(piece.css.get("transform")).toContain("translate(120px, -40px)");
    tl.time(2);
    expect(piece.css.get("transform")).toBe("none");
  });

  it("glitch is seeded, so the same seed flickers the same way", () => {
    const frames = (seed: number) => {
      const a = el();
      const tl = run([a], { in: anim({ preset: "glitch", at: 0, duration: 0.6, seed }) });
      const out: (string | undefined)[] = [];
      for (let t = 0; t <= 0.6; t += 0.05) {
        tl.time(t);
        out.push(a.css.get("clip-path"));
      }
      return out.join("|");
    };
    expect(frames(7)).toBe(frames(7));
    expect(frames(7)).not.toBe(frames(8));
  });
});
