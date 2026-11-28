import * as color from "./color.js";
import * as easing from "./easing.js";
import * as interpolation from "./interpolate.js";
import * as random from "./random.js";
import * as text from "./text.js";
import * as timeline from "./timeline.js";

/** Browser entry. Exposes everything compositions need on one global: `MA`. */
const MA = {
  ...timeline,
  ...easing,
  ...random,
  ...text,
  ...color,
  ...interpolation,
};

(globalThis as unknown as { MA: typeof MA }).MA = MA;
