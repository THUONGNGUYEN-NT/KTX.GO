import { createClient } from "@supabase/supabase-js";

/**
 * Supabase Admin client dùng SERVICE_ROLE_KEY (chỉ dùng phía server: Server Actions / Route Handlers).
 * Cần thiết để cập nhật điểm uy tín, khóa tài khoản đối phương khi xử lý No-Show,
 * hoặc duyệt đơn khiếu nại ở trang Admin.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env.local"
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
