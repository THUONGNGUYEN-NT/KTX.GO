# KIẾN TRÚC TỔNG THỂ HỆ THỐNG GỌI ĐIỆN (`CALL_SYSTEM_ARCHITECTURE.md`)

## 1. Thành phần hệ thống
1. **Frontend (Next.js 15 + WebRTC):**
   - `GlobalCallListener.tsx`: Lắng nghe cuộc gọi đến trên mọi trang qua Supabase Realtime (`postgres_changes` trên `public.calls` + broadcast `user-call-${uid}`), đồng bộ đa thiết bị và bắn Web Notification.
   - `ChatRoom.tsx`: Điều khiển WebRTC 1:1 (Voice & Video), quản lý camera/micro, khuếch đại âm thanh (`GainNode x2.2`), theo dõi `pc.connectionState` / `iceConnectionState` và xử lý đóng cuộc hội thoại sau 2 giờ.
   - `ActivityHistory.tsx`: Hiển thị lịch sử cuộc gọi đi/đến/nhỡ/từ chối/bận từ bảng `public.calls`.
2. **Backend State & Concurrency (Supabase PostgreSQL RPCs - `0002_call_system.sql`):**
   - `user_devices`: Quản lý các thiết bị đang online của mỗi tài khoản.
   - `calls`: Nguồn chân lý duy nhất (Single Source of Truth) cho vòng đời 11 trạng thái cuộc gọi.
   - `call_device_sessions`: Theo dõi từng thiết bị nhận chuông và thiết bị đầu tiên chấp nhận (`accepted` vs `answered_elsewhere`).
   - `pg_advisory_xact_lock`: Đảm bảo Atomic Reservation khi nhiều người gọi cùng lúc hoặc nhiều thiết bị cùng bấm nghe máy.
3. **Media Relay & Signaling:**
   - **Signaling:** Supabase Realtime WebSocket (`webrtc-call-${conversationId}`, `user-call-${userId}`, `db-calls-receiver-${userId}`).
   - **STUN/TURN:** Edge Function `supabase/functions/ice-servers/index.ts` cấp STUN + TURN HMAC-SHA1 có thời hạn (`ttlSeconds = 3600`), không lộ secret ở frontend.
   - **Web Push:** Edge Function `supabase/functions/send-push/index.ts` + Service Worker `public/sw.js` (`v7`).
