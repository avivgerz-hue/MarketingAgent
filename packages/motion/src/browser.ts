import * as camera from "./camera.js";
import * as color from "./color.js";
import * as easing from "./easing.js";
import * as format from "./format.js";
import * as interpolation from "./interpolate.js";
import * as presets from "./presets.js";
import * as random from "./random.js";
import * as stagger from "./stagger.js";
import * as text from "./text.js";
import * as timeline from "./timeline.js";
import * as transitions from "./transitions.js";

/** Browser entry. Exposes everything compositions need on one global: `MA`. */
const MA = {
  ...timeline,
  ...easing,
  ...random,
  ...text,
  ...camera,
  ...color,
  ...format,
  ...presets,
  ...stagger,
  ...transitions,
  ...interpolation,
};

(globalThis as unknown as { MA: typeof MA }).MA = MA;
