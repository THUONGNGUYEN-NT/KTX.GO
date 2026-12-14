import { createClient } from "@/lib/supabase/client";
import { filterRides } from "@/lib/services/rides";
import { HOTSPOTS_SEED } from "@/lib/constants/hotspots";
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

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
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
  if (intent.hourStart !== undefined && intent.hourEnd !== undefined) {
    const hDec = dep.getHours() + dep.getMinutes() / 60;
    if (hDec < intent.hourStart || hDec > intent.hourEnd) return false;
  } else if (intent.timeOfDay) {
    const h = dep.getHours();
    if (intent.timeOfDay === "morning" && (h < 5 || h >= 12)) return false;
    if (intent.timeOfDay === "afternoon" && (h < 12 || h >= 18)) return false;
    if (intent.timeOfDay === "evening" && h < 18) return false;
  }
  return true;
}

async function buildRealtimeSummary(): Promise<string> {
  try {
    const res = await filterRides({});
    const openRides = res.ok && res.data ? res.data : [];
    const preview = openRides
      .slice(0, 6)
      .map(
        (r) =>
          `${r.origin_hotspot.name} -> ${r.dest_hotspot.name} (${new Date(r.departure_time).toLocaleString("vi-VN")}, ${r.proposed_fee}đ, Chủ xe ${r.driver.full_name})`
      )
      .join("; ");
    return `Hiện có ${openRides.length} chuyến OPEN trên hệ thống. ${preview ? `Một số chuyến: ${preview}` : ""}`;
  } catch {
    return "";
  }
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

  // 1. Nhận diện ý định thông minh + truy vấn DB thời gian thực
  const parsed = parseRideIntent(q);

  if (parsed.intent === "GREETING") {
    return {
      source: "local",
      answer:
        "Chào bạn! Mình là Trợ lý AI KTXGo. Bạn đang muốn tìm chuyến đi đâu (VD: 'Từ Khu B đến Nhân văn chiều nay'), hay cần hỏi về quy chế KTXGo?",
    };
  }

  if (parsed.intent === "ROUTE_COMPATIBILITY") {
    const originName =
      HOTSPOTS_SEED.find((h) => h.id === parsed.originHotspotId)?.name || "Điểm xuất phát";
    const destName =
      HOTSPOTS_SEED.find((h) => h.id === parsed.destHotspotId)?.name || "Điểm đến";

    const res = await filterRides({
      originHotspotId: parsed.originHotspotId,
      destHotspotId: parsed.destHotspotId,
    });
    const liveMatches = res.ok && res.data ? res.data : [];

    const explanation =
      `Khi bạn đi từ **${originName}** đến **${destName}**, hệ thống KTXGo cho phép ghép với cả 3 nhóm Chủ xe sau:\n` +
      `1. **Khớp chính xác:** Chủ xe đi đúng tuyến ${originName} → ${destName}.\n` +
      `2. **Cùng điểm đón, xuống dọc đường:** Chủ xe xuất phát từ ${originName}, đi ngang qua ${destName} rồi tới các điểm xa hơn trong Làng Đại học (VD: ĐH Bách Khoa, ĐH CNTT, KHTN, Nhân văn, Quốc tế, Nhà Văn hóa SV, Thư viện Trung tâm...).\n` +
      `3. **Đón dọc đường & trả dọc đường:** Chủ xe xuất phát từ khu vực lân cận (VD: Cụm tòa C-D KTX Khu B) có chọn ${originName} và ${destName} trên lộ trình.\n\n` +
      (liveMatches.length > 0
        ? `Hiện tại đang có **${liveMatches.length} tin đăng** phù hợp để bạn ghép ngay bên dưới:`
        : `Hiện chưa có tin mở đúng tuyến này trên bảng tin, bạn có thể theo dõi trên Bảng tin Tìm chuyến.`);

    return {
      source: "local",
      answer: explanation,
      matchedRides: liveMatches.slice(0, 4),
      actionTab: { label: "Mở Bảng tin Tìm chuyến", tab: "FEED" },
    };
  }

  if (parsed.intent === "DISTANCE") {
    const origin = HOTSPOTS_SEED.find((h) => h.id === parsed.originHotspotId);
    const dest = HOTSPOTS_SEED.find((h) => h.id === parsed.destHotspotId);
    if (!origin || !dest) {
      return {
        source: "local",
        answer:
          "Bạn vui lòng nêu rõ 2 điểm đón/trả cần tính khoảng cách nhé (VD: 'Từ ĐH Bách Khoa đến UIT bao nhiêu km?').",
      };
    }

    const airKm = haversineKm(origin.lat, origin.lng, dest.lat, dest.lng);
    const roadKm = Math.max(0.1, airKm * 1.25);
    const etaMinutes = Math.max(2, Math.round((roadKm / 25) * 60));

    return {
      source: "local",
      answer:
        `Khoảng cách từ **${origin.name}** đến **${dest.name}**:\n` +
        `• Đường chim bay (GPS): khoảng **${airKm.toFixed(2)} km** (${Math.round(airKm * 1000)} m)\n` +
        `• Ước tính đường bộ nội khu: khoảng **${roadKm.toFixed(2)} km** (~**${etaMinutes} phút** đi xe máy).\n\n` +
        `Nếu bạn muốn tìm người đi chung tuyến này, hãy nhắn: *"Tìm chuyến từ ${origin.name} đến ${dest.name}"*.`,
    };
  }

  if (parsed.intent === "HOTSPOTS_LIST") {
    const listText = HOTSPOTS_SEED.map((h, i) => `${i + 1}. ${h.name} (${h.zone_group})`).join("\n");
    return {
      source: "local",
      answer: `Hệ thống KTXGo hiện có ${HOTSPOTS_SEED.length} điểm đón/trả chuẩn trong khu vực ĐHQG-HCM:\n${listText}`,
      actionTab: { label: "Tìm chuyến theo điểm", tab: "FEED" },
    };
  }

  if (parsed.intent === "FEE_SUGGESTION") {
    const supabase = createClient();
    const originName =
      HOTSPOTS_SEED.find((h) => h.id === parsed.originHotspotId)?.name || "Điểm đi";
    const destName =
      HOTSPOTS_SEED.find((h) => h.id === parsed.destHotspotId)?.name || "Điểm đến";
    if (parsed.originHotspotId && parsed.destHotspotId) {
      const { data: sug } = await supabase
        .from("route_suggestions")
        .select("suggested_fee_min, suggested_fee_max")
        .eq("origin_hotspot_id", parsed.originHotspotId)
        .eq("dest_hotspot_id", parsed.destHotspotId)
        .maybeSingle();
      if (sug) {
        return {
          source: "local",
          answer: `Khoảng giá xăng gợi ý cho tuyến ${originName} → ${destName} là **${sug.suggested_fee_min.toLocaleString("vi-VN")}đ – ${sug.suggested_fee_max.toLocaleString("vi-VN")}đ** (Chủ xe cũng có thể chọn 0đ Miễn phí).`,
        };
      }
    }
    return {
      source: "local",
      answer:
        "Các tuyến nội khu ĐHQG-HCM thường có mức gợi ý chia sẻ chi phí từ 0đ (Miễn phí) đến 5.000đ – 15.000đ tùy khoảng cách. KTXGo hoàn toàn không thu hoa hồng.",
    };
  }

  if (parsed.intent === "MY_STATUS") {
    const supabase = createClient();
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      return {
        source: "local",
        answer: "Bạn cần đăng nhập để kiểm tra điểm uy tín và trạng thái tài khoản.",
      };
    }
    const { data: prof } = await supabase
      .from("profiles")
      .select("full_name, trust_score, is_verified_student, is_permanently_banned, locked_until, license_plate")
      .eq("id", authData.user.id)
      .maybeSingle();
    if (!prof) {
      return { source: "local", answer: "Chưa tìm thấy hồ sơ sinh viên của bạn." };
    }
    const lockInfo = prof.is_permanently_banned
      ? "Đang bị khóa vĩnh viễn"
      : prof.locked_until && new Date(prof.locked_until).getTime() > Date.now()
        ? `Đang tạm khóa đến ${new Date(prof.locked_until).toLocaleString("vi-VN")}`
        : "Đang hoạt động bình thường";
    return {
      source: "local",
      answer: `Thông tin tài khoản **${prof.full_name}**:\n• Trạng thái: ${lockInfo}\n• Xác thực: ${prof.is_verified_student ? "Đã duyệt" : "Chờ duyệt"}\n• Điểm Uy Tín: **${prof.trust_score}/5.0**\n• Vai trò Chủ xe: ${prof.license_plate ? `Đã đăng ký (${prof.license_plate})` : "Chưa đăng ký xe"}`,
      actionTab: { label: "Mở trang Hồ sơ", tab: "PROFILE" },
    };
  }

  if (parsed.intent === "LIVE_STATS") {
    const res = await filterRides({});
    const openRides = res.ok && res.data ? res.data : [];
    const freeCount = openRides.filter((r) => r.proposed_fee === 0).length;
    const helmetCount = openRides.filter((r) => r.has_extra_helmet).length;
    return {
      source: "local",
      answer:
        openRides.length > 0
          ? `Hiện tại hệ thống đang có **${openRides.length} chuyến đi đang mở** (${freeCount} chuyến 0đ miễn phí, ${helmetCount} chuyến có sẵn mũ bảo hiểm phụ). Dưới đây là các chuyến gần nhất:`
          : "Hiện tại chưa có chuyến đi nào đang mở trên bảng tin.",
      matchedRides: openRides.slice(0, 4),
      actionTab: { label: "Mở Bảng tin Tìm chuyến", tab: "FEED" },
    };
  }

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

  // 3. Fallback sang NVIDIA NIM Edge Function kèm dữ liệu DB thời gian thực
  try {
    const realtimeContext = await buildRealtimeSummary();
    const supabase = createClient();
    const { data, error } = await supabase.functions.invoke("nvidia-ai", {
      body: { task: "qa", question: q, realtimeContext },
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
