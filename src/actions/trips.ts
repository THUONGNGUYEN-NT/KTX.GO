"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isWithinCheckinRadius } from "@/lib/utils/gps";
import {
  clampTrustScore,
  evaluateCancelTier,
  isWithinCheckinWindow,
} from "@/lib/utils/penalties";
import type { ActionResult } from "@/actions/auth";

/**
 * Hủy tự động các chuyến OPEN/MATCHED sắp tới của người dùng khi bị khóa nick,
 * đồng thời thông báo (cập nhật trạng thái) cho đối phương.
 */
async function cancelUpcomingRidesForLockedUser(userId: string) {
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  // Hủy các chuyến do user làm Chủ xe
  const { data: driverRides } = await admin
    .from("rides")
    .select("id")
    .eq("driver_id", userId)
    .in("status", ["OPEN", "MATCHED"])
    .gt("departure_time", nowIso);

  if (driverRides && driverRides.length > 0) {
    const rideIds = driverRides.map((r) => r.id);
    await admin.from("rides").update({ status: "CANCELLED" }).in("id", rideIds);
    await admin
      .from("conversations")
      .update({ match_status: "CANCELLED" })
      .in("ride_id", rideIds)
      .in("match_status", ["CHATTING", "CONFIRMED"]);
  }

  // Hủy các cuộc hội thoại đã chốt mà user làm Bạn đi nhờ -> mở lại chuyến cho Chủ xe
  const { data: passengerConvs } = await admin
    .from("conversations")
    .select("id, ride_id, rides!inner(departure_time)")
    .eq("passenger_id", userId)
    .eq("match_status", "CONFIRMED");

  if (passengerConvs && passengerConvs.length > 0) {
    for (const conv of passengerConvs) {
      await admin
        .from("conversations")
        .update({ match_status: "CANCELLED" })
        .eq("id", conv.id);
      await admin
        .from("rides")
        .update({ status: "OPEN" })
        .eq("id", conv.ride_id)
        .gt("departure_time", nowIso);
    }
  }
}

/**
 * FR-06: Check-in GPS tại điểm hẹn thực tế (pickup_hotspot_id) với bán kính <= 200m.
 * Nếu cả 2 bên đều đã Check-in, hệ thống đánh dấu đủ điều kiện hoàn thành.
 */
export async function checkInAtPickup(
  conversationId: string,
  userLat: number,
  userLng: number
): Promise<ActionResult<{ distanceMeters: number; bothCheckedIn: boolean }>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const { data: conv, error } = await supabase
    .from("conversations")
    .select(
      `
      id, driver_id, passenger_id, match_status, driver_checkin_at, passenger_checkin_at,
      ride:rides!inner(departure_time),
      pickup:hotspots!conversations_pickup_hotspot_id_fkey(name, lat, lng)
    `
    )
    .eq("id", conversationId)
    .single();

  if (error || !conv) {
    return { ok: false, message: "Không tìm thấy phiên chuyến đi." };
  }

  if (conv.driver_id !== user.id && conv.passenger_id !== user.id) {
    return { ok: false, message: "Bạn không thuộc chuyến đi này." };
  }

  if (conv.match_status !== "CONFIRMED") {
    return { ok: false, message: "Chỉ Check-in GPS khi chuyến đã Chốt 2 chiều." };
  }

  const ride = conv.ride as unknown as { departure_time: string };
  const pickup = conv.pickup as unknown as { name: string; lat: number; lng: number };

  const windowCheck = isWithinCheckinWindow(ride.departure_time);
  if (!windowCheck.open) {
    return { ok: false, message: windowCheck.message! };
  }

  const radiusCheck = isWithinCheckinRadius(userLat, userLng, pickup.lat, pickup.lng);
  if (!radiusCheck.valid) {
    return {
      ok: false,
      message: `Bạn đang cách điểm hẹn "${pickup.name}" ${radiusCheck.distanceMeters}m (vượt quá giới hạn 200m).`,
      data: { distanceMeters: radiusCheck.distanceMeters, bothCheckedIn: false },
    };
  }

  const nowIso = new Date().toISOString();
  const isDriver = conv.driver_id === user.id;
  const updatePayload = isDriver
    ? { driver_checkin_at: nowIso }
    : { passenger_checkin_at: nowIso };

  await supabase.from("conversations").update(updatePayload).eq("id", conversationId);

  const bothCheckedIn = Boolean(
    (isDriver ? nowIso : conv.driver_checkin_at) &&
      (!isDriver ? nowIso : conv.passenger_checkin_at)
  );

  revalidatePath(`/chat/${conversationId}`);
  return {
    ok: true,
    message: `Check-in GPS thành công (cách điểm hẹn ${radiusCheck.distanceMeters}m).`,
    data: { distanceMeters: radiusCheck.distanceMeters, bothCheckedIn },
  };
}

/**
 * FR-06: Hủy chuyến đã chốt theo 3 mốc (Xanh / Vàng / Đỏ).
 */
export async function cancelConfirmedTrip(
  conversationId: string
): Promise<ActionResult<{ tier: string }>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const admin = createAdminClient();
  const { data: conv } = await admin
    .from("conversations")
    .select("id, ride_id, driver_id, passenger_id, match_status, rides!inner(departure_time)")
    .eq("id", conversationId)
    .single();

  if (!conv) return { ok: false, message: "Không tìm thấy cuộc hội thoại." };
  if (conv.driver_id !== user.id && conv.passenger_id !== user.id) {
    return { ok: false, message: "Bạn không có quyền hủy chuyến này." };
  }
  if (conv.match_status !== "CONFIRMED") {
    return { ok: false, message: "Chuyến không ở trạng thái đã chốt." };
  }

  const ride = conv.rides as unknown as { departure_time: string };
  const evalResult = evaluateCancelTier(ride.departure_time);
  if (!evalResult.allowed || !evalResult.tier) {
    return { ok: false, message: evalResult.reason! };
  }

  const isDriver = conv.driver_id === user.id;

  // Cập nhật conversation
  await admin
    .from("conversations")
    .update({
      match_status: "CANCELLED",
      cancel_tier: evalResult.tier,
    })
    .eq("id", conversationId);

  // Xử lý trạng thái RIDES:
  // - Nếu Chủ xe hủy -> CANCELLED
  // - Nếu Bạn đi nhờ hủy -> mở lại OPEN (nếu không thuộc trường hợp bị khóa ở dưới, vẫn mở lại cho Chủ xe)
  await admin
    .from("rides")
    .update({ status: isDriver ? "CANCELLED" : "OPEN" })
    .eq("id", conv.ride_id);

  // Áp dụng chế tài Uy Tín cho người bấm hủy
  if (evalResult.tier === "YELLOW" || evalResult.tier === "RED") {
    const { data: profile } = await admin
      .from("profiles")
      .select("trust_score, yellow_cancel_count_month")
      .eq("id", user.id)
      .single();

    if (profile) {
      const nextScore = clampTrustScore(profile.trust_score - evalResult.trustPenalty);
      let nextYellowCount = profile.yellow_cancel_count_month;
      let lockDays = 0;

      if (evalResult.tier === "YELLOW") {
        nextYellowCount += 1;
        if (nextYellowCount >= 2) {
          lockDays = 3;
        }
      } else if (evalResult.tier === "RED") {
        lockDays = 5;
      }

      const lockedUntil =
        lockDays > 0
          ? new Date(Date.now() + lockDays * 86_400_000).toISOString()
          : undefined;

      await admin
        .from("profiles")
        .update({
          trust_score: nextScore,
          yellow_cancel_count_month: nextYellowCount,
          ...(lockedUntil ? { locked_until: lockedUntil } : {}),
        })
        .eq("id", user.id);

      if (lockDays > 0) {
        await cancelUpcomingRidesForLockedUser(user.id);
      }
    }
  }

  revalidatePath("/");
  revalidatePath(`/chat/${conversationId}`);
  return {
    ok: true,
    message:
      evalResult.tier === "GREEN"
        ? "Đã hủy chuyến hợp lệ (Mốc Xanh - không trừ điểm)."
        : `Đã hủy chuyến (Mốc ${evalResult.tier === "YELLOW" ? "Vàng -0.5đ" : "Đỏ -1.0đ & khóa 5 ngày"}).`,
    data: { tier: evalResult.tier },
  };
}

/**
 * FR-06: Báo đối phương bỏ hẹn (No-Show) sau giờ hẹn 10 phút khi mình đã Check-in GPS.
 * - Lần 1: -1.5 Điểm Uy Tín + Khóa quyền đăng/ghép chuyến 7 ngày
 * - Lần 2: Khóa vĩnh viễn Email .edu.vn & MSSV
 */
export async function reportNoShow(conversationId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const admin = createAdminClient();
  const { data: conv } = await admin
    .from("conversations")
    .select(
      "id, ride_id, driver_id, passenger_id, match_status, driver_checkin_at, passenger_checkin_at, rides!inner(departure_time)"
    )
    .eq("id", conversationId)
    .single();

  if (!conv) return { ok: false, message: "Không tìm thấy chuyến đi." };
  if (conv.driver_id !== user.id && conv.passenger_id !== user.id) {
    return { ok: false, message: "Bạn không thuộc chuyến đi này." };
  }
  if (conv.match_status !== "CONFIRMED") {
    return { ok: false, message: "Chuyến không ở trạng thái đã chốt." };
  }

  const ride = conv.rides as unknown as { departure_time: string };
  const departureMs = new Date(ride.departure_time).getTime();
  if (Date.now() <= departureMs + 10 * 60_000) {
    return {
      ok: false,
      message: "Chỉ được báo No-Show sau khi quá giờ hẹn 10 phút.",
    };
  }

  const isDriver = conv.driver_id === user.id;
  const myCheckin = isDriver ? conv.driver_checkin_at : conv.passenger_checkin_at;
  const otherCheckin = isDriver ? conv.passenger_checkin_at : conv.driver_checkin_at;
  const offenderId = isDriver ? conv.passenger_id : conv.driver_id;

  if (!myCheckin) {
    return { ok: false, message: "Bạn phải Check-in GPS tại điểm hẹn mới có thể báo No-Show." };
  }
  if (otherCheckin) {
    return { ok: false, message: "Đối phương đã Check-in GPS tại điểm hẹn." };
  }

  // Cập nhật conversation & ride
  await admin
    .from("conversations")
    .update({ match_status: "NO_SHOW" })
    .eq("id", conversationId);

  await admin.from("rides").update({ status: "CANCELLED" }).eq("id", conv.ride_id);

  // Phạt bên vi phạm
  const { data: offender } = await admin
    .from("profiles")
    .select("trust_score, no_show_count")
    .eq("id", offenderId)
    .single();

  if (offender) {
    const nextNoShowCount = offender.no_show_count + 1;
    const isPermanent = nextNoShowCount >= 2;
    const lockedUntil = isPermanent
      ? null
      : new Date(Date.now() + 7 * 86_400_000).toISOString();

    await admin
      .from("profiles")
      .update({
        trust_score: clampTrustScore(offender.trust_score - 1.5),
        no_show_count: nextNoShowCount,
        locked_until: lockedUntil,
        is_permanently_banned: isPermanent,
      })
      .eq("id", offenderId);

    await cancelUpcomingRidesForLockedUser(offenderId);
  }

  // Tạo bản ghi INCIDENT_REPORTS
  await admin.from("incident_reports").insert({
    conversation_id: conversationId,
    reporter_id: user.id,
    reason: "NO_SHOW",
  });

  revalidatePath(`/chat/${conversationId}`);
  return {
    ok: true,
    message: "Đã ghi nhận báo cáo No-Show và xử lý chế tài đối phương. Bạn có thể rời đi ngay.",
  };
}

/**
 * Gửi đơn khiếu nại sự cố bất khả kháng (hỏng xe/xẹp lốp) trong vòng 2 giờ.
 * Người bị khóa vẫn được phép gọi action này.
 */
export async function submitAppealReport(
  conversationId: string,
  evidenceImageUrl: string,
  note?: string
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const { error } = await supabase.from("incident_reports").insert({
    conversation_id: conversationId,
    reporter_id: user.id,
    reason: "APPEAL",
    evidence_image_url: evidenceImageUrl.trim(),
    admin_resolution: note ? `PENDING: ${note.trim()}` : "PENDING",
  });

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: "Đã gửi ảnh khiếu nại sự cố bất khả kháng cho đội ngũ Admin xem xét.",
  };
}

/**
 * Hoàn thành chuyến đi khi cả 2 bên đã Check-in GPS (hoặc sau giờ hẹn 15 phút).
 */
export async function completeTrip(conversationId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const admin = createAdminClient();
  const { data: conv } = await admin
    .from("conversations")
    .select("id, ride_id, driver_id, passenger_id, match_status, driver_checkin_at, passenger_checkin_at")
    .eq("id", conversationId)
    .single();

  if (!conv) return { ok: false, message: "Không tìm thấy chuyến đi." };
  if (conv.driver_id !== user.id && conv.passenger_id !== user.id) {
    return { ok: false, message: "Bạn không thuộc chuyến đi này." };
  }
  if (!conv.driver_checkin_at || !conv.passenger_checkin_at) {
    return { ok: false, message: "Cả 2 bên phải Check-in GPS trước khi hoàn thành chuyến." };
  }

  await admin
    .from("conversations")
    .update({ match_status: "COMPLETED" })
    .eq("id", conversationId);

  await admin.from("rides").update({ status: "COMPLETED" }).eq("id", conv.ride_id);

  revalidatePath(`/chat/${conversationId}`);
  return { ok: true, message: "Chuyến đi đã hoàn thành! Hãy đánh giá sao cho bạn đồng hành." };
}

/**
 * FR-07.1: Đánh giá 1-5 sao và nhận xét nhanh sau khi chuyến đạt trạng thái COMPLETED.
 */
export async function submitReview(
  conversationId: string,
  rating: number,
  comment: string
): Promise<ActionResult> {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { ok: false, message: "Vui lòng chọn số sao từ 1 đến 5." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const admin = createAdminClient();
  const { data: conv } = await admin
    .from("conversations")
    .select("id, driver_id, passenger_id, match_status")
    .eq("id", conversationId)
    .single();

  if (!conv) return { ok: false, message: "Không tìm thấy chuyến đi." };
  if (conv.driver_id !== user.id && conv.passenger_id !== user.id) {
    return { ok: false, message: "Bạn không thuộc chuyến đi này." };
  }
  if (conv.match_status !== "COMPLETED") {
    return { ok: false, message: "Chỉ có thể đánh giá sau khi chuyến đã hoàn thành." };
  }

  const revieweeId = conv.driver_id === user.id ? conv.passenger_id : conv.driver_id;

  const { error: insertErr } = await admin.from("reviews").insert({
    conversation_id: conversationId,
    reviewer_id: user.id,
    reviewee_id: revieweeId,
    rating,
    comment: comment.trim() || null,
  });

  if (insertErr) {
    if (insertErr.code === "23505") {
      return { ok: false, message: "Bạn đã đánh giá chuyến đi này rồi." };
    }
    return { ok: false, message: insertErr.message };
  }

  // Cập nhật lại rating_avg và rating_count trên PROFILES của người được đánh giá
  const { data: allReviews } = await admin
    .from("reviews")
    .select("rating")
    .eq("reviewee_id", revieweeId);

  if (allReviews && allReviews.length > 0) {
    const sum = allReviews.reduce((acc, r) => acc + r.rating, 0);
    const avg = Math.round((sum / allReviews.length) * 10) / 10;
    await admin
      .from("profiles")
      .update({
        rating_avg: avg,
        rating_count: allReviews.length,
      })
      .eq("id", revieweeId);
  }

  revalidatePath(`/chat/${conversationId}`);
  return { ok: true, message: "Cảm ơn bạn đã gửi đánh giá!" };
}
