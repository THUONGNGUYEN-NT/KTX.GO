# QUY TRÌNH VÀ VÒNG ĐỜI CUỘC GỌI (`CALL_FLOW.md`)

## 1. Vòng đời 11 trạng thái tập trung (`calls.call_status`)
- `initiating` → `ringing` → `accepted` → `connecting` → `connected` → `ended`
- Các nhánh kết thúc sớm: `rejected`, `busy`, `missed`, `cancelled`, `failed`.

## 2. Luồng xử lý chi tiết
1. **Khởi tạo (`initiate_call`):** Kiểm tra `auth.uid()`, quyền thuộc hội thoại, quy tắc đóng sau 2 giờ, rate-limit (tối đa 6 lần/60s). Dọn các cuộc gọi ma quá 60s. Dùng `pg_advisory_xact_lock` kiểm tra xem người gọi hoặc người nhận có cuộc gọi active nào không; nếu bận → tạo bản ghi `busy` và trả về thông báo bận. Nếu rảnh → tạo `calls` trạng thái `ringing` + tạo `call_device_sessions` cho các thiết bị đang online của người nhận.
2. **Đổ chuông đa thiết bị:** Cả bảng `calls` (Realtime `INSERT`) và kênh broadcast `user-call-${peerId}` cùng thông báo đến mọi thiết bị của người nhận, kèm Web Push (`send-push`). Sau 45s không nghe → tự động chuyển `missed`.
3. **Chấp nhận nguyên tử (`accept_call`):** Thiết bị đầu tiên bấm **Nghe máy** khóa `call_id` và chuyển `ringing` → `accepted`, gán `accepted_device_id`. Thiết bị còn lại nhận sự kiện UPDATE qua Realtime, đánh dấu `answered_elsewhere`, tắt chuông và đóng popup.
4. **Thiết lập WebRTC (`connecting` → `connected`):** Hai bên lấy ICE servers từ `ice-servers`, trao đổi `offer`/`answer`/`ice-candidate`. Chỉ khi `pc.connectionState === "connected"` (hoặc `iceConnectionState === "connected" | "completed"`) mới chuyển sang `connected` và bắt đầu tính giờ gọi.
5. **Kết thúc (`ended` / `failed`):** RPC `transition_call_state` tính `duration_seconds` từ `connected_at` tới `ended_at` và lưu lịch sử vào `public.calls`.
