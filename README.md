# Finora 1.2

Ứng dụng web theo dõi tài sản cá nhân bằng tiếng Việt. Mỗi tháng lưu một bản tổng hợp số dư bằng VND. Không cần tài khoản, máy chủ dữ liệu hoặc kết nối Internet.

## Dùng ngay

Giao diện xanh trầm đã được áp dụng vào bản chính. Bản mở trực tiếp dùng khóa localStorage `pfm.data.v1`. Dữ liệu đã nhập trong bản xem thử `Finora-Design.html` dùng khóa riêng `pfm.design.v1`. Nếu cần chuyển dữ liệu đó, xuất JSON từ bản xem thử rồi nhập vào bản chính, sau khi xuất bản sao của dữ liệu hiện tại.

Mở **Finora.html** bằng trình duyệt hiện đại. Có thể mở **index.html** trong thư mục mã nguồn nếu giữ đầy đủ các tệp bên cạnh.

1. Hồ sơ mới bắt đầu trống. Chọn **Dữ liệu → Xem dữ liệu mẫu** nếu muốn khám phá 12 tháng minh họa.
2. Bấm **Thoát chế độ mẫu** để trở về hồ sơ đang dùng. Finora lưu bản mẫu riêng trên máy. Nếu đã nhập số liệu thật trong bản mẫu, chọn **Dữ liệu → Dùng làm dữ liệu cá nhân** và xem kỹ hồ sơ sẽ được thay thế.
3. Điền tên, nhóm và giá trị hiện tại của từng khoản. Nhập số tiền nguyên theo đồng, kể cả khoản nợ cũng nhập số dương. Dùng **Thêm khoản** để nhập nhiều tài khoản trong cùng nhóm. Bấm **Lưu cập nhật**.
4. Sang tháng mới, chọn **Cập nhật tài sản** và chuyển tháng bằng mũi tên. Ứng dụng sao chép kỳ gần nhất trước đó. Sửa các số dư đã thay đổi rồi lưu. Nhấn Enter tại ô giá trị để chuyển sang khoản kế tiếp. Bấm **Kiểm tra** để lần lượt xem các khoản thay đổi từ 50% so với số dư kỳ trước lớn hơn 0. Bạn vẫn có thể lưu nếu số liệu đúng.
5. Dùng **Mục tiêu** để đặt tài sản ròng mong muốn cuối năm. Chọn tháng thuộc năm khác để thay đổi năm. Mở **Lịch sử** để xem, sửa hoặc xóa một tháng.
6. Chọn **Nhập tệp sao lưu** ở trang đầu hoặc **Dữ liệu → Nhập dữ liệu**. Xem trước các kỳ, số dư và mục tiêu. Với hồ sơ có dữ liệu, chọn chỉ bổ sung kỳ thiếu, hợp nhất khi có xung đột hoặc thay toàn bộ. Khi hợp nhất, mỗi lựa chọn áp dụng cho toàn bộ tháng hoặc mục tiêu năm. Tệp được nhận dạng là mẫu có thể mở riêng.

### Bản nháp và tìm kiếm

Khi cập nhật tài sản, Finora lưu nháp trên trình duyệt theo hồ sơ và tháng. Chọn **Giữ nháp** nếu muốn tiếp tục sau. Khi mở lại cùng tháng, bạn có thể tiếp tục nhập hoặc xóa nháp. Nếu dữ liệu gốc đã thay đổi, Finora chặn việc áp dụng nháp cũ. Chỉ số liệu đã bấm **Lưu cập nhật** mới được đồng bộ. Bản nháp khách ở lại máy khi chuyển dữ liệu sang tài khoản.

Trên điện thoại, dùng thanh điều hướng dưới cùng. Trang **Tài sản** cho phép lọc nhóm và tìm tên không cần dấu khi danh sách có từ 5 khoản.

## Cách đọc số liệu

Ứng dụng không lưu trường mã cổ phiếu và loại vàng riêng. Khi mở dữ liệu cũ hoặc nhập bản sao lưu JSON/CSV v3, hai thông tin này được loại bỏ; tên khoản, số dư, số lượng và đơn giá được giữ lại. Ô nhập giữ nguyên ký tự bạn gõ. Thành tiền và các số tổng hợp hiển thị dấu phân cách hàng nghìn.

Với **Cổ phiếu** và **Vàng**, chọn **Số lượng × đơn giá** hoặc **Nhập tổng tiền**. Tạo một dòng riêng cho từng khoản. Nhập số cổ phiếu nguyên và giá mỗi cổ phiếu theo đồng. Vàng cho phép số lẻ như 1,5 chỉ, tối đa 6 chữ số thập phân. Đơn vị có thể là chỉ, lượng hoặc gram. Nhập giá ứng với đơn vị đó. Việc chuyển đơn vị không tự quy đổi. Ứng dụng làm tròn thành tiền đến đồng và sao chép số lượng cùng giá sang tháng mới. Chuyển về nhập tổng tiền rồi lưu sẽ chỉ giữ tổng giá trị.

Trong **Tổng quan**, biểu đồ **Phân bổ tài sản theo tháng** dùng các cột chồng. Chọn **Tỷ trọng** để so sánh cơ cấu hoặc **Giá trị** để so sánh số tiền. Di chuột hoặc chạm một cột để xem số dư và tỷ lệ từng nhóm của tháng đó. Dấu gạch ngang cho biết tháng chưa được cập nhật.

Trong **Chi tiết tài sản**, chọn một dòng để xem biểu đồ biến động của nhóm trong 3, 6 hoặc 12 tháng tính đến tháng đang xem. Chọn **Xem các khoản trong nhóm** để mở danh sách đã lọc. Số dư nhóm bằng 0 nếu tháng đó đã lưu nhưng không có khoản nào thuộc nhóm.

- Tổng tài sản gồm mọi nhóm trừ nợ phải trả. Khoản cho vay được tính là tài sản. Tài sản ròng bằng tổng tài sản trừ nợ phải trả.
- Tỷ trọng được tính trên tổng tài sản. Mức hoàn thành mục tiêu bằng tài sản ròng chia cho mục tiêu năm, có thể âm hoặc vượt 100%.
- Biến động so với kỳ có dữ liệu gần nhất trước tháng được chọn. Mẫu số là trị tuyệt đối của số dư cũ. Khoản tăng từ 0 được đánh dấu **Mới**. Mũi tên chỉ chiều biến động, màu xanh biểu thị tăng tài sản hoặc giảm nợ. Đưa chuột lên tỷ lệ để xem số tiền chênh lệch.
- Biểu đồ hiển thị 3, 6 hoặc 12 tháng đến hết tháng chọn. Tháng thiếu số liệu được để trống. Đường mục tiêu là mức tham chiếu của năm đang chọn. Nút hình mắt ẩn số liệu trên các trang xem. Biểu mẫu chỉnh sửa và tệp sao lưu vẫn chứa số liệu đầy đủ.

## Dữ liệu và sao lưu

Bản web lưu hồ sơ trong IndexedDB. Lần đầu mở trên cùng địa chỉ và trình duyệt, Finora kiểm tra và sao chép dữ liệu từ khóa localStorage `pfm.data.v1`, giữ nguyên bản cũ. Bản mở trực tiếp bằng tệp HTML tiếp tục dùng localStorage. Khi chuyển từ tệp sang web, hãy xuất JSON rồi nhập trên web. Dữ liệu lưu cục bộ và tệp xuất không được mã hóa. Nên dùng hồ sơ trình duyệt riêng, tránh chế độ ẩn danh và giữ bản sao JSON ở nơi an toàn. Trình duyệt có thể giới hạn lưu trữ khi mở tệp trực tiếp. Đổi trình duyệt, đường dẫn tệp, địa chỉ web hoặc thiết bị có thể tạo vùng lưu khác. Xuất và nhập lại để chuyển dữ liệu.

JSON là định dạng sao lưu đầy đủ. CSV của Finora dùng UTF-8. **Finora v1** gồm sáu cột. Khi có khoản định giá theo số lượng, **Finora v2** thêm ba cột số lượng, đơn vị và đơn giá. Cả hai định dạng đều nhập được. Khi chỉnh bằng bảng tính, giữ nguyên tiêu đề, dòng nhận dạng, mã khoản, kỳ YYYY-MM và tên nhóm. Dùng số nguyên không có dấu phân cách ở cột giá trị và đơn giá. Thành tiền phải khớp với số lượng nhân đơn giá sau khi làm tròn đến đồng. Dùng dấu phẩy hoặc chấm phẩy để tách cột. Tối đa 1.200 tháng, 500 khoản mỗi tháng, tên khoản tối đa 100 ký tự, tùy dung lượng trình duyệt.

### Phục hồi trong 30 ngày

Chọn **Dữ liệu → Lịch sử phục hồi** để tải bản JSON cũ, thêm lại các kỳ còn thiếu hoặc khôi phục toàn bộ hồ sơ. Sau khi xóa tháng hay mục tiêu, chọn **Hoàn tác** trên thông báo hoặc mở **Thùng rác** trong lịch sử để khôi phục riêng mục đã xóa. Nếu kỳ đó đã được tạo lại, hãy xem bản JSON trước khi thay thế toàn bộ.

Finora lưu các phiên bản trước khi thay đổi dữ liệu cá nhân, gồm nhập tệp, chuyển dữ liệu khách, hợp nhất và khôi phục. Lịch sử này nằm trên trình duyệt đã thực hiện thay đổi và hết hạn sau 30 ngày. Xóa dữ liệu trình duyệt cũng xóa lịch sử. Hãy xuất JSON riêng để giữ lâu hơn. Thay đổi sau khi khôi phục sẽ đồng bộ nếu tài khoản đã bật đồng bộ.

Nút hình mắt ghi nhớ lựa chọn trên trình duyệt, kể cả sau khi tải lại. Biểu mẫu, màn hình so sánh khi hợp nhất và tệp xuất vẫn hiển thị số liệu đầy đủ.

## Đồng bộ tùy chọn

Xem [cấu hình SQLite và Google](SERVER.md). Chọn **Đăng nhập để đồng bộ** rồi đăng nhập Google. Finora mở hồ sơ riêng và tự bắt đầu đồng bộ nếu không có dữ liệu khách cần xử lý. Bấm email để quản lý tài khoản hoặc **Đồng bộ ngay** để cập nhật thủ công.

Nếu đã nhập dữ liệu khi chưa đăng nhập, chọn **Chuyển dữ liệu khách vào tài khoản**. Xem trước, chọn bản giữ lại cho các kỳ trùng nhau và xác nhận. Dữ liệu cá nhân và lịch sử của khách sẽ chuyển sang tài khoản trên máy, sau đó Finora đồng bộ. Nếu muốn giữ riêng, chọn **Giữ riêng và đồng bộ tài khoản**. Dữ liệu khách vẫn hiển thị khi đăng xuất. Bản mẫu luôn ở riêng.

Khi mở lại trang, Finora cần xác minh phiên để mở hồ sơ tài khoản. Đăng xuất ẩn hồ sơ tài khoản nhưng không mã hóa hoặc xóa bản lưu trên máy. Dùng hồ sơ trình duyệt riêng trên máy dùng chung.

Finora kiểm tra khi mở trang, quay lại tab, có mạng trở lại hoặc sau khi lưu. Mỗi lần kiểm tra tải cả hồ sơ và so sánh với bản đã đồng bộ gần nhất. Mỗi tháng và mục tiêu năm được so sánh riêng, kể cả khi bị xóa. Nếu có khác biệt cần quyết định, chọn **Đồng bộ ngay**. Có thể tải hai bản trước lần hợp nhất có xác nhận gần nhất từ cửa sổ đồng bộ. Nhập tệp thay thế hồ sơ cá nhân cũng có thể đồng bộ các thao tác xóa.

Chế độ ngoại tuyến hỗ trợ chỉnh sửa trang đang mở. Bản web chưa lưu bộ mã ứng dụng để khởi động lại khi mất mạng.

## Phát triển

Dự án dùng HTML, CSS, JavaScript và SVG thuần. Các lệnh dưới đây chạy trong thư mục dự án bằng Node.js 24.2 trở lên. Chạy `npm ci` để cài thư viện máy chủ và kiểm thử.

| Lệnh | Công dụng |
| --- | --- |
| `npm start` | Chạy Node.js và API đồng bộ. Cấu hình Google trong `.env` để bật đồng bộ. |
| `node server.cjs` | Mở máy chủ tại http://127.0.0.1:4173 để dùng địa chỉ ổn định. Nhấn Ctrl+C để dừng. |
| `node --test` | Chạy các kiểm thử tính toán, lưu trữ, xuất nhập và hiển thị. |
| `node build.cjs` | Tạo lại Finora.html từ index.html và các tệp nguồn. |

| Thành phần | Trách nhiệm |
| --- | --- |
| local.js, sync.js | Lưu cục bộ, chuyển dữ liệu và hợp nhất theo kỳ |
| cloud.js, sync-ui.js | Đăng nhập Google, API và giao diện đồng bộ |
| server.mjs, auth.mjs, profiles.mjs | Máy chủ, Better Auth và lưu hồ sơ SQLite |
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
