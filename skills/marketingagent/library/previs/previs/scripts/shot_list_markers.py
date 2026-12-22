#!/usr/bin/env python3
"""Shot list CSV -> timeline markers (bound to cameras when names match) + runtime report.

CSV columns: shot,seconds[,camera,lens_mm,move,description]
In Blender:  ns = {}; exec(open(PATH).read(), ns); ns["apply_shot_list"](r"C:/proj/shots.csv")
CLI:         python shot_list_markers.py shots.csv --fps 24      (prints the cut list)
Check:       python shot_list_markers.py --selftest
"""
import argparse
import csv
import io
import sys

try:
    import bpy
except ImportError:
    bpy = None


def parse(text):
    rows = list(csv.DictReader(io.StringIO(text)))
    for r in rows:
        r["seconds"] = float(r["seconds"])
        if r["seconds"] <= 0:
            raise ValueError(f"{r['shot']}: duration must be positive")
    return rows


def cut_list(rows, fps=24, start=1):
    out, f = [], start
    for r in rows:
        n = round(r["seconds"] * fps)
        out.append({**r, "frame_in": f, "frame_out": f + n - 1, "frames": n})
        f += n
    return out, f - start


def apply_shot_list(path_or_text, fps=None, start=1):
    if bpy is None:
        raise RuntimeError("run inside Blender")
    sc = bpy.context.scene
    fps = fps or round(sc.render.fps / sc.render.fps_base, 3)
    text = path_or_text if "\n" in path_or_text else open(path_or_text, encoding="utf-8").read()
    cuts, total = cut_list(parse(text), fps, start)
    bound = 0
    for c in cuts:
        m = sc.timeline_markers.get(c["shot"]) or sc.timeline_markers.new(c["shot"], frame=c["frame_in"])
        m.frame = c["frame_in"]
        cam = sc.objects.get(c.get("camera") or "")
        if cam and cam.type == "CAMERA":
            m.camera = cam
            bound += 1
    sc.frame_start, sc.frame_end = start, start + total - 1
    return {"shots": len(cuts), "frames": total, "seconds": round(total / fps, 2), "cameras_bound": bound}


SAMPLE = "shot,seconds,camera\nS010,3,CAM_A\nS020,2.5,CAM_B\nS030,4,\n"


def selftest():
    cuts, total = cut_list(parse(SAMPLE), fps=24)
    assert [c["frame_in"] for c in cuts] == [1, 73, 133] and total == 228, (cuts, total)
    if bpy is None:
        print("selftest ok (pure checks; Blender checks skipped)")
        return
    bpy.ops.wm.read_factory_settings(use_empty=False)
    sc = bpy.context.scene
    sc.render.fps, sc.render.fps_base = 24, 1
    for n in ("CAM_A", "CAM_B"):
        o = bpy.data.objects.new(n, bpy.data.cameras.new(n))
        sc.collection.objects.link(o)
    r = apply_shot_list(SAMPLE)
    assert r["cameras_bound"] == 2 and sc.frame_end == 228 and len(sc.timeline_markers) == 3, r
    print("selftest ok: 3 shots, 228 frames at 24 fps, 2 cameras bound — blender ok")


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("csv", nargs="?")
    ap.add_argument("--fps", type=float, default=24)
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else None)
    if a.selftest:
        return selftest()
    if a.csv:
        cuts, total = cut_list(parse(open(a.csv, encoding="utf-8").read()), a.fps)
        for c in cuts:
            print(f"{c['shot']:<8}{c['frame_in']:>6}-{c['frame_out']:<6}{c['seconds']:>6.2f}s")
        print(f"Total {total} frames = {total / a.fps:.2f} s")


if __name__ == "__main__":
    main()
