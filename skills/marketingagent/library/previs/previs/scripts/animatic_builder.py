#!/usr/bin/env python3
"""Build a sequencer animatic from still images and durations (seconds).

In Blender:  ns = {}; exec(open(PATH).read(), ns)
             ns["build_animatic"]([("boards/s010.png", 3.0), ("boards/s020.png", 2.5)], channel=2)
Optional audio: build_animatic(items, audio="temp_music.wav")
Check: python animatic_builder.py --selftest
"""
import os
import sys

try:
    import bpy
except ImportError:
    bpy = None


def layout(items, fps, start=1):
    """[(path, seconds)] -> [(path, frame_start, frames)]"""
    out, f = [], start
    for path, secs in items:
        n = max(1, round(secs * fps))
        out.append((path, f, n))
        f += n
    return out


def _set_duration(strip, frames):
    if hasattr(strip, "duration"):
        try:
            strip.duration = frames
            return
        except (AttributeError, TypeError):
            pass
    strip.frame_final_duration = frames


def build_animatic(items, channel=2, start=1, audio=None):
    if bpy is None:
        raise RuntimeError("run inside Blender")
    sc = bpy.context.scene
    fps = sc.render.fps / sc.render.fps_base
    se = sc.sequence_editor or sc.sequence_editor_create()
    strips = se.strips if hasattr(se, "strips") else se.sequences
    made = []
    plan = layout(items, fps, start)
    for path, f, n in plan:
        s = strips.new_image(name=os.path.basename(path), filepath=path, channel=channel, frame_start=f)
        _set_duration(s, n)
        made.append(s.name)
    end = plan[-1][1] + plan[-1][2] - 1
    if audio:
        strips.new_sound(name="temp_audio", filepath=audio, channel=channel + 1, frame_start=start)
    sc.frame_start, sc.frame_end = start, end
    return {"strips": made, "frames": end - start + 1, "seconds": round((end - start + 1) / fps, 2)}


def selftest():
    lay = layout([("a.png", 3), ("b.png", 2.5)], fps=24)
    assert lay == [("a.png", 1, 72), ("b.png", 73, 60)], lay
    if bpy is None:
        print("selftest ok (pure checks; Blender checks skipped)")
        return
    import tempfile
    import warnings
    warnings.simplefilter("ignore", DeprecationWarning)
    bpy.ops.wm.read_factory_settings(use_empty=False)
    sc = bpy.context.scene
    sc.render.fps, sc.render.fps_base = 24, 1
    d = tempfile.mkdtemp()
    paths = []
    for n in ("s010", "s020"):
        img = bpy.data.images.new(n, 16, 9)
        img.filepath_raw = os.path.join(d, n + ".png")
        img.file_format = "PNG"
        img.save()
        paths.append(img.filepath_raw)
    r = build_animatic([(paths[0], 3), (paths[1], 2.5)])
    assert r["frames"] == 132 and sc.frame_end == 132, r
    print("selftest ok: 2 boards, 132 frames (5.5 s) on the timeline — blender ok")


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        selftest()
