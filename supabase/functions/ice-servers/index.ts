// @ts-nocheck -- File chạy trên môi trường Deno của Supabase Edge Functions
// Cấp cấu hình ICE (STUN + TURN có thời hạn nếu cấu hình TURN_SECRET / TURN_URLS trong Secrets)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

async function hmacSha1Base64(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  const bytes = new Uint8Array(sig);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    // S9: Xác thực JWT người gọi trước khi cấp TURN credentials
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!supabaseUrl || !serviceRoleKey || !jwt) {
      return new Response(JSON.stringify({ ok: false, message: "Unauthorized" }), {
        status: 401,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const {
      data: { user },
      error: authErr,
    } = await supabaseAdmin.auth.getUser(jwt);
    if (authErr || !user) {
      return new Response(JSON.stringify({ ok: false, message: "Unauthorized" }), {
        status: 401,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const iceServers: Array<Record<string, unknown>> = [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" },
    ];

    const turnUrlsRaw = Deno.env.get("TURN_URLS");
    const turnSecret = Deno.env.get("TURN_SECRET");
    const turnStaticUser = Deno.env.get("TURN_USERNAME");
    const turnStaticPass = Deno.env.get("TURN_CREDENTIAL");

    let hasTurn = false;
    const ttlSec = 600; // 10 phút
    if (turnUrlsRaw) {
      const urls = turnUrlsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      if (urls.length > 0 && turnSecret) {
        // Ephemeral HMAC-SHA1 TURN credentials (hiệu lực 10 phút, gắn user.id để truy vết)
        const expiry = Math.floor(Date.now() / 1000) + ttlSec;
        const username = `${expiry}:ktxgo:${user.id}`;
        const credential = await hmacSha1Base64(turnSecret, username);
        iceServers.push({ urls, username, credential });
        hasTurn = true;
      } else if (urls.length > 0 && turnStaticUser && turnStaticPass) {
        iceServers.push({ urls, username: turnStaticUser, credential: turnStaticPass });
        hasTurn = true;
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        hasTurn,
        ttlSeconds: ttlSec,
        iceServers,
      }),
      {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        hasTurn: false,
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
        message: (err as Error).message || "ICE config error",
      }),
      {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  }
});
