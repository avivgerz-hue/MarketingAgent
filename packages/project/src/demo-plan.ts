import { expandVideo, planForLayer, resolveStyle } from "@marketingagent/scenes";
import { resolveTiming } from "@marketingagent/schema";
import type { Project } from "./project.js";

export interface DemoPlanStep {
  index: number;
  action: string;
  /** Film time, seconds, the cursor starts moving. */
  start: number;
  /** Film time the action lands (the click, the first typed character, the scroll start). */
  act: number;
  /** Film time the next step may begin. */
  end: number;
  zoom: number;
  label?: string;
}

export interface DemoPlanReport {
  scene: string;
  /** Film time the scene starts. */
  start: number;
  duration: number;
  maxZoom: number;
  steps: DemoPlanStep[];
  issues: { severity: "error" | "warning"; code: string; message: string; fix?: string }[];
}

interface DemoLayerProps {
  steps?: { label?: string }[];
}

/**
 * The plan of every demo scene in a project, in film time: when each action lands, so the
 * voice, the music cues and the captions can be written against real moments. Pure, no render.
 */
export function planDemos(project: Project, only?: string): DemoPlanReport[] {
  const fps = project.video.meta.fps;
  const { video } = expandVideo(project.video, project.readAsset);
  const timing = resolveTiming(video, fps);
  const { pack, overrides, mix } = project.video.style;
  const vector = resolveStyle(pack, overrides, mix).motion.vector;
  const reports: DemoPlanReport[] = [];
  for (const scene of video.scenes) {
    if (only && scene.id !== only) continue;
    const layer = scene.layers?.find((l) => l.component === "demo");
    if (!layer) continue;
    const props = layer.props as Parameters<typeof planForLayer>[0] & DemoLayerProps;
    const explicit = (props as { maxZoom?: number }).maxZoom;
    const plan = planForLayer(props, `${scene.id}/${layer.id}`, vector, explicit);
    const at = timing.scenes.find((s) => s.id === scene.id)?.start ?? 0;
    const r = (v: number) => Math.round((at + v) * 100) / 100;
    reports.push({
      scene: scene.id,
      start: Math.round(at * 100) / 100,
      duration: Math.round(plan.duration * 100) / 100,
      maxZoom: plan.limits.maxZoom,
      steps: plan.steps.map((s) => {
        const label = props.steps?.[s.index]?.label;
        return {
          index: s.index,
          action: s.action,
          start: r(s.start),
          act: r(s.act),
          end: r(s.end),
          zoom: Math.round(s.zoom * 100) / 100,
          ...(label ? { label } : {}),
        };
      }),
      issues: plan.issues,
    });
  }
  return reports;
}
