"""Ghép callout tròn + mũi tên lên mặt bằng."""
from __future__ import annotations
from pathlib import Path
from typing import Optional, Sequence
import math

import numpy as np
from PIL import Image, ImageDraw


def _circle_mask(size: int, feather: int = 2) -> Image.Image:
    yy, xx = np.ogrid[:size, :size]
    c = (size - 1) / 2
    r = size / 2 - feather
    mask = ((xx - c) ** 2 + (yy - c) ** 2) <= r ** 2
    return Image.fromarray((mask * 255).astype(np.uint8), mode="L")


def composite_frame(plan_path: Path, callout_path: Path, out_path: Path,
                    cfg: dict, arrow_from: Optional[Sequence[int]] = None) -> None:
    base = Image.open(plan_path).convert("RGBA")
    callout = Image.open(callout_path).convert("RGBA")

    radius = int(cfg["radius"])
    diameter = radius * 2
    callout = callout.resize((diameter, diameter), Image.LANCZOS)

    border = int(cfg.get("border_width", 4))
    bc = tuple(cfg.get("border_color", [255, 255, 255, 255]))
    ImageDraw.Draw(callout).ellipse(
        [border // 2, border // 2, diameter - 1 - border // 2, diameter - 1 - border // 2],
        outline=bc, width=border)

    cx, cy = (int(v) for v in cfg["center"])
    ac = tuple(cfg.get("arrow_color", [40, 40, 40, 255]))
    from_pt = tuple(arrow_from if arrow_from is not None else cfg["arrow_from"])

    # mũi tên chạm viền callout theo hướng từ điểm gốc tới tâm
    ang = math.atan2(cy - from_pt[1], cx - from_pt[0])
    to_pt = (cx - radius * math.cos(ang), cy - radius * math.sin(ang))
    _draw_arrow(base, from_pt, to_pt, color=ac, width=4)
    d = ImageDraw.Draw(base)
    d.ellipse([from_pt[0] - 7, from_pt[1] - 7, from_pt[0] + 7, from_pt[1] + 7],
              outline=ac, width=3)

    base.paste(callout, (cx - radius, cy - radius), _circle_mask(diameter))
    base.convert("RGB").save(out_path)


def _draw_arrow(img: Image.Image, p0, p1, color, width=3):
    draw = ImageDraw.Draw(img)
    draw.line([p0, p1], fill=color, width=width)
    angle = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
    L = 20
    a1 = (p1[0] - L * math.cos(angle - math.pi / 7),
          p1[1] - L * math.sin(angle - math.pi / 7))
    a2 = (p1[0] - L * math.cos(angle + math.pi / 7),
          p1[1] - L * math.sin(angle + math.pi / 7))
    draw.polygon([p1, a1, a2], fill=color)
