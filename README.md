# Finora

Finora là ứng dụng theo dõi tài sản cá nhân theo tháng bằng tiếng Việt và tiếng Anh. Ghi số dư bằng VND, xem tài sản ròng và theo dõi tiến độ mục tiêu cuối năm. Dùng nút VI/EN trên thanh đầu trang để đổi ngôn ngữ.

Mở [trang giới thiệu song ngữ](landing.html) trực tiếp hoặc truy cập đường dẫn `/` trên máy chủ. Xem [nguồn hình ảnh](credits.md).

## Tính năng

- **Nắm rõ tài sản ròng.** Xem tiền mặt, tiền gửi, đầu tư và các khoản nợ ở một nơi. Nhập số lượng và đơn giá để Finora tự tính giá trị vàng và cổ phiếu.
- **Cập nhật tháng mới nhanh hơn.** Dùng lại danh sách từ kỳ gần nhất và chỉ sửa những số dư đã thay đổi.
- **Thấy tài sản thay đổi ra sao.** Xem biểu đồ biến động và phân bổ tài sản để biết tiền đang nằm ở đâu và còn bao xa đến mục tiêu cuối năm.
- **Dùng thử ngay.** Nhập dữ liệu trong phiên khách, đăng nhập Google và xác nhận chuyển vào tài khoản để lưu lâu dài.

## Bắt đầu

**Chạy máy chủ.** Cài Node.js 24.2 trở lên, rồi chạy trong thư mục dự án.

```sh
npm ci
npm start
```

Mở [trang giới thiệu](http://127.0.0.1:3000/) hoặc [vào thẳng ứng dụng](http://127.0.0.1:3000/app). Ứng dụng cần kết nối máy chủ qua HTTPS hoặc localhost. Khi chưa cấu hình Google, bạn có thể dùng phiên khách. Xem [hướng dẫn triển khai và sao lưu](SERVER.md). Cả `/app` và `/Finora.html` dùng cùng API. Mở trực tiếp bằng `file:` không hỗ trợ lưu dữ liệu.

### Phiên khách và tài khoản

- **Khách** được lưu trên SQLite tối đa 24 giờ từ lần lưu đầu tiên, giới hạn 1 MiB JSON UTF-8. Máy chủ giữ bản mã. Cookie HttpOnly xác thực phiên, còn khóa giải mã tạm nằm trong sessionStorage của tab. Đóng tab, xóa cookie hoặc mất khóa có thể khiến hồ sơ không mở được. Phiên khách không có lịch sử và không nằm trong backup hệ thống.
- **Đăng nhập trong cùng tab** để giữ dữ liệu. Đặt mật khẩu riêng và cất mã khôi phục. Chọn chuyển dữ liệu khách, kiểm tra đúng email và xác nhận nhập. Khi tài khoản đã có dữ liệu, xem kỹ lựa chọn nhập thêm hoặc thay thế. Chỉ khi giao dịch thành công thì máy chủ mới xóa phiên khách. Đóng hộp thoại mà chưa nhập thì vào Tài khoản để tiếp tục trong thời hạn phiên.
- **Hồ sơ tài khoản** được mã hóa theo năm gồm mục tiêu và số dư từng tháng. Khi lưu, chỉ năm thay đổi cùng chỉ mục được mã hóa lại. Xem các phiên bản trước trong Dữ liệu → Lịch sử phục hồi (30 ngày). Finora giữ trạng thái mở khóa khi tải lại hoặc quay về ứng dụng trong cùng tab và cùng phiên đăng nhập. Nhập lại mật khẩu khi đăng xuất, mất phiên, mở tab mới hoặc chọn **Khóa ngay**.
- **Khi mất mạng**, giữ trang mở để thử lưu lại. Nội dung đang nhập, bản nháp và dữ liệu mẫu chỉ ở RAM, mất khi tải lại hoặc khóa. Nếu có xung đột giữa các thiết bị, sao chép thay đổi chưa lưu trước khi tải lại bản mới nhất.
- **Sao lưu** bằng tệp `.finora` có mật khẩu riêng. JSON và CSV là bản rõ. Không thể dùng mã khôi phục tài khoản thay mật khẩu tệp. Nếu mất cả mật khẩu, mã khôi phục và mọi bản sao còn đọc được, máy chủ không thể mở khóa hộ bạn.

### Chuyển dữ liệu từ phiên bản trước

Đăng nhập đúng tài khoản trên trình duyệt và địa chỉ web cũ, mở **Dữ liệu → Nhập hồ sơ cũ trên máy**. Chọn hồ sơ, nhập mật khẩu thiết bị cũ nếu cần và kiểm tra các kỳ trước khi lưu. Trình nhập chỉ đọc hồ sơ đã lưu, không tự chuyển bản nháp hay lịch sử cục bộ. Bản cũ vẫn ở thiết bị. Mở lại hồ sơ trên máy chủ để kiểm tra trước khi tự dọn bản cũ. Nếu trước đây dùng HTML qua `file:`, hãy xuất tệp từ phiên bản cũ rồi nhập vào web. Hồ sơ máy chủ cũ chuyển sang lưu theo năm khi mở khóa thành công.

### Phạm vi bảo vệ

Trình duyệt dùng Web Crypto AES-256-GCM với IV ngẫu nhiên 96 bit cho từng lần mã hóa. Mỗi hồ sơ có khóa dữ liệu ngẫu nhiên riêng. Argon2id v1.3 (64 MiB, 3 lượt, 1 luồng) tạo khóa bọc từ mật khẩu và salt ngẫu nhiên. Mã khôi phục độc lập có 256 bit ngẫu nhiên. Đổi mật khẩu thay cả hai lớp bọc và giữ khóa dữ liệu. Ai có bản bọc cũ và bí mật cũ vẫn có thể lấy được khóa dữ liệu đó.

Sau chuyển đổi, người chỉ truy cập SQLite không có sẵn khóa đọc số liệu. Máy chủ vẫn thấy tài khoản, các năm có dữ liệu, phiên bản và kích thước bản mã từng năm. Mã độc chạy trên thiết bị hoặc người có quyền thay JavaScript có thể đọc dữ liệu khi mở khóa. Khi khôi phục bằng công cụ của Finora, định danh lần phục hồi thay đổi để chặn yêu cầu ghi từ phiên cũ. Xem [quy trình triển khai và xử lý bản sao cũ](SERVER.md).

## Phát triển

- `npm test` chạy bộ kiểm thử.
- `npm run build:argon2` tạo lại `argon2id.js` từ `@noble/hashes` đã ghim phiên bản, kèm giấy phép MIT.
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

For storage and recovery tests run `node --test safety.test.mjs online.test.mjs recovery.test.mjs`.
