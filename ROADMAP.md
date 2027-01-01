# Finora 1.3 · Đề xuất phát triển

Đã thêm Giới thiệu và Liên lạc trên trang chủ và trong ứng dụng. Các tính năng dưới đây đang ở mức đề xuất, xếp theo thứ tự triển khai.

## 1. Giải thích biến động tài sản ròng

Từ Tổng quan, mở phần “Điều gì thay đổi?” để xem các nhóm đóng góp nhiều nhất vào mức tăng hoặc giảm so với kỳ đã lưu trước đó. Ví dụ, tiền gửi tăng 5 triệu và dư nợ giảm 2 triệu thì tài sản ròng tăng 7 triệu đồng.

- Ghi rõ hai tháng so sánh, kể cả khi cách nhau nhiều tháng. Nếu mới có một kỳ, chờ kỳ thứ hai.
- Tổng đóng góp phải bằng chênh lệch tài sản ròng. Che số khi bật chế độ riêng tư.
- Dùng số dư hiện có. Biến động giá vàng hoặc cổ phiếu cũng làm thay đổi tài sản ròng nên không thể suy ra thu chi từ chênh lệch này.

## 2. Quỹ dự phòng

Cho người dùng chọn các khoản có thể rút ngay, nhập chi phí thiết yếu mỗi tháng và số tháng muốn dự phòng. Hiển thị số tháng quỹ có thể chi trả và số tiền còn thiếu. Ví dụ, với 24 triệu đồng và chi phí 8 triệu mỗi tháng, quỹ đủ cho 3 tháng. Khi chi phí trống hoặc bằng 0, yêu cầu nhập lại trước khi tính.

## 3. Lịch thanh toán nợ

Thêm ngày đến hạn và số tiền cần trả kỳ tới cho từng khoản nợ. Hiển thị các khoản đến hạn trong 7 ngày trên Tổng quan. Đánh dấu đã trả chỉ tắt nhắc việc để tránh trừ hai lần khi người dùng cập nhật số dư.

## 4. Sổ thu chi và ngân sách

Ghi nhanh ngày, số tiền, loại giao dịch và danh mục. Tách chuyển tiền giữa các tài khoản khỏi thu nhập và chi tiêu. Sau khi có giao dịch, cho phép đặt hạn mức từng danh mục và xem số tiền còn lại trong tháng. Giữ quy trình cập nhật số dư hàng tháng độc lập để người dùng có thể bỏ qua sổ thu chi.

Với các mục cần lưu thêm dữ liệu, kiểm tra khả năng đọc bản sao cũ, xuất và nhập lại JSON, đồng bộ giữa thiết bị và tách biệt hồ sơ mẫu trước khi phát hành.
