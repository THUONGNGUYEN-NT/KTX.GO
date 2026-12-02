import type { Hotspot } from "@/types/database";

export const HOTSPOTS_SEED: Hotspot[] = [
  { id: 1, name: "Cổng chính KTX Khu B (Trạm xe buýt)", zone_group: "KTX Khu B", lat: 10.88235, lng: 106.78245 },
  { id: 2, name: "Cụm tòa C - D KTX Khu B (Cổng sau hướng QL1K)", zone_group: "KTX Khu B", lat: 10.8842, lng: 106.7801 },
  { id: 3, name: "Cổng chính KTX Khu A (Đường Tạ Quang Bửu)", zone_group: "KTX Khu A", lat: 10.87815, lng: 106.8065 },
  { id: 4, name: "Cụm Khu A Mở Rộng (Cổng AH / AG)", zone_group: "KTX Khu A", lat: 10.8764, lng: 106.8091 },
  { id: 5, name: "ĐH Bách Khoa (BK) - Cổng chính / Nhà xe", zone_group: "Trường Thành viên ĐHQG", lat: 10.88055, lng: 106.8054 },
  { id: 6, name: "ĐH Khoa học Tự nhiên (HCMUS) - Giảng đường E/F", zone_group: "Trường Thành viên ĐHQG", lat: 10.8758, lng: 106.7992 },
  { id: 7, name: "ĐH Công nghệ Thông tin (UIT) - Cổng chính", zone_group: "Trường Thành viên ĐHQG", lat: 10.87005, lng: 106.80305 },
  { id: 8, name: "ĐH KHXH & Nhân văn (USSH) - Cổng chính / Cổng phụ", zone_group: "Trường Thành viên ĐHQG", lat: 10.8726, lng: 106.8017 },
  { id: 9, name: "ĐH Quốc tế (IU) - Nhà xe sinh viên", zone_group: "Trường Thành viên ĐHQG", lat: 10.87755, lng: 106.80165 },
  { id: 10, name: "ĐH Kinh tế - Luật (UEL) - Cổng Quốc lộ 1A", zone_group: "Trường Thành viên ĐHQG", lat: 10.87075, lng: 106.7782 },
  { id: 11, name: "ĐH Khoa học Sức khỏe (UHS) - Khu hành chính / Khoa Y", zone_group: "Trường Thành viên ĐHQG", lat: 10.8791, lng: 106.7955 },
  { id: 12, name: "Trung tâm GDQP & AN (Khu Quân sự) - Cổng chính", zone_group: "Khu Quân sự & Học tập chung", lat: 10.8819, lng: 106.7902 },
  { id: 13, name: "Nhà Văn hóa Sinh viên ĐHQG - Sảnh chính / Bãi giữ xe", zone_group: "Khu Quân sự & Học tập chung", lat: 10.8752, lng: 106.8007 },
  { id: 14, name: "Thư viện Trung tâm ĐHQG - Cổng chính", zone_group: "Khu Quân sự & Học tập chung", lat: 10.8771, lng: 106.7988 },
  { id: 15, name: "Trung tâm Khởi nghiệp & ĐMST (IEC) / Nhà điều hành ĐHQG", zone_group: "Khu Quân sự & Học tập chung", lat: 10.87845, lng: 106.7971 },
  { id: 16, name: "Chợ đêm Làng Đại học / Quảng trường Sáng tạo", zone_group: "Tiện ích & Trung chuyển nội khu", lat: 10.8768, lng: 106.8032 },
  { id: 17, name: "Khu vực Công viên ĐHQG / Ngã tư Hồ Đá", zone_group: "Tiện ích & Trung chuyển nội khu", lat: 10.8794, lng: 106.8021 },
  { id: 18, name: "Trạm xe buýt nội khu Làng Đại học (Trục chính)", zone_group: "Tiện ích & Trung chuyển nội khu", lat: 10.8749, lng: 106.7964 },
];

/**
 * Các tuyến trục chuẩn trong Làng Đại học để gợi ý hotspot trung gian
 * khi Chủ xe chọn Điểm đi -> Điểm đến (FR-03.1).
 */
const STANDARD_CORRIDORS: number[][] = [
  // Tuyến trục chính Khu B -> Khu Quân sự -> Nhà điều hành -> Thư viện -> Nhà VH SV -> KTX Khu A / BK
  [2, 1, 12, 15, 14, 18, 13, 6, 16, 5, 3, 4],
  // Tuyến Khu B -> Khu Quân sự -> UHS -> Ngã tư Hồ Đá -> IU -> BK -> Khu A
  [1, 12, 11, 17, 9, 5, 3],
  // Tuyến Khu A -> BK -> Chợ đêm -> USSH -> UIT
  [4, 3, 5, 16, 8, 7],
  // Tuyến Khu B -> UEL (QL1K / QL1A)
  [2, 1, 10],
  // Tuyến Khu A -> Thư viện -> Trạm xe buýt -> UEL
  [3, 17, 14, 18, 10],
];

/**
 * Gợi ý chuỗi route_hotspot_ids từ originId đến destId.
 * Luôn bắt đầu bằng originId và kết thúc bằng destId.
 */
export function suggestRouteHotspotIds(originId: number, destId: number): number[] {
  if (originId === destId) return [originId];

  for (const corridor of STANDARD_CORRIDORS) {
    const forwardStart = corridor.indexOf(originId);
    const forwardEnd = corridor.indexOf(destId);
    if (forwardStart !== -1 && forwardEnd !== -1 && forwardStart < forwardEnd) {
      return corridor.slice(forwardStart, forwardEnd + 1);
    }

    const reversed = [...corridor].reverse();
    const revStart = reversed.indexOf(originId);
    const revEnd = reversed.indexOf(destId);
    if (revStart !== -1 && revEnd !== -1 && revStart < revEnd) {
      return reversed.slice(revStart, revEnd + 1);
    }
  }

  return [originId, destId];
}
