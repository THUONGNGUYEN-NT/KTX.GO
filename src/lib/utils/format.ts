import type { MatchStatus } from "@/types/database";

export const MATCH_STATUS_META: Record<
  MatchStatus,
  { label: string; badgeClass: string }
> = {
  CHATTING: {
    label: "Đang trao đổi",
    badgeClass: "bg-[#F2F6FA] text-[#4A657C]",
  },
  CONFIRMED: {
    label: "Đã chốt chuyến",
    badgeClass: "bg-[#DDF5EF] text-[#087F72]",
  },
  COMPLETED: {
    label: "Hoàn thành",
    badgeClass: "bg-[#DDF5EF] text-[#087F72]",
  },
  CANCELLED: {
    label: "Đã hủy",
    badgeClass: "bg-[#E76F75]/15 text-[#C8434A]",
  },
  NO_SHOW: {
    label: "Không đến",
    badgeClass: "bg-[#E76F75]/20 text-[#B8323A]",
  },
  EXPIRED: {
    label: "Hết hạn",
    badgeClass: "bg-[#F2F6FA] text-[#60758A]",
  },
};

export function getMatchStatusMeta(status: string) {
  return (
    MATCH_STATUS_META[status as MatchStatus] ?? {
      label: status,
      badgeClass: "bg-[#F2F6FA] text-[#60758A]",
    }
  );
}

/**
 * Định dạng giờ khởi hành gọn: "15:53 · Hôm nay", "06:45 · Ngày mai" hoặc "15:53 · 14/12".
 */
export function formatShortDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");

  const now = new Date();
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const tomorrowKey = `${tomorrow.getFullYear()}-${tomorrow.getMonth()}-${tomorrow.getDate()}`;
  const dKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

  if (dKey === todayKey) return `${hh}:${mm} · Hôm nay`;
  if (dKey === tomorrowKey) return `${hh}:${mm} · Ngày mai`;

  const dd = String(d.getDate()).padStart(2, "0");
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  return `${hh}:${mm} · ${dd}/${mo}`;
}

/**
 * Che một phần biển số trên bảng tin công khai (VD: 59C1-235.62 -> 59C1-xxx.62).
 */
export function maskLicensePlate(plate?: string | null): string {
  if (!plate) return "";
  const clean = plate.trim().toUpperCase();
  if (clean.length <= 5) return clean;
  const dashIdx = clean.indexOf("-");
  if (dashIdx > 0 && clean.length - dashIdx > 3) {
    const prefix = clean.slice(0, dashIdx + 1);
    const suffix = clean.slice(-2);
    return `${prefix}xxx.${suffix}`;
  }
  return `${clean.slice(0, 4)}***${clean.slice(-2)}`;
}
