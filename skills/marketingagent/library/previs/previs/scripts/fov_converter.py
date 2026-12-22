#!/usr/bin/env python3
"""Focal length <-> field of view <-> sensor, crop factors and equivalent lenses.

    python fov_converter.py --focal 50 --sensor 36          # FOV in degrees
    python fov_converter.py --fov 60 --sensor 36            # focal for a given FOV
    python fov_converter.py --focal 24 --from-sensor 23.5 --to-sensor 36   # equivalent focal
    python fov_converter.py --selftest
"""
import argparse
import math
import sys

SENSORS = {"full-frame": 36.0, "super35": 24.89, "aps-c": 23.5, "mft": 17.3, "blender-default": 36.0,
           "1-inch": 13.2, "phone-main": 9.8}


def fov(focal_mm, sensor_mm=36.0):
    return math.degrees(2 * math.atan(sensor_mm / (2 * focal_mm)))


def focal_for_fov(fov_deg, sensor_mm=36.0):
    return sensor_mm / (2 * math.tan(math.radians(fov_deg) / 2))


def equivalent_focal(focal_mm, from_sensor, to_sensor=36.0):
    return focal_mm * to_sensor / from_sensor


def vertical_fov(focal_mm, sensor_w, aspect_w, aspect_h):
    """Vertical FOV when the sensor width maps to the image width (Blender sensor fit 'Horizontal')."""
    return fov(focal_mm, sensor_w * aspect_h / aspect_w)


def selftest():
    assert abs(fov(50) - 39.5978) < 1e-3
    assert abs(focal_for_fov(fov(35)) - 35) < 1e-9
    assert abs(equivalent_focal(24, 24, 36) - 36) < 1e-9
    v = vertical_fov(50, 36, 16, 9)
    assert abs(v - fov(50, 20.25)) < 1e-9
    print(f"selftest ok: 50 mm on 36 mm = {fov(50):.1f} deg H; 16:9 vertical {v:.1f} deg; equivalents exact")


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--focal", type=float)
    ap.add_argument("--fov", type=float)
    ap.add_argument("--sensor", default="36", help=f"mm or one of {sorted(SENSORS)}")
    ap.add_argument("--from-sensor", type=float)
    ap.add_argument("--to-sensor", type=float, default=36.0)
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        return selftest()
    s = SENSORS.get(a.sensor) or float(a.sensor)
    if a.focal and a.from_sensor:
        print(f"{a.focal:g} mm on {a.from_sensor:g} mm ≈ {equivalent_focal(a.focal, a.from_sensor, a.to_sensor):.1f} mm on {a.to_sensor:g} mm")
    elif a.focal:
        print(f"{a.focal:g} mm on {s:g} mm sensor: horizontal FOV {fov(a.focal, s):.2f} deg")
    elif a.fov:
        print(f"{a.fov:g} deg on {s:g} mm sensor needs {focal_for_fov(a.fov, s):.2f} mm")
    else:
        for f in (14, 18, 24, 28, 35, 50, 85, 100, 135, 200):
            print(f"{f:>4} mm  {fov(f, s):6.1f} deg")


if __name__ == "__main__":
    sys.exit(main())
