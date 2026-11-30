# Prompt 5 — Library, TOC và Tìm kiếm nhanh

Tiếp tục dự án LabBook trên nhánh `feat/v1-foundation`. Hoàn thiện Trang chính Thư viện (`Library`), cây Mục lục thật trong Drawer/Sidebar (`#toc`) và hộp Tìm kiếm nhanh trên Topbar bằng dữ liệu từ `js/data/catalog.js`. Không làm trang Quản trị/Importer hoặc trình chiếu Unit thật trong prompt này.

## 0. Kiểm tra hiện trạng

Trước khi sửa, xác nhận nhánh `feat/v1-foundation` và đọc các file liên quan: `.github/copilot-instructions.md`, `index.html`, `css/tokens.css`, `css/base.css`, `css/layout.css`, `css/components.css`, `js/main.js`, `js/core/router.js`, `js/core/auth.js`, `js/core/storage.js`, `js/ui/dom.js`, `js/ui/shell.js`, `js/ui/views/library.js` và `js/data/catalog.js`.

## 1. Trang Thư viện

Thay màn hình giữ chỗ trong `js/ui/views/library.js` bằng giao diện đọc dữ liệu thật:

- `#/` hiển thị tất cả môn học; `#/s/:subjectId` lọc đúng môn, có breadcrumb về `#/`, và hiển thị thông báo cùng đường quay lại nếu môn không tồn tại.
- Đặt bộ lọc ở đầu nội dung: chip môn học, chip định dạng khi có ít nhất hai mode và ô lọc tại chỗ theo tiêu đề, code hoặc tags. Tìm không phân biệt hoa/thường hoặc dấu tiếng Việt.
- Hiển thị phân cấp môn → chương → bài. Thẻ bài có code, title, summary tối đa hai dòng, nhãn mode và số sections; điều hướng đến `#/u/{unitId}/0`.
- Mobile dùng danh sách dọc gọn, không tràn ngang và có tap target tối thiểu 44px. Từ 1024px dùng lưới hai cột trong khung tối đa 960px.
- Có trạng thái tải, lỗi Firestore kèm nút thử lại bằng `forceRefresh: true`, và thư viện trống. Admin thấy nút “Nhập bài giảng bằng JSON” đến `#/admin/import`.

## 2. Mục lục Drawer/Sidebar

Tạo `js/ui/toc.js` và nối vào `js/ui/shell.js`:

- Chế độ thư viện/Admin có link “Tất cả môn học”, danh sách môn từ catalog và số bài đã xuất bản; mục hiện tại dùng `aria-current="page"`.
- Admin có nhóm link “Quản trị” và “Nhập JSON”.
- Export `renderCatalogToc({ activeSubjectId, isAdmin })` (có thể nhận thêm dữ liệu và trạng thái tải) và `renderUnitToc({ unit, activeSectionIdx })`. TOC bài học có link về thư viện và các section để Prompt 7 có thể sử dụng.
- Trên mobile, chọn link đóng drawer và mở khóa cuộn nền.

## 3. Tìm kiếm nhanh

Tạo `js/ui/search-modal.js`, bật nút tìm kiếm trên Topbar:

- Nút Topbar, phím `/`, `Ctrl+K` hoặc `Cmd+K` mở hộp tìm kiếm; bỏ qua phím tắt khi focus nằm trong input, textarea, select hoặc contenteditable.
- Modal accessible, đóng bằng Escape, nút Đóng hoặc backdrop, và trả focus về nút mở.
- Chuẩn hóa tiếng Việt bằng NFD, loại dấu kết hợp và ánh xạ `đ/Đ` thành `d`.
- Tìm trên title, code, tags, tên môn và chương từ catalog; gọi `listCatalog()` khi cần và hiển thị tối đa 15 kết quả.
- Kết quả có code, title, đường dẫn môn/chương và nhãn mode. ArrowUp/ArrowDown chọn kết quả; Enter điều hướng đến `#/u/{unitId}/0`.

## 4. Khởi chạy và CSS

- Trong `js/main.js`, sau khi đăng nhập, tải catalog cho TOC và truyền dữ liệu/trạng thái Admin vào Library khi đổi route.
- Cập nhật `css/components.css`, `css/layout.css` theo biến trong `css/tokens.css`; giữ nền sáng, focus-visible rõ, reduced-motion và safe-area.
- Không tạo bottom navigation hoặc phần tử cố định ở đáy màn hình; kiểm tra không tràn ngang ở 375px và 1280px.

## 5. Ràng buộc nghiệm thu

Tuân thủ `.github/copilot-instructions.md`: DOM qua `h()`/`textContent`, không `innerHTML` với dữ liệu động, không inline event handler và không truy cập localStorage trực tiếp. Không triển khai trang Admin/Importer hoặc trình chiếu Unit thật. Chạy `npm test` và báo cáo file tạo/sửa cùng kết quả.
