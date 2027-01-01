# Finora

Finora là ứng dụng theo dõi tài sản cá nhân theo tháng bằng tiếng Việt và tiếng Anh. Ghi số dư bằng VND, xem tài sản ròng và theo dõi tiến độ mục tiêu cuối năm. Dùng nút VI/EN trên thanh đầu trang để đổi ngôn ngữ.

Mở [trang giới thiệu song ngữ](landing.html) trực tiếp hoặc truy cập đường dẫn `/` trên máy chủ. Xem [nguồn hình ảnh](credits.md).

## Tính năng

- **Nắm rõ tài sản ròng.** Xem tiền mặt, tiền gửi, đầu tư và các khoản nợ ở một nơi. Nhập số lượng và đơn giá để Finora tự tính giá trị vàng và cổ phiếu.
- **Cập nhật tháng mới nhanh hơn.** Dùng lại danh sách từ kỳ gần nhất và chỉ sửa những số dư đã thay đổi.
- **Thấy tài sản thay đổi ra sao.** Xem biểu đồ biến động và phân bổ tài sản để biết tiền đang nằm ở đâu và còn bao xa đến mục tiêu cuối năm.
- **Chủ động với dữ liệu.** Dùng ngoại tuyến hoặc bật đồng bộ qua Google để xem trên nhiều thiết bị. Nhập, xuất JSON hoặc CSV và khôi phục từ lịch sử cục bộ trong 30 ngày.

## Bắt đầu

**Dùng ngay.** Mở [Finora.html](Finora.html) bằng trình duyệt để sử dụng ngoại tuyến. Chọn **Thêm tài sản đầu tiên** để bắt đầu hoặc **Xem dữ liệu mẫu** để thử.

**Chạy máy chủ.** Cài Node.js 24.2 trở lên, rồi chạy trong thư mục dự án.

```sh
npm ci
npm start
```

Mở [trang giới thiệu](http://127.0.0.1:4173/) hoặc [vào thẳng ứng dụng](http://127.0.0.1:4173/app). Ứng dụng mặc định có thể dùng cục bộ khi chưa cấu hình Google. Cách bật đồng bộ và triển khai có trong [hướng dẫn máy chủ](SERVER.md).

## Dữ liệu và sao lưu

Dữ liệu cục bộ gắn với trình duyệt và địa chỉ đang dùng. Để sao lưu hoặc chuyển dữ liệu giữa bản HTML và bản chạy trên máy chủ, chọn **Dữ liệu → Xuất JSON**, rồi nhập tệp ở nơi muốn sử dụng. Tệp xuất chứa số liệu tài chính ở dạng không mã hóa.

## Phát triển

- `npm test` chạy bộ kiểm thử.
- `npm run build` tạo lại `Finora.html` từ mã nguồn.

## Giấy phép

[MIT](LICENSE)

## Playwright UI tests

Use Node 24.2+, npm ci and installed Chrome. Run npm run test:e2e from the repo root.
For Edge in PowerShell set $env:FINORA_BROWSER = 'msedge' first.
For a focused run use node --test --test-name-pattern="gold|stock" e2e/finora.spec.cjs.
Each case uses an isolated browser context. Playwright Core serves local source files
through route interception. No server, credentials or real profile are needed.
Run npm test separately for business rules, storage, sync and HTTP tests.
HTTP tests use paired in-memory streams with the real Node HTTP server.
Account scenarios use temporary SQLite and Better Auth test sessions. Google
navigation is intercepted before contacting the provider. Chrome IME events
simulate Telex composition without running an operating system keyboard driver.
Run both suites with npm run test:all.

