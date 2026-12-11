# BÁO CÁO KIỂM THỬ HỆ THỐNG GỌI ĐIỆN (`CALL_TEST_REPORT.md`)

## 1. Kiểm thử tự động (`node --test tests/call-system.test.mjs`)
- **Kết quả chạy thực tế:** `5/5` test suite PASS (`0` failed).
- Các nhóm kịch bản đã kiểm chứng:
  - `TC01-TC05`: Vòng đời đầy đủ cuộc gọi `audio`/`video` (`ringing -> accepted -> connecting -> connected -> ended`) và tính đúng thời lượng (`15s`).
  - `TC06-TC08 & TC20`: A, C, D gọi đồng thời tới B (`Promise.all`) → đúng 1 cuộc gọi thành công, 2 cuộc nhận `busy`, không có race condition.
  - `TC09-TC10`: B đăng nhập 2 thiết bị (`phone-B`, `laptop-B`) cùng bấm nghe → chỉ 1 thiết bị thành công, thiết bị còn lại nhận `answered_elsewhere`.
  - `TC14-TC15 & quy tắc 2 giờ`: Chặn cuộc gọi cho chuyến quá 2 giờ sau giờ khởi hành (`closed`), từ chối `call_id` giả mạo (`not_found`) và từ chối người lạ C can thiệp (`forbidden`).
  - `TC19`: Tự động dọn cuộc gọi ma bị treo ở `ringing` quá 60 giây thành `missed`.

## 2. Kiểm tra biên dịch & đóng gói tĩnh
- `npm run typecheck` (`tsc --noEmit`): PASS (`exit code 0`).
- `npm run build` (`next build`): PASS (`exit code 0`, export đầy đủ các route `/`, `/chat`, `/admin`, `/share`, `/design-system`, `/gps-test`).

## 3. Lưu ý kiểm thử thiết bị thật (cần thực hiện sau khi chạy SQL migration `0002_call_system.sql`)
- Kiểm thử thực tế 2 tài khoản trên 2 mạng khác nhau (Wi-Fi và 4G) để xác minh TURN server hoạt động qua NAT đối xứng.
- Kiểm thử từ chối quyền Micro/Camera trên Chrome/Safari di động.
