# Kiểm tra SEO Finora · 01/01/2027

**URL chính thức và canonical đề xuất** — [https://taichinhrorang.ai.studio/](https://taichinhrorang.ai.studio/)

## Kết quả tối ưu trong mã nguồn · 02/01/2027

Đã kiểm tra trên máy cục bộ. Chưa triển khai lên tên miền chính thức. Các phần từ “Kiểm tra trước khi tối ưu” trở xuống lưu lại hiện trạng và đề xuất ban đầu.

| Lighthouse cục bộ | Trước, một lần đo | Sau, trung vị ba lần đo |
| --- | ---: | ---: |
| Hiệu năng di động | 75/100 | 100/100 |
| LCP di động | 9,90 giây | 1,80 giây |
| Hiệu năng máy tính | 94/100 | 100/100 |
| LCP máy tính | 1,68 giây | 0,40 giây |
| Dung lượng tải trang chủ | 1.848.010 byte | 193.798 byte |
| SEO tự động cả hai cấu hình | 100/100 | 100/100 |

Đã chuyển ảnh đầu trang sang WebP 164.116 byte, giữ nguyên kích thước gốc và đặt ưu tiên tải cao. Đã cập nhật tiêu đề, mô tả, H1, phân cấp H2, ví dụ tính tài sản ròng và JSON-LD WebApplication. Hai URL / và /en/ có HTML theo từng ngôn ngữ, canonical riêng và hreflang hai chiều. Logo trong ứng dụng dẫn về trang tương ứng.

Hai máy chủ phục vụ robots.txt và sitemap.xml. /landing.html chuyển hướng 301 về /, /?lang=en chuyển về /en/. Các trang /app, /index.html và /Finora.html gửi X-Robots-Tag noindex khi phục vụ qua HTTP. Quyền truy cập ứng dụng không thay đổi.

Đã chạy 70 kiểm thử Node, 27 kiểm thử trình duyệt và kiểm tra các đường dẫn trên server.cjs. Khi phát hành cần đưa theo public-pages.cjs, growth.webp, robots.txt và sitemap.xml cùng các tệp đã sửa, sau đó khởi động lại máy chủ. Xác minh phản hồi trên tên miền chính thức trước khi gửi sitemap trong Search Console. Còn cần kiểm tra chuyển hướng HTTP tại lớp lưu trữ, dữ liệu thực, nội dung quyền riêng tư và thông tin liên hệ trước khi công bố.

## Kiểm tra trước khi tối ưu trên website công khai

HTTP chuyển hướng 302 sang HTTPS và trang đích trả 200. Nếu có thể cấu hình chuyển hướng cố định, dùng 301 hoặc 308. Trang chủ và /landing.html cùng trả 200, chưa có canonical. /app, /index.html và /Finora.html đều trả 200, chưa thấy noindex trong HTML hoặc tiêu đề HTTP. /robots.txt, /sitemap.xml và /en/ trả 404.

Chrome xác nhận /?lang=en vẫn mở tiếng Việt trong phiên mới. Nút EN đổi tiêu đề nhưng giữ nguyên URL và mô tả tiếng Việt. Chưa thấy JSON-LD hoặc hreflang trong DOM trang chủ. Bản công khai thiếu liên kết giới thiệu và email đang có trong bản cục bộ. Kiểm tra phiên bản đang triển khai trước khi sửa.

| Lighthouse trên trang chính thức | Hiệu năng | SEO tự động | LCP | CLS | TBT |
| --- | ---: | ---: | ---: | ---: | ---: |
| Di động | 75/100 | 100/100 | 9,91 giây | 0 | 0 ms |
| Máy tính | 92/100 | 100/100 | 1,84 giây | 0 | 0 ms |

Đo một lần mỗi cấu hình trong điều kiện mô phỏng. Phần tử LCP là img.bars, dùng chung growth.png với img.coin. Ảnh chiếm khoảng 98,5% dung lượng tải di động. Ưu tiên giảm dung lượng ảnh rồi đo lại.

Dùng https://taichinhrorang.ai.studio/ cho canonical trang chủ và mục loc đầu tiên của sitemap. Khi xuất bản sitemap, khai báo trong robots.txt bằng dòng `Sitemap: https://taichinhrorang.ai.studio/sitemap.xml`. Chỉ thêm các trang công khai cần lập chỉ mục.

## Đối chiếu với bản cục bộ

Mục tiêu giả định là giúp người dùng Việt Nam tìm thấy Finora khi muốn theo dõi tài sản ròng theo tháng bằng VND và mở ứng dụng dùng thử. Ưu tiên trang giới thiệu công khai. Bản tiếng Anh là hướng mở rộng nếu có nhu cầu.

**Hai việc nên làm trước** là giảm dung lượng ảnh đầu trang và thống nhất URL mà Finora muốn xuất hiện trên Google. Trang chủ có nội dung HTML đọc được ngay, tiêu đề, mô tả, một H1, ví dụ và ba câu hỏi thường gặp. Không thấy lỗi chặn thu thập trang chủ trên máy cục bộ.

## Phạm vi và bằng chứng

Đã chạy server.mjs trên loopback, không đăng nhập, không nối dữ liệu cá nhân. Kiểm tra HTTP, DOM sau khi chạy JavaScript bằng Chrome, liên kết, hai ngôn ngữ và Lighthouse. Đối chiếu server.cjs, mã nguồn và kiểm thử. Chưa đo dữ liệu người dùng thực, trạng thái lập chỉ mục, từ khóa, CTR, backlink hoặc chuyển đổi trên bản công khai.

| URL | Quan sát cục bộ | Đích đề xuất |
| --- | --- | --- |
| / | 200, HTML tiếng Việt, chưa có canonical | 200, canonical tuyệt đối trỏ chính nó trên tên miền HTTPS chính thức |
| /landing.html | 200, cùng tệp với / | 301 về /, giữ tham số chiến dịch. Nếu cần giữ 200, đặt canonical về / |
| /app và /index.html | 200, cùng tệp ứng dụng | Giữ /app hoạt động, đặt noindex cho cả hai. Chỉ chuyển hướng /index.html khi đã kiểm tra luồng đăng nhập |
| /Finora.html | 200, bản tự chứa có thể mở trực tiếp | Giữ khả năng tải và mở offline, gửi X-Robots-Tag: noindex khi phục vụ qua HTTP |
| /?lang=en | 200, vẫn là tiếng Việt ở trình duyệt mới | Nếu nhắm tới tìm kiếm tiếng Anh, dẫn tới /en/ sau khi tạo trang |
| /en/ | 404 | Chỉ công bố khi nội dung tiếng Anh hoàn chỉnh |
| /robots.txt và /sitemap.xml | 404 | Bổ sung cho bản triển khai công khai |
| /missing và /app/ | 404 | Giữ 404 cho URL lạ. Có thể chuyển /app/ về /app |

Các mục tính năng, demo, FAQ và liên lạc là liên kết trong cùng trang. Không có đích neo bị thiếu ở cả hai ngôn ngữ. Các mục tổng quan, tài sản, lịch sử và mục tiêu là trạng thái trong ứng dụng, không cần đưa vào sitemap.

## Kế hoạch theo thứ tự ưu tiên

### 1. Giảm thời gian hiển thị ảnh đầu trang · Tác động cao, công sức thấp

Một lần chạy Lighthouse mỗi cấu hình trên trang chủ cục bộ, với mô phỏng mặc định của từng cấu hình.

| Cấu hình | Hiệu năng | SEO tự động | LCP | CLS | TBT |
| --- | ---: | ---: | ---: | ---: | ---: |
| Di động | 75/100 | 100/100 | 9,90 giây | 0 | 20 ms |
| Máy tính | 94/100 | 100/100 | 1,68 giây | 0 | 0 ms |

LCP đo thời gian hiển thị phần tử nội dung lớn nhất. Trên di động đó là img.coin. Hai thẻ ảnh ở landing.html dòng 48–49 dùng chung growth.png và Chrome chỉ tải một lần, 1.819.707 trên 1.848.010 byte toàn trang. CLS đo độ dịch chuyển bố cục. TBT đo thời gian luồng chính bị chặn trong bài thử, không thay thế INP của người dùng thực. Điểm SEO tự động không đánh giá đầy đủ trùng URL hay chất lượng nội dung.

- Xuất WebP hoặc AVIF theo nhiều kích thước, giữ tỷ lệ, vùng trong suốt và cách cắt hai lớp trong landing.css. Dùng cùng srcset và sizes cho hai lớp để tránh tải hai biến thể. Thử ngân sách 200 KB cho ảnh di động, kiểm tra độ nét trước khi chốt. Giữ alt rỗng cho phần trang trí và tải ảnh ngay khi mở trang.
- Cập nhật danh sách tệp và MIME trong cả server.mjs và server.cjs. Kiểm tra máy chủ trả 200 đúng kiểu ảnh, kể cả khi mở bản HTML trực tiếp. Bản hiện tại đã tải được ảnh sớm nên ưu tiên giảm số byte trước khi thêm preload.
- Chạy lại ba lần mỗi cấu hình, so sánh trung vị LCP, mục tiêu thử nghiệm dưới 2,5 giây. Kiểm tra riêng dữ liệu thực trên PageSpeed Insights khi đủ mẫu. Mô phỏng cảm ứng cục bộ sau khi bố cục ổn định không thấy cuộn ngang ở 320, 390 và 768 px cho cả VI và EN.

### 2. Tập trung tín hiệu tìm kiếm vào trang chủ · Tác động cao, công sức vừa

server.mjs dòng 51–57 và server.cjs dòng 8 cùng phục vụ các bí danh. Chưa thấy canonical, meta robots hay X-Robots-Tag trên các trang đã kiểm tra. Điều này tạo khả năng công cụ tìm kiếm chọn URL khác mong muốn. Chưa có bằng chứng Google đang lập chỉ mục trùng.

- Dùng một origin công khai cố định cho canonical và sitemap. Không đưa localhost, URL ứng dụng, tham số hoặc fragment vào sitemap. Với một trang đích, sitemap có mức ưu tiên thấp và việc thiếu robots.txt không tự chặn Google.
- Cho phép thu thập trang công khai cùng CSS, JS và ảnh. Để bot đọc được noindex trên ứng dụng. Kiểm soát quyền truy cập dữ liệu riêng bằng xác thực độc lập với SEO.
- landing.js dòng 122 thay liên kết Finora.html bằng /app khi chạy trên web. Đồng bộ liên kết trong HTML trả qua HTTP với /app và giữ Finora.html cho file ngoại tuyến. Không thay đổi đường dẫn đăng nhập khi chưa kiểm tra callback, tham số connect và hash.
- server.test.mjs dòng 58–64 đang kiểm tra các đường dẫn trực tiếp. Nếu chọn chuyển hướng, cập nhật kiểm thử tương ứng. Xác minh mỗi bí danh chỉ qua tối đa một bước chuyển hướng, các URL lạ vẫn trả 404 và /app vẫn mở được.

### 3. Làm rõ công dụng ngay ở đầu trang · Tác động vừa, công sức thấp

H1 ở landing.html dòng 38 là “Rõ tài chính. Vững tương lai.” Đoạn sau giải thích tốt hơn H1. Tiêu đề trang hiện giống ứng dụng và landing.js dòng 80 ghi lại tiêu đề khi tải. Sửa cả hai nơi để tránh bị ghi đè.

| Thành phần | Nội dung đề xuất |
| --- | --- |
| Title | Theo dõi tài sản ròng theo tháng bằng VND \| Finora |
| H1 | Theo dõi tài sản ròng của bạn theo từng tháng |
| Mô tả | Tổng hợp tiền mặt, tiết kiệm, vàng, cổ phiếu và các khoản nợ bằng VND. So sánh tài sản ròng từng tháng với Finora. Dùng thử không cần tài khoản. |
| H2 trước nhóm ba H3 ở dòng 69 | Bạn có thể theo dõi gì với Finora? |

Giữ khẩu hiệu làm dòng phụ. Thêm ví dụ ngay cạnh demo, chẳng hạn “Bạn có 250 triệu đồng tài sản và còn nợ 40 triệu đồng. Tài sản ròng của bạn là 210 triệu đồng.” Ghi rõ đây là ví dụ riêng hoặc sử dụng đúng số trên biểu đồ. Kiểm tra xuống dòng ở 320 px sau khi thay H1.

### 4. Xử lý nhất quán hai ngôn ngữ · Tác động vừa, công sức tùy thị trường

landing.js dòng 77–100 đổi lang, title và văn bản dựa trên localStorage. Chrome xác nhận URL không đổi và meta description vẫn bằng tiếng Việt khi chọn EN.

- Nếu chỉ nhắm Việt Nam, giữ / tiếng Việt mặc định và cập nhật mô tả khi đổi ngôn ngữ. Không cần hreflang cho một URL.
- Nếu nhắm cả tiếng Anh, tạo /en/ với HTML tiếng Anh sẵn có, bao gồm title, mô tả, H1 và FAQ. Mỗi trang tự canonical, khai báo hreflang vi và en hai chiều và dùng liên kết chuyển ngôn ngữ có href. Ưu tiên ngôn ngữ của URL hơn lựa chọn đã lưu. Kiểm tra bằng trình duyệt mới và khi tắt JS.

### 5. Phát triển nội dung và độ tin cậy · Tác động vừa, công sức vừa

Trang hiện có email và FAQ về lưu trong trình duyệt. Bổ sung trang quyền riêng tư giải thích khác biệt giữa lưu cục bộ, đồng bộ tùy chọn và bản sao JSON. Nêu rõ đơn vị vận hành, cách liên hệ, cách xóa dữ liệu đã xác minh. Kiểm tra hộp thư liên hệ trước khi công bố.

Chưa thấy JSON-LD trong DOM trang chủ sau khi chạy JS. Có thể bổ sung WebApplication với tên, URL, ngôn ngữ và thông tin có trên trang. Xác thực trước khi phát hành. Không tự tạo đánh giá hoặc hứa hẹn kết quả nổi bật.

Thử một bài hướng dẫn “Cách tính tài sản ròng cá nhân” với bảng minh họa hai tháng, cách ghi nhận nợ và liên kết tới demo. Sau đó cân nhắc “Mẫu theo dõi tài sản cá nhân theo tháng” nếu có mẫu thật để dùng. Đây là giả thuyết từ khóa, chưa có số liệu nhu cầu. Liên kết hai chiều với trang chủ và tìm cơ hội giới thiệu công cụ qua cộng đồng tài chính cá nhân phù hợp.

## Đo kết quả sau triển khai

1. Kiểm tra HTTPS, biến thể tên miền, mã HTTP và canonical thực tế. Dùng URL Inspection trong Google Search Console cho /, một bí danh và /app. So sánh canonical khai báo với URL Google chọn sau khi thu thập lại.
2. Gửi sitemap và kiểm tra Page Indexing. Đo LCP, INP và CLS thực tế khi đủ dữ liệu. Không suy ra thứ hạng từ điểm Lighthouse.
3. So sánh 28 ngày trước và sau thay đổi theo thiết bị, ngôn ngữ và truy vấn có hoặc không có tên Finora. Theo dõi lượt hiển thị, lượt nhấp, CTR và tỷ lệ khách từ tìm kiếm mở /app. Nếu chưa có số liệu nền, lấy 28 ngày đầu làm mốc. Chỉ ghi sự kiện mở ứng dụng, tránh gửi số dư, khoản nợ hay tên tài sản vào analytics.
