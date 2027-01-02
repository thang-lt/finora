# Chạy Finora với Google và SQLite

Dùng Node.js 24.2+, chạy `npm ci` rồi `npm start` trong thư mục finora. Khi chưa đặt `PORT` và `BETTER_AUTH_URL`, mở <http://127.0.0.1:3000/app>. Dùng `server.mjs` để phục vụ cả ứng dụng và API SQLite. Máy chủ tĩnh và tệp HTML mở trực tiếp không cung cấp API này.

## Đăng nhập Google

1. Nếu đã có `.env`, giữ nguyên khóa hiện tại. Khi cài mới, sao chép `.env.example` thành `.env` và tạo chuỗi riêng bằng `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` rồi đặt vào BETTER_AUTH_SECRET. Giữ cố định và sao lưu riêng cùng cấu hình máy chủ.
2. Trong [Google Cloud Console](https://console.cloud.google.com/auth/clients), tạo OAuth client loại Web application. Thiết lập màn hình đồng ý và thêm người thử nghiệm nếu ứng dụng đang ở chế độ thử nghiệm.
3. Đăng ký chính xác redirect URI `http://127.0.0.1:3000/api/auth/callback/google` nếu dùng cổng mặc định. Khi triển khai, dùng địa chỉ HTTPS công khai cho BETTER_AUTH_URL và đăng ký thêm cùng đường dẫn callback trên tên miền đó. Xem [Better Auth Google](https://better-auth.com/docs/authentication/google).
4. Điền GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET trên máy chủ. Khởi động lại bằng `npm start`. Mở đúng địa chỉ BETTER_AUTH_URL. Không phân phối .env hoặc thư mục data cùng bản web.
5. Đăng nhập, tạo mật khẩu bảo mật, lưu mã khôi phục ở nơi riêng rồi xác nhận. Kiểm tra trên trình duyệt thứ hai bằng cùng tài khoản và mật khẩu bảo mật.

## Phiên khách và lịch sử

Máy chủ lưu bản mã khách trong SQLite tối đa 24 giờ sử dụng, sau đó từ chối truy cập. Dọn các hàng hết hạn mỗi giờ. Khóa khách ở sessionStorage, cookie HttpOnly xác nhận phiên. Chuyển dữ liệu khách vào tài khoản sau bước xem trước và xác nhận. Hệ thống giữ các phiên bản tài khoản đã mã hóa trong 30 ngày, gồm thông tin bọc khóa ban đầu. Bảo vệ cả mật khẩu cũ và các bản sao hệ thống.

Proxy phải chuyển tiếp cookie và các header X-Finora-User, X-Finora-Guest, X-Finora-Commit. Áp dụng giới hạn theo IP thật tại proxy. Giới hạn phiên khách của tiến trình được tính theo địa chỉ socket, nên nhiều khách sau cùng một proxy có thể chia sẻ hạn mức.

## Vận hành

Đặt `NODE_ENV=production` khi triển khai. Chế độ này yêu cầu HTTPS cho `BETTER_AUTH_URL`, đầy đủ thông tin Google và cấu hình sao lưu bên dưới. Dùng khóa riêng cho từng môi trường. Chạy một máy chủ với SQLite trên ổ cục bộ bền vững. Mặc định `./data/finora.sqlite` chỉ dành cho phát triển. Chỉ mở cổng nội bộ `HOST` và `PORT` cho reverse proxy HTTPS chuyển tiếp cả trang web và `/api` trên cùng tên miền.

### Trước khi khởi động production

1. Đặt `DATABASE_PATH` trong `.env` thành đường dẫn tuyệt đối tới tệp SQLite trên ổ dữ liệu. Chọn **một** lệnh sau trong thư mục dự án.
   - Cài mới với đường dẫn chưa có tệp, chạy `node --env-file=.env safety.mjs init`.
   - Nâng cấp DB hiện có, dừng máy chủ, sao lưu toàn bộ thư mục SQLite sang nơi an toàn và kiểm tra bản sao. Đối chiếu đường dẫn rồi chạy `node --env-file=.env safety.mjs adopt`. Lệnh kiểm tra cấu trúc và gắn định danh cho DB cũ, giữ lại định danh nếu đã có.
2. Ghi `FINORA_DATABASE_ID` do lệnh in ra vào cấu hình độc lập với ổ dữ liệu. Nếu máy chủ từ chối khởi động vì sai ID, kiểm tra ổ đĩa và đường dẫn trước khi thay đổi cấu hình.
3. Đặt `FINORA_BACKUP_DIR` thành đường dẫn tuyệt đối tới thư mục lưu bản sao độc lập với thư mục DB. Nên dùng ổ riêng, sao chép các tệp `.fdb` đã hoàn tất sang kho ngoài máy chủ với quyền ghi hạn chế và chính sách giữ phiên bản.
4. Sinh khóa riêng bằng `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"` và lưu vào `FINORA_BACKUP_KEY` qua trình quản lý bí mật. Giữ bản dự phòng khóa cùng mã định danh DB tại vị trí an toàn khác. Mất khóa sẽ không thể khôi phục bản sao. Khi xoay khóa, giữ khóa cũ đến khi hết hạn các bản sao tương ứng.
5. Chạy `npm start`, kiểm tra log `Finora backup verified` và thử khôi phục theo hướng dẫn cuối trang.

- Cho phép thân yêu cầu tối thiểu 21 MiB tại proxy cho `POST /api/profile` để chứa hồ sơ lớn sau mã hóa và Base64. Ứng dụng tự giới hạn kích thước. Tắt ghi nội dung yêu cầu, phản hồi, cookie và tiêu đề xác thực vào log hoặc dịch vụ phân tích. Không lưu đệm API.
- Giữ nguyên các tiêu đề bảo mật và nội dung HTML khi qua proxy. Việc tự chèn script hoặc sửa khoảng trắng trong script của `Finora.html` có thể làm sai mã băm CSP. Giới hạn quyền phát hành và kiểm tra thay đổi mã nguồn độc lập. Người có quyền sửa JavaScript trên máy chủ vẫn có thể lấy dữ liệu khi người dùng mở khóa.
- Better Auth và hồ sơ dùng chung SQLite. Sau khi chuyển đổi, quản trị viên vẫn thấy thông tin tài khoản, phiên, kích thước và phiên bản hồ sơ. Bảng `finora_profiles` lưu chỉ mục mã hóa và các bản khóa đã bọc. `finora_years` lưu bản mã của mỗi năm. Máy chủ thấy năm, phiên bản và kích thước từng bản mã. `BETTER_AUTH_SECRET` chỉ phục vụ xác thực. Nếu người dùng mất cả mật khẩu lẫn mã khôi phục, máy chủ không có khóa để mở dữ liệu. Đổi mật khẩu và mã khôi phục giữ nguyên khóa dữ liệu. Cần bảo vệ cả bản sao cũ lẫn thông tin mở khóa cũ.

## Nâng cấp hồ sơ mã hóa sang lưu theo năm

1. Đóng các tab cũ, dừng máy chủ và sao lưu SQLite theo hướng dẫn bên dưới. Triển khai máy chủ và giao diện cùng phiên bản, bao gồm `Finora.html` đã đóng gói lại. Máy chủ tự tạo bảng `finora_years` khi khởi động.
2. Trình duyệt chuyển hồ sơ mã hóa cũ khi đồng bộ thành công và giải mã thử trước khi gửi. Máy chủ ghi chỉ mục và các năm trong cùng giao dịch, từ chối ghi ngược về định dạng một khối. Không chạy lại bản cũ trên DB đã chuyển.
3. Sao lưu toàn bộ DB để giữ đúng quan hệ giữa chỉ mục, khóa và dữ liệu năm. Truy vấn sau đếm hồ sơ đã chuyển.

```sql
SELECT count(*) FROM finora_profiles WHERE json_extract(data, '$.format') = 2;
```

## Nâng cấp từ phiên bản lưu JSON chưa mã hóa

1. Trước khi nâng cấp, dừng máy chủ, sao lưu thư mục SQLite gồm cả tệp phụ nếu có, mã hóa bản sao và hạn chế quyền truy cập. Thử khôi phục ở môi trường riêng. Nhắc người dùng lưu các thay đổi đang mở và đóng các tab cũ.
2. Triển khai đồng thời giao diện và máy chủ cùng phiên bản. Chạy `npm ci`, `npm run build` và `npm test` tại môi trường kiểm thử. Bản cũ gửi JSON sẽ nhận HTTP 400. Khi có xung đột HTTP 409, tải lại phiên bản mới nhất và kiểm tra hồ sơ trước khi tiếp tục.
3. Từng tài khoản được chuyển đổi khi chính người dùng đăng nhập, thiết lập bảo mật và xác nhận mã khôi phục. Trình duyệt kiểm tra bản mã bằng cách giải mã lại trước khi thay thế bản cũ theo đúng phiên bản. **Hồ sơ chưa chuyển đổi vẫn đọc được trong SQLite.** Bản cục bộ cũ cần được nhập thủ công trong Dữ liệu → Nhập hồ sơ cũ trên máy. Giữ lại thiết bị và bản sao đến khi kiểm tra xong trên máy chủ.
4. Kiểm tra số hồ sơ chưa có cấu trúc mã hóa mà không xuất số liệu tài chính.

```sql
SELECT count(*) FROM finora_profiles WHERE json_type(data, '$.vault') IS NULL;
```

SQLite bật `secure_delete` và thử `wal_checkpoint(TRUNCATE)` sau khi chuyển đổi. Nếu thấy cảnh báo checkpoint, kiểm tra lại khi không còn tiến trình đọc và chạy checkpoint trên cơ sở dữ liệu đúng môi trường. Việc này không xóa mọi dấu vết trên thiết bị lưu trữ, snapshot hạ tầng, log hay bản sao cũ. Xử lý các bản đó theo thời hạn lưu trữ và quy trình hủy dữ liệu đã phê duyệt.

## Sao lưu và khôi phục

Khi đã cấu hình, máy chủ chạy sao lưu trong tiến trình riêng lúc khởi động và mỗi giờ. Lệnh thủ công `node --env-file=.env safety.mjs backup` dùng cùng quy trình. SQLite Online Backup tạo bản sao nhất quán kể cả khi đang ghi WAL. Tiến trình xóa phiên đăng nhập, mã xác thực tạm, phiên khách và sổ yêu cầu khỏi bản sao, chạy `integrity_check` và `foreign_key_check`, mã hóa AES-256-GCM rồi đọc lại xác minh trước khi công bố tệp `.fdb`. Tệp này dùng cho quản trị viên. Bản sao cá nhân `.finora` dùng mật khẩu riêng của người dùng.

Bảo vệ thư mục DB và thư mục khôi phục bằng quyền hệ thống tệp và mã hóa ổ đĩa. Bản SQLite tạm ở cạnh DB chứa thông tin xác thực và có thể chứa hồ sơ cũ dạng rõ. Dự trù chỗ trống cho bản sao và thao tác VACUUM. Nếu tiến trình bị dừng đột ngột, kiểm tra thư mục `.finora-private-*`, `.finora-restore-*` và tệp `.partial` trước khi dọn dẹp.

Kho lưu trữ bên ngoài chịu trách nhiệm về thời hạn giữ bản sao. Ứng dụng không tự xóa tệp `.fdb`. Giám sát dung lượng, cảnh báo khi có log `Finora backup failed` hoặc quá hai giờ chưa có bản sao mới đã xác minh. Diễn tập khôi phục định kỳ trên máy cách ly.

1. Dùng môi trường có đúng ID, khóa và cấu hình sao lưu. Chọn đường dẫn tuyệt đối mới trong thư mục có sẵn, trên ổ hỗ trợ hard link. Ví dụ `node --env-file=.env safety.mjs restore /backups/file.fdb /restore/finora.sqlite`.
2. Lệnh chỉ mở SQLite sau khi xác thực toàn bộ tệp, kiểm tra ID và tính toàn vẹn, loại bỏ phiên tạm rồi đổi `generation`. Tệp đích và các tệp phụ cùng tên phải chưa tồn tại.
3. Kiểm tra hồ sơ trên môi trường tách biệt trước khi chuyển lưu lượng. Kiểm tra cấu trúc SQLite không chứng minh mọi hồ sơ đều mở khóa được. Khi phục hồi thật, dừng máy chủ, giữ nguyên DB hiện tại để đối chiếu, chuyển `DATABASE_PATH` đến bản đã kiểm tra và khởi động lại với cấu hình xác thực phù hợp. Người dùng cần đăng nhập lại. Thay đổi sau thời điểm sao lưu có thể chưa có trong bản phục hồi.

Nếu từng dùng bản Supabase, xuất JSON trên bản cũ, dùng hồ sơ trình duyệt mới để nhập lại rồi kết nối Google. Mã người dùng của hai hệ thống khác nhau. Finora không tự chuyển tài khoản hoặc dữ liệu trên máy chủ cũ.
