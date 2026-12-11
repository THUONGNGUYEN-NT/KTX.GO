# BÁO CÁO KIỂM TOÁN HỆ THỐNG GỌI ĐIỆN KTXGO (`CALL_SYSTEM_AUDIT.md`)

## 1. Kiến trúc thực tế của repository
- **Frontend / App:** Next.js 15 (`output: "export"`, deploy tĩnh lên GitHub Pages), React 19, TypeScript, Tailwind CSS v4, PWA (`public/sw.js`).
- **Backend / Database / Realtime / Auth:** **Supabase** (PostgreSQL + Row Level Security + `SECURITY DEFINER` RPCs + Supabase Auth + Supabase Realtime WebSocket Broadcast/Postgres Changes + Supabase Edge Functions Deno: `email-otp`, `nvidia-ai`, `send-push`, `ice-servers`).
- *Lưu ý:* Dự án thực tế không sử dụng Python/FastAPI/SQLAlchemy/SQL Server như giả định ban đầu, nên toàn bộ thiết kế đã được chuẩn hóa trực tiếp trên kiến trúc Supabase + Next.js hiện có.

## 2. Bảng kiểm toán hiện trạng trước khi nâng cấp

| Hạng mục | Hiện trạng trước nâng cấp | Vấn đề phát hiện | Hướng xử lý đã triển khai |
|---|---|---|---|
| Khởi tạo cuộc gọi | `ChatRoom.tsx:handleStartCall` chạy thuần trên client | Chưa có bản ghi tập trung `call_id`, chưa khóa đồng thời, chưa hỗ trợ video, chưa timeout nhỡ | Dùng RPC `initiate_call` (atomic) với `call_type` (`audio`/`video`) + timeout 45s → `missed` |
| Thông báo cuộc gọi đến | `GlobalCallListener.tsx` qua broadcast `user-call-${id}` | Chưa phân biệt loại video/thoại, chưa có avatar, chưa đồng bộ qua DB `calls` | Lắng nghe song song `postgres_changes` bảng `calls` + broadcast + Web Push |
| WebSocket / Signaling | Supabase Realtime Broadcast `webrtc-call-${convId}` | Thiếu xác thực `call_id`, thiếu đồng bộ lại khi mất mạng | Bổ sung `call_id` trong mọi sự kiện + RPC `sync_active_call_state` |
| WebRTC | Hỗ trợ Voice 1:1 (`GainNode x2.2`) | Chưa có Video Call, chưa tách rõ `connecting` với `connected` | Thêm luồng Video Call + chuyển `connected` chỉ khi `pc.connectionState === "connected"` |
| STUN/TURN | Hardcode 2 STUN Google trong `ChatRoom.tsx` | Thiếu TURN server, không có credential động qua server | Tạo Edge Function `ice-servers` cấp STUN + TURN HMAC có thời hạn |
| Push Notification | Đã có `send-push` + `sw.js` + `push_subscriptions` | Cần ghi rõ giới hạn OS khi trình duyệt bị force-close | Bổ sung payload `type: "call"` + tài liệu giới hạn Web/PWA |
| Cuộc gọi đồng thời | Chưa triển khai | A, C, D gọi B cùng lúc sẽ cùng đổ chuông và ghi đè | Dùng `pg_advisory_xact_lock` trong `initiate_call` → chỉ 1 người giữ quyền, người sau nhận `busy` |
| Đa thiết bị | Chưa triển khai (`KtxGoDashboard` còn đá phiên cũ) | Một tài khoản không gọi/nghe được trên 2 máy | Tạo `user_devices` + `call_device_sessions` + RPC `accept_call` nguyên tử |
| Lịch sử cuộc gọi | Chỉ ghi dòng text `📞 ...` trong `messages` | Không lọc được đi/đến/nhỡ/từ chối/bận theo thời lượng | Tạo bảng `calls` + giao diện Lịch sử cuộc gọi trong `ActivityHistory.tsx` |
| Bảo mật | Tin tưởng payload broadcast từ client | Thiếu rate-limit, thiếu kiểm tra `auth.uid()` cho `call_id` | Mọi chuyển trạng thái đi qua RPC `SECURITY DEFINER`, rate-limit 6 lần/60s, khóa chuyến quá 2h |
| Giao diện | Có Voice Call UI đẹp | Thiếu Video UI, thiếu avatar, chưa hiện rõ `Tên (Chủ xe/Đi nhờ)` | Thêm Video PiP + nút tắt/đổi cam + hiện `Tên (Chủ xe/Đi nhờ)` |
