"""Render cửa sổ 3D nhỏ bằng PyVista (off-screen)."""
from __future__ import annotations
from pathlib import Path
from typing import List, Dict, Any, Tuple

import numpy as np
import pyvista as pv

pv.OFF_SCREEN = True


def _velocity_field(u_mean: float, radius: float, length: float,
                    phase: float) -> pv.PolyData:
    """Trường vận tốc chảy tầng: u(r) = 2·u_tb·(1 - (r/R)^2).

    Glyph đặt trên mặt cắt dọc đứng (y = 0) tại nhiều cao độ z, lặp lại ở
    vài mặt cắt dọc trục. `phase` (0..1) dịch các mặt cắt theo dòng chảy.
    """
    n_sections = 4
    zs = np.linspace(-0.85, 0.85, 9) * radius
    spacing = length / n_sections
    xs = (np.arange(n_sections) + phase) * spacing

    pts, vel = [], []
    for x in xs:
        for z in zs:
            u = 2.0 * u_mean * (1.0 - (z / radius) ** 2)
            pts.append((x, 0.0, z))
            vel.append((u, 0.0, 0.0))
    pd_ = pv.PolyData(np.asarray(pts, dtype=float))
    v = np.asarray(vel, dtype=float)
    pd_["velocity"] = v
    pd_["speed"] = np.linalg.norm(v, axis=1)
    return pd_


def _profile_curves(u_mean: float, radius: float, length: float, phase: float,
                    scale: float) -> pv.PolyData:
    """Đường bao parabol nối đầu các mũi tên ở mỗi mặt cắt."""
    n_sections = 4
    spacing = length / n_sections
    z = np.linspace(-radius, radius, 41)
    lines = []
    for i in range(n_sections):
        x0 = (i + phase) * spacing
        u = 2.0 * u_mean * (1.0 - (z / radius) ** 2)
        pts = np.column_stack([x0 + u * scale, np.zeros_like(z), z])
        lines.append(pv.lines_from_points(pts))
    return pv.merge(lines)


def _interp_camera(t: float, keyframes: List[Dict[str, Any]]) -> Tuple[tuple, tuple]:
    """Nội suy tuyến tính cam/focal theo t ∈ [0,1]."""
    kfs = sorted(keyframes, key=lambda k: k["t"])
    if t <= kfs[0]["t"]:
        return tuple(kfs[0]["cam"]), tuple(kfs[0]["focal"])
    if t >= kfs[-1]["t"]:
        return tuple(kfs[-1]["cam"]), tuple(kfs[-1]["focal"])
    for a, b in zip(kfs[:-1], kfs[1:]):
        if a["t"] <= t <= b["t"]:
            f = (t - a["t"]) / (b["t"] - a["t"])
            cam = (1 - f) * np.array(a["cam"], float) + f * np.array(b["cam"], float)
            foc = (1 - f) * np.array(a["focal"], float) + f * np.array(b["focal"], float)
            return tuple(cam), tuple(foc)
    return tuple(kfs[-1]["cam"]), tuple(kfs[-1]["focal"])


def render_callout(snapshot: Dict[str, Any], keyframes: List[Dict[str, Any]],
                   vmax: float, out_path: Path, pipe: str | None = None,
                   radius: float = 0.5, length: float = 10.0,
                   size: int = 500) -> None:
    if pipe is not None and pipe in snapshot["velocity"]:
        u_mean = abs(float(snapshot["velocity"][pipe]))
    else:
        u_mean = 0.5 * vmax

    cylinder = pv.Cylinder(center=(length / 2, 0, 0), direction=(1, 0, 0),
                           radius=radius, height=length, resolution=80, capping=False)
    wire = pv.Cylinder(center=(length / 2, 0, 0), direction=(1, 0, 0),
                       radius=radius, height=length, resolution=24, capping=False)

    phase = (snapshot["t_normalized"] * 6.0) % 1.0
    field = _velocity_field(u_mean, radius, length, phase)
    # chiều dài mũi tên tỉ lệ u / vmax; u = 2·vmax ứng với 1 nhịp mặt cắt
    scale = (length / 4) / (2.0 * max(vmax, 1e-6))
    arrow_geom = pv.Arrow(tip_length=0.25, tip_radius=0.09, shaft_radius=0.035)
    arrows = field.glyph(orient="velocity", scale="speed", factor=scale,
                         geom=arrow_geom, tolerance=None)
    profiles = _profile_curves(u_mean, radius, length, phase, scale)

    pl = pv.Plotter(off_screen=True, window_size=[size, size])
    pl.set_background("#0b0b0b")
    pl.add_mesh(wire, color="#9a9a9a", style="wireframe", line_width=1, opacity=0.25)
    pl.add_mesh(cylinder, color="#808080", opacity=0.12)
    if arrows.n_points:
        pl.add_mesh(arrows, scalars="speed", cmap="cool",
                    clim=[0.0, 2.0 * vmax], show_scalar_bar=False)
    pl.add_mesh(profiles, color="#ffd34d", line_width=3)

    cam, focal = _interp_camera(snapshot["t_normalized"], keyframes)
    pl.camera_position = [cam, focal, (0, 0, 1)]
    pl.camera.zoom(1.1)

    pl.screenshot(str(out_path))
    pl.close()
