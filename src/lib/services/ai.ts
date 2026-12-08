import { createClient } from "@/lib/supabase/client";

const BANNED_PATTERNS = [
  /chuyển khoản trước/i,
  /đặt cọc trước/i,
  /gửi tiền cọc/i,
  /lừa đảo/i,
  /\b(đm|vcl|vl|cc|clm)\b/i,
];

export interface ModerationResult {
  safe: boolean;
  reason: string;
  source: "nvidia" | "local";
}

/**
 * Kiểm duyệt tự động tin nhắn, báo cáo vi phạm hoặc ảnh minh chứng qua NVIDIA NIM (Edge Function),
 * tự động fallback về bộ lọc quy tắc cục bộ nếu chưa deploy Edge Function.
 */
export async function moderateContentWithAi(
  text: string,
  imageUrl?: string | null
): Promise<ModerationResult> {
  // Kiểm tra nhanh cục bộ trước
  for (const pat of BANNED_PATTERNS) {
    if (pat.test(text)) {
      return {
        safe: false,
        reason:
          "Nội dung có dấu hiệu yêu cầu đặt cọc trước hoặc ngôn từ không phù hợp trên KTXGo.",
        source: "local",
      };
    }
  }

  try {
    const supabase = createClient();
    const { data, error } = await supabase.functions.invoke("nvidia-ai", {
      body: { task: "moderate", text, imageUrl: imageUrl || undefined },
    });
    if (!error && data?.ok) {
      return {
        safe: Boolean(data.safe),
        reason: data.reason || "",
        source: "nvidia",
      };
    }
  } catch {
    // Fallback to local rule result
  }

  return { safe: true, reason: "Nội dung hợp lệ.", source: "local" };
}

export interface OcrResult {
  ok: boolean;
  message: string;
  data?: {
    fullName?: string;
    studentId?: string;
    licensePlate?: string;
    vehicleDesc?: string;
  };
}

/**
 * Trích xuất thông tin từ ảnh Thẻ sinh viên hoặc Biển số xe bằng NVIDIA NIM Vision.
 */
export async function extractInfoFromImage(
  file: File,
  mode: "STUDENT_CARD" | "VEHICLE_PLATE"
): Promise<OcrResult> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 800;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Canvas error"));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.75));
      };
      img.onerror = () => reject(new Error("Không đọc được ảnh."));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
    reader.readAsDataURL(file);
  });

  try {
    const supabase = createClient();
    const { data, error } = await supabase.functions.invoke("nvidia-ai", {
      body: { task: "ocr", imageDataUrl: dataUrl, mode },
    });

    if (!error && data?.ok && data?.data) {
      return {
        ok: true,
        message: "Đã trích xuất thông tin từ ảnh bằng NVIDIA Vision AI.",
        data: data.data,
      };
    }
  } catch {
    // Edge function not deployed yet
  }

  return {
    ok: false,
    message:
      "Chức năng trích xuất ảnh tự động cần deploy Supabase Edge Function (nvidia-ai) kèm NVIDIA_API_KEY. Bạn vui lòng nhập tay thông tin bên dưới.",
  };
}

/**
 * Trợ lý AI hỏi đáp quy chế KTXGo (ưu tiên NVIDIA NIM, fallback tri thức quy chế chuẩn).
 */
export async function askKtxGoAssistant(question: string): Promise<{
  answer: string;
  source: "nvidia" | "local";
}> {
  const q = question.trim();
  if (!q) {
    return { answer: "Bạn hãy nhập câu hỏi về quy chế KTXGo.", source: "local" };
  }

  try {
    const supabase = createClient();
    const { data, error } = await supabase.functions.invoke("nvidia-ai", {
      body: { task: "qa", question: q },
    });
    if (
      !error &&
      data?.ok &&
      data?.answer &&
      data.answer !== "Không có phản hồi."
    ) {
      return { answer: data.answer, source: "nvidia" };
    }
  } catch {
    // Fallback to built-in KTXGo knowledge base
  }

  const lower = q.toLowerCase();
  if (lower.includes("hủy") || lower.includes("phạt")) {
    return {
      source: "local",
      answer:
        "Quy chế hủy chuyến 3 mốc: Hủy trước từ 30 phút trở lên (Mốc Xanh) không bị trừ điểm. Hủy từ 15 đến dưới 30 phút (Mốc Vàng) trừ 0.5 Điểm Uy Tín, tái phạm lần 2 trong tháng khóa 3 ngày. Hủy dưới 15 phút (Mốc Đỏ) trừ 1.0 điểm và khóa 5 ngày. Quá giờ hẹn hệ thống khóa nút Hủy.",
    };
  }
  if (lower.includes("gps") || lower.includes("check-in") || lower.includes("200m")) {
    return {
      source: "local",
      answer:
        "Check-in GPS mở trước giờ hẹn 10 phút và đóng sau giờ hẹn 10 phút. Khi đứng trong bán kính 200m quanh điểm đón (Hotspot), bạn bấm Tôi đã có mặt để xác nhận có mặt thật sự.",
    };
  }
  if (lower.includes("không đến") || lower.includes("no-show") || lower.includes("bỏ hẹn") || lower.includes("khiếu nại")) {
    return {
      source: "local",
      answer:
        "Nếu quá giờ hẹn 10 phút mà bạn đã Check-in GPS còn đối phương không đến, bạn có thể bấm Báo không đến. Bên vi phạm bị trừ 1.5 Điểm Uy Tín và khóa 7 ngày lần 1 (lần 2 khóa vĩnh viễn). Nếu gặp sự cố hỏng xe/xẹp lốp bất khả kháng, bạn vẫn được gửi ảnh khiếu nại trong 2 giờ để Admin xem xét gỡ phạt.",
    };
  }
  if (lower.includes("tiền") || lower.includes("xăng") || lower.includes("giá")) {
    return {
      source: "local",
      answer:
        "KTXGo hoàn toàn phi thương mại và không thu hoa hồng. Chủ xe tự nhập số tiền đề xuất chia sẻ xăng xe (hoặc chọn 0đ Miễn phí) và hai bạn tự thỏa thuận trực tiếp trong Box Chat.",
    };
  }
  if (
    lower.includes("tin nhắn") ||
    lower.includes("thu hồi") ||
    lower.includes("xóa") ||
    lower.includes("30 ngày") ||
    lower.includes("quấy rối") ||
    lower.includes("bằng chứng")
  ) {
    return {
      source: "local",
      answer:
        "Khi bạn thu hồi tin nhắn hoặc xóa đoạn chat, nội dung sẽ ẩn ngay khỏi màn hình của cả bạn và đối phương. Tuy nhiên, theo quy chế an toàn & NĐ 13/2023, hệ thống vẫn tạm lưu trữ bảo mật tối đa 30 ngày để Quản trị viên xác minh khi có báo cáo quấy rối, lừa đảo hoặc vi phạm, sau 30 ngày mới xóa vĩnh viễn.",
    };
  }
  if (lower.includes("miễn trừ") || lower.includes("trách nhiệm") || lower.includes("ktx")) {
    return {
      source: "local",
      answer:
        "Trung tâm Quản lý KTX chỉ làm cầu nối thông tin giữa sinh viên, không kinh doanh vận tải. Hai sinh viên tự nguyện đi chung và tự chịu trách nhiệm an toàn, tuân thủ Luật Giao thông đường bộ.",
    };
  }

  return {
    source: "local",
    answer:
      "KTXGo kết nối sinh viên KTX Khu A & Khu B ĐHQG-HCM đi chung xe máy nội khu: xác thực Email .edu.vn, Check-in GPS 200m, gọi thoại trực tiếp trong Box Chat và nút SOS Làng Đại học. Bạn có thể hỏi cụ thể về: hủy chuyến, Check-in GPS, No-Show, tiền xăng hoặc miễn trừ trách nhiệm.",
  };
}
