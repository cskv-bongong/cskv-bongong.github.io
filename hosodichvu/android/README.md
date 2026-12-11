# Đóng gói APK "Hồ sơ"
App Android mở trang https://cskv-bongong.github.io/hosodichvu/ (giao diện cập nhật trên web là app tự nhận).

GitHub Actions (`.github/workflows/build-apk.yml`) tự đóng gói khi thư mục này thay đổi, hoặc bấm **Run workflow** ở tab Actions.

## Tự ký APK
Khóa ký KHÔNG để trong kho này. Khóa nằm trong **Settings → Secrets and variables → Actions** của kho:
- `HOSO_KEYSTORE_B64`: file khóa (alias `hoso`) đổi sang chữ base64
- `HOSO_KEYSTORE_PASS`: mật khẩu kho khóa
- `HOSO_KEY_PASS`: mật khẩu khóa (bỏ trống nếu giống mật khẩu kho khóa)

Có đủ khóa thì mỗi lần chạy sẽ ký APK, kiểm tra đúng chứng chỉ "Ho so" của bản 1.1 (sai khóa thì dừng), rồi:
- lưu `ho-so-da-ky` ở mục **Artifacts** của lần chạy (30 ngày);
- khi chạy ở nhánh `main`: đăng lên **Releases**. Link tải luôn là bản mới nhất:
  https://github.com/cskv-bongong/cskv-bongong.github.io/releases/latest/download/ho-so.apk

Ra bản mới: tăng `versionCode`/`versionName` ở bước "Tao du an Android" để điện thoại cài đè bản cũ.

Bản 1.1 cũ (đã ký) vẫn ở `../ho-so.apk`.
