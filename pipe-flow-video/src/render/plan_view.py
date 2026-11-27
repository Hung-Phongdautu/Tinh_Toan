"""Vẽ mặt bằng tuyến ống — chỉ vẽ những gì manifest cho phép."""
from __future__ import annotations
from pathlib import Path
from typing import Dict, Any, Optional, Tuple

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import warnings
import numpy as np
import pandas as pd
import wntr.graphics


def render_plan(wn, snapshot: Dict[str, Any], manifest: Dict[str, Any],
                out_path: Path, anchor_pipe: Optional[str] = None
                ) -> Optional[Tuple[int, int]]:
    """Lưu frame mặt bằng (kích thước cố định = video.resolution).

    Trả về toạ độ pixel (x, y) của điểm giữa `anchor_pipe` nếu có.
    """
    cfg = manifest["plan_view"]
    overlays = manifest.get("hydraulic_overlays", []) or []
    w, h = manifest["video"].get("resolution", [1600, 1200])
    bg = manifest["video"].get("background", "white")
    dpi = 100

    fig = plt.figure(figsize=(w / dpi, h / dpi), dpi=dpi)
    ax = fig.add_axes([0.04, 0.06, 0.92, 0.88])
    fig.patch.set_facecolor(bg)
    ax.set_facecolor(bg)

    vel_series = pd.Series(snapshot["velocity"]).abs()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        _plot(wn, vel_series, cfg, ax)
    ax.set_aspect("equal", adjustable="datalim")

    if not cfg.get("show_axis", False):
        ax.set_axis_off()
    if not cfg.get("show_title", False):
        ax.set_title("")

    for ov in overlays:
        _draw_overlay(fig, ov, snapshot)

    anchor_px = None
    if anchor_pipe is not None:
        fig.canvas.draw()  # chốt giới hạn trục trước khi đổi toạ độ
        link = wn.get_link(anchor_pipe)
        p0 = np.array(link.start_node.coordinates, dtype=float)
        p1 = np.array(link.end_node.coordinates, dtype=float)
        x, y = ax.transData.transform((p0 + p1) / 2)
        anchor_px = (int(round(x)), int(round(h - y)))  # gốc ảnh ở góc trên-trái

    fig.savefig(out_path, dpi=dpi, facecolor=bg)
    plt.close(fig)
    return anchor_px


def _plot(wn, vel_series, cfg, ax):
    wntr.graphics.plot_network(
        wn,
        link_attribute=vel_series,
        link_range=cfg.get("velocity_range", [0.0, 1.0]),
        link_cmap=plt.get_cmap("viridis"),
        link_width=cfg.get("link_width", 6),
        node_size=0,
        node_labels=cfg.get("show_node_labels", False),
        link_labels=cfg.get("show_node_labels", False),
        add_colorbar=cfg.get("show_colorbar", False),
        title=None,
        ax=ax,
    )


def _draw_overlay(fig, ov: Dict[str, Any], snapshot: Dict[str, Any]) -> None:
    pos_map = {
        "top_left":     (0.02, 0.98, "left",  "top"),
        "top_right":    (0.98, 0.98, "right", "top"),
        "bottom_left":  (0.02, 0.02, "left",  "bottom"),
        "bottom_right": (0.98, 0.02, "right", "bottom"),
    }
    if ov.get("position") not in pos_map:
        return
    x, y, ha, va = pos_map[ov["position"]]

    typ = ov.get("type")
    if typ == "pressure":
        value = float(np.mean(list(snapshot["pressure"].values())))
    elif typ == "flowrate":
        # lưu lượng cấp vào mạng = tổng lưu lượng các ống nối với nguồn ≈ tổng nhu cầu;
        # ở đây lấy max |Q| (ống đầu nguồn) theo L/s
        value = float(np.max(np.abs(list(snapshot["flowrate"].values())))) * 1000.0
    elif typ == "headloss":
        # WNTR trả tổn thất ống theo m/m -> đổi sang m/km
        value = float(np.mean(np.abs(list(snapshot["headloss"].values())))) * 1000.0
    elif typ == "velocity":
        value = float(np.mean(np.abs(list(snapshot["velocity"].values()))))
    else:
        return

    text = ov.get("format", "{value:.2f}").format(value=value)
    fig.text(x, y, text, ha=ha, va=va, fontsize=16, color="#111111",
             bbox=dict(boxstyle="round,pad=0.45", fc="white", ec="#888888", alpha=0.92))
