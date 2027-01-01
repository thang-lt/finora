# Chạy Finora với Google và SQLite

Dùng Node.js 24.2+, chạy `npm ci` rồi `npm start` trong thư mục finora. Trang giới thiệu ở <http://127.0.0.1:4173/> và ứng dụng ở <http://127.0.0.1:4173/app>. Dữ liệu cục bộ vẫn dùng được khi chuyển từ đường dẫn cũ sang `/app` trên cùng trình duyệt, giao thức, máy chủ và cổng. Bản mở bằng tệp và máy chủ tĩnh `node server.cjs` chỉ hỗ trợ chế độ cục bộ.

## Bật đồng bộ

1. Nếu đã có `.env`, giữ nguyên khóa hiện tại. Khi cài mới, sao chép `.env.example` thành `.env` và tạo chuỗi riêng bằng `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` rồi đặt vào BETTER_AUTH_SECRET. Giữ cố định và sao lưu riêng cùng cấu hình máy chủ.
2. Trong [Google Cloud Console](https://console.cloud.google.com/auth/clients), tạo OAuth client loại Web application. Thiết lập màn hình đồng ý và thêm người thử nghiệm nếu ứng dụng đang ở chế độ thử nghiệm.
3. Đăng ký chính xác redirect URI `http://127.0.0.1:4173/api/auth/callback/google`. Khi triển khai, dùng địa chỉ HTTPS công khai cho BETTER_AUTH_URL và đăng ký thêm cùng đường dẫn callback trên tên miền đó. Xem [Better Auth Google](https://better-auth.com/docs/authentication/google).
4. Điền GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET trên máy chủ. Khởi động lại bằng `npm start`. Mở đúng địa chỉ BETTER_AUTH_URL. Không phân phối .env hoặc thư mục data cùng bản web.
5. Chọn **Đăng nhập để đồng bộ**. Chọn cách xử lý hồ sơ khách nếu có. Kiểm tra trên trình duyệt thứ hai bằng cùng tài khoản. Dùng hồ sơ trình duyệt riêng khi đổi người dùng vì đăng xuất vẫn giữ dữ liệu cục bộ.

## Vận hành

Đặt `NODE_ENV=production` khi triển khai. Chế độ này yêu cầu HTTPS cho BETTER_AUTH_URL và đầy đủ thông tin Google. Dùng khóa riêng cho từng môi trường. Đặt máy chủ phía sau reverse proxy HTTPS chuyển tiếp cả trang web và /api trên cùng tên miền. HOST và PORT điều khiển địa chỉ lắng nghe nội bộ. DATABASE_PATH phải trỏ đến ổ đĩa bền vững, mặc định ./data/finora.sqlite. Chạy một máy chủ với tệp SQLite trên ổ cục bộ. Better Auth và hồ sơ tài sản dùng chung database. Dữ liệu tài sản lưu dạng JSON chưa mã hóa trong SQLite. Bảo vệ quyền đọc thư mục và bản sao.

Để sao lưu đơn giản, dừng máy chủ rồi sao chép cả thư mục database gồm các tệp phụ nếu có. Khôi phục vào thư mục riêng khi máy chủ dừng, chỉnh DATABASE_PATH và kiểm tra hồ sơ trước khi cho thiết bị kết nối lại. Giữ thêm bản xuất JSON cá nhân.

Nếu từng dùng bản Supabase, xuất JSON trên bản cũ, dùng hồ sơ trình duyệt mới để nhập lại rồi kết nối Google. Mã người dùng của hai hệ thống khác nhau. Finora không tự chuyển tài khoản hoặc dữ liệu trên máy chủ cũ.
