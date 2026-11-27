# Pipe Flow Video — Mặt bằng + cửa sổ 3D

Tự động dựng video mô phỏng thuỷ lực tuyến ống cấp nước.

- Nền chính là mặt bằng tuyến ống (WNTR + Matplotlib), màu ống = vận tốc.
- Cửa sổ tròn 3D (PyVista off-screen) phóng to một ống, hiển thị profile
  vận tốc chảy tầng `u(r) = 2·u_tb·(1 - (r/R)²)` theo vận tốc thật của ống đó.
- Camera 3D chạy theo keyframe "thuyết minh".
- Không gọi API, không dùng cloud — mọi bước chạy cục bộ.

## Cài đặt

```bash
pip install -r requirements.txt
```

Máy chủ Linux không màn hình cần màn hình ảo cho VTK:

```bash
sudo apt install xvfb libgl1
xvfb-run -a python run.py
```

Windows/macOS có desktop thì chạy `python run.py` bình thường.

## Chạy

```bash
python run.py
```

Kết quả: `output/simulation.mp4` (mặc định 1600×1200, 10 fps, 97 frame ≈ 9,7 s).
Các frame trung gian nằm trong `output/plan`, `output/callout`, `output/composite`.

## Cấu trúc

```
run.py                       # pipeline: mô phỏng → render → ghép → encode
config/display_manifest.yaml # mọi thứ được hiển thị
config/camera_keyframes.yaml # góc máy 3D theo thời gian
src/hydraulics/demo_network.py  # mạng demo R1 + J1..J4 + P1..P4
src/hydraulics/simulate.py      # EPANET (WNTR), snapshot, nội suy frame
src/render/plan_view.py         # mặt bằng + ô thông số
src/render/callout_3d.py        # cửa sổ 3D
src/composite/compose.py        # mask tròn + mũi tên
src/video/encode.py             # ffmpeg libx264 yuv420p
```

## Điều khiển nội dung video — `display_manifest.yaml`

Chỉ những gì được bật trong manifest mới xuất hiện trên frame; code không in
log, tên dự án hay ID node/ống ra hình.

| Khối | Ý nghĩa |
|---|---|
| `video.resolution` | Kích thước frame cố định (px). Toạ độ `callout.center` tính theo khung này. |
| `video.substeps` | Số frame nội suy giữa 2 timestep thuỷ lực (video mượt và dài hơn). |
| `plan_view.*` | Bật/tắt colorbar, nhãn, tiêu đề, trục; dải màu vận tốc; độ dày nét ống. |
| `hydraulic_overlays` | Danh sách ô thông số: `pressure` (m, TB tại junction), `flowrate` (L/s, ống đầu nguồn), `headloss` (m/km, TB), `velocity` (m/s, TB). |
| `callout.pipe` | Ống được phóng to: vận tốc 3D lấy theo ống này, mũi tên tự xuất phát từ giữa ống. Bỏ trống thì dùng `arrow_from`. |
| `callout.center/radius` | Vị trí và cỡ cửa sổ tròn (px). |

## Góc camera 3D — `camera_keyframes.yaml`

Mỗi keyframe có `t` ∈ [0, 1] (tỉ lệ thời lượng video), `cam`, `focal`.
Code nội suy tuyến tính giữa các keyframe. Trong cảnh 3D ống nằm dọc trục x
từ 0 đến 10, bán kính 0,5; profile vận tốc nằm trên mặt phẳng y = 0 — muốn
thấy rõ parabol thì đặt camera nhìn ngang theo trục y (ví dụ `cam: [5, -6, 0]`).

## Dùng mạng thật

Trong `run.py`, thay

```python
wn = create_demo_network()
wn, results = run_simulation(wn)
```

bằng

```python
from src.hydraulics.simulate import run_from_inp
wn, results = run_from_inp("data/your.inp")
```

rồi đặt `callout.pipe` thành ID ống cần phóng to. Có thể cần chỉnh lại
`callout.center` cho khỏi che tuyến ống.
