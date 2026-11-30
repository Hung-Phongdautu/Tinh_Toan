# Chính sách bảo mật (Security Policy)

Áp dụng cho web app **Thủy lực tuyến ống** (`pipe-flow-webapp/`) và trang GitHub Pages của
repo này. Mã nguồn được công bố để **chỉ xem**, theo [giấy phép](pipe-flow-webapp/LICENSE).

## Phiên bản được hỗ trợ

| Phiên bản | Hỗ trợ bảo mật |
|---|---|
| Bản đang chạy trên GitHub Pages (nhánh `main`) | Có |
| Các nhánh thử nghiệm, bản cũ | Không |

## Báo cáo lỗ hổng

- Báo riêng qua tính năng **Security → Report a vulnerability** của GitHub trên repo này,
  hoặc liên hệ trực tiếp tài khoản GitHub **Hung-Phongdautu**.
- **Không** đăng lỗ hổng lên Issue công khai trước khi đã được khắc phục.
- Mô tả: phần bị ảnh hưởng, các bước tái hiện, mức độ ảnh hưởng. Không gửi kèm dữ liệu cá nhân
  của người khác.
- Chủ sở hữu phản hồi trong vòng 7 ngày làm việc và thông báo khi đã khắc phục.

Việc tìm và báo cáo lỗ hổng một cách thiện chí theo chính sách này không bị coi là vi phạm
giấy phép. Không được khai thác lỗ hổng để dùng Tính năng chuyên sâu khi chưa có License,
truy cập dữ liệu của người khác, hay làm gián đoạn dịch vụ.

## Cơ chế License và bảo mật

- Tính năng chuyên sâu (tab **Tính toán** và các tab trong khu vực *Công cụ chuyên sâu*) chỉ mở
  khi người dùng nhập mã License hợp lệ.
- Mã License được ký số ECDSA P-256 bằng **khoá bí mật của chủ sở hữu**. Web app chỉ chứa khoá
  công khai để kiểm tra chữ ký, nên không thể tự tạo mã License hợp lệ.
- Khoá bí mật **không bao giờ** được đưa vào repo (`*.pem` bị chặn bởi `.gitignore`). Nếu nghi
  khoá bị lộ: tạo cặp khoá mới, cập nhật khoá công khai trong `js/license.js`, cấp lại License.
- Mã License lưu trong trình duyệt của người dùng (localStorage), không gửi đi đâu. Web app không
  có máy chủ, không thu thập dữ liệu, không dùng cookie theo dõi.
- Thu hồi License: thêm mã `id` vào danh sách `REVOKED` trong `js/license.js` và đăng lại web app.
- Giới hạn: web app chạy hoàn toàn trên trình duyệt, nên việc kiểm tra License ở phía người dùng
  về kỹ thuật vẫn có thể bị can thiệp. Hành vi vượt qua cơ chế License bị cấm theo giấy phép.

## Phụ thuộc bên ngoài

- three.js r160 tải từ jsDelivr với phiên bản cố định; phông chữ từ Google Fonts.
- Không dùng thư viện phân tích, quảng cáo hay theo dõi người dùng.
