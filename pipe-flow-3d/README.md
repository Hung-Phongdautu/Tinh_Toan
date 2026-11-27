# pipe-flow-3d — Video 3D hệ thống đường ống cấp nước

Video dọc 9:16 (1080×1920, 30 fps, 12 giây) dựng bằng Three.js, chụp từng frame
bằng Puppeteer và ghép bằng ffmpeg. Số liệu thuỷ lực lấy từ mô phỏng EPANET (WNTR).

Cảnh 3D dạng khối địa hình cắt lớp (diorama), ánh sáng PBR kiểu render Blender:
bóng mềm, phản xạ môi trường, AO (GTAO), tone mapping ACES.

- Cửa thu nước bê tông có song chắn rác, lấy nước từ khối nước sông
- Trạm bơm mở mặt trước, thấy 3 tổ máy bơm và ống góp
- Ống chính trong suốt có dòng nước chảy theo vận tốc mô phỏng, mặt bích, gối đỡ
- Rãnh ống nhánh phân phối, ống chờ lắp đặt lộ ra ở mặt cắt
- Lớp cỏ, đất mặt, đá dăm (đá 3D), đất nền
- Xe cẩu hạ đoạn ống, máy đào, công nhân, nhà dân, cây xanh
- Nhãn chú thích có mũi tên tự bám theo vật thể khi camera di chuyển

## Chạy

```bash
pip install -r requirements.txt
python data_exporter.py       # -> data/simulation_data.json
npm install
npm run render                # -> output/simulation.mp4
node render.js --still 0 6 11 # chỉ xuất ảnh xem thử tại các giây chỉ định
```

Xem trực tiếp trong trình duyệt: mở `templates/index.html` bằng một web server tĩnh
(ví dụ `npx serve .` rồi vào `/templates/`), vì trình duyệt chặn `fetch` qua `file://`.

## Chỉnh nội dung

| Muốn đổi | Sửa ở đâu |
|---|---|
| Tiêu đề, tên nhãn, lời thuyết minh | `data_exporter.py` (`project_info`, `labels`, `scripts`) |
| Thời điểm hiện nhãn, vị trí chữ, điểm mũi tên chỉ tới | `LABELS` đầu file `templates/main.js` |
| Đường đi camera | hàm `updateCamera` trong `templates/main.js` |
| Thời lượng, fps, độ phân giải | đầu file `render.js` |
