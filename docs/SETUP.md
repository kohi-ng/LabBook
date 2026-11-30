# Thiết lập LabBook

1. Tạo một project Firebase **mới** cho LabBook, không dùng project LabMana cũ.
2. Trong project mới, thêm Web app tên **LabBook** và lấy `firebaseConfig`.
3. Bật Google Sign-In trong Authentication.
4. Thêm `kohi-ng.github.io` vào Authorized domains; `localhost` thường đã có sẵn.
5. Tạo Firestore Database ở production mode, chọn region gần Việt Nam.
6. Dán `firebaseConfig` vào `js/config/firebase-config.js`.
7. Đăng nhập bằng Google, copy UID trong menu avatar.
8. Tạo document `admins/{UID}` trong Firestore và thêm một field bất kỳ, ví dụ `note: "owner"`.
9. Publish `firestore.rules`.
10. Bật GitHub Pages với Source = GitHub Actions.

LabBook dùng collection `admins` thay cho custom claims vì quyền truy cập này có thể hoạt động trên Firebase Spark, không cần Cloud Function.

LabBook và LabMana có thể chia cùng origin `kohi-ng.github.io`, nên mọi key localStorage của LabBook phải có tiền tố `labbook_`.
