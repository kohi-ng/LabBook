# LabBook — Quy tắc cố định cho mọi thay đổi

## Dự án
LabBook là web app thư viện học liệu JSON-driven, giao diện tối giản, tối ưu Mobile và PC.
Đây là dự án ĐỘC LẬP, phát triển trên nhánh `feat/v1-foundation` do nhánh làm việc hiện tại. Nền ban đầu là LabMana Simple-Version, nay được giữ lại ở git tag `labmana-base`.
Chỉ đọc mã cũ khi cần bằng `git show labmana-base:<đường-dẫn>` để học ý tưởng. Không copy nguyên file, không khôi phục file cũ vào cây làm việc.

## Cô lập tuyệt đối với LabMana
- Không dùng chuỗi "labmana" (mọi kiểu viết hoa/thường) trong mã nguồn ngoài `docs/`, `README.md`, `.github/`.
- Không dùng firebaseConfig hoặc projectId của LabMana (`labmana-ecd8e`).
- LabMana và LabBook cùng origin `kohi-ng.github.io`, nên localStorage dùng chung. Mọi key localStorage/sessionStorage phải đi qua `js/core/storage.js` (tiền tố `labbook_`). Cấm gọi trực tiếp `localStorage`, `sessionStorage` ở nơi khác.
- IndexedDB tên `labbook-db`. Firebase app name `labbook`. Cache Service Worker (nếu có) tên `labbook-v1-*`.

## Kỹ thuật
- Vanilla HTML/CSS/JS, ES Modules, KHÔNG build step, KHÔNG framework, chạy thẳng trên GitHub Pages.
- App chạy ở đường dẫn con `/LabBook/`: dùng **đường dẫn tương đối** (`css/...`, `js/...`), KHÔNG bắt đầu bằng `/`.
- Firebase Web SDK modular, ghim phiên bản 10.12.2 từ `https://www.gstatic.com/firebasejs/10.12.2/...`.
- Thư viện CDN khác phải ghim phiên bản cụ thể, không dùng `latest`.
- Chuỗi hiển thị cho người dùng bằng tiếng Việt. Tên biến, hàm, file bằng tiếng Anh.
- Không dùng `innerHTML` với dữ liệu động. Dùng `textContent` hoặc helper `h()` trong `js/ui/dom.js`.
- Không dùng inline event handler (`onclick="..."`).
- Mọi thao tác Firebase phải có `try/catch` và thông báo lỗi dễ hiểu.

## UI/UX
- Nền sáng, sạch, tương phản rõ, font Inter, KHÔNG có yếu tố trang trí gây xao nhãng.
- **KHÔNG có bottom navigation** và không có phần tử cố định ở đáy màn hình.
- Mobile: chỉ mục ở đầu màn hình, mỗi lần hiển thị đúng một mục con, không cuộn dài.
- PC (≥1024px): cây mục lục bên trái, nội dung ở giữa, bố cục thoáng.
- Tap target tối thiểu 44px, có `:focus-visible`, tôn trọng `prefers-reduced-motion`, xử lý `safe-area-inset-*`.

## Phạm vi Giai đoạn 1
Chỉ làm: Auth + RBAC, Library Home, JSON Importer/Validator, Basic Renderer v1.
KHÔNG làm: cyberbook, test/highend_test, ebook_outsource, AI, Agentic Mode, tiến độ học tập.
