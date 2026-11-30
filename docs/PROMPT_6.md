# Prompt 6 — Quản trị và JSON Studio

Xây dựng khu vực Admin và trình nhập, chỉnh sửa, kiểm định, xuất JSON bài học trên `feat/v1-foundation`. Prompt này nối giao diện với validator và tầng Firestore hiện có; chưa triển khai trình chiếu Unit thật.

## 1. Router và quyền truy cập

- Hỗ trợ `#/admin/import/:unitId?` để mở JSON của bài có sẵn.
- Mọi route `#/admin*` đều được bảo vệ trong `js/main.js`; người không phải Admin được chuyển về `#/` và nhận thông báo tiếng Việt.
- Cung cấp luồng làm mới catalog sau thao tác lưu/xóa: xóa cache, đọc catalog mới từ Firestore, rồi đồng bộ `#toc` và dữ liệu tìm kiếm.

## 2. Khung Admin và danh sách bài

- Khung Admin có hai tab: `#/admin` và `#/admin/import`, đánh dấu tab hiện tại bằng `aria-current="page"`.
- Danh sách lấy cả bài nháp và đã xuất bản qua `listAllUnitsForAdmin()`, có lọc trạng thái, môn học, mã và tiêu đề.
- Mỗi bài hiển thị mã, tiêu đề, môn/chương, mode, trạng thái và số mục con; có thao tác xem, sửa JSON, tải JSON sạch và xóa.
- Xóa yêu cầu xác nhận bằng dialog accessible; sau khi xóa phải tải lại danh sách và đồng bộ catalog/TOC.
- Bao gồm trạng thái tải, lỗi kèm thử lại và danh sách rỗng kèm lối tắt nhập bài.

## 3. JSON Studio

- Hỗ trợ tạo bài mới và sửa bài theo `unitId`; bỏ metadata Firestore khỏi JSON trong trình soạn thảo và không cho đổi ID khi sửa.
- Có tải tệp `.json`, nạp hai bài mẫu qua đường dẫn tương đối, định dạng JSON và xóa nội dung.
- Kiểm định tự động sau 300 ms và theo nút kiểm tra; hiển thị dung lượng so với `MAX_UNIT_BYTES`, lỗi theo path, cảnh báo, và xem trước môn/chương/bài/sections/blocks.
- Chỉ cho lưu khi JSON hợp lệ. Lưu nháp đặt `status: "draft"`; xuất bản đặt `status: "published"`. Khóa thao tác trong lúc lưu và hiển thị liên kết mở bài hoặc trở về danh sách sau khi thành công.
- Sau lưu, làm mới catalog và TOC; thông báo khi có bản lưu phiên bản trước.

## 4. Giao diện và ràng buộc

- Mobile xếp dọc; từ 1024px trình soạn thảo và kiểm định đặt cạnh nhau. Giới hạn khung Admin ở 960px, tránh tràn ngang và bảo đảm tap target ít nhất 44px.
- Dùng token CSS, focus-visible và reduced-motion hiện có; không thêm bottom navigation hoặc thanh cố định đáy màn hình.
- DOM động được tạo bằng `h()`/`textContent`; không dùng `innerHTML`, inline event handler hoặc truy cập trực tiếp local/session storage. Mọi đường dẫn ứng dụng là tương đối.
- Chạy `npm test` để xác nhận isolation và validator hiện có.
