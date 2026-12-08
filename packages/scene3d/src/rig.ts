import type { EnvironmentKind, Light3D } from "./spec.js";

/** The lights that go with each generated environment, written the way a gaffer would call them. */
export function lightRig(kind: EnvironmentKind): Light3D[] {
  switch (kind) {
    case "noir":
      return [
        { kind: "key", color: "#dfe8ff", intensity: 3.4, position: [-5, 5, 3], shadow: true },
        { kind: "rim", color: "#6ea8ff", intensity: 3.8, position: [5, 2, -5] },
        { kind: "fill", color: "#223044", intensity: 0.35, position: [3, 1, 6] },
      ];
    case "neon":
      return [
        { kind: "point", color: "#ff2d95", intensity: 2.6, position: [-4, 1.5, 3] },
        { kind: "point", color: "#2fe6ff", intensity: 2.6, position: [4, 1, 3] },
        { kind: "key", color: "#ffffff", intensity: 0.9, position: [0, 6, 5], shadow: true },
      ];
    case "sunset":
      return [
        { kind: "key", color: "#ff9a55", intensity: 3.2, position: [-6, 2.5, 3], shadow: true },
        { kind: "rim", color: "#8c78ff", intensity: 2.2, position: [5, 3, -4] },
        { kind: "fill", color: "#ffd7b0", intensity: 0.5, position: [3, 1, 6] },
      ];
    case "daylight":
      return [
        { kind: "key", color: "#fff6e8", intensity: 3, position: [-3, 8, 5], shadow: true },
        { kind: "fill", color: "#9ec2ff", intensity: 1.1, position: [4, 2, 5] },
      ];
    default:
      return [
        { kind: "key", color: "#fff1dd", intensity: 2.6, position: [-4, 6, 5], shadow: true },
        { kind: "rim", color: "#bcd2ff", intensity: 3, position: [5, 3, -4] },
        { kind: "fill", color: "#ffffff", intensity: 0.5, position: [3, 1, 6] },
      ];
  }
}
