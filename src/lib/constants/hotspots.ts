import type { Hotspot } from "@/types/database";

export const HOTSPOTS_SEED: Hotspot[] = [
  { id: 1, name: "Cổng chính KTX Khu B (Trạm xe buýt)", zone_group: "KTX Khu B", lat: 10.88214, lng: 106.78256 },
  { id: 2, name: "Cụm tòa C - D KTX Khu B (Cổng sau hướng QL1K)", zone_group: "KTX Khu B", lat: 10.88418, lng: 106.77873 },
  { id: 3, name: "Cổng chính KTX Khu A (Đường Tạ Quang Bửu)", zone_group: "KTX Khu A", lat: 10.87778, lng: 106.80586 },
  { id: 5, name: "ĐH Bách Khoa (BK) - Cổng chính / Nhà xe", zone_group: "Trường Thành viên ĐHQG", lat: 10.88022, lng: 106.80570 },
  { id: 6, name: "ĐH Khoa học Tự nhiên (HCMUS) - Giảng đường E/F", zone_group: "Trường Thành viên ĐHQG", lat: 10.87620, lng: 106.79695 },
  { id: 7, name: "ĐH Công nghệ Thông tin (UIT) - Cổng chính", zone_group: "Trường Thành viên ĐHQG", lat: 10.86999, lng: 106.80343 },
  { id: 8, name: "ĐH KHXH & Nhân văn (USSH) - Cổng chính / Cổng phụ", zone_group: "Trường Thành viên ĐHQG", lat: 10.87310, lng: 106.80201 },
  { id: 9, name: "ĐH Quốc tế (IU) - Nhà xe sinh viên", zone_group: "Trường Thành viên ĐHQG", lat: 10.87768, lng: 106.80128 },
  { id: 10, name: "ĐH Kinh tế - Luật (UEL) - Cổng Quốc lộ 1A", zone_group: "Trường Thành viên ĐHQG", lat: 10.87039, lng: 106.77830 },
  { id: 11, name: "ĐH Khoa học Sức khỏe (UHS) - Khu hành chính / Khoa Y", zone_group: "Trường Thành viên ĐHQG", lat: 10.88821, lng: 106.79795 },
  { id: 12, name: "Trung tâm GDQP & AN (Khu Quân sự) - Cổng chính", zone_group: "Khu Quân sự & Học tập chung", lat: 10.88748, lng: 106.80476 },
  { id: 13, name: "Nhà Văn hóa Sinh viên ĐHQG - Sảnh chính / Bãi giữ xe", zone_group: "Khu Quân sự & Học tập chung", lat: 10.87517, lng: 106.80072 },
  { id: 14, name: "Thư viện Trung tâm ĐHQG - Cổng chính", zone_group: "Khu Quân sự & Học tập chung", lat: 10.87040, lng: 106.79648 },
  { id: 15, name: "Trung tâm Khởi nghiệp & ĐMST (IEC) / Nhà điều hành ĐHQG", zone_group: "Khu Quân sự & Học tập chung", lat: 10.87581, lng: 106.79917 },
  { id: 16, name: "Chợ đêm Làng Đại học / Quảng trường Sáng tạo", zone_group: "Tiện ích & Trung chuyển nội khu", lat: 10.87565, lng: 106.80488 },
  { id: 17, name: "Khu vực Công viên ĐHQG / Ngã tư Hồ Đá", zone_group: "Tiện ích & Trung chuyển nội khu", lat: 10.88146, lng: 106.79884 },
  { id: 18, name: "Trạm xe buýt nội khu Làng Đại học (Trục chính)", zone_group: "Tiện ích & Trung chuyển nội khu", lat: 10.87483, lng: 106.80779 },
];

const STANDARD_CORRIDORS: number[][] = [
  [2, 1, 12, 15, 14, 18, 13, 6, 16, 5, 3],
  [1, 12, 11, 17, 9, 5, 3],
  [3, 5, 16, 8, 7],
  [2, 1, 10],
  [3, 17, 14, 18, 10],
];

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

interface CanonicalHotspotMeta {
  imagePath: string;
  landmarkNote: string;
  mapQuery: string;
  lat: number;
  lng: number;
}

const HOTSPOT_VISUALS: Record<number, CanonicalHotspotMeta> = {
  1: {
    imagePath: "/images/ktx-sidebar.jpg",
    landmarkNote: "Trạm xe buýt & cổng chính Ký túc xá Khu B ĐHQG-HCM (Đông Hòa, Dĩ An)",
    mapQuery: "Ký túc xá Khu B Đại học Quốc gia TP.HCM",
    lat: 10.88214,
    lng: 106.78256,
  },
  2: {
    imagePath: "/images/hotspots/ktx-b-aerial.jpg",
    landmarkNote: "Toàn cảnh cụm tòa C - D Ký túc xá Khu B ĐHQG-HCM hướng ra QL1K",
    mapQuery: "Bến xe buýt Đại học Quốc gia KTX Khu B",
    lat: 10.88418,
    lng: 106.77873,
  },
  3: {
    imagePath: "/images/ktx-dhqg.jpg",
    landmarkNote: "Cổng chính Ký túc xá Khu A ĐHQG-HCM trên trục đường Tạ Quang Bửu",
    mapQuery: "Ký túc xá Khu A Đại học Quốc gia TP.HCM",
    lat: 10.87778,
    lng: 106.80586,
  },
  5: {
    imagePath: "/images/hotspots/hcmut.jpg",
    landmarkNote: "Trường ĐH Bách Khoa ĐHQG-HCM — Cơ sở Dĩ An (Khu giảng đường H1 - H6)",
    mapQuery: "Trường Đại học Bách khoa - Cơ sở Dĩ An, Đông Hòa, Dĩ An",
    lat: 10.88022,
    lng: 106.80570,
  },
  6: {
    imagePath: "/images/hotspots/hcmus.jpg",
    landmarkNote: "Trường ĐH Khoa học Tự nhiên ĐHQG-HCM — Cơ sở Linh Trung",
    mapQuery: "Trường Đại học Khoa học Tự nhiên Cơ sở Linh Trung, Thủ Đức",
    lat: 10.87620,
    lng: 106.79695,
  },
  7: {
    imagePath: "/images/hotspots/uit.jpg",
    landmarkNote: "Cổng chính Trường ĐH Công nghệ Thông tin (UIT) — Đường Hàn Thuyên",
    mapQuery: "Trường Đại học Công nghệ Thông tin - ĐHQG TP.HCM",
    lat: 10.86999,
    lng: 106.80343,
  },
  8: {
    imagePath: "/images/hotspots/ussh.jpg",
    landmarkNote: "Trường ĐH Khoa học Xã hội & Nhân văn ĐHQG-HCM — Cơ sở Thủ Đức",
    mapQuery: "Trường Đại học Khoa học Xã hội và Nhân văn - Cơ sở Thủ Đức",
    lat: 10.87310,
    lng: 106.80201,
  },
  9: {
    imagePath: "/images/hotspots/iu.jpg",
    landmarkNote: "Trường ĐH Quốc tế (IU) ĐHQG-HCM — Khu phố 6, Linh Trung",
    mapQuery: "Trường Đại học Quốc tế - Đại học Quốc gia TP.HCM",
    lat: 10.87768,
    lng: 106.80128,
  },
  10: {
    imagePath: "/images/hotspots/uel.jpg",
    landmarkNote: "Cổng chính Trường ĐH Kinh tế - Luật (UEL) mặt tiền Quốc lộ 1A",
    mapQuery: "Trường Đại học Kinh tế - Luật, Quốc lộ 1A, Thủ Đức",
    lat: 10.87039,
    lng: 106.77830,
  },
  11: {
    imagePath: "/images/hotspots/admin.jpg",
    landmarkNote: "Trường ĐH Khoa học Sức khỏe (UHS) ĐHQG-HCM — Đường Nguyễn Du",
    mapQuery: "Trường Đại học Khoa học Sức khỏe - ĐHQG TP.HCM",
    lat: 10.88821,
    lng: 106.79795,
  },
  12: {
    imagePath: "/images/lang-dai-hoc.jpg",
    landmarkNote: "Cổng chính Trung tâm Giáo dục Quốc phòng & An ninh ĐHQG-HCM",
    mapQuery: "Trung tâm Giáo dục Quốc phòng và An ninh ĐHQG TP.HCM",
    lat: 10.88748,
    lng: 106.80476,
  },
  13: {
    imagePath: "/images/hotspots/nvhsv.jpg",
    landmarkNote: "Tòa lục giác Nhà Văn hóa Sinh viên ĐHQG-HCM (Số 6 Lưu Hữu Phước)",
    mapQuery: "Nhà Văn hóa Sinh viên TP.HCM, Lưu Hữu Phước, Đông Hòa, Dĩ An",
    lat: 10.87517,
    lng: 106.80072,
  },
  14: {
    imagePath: "/images/hotspots/library.jpg",
    landmarkNote: "Thư viện Trung tâm Đại học Quốc gia TP.HCM",
    mapQuery: "Thư viện Trung tâm Đại học Quốc gia TP.HCM",
    lat: 10.87040,
    lng: 106.79648,
  },
  15: {
    imagePath: "/images/hotspots/admin.jpg",
    landmarkNote: "Tòa Nhà điều hành ĐHQG-HCM & Trung tâm Khởi nghiệp ĐMST (IEC)",
    mapQuery: "Nhà điều hành Đại học Quốc gia TP.HCM",
    lat: 10.87581,
    lng: 106.79917,
  },
  16: {
    imagePath: "/images/ktx-dhqg.jpg",
    landmarkNote: "Quảng trường Sáng tạo & Khu Chợ đêm Làng Đại học (KTX Khu A)",
    mapQuery: "Quảng Trường Sáng Tạo, Đông Hòa, Dĩ An",
    lat: 10.87565,
    lng: 106.80488,
  },
  17: {
    imagePath: "/images/lang-dai-hoc.jpg",
    landmarkNote: "Khu vực Công viên ĐHQG & cụm Hồ Đá Làng Đại học",
    mapQuery: "Hồ Đá Làng Đại học Thủ Đức",
    lat: 10.88146,
    lng: 106.79884,
  },
  18: {
    imagePath: "/images/hotspots/bus.jpg",
    landmarkNote: "Bến xe buýt Khu A — Trục trung chuyển xe buýt nội khu Làng Đại học",
    mapQuery: "Bến xe buýt Khu A Đại học Quốc gia TP.HCM",
    lat: 10.87483,
    lng: 106.80779,
  },
};

function resolveCanonicalHotspot(
  hotspot: Pick<Hotspot, "id" | "name" | "lat" | "lng">
): CanonicalHotspotMeta {
  if (HOTSPOT_VISUALS[hotspot.id]) {
    return HOTSPOT_VISUALS[hotspot.id];
  }
  const lower = hotspot.name.toLowerCase();
  if (lower.includes("bách khoa") || lower.includes("bk")) return HOTSPOT_VISUALS[5];
  if (lower.includes("tự nhiên") || lower.includes("hcmus")) return HOTSPOT_VISUALS[6];
  if (lower.includes("thông tin") || lower.includes("uit")) return HOTSPOT_VISUALS[7];
  if (lower.includes("nhân văn") || lower.includes("ussh")) return HOTSPOT_VISUALS[8];
  if (lower.includes("quốc tế") || lower.includes("iu")) return HOTSPOT_VISUALS[9];
  if (lower.includes("kinh tế") || lower.includes("uel")) return HOTSPOT_VISUALS[10];
  if (lower.includes("sức khỏe") || lower.includes("uhs")) return HOTSPOT_VISUALS[11];
  if (lower.includes("quốc phòng") || lower.includes("quân sự")) return HOTSPOT_VISUALS[12];
  if (lower.includes("văn hóa")) return HOTSPOT_VISUALS[13];
  if (lower.includes("thư viện")) return HOTSPOT_VISUALS[14];
  if (lower.includes("chợ đêm") || lower.includes("sáng tạo")) return HOTSPOT_VISUALS[16];
  if (lower.includes("hồ đá") || lower.includes("công viên")) return HOTSPOT_VISUALS[17];
  if (lower.includes("xe buýt") && !lower.includes("khu b")) return HOTSPOT_VISUALS[18];
  if (lower.includes("tòa c") || lower.includes("ql1k")) return HOTSPOT_VISUALS[2];
  if (lower.includes("khu b")) return HOTSPOT_VISUALS[1];
  if (lower.includes("khu a")) return HOTSPOT_VISUALS[3];
  return HOTSPOT_VISUALS[15];
}

export interface HotspotVisualInfo {
  imageUrl: string;
  landmarkNote: string;
  verifiedLat: number;
  verifiedLng: number;
  googleMapsUrl: string;
  streetViewUrl: string;
  mapEmbedUrl: string;
  satelliteEmbedUrl: string;
}

export function getHotspotVisualInfo(
  hotspot: Pick<Hotspot, "id" | "name" | "lat" | "lng">
): HotspotVisualInfo {
  const matched = resolveCanonicalHotspot(hotspot);
  const encodedPlace = encodeURIComponent(matched.mapQuery);
  const coords = `${matched.lat},${matched.lng}`;

  return {
    imageUrl: `${BASE_PATH}${matched.imagePath}?v=2`,
    landmarkNote: matched.landmarkNote,
    verifiedLat: matched.lat,
    verifiedLng: matched.lng,
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodedPlace}`,
    streetViewUrl: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${coords}`,
    mapEmbedUrl: `https://maps.google.com/maps?q=${encodedPlace}&ll=${coords}&t=m&z=17&hl=vi&output=embed`,
    satelliteEmbedUrl: `https://maps.google.com/maps?q=${encodedPlace}&ll=${coords}&t=h&z=18&hl=vi&output=embed`,
  };
}

export function getGoogleDirectionsUrl(
  origin: Pick<Hotspot, "id" | "name" | "lat" | "lng">,
  dest: Pick<Hotspot, "id" | "name" | "lat" | "lng">
): string {
  const o = resolveCanonicalHotspot(origin);
  const d = resolveCanonicalHotspot(dest);
  return `https://www.google.com/maps/dir/?api=1&origin=${o.lat},${o.lng}&destination=${d.lat},${d.lng}&travelmode=two-wheeler`;
}
