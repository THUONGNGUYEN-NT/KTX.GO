# HƯỚNG DẪN CẤU HÌNH VÀ TRIỂN KHAI (`CALL_DEPLOYMENT.md`)

## 1. Chạy SQL Migration trên Supabase
1. Mở **Supabase Dashboard → SQL Editor → New query**.
2. Dán toàn bộ nội dung file `supabase/migrations/0002_call_system.sql` và bấm **Run** để tạo các bảng `user_devices`, `calls`, `call_device_sessions`, bật Realtime cho bảng `calls` và tạo 6 hàm RPC nguyên tử.

## 2. Triển khai Edge Functions
1. **`ice-servers` (`supabase/functions/ice-servers/index.ts`):**
   - Deploy hàm `ice-servers` (tắt *Verify JWT with legacy secret* nếu gọi trực tiếp hoặc giữ mặc định khi gọi qua `supabase.functions.invoke`).
   - Để gọi qua mạng 4G/NAT đối xứng ổn định, thêm Secrets:
     - `TURN_URLS` (VD: `turn:your-turn-domain.com:3478,turns:your-turn-domain.com:5349`)
     - `TURN_SECRET` (hoặc `TURN_USERNAME` & `TURN_CREDENTIAL`).
2. **`send-push` (`supabase/functions/send-push/index.ts`):**
   - Deploy hàm `send-push` và thêm Secret `VAPID_PRIVATE_KEY` tương ứng với `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.

## 3. Giới hạn nền tảng Web / PWA cần lưu ý
- Khi tab đang mở hoặc trình duyệt chạy nền có bật Web Push, người dùng nhận được popup cuộc gọi & thông báo đẩy.
- Trên một số hệ điều hành di động (đặc biệt iOS khi force-close trình duyệt hoàn toàn), Web/PWA không thể đánh thức màn hình gọi toàn phần như native CallKit/ConnectionService — người dùng sẽ nhận qua thông báo Web Push chuẩn (nếu thiết bị hỗ trợ).
