// @ts-nocheck -- File chạy trên môi trường Deno của Supabase Edge Functions
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const vapidPublicKey =
      Deno.env.get("VAPID_PUBLIC_KEY") ||
      "BJxdLgofqzL6DaqyANN-x-4y2oPjZbQA0EFTbqfW1xVvJOr7QkcV0f01Wix0OrESaXiYEeWeXYuf47SCj_-y5D4";
    const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
    const vapidSubject =
      Deno.env.get("VAPID_SUBJECT") || "mailto:admin@vnuhcm.edu.vn";

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ ok: false, message: "Thiếu cấu hình Supabase." }, 500);
    }
    if (!vapidPrivateKey) {
      return jsonResponse({
        ok: false,
        skipped: true,
        message: "Chưa cấu hình VAPID_PRIVATE_KEY trong Edge Function Secrets.",
      });
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    const body = await req.json();
    const recipientUserId = String(body?.recipientUserId || "").trim();
    const title = String(body?.title || "KTXGo");
    const messageBody = String(body?.body || "Bạn có thông báo mới trên KTXGo");
    const url = String(body?.url || "/");
    const tag = String(body?.tag || "ktxgo-push");
    const type = String(body?.type || "message");

    if (!recipientUserId) {
      return jsonResponse({ ok: false, message: "Thiếu recipientUserId." }, 400);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: subs, error: subErr } = await supabaseAdmin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", recipientUserId);

    if (subErr) {
      return jsonResponse({ ok: false, message: subErr.message }, 500);
    }
    if (!subs || subs.length === 0) {
      return jsonResponse({ ok: true, sent: 0, message: "Người nhận chưa bật Web Push." });
    }

    const payload = JSON.stringify({
      title,
      body: messageBody,
      url,
      tag,
      type,
    });

    let sentCount = 0;
    const expiredIds: string[] = [];

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload
          );
          sentCount += 1;
        } catch (err) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            expiredIds.push(sub.id);
          }
        }
      })
    );

    if (expiredIds.length > 0) {
      await supabaseAdmin
        .from("push_subscriptions")
        .delete()
        .in("id", expiredIds);
    }

    return jsonResponse({ ok: true, sent: sentCount, cleaned: expiredIds.length });
  } catch (err) {
    return jsonResponse(
      { ok: false, message: (err as Error).message || "Lỗi gửi Web Push." },
      500
    );
  }
});
