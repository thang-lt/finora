# Finora

Ứng dụng web theo dõi tài sản cá nhân bằng tiếng Việt. Mỗi tháng lưu một bản tổng hợp số dư bằng VND. Không cần tài khoản, máy chủ dữ liệu hoặc kết nối Internet.

## Dùng ngay

Giao diện xanh trầm đã được áp dụng vào bản chính. Bản chính tiếp tục dùng khóa localStorage `pfm.data.v1`. Dữ liệu đã nhập trong bản xem thử `Finora-Design.html` dùng khóa riêng `pfm.design.v1`. Nếu cần chuyển dữ liệu đó, xuất JSON từ bản xem thử rồi nhập vào bản chính, sau khi xuất bản sao của dữ liệu hiện tại.

Mở **Finora.html** bằng trình duyệt hiện đại. Có thể mở **index.html** trong thư mục mã nguồn nếu giữ đầy đủ các tệp bên cạnh.

1. Khám phá bảng tổng quan với 12 tháng dữ liệu mẫu.
2. Bấm **Dữ liệu mẫu → Bắt đầu** để chuyển sang hồ sơ cá nhân trống. Thao tác này xóa cả các chỉnh sửa trong bản mẫu.
3. Điền tên, nhóm và giá trị hiện tại của từng khoản. Nhập số tiền nguyên theo đồng, kể cả khoản nợ cũng nhập số dương. Dùng **Thêm khoản** để nhập nhiều tài khoản trong cùng nhóm. Bấm **Lưu cập nhật**.
4. Sang tháng mới, chọn **Cập nhật tài sản** và chuyển tháng bằng mũi tên. Ứng dụng sao chép kỳ gần nhất trước đó. Sửa các số dư đã thay đổi rồi lưu. Nhấn Enter tại ô giá trị để chuyển sang khoản kế tiếp.
5. Dùng **Mục tiêu** để đặt tài sản ròng mong muốn cuối năm. Chọn tháng thuộc năm khác để thay đổi năm. Mở **Lịch sử** để xem, sửa hoặc xóa một tháng.
6. Mở **Dữ liệu** để xuất JSON, xuất CSV hoặc nhập lại. Hãy lưu một bản JSON trước khi thay dữ liệu. Ứng dụng kiểm tra tệp và yêu cầu xác nhận trước khi thay toàn bộ dữ liệu đang có.

## Cách đọc số liệu

Mỗi dòng cổ phiếu có thể ghi một mã riêng, ví dụ FPT hoặc VNM. Mỗi dòng vàng có thể ghi một loại riêng, ví dụ vàng miếng SJC hoặc nhẫn 9999. Mã và loại được giữ khi sao chép tháng hoặc sao lưu. CSV có mã hoặc loại dùng định dạng Finora v3, thêm cột **Mã cổ phiếu / Loại vàng**. Ứng dụng vẫn nhập được CSV v1 và v2. Ô nhập giữ nguyên ký tự bạn gõ. Thành tiền và các số tổng hợp hiển thị dấu phân cách hàng nghìn.

Với **Cổ phiếu** và **Vàng**, chọn **Số lượng × đơn giá** hoặc **Nhập tổng tiền**. Tạo một dòng riêng cho từng mã hoặc loại vàng. Nhập số cổ phiếu nguyên và giá mỗi cổ phiếu theo đồng. Vàng cho phép số lẻ như 1,5 chỉ, tối đa 6 chữ số thập phân. Đơn vị có thể là chỉ, lượng hoặc gram. Nhập giá ứng với đơn vị đó. Việc chuyển đơn vị không tự quy đổi. Ứng dụng làm tròn thành tiền đến đồng và sao chép số lượng cùng giá sang tháng mới. Chuyển về nhập tổng tiền rồi lưu sẽ chỉ giữ tổng giá trị.

Trong **Tổng quan**, biểu đồ **Phân bổ tài sản theo tháng** dùng các cột chồng. Chọn **Tỷ trọng** để so sánh cơ cấu hoặc **Giá trị** để so sánh số tiền. Di chuột hoặc chạm một cột để xem số dư và tỷ lệ từng nhóm của tháng đó. Dấu gạch ngang cho biết tháng chưa được cập nhật.

Trong **Chi tiết tài sản**, chọn một dòng để xem biểu đồ biến động của nhóm trong 3, 6 hoặc 12 tháng tính đến tháng đang xem. Chọn **Xem các khoản trong nhóm** để mở danh sách đã lọc. Số dư nhóm bằng 0 nếu tháng đó đã lưu nhưng không có khoản nào thuộc nhóm.

- Tổng tài sản gồm mọi nhóm trừ nợ phải trả. Khoản cho vay được tính là tài sản. Tài sản ròng bằng tổng tài sản trừ nợ phải trả.
- Tỷ trọng được tính trên tổng tài sản. Mức hoàn thành mục tiêu bằng tài sản ròng chia cho mục tiêu năm, có thể âm hoặc vượt 100%.
- Biến động so với kỳ có dữ liệu gần nhất trước tháng được chọn. Mẫu số là trị tuyệt đối của số dư cũ. Khoản tăng từ 0 được đánh dấu **Mới**. Mũi tên chỉ chiều biến động, màu xanh biểu thị tăng tài sản hoặc giảm nợ. Đưa chuột lên tỷ lệ để xem số tiền chênh lệch.
- Biểu đồ hiển thị 3, 6 hoặc 12 tháng đến hết tháng chọn. Tháng thiếu số liệu được để trống. Đường mục tiêu là mức tham chiếu của năm đang chọn. Nút hình mắt ẩn số liệu trên các trang xem. Biểu mẫu chỉnh sửa và tệp sao lưu vẫn chứa số liệu đầy đủ.

## Dữ liệu và sao lưu

Ứng dụng lưu dữ liệu trong localStorage của trình duyệt với khóa `pfm.data.v1`. Dữ liệu lưu cục bộ và tệp xuất không được mã hóa. Nên dùng hồ sơ trình duyệt riêng, tránh chế độ ẩn danh và giữ bản sao JSON ở nơi an toàn. Trình duyệt có thể giới hạn lưu trữ khi mở tệp trực tiếp. Đổi trình duyệt, đường dẫn tệp, địa chỉ web hoặc thiết bị có thể tạo vùng lưu khác. Xuất và nhập lại để chuyển dữ liệu.

JSON là định dạng sao lưu đầy đủ. CSV của Finora dùng UTF-8. **Finora v1** gồm sáu cột. Khi có khoản định giá theo số lượng, **Finora v2** thêm ba cột số lượng, đơn vị và đơn giá. Cả hai định dạng đều nhập được. Khi chỉnh bằng bảng tính, giữ nguyên tiêu đề, dòng nhận dạng, mã khoản, kỳ YYYY-MM và tên nhóm. Dùng số nguyên không có dấu phân cách ở cột giá trị và đơn giá. Thành tiền phải khớp với số lượng nhân đơn giá sau khi làm tròn đến đồng. Dùng dấu phẩy hoặc chấm phẩy để tách cột. Tối đa 1.200 tháng, 500 khoản mỗi tháng, tên khoản tối đa 100 ký tự, tùy dung lượng trình duyệt.

## Phát triển

Dự án dùng HTML, CSS, JavaScript và SVG thuần. Các lệnh dưới đây chạy trong thư mục dự án bằng Node.js 22 trở lên. Không cần cài gói bên ngoài.

| Lệnh | Công dụng |
| --- | --- |
| `node server.cjs` | Mở máy chủ tại http://127.0.0.1:4173 để dùng địa chỉ ổn định. Nhấn Ctrl+C để dừng. |
| `node --test` | Chạy các kiểm thử tính toán, lưu trữ, xuất nhập và hiển thị. |
| `node build.cjs` | Tạo lại Finora.html từ index.html và các tệp nguồn. |

| Thành phần | Trách nhiệm |
| --- | --- |
| model.js | Tổng hợp số liệu, tiến độ và chuỗi thời gian |
| storage.js | Kiểm tra cấu trúc, lưu trữ, JSON và CSV |
| shared.js | Định dạng, nhóm tài sản, biểu tượng, dữ liệu mẫu |
| overview.js | Thanh điều hướng, tổng hợp số dư và mục tiêu |
| holdings.js, holdings.css | Nhập số lượng, đơn giá cổ phiếu và vàng |
| charts.js | Biểu đồ SVG và các điểm tương tác |
| views.js | Giao diện bốn trang |
| editor.js, editor.css | Biểu mẫu chỉnh sửa theo tháng |
| app.js | Điều hướng, trạng thái, sao lưu và luồng xác nhận |
| style.css, responsive.css | Giao diện chung và bố cục theo kích thước màn hình |
| design.css | Màu sắc, bố cục và biểu mẫu của giao diện chính |

Sửa các tệp nguồn rồi chạy lại lệnh đóng gói. Thay đổi trực tiếp trong tệp HTML đã đóng gói sẽ bị ghi đè khi tạo bản mới.
