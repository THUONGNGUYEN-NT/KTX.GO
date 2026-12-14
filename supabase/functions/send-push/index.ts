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

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // S3: Xác thực người gọi bằng JWT
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!jwt) {
      return jsonResponse({ ok: false, message: "Unauthorized" }, 401);
    }
    const {
      data: { user: caller },
      error: authErr,
    } = await supabaseAdmin.auth.getUser(jwt);
    if (authErr || !caller) {
      return jsonResponse({ ok: false, message: "Unauthorized" }, 401);
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    const body = await req.json();
    const recipientUserId = String(body?.recipientUserId || "").trim();
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!UUID_RE.test(recipientUserId)) {
      return jsonResponse({ ok: false, message: "recipientUserId không hợp lệ." }, 400);
    }

    // Chỉ cho gửi nếu người gửi và người nhận có chung hội thoại (hoặc người gửi là ADMIN)
    if (caller.id !== recipientUserId) {
      const { data: callerProf } = await supabaseAdmin
        .from("profiles")
        .select("role")
        .eq("id", caller.id)
        .maybeSingle();

      if (callerProf?.role !== "ADMIN") {
        const { count } = await supabaseAdmin
          .from("conversations")
          .select("id", { count: "exact", head: true })
          .or(
            `and(driver_id.eq.${caller.id},passenger_id.eq.${recipientUserId}),and(driver_id.eq.${recipientUserId},passenger_id.eq.${caller.id})`
          );
        if (!count) {
          return jsonResponse({ ok: false, message: "Forbidden" }, 403);
        }
      }
    }

    const rawUrl = String(body?.url || "/").trim();
    const url = /^\/(?!\/)/.test(rawUrl) ? rawUrl.slice(0, 200) : "/";
    const title = String(body?.title || "KTXGo").slice(0, 80);
    const messageBody = String(body?.body || "Bạn có thông báo mới trên KTXGo").slice(0, 200);
    const tag = String(body?.tag || "ktxgo-push").slice(0, 64);
    const type = String(body?.type || "message").slice(0, 32);

    const { data: subs, error: subErr } = await supabaseAdmin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", recipientUserId);

    if (subErr) {
      console.error("push_subscriptions query error:", subErr.message);
      return jsonResponse({ ok: false, message: "Không thể gửi thông báo lúc này." }, 500);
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
