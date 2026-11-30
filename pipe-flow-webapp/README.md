# Thủy lực tuyến ống — web app

Web app tĩnh (HTML + ES module, không cần build) gồm ba phần:

1. **Tổng quan hệ thống** (`#tong-quan`): cảnh 3D khối địa hình cắt lớp gồm cửa thu nước,
   trạm bơm, ống chính DN250, ống nhánh DN150, ống chờ lắp đặt, xe cẩu, máy đào, công nhân.
   Thanh thời gian phát lại 60 phút mô phỏng EPANET (WNTR) của `pipe-flow-3d/data_exporter.py`:
   vận tốc, lưu lượng, áp lực tại J1/J2, biểu đồ lưu lượng, cảnh báo vận tốc < 0,3 m/s.
   Bấm vào nhãn, danh sách hoặc trực tiếp vào ống / trạm bơm để bay camera tới.
2. **Dòng chảy trong ống** (`#dong-chay`): mô phỏng hạt chất lỏng và biên dạng vận tốc v(r)
   (Hagen-Poiseuille khi chảy tầng, luật lũy thừa khi chảy rối), số Reynolds, hệ số Darcy
   (Swamee-Jain), tổn thất hf/100 m; ống thẳng hoặc cút 90°, 4 vật liệu ống.
   Nút **Nạp từ mạng lưới** lấy Q và D của P1/P2 tại thời điểm đang xem ở tab Tổng quan.

3. **Tính toán** (`#tinh-toan`): công cụ gọi mô phỏng thủy lực ngay trong trình duyệt.
   - **Nhập dữ liệu đầu vào — 4 cách**, cùng quy về mạng EPANET (xuất được `.inp`):
     1. **GIS / API**: gọi URL ArcGIS FeatureServer/MapServer (tự thêm truy vấn GeoJSON), WFS
        (tự thêm `outputFormat=application/json`) hoặc API bất kỳ trả GeoJSON / ArcGIS JSON; hoặc
        chọn tệp GeoJSON. Chọn trường đường kính, hệ số C, mã ống; lớp điểm cho nguồn, cao độ,
        nhu cầu. Toạ độ kinh/vĩ độ tự đổi sang mét.
     2. **AutoCAD / ZWCAD 2026**: tệp **DXF** (Save As → DXF; DWG là định dạng đóng nên không đọc
        trực tiếp). Đọc LINE, LWPOLYLINE, POLYLINE, ARC; bảng lớp để chọn lớp nào là ống, D và C
        theo lớp (tự đoán từ tên lớp như `ONG_D200`), lớp điểm nào là nguồn; chọn đơn vị bản vẽ.
     3. **EPANET .inp** (đơn vị SI: LPS, LPM, MLD, CMH, CMD; tổn thất H-W).
     4. **Thủ công**: nhập trực tiếp vào bảng Nguồn, Nút, Đường ống.
   - **Dựng nút khi chuyển bản vẽ** (`js/importers.js`):
     - các đoạn nối gặp nhau: gộp đầu mút trùng nhau hoặc hở trong *dung sai nối*, tách ống tại
       chỗ nối chữ T / chữ L;
     - nhìn tổng thể có giao nhau: tuỳ chọn tạo nút tại điểm hai ống cắt nhau trên mặt bằng
       (tắt mặc định vì ống vượt qua nhau thường không nối).
     Báo số nút gộp, chữ T, điểm cắt, nút cụt, số cụm liên thông; giữ hình tuyến gấp khúc
     (`[VERTICES]` trong `.inp`).
   - Công cụ sau khi nhập: "→ Nguồn" để đặt nút làm bể chứa, **phân bổ tổng nhu cầu theo chiều dài
     ống** về các nút.
   - Bộ giải `js/solver.js`: phương pháp gradient toàn cục (Todini) như EPANET, tổn thất
     Hazen-Williams, mô phỏng theo thời gian với hệ số dùng nước.
   - Kết quả theo từng bước: Q, v, độ dốc thủy lực i, cột nước, áp lực; cảnh báo theo
     áp lực tối thiểu và khoảng vận tốc do người dùng đặt; sơ đồ mặt bằng tô màu theo vận tốc.
   - **Đối chiếu EPANET** với số liệu mô phỏng có sẵn; **Sao chép CSV**; **Xuất .inp**.
   - Bấm "Dòng chảy →" để mở ống bất kỳ ở tab 2; "Dùng kết quả này cho cảnh Tổng quan"
     để tab 1 phát lại kết quả vừa tính.
   - Chưa hỗ trợ: máy bơm, van, bể có mực nước thay đổi (bể được coi như nguồn cột nước cố định),
     tổn thất cục bộ, công thức D-W / C-M.

## Kiểm tra bộ giải

```bash
node tests/solver.test.mjs
node tests/importers.test.mjs
```

So sánh bộ giải và bộ đọc `.inp` với kết quả EPANET (WNTR) của 3 mạng: tuyến demo, mạng vòng
2 nguồn, lưới 25 nút. Sai lệch hiện tại ≤ 0,0002 L/s và ≤ 0,0002 m. Sinh lại số liệu đối chứng:
`cd tests && python gen_epanet_cases.py` (cần `pip install wntr`).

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
| `js/solver.js` | Bộ giải thủy lực mạng lưới (gradient toàn cục, Hazen-Williams) |
| `js/inp.js` | Đọc / ghi tệp EPANET `.inp` |
| `js/samples.js` | Mạng mẫu, bản vẽ DXF mẫu, dữ liệu GIS mẫu |
| `js/importers.js` | Đọc DXF / GeoJSON / ArcGIS, dựng nút và ống, phân bổ nhu cầu |
| `js/calc.js` | Giao diện tab Tính toán và sơ đồ mặt bằng |
| `tests/` | Số liệu đối chứng EPANET và bài kiểm tra bộ giải |

Cập nhật số liệu: chạy lại `pipe-flow-3d/data_exporter.py` rồi chép giá trị vào `ROWS` trong `js/data.js`.

## Giấy phép

Copyright (C) 2026 Hung-Phongdautu. **Bảo lưu mọi quyền.**

Web app phát hành theo **Giấy phép chỉ xem** (toàn văn trong [`LICENSE`](LICENSE)): được xem mã
nguồn và dùng các tab công khai qua trang web chính thức; **cấm** sao chép, sửa đổi, tạo sản phẩm
phái sinh, phân phối, dùng cho thương mại, giảng dạy, học tập hay nghiên cứu, vượt qua cơ chế
License, hoặc dùng để huấn luyện AI khi chưa có văn bản chấp thuận của chủ sở hữu.

Thành phần bên thứ ba giữ giấy phép riêng: three.js (MIT), phông Be Vietnam Pro và JetBrains Mono
(SIL OFL 1.1). Chính sách bảo mật: [`SECURITY.md`](../SECURITY.md).

## License cho Công cụ chuyên sâu

Tab **Tính toán** (và các tab sau này trong khu vực *Công cụ chuyên sâu*) chỉ mở khi nhập mã
License hợp lệ. Mã được ký số ECDSA P-256 bằng khoá bí mật của chủ sở hữu; web app chỉ chứa khoá
công khai (`js/license.js`), module `js/calc.js` chỉ được tải sau khi xác thực.

```bash
# Tạo cặp khoá (một lần) — khoá bí mật để NGOÀI repo
node tools/issue-license.mjs init --key ~/.thuyluc/private.pem
# Cấp License cho một người — mặc định hiệu lực 30 ngày kể từ ngày cấp
node tools/issue-license.mjs issue --key ~/.thuyluc/private.pem --id L0017 --name "Nguyễn Văn A"
# Cấp hàng loạt, số hiệu tự tăng tiếp theo sổ đăng ký, không bao giờ trùng
node tools/issue-license.mjs batch --key ~/.thuyluc/private.pem --count 15 --out ma_license.csv
```

Mỗi mã có số hiệu riêng và hết hạn sau 30 ngày (đổi bằng `--days`). Mọi mã đã cấp được ghi vào
sổ `licenses-registry.csv` cạnh tệp khoá bí mật (ngoài repo); công cụ từ chối cấp lại số hiệu đã có.

Thu hồi: thêm `id` vào `REVOKED` trong `js/license.js` rồi đăng lại web app.
