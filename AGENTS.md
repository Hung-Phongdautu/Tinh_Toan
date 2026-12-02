# Hướng dẫn cho tác tử lập trình (Codex, Claude Code…)

Repo của Hung-Phongdautu. Trả lời và viết giao diện, chú thích bằng **tiếng Việt**.

## Dự án trong repo

| Thư mục | Nội dung | Trạng thái |
|---|---|---|
| `streamlit_app.py`, `requirements.txt` (gốc) | App Streamlit cũ | Không đụng tới nếu không được yêu cầu |
| `pipe-flow-video/` | Video mặt bằng + cửa sổ 3D (WNTR, Matplotlib, PyVista) | Đã xong, đã merge |
| `pipe-flow-3d/` | Video diorama 3D 9:16 (Three.js + Puppeteer) | Đã xong, đã merge |
| `pipe-flow-webapp/` | **Web app "Thủy lực tuyến ống"** — đang phát triển | Xem dưới |

## Web app `pipe-flow-webapp/`

HTML + ES module tĩnh, không cần build; three.js r160 tải từ jsDelivr (importmap trong `index.html`).
GitHub Pages đăng từ nhánh `main`: https://hung-phongdautu.github.io/Tinh_Toan/pipe-flow-webapp/

Ba tab:
1. **Tổng quan hệ thống** (`#tong-quan`) — cảnh 3D, phát lại kết quả EPANET (`js/overview.js`, `js/data.js`).
2. **Dòng chảy trong ống** (`#dong-chay`) — hạt chất lỏng, Reynolds, Darcy (`js/cfd.js`).
3. **Tính toán** (`#tinh-toan`) — nằm trong thẻ *Công cụ chuyên sâu*, **cần License**:
   - `js/license.js` xác thực mã ký số ECDSA P-256; `js/calc.js` chỉ được `import()` sau khi License hợp lệ.
   - Nhập dữ liệu 4 cách: GIS/API (`js/importers.js` — GeoJSON, ArcGIS, WFS), AutoCAD/ZWCAD (DXF),
     EPANET `.inp` (`js/inp.js`), thủ công.
   - Bộ giải gradient toàn cục, Hazen-Williams (`js/solver.js`) — khớp EPANET đến 0,0002 L/s / 0,0002 m.

### Chạy và kiểm tra

```bash
cd pipe-flow-webapp
python3 -m http.server 8000          # mở http://localhost:8000 (cần localhost/HTTPS cho Web Crypto)
node tests/solver.test.mjs           # bộ giải + .inp so với EPANET (tests/epanet_cases.json)
node tests/importers.test.mjs        # chuyển đổi DXF / GIS → mạng EPANET
```
Sinh lại số liệu đối chứng EPANET: `cd tests && python gen_epanet_cases.py` (cần `pip install wntr`).
**Chạy cả hai bài kiểm tra trước mỗi commit** đụng tới `js/solver.js`, `js/inp.js`, `js/importers.js`.

### Quy ước bắt buộc

- **Giấy phép**: `pipe-flow-webapp/LICENSE` là *Giấy phép chỉ xem — bảo lưu mọi quyền* (không còn GPL).
  Mỗi tệp mã mới mở đầu bằng:
  ```
  // Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu. Bảo lưu mọi quyền.
  // Chỉ được xem; cấm sao chép, sửa đổi, phân phối hay sử dụng lại. Xem tệp LICENSE.
  ```
  Không thêm liên kết tới mã nguồn trong giao diện web app.
- **Bảo mật** (`SECURITY.md`): **không bao giờ** commit khoá bí mật (`*.pem`), sổ đăng ký License
  hay mã License thật. Khoá công khai nằm trong `PUBLIC_KEY` của `js/license.js`; thu hồi mã bằng
  danh sách `REVOKED`. Cấp mã: `node tools/issue-license.mjs batch --key <private.pem> --count N`
  (mặc định hiệu lực 30 ngày, số hiệu tự tăng theo sổ `licenses-registry.csv`, không trùng).
  Tính năng chuyên sâu mới phải đặt trong thẻ *Công cụ chuyên sâu* và chỉ tải sau khi xác thực License.
- **Thiết bị người dùng: iPhone, iOS 18 (Safari/WebKit)**. Mọi thay đổi giao diện phải chạy được ở
  khung ~393×852: ô nhập ≥ 16 px trên màn cảm ứng, không đặt `accept` đuôi lạ cho `<input type=file>`,
  không tràn ngang, chỉ dùng API mà Safari iOS 18 hỗ trợ. Tệp gửi người dùng: MP4 H.264 yuv420p,
  CSV UTF-8 có BOM.
- Không thư viện theo dõi/quảng cáo; không gọi dịch vụ ngoài ngoài jsDelivr và Google Fonts
  (trừ API GIS do người dùng nhập).
- Commit message tiếng Việt, mô tả rõ thay đổi; làm trên nhánh riêng, không push thẳng `main`
  trừ khi chủ repo yêu cầu.

## Trạng thái và việc còn mở (cập nhật 02/12/2026)

- Nhánh `claude/webapp-license` **chưa merge vào `main`**: gồm giấy phép chỉ xem, `SECURITY.md`,
  thẻ Công cụ chuyên sâu + License, tab Tính toán với 4 cách nhập. GitHub Pages (từ `main`) vẫn là
  bản cũ GPL-3.0 chưa có tab Tính toán.
- Đã cấp License L0001 (chủ sở hữu, không thời hạn) và L0002–L0016 (hết hạn 30/12/2026).
- Hạn chế đã biết, có thể làm tiếp:
  - CAD: đường kính chỉ lấy theo lớp; chưa đọc nhãn chữ "D200" cạnh ống; chưa đọc block có
    thuộc tính, máy bơm, van. DWG không đọc được (người dùng lưu thành DXF).
  - Bộ giải: chưa có máy bơm, van, bể mực nước thay đổi, tổn thất cục bộ, công thức D-W / C-M.
  - Gọi API GIS cần máy chủ cho phép CORS; trong khung Artifact của Claude bị chặn.
  - Kiểm tra License chạy ở trình duyệt — muốn chặn triệt để cần máy chủ.
