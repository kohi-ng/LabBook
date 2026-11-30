# Prompt 7 — Bộ hiển thị và trình chiếu bài học v1

Thêm bộ hiển thị nội dung dạng plugin và màn hình đọc từng mục cho Unit v1, sử dụng dữ liệu từ Firestore. Trải nghiệm ưu tiên mỗi lần một section trên Mobile; chế độ xem toàn bài dùng trên PC.

## 1. Markdown, LaTeX và registry block

- Tải KaTeX 0.16.11 đã ghim từ jsDelivr; nếu CDN chưa sẵn sàng, công thức vẫn hiển thị bằng văn bản an toàn.
- Parser Markdown dựng DOM trực tiếp, không dùng `innerHTML`; hỗ trợ đoạn, heading, danh sách, trích dẫn, code có sao chép, bảng cuộn ngang, LaTeX khối/nội tuyến và link HTTPS an toàn.
- Registry cung cấp `registerBlock`, `renderBlock`, `listRegisteredBlocks` và đăng ký các block v1: `text`, `callout`, `formula`, `steps`, `quiz`, `image`. Block không biết loại dùng fallback trung tính.
- `steps` có tiến độ RAM tạm thời; quiz phản hồi tại chỗ; ảnh có kiểm tra URL và lightbox accessible; công thức/code có thao tác sao chép.

## 2. Trình chiếu Unit

- Tải bài theo route `#/u/:unitId/:sectionIdx?`; mặc định section 0, kiểm tra biên, có tải/lỗi/thử lại/không tìm thấy. Bản nháp chỉ hiển thị cho Admin và có lối tắt sửa JSON.
- Thanh section sticky dưới Topbar có tab cuộn ngang, trạng thái đã ghé qua, điều hướng trước/sau và tiến độ; khi rời Unit, dọn subbar, TOC và listener bàn phím.
- Đầu bài hiển thị breadcrumb, code, mode, tiêu đề, mô tả và tags. Mặc định đọc từng section; PC có thể chọn toàn bài, lưu tùy chọn qua `js/core/storage.js`; tài liệu dạng ebook ưu tiên toàn bài trên PC.
- TOC đồng bộ mục đang đọc; chế độ toàn bài hỗ trợ nhảy tới anchor. Phím trái/phải trên PC chuyển mục khi không focus vào điều khiển và không có dialog.

## 3. Giao diện và nghiệm thu

- Vùng đọc tối đa 760px, bảng và công thức cuộn riêng, không tạo thanh đáy cố định. Tôn trọng token màu, focus-visible và reduced-motion.
- Chạy `npm test` gồm isolation, validator và kiểm tra logic parser/registry trong Node.
- Thử nhanh bằng Admin/JSON Studio: nạp `examples/hpt-c02-u01.json` hoặc `examples/hvc-c01-u01.json`, lưu/xuất bản rồi mở bài. Kiểm tra ở viewport 375px và 1280px.
