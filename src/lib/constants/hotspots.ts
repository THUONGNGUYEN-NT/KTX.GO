import type { Hotspot } from "@/types/database";

export const HOTSPOTS_SEED: Hotspot[] = [
  { id: 1, name: "Cổng chính KTX Khu B (Trạm xe buýt)", zone_group: "KTX Khu B", lat: 10.88235, lng: 106.78245 },
  { id: 2, name: "Cụm tòa C - D KTX Khu B (Cổng sau hướng QL1K)", zone_group: "KTX Khu B", lat: 10.8842, lng: 106.7801 },
  { id: 3, name: "Cổng chính KTX Khu A (Đường Tạ Quang Bửu)", zone_group: "KTX Khu A", lat: 10.87815, lng: 106.8065 },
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
  [2, 1, 12, 15, 14, 18, 13, 6, 16, 5, 3],
  // Tuyến Khu B -> Khu Quân sự -> UHS -> Ngã tư Hồ Đá -> IU -> BK -> Khu A
  [1, 12, 11, 17, 9, 5, 3],
  // Tuyến Khu B -> Khu Quân sự -> Thư viện -> Nhà VH SV -> USSH -> UIT
  [2, 1, 12, 14, 13, 8, 7],
  // Tuyến Khu A -> BK -> Chợ đêm -> USSH -> UIT
  [3, 5, 16, 8, 7],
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

const BASE_PATH = process.env.NODE_ENV === "production" ? "/KTX.GO" : "";

const HOTSPOT_VISUALS: Record<
  number,
  { imagePath: string; landmarkNote: string }
> = {
  1: {
    imagePath: "/images/ktx-sidebar.jpg",
    landmarkNote: "Trạm xe buýt & cổng chính KTX Khu B — điểm đón đông sinh viên nhất",
  },
  2: {
    imagePath: "/images/ktx-sidebar.jpg",
    landmarkNote: "Khu cụm tòa C - D KTX Khu B, hướng ra Quốc lộ 1K",
  },
  3: {
    imagePath: "/images/ktx-dhqg.jpg",
    landmarkNote: "Cổng chính KTX Khu A trên trục đường Tạ Quang Bửu",
  },
  5: {
    imagePath: "/images/hotspots/hcmut.jpg",
    landmarkNote: "Khuôn viên ĐH Bách Khoa cơ sở Dĩ An (Cổng chính / Nhà xe SV)",
  },
  6: {
    imagePath: "/images/hotspots/hcmus.jpg",
    landmarkNote: "Cụm giảng đường E/F Trường ĐH Khoa học Tự nhiên ĐHQG-HCM",
  },
  7: {
    imagePath: "/images/hotspots/uit.jpg",
    landmarkNote: "Cổng chính Trường ĐH Công nghệ Thông tin (UIT) — đường Hàn Thuyên",
  },
  8: {
    imagePath: "/images/hotspots/ussh.jpg",
    landmarkNote: "Khuôn viên Trường ĐH KHXH & Nhân văn cơ sở Thủ Đức - Dĩ An",
  },
  9: {
    imagePath: "/images/hotspots/iu.jpg",
    landmarkNote: "Khu vực nhà xe & tòa nhà chính Trường ĐH Quốc tế (IU)",
  },
  10: {
    imagePath: "/images/hotspots/uel.jpg",
    landmarkNote: "Cổng chính Trường ĐH Kinh tế - Luật (UEL) mặt tiền Quốc lộ 1A",
  },
  11: {
    imagePath: "/images/hotspots/admin.jpg",
    landmarkNote: "Khu hành chính & giảng đường Trường ĐH Khoa học Sức khỏe (UHS)",
  },
  12: {
    imagePath: "/images/lang-dai-hoc.jpg",
    landmarkNote: "Cổng chính Trung tâm Giáo dục Quốc phòng & An ninh ĐHQG-HCM",
  },
  13: {
    imagePath: "/images/hotspots/nvhsv.jpg",
    landmarkNote: "Quảng trường & sảnh chính Nhà Văn hóa Sinh viên ĐHQG-HCM",
  },
  14: {
    imagePath: "/images/hotspots/library.jpg",
    landmarkNote: "Cổng chính Thư viện Trung tâm ĐHQG-HCM",
  },
  15: {
    imagePath: "/images/hotspots/admin.jpg",
    landmarkNote: "Tòa Nhà điều hành ĐHQG-HCM & Trung tâm Khởi nghiệp ĐMST (IEC)",
  },
  16: {
    imagePath: "/images/hotspots/nvhsv.jpg",
    landmarkNote: "Khu vực Chợ đêm Làng Đại học & Quảng trường Sáng tạo",
  },
  17: {
    imagePath: "/images/lang-dai-hoc.jpg",
    landmarkNote: "Khu vực Công viên ĐHQG & trục đường Ngã tư Hồ Đá",
  },
  18: {
    imagePath: "/images/hotspots/bus.jpg",
    landmarkNote: "Trạm trung chuyển xe buýt trục chính nội khu Làng Đại học",
  },
};

export interface HotspotVisualInfo {
  imageUrl: string;
  landmarkNote: string;
  googleMapsUrl: string;
  streetViewUrl: string;
  mapEmbedUrl: string;
  satelliteEmbedUrl: string;
}

export function getHotspotVisualInfo(
  hotspot: Pick<Hotspot, "id" | "name" | "lat" | "lng">
): HotspotVisualInfo {
  let matched = HOTSPOT_VISUALS[hotspot.id];

  if (!matched) {
    const lower = hotspot.name.toLowerCase();
    if (lower.includes("bách khoa") || lower.includes("bk")) matched = HOTSPOT_VISUALS[5];
    else if (lower.includes("tự nhiên") || lower.includes("hcmus")) matched = HOTSPOT_VISUALS[6];
    else if (lower.includes("thông tin") || lower.includes("uit")) matched = HOTSPOT_VISUALS[7];
    else if (lower.includes("nhân văn") || lower.includes("ussh")) matched = HOTSPOT_VISUALS[8];
    else if (lower.includes("quốc tế") || lower.includes("iu")) matched = HOTSPOT_VISUALS[9];
    else if (lower.includes("kinh tế") || lower.includes("uel")) matched = HOTSPOT_VISUALS[10];
    else if (lower.includes("văn hóa")) matched = HOTSPOT_VISUALS[13];
    else if (lower.includes("thư viện")) matched = HOTSPOT_VISUALS[14];
    else if (lower.includes("xe buýt")) matched = HOTSPOT_VISUALS[18];
    else if (lower.includes("khu b")) matched = HOTSPOT_VISUALS[1];
    else if (lower.includes("khu a")) matched = HOTSPOT_VISUALS[3];
    else matched = HOTSPOT_VISUALS[15];
  }

  const coords = `${hotspot.lat},${hotspot.lng}`;
  return {
    imageUrl: `${BASE_PATH}${matched.imagePath}`,
    landmarkNote: matched.landmarkNote,
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${coords}`,
    streetViewUrl: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${coords}`,
    mapEmbedUrl: `https://maps.google.com/maps?q=${coords}&t=m&z=17&hl=vi&output=embed`,
    satelliteEmbedUrl: `https://maps.google.com/maps?q=${coords}&t=k&z=17&hl=vi&output=embed`,
  };
}

export function getGoogleDirectionsUrl(
  origin: Pick<Hotspot, "lat" | "lng">,
  dest: Pick<Hotspot, "lat" | "lng">
): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${dest.lat},${dest.lng}&travelmode=two-wheeler`;
}
