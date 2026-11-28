"""Ghép chuỗi PNG thành MP4 bằng imageio + ffmpeg (miễn phí, cục bộ)."""
from __future__ import annotations
from pathlib import Path

import imageio.v2 as imageio


def encode_video(frames_dir: Path, out_path: Path, fps: int = 10) -> None:
    frames = sorted(Path(frames_dir).glob("*.png"))
    if not frames:
        raise RuntimeError(f"Không có frame nào trong {frames_dir}")
    with imageio.get_writer(str(out_path), fps=fps, codec="libx264",
                            pixelformat="yuv420p", quality=8,
                            macro_block_size=8) as writer:
        for f in frames:
            writer.append_data(imageio.imread(f))
