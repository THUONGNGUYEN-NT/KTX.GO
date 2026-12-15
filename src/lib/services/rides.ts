import { createClient } from "@/lib/supabase/client";
import { checkAccountLock } from "@/lib/utils/lock";
import { getDriverPostingGate } from "@/lib/utils/driver-docs";
import { getRouteMatchPriority } from "@/lib/utils/route-match";
import { HOTSPOTS_SEED, suggestRouteHotspotIds } from "@/lib/constants/hotspots";
import {
  getBrowserSessionUid,
  hydrateBrowserRide,
  newBrowserUuid,
  readBrowserDb,
  writeBrowserDb,
} from "@/lib/local-browser-db";
import { fetchMyFullProfile, type ActionResult } from "@/lib/services/auth";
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
  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const prof = db.profiles.find((p) => p.id === localUid);
    if (!prof) return { ok: false, message: "Bạn cần đăng nhập để đăng chuyến." };
    const lock = checkAccountLock(prof);
    if (lock.isLocked) return { ok: false, message: lock.reason! };
    if (!prof.license_plate || !prof.vehicle_desc || !prof.driver_safety_pledged) {
      return {
        ok: false,
        message: "Bạn cần khai báo Biển số xe, Mô tả xe và cam kết GPLX + Bảo hiểm TNDS.",
      };
    }
    if (input.originHotspotId === input.destHotspotId) {
      return { ok: false, message: "Điểm đi và Điểm đến không được trùng nhau." };
    }
    const departure = new Date(input.departureTime);
    if (Number.isNaN(departure.getTime()) || departure.getTime() <= Date.now()) {
      return { ok: false, message: "Giờ xuất phát phải lớn hơn thời điểm hiện tại." };
    }
    const routeIds =
      input.routeHotspotIds && input.routeHotspotIds.length >= 2
        ? input.routeHotspotIds
        : suggestRouteHotspotIds(input.originHotspotId, input.destHotspotId);
    const ride: Ride = {
      id: newBrowserUuid(),
      driver_id: localUid,
      origin_hotspot_id: input.originHotspotId,
      dest_hotspot_id: input.destHotspotId,
      route_hotspot_ids: routeIds,
      departure_time: departure.toISOString(),
      proposed_fee: Math.max(0, Math.round(input.proposedFee)),
      gender_filter: input.genderFilter,
      has_extra_helmet: input.hasExtraHelmet,
      note: input.note?.trim() || null,
      status: "OPEN",
      created_at: new Date().toISOString(),
    };
    db.rides.push(ride);
    writeBrowserDb(db);
    return { ok: true, message: "Đăng chuyến thành công!", data: ride };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập để đăng chuyến." };

  const profile = await fetchMyFullProfile();

  if (!profile) {
    return { ok: false, message: "Vui lòng hoàn tất hồ sơ sinh viên trước khi đăng chuyến." };
  }

  const lockStatus = checkAccountLock(profile);
  if (lockStatus.isLocked) return { ok: false, message: lockStatus.reason! };

  const driverGate = getDriverPostingGate(profile);
  if (!driverGate.allowed) {
    return {
      ok: false,
      message:
        driverGate.reason ||
        "Bạn cần nộp đủ ảnh GPLX, Cà vẹt xe, CCCD trong mục Cá nhân và chờ Admin phê duyệt trước khi đăng chuyến.",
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

export async function expireOverdueOpenRides(): Promise<number> {
  const nowMs = Date.now();
  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    let changed = 0;
    for (const r of db.rides) {
      if (r.status === "OPEN" && new Date(r.departure_time).getTime() < nowMs) {
        r.status = "EXPIRED";
        changed += 1;
      }
    }
    for (const c of db.conversations) {
      if (c.match_status === "CHATTING") {
        const ride = db.rides.find((r) => r.id === c.ride_id);
        if (ride && new Date(ride.departure_time).getTime() < nowMs - 15 * 60_000) {
          c.match_status = "EXPIRED";
        }
      }
    }
    if (changed > 0) writeBrowserDb(db);
    return changed;
  }

  try {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("expire_overdue_rides");
    if (!error && typeof data === "number") return data;

    // Fallback nếu DB chưa chạy hàm RPC expire_overdue_rides: tự cập nhật tin quá hạn của chính user
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const nowIso = new Date(nowMs).toISOString();
      const { error: updErr } = await supabase
        .from("rides")
        .update({ status: "EXPIRED" })
        .eq("driver_id", user.id)
        .eq("status", "OPEN")
        .lt("departure_time", nowIso);
      if (updErr && /check constraint/i.test(updErr.message)) {
        await supabase
          .from("rides")
          .update({ status: "CANCELLED" })
          .eq("driver_id", user.id)
          .eq("status", "OPEN")
          .lt("departure_time", nowIso);
      }
    }
  } catch {
    // Non-blocking cleanup
  }
  return 0;
}

export async function filterRides(
  filters: RideFilters = {}
): Promise<ActionResult<RideWithDriver[]>> {
  await expireOverdueOpenRides();
  const localUid = getBrowserSessionUid();
  let currentUserId: string | null = localUid || null;
  let currentUserGender: string | null = null;
  let rawRides: RideWithDriver[] = [];

  if (localUid) {
    const db = readBrowserDb();
    const me = db.profiles.find((p) => p.id === localUid);
    currentUserGender = me?.gender ?? null;
    const minMs = new Date(filters.timeFrom || Date.now()).getTime();
    const maxMs = filters.timeTo ? new Date(filters.timeTo).getTime() : null;
    rawRides = db.rides
      .filter((r) => {
        if (r.status !== "OPEN") return false;
        const t = new Date(r.departure_time).getTime();
        if (t < minMs) return false;
        if (maxMs && t > maxMs) return false;
        return true;
      })
      .map((r) => hydrateBrowserRide(r, db))
      .filter((r): r is RideWithDriver => r !== null);
  } else {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      currentUserId = user.id;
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

    rawRides = (data || []) as unknown as RideWithDriver[];
  }
  const filtered: RideWithDriver[] = [];

  for (const ride of rawRides) {
    if (currentUserId && ride.driver_id === currentUserId) {
      continue;
    }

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

  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const ride = db.rides.find((r) => r.id === rideId && r.driver_id === localUid);
    if (!ride) return { ok: false, message: "Không tìm thấy tin đăng của bạn." };
    if (ride.status !== "OPEN") {
      return { ok: false, message: "Chỉ chỉnh sửa được chuyến đang mở." };
    }
    if (new Date(ride.departure_time).getTime() <= Date.now()) {
      return { ok: false, message: "Tin đăng này đã quá hạn giờ khởi hành, không thể chỉnh sửa." };
    }
    ride.origin_hotspot_id = input.originHotspotId;
    ride.dest_hotspot_id = input.destHotspotId;
    ride.route_hotspot_ids = routeIds;
    ride.departure_time = departure.toISOString();
    ride.proposed_fee = Math.round(input.proposedFee);
    ride.gender_filter = input.genderFilter;
    ride.has_extra_helmet = input.hasExtraHelmet;
    ride.note = input.note?.trim() || null;
    writeBrowserDb(db);
    return { ok: true, message: "Đã cập nhật tin đăng!", data: ride };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Vui lòng đăng nhập." };

  const { data: existing } = await supabase
    .from("rides")
    .select("id, status, departure_time")
    .eq("id", rideId)
    .eq("driver_id", user.id)
    .maybeSingle();

  if (!existing) {
    return { ok: false, message: "Không tìm thấy tin đăng của bạn." };
  }
  if (existing.status !== "OPEN") {
    return { ok: false, message: "Chỉ chỉnh sửa được tin đăng đang mở." };
  }
  if (new Date(existing.departure_time).getTime() <= Date.now()) {
    return { ok: false, message: "Tin đăng này đã quá hạn giờ khởi hành, không thể chỉnh sửa." };
  }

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
  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const idx = db.rides.findIndex((r) => r.id === rideId && r.driver_id === localUid);
    if (idx < 0) return { ok: false, message: "Không tìm thấy tin đăng của bạn." };
    if (db.rides[idx].status === "MATCHED") {
      return {
        ok: false,
        message: "Chuyến này đã chốt người đi cùng. Vui lòng vào Box Chat để hủy theo quy chế.",
      };
    }
    if (
      db.rides[idx].status !== "OPEN" ||
      new Date(db.rides[idx].departure_time).getTime() <= Date.now()
    ) {
      return {
        ok: false,
        message: "Chỉ có thể xóa tin đăng đang mở và vẫn còn hạn khởi hành.",
      };
    }
    db.rides[idx].status = "CANCELLED";
    writeBrowserDb(db);
    return { ok: true, message: "Đã xóa tin đăng khỏi bảng tin." };
  }
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Vui lòng đăng nhập." };

  const { data: existing } = await supabase
    .from("rides")
    .select("id, status, departure_time")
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
  if (
    existing.status !== "OPEN" ||
    new Date(existing.departure_time).getTime() <= Date.now()
  ) {
    return {
      ok: false,
      message: "Chỉ có thể xóa tin đăng đang mở và vẫn còn hạn khởi hành.",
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
