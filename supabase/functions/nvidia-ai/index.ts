// @ts-nocheck -- File chạy trên môi trường Deno của Supabase Edge Functions
// Supabase Edge Function: nvidia-ai
// Deploy: supabase functions deploy nvidia-ai
// Secret: supabase secrets set NVIDIA_API_KEY=nvapi-your-key-here
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const NVIDIA_ENDPOINT = "https://integrate.api.nvidia.com/v1/chat/completions";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const KTXGO_SYSTEM_PROMPT = `Bạn là Trợ lý AI chính thức của KTXGo - nền tảng kết nối đi chung xe máy nội khu Làng Đại học ĐHQG-HCM (KTX Khu A, KTX Khu B).
Trả lời đi thẳng vào trọng tâm, ngắn gọn, chính xác bằng tiếng Việt dựa trên quy chế KTXGo; dùng văn bản thuần, không dùng ký tự dấu sao (* hoặc **) của Markdown và không thêm câu gợi ý hỏi tiếp:
1. Vai trò Trung tâm Quản lý KTX: Chỉ làm cầu nối thông tin phi thương mại, không thu phí, miễn trừ trách nhiệm tai nạn/tranh chấp; hai sinh viên tự thỏa thuận và chịu trách nhiệm theo Luật Giao thông.
2. Định danh & Bảo mật (NĐ 13/2023): Email .edu + OTP 6 số + ảnh Thẻ sinh viên do Cán bộ KTX duyệt. Chủ xe phải khai báo GPLX (A/A1), Đăng ký xe, Bảo hiểm TNDS và biển số. MSSV băm thành student_id_hash, không lưu SĐT, tối đa 2 thiết bị / tài khoản và online 1 thiết bị tại 1 thời điểm.
3. Quy chế hủy chuyến 3 mốc: Mốc Xanh (>= 30p: không phạt); Mốc Vàng (15 đến < 30p: -0.5đ, lần 2/tháng khóa 3 ngày); Mốc Đỏ (< 15p: -1.0đ + khóa 5 ngày). Quá giờ hẹn khóa nút hủy.
4. Check-in GPS & No-Show: Mở trước 10p và đóng sau 10p so với giờ hẹn, bán kính Haversine <= 200m quanh điểm đón. Có chia sẻ vị trí trực tiếp tiến tới điểm hẹn. Quá 10p nếu 1 bên đã check-in mà bên kia không đến -> báo No-Show (lần 1: -1.5đ + khóa 7 ngày; lần 2: khóa vĩnh viễn). Có quyền gửi ảnh khiếu nại bất khả kháng (hỏng xe/xẹp lốp) trong 2 giờ.
5. Ghép dọc lộ trình & Giới tính: Cho phép đón/xuống dọc tuyến của Chủ xe (điểm xuống không vượt quá điểm cuối). Hỗ trợ lọc cùng giới tính.
6. Box Chat, Gọi Thoại/Video & Đóng hội thoại 2h: Hỗ trợ gọi thoại/video 1:1 qua ID tài khoản (45s không nghe -> nhỡ, đang gọi nơi khác -> máy bận). Tin nhắn thu hồi/xóa ẩn ngay và lưu tạm 30 ngày để Admin đối soát. Quá 2 giờ sau giờ khởi hành (hoặc chuyến hủy/hết hạn) tự động đóng hội thoại, không nhắn/gọi thêm. Link chia sẻ hành trình hết hạn sau 2 giờ.`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  // S9: Xác thực người gọi bằng JWT
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!supabaseUrl || !serviceRoleKey || !jwt) {
    return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), {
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
    return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), {
      status: 401,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const apiKey = Deno.env.get("NVIDIA_API_KEY");
  if (!apiKey) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: "Dịch vụ AI tạm thời chưa sẵn sàng.",
      }),
      { status: 503, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }

  try {
    const body = await req.json();
    const task = body.task as "qa" | "moderate" | "ocr";

    if (task === "qa") {
      const question = String(body.question || "").trim().slice(0, 1000);
      const realtimeContext = String(body.realtimeContext || "").trim().slice(0, 3000);
      const userContent = realtimeContext
        ? `[Dữ liệu KTXGo thời gian thực]: ${realtimeContext}\n\n[Câu hỏi người dùng]: ${question}`
        : question;
      const resp = await fetch(NVIDIA_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "meta/llama-3.1-8b-instruct",
          messages: [
            { role: "system", content: KTXGO_SYSTEM_PROMPT },
            { role: "user", content: userContent },
          ],
          temperature: 0.2,
          max_tokens: 450,
        }),
      });
      const json = await resp.json();
      const answer = json.choices?.[0]?.message?.content;
      if (!resp.ok || !answer) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: json?.detail || json?.error?.message || `NVIDIA API status ${resp.status}`,
          }),
          { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ ok: true, answer }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    if (task === "moderate") {
      const text = String(body.text || "").trim().slice(0, 1500);
      const rawImageUrl = body.imageUrl ? String(body.imageUrl).trim() : null;
      const imageUrl =
        rawImageUrl &&
        (rawImageUrl.startsWith(supabaseUrl) || rawImageUrl.startsWith("data:image/"))
          ? rawImageUrl
          : null;

      const messages = imageUrl
        ? [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `Kiểm duyệt nội dung sau trên app đi chung xe sinh viên KTXGo (phát hiện lừa đảo chuyển khoản trước, chửi thề, quấy rối, hoặc ảnh không phù hợp). Trả về đúng JSON: {"safe": boolean, "reason": string}. Nội dung: "${text}"`,
                },
                { type: "image_url", image_url: { url: imageUrl } },
              ],
            },
          ]
        : [
            {
              role: "system",
              content:
                'Bạn là bộ lọc kiểm duyệt tin nhắn trên KTXGo. Phát hiện lừa đảo (đòi cọc/chuyển khoản trước), ngôn từ xúc phạm, quấy rối, hoặc nội dung nguy hiểm. Trả về đúng JSON: {"safe": boolean, "reason": string}.',
            },
            { role: "user", content: text },
          ];

      const resp = await fetch(NVIDIA_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: imageUrl
            ? "meta/llama-3.2-11b-vision-instruct"
            : "meta/llama-3.1-8b-instruct",
          messages,
          temperature: 0.1,
          max_tokens: 200,
        }),
      });
      const json = await resp.json();
      const raw = json.choices?.[0]?.message?.content;
      if (!resp.ok || !raw) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: json?.detail || json?.error?.message || `NVIDIA API status ${resp.status}`,
          }),
          { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }
      const match = raw.match(/\{[\s\S]*\}/);
      const parsed = match ? JSON.parse(match[0]) : { safe: true, reason: "" };
      return new Response(JSON.stringify({ ok: true, ...parsed }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    if (task === "ocr") {
      const imageDataUrl = String(body.imageDataUrl || "");
      const mode = body.mode as "STUDENT_CARD" | "VEHICLE_PLATE";
      const prompt =
        mode === "STUDENT_CARD"
          ? 'Trích xuất thông tin từ ảnh Thẻ sinh viên Việt Nam. Trả về đúng JSON: {"fullName": string, "studentId": string}. Nếu không rõ thì để chuỗi rỗng.'
          : 'Trích xuất thông tin từ ảnh xe máy / biển số xe Việt Nam. Trả về đúng JSON: {"licensePlate": string, "vehicleDesc": string}. Ví dụ: {"licensePlate": "59X1-123.45", "vehicleDesc": "Vision Trắng"}.';

      const resp = await fetch(NVIDIA_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "meta/llama-3.2-11b-vision-instruct",
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                { type: "image_url", image_url: { url: imageDataUrl } },
              ],
            },
          ],
          temperature: 0.1,
          max_tokens: 200,
        }),
      });
      const json = await resp.json();
      const raw = json.choices?.[0]?.message?.content;
      if (!resp.ok || !raw) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: json?.detail || json?.error?.message || `NVIDIA API status ${resp.status}`,
          }),
          { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }
      const match = raw.match(/\{[\s\S]*\}/);
      const parsed = match ? JSON.parse(match[0]) : {};
      return new Response(JSON.stringify({ ok: true, data: parsed }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ ok: false, error: "Invalid task" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: (err as Error).message }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }
});
