"""Chạy EPANET qua WNTR, trả về danh sách snapshot sạch."""
from __future__ import annotations
from pathlib import Path
from typing import List, Dict, Any

import numpy as np
import wntr


def run_simulation(wn: wntr.network.WaterNetworkModel):
    sim = wntr.sim.EpanetSimulator(wn)
    results = sim.run_sim(file_prefix=str(Path("output") / "_epanet_tmp"))
    for ext in (".inp", ".rpt", ".bin"):
        Path("output/_epanet_tmp" + ext).unlink(missing_ok=True)
    return wn, results


def run_from_inp(inp_path: str | Path):
    wn = wntr.network.WaterNetworkModel(str(inp_path))
    return run_simulation(wn)


_FIELDS = ("velocity", "flowrate", "headloss", "pressure")


def extract_snapshots(wn, results) -> List[Dict[str, Any]]:
    """Mỗi snapshot: dict chứa velocity/pressure/flowrate/headloss theo id."""
    vel = results.link["velocity"]
    flow = results.link["flowrate"]
    head = results.link["headloss"]
    # chỉ lấy áp suất tại junction (bỏ reservoir/tank)
    pres = results.node["pressure"][wn.junction_name_list]

    snapshots = []
    n = len(vel.index)
    for i, t in enumerate(vel.index):
        snapshots.append(
            {
                "frame_index": i,
                "time_seconds": int(t),
                "velocity": vel.loc[t].to_dict(),
                "flowrate": flow.loc[t].to_dict(),
                "headloss": head.loc[t].to_dict(),
                "pressure": pres.loc[t].to_dict(),
                "t_normalized": i / max(1, n - 1),
            }
        )
    return snapshots


def interpolate_frames(snapshots: List[Dict[str, Any]], substeps: int) -> List[Dict[str, Any]]:
    """Nội suy tuyến tính giữa các timestep để video mượt và đủ dài."""
    substeps = max(1, int(substeps))
    if len(snapshots) < 2 or substeps == 1:
        return [dict(s, frame_index=i) for i, s in enumerate(snapshots)]

    frames: List[Dict[str, Any]] = []
    total = (len(snapshots) - 1) * substeps
    for a, b in zip(snapshots[:-1], snapshots[1:]):
        for k in range(substeps):
            f = k / substeps
            frames.append(_blend(a, b, f, len(frames), total))
    frames.append(_blend(snapshots[-1], snapshots[-1], 0.0, len(frames), total))
    return frames


def _blend(a, b, f, idx, total):
    out = {
        "frame_index": idx,
        "time_seconds": (1 - f) * a["time_seconds"] + f * b["time_seconds"],
        "t_normalized": idx / max(1, total),
    }
    for key in _FIELDS:
        out[key] = {k: float((1 - f) * a[key][k] + f * b[key][k]) for k in a[key]}
    return out
