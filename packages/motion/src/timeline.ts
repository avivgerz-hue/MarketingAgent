import { type EaseFn, type EaseName, easeNameOf, resolveEase } from "./easing.js";
import { formatNumber, type NumberFormat } from "./format.js";
import { interpolate, type Value } from "./interpolate.js";
import { type StaggerSpec, staggerDelays } from "./stagger.js";

export type Props = Record<string, Value>;

export interface TweenOptions {
  /** Absolute start time in seconds, from the start of the composition. */
  at: number;
  duration: number;
  ease?: EaseName | EaseFn | undefined;
  /** Delay between successive targets, in seconds. */
  stagger?: StaggerSpec | undefined;
}

export interface TimelineOptions {
  /** Length of the composition in seconds. */
  duration: number;
  /** Resolves a CSS selector to elements. Defaults to document.querySelectorAll. */
  resolve?: ((selector: string) => unknown[]) | undefined;
  /**
   * Shifts the clock: the timeline shows the moment `offset + t` of its tweens at time t.
   * This is how one scene renders any slice of itself, for example just the tail that
   * overlaps a transition, with every animation exactly where it would be in the full scene.
   */
  offset?: number | undefined;
  /** Reads the value a property has before any animation. Defaults to computed style. */
  readInitial?: ((target: unknown, property: string) => Value | undefined) | undefined;
}

interface Segment {
  start: number;
  end: number;
  from: Value;
  to: Value;
  ease: EaseFn;
  /** The name the author gave the ease, or "custom" for a function. For inspection only. */
  easeName: string;
}

/** What a timeline knows about one animated property of one target, for tools that inspect motion. */
export interface TrackDescription {
  target: unknown;
  property: string;
  initial: Value | undefined;
  segments: { start: number; end: number; from: Value; to: Value; ease: string }[];
  /** The value the property holds at a time on the timeline's own clock (no offset). */
  at(time: number): Value | undefined;
}

interface Track {
  target: unknown;
  property: string;
  initial: Value | undefined;
  segments: Segment[];
}

interface StyleLike {
  setProperty(name: string, value: string): void;
  getPropertyValue(name: string): string;
}

interface Styled {
  style: StyleLike;
}

/**
 * A transform an effect adds to an element on top of its tweens. `pre` goes before the tweened
 * transform (so it moves the element in canvas space, like an arc or an idle drift) and `post`
 * after it (so it deforms the element in its own space, like squash and stretch).
 */
export interface TransformPart {
  pre?: string | undefined;
  post?: string | undefined;
}
export type TransformEffect = (time: number) => TransformPart | undefined;

/** Transform shorthands collected per element and written as one transform. */
const TRANSFORM_DEFAULTS: Record<string, number> = {
  x: 0,
  y: 0,
  xPercent: 0,
  yPercent: 0,
  rotate: 0,
  rotateX: 0,
  rotateY: 0,
  skewX: 0,
  skewY: 0,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
};

/** Numeric CSS properties that take no unit. */
const UNITLESS = new Set([
  "opacity",
  "zIndex",
  "fontWeight",
  "lineHeight",
  "flexGrow",
  "flexShrink",
  "order",
]);

const isStyled = (target: unknown): target is Styled =>
  typeof target === "object" &&
  target !== null &&
  typeof (target as Partial<Styled>).style?.setProperty === "function";

const kebab = (name: string) =>
  name.startsWith("--") ? name : name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function defaultResolve(selector: string): unknown[] {
  if (typeof document === "undefined") {
    throw new Error(`Cannot resolve "${selector}": there is no document here.`);
  }
  return Array.from(document.querySelectorAll(selector));
}

function defaultReadInitial(target: unknown, property: string): Value | undefined {
  if (isStyled(target)) {
    const name = kebab(property);
    const inline = target.style.getPropertyValue(name);
    const raw =
      inline ||
      (typeof getComputedStyle === "function"
        ? getComputedStyle(target as unknown as Element).getPropertyValue(name)
        : "");
    if (raw === "") return undefined;
    return /^-?\d*\.?\d+$/.test(raw) ? Number(raw) : raw;
  }
  const value = (target as Record<string, unknown>)[property];
  return typeof value === "number" || typeof value === "string" ? value : undefined;
}

function toCss(property: string, value: Value): string {
  if (typeof value === "string") return value;
  // A custom property holding a plain number (a progress, a share) is a number, not a length.
  return UNITLESS.has(property) || property.startsWith("--") ? String(value) : `${value}px`;
}

/**
 * The open shutter of a motion blur pass. The capture runs at `fps` times a few frames per output
 * frame, and only the ones taken while the shutter is open are wanted: `ratio` squeezes them into
 * that part of each frame, so nothing is rendered just to be thrown away.
 */
export interface Shutter {
  fps: number;
  /** Share of each output frame the shutter is open, over 0 and at most 1. */
  ratio: number;
}

/** The film time for a time on the capture clock. */
export function shutterTime(time: number, { fps, ratio }: Shutter): number {
  // The capture clock is rounded to microseconds: a frame's first instant must not fall short.
  const start = Math.floor(time * fps + 1e-3) / fps;
  return start + Math.max(0, time - start) * ratio;
}

/**
 * A deterministic, seekable timeline. Every value is computed from absolute time, with
 * no memory of earlier frames, so seeking backwards or jumping to any frame is exact.
 *
 * The public surface (time, totalTime, seek, progress, duration, play, pause, paused,
 * getChildren) matches what the HyperFrames runtime expects of a registered timeline.
 */
export class Timeline {
  private readonly total: number;
  private readonly tracks = new Map<string, Track>();
  private readonly trackOrder: Track[] = [];
  private readonly targetIds = new WeakMap<object, number>();
  private nextTargetId = 1;
  private current = 0;
  private readonly offsetSec: number;
  private readonly appliers: ((time: number) => void)[] = [];
  private readonly effects = new Map<Styled, TransformEffect[]>();
  private readonly effectOrder: Styled[] = [];
  private readonly resolveSelector: (selector: string) => unknown[];
  private readonly readInitial: (target: unknown, property: string) => Value | undefined;

  constructor(options: TimelineOptions) {
    if (!(options.duration > 0)) throw new RangeError("Timeline duration must be greater than 0");
    this.total = options.duration;
    this.offsetSec = options.offset ?? 0;
    this.resolveSelector = options.resolve ?? defaultResolve;
    this.readInitial = options.readInitial ?? defaultReadInitial;
  }

  /** Animates from explicit start values to end values. */
  fromTo(targets: unknown, from: Props, to: Props, options: TweenOptions): this {
    return this.tween(targets, from, to, options);
  }

  /** Animates to end values, starting from whatever the property holds at that moment. */
  to(targets: unknown, to: Props, options: TweenOptions): this {
    return this.tween(targets, undefined, to, options);
  }

  /** Sets values at an instant. */
  set(targets: unknown, props: Props, at: number): this {
    for (const target of this.resolveTargets(targets)) {
      for (const [property, value] of Object.entries(props)) {
        // Before the instant the property holds whatever it held before, if that is known.
        const before = this.tryValueBefore(target, property, at) ?? value;
        this.addSegment(target, property, {
          start: at,
          end: at,
          from: before,
          to: value,
          ease: resolveEase("drift"),
          easeName: "drift",
        });
      }
    }
    return this;
  }

  /**
   * Animates a number and writes it, formatted, as the text of an element. The text is a pure
   * function of time like everything else.
   */
  counter(
    target: { textContent: string | null },
    options: TweenOptions & { from: number; to: number; format?: NumberFormat | undefined },
  ): this {
    const state = { value: options.from };
    this.fromTo(state, { value: options.from }, { value: options.to }, options);
    this.addApplier(() => {
      target.textContent = formatNumber(state.value, options.format);
    });
    return this;
  }

  /**
   * Registers a function that runs after every seek, once all tweens have been applied. It must
   * be a pure function of the animated state it reads, never of anything else.
   */
  addApplier(apply: (time: number) => void): this {
    this.appliers.push(apply);
    return this;
  }

  /**
   * Adds a pure function of time that contributes to an element's transform. This is how motion
   * that is derived from other motion (an arc, a squash, an idle drift) is added without being a
   * tween of its own, so it never conflicts with the tweens on the same element.
   */
  addEffect(targets: unknown, effect: TransformEffect): this {
    for (const target of this.resolveTargets(targets)) {
      if (!isStyled(target)) continue;
      let list = this.effects.get(target);
      if (!list) {
        list = [];
        this.effects.set(target, list);
        this.effectOrder.push(target);
      }
      list.push(effect);
    }
    return this;
  }

  /** The value a property has before any animation (a color from the page's own styles, for instance). */
  initialOf(target: unknown, property: string): Value | undefined {
    return this.initialValue(target, property);
  }

  /** The value a property holds at a time on the timeline's own clock, or undefined if it is not animated. */
  sample(target: unknown, property: string, time: number): Value | undefined {
    const track = this.findTrack(target, property);
    return track ? this.valueAt(track, time) : undefined;
  }

  private tween(targets: unknown, from: Props | undefined, to: Props, options: TweenOptions): this {
    if (!(options.duration > 0)) throw new RangeError("Tween duration must be greater than 0");
    const ease = resolveEase(options.ease);
    const easeName =
      typeof options.ease === "string"
        ? options.ease
        : options.ease
          ? (easeNameOf(options.ease) ?? "custom")
          : "standard";
    const resolved = this.resolveTargets(targets);
    const delays = staggerDelays(resolved.length, options.stagger);

    resolved.forEach((target, index) => {
      const start = options.at + (delays[index] ?? 0);
      for (const [property, endValue] of Object.entries(to)) {
        const startValue = from?.[property] ?? this.valueBefore(target, property, start);
        this.addSegment(target, property, {
          start,
          end: start + options.duration,
          from: startValue,
          to: endValue,
          ease,
          easeName,
        });
      }
    });
    return this;
  }

  /** The value a property will hold just before `time`, used as the implicit start of `to`. */
  private valueBefore(target: unknown, property: string, time: number): Value {
    const value = this.tryValueBefore(target, property, time);
    if (value === undefined) {
      throw new Error(
        `Cannot animate "${property}" to a value: it has no starting value. Use fromTo and give both ends.`,
      );
    }
    return value;
  }

  private tryValueBefore(target: unknown, property: string, time: number): Value | undefined {
    const track = this.findTrack(target, property);
    if (track) {
      const prior = [...track.segments].reverse().find((segment) => segment.end <= time);
      if (prior) return prior.to;
      const first = track.segments[0];
      if (first) return first.from;
    }
    return this.initialValue(target, property);
  }

  private initialValue(target: unknown, property: string): Value | undefined {
    // Transform shorthands only mean something on elements. A plain object with an `x`
    // property (a canvas sprite, say) keeps its own value.
    const transformDefault = TRANSFORM_DEFAULTS[property];
    if (transformDefault !== undefined && isStyled(target)) return transformDefault;
    return this.readInitial(target, property);
  }

  private addSegment(target: unknown, property: string, segment: Segment): void {
    const key = this.trackKey(target, property);
    let track = this.tracks.get(key);
    if (!track) {
      track = { target, property, initial: this.initialValue(target, property), segments: [] };
      this.tracks.set(key, track);
      this.trackOrder.push(track);
    }
    for (const existing of track.segments) {
      // A tolerance of a nanosecond keeps a tween that starts where another ends from counting
      // as overlapping because of floating point error (0.6 + 1.4 versus 2.8 - 0.8).
      const overlaps = segment.start < existing.end - 1e-9 && segment.end > existing.start + 1e-9;
      if (overlaps && existing.end > existing.start) {
        throw new Error(
          `Two tweens animate "${property}" on the same element at the same time ` +
            `(${existing.start}s to ${existing.end}s and ${segment.start}s to ${segment.end}s). ` +
            "Split them so they do not overlap.",
        );
      }
    }
    track.segments.push(segment);
    track.segments.sort((a, b) => a.start - b.start || a.end - b.end);
  }

  private findTrack(target: unknown, property: string): Track | undefined {
    return this.tracks.get(this.trackKey(target, property));
  }

  private trackKey(target: unknown, property: string): string {
    if (typeof target !== "object" || target === null) {
      throw new TypeError("Animation targets must be objects or elements");
    }
    let id = this.targetIds.get(target);
    if (id === undefined) {
      id = this.nextTargetId;
      this.nextTargetId += 1;
      this.targetIds.set(target, id);
    }
    return `${id}:${property}`;
  }

  /** Resolves a selector, element, list or object to the list of things it would animate. */
  targets(targets: unknown): unknown[] {
    return this.resolveTargets(targets);
  }

  private resolveTargets(targets: unknown): unknown[] {
    if (typeof targets === "string") return this.resolveSelector(targets);
    if (Array.isArray(targets)) return targets.flatMap((t) => this.resolveTargets(t));
    if (
      typeof targets === "object" &&
      targets !== null &&
      !isStyled(targets) &&
      typeof (targets as { length?: unknown }).length === "number" &&
      typeof (targets as { item?: unknown }).item === "function"
    ) {
      return Array.from(targets as ArrayLike<unknown>);
    }
    if (typeof targets === "object" && targets !== null) return [targets];
    throw new TypeError("Animation target must be a selector, element, list, or object");
  }

  // ---- evaluation -------------------------------------------------------------------

  private valueAt(track: Track, time: number): Value | undefined {
    const { segments } = track;
    if (segments.length === 0) return track.initial;
    let active: Segment | undefined;
    for (const segment of segments) {
      if (segment.start <= time) active = segment;
      else break;
    }
    if (!active) return (segments[0] as Segment).from;
    if (time >= active.end) return active.to;
    const progress = (time - active.start) / (active.end - active.start);
    return interpolate(active.from, active.to, active.ease(progress));
  }

  private apply(time: number): void {
    const transforms = new Map<Styled, Record<string, number>>();

    for (const track of this.trackOrder) {
      const value = this.valueAt(track, time);
      if (value === undefined) continue;
      const { target, property } = track;

      if (isStyled(target) && property === "draw") {
        // Path drawing. Elements carry pathLength="1", so 0 to 1 is the whole stroke.
        const drawn = Math.min(1, Math.max(0, Number(value)));
        target.style.setProperty("stroke-dasharray", "1 1");
        target.style.setProperty("stroke-dashoffset", String(Number((1 - drawn).toFixed(5))));
        target.style.setProperty("visibility", drawn <= 0 ? "hidden" : "visible");
      } else if (isStyled(target) && property in TRANSFORM_DEFAULTS) {
        const entry = transforms.get(target) ?? {};
        entry[property] = Number(value);
        transforms.set(target, entry);
      } else if (isStyled(target)) {
        target.style.setProperty(kebab(property), toCss(property, value));
      } else {
        (target as Record<string, unknown>)[property] = value;
      }
    }

    for (const target of this.effectOrder) if (!transforms.has(target)) transforms.set(target, {});
    for (const [target, values] of transforms) {
      let base = composeTransform(values);
      const effects = this.effects.get(target);
      if (effects) {
        let pre = "";
        let post = "";
        for (const effect of effects) {
          const part = effect(time);
          if (part?.pre) pre += `${part.pre} `;
          if (part?.post) post += ` ${part.post}`;
        }
        if (pre || post) base = `${pre}${base === "none" ? "" : base}${post}`.trim() || "none";
      }
      target.style.setProperty("transform", base);
    }
    for (const apply of this.appliers) apply(time);
  }

  /** Every animated property of every target, with its keyframe segments. Does not move the clock. */
  describe(): TrackDescription[] {
    return this.trackOrder.map((track) => ({
      target: track.target,
      property: track.property,
      initial: track.initial,
      segments: track.segments.map((s) => ({
        start: s.start,
        end: s.end,
        from: s.from,
        to: s.to,
        ease: s.easeName,
      })),
      at: (time: number) => this.valueAt(track, time),
    }));
  }

  /** The shift between the timeline's clock and the time its tweens are written in. */
  offset(): number {
    return this.offsetSec;
  }

  // ---- GSAP shaped adapter used by the HyperFrames runtime ---------------------------

  duration(): number {
    return this.total;
  }

  totalDuration(): number {
    return this.total;
  }

  time(): number;
  time(value: number): this;
  time(value?: number): number | this {
    if (value === undefined) return this.current;
    this.current = Math.min(this.total, Math.max(0, value));
    const shutter = (globalThis as { __maShutter?: Shutter }).__maShutter;
    this.apply((shutter ? shutterTime(this.current, shutter) : this.current) + this.offsetSec);
    return this;
  }

  totalTime(): number;
  totalTime(value: number): this;
  totalTime(value?: number): number | this {
    return value === undefined ? this.current : this.time(value);
  }

  seek(value: number): this {
    return this.time(value);
  }

  progress(): number;
  progress(value: number): this;
  progress(value?: number): number | this {
    return value === undefined ? this.current / this.total : this.time(value * this.total);
  }

  play(): this {
    return this;
  }

  pause(): this {
    return this;
  }

  paused(): boolean {
    return true;
  }

  isActive(): boolean {
    return false;
  }

  timeScale(): number {
    return 1;
  }

  /** Time on the root clock for a time on this timeline. There is no parent, so they are equal. */
  globalTime(localTime: number): number {
    return localTime;
  }

  getChildren(): unknown[] {
    return [];
  }

  kill(): this {
    return this;
  }
}

function composeTransform(values: Record<string, number>): string {
  const get = (name: string) => values[name] ?? (TRANSFORM_DEFAULTS[name] as number);
  const parts: string[] = [];
  if (get("rotateX") !== 0 || get("rotateY") !== 0) {
    parts.push(`perspective(1800px) rotateX(${get("rotateX")}deg) rotateY(${get("rotateY")}deg)`);
  }
  const x = get("x");
  const y = get("y");
  if (x !== 0 || y !== 0) parts.push(`translate(${x}px, ${y}px)`);
  const xp = get("xPercent");
  const yp = get("yPercent");
  if (xp !== 0 || yp !== 0) parts.push(`translate(${xp}%, ${yp}%)`);
  if (get("rotate") !== 0) parts.push(`rotate(${get("rotate")}deg)`);
  if (get("skewX") !== 0) parts.push(`skewX(${get("skewX")}deg)`);
  if (get("skewY") !== 0) parts.push(`skewY(${get("skewY")}deg)`);
  const s = get("scale");
  const sx = get("scaleX");
  const sy = get("scaleY");
  if (s !== 1) parts.push(`scale(${s})`);
  if (sx !== 1 || sy !== 1) parts.push(`scale(${sx}, ${sy})`);
  return parts.length > 0 ? parts.join(" ") : "none";
}

/** Registers a timeline where the HyperFrames runtime looks for it. */
export function registerTimeline(id: string, timeline: Timeline): Timeline {
  const host = globalThis as unknown as { __timelines?: Record<string, unknown> };
  host.__timelines = host.__timelines ?? {};
  host.__timelines[id] = timeline;
  timeline.time(0);
  return timeline;
}
