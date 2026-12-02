"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { checkAccountLock } from "@/lib/utils/lock";
import { getRouteMatchPriority } from "@/lib/utils/route-match";
import { HOTSPOTS_SEED, suggestRouteHotspotIds } from "@/lib/constants/hotspots";
import type { ActionResult } from "@/actions/auth";
import type {
  GenderFilter,
  Hotspot,
  Ride,
  RideWithDriver,
} from "@/types/database";

export interface CreateRideInput {
  originHotspotId: number;
  destHotspotId: number;
  routeHotspotIds?: number[];
  departureTime: string;
  proposedFee: number;
  genderFilter: GenderFilter;
  hasExtraHelmet: boolean;
  note?: string;
}

/**
 * FR-03: Đăng chuyến mới (Chủ xe).
 * - Kiểm tra khóa nick (locked_until / is_permanently_banned).
 * - Kiểm tra thông tin xe & cam kết GPLX + Bảo hiểm TNDS.
 * - KHÔNG giới hạn số lượt đăng/chốt trong ngày (FR-03.4).
 */
export async function createRide(
  input: CreateRideInput
): Promise<ActionResult<Ride>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, message: "Bạn cần đăng nhập để đăng chuyến." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select(
      "id, is_permanently_banned, locked_until, license_plate, vehicle_desc, driver_safety_pledged"
    )
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    return { ok: false, message: "Vui lòng hoàn tất hồ sơ sinh viên trước khi đăng chuyến." };
  }

  const lockStatus = checkAccountLock(profile);
  if (lockStatus.isLocked) {
    return { ok: false, message: lockStatus.reason! };
  }

  if (!profile.license_plate || !profile.vehicle_desc || !profile.driver_safety_pledged) {
    return {
      ok: false,
      message:
        "Bạn cần khai báo Biển số xe, Mô tả xe và tích cam kết GPLX + Bảo hiểm TNDS trong hồ sơ để đăng chuyến.",
    };
  }

  if (input.originHotspotId === input.destHotspotId) {
    return { ok: false, message: "Điểm đi và Điểm đến không được trùng nhau." };
  }

  const departure = new Date(input.departureTime);
  if (Number.isNaN(departure.getTime()) || departure.getTime() <= Date.now()) {
    return { ok: false, message: "Giờ xuất phát phải lớn hơn thời điểm hiện tại." };
  }

  if (input.proposedFee < 0 || !Number.isFinite(input.proposedFee)) {
    return { ok: false, message: "Số tiền đề xuất phải >= 0đ." };
  }

  const routeIds =
    input.routeHotspotIds && input.routeHotspotIds.length >= 2
      ? input.routeHotspotIds
      : suggestRouteHotspotIds(input.originHotspotId, input.destHotspotId);

  const { data: ride, error } = await supabase
    .from("rides")
    .insert({
      driver_id: user.id,
      origin_hotspot_id: input.originHotspotId,
      dest_hotspot_id: input.destHotspotId,
      route_hotspot_ids: routeIds,
      departure_time: departure.toISOString(),
      proposed_fee: Math.round(input.proposedFee),
      gender_filter: input.genderFilter,
      has_extra_helmet: input.hasExtraHelmet,
      note: input.note?.trim() || null,
      status: "OPEN",
    })
    .select("*")
    .single();

  if (error || !ride) {
    return { ok: false, message: error?.message || "Không thể tạo chuyến đi." };
  }

  revalidatePath("/");
  return { ok: true, message: "Đăng chuyến thành công!", data: ride as Ride };
}

export interface RideFilters {
  originHotspotId?: number;
  destHotspotId?: number;
  timeFrom?: string;
  timeTo?: string;
  onlySameGender?: boolean;
}

/**
 * FR-04: Bảng tin & Lọc chuyến (Bạn đi nhờ).
 * - Tự động ẩn chuyến "Chỉ cùng giới" đối với tài khoản khác giới (FR-04.3).
 * - Hỗ trợ khớp cùng lộ trình với thứ tự ưu tiên 1 -> 2 -> 3 và điểm kết thúc không vượt quá Chủ xe.
 */
export async function filterRides(
  filters: RideFilters = {}
): Promise<ActionResult<RideWithDriver[]>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let currentUserGender: string | null = null;
  if (user) {
    const { data: me } = await supabase
      .from("profiles")
      .select("gender")
      .eq("id", user.id)
      .maybeSingle();
    currentUserGender = me?.gender ?? null;
  }

  let query = supabase
    .from("rides")
    .select(
      `
      *,
      driver:profiles!rides_driver_id_fkey (
        id, full_name, university, dorm_zone, gender,
        license_plate, vehicle_desc, trust_score, rating_avg, rating_count
      ),
      origin_hotspot:hotspots!rides_origin_hotspot_id_fkey (*),
      dest_hotspot:hotspots!rides_dest_hotspot_id_fkey (*)
    `
    )
    .eq("status", "OPEN")
    .gte("departure_time", filters.timeFrom || new Date().toISOString())
    .order("departure_time", { ascending: true });

  if (filters.timeTo) {
    query = query.lte("departure_time", filters.timeTo);
  }

  const { data, error } = await query;

  if (error) {
    return { ok: false, message: error.message };
  }

  const rawRides = (data || []) as unknown as RideWithDriver[];

  const filtered: RideWithDriver[] = [];

  for (const ride of rawRides) {
    // FR-04.3: Ẩn chuyến "Chỉ cùng giới" với tài khoản khác giới
    if (
      ride.gender_filter === "SAME_GENDER" &&
      currentUserGender &&
      ride.driver.gender !== currentUserGender
    ) {
      continue;
    }

    // Bộ lọc "Chỉ cùng giới" từ phía Bạn đi nhờ
    if (
      filters.onlySameGender &&
      currentUserGender &&
      ride.driver.gender !== currentUserGender
    ) {
      continue;
    }

    // Lọc theo Điểm đi & Điểm đến (hỗ trợ cùng lộ trình + thứ tự ưu tiên)
    if (filters.originHotspotId && filters.destHotspotId) {
      const priority = getRouteMatchPriority(
        ride.origin_hotspot_id,
        ride.dest_hotspot_id,
        ride.route_hotspot_ids || [],
        filters.originHotspotId,
        filters.destHotspotId
      );
      if (!priority) continue;
      filtered.push({ ...ride, match_priority: priority });
    } else if (filters.originHotspotId) {
      const route = ride.route_hotspot_ids?.length
        ? ride.route_hotspot_ids
        : [ride.origin_hotspot_id, ride.dest_hotspot_id];
      const idx = route.indexOf(filters.originHotspotId);
      if (idx === -1 || idx === route.length - 1) continue;
      filtered.push({
        ...ride,
        match_priority: ride.origin_hotspot_id === filters.originHotspotId ? 1 : 3,
      });
    } else if (filters.destHotspotId) {
      const route = ride.route_hotspot_ids?.length
        ? ride.route_hotspot_ids
        : [ride.origin_hotspot_id, ride.dest_hotspot_id];
      const idx = route.indexOf(filters.destHotspotId);
      if (idx <= 0) continue;
      filtered.push({
        ...ride,
        match_priority: ride.dest_hotspot_id === filters.destHotspotId ? 1 : 2,
      });
    } else {
      filtered.push({ ...ride, match_priority: 1 });
    }
  }

  // Sắp xếp theo: match_priority (1->2->3) -> giờ khởi hành -> Điểm Uy Tín
  filtered.sort((a, b) => {
    const pA = a.match_priority ?? 1;
    const pB = b.match_priority ?? 1;
    if (pA !== pB) return pA - pB;

    const tA = new Date(a.departure_time).getTime();
    const tB = new Date(b.departure_time).getTime();
    if (tA !== tB) return tA - tB;

    return (b.driver.trust_score ?? 5) - (a.driver.trust_score ?? 5);
  });

  return { ok: true, message: "OK", data: filtered };
}

/**
 * Lấy danh sách Hotspots (ưu tiên đọc từ DB, fallback về seed tĩnh nếu chưa kết nối Supabase).
 */
export async function getHotspots(): Promise<Hotspot[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("hotspots")
      .select("*")
      .order("id", { ascending: true });
    if (!error && data && data.length > 0) {
      return data as Hotspot[];
    }
  } catch {
    // Fallback to static seed
  }
  return HOTSPOTS_SEED;
}

/**
 * Kiểm tra trạng thái khóa của người dùng hiện tại (Server Action tiện ích cho UI).
 */
export async function getCurrentUserLockStatus() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { isAuthenticated: false, isLocked: false };

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_permanently_banned, locked_until")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) return { isAuthenticated: true, isLocked: false };
  return { isAuthenticated: true, ...checkAccountLock(profile) };
}
