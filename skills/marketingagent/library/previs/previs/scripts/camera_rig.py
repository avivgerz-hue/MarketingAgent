#!/usr/bin/env python3
"""Camera rigs with eased keys: orbit, dolly (push-in/pull-out), crane, truck.

In Blender:  ns = {}; exec(open(PATH).read(), ns)
  ns["camera_rig"]("orbit", target="Car", radius=6, height=1.2, lens=85, start=1, frames=240, degrees=360)
  ns["camera_rig"]("dolly", target="Car", start_dist=10, end_dist=5, height=1.0, lens=50, frames=120)
  ns["camera_rig"]("crane", target="Tower", start_height=1.5, end_height=25, distance=30, lens=24, frames=180)
Each rig gets its own collection "RIG_<type>" with a target empty the camera tracks.
Orbits for loops use linear interpolation; other moves ease in and out.
Check: python camera_rig.py --selftest
"""
import math
import sys

try:
    import bpy
    from mathutils import Vector
except ImportError:
    bpy = None


def ease_in_out(t):
    """Smoothstep 0..1 (cubic Hermite)."""
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def orbit_point(radius, height, angle_deg):
    a = math.radians(angle_deg)
    return (radius * math.sin(a), -radius * math.cos(a), height)


def _fcurves(idblock):
    ad = idblock.animation_data
    act = ad.action if ad else None
    if act is None:
        return []
    if hasattr(act, "fcurves"):                       # Blender < 4.4/5.0 layout
        return list(act.fcurves)
    out = []
    for layer in act.layers:
        for strip in layer.strips:
            cb = strip.channelbag(ad.action_slot)
            if cb:
                out.extend(cb.fcurves)
    return out


def _set_interp(idblock, interp):
    for fc in _fcurves(idblock):
        for kp in fc.keyframe_points:
            kp.interpolation = interp


def camera_rig(kind, target=None, lens=50.0, start=1, frames=120, **kw):
    if bpy is None:
        raise RuntimeError("run inside Blender")
    bpy.context.view_layer.update()
    sc = bpy.context.scene
    tobj = sc.objects.get(target) if isinstance(target, str) else target
    tpos = Vector(tobj.matrix_world.translation) if tobj else Vector((0, 0, 0))
    col = bpy.data.collections.new(f"RIG_{kind}")
    sc.collection.children.link(col)
    tgt = bpy.data.objects.new(f"RIG_{kind}_target", None)
    col.objects.link(tgt)
    tgt.location = tpos + Vector((0, 0, kw.get("target_height", 0.0)))
    cd = bpy.data.cameras.new(f"CAM_{kind}")
    cd.lens = lens
    cam = bpy.data.objects.new(f"CAM_{kind}", cd)
    col.objects.link(cam)
    con = cam.constraints.new("TRACK_TO")
    con.target, con.track_axis, con.up_axis = tgt, "TRACK_NEGATIVE_Z", "UP_Y"
    end = start + frames
    if kind == "orbit":
        pivot = bpy.data.objects.new(f"RIG_{kind}_pivot", None)
        col.objects.link(pivot)
        pivot.location = tpos
        cam.parent = pivot
        cam.location = orbit_point(kw.get("radius", 6.0), kw.get("height", 1.5), 0)
        pivot.rotation_euler = (0, 0, 0)
        pivot.keyframe_insert("rotation_euler", index=2, frame=start)
        pivot.rotation_euler[2] = math.radians(kw.get("degrees", 360.0))
        pivot.keyframe_insert("rotation_euler", index=2, frame=end)
        _set_interp(pivot, "LINEAR")
    elif kind in ("dolly", "pushin", "pullout"):
        h = kw.get("height", 1.5)
        d0, d1 = kw.get("start_dist", 10.0), kw.get("end_dist", 5.0)
        ang = math.radians(kw.get("angle", 0.0))
        dirv = Vector((math.sin(ang), -math.cos(ang), 0))
        for f, d in ((start, d0), (end, d1)):
            cam.location = tpos + dirv * d + Vector((0, 0, h))
            cam.keyframe_insert("location", frame=f)
        _set_interp(cam, "BEZIER")
    elif kind == "crane":
        dist = kw.get("distance", 20.0)
        for f, hgt in ((start, kw.get("start_height", 1.5)), (end, kw.get("end_height", 15.0))):
            cam.location = tpos + Vector((0, -dist, hgt))
            cam.keyframe_insert("location", frame=f)
        _set_interp(cam, "BEZIER")
    elif kind == "truck":
        dist, h, span = kw.get("distance", 6.0), kw.get("height", 1.2), kw.get("span", 10.0)
        for f, x in ((start, -span / 2), (end, span / 2)):
            cam.location = tpos + Vector((x, -dist, h))
            cam.keyframe_insert("location", frame=f)
        _set_interp(cam, "BEZIER")
    else:
        raise ValueError("kind must be orbit, dolly, crane or truck")
    if kw.get("set_active", True):
        sc.camera = cam
    return {"camera": cam.name, "collection": col.name, "frames": [start, end], "lens": lens}


def selftest():
    assert ease_in_out(0) == 0 and ease_in_out(1) == 1 and ease_in_out(0.5) == 0.5
    x, y, z = orbit_point(5, 1, 90)
    assert abs(x - 5) < 1e-9 and abs(y) < 1e-9 and z == 1
    if bpy is None:
        print("selftest ok (pure checks; Blender checks skipped)")
        return
    bpy.ops.wm.read_factory_settings(use_empty=False)
    sc = bpy.context.scene
    r = camera_rig("orbit", target="Cube", radius=5, height=1, lens=85, start=1, frames=100)
    pivot = bpy.data.objects["RIG_orbit_pivot"]
    sc.frame_set(51)
    assert abs(math.degrees(pivot.rotation_euler[2]) - 180) < 0.5, pivot.rotation_euler[2]
    r2 = camera_rig("dolly", target="Cube", start_dist=10, end_dist=4, frames=100)
    cam = bpy.data.objects[r2["camera"]]
    sc.frame_set(26)
    early = (cam.location - Vector((0, 0, 1.5))).length
    assert early > 4 + (10 - 4) * 0.75, early        # eased: still slow near the start
    print("selftest ok: orbit linear (180 deg at midpoint), dolly eased in — blender ok")


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        selftest()
