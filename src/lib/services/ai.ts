import { createClient } from "@/lib/supabase/client";
import { filterRides } from "@/lib/services/rides";
import { matchKtxGoKnowledgeBase, parseRideIntent } from "@/lib/ai/ktxgo-nlp";
import type { RideWithDriver } from "@/types/database";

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

export interface AiAssistantReply {
  answer: string;
  source: "nvidia" | "local";
  matchedRides?: RideWithDriver[];
  actionTab?: {
    label: string;
    tab: "FEED" | "CREATE" | "INBOX" | "HISTORY" | "PROFILE";
  };
}

function matchesTimeAndExtra(
  ride: RideWithDriver,
  intent: ReturnType<typeof parseRideIntent>
): boolean {
  if (intent.freeOnly && ride.proposed_fee > 0) return false;
  if (intent.requireHelmet && !ride.has_extra_helmet) return false;

  const dep = new Date(ride.departure_time);
  if (intent.dayOffset !== undefined) {
    const target = new Date();
    target.setDate(target.getDate() + intent.dayOffset);
    if (
      dep.getFullYear() !== target.getFullYear() ||
      dep.getMonth() !== target.getMonth() ||
      dep.getDate() !== target.getDate()
    ) {
      return false;
    }
  }
  if (intent.timeOfDay) {
    const h = dep.getHours();
    if (intent.timeOfDay === "morning" && (h < 5 || h >= 12)) return false;
    if (intent.timeOfDay === "afternoon" && (h < 12 || h >= 18)) return false;
    if (intent.timeOfDay === "evening" && h < 18) return false;
  }
  return true;
}

/**
 * Trợ lý AI KTXGo:
 * 1) Quét dữ liệu chuyến đi thực tế để gợi ý tin đăng + link xem chi tiết
 * 2) Hỏi đáp bộ quy chế KTXGo đầy đủ qua thư viện NLP tiếng Việt chịu lỗi chính tả
 * 3) Fallback sang NVIDIA NIM Edge Function cho các câu hỏi mở ngoài bộ quy chế.
 */
export async function askKtxGoAssistant(question: string): Promise<AiAssistantReply> {
  const q = question.trim();
  if (!q) {
    return {
      answer: "Bạn hãy nhập câu hỏi về quy chế KTXGo hoặc nhu cầu tìm/đăng chuyến nhé.",
      source: "local",
    };
  }

  // 1. Nhận diện ý định Tìm chuyến / Đăng chuyến
  const parsed = parseRideIntent(q);

  if (parsed.intent === "POST_RIDE") {
    return {
      source: "local",
      answer:
        "Để đăng chuyến cho bạn bè KTX đi nhờ, bạn chỉ cần chọn Điểm đón, Điểm trả (và các điểm dừng dọc tuyến nếu có), Giờ khởi hành và mức hỗ trợ xăng xe (hoặc 0đ Miễn phí). Lưu ý: Chủ xe cần hoàn tất hồ sơ xe (GPLX, Đăng ký xe, Bảo hiểm TNDS) và được Cán bộ KTX duyệt.",
      actionTab: { label: "Mở trang Đăng chuyến ngay", tab: "CREATE" },
    };
  }

  if (parsed.intent === "FIND_RIDE") {
    const res = await filterRides({
      originHotspotId: parsed.originHotspotId && parsed.destHotspotId ? parsed.originHotspotId : undefined,
      destHotspotId: parsed.originHotspotId && parsed.destHotspotId ? parsed.destHotspotId : undefined,
      onlySameGender: parsed.sameGenderOnly,
    });

    let candidates = res.ok && res.data ? res.data : [];

    // Nếu người dùng chỉ nói 1 đầu (chỉ điểm đi HOẶC chỉ điểm đến), lọc linh hoạt trên lộ trình
    if (parsed.originHotspotId && !parsed.destHotspotId) {
      candidates = candidates.filter(
        (r) =>
          r.origin_hotspot_id === parsed.originHotspotId ||
          r.route_hotspot_ids?.includes(parsed.originHotspotId!)
      );
    } else if (!parsed.originHotspotId && parsed.destHotspotId) {
      candidates = candidates.filter(
        (r) =>
          r.dest_hotspot_id === parsed.destHotspotId ||
          r.route_hotspot_ids?.includes(parsed.destHotspotId!)
      );
    }

    const strictMatches = candidates.filter((r) => matchesTimeAndExtra(r, parsed));

    if (strictMatches.length > 0) {
      const top = strictMatches.slice(0, 4);
      return {
        source: "local",
        answer: `Có ${strictMatches.length} tin đăng phù hợp với nhu cầu của bạn, bạn có thể xem chi tiết tại bên dưới:`,
        matchedRides: top,
        actionTab: { label: "Xem tất cả trên Bảng tin", tab: "FEED" },
      };
    }

    // Nếu không khớp giờ/điều kiện phụ, gợi ý các chuyến cùng tuyến hoặc chuyến đang mở
    if (candidates.length > 0) {
      return {
        source: "local",
        answer: `Hiện chưa có chuyến khớp đúng khung giờ bạn chọn, nhưng có ${candidates.length} tin đăng cùng tuyến đang mở, bạn có thể xem chi tiết tại bên dưới:`,
        matchedRides: candidates.slice(0, 3),
        actionTab: { label: "Mở Bảng tin Tìm chuyến", tab: "FEED" },
      };
    }

    const allRes = await filterRides({});
    const anyOpen = allRes.ok && allRes.data ? allRes.data : [];
    if (anyOpen.length > 0) {
      return {
        source: "local",
        answer: `Hiện chưa có tin đăng khớp đúng tuyến bạn hỏi, nhưng đang có ${anyOpen.length} chuyến khác đang mở trong Làng Đại học. Bạn có thể tham khảo bên dưới:`,
        matchedRides: anyOpen.slice(0, 3),
        actionTab: { label: "Mở Bảng tin Tìm chuyến", tab: "FEED" },
      };
    }

    return {
      source: "local",
      answer:
        "Hiện tại chưa có tin đăng chuyến đi nào đang mở phù hợp với nhu cầu của bạn. Bạn có thể mở Bảng tin Tìm chuyến để kiểm tra lại sau nhé.",
      actionTab: { label: "Mở Bảng tin Tìm chuyến", tab: "FEED" },
    };
  }

  // 2. Hỏi đáp bằng Thư viện NLP tiếng Việt & Bộ quy chế KTXGo đầy đủ (chịu lỗi chính tả, không dấu, viết tắt)
  const kbHit = matchKtxGoKnowledgeBase(q);
  if (kbHit) {
    return {
      source: "local",
      answer: kbHit.answer,
    };
  }

  // 3. Fallback sang NVIDIA NIM Edge Function cho các câu hỏi mở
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
    // Fallback to built-in KTXGo guide
  }

  return {
    source: "local",
    answer:
      "Mình hỗ trợ tìm/đăng chuyến nhanh và giải đáp toàn bộ quy chế KTXGo:\n• Tìm chuyến (VD: 'Có chuyến nào từ Khu B đi UIT chiều nay không?')\n• Quy chế hủy chuyến 3 mốc, Check-in GPS 200m, No-Show & khiếu nại\n• Điều kiện Chủ xe, tiền xăng, bảo mật NĐ 13/2023, gọi thoại/video & lưu lịch sử 30 ngày.\nBạn có thể hỏi lại cụ thể hơn nhé!",
  };
}
