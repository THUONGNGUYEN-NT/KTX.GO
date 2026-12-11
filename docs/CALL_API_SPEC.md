# ĐẶC TẢ API, RPC VÀ SỰ KIỆN REALTIME (`CALL_API_SPEC.md`)

## 1. PostgreSQL RPCs (`public.*`, xác thực qua `auth.uid()`)
- `register_user_device(p_device_id text, p_platform text, p_user_agent text)`: Đăng ký/cập nhật thiết bị online.
- `unregister_user_device(p_device_id text)`: Đánh dấu thiết bị offline khi đăng xuất.
- `initiate_call(p_conversation_id uuid, p_call_type text, p_device_id text) -> jsonb`: Khởi tạo cuộc gọi `audio` hoặc `video` với Atomic Reservation.
- `accept_call(p_call_id uuid, p_device_id text) -> jsonb`: Chấp nhận nguyên tử (trả `answered_elsewhere` cho thiết bị đến sau).
- `transition_call_state(p_call_id uuid, p_next_status text, p_reason text) -> jsonb`: Chuyển trạng thái hợp lệ (`connecting`, `connected`, `rejected`, `cancelled`, `missed`, `failed`, `ended`).
- `sync_active_call_state() -> jsonb`: Trả về cuộc gọi đang hoạt động của user hiện tại để đồng bộ sau mất mạng/chuyển thiết bị.

## 2. Supabase Edge Functions
- `POST /functions/v1/ice-servers`: Trả về `{ ok, hasTurn, ttlSeconds, iceServers }`.
- `POST /functions/v1/send-push`: Gửi Web Push VAPID tới tất cả `push_subscriptions` của `recipientUserId`.

## 3. Sự kiện Realtime Broadcast
- Kênh `user-call-${userId}`:
  - `incoming-call`: `{ callId, conversationId, from, callerName, callerAvatar, callType }`
  - `call-cancel`: `{ callId, conversationId, from }`
- Kênh `webrtc-call-${conversationId}` (`webrtc-signal`):
  - `call-ring`, `call-accept`, `offer`, `answer`, `ice-candidate`, `call-end` (đều kèm `callId` và `from`).
- Kênh `db-calls-receiver-${userId}` (`postgres_changes` trên `public.calls`): đồng bộ trạng thái đa thiết bị (`accepted_device_id`) và trạng thái kết thúc.
