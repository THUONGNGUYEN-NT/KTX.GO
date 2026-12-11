// @ts-nocheck -- File chạy trên môi trường Deno của Supabase Edge Functions
// Cấp cấu hình ICE (STUN + TURN có thời hạn nếu cấu hình TURN_SECRET / TURN_URLS trong Secrets)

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
    if (turnUrlsRaw) {
      const urls = turnUrlsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      if (urls.length > 0 && turnSecret) {
        // Ephemeral HMAC-SHA1 TURN credentials (hiệu lực 1 giờ)
        const ttlSec = 3600;
        const expiry = Math.floor(Date.now() / 1000) + ttlSec;
        const username = `${expiry}:ktxgo`;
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
        ttlSeconds: 3600,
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
