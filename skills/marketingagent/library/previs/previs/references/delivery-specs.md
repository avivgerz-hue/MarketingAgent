# Delivery specs (checked December 2026 — platforms change specs; verify before delivery)

| Platform | Resolution / aspect | FPS | Notes |
|---|---|---|---|
| Instagram Reels | 1080×1920, 9:16 | 30 (24–60 accepted) | MP4/H.264, AAC audio; long Reels possible but short performs best for new audiences |
| TikTok | 1080×1920, 9:16 | 30 | Keep captions above the bottom UI |
| YouTube Shorts | 1080×1920, 9:16 | 24–60 | ≤3 minutes |
| YouTube | 3840×2160 or 1920×1080, 16:9 | 24/25/30/60 | H.264/H.265 high bitrate or ProRes upload |
| Instagram feed | 1080×1350, 4:5 | 30 | Takes more screen space than 1:1 |
| Film/festival | DCI 2K/4K or UHD | 24 | Check the festival's DCP or file spec |

## Safe zones for vertical social video (common practice, from ad guidance)
Keep key text and faces out of: top ~14%, bottom ~35%, ~6% on each side (1080×1920: x 65–1015,
y 269–1248). `scripts/safe_zones.py` prints the exact rectangles.

## Broadcast safe areas
Action-safe ≈93% and title-safe ≈90% of the frame (SMPTE ST 2046-1 guidance).

## Encoding tips
- Render frames, then encode: H.264 High profile, constant quality (CRF ~16–20), yuv420p,
  +faststart for web.
- Keep a mezzanine master (ProRes 422 HQ or DNxHR) for re-exports.
