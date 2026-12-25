// @ts-nocheck -- File chạy trên môi trường Deno của Supabase Edge Functions
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const EDU_EMAIL_REGEX = /^[^\s@]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.edu(\.[a-z]{2,})?$/i;

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateSixDigitOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

async function findAuthUserByEmail(
  supabaseAdmin: ReturnType<typeof createClient>,
  email: string
) {
  let page = 1;
  const perPage = 1000;
  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error || !data?.users?.length) return null;
    const hit = data.users.find(
      (u) => (u.email || "").trim().toLowerCase() === email
    );
    if (hit) return hit;
    if (data.users.length < perPage) return null;
    page += 1;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const gasWebhookUrl = Deno.env.get("GAS_OTP_WEBHOOK_URL");

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ ok: false, message: "Thiếu cấu hình Supabase." }, 500);
    }

    const body = await req.json();
    const action = String(body?.action || "");
    const cleanEmail = String(body?.email || "").trim().toLowerCase();

    if (!EDU_EMAIL_REGEX.test(cleanEmail)) {
      return jsonResponse({
        ok: false,
        message: "Chỉ chấp nhận email có đuôi .edu sau @.",
      });
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    if (action === "send") {
      if (!gasWebhookUrl) {
        return jsonResponse({
          ok: false,
          message:
            "Chưa cấu hình GAS_OTP_WEBHOOK_URL trong Supabase Edge Function Secrets.",
        });
      }

      const existingUser = await findAuthUserByEmail(supabaseAdmin, cleanEmail);
      if (!existingUser) {
        return jsonResponse({
          ok: false,
          message: "Tài khoản không thuộc hệ sinh thái của KTXGo.",
        });
      }

      const fortyFiveSecAgo = new Date(Date.now() - 45_000).toISOString();
      const { data: recent } = await supabaseAdmin
        .from("email_otps")
        .select("id")
        .eq("email", cleanEmail)
        .is("consumed_at", null)
        .gte("created_at", fortyFiveSecAgo)
        .limit(1);

      if (recent && recent.length > 0) {
        return jsonResponse({
          ok: false,
          message: "Vui lòng chờ 45 giây trước khi yêu cầu mã OTP mới.",
        });
      }

      const otp = generateSixDigitOtp();
      const otpHash = await sha256Hex(`${cleanEmail}:${otp}`);
      const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();

      const { error: insertErr } = await supabaseAdmin.from("email_otps").insert({
        email: cleanEmail,
        otp_hash: otpHash,
        expires_at: expiresAt,
      });

      if (insertErr) {
        return jsonResponse({ ok: false, message: insertErr.message });
      }

      const mailRes = await fetch(gasWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: cleanEmail,
          otp,
          appName: "KTXGo",
        }),
      });

      if (!mailRes.ok) {
        return jsonResponse({
          ok: false,
          message: `Google Apps Script trả về lỗi HTTP ${mailRes.status}.`,
        });
      }

      return jsonResponse({
        ok: true,
        message: "Đã gửi mã OTP 6 số tới Email .edu của bạn (hiệu lực 5 phút).",
      });
    }

    if (action === "verify") {
      const cleanOtp = String(body?.otp || "").replace(/\s+/g, "").trim();
      if (!cleanOtp) {
        return jsonResponse({ ok: false, message: "Vui lòng nhập mã OTP." });
      }

      const expectedHash = await sha256Hex(`${cleanEmail}:${cleanOtp}`);
      const nowIso = new Date().toISOString();

      const { data: otpRow } = await supabaseAdmin
        .from("email_otps")
        .select("id, otp_hash")
        .eq("email", cleanEmail)
        .is("consumed_at", null)
        .gt("expires_at", nowIso)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!otpRow || otpRow.otp_hash !== expectedHash) {
        return jsonResponse({
          ok: false,
          message: "Mã OTP không đúng hoặc đã hết hạn (5 phút).",
        });
      }

      const existingUser = await findAuthUserByEmail(supabaseAdmin, cleanEmail);
      if (!existingUser) {
        return jsonResponse({
          ok: false,
          message: "Tài khoản không thuộc hệ sinh thái của KTXGo.",
        });
      }

      await supabaseAdmin
        .from("email_otps")
        .update({ consumed_at: nowIso })
        .eq("id", otpRow.id);

      // Chỉ cấp phiên cho tài khoản đã được tạo sẵn trong hệ thống (không tự tạo tài khoản mới)
      const { data: linkData, error: linkErr } =
        await supabaseAdmin.auth.admin.generateLink({
          type: "magiclink",
          email: cleanEmail,
        });

      const tokenHash = linkData?.properties?.hashed_token;
      if (linkErr || !tokenHash) {
        return jsonResponse({
          ok: false,
          message: linkErr?.message || "Không thể tạo phiên đăng nhập.",
        });
      }

      return jsonResponse({
        ok: true,
        tokenHash,
        message: "Xác thực OTP thành công!",
      });
    }

    return jsonResponse({ ok: false, message: "Action không hợp lệ." }, 400);
  } catch (err) {
    return jsonResponse(
      { ok: false, message: (err as Error).message || "Lỗi xử lý OTP." },
      500
    );
  }
});
