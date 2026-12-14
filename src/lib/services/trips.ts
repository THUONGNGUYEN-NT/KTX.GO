import { createClient } from "@/lib/supabase/client";
import { isWithinCheckinRadius } from "@/lib/utils/gps";
import {
  clampTrustScore,
  evaluateCancelTier,
  isWithinCheckinWindow,
} from "@/lib/utils/penalties";
import type { ActionResult } from "@/lib/services/auth";

export async function checkInAtPickup(
  conversationId: string,
  userLat: number,
  userLng: number
): Promise<ActionResult<{ distanceMeters: number; bothCheckedIn: boolean }>> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  // S8: Ưu tiên gọi RPC check_in_trip ở server
  const rpcRes = await supabase.rpc("check_in_trip", {
    p_conversation_id: conversationId,
    p_lat: userLat,
    p_lng: userLng,
  });

  if (!rpcRes.error && rpcRes.data) {
    const dist = Number(
      (rpcRes.data as { distance_meters?: number })?.distance_meters ?? 0
    );
    const { data: updatedConv } = await supabase
      .from("conversations")
      .select("driver_checkin_at, passenger_checkin_at")
      .eq("id", conversationId)
      .maybeSingle();
    const bothCheckedIn = Boolean(
      updatedConv?.driver_checkin_at && updatedConv?.passenger_checkin_at
    );
    return {
      ok: true,
      message: `Check-in GPS thành công (cách điểm hẹn ${dist}m).`,
      data: { distanceMeters: dist, bothCheckedIn },
    };
  }

  const rpcMissing =
    rpcRes.error &&
    (/42883|Could not find the function|does not exist/i.test(rpcRes.error.message) ||
      rpcRes.error.code === "PGRST202");

  if (rpcRes.error && !rpcMissing) {
    return { ok: false, message: rpcRes.error.message };
  }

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

  if (error || !conv) return { ok: false, message: "Không tìm thấy phiên chuyến đi." };
  if (conv.match_status !== "CONFIRMED") {
    return { ok: false, message: "Chỉ Check-in GPS khi chuyến đã Chốt 2 chiều." };
  }

  const ride = conv.ride as unknown as { departure_time: string };
  const pickup = conv.pickup as unknown as { name: string; lat: number; lng: number };

  const windowCheck = isWithinCheckinWindow(ride.departure_time);
  if (!windowCheck.open) return { ok: false, message: windowCheck.message! };

  const radiusCheck = isWithinCheckinRadius(userLat, userLng, pickup.lat, pickup.lng);
  if (!radiusCheck.valid) {
    return {
      ok: false,
      message: `Bạn đang cách điểm hẹn "${pickup.name}" ${radiusCheck.distanceMeters}m (vượt quá 200m).`,
      data: { distanceMeters: radiusCheck.distanceMeters, bothCheckedIn: false },
    };
  }

  const nowIso = new Date().toISOString();
  const isDriver = conv.driver_id === user.id;
  const { error: updErr } = await supabase
    .from("conversations")
    .update(isDriver ? { driver_checkin_at: nowIso } : { passenger_checkin_at: nowIso })
    .eq("id", conversationId);

  if (updErr) {
    return { ok: false, message: updErr.message || "Không thể ghi nhận Check-in GPS." };
  }

  const bothCheckedIn = Boolean(
    (isDriver ? nowIso : conv.driver_checkin_at) &&
      (!isDriver ? nowIso : conv.passenger_checkin_at)
  );

  return {
    ok: true,
    message: `Check-in GPS thành công (cách điểm hẹn ${radiusCheck.distanceMeters}m).`,
    data: { distanceMeters: radiusCheck.distanceMeters, bothCheckedIn },
  };
}

export async function cancelConfirmedTrip(
  conversationId: string
): Promise<ActionResult<{ tier: string }>> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  // S8 + Lỗi quy trình #5: Ưu tiên gọi RPC cancel_confirmed_trip ở server
  const rpcRes = await supabase.rpc("cancel_confirmed_trip", {
    p_conversation_id: conversationId,
  });

  if (!rpcRes.error && rpcRes.data) {
    const tier = String((rpcRes.data as { tier?: string })?.tier || "GREEN");
    return {
      ok: true,
      message:
        tier === "GREEN"
          ? "Đã hủy chuyến hợp lệ (Mốc Xanh - không trừ điểm)."
          : `Đã hủy chuyến (Mốc ${tier === "YELLOW" ? "Vàng -0.5đ" : "Đỏ -1.0đ & khóa 5 ngày"}).`,
      data: { tier },
    };
  }

  const rpcMissing =
    rpcRes.error &&
    (/42883|Could not find the function|does not exist/i.test(rpcRes.error.message) ||
      rpcRes.error.code === "PGRST202");

  if (rpcRes.error && !rpcMissing) {
    return { ok: false, message: rpcRes.error.message };
  }

  const { data: conv } = await supabase
    .from("conversations")
    .select("id, ride_id, driver_id, passenger_id, match_status, rides!inner(departure_time)")
    .eq("id", conversationId)
    .single();

  if (!conv) return { ok: false, message: "Không tìm thấy cuộc hội thoại." };
  if (conv.match_status !== "CHATTING" && conv.match_status !== "CONFIRMED") {
    return { ok: false, message: "Chuyến đi không còn ở trạng thái có thể hủy." };
  }

  const ride = conv.rides as unknown as { departure_time: string };
  const evalResult = evaluateCancelTier(ride.departure_time);
  if (!evalResult.allowed || !evalResult.tier) {
    return { ok: false, message: evalResult.reason! };
  }

  const { error: cancelErr } = await supabase
    .from("conversations")
    .update({ match_status: "CANCELLED", cancel_tier: evalResult.tier })
    .eq("id", conversationId);

  if (cancelErr) {
    return { ok: false, message: cancelErr.message || "Không thể hủy chuyến lúc này." };
  }

  if (evalResult.tier === "YELLOW" || evalResult.tier === "RED") {
    const { data: profile } = await supabase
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
        if (nextYellowCount >= 2) lockDays = 3;
      } else {
        lockDays = 5;
      }

      const lockedUntil =
        lockDays > 0
          ? new Date(Date.now() + lockDays * 86_400_000).toISOString()
          : undefined;

      await supabase
        .from("profiles")
        .update({
          trust_score: nextScore,
          yellow_cancel_count_month: nextYellowCount,
          ...(lockedUntil ? { locked_until: lockedUntil } : {}),
        })
        .eq("id", user.id);
    }
  }

  return {
    ok: true,
    message:
      evalResult.tier === "GREEN"
        ? "Đã hủy chuyến hợp lệ (Mốc Xanh - không trừ điểm)."
        : `Đã hủy chuyến (Mốc ${evalResult.tier === "YELLOW" ? "Vàng -0.5đ" : "Đỏ -1.0đ & khóa 5 ngày"}).`,
    data: { tier: evalResult.tier },
  };
}

export async function reportNoShow(conversationId: string): Promise<ActionResult> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const { data: conv } = await supabase
    .from("conversations")
    .select("id, driver_id, passenger_id, match_status, driver_checkin_at, passenger_checkin_at, rides!inner(departure_time)")
    .eq("id", conversationId)
    .single();

  if (!conv) return { ok: false, message: "Không tìm thấy chuyến đi." };

  const ride = conv.rides as unknown as { departure_time: string };
  if (Date.now() <= new Date(ride.departure_time).getTime() + 10 * 60_000) {
    return { ok: false, message: "Chỉ được báo No-Show sau khi quá giờ hẹn 10 phút." };
  }

  const isDriver = conv.driver_id === user.id;
  const myCheckin = isDriver ? conv.driver_checkin_at : conv.passenger_checkin_at;
  const otherCheckin = isDriver ? conv.passenger_checkin_at : conv.driver_checkin_at;

  if (!myCheckin) return { ok: false, message: "Bạn phải Check-in GPS trước khi báo No-Show." };
  if (otherCheckin) return { ok: false, message: "Đối phương đã Check-in GPS tại điểm hẹn." };

  const { error: updNoShowErr } = await supabase
    .from("conversations")
    .update({ match_status: "NO_SHOW" })
    .eq("id", conversationId);
  if (updNoShowErr) {
    return { ok: false, message: updNoShowErr.message || "Không thể cập nhật trạng thái No-Show." };
  }
  const { error: insErr } = await supabase.from("incident_reports").insert({
    conversation_id: conversationId,
    reporter_id: user.id,
    reason: "NO_SHOW",
  });
  if (insErr) {
    return { ok: false, message: insErr.message || "Không thể lưu báo cáo No-Show." };
  }

  return {
    ok: true,
    message: "Đã ghi nhận báo cáo No-Show. Bạn có thể rời đi ngay.",
  };
}

export async function submitAppealReport(
  conversationId: string,
  evidenceImageUrl: string,
  note?: string
): Promise<ActionResult> {
  const supabase = createClient();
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

export async function completeTrip(conversationId: string): Promise<ActionResult> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  // S8 + Lỗi quy trình #4: Ưu tiên gọi RPC complete_trip ở server
  const rpcRes = await supabase.rpc("complete_trip", {
    p_conversation_id: conversationId,
  });

  if (!rpcRes.error) {
    return { ok: true, message: "Chuyến đi đã hoàn thành! Hãy đánh giá sao cho bạn đồng hành." };
  }

  const rpcMissing =
    /42883|Could not find the function|does not exist/i.test(rpcRes.error.message) ||
    rpcRes.error.code === "PGRST202";

  if (!rpcMissing) {
    return { ok: false, message: rpcRes.error.message };
  }

  const { data: conv } = await supabase
    .from("conversations")
    .select("id, match_status, rides!inner(departure_time)")
    .eq("id", conversationId)
    .single();

  if (!conv) return { ok: false, message: "Không tìm thấy chuyến đi." };
  if (conv.match_status !== "CONFIRMED") {
    return { ok: false, message: "Chỉ có thể hoàn thành chuyến đã chốt." };
  }
  const ride = conv.rides as unknown as { departure_time: string };
  if (new Date(ride.departure_time).getTime() > Date.now()) {
    return { ok: false, message: "Chưa đến giờ khởi hành, chưa thể đánh dấu hoàn thành." };
  }

  const { error: compErr } = await supabase
    .from("conversations")
    .update({ match_status: "COMPLETED" })
    .eq("id", conversationId);

  if (compErr) {
    return { ok: false, message: compErr.message || "Không thể hoàn thành chuyến đi." };
  }

  return { ok: true, message: "Chuyến đi đã hoàn thành! Hãy đánh giá sao cho bạn đồng hành." };
}

export async function submitReview(
  conversationId: string,
  rating: number,
  comment: string
): Promise<ActionResult> {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { ok: false, message: "Vui lòng chọn số sao từ 1 đến 5." };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const { data: conv } = await supabase
    .from("conversations")
    .select("id, driver_id, passenger_id, match_status")
    .eq("id", conversationId)
    .single();

  if (!conv) return { ok: false, message: "Không tìm thấy chuyến đi." };
  const revieweeId = conv.driver_id === user.id ? conv.passenger_id : conv.driver_id;

  const { error } = await supabase.from("reviews").insert({
    conversation_id: conversationId,
    reviewer_id: user.id,
    reviewee_id: revieweeId,
    rating,
    comment: comment.trim() || null,
  });

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Cảm ơn bạn đã gửi đánh giá!" };
}
