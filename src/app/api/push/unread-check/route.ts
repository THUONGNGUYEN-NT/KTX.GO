import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Mục 4 (PWA Web Push): Kiểm tra các tin nhắn đầu tiên trong Box Chat
 * chưa được đọc sau 3 phút để kích hoạt gửi Web Push (gọi từ Cron / Edge Function).
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const threeMinutesAgo = new Date(Date.now() - 3 * 60_000).toISOString();

  const { data: unreadMessages, error } = await admin
    .from("messages")
    .select(
      `
      id, conversation_id, sender_id, content, created_at,
      conversation:conversations!inner(driver_id, passenger_id)
    `
    )
    .eq("is_read", false)
    .lte("created_at", threeMinutesAgo)
    .limit(50);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const notifications = await Promise.all(
    (unreadMessages || []).map(async (msg) => {
      const conv = msg.conversation as unknown as {
        driver_id: string;
        passenger_id: string;
      };
      const recipientId =
        msg.sender_id === conv.driver_id ? conv.passenger_id : conv.driver_id;

      const { data: subs } = await admin
        .from("push_subscriptions")
        .select("endpoint, p256dh, auth")
        .eq("user_id", recipientId);

      return {
        messageId: msg.id,
        conversationId: msg.conversation_id,
        recipientId,
        subscriptionCount: subs?.length ?? 0,
        url: `/chat/${msg.conversation_id}`,
      };
    })
  );

  return NextResponse.json({
    ok: true,
    pendingCount: notifications.length,
    notifications,
  });
}
