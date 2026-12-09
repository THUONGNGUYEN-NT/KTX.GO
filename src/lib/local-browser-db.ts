import { HOTSPOTS_SEED } from "@/lib/constants/hotspots";
import type {
  Conversation,
  Message,
  Profile,
  Ride,
  RideWithDriver,
} from "@/types/database";

const DB_KEY = "ktxgo_browser_db_v1";
const UID_KEY = "ktxgo_browser_uid";

export interface BrowserLocalDb {
  profiles: Profile[];
  passwords: Record<string, string>;
  rides: Ride[];
  conversations: Conversation[];
  messages: Message[];
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function buildSeedDb(): BrowserLocalDb {
  const now = new Date().toISOString();
  const in1h = new Date(Date.now() + 3_600_000).toISOString();
  const in2h = new Date(Date.now() + 2 * 3_600_000).toISOString();

  const p1 = "11111111-1111-4111-8111-111111111111";
  const p2 = "22222222-2222-4222-8222-222222222222";
  const p3 = "33333333-3333-4333-8333-333333333333";
  const p4 = "44444444-4444-4444-8444-444444444444";
  const p5 = "00000000-0000-4000-8000-000000000000";

  const profiles: Profile[] = [
    {
      id: p1,
      full_name: "Minh Anh",
      student_email: "minhanh@st.uel.edu.vn",
      student_id_hash: "seed-hash-1",
      university: "ĐH Kinh tế - Luật (UEL)",
      dorm_zone: "KHU_B",
      gender: "NU",
      role: "USER",
      is_verified_student: true,
      avatar_url: null,
      license_plate: "59X1-888.12",
      vehicle_desc: "Vision Trắng",
      driver_safety_pledged: true,
      tos_accepted_at: now,
      trust_score: 5.0,
      rating_avg: 5.0,
      rating_count: 12,
      yellow_cancel_count_month: 0,
      no_show_count: 0,
      locked_until: null,
      is_permanently_banned: false,
      created_at: now,
    },
    {
      id: p2,
      full_name: "Hoàng Nam",
      student_email: "hoangnam@hcmut.edu.vn",
      student_id_hash: "seed-hash-2",
      university: "ĐH Bách Khoa (HCMUT)",
      dorm_zone: "KHU_A",
      gender: "NAM",
      role: "USER",
      is_verified_student: true,
      avatar_url: null,
      license_plate: "59P2-456.78",
      vehicle_desc: "Wave Alpha Đen",
      driver_safety_pledged: true,
      tos_accepted_at: now,
      trust_score: 4.9,
      rating_avg: 4.9,
      rating_count: 8,
      yellow_cancel_count_month: 0,
      no_show_count: 0,
      locked_until: null,
      is_permanently_banned: false,
      created_at: now,
    },
    {
      id: p3,
      full_name: "Thảo Vy",
      student_email: "23520001@gm.uit.edu.vn",
      student_id_hash: "seed-hash-3",
      university: "ĐH Công nghệ Thông tin (UIT)",
      dorm_zone: "KHU_B",
      gender: "NU",
      role: "USER",
      is_verified_student: true,
      avatar_url: null,
      license_plate: null,
      vehicle_desc: null,
      driver_safety_pledged: false,
      tos_accepted_at: now,
      trust_score: 5.0,
      rating_avg: 5.0,
      rating_count: 3,
      yellow_cancel_count_month: 0,
      no_show_count: 0,
      locked_until: null,
      is_permanently_banned: false,
      created_at: now,
    },
    {
      id: p4,
      full_name: "Mộng Thương",
      student_email: "2356210065@hcmussh.edu.vn",
      student_id_hash: "seed-hash-4",
      university: "ĐH KHXH & Nhân văn (USSH)",
      dorm_zone: "KHU_A",
      gender: "NU",
      role: "USER",
      is_verified_student: true,
      avatar_url: null,
      license_plate: "59C1-235.62",
      vehicle_desc: "Janus Xanh",
      driver_safety_pledged: true,
      tos_accepted_at: now,
      trust_score: 5.0,
      rating_avg: 5.0,
      rating_count: 6,
      yellow_cancel_count_month: 0,
      no_show_count: 0,
      locked_until: null,
      is_permanently_banned: false,
      created_at: now,
    },
    {
      id: p5,
      full_name: "Quản trị viên KTXGo",
      student_email: "admin@vnuhcm.edu.vn",
      student_id_hash: "admin-hash",
      university: "ĐH Bách Khoa (HCMUT)",
      dorm_zone: "KHU_B",
      gender: "NAM",
      role: "ADMIN",
      is_verified_student: true,
      avatar_url: null,
      license_plate: null,
      vehicle_desc: null,
      driver_safety_pledged: false,
      tos_accepted_at: now,
      trust_score: 5.0,
      rating_avg: 5.0,
      rating_count: 5,
      yellow_cancel_count_month: 0,
      no_show_count: 0,
      locked_until: null,
      is_permanently_banned: false,
      created_at: now,
    },
  ];

  const passwords: Record<string, string> = {
    "minhanh@st.uel.edu.vn": "12345",
    "hoangnam@hcmut.edu.vn": "12345",
    "23520001@gm.uit.edu.vn": "12345",
    "2356210065@hcmussh.edu.vn": "12345",
    "admin@vnuhcm.edu.vn": "12345",
  };

  const rides: Ride[] = [
    {
      id: "aaaa1111-1111-4111-8111-111111111111",
      driver_id: p1,
      origin_hotspot_id: 1,
      dest_hotspot_id: 10,
      route_hotspot_ids: [1, 10],
      departure_time: in1h,
      proposed_fee: 10000,
      gender_filter: "SAME_GENDER",
      has_extra_helmet: true,
      note: "Đợi ở trạm xe buýt cổng chính KTX Khu B nhé.",
      status: "OPEN",
      created_at: now,
    },
    {
      id: "aaaa2222-2222-4222-8222-222222222222",
      driver_id: p2,
      origin_hotspot_id: 3,
      dest_hotspot_id: 12,
      route_hotspot_ids: [3, 5, 16, 12],
      departure_time: in2h,
      proposed_fee: 0,
      gender_filter: "ALL",
      has_extra_helmet: true,
      note: "Tiện đường đi học Quốc phòng, bạn nào đi ké nhắn mình nha.",
      status: "OPEN",
      created_at: now,
    },
  ];

  return {
    profiles,
    passwords,
    rides,
    conversations: [],
    messages: [],
  };
}

export function readBrowserDb(): BrowserLocalDb {
  if (typeof window === "undefined") return buildSeedDb();
  try {
    const raw = window.localStorage.getItem(DB_KEY);
    if (!raw) {
      const seed = buildSeedDb();
      window.localStorage.setItem(DB_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as BrowserLocalDb;
    // Tự động gia hạn 2 chuyến mẫu nếu đã quá giờ hiện tại để luôn có dữ liệu hiển thị khi test
    let touched = false;
    for (const r of parsed.rides) {
      if (
        (r.id === "aaaa1111-1111-4111-8111-111111111111" ||
          r.id === "aaaa2222-2222-4222-8222-222222222222") &&
        r.status === "OPEN" &&
        new Date(r.departure_time).getTime() <= Date.now()
      ) {
        const offset = r.id.startsWith("aaaa1111") ? 3_600_000 : 2 * 3_600_000;
        r.departure_time = new Date(Date.now() + offset).toISOString();
        touched = true;
      }
    }
    if (touched) {
      window.localStorage.setItem(DB_KEY, JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    return buildSeedDb();
  }
}

export function writeBrowserDb(db: BrowserLocalDb): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DB_KEY, JSON.stringify(db));
}

export function getBrowserSessionUid(): string | null {
  if (typeof window === "undefined") return null;
  // Luôn xóa phiên Local Browser DB cũ (nếu còn sót trong localStorage) để ép đồng bộ 100% qua Supabase Cloud
  if (window.localStorage.getItem(UID_KEY)) {
    window.localStorage.removeItem(UID_KEY);
    window.localStorage.removeItem(DB_KEY);
  }
  return null;
}

export function setBrowserSessionUid(uid: string | null): void {
  if (typeof window === "undefined") return;
  if (uid) window.localStorage.setItem(UID_KEY, uid);
  else window.localStorage.removeItem(UID_KEY);
}

export function newBrowserUuid(): string {
  return makeUuid();
}

export function hydrateBrowserRide(
  ride: Ride,
  db: BrowserLocalDb
): RideWithDriver | null {
  const driver = db.profiles.find((p) => p.id === ride.driver_id);
  const origin = HOTSPOTS_SEED.find((h) => h.id === ride.origin_hotspot_id);
  const dest = HOTSPOTS_SEED.find((h) => h.id === ride.dest_hotspot_id);
  if (!driver || !origin || !dest) return null;

  return {
    ...ride,
    driver: {
      id: driver.id,
      full_name: driver.full_name,
      university: driver.university,
      dorm_zone: driver.dorm_zone,
      gender: driver.gender,
      avatar_url: driver.avatar_url ?? null,
      license_plate: driver.license_plate,
      vehicle_desc: driver.vehicle_desc,
      trust_score: driver.trust_score,
      rating_avg: driver.rating_avg,
      rating_count: driver.rating_count,
    },
    origin_hotspot: origin,
    dest_hotspot: dest,
  };
}
