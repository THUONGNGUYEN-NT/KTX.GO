import { createClient } from "@/lib/supabase/client";
import { checkAccountLock } from "@/lib/utils/lock";
import { getRouteMatchPriority } from "@/lib/utils/route-match";
import { HOTSPOTS_SEED, suggestRouteHotspotIds } from "@/lib/constants/hotspots";
import type { ActionResult } from "@/lib/services/auth";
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

export async function createRide(
  input: CreateRideInput
): Promise<ActionResult<Ride>> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập để đăng chuyến." };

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
  if (lockStatus.isLocked) return { ok: false, message: lockStatus.reason! };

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

  return { ok: true, message: "Đăng chuyến thành công!", data: ride as Ride };
}

export interface RideFilters {
  originHotspotId?: number;
  destHotspotId?: number;
  timeFrom?: string;
  timeTo?: string;
  onlySameGender?: boolean;
}

export async function filterRides(
  filters: RideFilters = {}
): Promise<ActionResult<RideWithDriver[]>> {
  const supabase = createClient();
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
        id, full_name, university, dorm_zone, gender, avatar_url,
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
  if (error) return { ok: false, message: error.message };

  const rawRides = (data || []) as unknown as RideWithDriver[];
  const filtered: RideWithDriver[] = [];

  for (const ride of rawRides) {
    if (
      ride.gender_filter === "SAME_GENDER" &&
      currentUserGender &&
      ride.driver.gender !== currentUserGender
    ) {
      continue;
    }

    if (
      filters.onlySameGender &&
      currentUserGender &&
      ride.driver.gender !== currentUserGender
    ) {
      continue;
    }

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
    } else {
      filtered.push({ ...ride, match_priority: 1 });
    }
  }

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

export async function getHotspots(): Promise<Hotspot[]> {
  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("hotspots")
      .select("*")
      .order("id", { ascending: true });
    if (!error && data && data.length > 0) return data as Hotspot[];
  } catch {
    // Fallback
  }
  return HOTSPOTS_SEED;
}

export async function updateMyRide(
  rideId: string,
  input: CreateRideInput
): Promise<ActionResult<Ride>> {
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

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Vui lòng đăng nhập." };

  const { data, error } = await supabase
    .from("rides")
    .update({
      origin_hotspot_id: input.originHotspotId,
      dest_hotspot_id: input.destHotspotId,
      route_hotspot_ids: routeIds,
      departure_time: departure.toISOString(),
      proposed_fee: Math.round(input.proposedFee),
      gender_filter: input.genderFilter,
      has_extra_helmet: input.hasExtraHelmet,
      note: input.note?.trim() || null,
    })
    .eq("id", rideId)
    .eq("driver_id", user.id)
    .eq("status", "OPEN")
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, message: error?.message || "Không thể chỉnh sửa chuyến đi này." };
  }
  return { ok: true, message: "Đã cập nhật tin đăng!", data: data as Ride };
}

export async function deleteMyRide(rideId: string): Promise<ActionResult> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Vui lòng đăng nhập." };

  const { data: existing } = await supabase
    .from("rides")
    .select("id, status")
    .eq("id", rideId)
    .eq("driver_id", user.id)
    .maybeSingle();

  if (!existing) return { ok: false, message: "Không tìm thấy tin đăng của bạn." };
  if (existing.status === "MATCHED") {
    return {
      ok: false,
      message: "Chuyến này đã chốt người đi cùng. Vui lòng vào Box Chat để hủy theo quy chế.",
    };
  }

  const { error } = await supabase
    .from("rides")
    .update({ status: "CANCELLED" })
    .eq("id", rideId)
    .eq("driver_id", user.id);

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Đã xóa tin đăng khỏi bảng tin." };
}
