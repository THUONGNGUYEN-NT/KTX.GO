import { createClient } from "@/lib/supabase/client";

export interface WebPushPayload {
  recipientUserId: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  type?: "message" | "call" | "reminder";
}

/**
 * Gửi thông báo đẩy Web Push (chạy ngầm qua Supabase Edge Function "send-push")
 * để người nhận vẫn thấy thông báo khi đã đóng tab hoặc tắt trình duyệt.
 */
export async function triggerWebPush(payload: WebPushPayload): Promise<void> {
  if (!payload.recipientUserId) return;
  try {
    const supabase = createClient();
    await supabase.functions.invoke("send-push", {
      body: payload,
    });
  } catch {
    // Không làm gián đoạn luồng chat/gọi nếu Edge Function chưa deploy hoặc thiếu VAPID secret
  }
}
