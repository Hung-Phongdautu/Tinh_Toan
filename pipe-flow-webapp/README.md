# Thủy lực tuyến ống — web app

Web app tĩnh (HTML + ES module, không cần build) gộp hai phần:

1. **Tổng quan hệ thống** (`#tong-quan`): cảnh 3D khối địa hình cắt lớp gồm cửa thu nước,
   trạm bơm, ống chính DN250, ống nhánh DN150, ống chờ lắp đặt, xe cẩu, máy đào, công nhân.
   Thanh thời gian phát lại 60 phút mô phỏng EPANET (WNTR) của `pipe-flow-3d/data_exporter.py`:
   vận tốc, lưu lượng, áp lực tại J1/J2, biểu đồ lưu lượng, cảnh báo vận tốc < 0,3 m/s.
   Bấm vào nhãn, danh sách hoặc trực tiếp vào ống / trạm bơm để bay camera tới.
2. **Dòng chảy trong ống** (`#dong-chay`): mô phỏng hạt chất lỏng và biên dạng vận tốc v(r)
   (Hagen-Poiseuille khi chảy tầng, luật lũy thừa khi chảy rối), số Reynolds, hệ số Darcy
   (Swamee-Jain), tổn thất hf/100 m; ống thẳng hoặc cút 90°, 4 vật liệu ống.
   Nút **Nạp từ mạng lưới** lấy Q và D của P1/P2 tại thời điểm đang xem ở tab Tổng quan.

## Chạy

Mở bằng một web server tĩnh bất kỳ (trình duyệt chặn ES module qua `file://`):

```bash
cd pipe-flow-webapp
python3 -m http.server 8000     # rồi mở http://localhost:8000
```

three.js r160 tải từ jsDelivr, font từ Google Fonts — cần mạng khi mở lần đầu.

## Cấu trúc

| File | Nội dung |
|---|---|
| `index.html` | Giao diện, CSS, importmap |
| `js/app.js` | Renderer dùng chung, chuyển tab, bảng thông số, thanh thời gian, nhãn 3D |
| `js/overview.js` | Dựng cảnh tổng quan, chọn thành phần, bay camera |
| `js/cfd.js` | Tính thủy lực `hydraulics(Q, D, ε)` và cảnh hạt chất lỏng |
| `js/data.js` | Kết quả mô phỏng EPANET nhúng sẵn (13 bước × 5 phút) |

Cập nhật số liệu: chạy lại `pipe-flow-3d/data_exporter.py` rồi chép giá trị vào `ROWS` trong `js/data.js`.

## Giấy phép

Copyright (C) 2026 Hung-Phongdautu.

Web app này là phần mềm tự do theo **GNU General Public License phiên bản 3 hoặc mới hơn**
(`GPL-3.0-or-later`), toàn văn trong tệp [`LICENSE`](LICENSE). Bạn được dùng, sao chép, sửa đổi và
phân phối lại; mọi bản phân phối (kể cả bản sửa đổi, kể cả khi đăng lên web) phải giữ nguyên giấy
phép GPL-3.0, giữ thông báo bản quyền và công khai mã nguồn tương ứng. Phần mềm không kèm bảo hành.

Thành phần bên thứ ba: three.js (MIT), font Be Vietnam Pro và JetBrains Mono (SIL OFL 1.1) — đều
tương thích với GPL-3.0.
