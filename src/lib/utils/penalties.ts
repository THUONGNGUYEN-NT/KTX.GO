export type CancelTier = "GREEN" | "YELLOW" | "RED";

export interface CancelEvaluation {
  allowed: boolean;
  tier?: CancelTier;
  trustPenalty: number;
  reason?: string;
}

/**
 * FR-06: Đánh giá mốc hủy chuyến dựa trên thời gian còn lại trước giờ hẹn.
 * - >= 30 phút: GREEN (0đ)
 * - 15 đến < 30 phút: YELLOW (-0.5đ; tái phạm lần 2 trong tháng: khóa 3 ngày)
 * - < 15 phút (trước giờ hẹn): RED (-1.0đ + khóa 5 ngày)
 * - Đã qua giờ hẹn: khóa nút Hủy (chỉ dùng Check-in / Báo No-Show)
 */
export function evaluateCancelTier(
  departureTimeIso: string,
  nowMs = Date.now()
): CancelEvaluation {
  const departureMs = new Date(departureTimeIso).getTime();
  if (Number.isNaN(departureMs)) {
    return { allowed: false, trustPenalty: 0, reason: "Thời gian khởi hành không hợp lệ." };
  }

  const diffMinutes = (departureMs - nowMs) / 60_000;

  if (diffMinutes <= 0) {
    return {
      allowed: false,
      trustPenalty: 0,
      reason: "Đã qua giờ hẹn, không thể hủy chuyến. Vui lòng dùng Check-in GPS hoặc Báo đối phương không đến.",
    };
  }

  if (diffMinutes >= 30) {
    return { allowed: true, tier: "GREEN", trustPenalty: 0 };
  }

  if (diffMinutes >= 15) {
    return { allowed: true, tier: "YELLOW", trustPenalty: 0.5 };
  }

  return { allowed: true, tier: "RED", trustPenalty: 1.0 };
}

/**
 * Kiểm tra cửa sổ Check-in GPS: mở trước 10 phút và đóng sau 10 phút so với giờ hẹn.
 */
export function isWithinCheckinWindow(
  departureTimeIso: string,
  nowMs = Date.now()
): { open: boolean; message?: string } {
  const departureMs = new Date(departureTimeIso).getTime();
  const openMs = departureMs - 10 * 60_000;
  const closeMs = departureMs + 10 * 60_000;

  if (nowMs < openMs) {
    return {
      open: false,
      message: "Cửa sổ Check-in GPS chỉ mở trước giờ hẹn 10 phút.",
    };
  }
  if (nowMs > closeMs) {
    return {
      open: false,
      message: "Đã quá thời hạn Check-in GPS (sau giờ hẹn 10 phút).",
    };
  }
  return { open: true };
}

/**
 * Kiểm tra xem có nằm trong khung [giờ đi - 30 phút, giờ đi + 1 giờ] để mở Gọi thoại WebRTC hay không.
 */
export function isWithinCallWindow(
  departureTimeIso: string,
  nowMs = Date.now()
): boolean {
  const departureMs = new Date(departureTimeIso).getTime();
  if (Number.isNaN(departureMs)) return false;
  return nowMs >= departureMs - 30 * 60_000 && nowMs <= departureMs + 60 * 60_000;
}

export function clampTrustScore(score: number): number {
  return Math.max(0, Math.min(5.0, Math.round(score * 10) / 10));
}
