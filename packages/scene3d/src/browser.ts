import { draw } from "./render.js";

declare global {
  interface Window {
    MA3D: { draw: typeof draw; version: string };
  }
}

window.MA3D = { draw, version: "1" };
