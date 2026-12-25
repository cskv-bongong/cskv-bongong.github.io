# Bộ kiểm thử app Hồ sơ

Chạy được ngay trên máy, không đụng tới Google Sheet thật: `gas.js` giả lập môi trường
Apps Script (trang tính, Properties, Cache, Drive) trong bộ nhớ, rồi nạp `may-chu/Code.gs` vào đó.

GitHub Actions tự chạy toàn bộ mục dưới đây mỗi lần có thay đổi trong `hosodichvu/`
(xem `.github/workflows/kiem-tra-ho-so.yml`).

## Kiểm thử máy chủ (chỉ cần Node)

```
cd hosodichvu/kiem-thu
node api-test.js ../may-chu/Code.gs        # quy trình hồ sơ, quyền, ngày tháng, đồng bộ
node pre-test.js ../may-chu/Code.gs        # hồ sơ thiếu
node dinh-kem/file-test.js ../may-chu/Code.gs
node muc-c-test.js ../may-chu/Code.gs      # khóa hồ sơ đã trả, xóa thủ tục kèm hồ sơ thiếu
node chot-test.js                          # chốt tiền bàn giao phần chi
node doi-loai-test.js                      # đổi loại hồ sơ trong cùng nhóm
node ngay-lam-viec-test.js                 # hạn trả theo ngày làm việc
```

## Kiểm thử giao diện (cần Playwright)

`server.js` dựng một máy chủ thử: phục vụ `index.html` với địa chỉ API trỏ về bản Apps Script
giả lập trong bộ nhớ.

```
cd hosodichvu/kiem-thu
node server.js .. ../may-chu/Code.gs 8800 &
node ui-test.js
```

Ảnh chụp màn hình lưu ở `shots/`, đổi bằng biến môi trường `SHOT_DIR`.

**Phải khởi động lại `server.js` trước mỗi lần chạy**: dữ liệu nằm trong bộ nhớ, chạy lại trên
máy chủ cũ sẽ trượt vài mục vì dữ liệu của lần trước còn tồn.

`pre-ui-test.js` (cổng 8801), `doi-loai-ui-test.js` (8802), `ngay-popup-in-test.js` (8803) và
`luu-ngam-ui-test.js` (8804: lưu ngầm, mất mạng, lưu hỏng) chạy tay theo cùng cách.
Đo độ lag: xem đầu file `do-lag.js`.
`dinh-kem/dien-thoai-test.js` cần có sẵn hồ sơ đã đính kèm file nên phải tự tải file lên trước,
hiện chưa chạy tự động được.
