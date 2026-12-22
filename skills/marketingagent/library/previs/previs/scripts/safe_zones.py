#!/usr/bin/env python3
"""Safe-zone rectangles (pixels) for social vertical video and broadcast title/action safe.

    python safe_zones.py --w 1080 --h 1920 --preset reels
    python safe_zones.py --w 1920 --h 1080 --preset broadcast
    python safe_zones.py --selftest
Reels/TikTok margins are common practice from ad guidance (top 14%, bottom 35%, sides 6%).
"""
import argparse
import sys

PRESETS = {
    "reels": dict(top=0.14, bottom=0.35, left=0.06, right=0.06),
    "tiktok": dict(top=0.13, bottom=0.30, left=0.06, right=0.12),
    "shorts": dict(top=0.12, bottom=0.25, left=0.06, right=0.10),
}


def rect_from_margins(w, h, top, bottom, left, right):
    x0, y0 = round(w * left), round(h * top)
    x1, y1 = round(w * (1 - right)), round(h * (1 - bottom))
    return {"x0": x0, "y0": y0, "x1": x1, "y1": y1, "width": x1 - x0, "height": y1 - y0}


def broadcast(w, h):
    def inset(frac):
        mx, my = (1 - frac) / 2, (1 - frac) / 2
        return rect_from_margins(w, h, my, my, mx, mx)
    return {"action_safe_93": inset(0.93), "title_safe_90": inset(0.90)}


def selftest():
    r = rect_from_margins(1080, 1920, **PRESETS["reels"])
    assert (r["x0"], r["y0"], r["x1"], r["y1"]) == (65, 269, 1015, 1248), r
    b = broadcast(1920, 1080)["title_safe_90"]
    assert (b["x0"], b["y0"], b["width"], b["height"]) == (96, 54, 1728, 972), b
    print("selftest ok: Reels safe box x65-1015, y269-1248; 1080p title-safe 1728x972")


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--w", type=int, default=1080)
    ap.add_argument("--h", type=int, default=1920)
    ap.add_argument("--preset", default="reels", choices=sorted(PRESETS) + ["broadcast"])
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        return selftest()
    print(broadcast(a.w, a.h) if a.preset == "broadcast" else rect_from_margins(a.w, a.h, **PRESETS[a.preset]))


if __name__ == "__main__":
    sys.exit(main())
