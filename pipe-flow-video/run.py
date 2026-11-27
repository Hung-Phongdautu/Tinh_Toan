"""Entry point: chạy toàn bộ pipeline tự động."""
import os
import shutil
from pathlib import Path

import yaml

from src.hydraulics.demo_network import create_demo_network
from src.hydraulics.simulate import run_simulation, extract_snapshots, interpolate_frames
from src.render.plan_view import render_plan
from src.render.callout_3d import render_callout
from src.composite.compose import composite_frame
from src.video.encode import encode_video


def main():
    root = Path(__file__).resolve().parent
    os.chdir(root)
    out = root / "output"
    for sub in ("plan", "callout", "composite"):
        d = out / sub
        d.mkdir(parents=True, exist_ok=True)
        for old in d.glob("*.png"):
            old.unlink()

    with open(root / "config/display_manifest.yaml", encoding="utf-8") as f:
        manifest = yaml.safe_load(f)
    co = manifest["callout"]
    with open(root / co.get("camera_keyframes_file", "config/camera_keyframes.yaml"),
              encoding="utf-8") as f:
        camera_kfs = yaml.safe_load(f)["keyframes"]

    # 1) Mô phỏng
    wn = create_demo_network()
    wn, results = run_simulation(wn)
    snapshots = extract_snapshots(wn, results)
    frames = interpolate_frames(snapshots, manifest["video"].get("substeps", 1))
    print(f"[sim] {len(snapshots)} timesteps -> {len(frames)} frames")

    pipe = co.get("pipe")
    vmax_3d = co.get("vmax", 1.0)

    # 2) Render + 3) Composite
    for i, snap in enumerate(frames):
        name = f"frame_{snap['frame_index']:04d}.png"
        plan_path = out / "plan" / name
        callout_path = out / "callout" / name
        comp_path = out / "composite" / name

        anchor = render_plan(wn, snap, manifest, plan_path,
                             anchor_pipe=pipe if co["enabled"] else None)
        if co["enabled"]:
            render_callout(snap, camera_kfs, vmax=vmax_3d, out_path=callout_path,
                           pipe=pipe)
            composite_frame(plan_path, callout_path, comp_path, co, arrow_from=anchor)
        else:
            shutil.copy(plan_path, comp_path)
        if (i + 1) % 20 == 0 or i + 1 == len(frames):
            print(f"[render] {i + 1}/{len(frames)}")

    # 4) Encode
    fps = manifest["video"].get("fps", 10)
    encode_video(out / "composite", out / "simulation.mp4", fps=fps)
    print(f"[done] {out / 'simulation.mp4'}")


if __name__ == "__main__":
    main()
