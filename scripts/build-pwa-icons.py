#!/usr/bin/env python3
"""Generate flagship Via Lattea PWA icons from crisp vector artwork.

Outputs:
  public/icons/icon-192.png           (192x192, opaque RGB)
  public/icons/icon-512.png           (512x512, opaque RGB)
  public/icons/icon-maskable-192.png  (192x192, opaque RGB, 70% circle safe zone)
  public/icons/icon-maskable-512.png  (512x512, opaque RGB, 70% circle safe zone)
  public/icons/apple-touch-icon.png   (180x180, strictly opaque RGB, zero alpha)
"""

from __future__ import annotations

import io
import math
import subprocess
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "icons"
CANVAS = 1024

# Exact Via Lattea mountain crest paths from public/summit.svg (viewBox 0 0 96 52)
SUMMIT_WHITE_PATH = "M0 48 35 7l6 8-8 10-1-2-20 25zM19 48 57 1l35 47H78L57 19 35 48z"
SUMMIT_CORE_PATH = "M44 48 56 32l13 16z"

# Crest key vertices in summit.svg space for safe-zone assertion
CREST_EXTREMA = [(0, 48), (35, 7), (57, 1), (92, 48), (44, 48), (69, 48)]


def build_svg(*, maskable: bool) -> str:
    # Scale & position hero mountain crest and accent slashes
    if maskable:
        scale = 5.7
        cx = 512.0
        cy = 486.0
        slash_y = 668.0
        slash_h = 26.0
        slash_w = 24.0
        slash_gap = 18.0
        glow_r = 430
        glow_cy = 505
        ridge_y_offset = 28
    else:
        scale = 7.4
        cx = 512.0
        cy = 482.0
        slash_y = 706.0
        slash_h = 33.0
        slash_w = 31.0
        slash_gap = 22.0
        glow_r = 490
        glow_cy = 505
        ridge_y_offset = 0

    tx = cx - 46.0 * scale
    ty = cy - 24.5 * scale

    # Verify maskable safe-zone invariant (inner 70% circle => radius <= 0.35 * 1024 = 358.4px)
    if maskable:
        safe_radius = CANVAS * 0.35
        for px, py in CREST_EXTREMA:
            wx = tx + px * scale
            wy = ty + py * scale
            dist = math.hypot(wx - CANVAS / 2, wy - CANVAS / 2)
            assert dist <= safe_radius, (
                f"Crest point ({wx:.1f}, {wy:.1f}) exceeds 70% safe radius "
                f"({dist:.1f} > {safe_radius:.1f})"
            )

    # Three signature Via Lattea slanted orange-gold slashes centered horizontally
    total_slash_w = 3 * slash_w + 2 * slash_gap
    sx0 = cx - total_slash_w / 2.0
    skew_dx = slash_h * 0.38
    slashes = []
    for idx in range(3):
        x = sx0 + idx * (slash_w + slash_gap)
        pts = (
            f"{x + skew_dx:.1f},{slash_y:.1f} "
            f"{x + slash_w + skew_dx:.1f},{slash_y:.1f} "
            f"{x + slash_w - skew_dx:.1f},{slash_y + slash_h:.1f} "
            f"{x - skew_dx:.1f},{slash_y + slash_h:.1f}"
        )
        slashes.append(f'<polygon points="{pts}" fill="url(#slashGrad)" />')
        if maskable:
            for vx, vy in [
                (x + skew_dx, slash_y),
                (x + slash_w + skew_dx, slash_y),
                (x + slash_w - skew_dx, slash_y + slash_h),
                (x - skew_dx, slash_y + slash_h),
            ]:
                dist = math.hypot(vx - CANVAS / 2, vy - CANVAS / 2)
                assert dist <= CANVAS * 0.35, f"Slash exceeds 70% safe radius ({dist:.1f})"

    # Delicate Milky Way ("Via Lattea") stars in upper alpine twilight sky
    stars = [
        (178, 152, 3.3, 0.88),
        (262, 114, 2.3, 0.65),
        (344, 198, 2.6, 0.72),
        (440, 126, 2.0, 0.56),
        (596, 142, 2.5, 0.70),
        (692, 112, 3.6, 0.92),
        (772, 184, 2.4, 0.68),
        (848, 134, 2.8, 0.78),
        (216, 256, 2.0, 0.50),
        (812, 266, 2.2, 0.56),
        (498, 186, 1.9, 0.48),
        (652, 210, 2.0, 0.52),
    ]
    star_svg = "\n    ".join(
        f'<circle cx="{x}" cy="{y}" r="{r}" fill="#eef6ff" opacity="{op}" />'
        for x, y, r, op in stars
    )

    # Background mountain silhouettes + crisp foreground snow-ridge sweep
    far_ridge = (
        f"M-20 {766 + ridge_y_offset} "
        f"L136 {652 + ridge_y_offset} L276 {726 + ridge_y_offset} "
        f"L436 {610 + ridge_y_offset} L592 {708 + ridge_y_offset} "
        f"L784 {594 + ridge_y_offset} L946 {690 + ridge_y_offset} "
        f"L1044 {644 + ridge_y_offset} L1044 1044 L-20 1044 Z"
    )
    near_ridge = (
        f"M-20 {844 + ridge_y_offset} "
        f"Q260 {772 + ridge_y_offset} 524 {822 + ridge_y_offset} "
        f"T1044 {786 + ridge_y_offset} L1044 1044 L-20 1044 Z"
    )
    carve_arc = (
        f"M-20 {846 + ridge_y_offset} "
        f"Q260 {774 + ridge_y_offset} 524 {824 + ridge_y_offset} "
        f"T1044 {788 + ridge_y_offset}"
    )

    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{CANVAS}" height="{CANVAS}" viewBox="0 0 {CANVAS} {CANVAS}">
  <defs>
    <linearGradient id="skyGrad" x1="0.16" y1="0" x2="0.84" y2="1">
      <stop offset="0%" stop-color="#081426" />
      <stop offset="44%" stop-color="#133058" />
      <stop offset="78%" stop-color="#1c4578" />
      <stop offset="100%" stop-color="#0d2340" />
    </linearGradient>

    <radialGradient id="milkyWash" cx="72%" cy="16%" r="62%">
      <stop offset="0%" stop-color="#7ec0ff" stop-opacity="0.24" />
      <stop offset="38%" stop-color="#4e8cd4" stop-opacity="0.10" />
      <stop offset="72%" stop-color="#1d4575" stop-opacity="0.03" />
      <stop offset="100%" stop-color="#091525" stop-opacity="0" />
    </radialGradient>

    <radialGradient id="dawnGlow" cx="53%" cy="{glow_cy / CANVAS:.3f}" r="{glow_r / CANVAS:.3f}">
      <stop offset="0%" stop-color="#ffdc85" stop-opacity="0.62" />
      <stop offset="28%" stop-color="#ff8538" stop-opacity="0.38" />
      <stop offset="58%" stop-color="#e84f1d" stop-opacity="0.14" />
      <stop offset="86%" stop-color="#153257" stop-opacity="0.02" />
      <stop offset="100%" stop-color="#0c203a" stop-opacity="0" />
    </radialGradient>

    <linearGradient id="farPeakGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#15355e" stop-opacity="0.82" />
      <stop offset="100%" stop-color="#091a31" stop-opacity="0.98" />
    </linearGradient>

    <linearGradient id="nearSlopeGrad" x1="0" y1="0" x2="0.25" y2="1">
      <stop offset="0%" stop-color="#0e2543" />
      <stop offset="55%" stop-color="#091a30" />
      <stop offset="100%" stop-color="#061120" />
    </linearGradient>

    <linearGradient id="snowRim" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#9ad0ff" stop-opacity="0.18" />
      <stop offset="38%" stop-color="#eef7ff" stop-opacity="0.82" />
      <stop offset="68%" stop-color="#ffd992" stop-opacity="0.72" />
      <stop offset="100%" stop-color="#9ad0ff" stop-opacity="0.20" />
    </linearGradient>

    <linearGradient id="crestWhite" x1="0.35" y1="0" x2="0.65" y2="1">
      <stop offset="0%" stop-color="#ffffff" />
      <stop offset="72%" stop-color="#f5faff" />
      <stop offset="100%" stop-color="#d8e9fc" />
    </linearGradient>

    <linearGradient id="crestCore" x1="0.5" y1="0" x2="0.5" y2="1">
      <stop offset="0%" stop-color="#ff9947" />
      <stop offset="46%" stop-color="#ff5722" />
      <stop offset="100%" stop-color="#df3c12" />
    </linearGradient>

    <linearGradient id="slashGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffb257" />
      <stop offset="54%" stop-color="#ff6229" />
      <stop offset="100%" stop-color="#f54816" />
    </linearGradient>

    <filter id="crestShadow" filterUnits="userSpaceOnUse" x="0" y="0" width="{CANVAS}" height="{CANVAS}">
      <feDropShadow dx="0" dy="14" stdDeviation="18" flood-color="#020a15" flood-opacity="0.50" />
    </filter>
  </defs>

  <!-- Base deep alpine twilight sky -->
  <rect width="{CANVAS}" height="{CANVAS}" fill="url(#skyGrad)" />

  <!-- Seamless celestial Milky Way wash (no hard ellipse edge) -->
  <rect width="{CANVAS}" height="{CANVAS}" fill="url(#milkyWash)" />

  <!-- Crisp alpine stars -->
  <g>
    {star_svg}
  </g>

  <!-- Warm alpine sunrise bloom rising behind the summit ridges -->
  <rect width="{CANVAS}" height="{CANVAS}" fill="url(#dawnGlow)" />

  <!-- Distant layered alpine ridge -->
  <path d="{far_ridge}" fill="url(#farPeakGrad)" />

  <!-- Foreground midnight alpine slope with luminous frost-dawn snow rim -->
  <path d="{near_ridge}" fill="url(#nearSlopeGrad)" />
  <path d="{carve_arc}" fill="none" stroke="url(#snowRim)" stroke-width="6" stroke-linecap="round" />

  <!-- Hero Via Lattea summit emblem -->
  <g filter="url(#crestShadow)">
    <g transform="translate({tx:.2f} {ty:.2f}) scale({scale:.4f})">
      <path d="{SUMMIT_WHITE_PATH}" fill="url(#crestWhite)" />
      <path d="{SUMMIT_CORE_PATH}" fill="url(#crestCore)" />
    </g>
  </g>

  <!-- Signature slanted alpine slashes -->
  <g filter="url(#crestShadow)">
    {''.join(slashes)}
  </g>
</svg>
"""


def render_svg_to_image(svg_markup: str) -> Image.Image:
    proc = subprocess.run(
        ["rsvg-convert", "-w", str(CANVAS), "-h", str(CANVAS), "-f", "png"],
        input=svg_markup.encode("utf-8"),
        capture_output=True,
        check=True,
    )
    img = Image.open(io.BytesIO(proc.stdout))
    # Composite onto deep alpine night navy to guarantee strictly opaque RGB output
    if img.mode != "RGB":
        bg = Image.new("RGB", img.size, (9, 21, 37))
        if img.mode == "RGBA":
            bg.paste(img, mask=img.getchannel("A"))
        else:
            bg.paste(img)
        img = bg
    return img


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    standard_master = render_svg_to_image(build_svg(maskable=False))
    maskable_master = render_svg_to_image(build_svg(maskable=True))

    outputs = [
        ("icon-512.png", standard_master, 512),
        ("icon-192.png", standard_master, 192),
        ("apple-touch-icon.png", standard_master, 180),
        ("icon-maskable-512.png", maskable_master, 512),
        ("icon-maskable-192.png", maskable_master, 192),
    ]

    for filename, master, size in outputs:
        resized = master.resize((size, size), Image.Resampling.LANCZOS).convert("RGB")
        target = OUT_DIR / filename
        resized.save(target, format="PNG", optimize=True)
        # Verify strictly opaque RGB and exact dimensions
        check = Image.open(target)
        assert check.size == (size, size), f"{filename}: expected {(size, size)}, got {check.size}"
        assert check.mode == "RGB", f"{filename}: expected opaque RGB, got {check.mode}"
        print(f"Wrote {target.relative_to(ROOT)} ({check.size[0]}x{check.size[1]}, {check.mode}, {target.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
