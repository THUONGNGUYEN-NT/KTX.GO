import { createClient } from "@/lib/supabase/client";
import { checkAccountLock } from "@/lib/utils/lock";
import { isWithinCallWindow } from "@/lib/utils/penalties";
import type { ActionResult } from "@/lib/services/auth";

export async function startOrGetConversation(
  rideId: string,
  pickupHotspotId: number,
  dropoffHotspotId: number
): Promise<ActionResult<{ conversationId: string }>> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập để nhắn tin." };

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_permanently_banned, locked_until")
    .eq("id", user.id)
    .single();

  if (!profile) return { ok: false, message: "Chưa có hồ sơ sinh viên." };
  const lock = checkAccountLock(profile);
  if (lock.isLocked) return { ok: false, message: lock.reason! };

  const { data: existing } = await supabase
    .from("conversations")
    .select("id")
    .eq("ride_id", rideId)
    .eq("passenger_id", user.id)
    .maybeSingle();

  if (existing) {
    return { ok: true, message: "OK", data: { conversationId: existing.id } };
  }

  const { data: ride } = await supabase
    .from("rides")
    .select("id, driver_id, status")
    .eq("id", rideId)
    .single();

  if (!ride || ride.status !== "OPEN") {
    return { ok: false, message: "Chuyến đi không còn mở để ghép." };
  }
  if (ride.driver_id === user.id) {
    return { ok: false, message: "Bạn không thể tự nhắn tin cho chuyến của chính mình." };
  }

  const { data: created, error } = await supabase
    .from("conversations")
    .insert({
      ride_id: rideId,
      driver_id: ride.driver_id,
      passenger_id: user.id,
      pickup_hotspot_id: pickupHotspotId,
      dropoff_hotspot_id: dropoffHotspotId,
      match_status: "CHATTING",
    })
    .select("id")
    .single();

  if (error || !created) {
    return { ok: false, message: error?.message || "Không thể tạo cuộc hội thoại." };
  }

  return { ok: true, message: "Đã mở Box Chat!", data: { conversationId: created.id } };
}

export interface SentMessageRow {
  id: string;
  sender_id: string;
  content: string | null;
  image_url: string | null;
  created_at: string;
}

export async function sendMessage(
  conversationId: string,
  content: string,
  imageUrl?: string
): Promise<ActionResult<SentMessageRow>> {
  const cleanContent = content.trim();
  if (!cleanContent && !imageUrl) {
    return { ok: false, message: "Tin nhắn không được để trống." };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      content: cleanContent || null,
      image_url: imageUrl || null,
    })
    .select("id, sender_id, content, image_url, created_at")
    .single();

  if (error || !data) {
    return { ok: false, message: error?.message || "Không thể gửi tin nhắn." };
  }
  return { ok: true, message: "Đã gửi", data: data as SentMessageRow };
}

export async function confirmTwoWayMatch(
  conversationId: string
): Promise<ActionResult<{ matched: boolean }>> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const { data: conv } = await supabase
    .from("conversations")
    .select(
      "id, ride_id, driver_id, passenger_id, driver_confirmed_at, passenger_confirmed_at, match_status, rides!inner(status, departure_time)"
    )
    .eq("id", conversationId)
    .single();

  if (!conv) return { ok: false, message: "Không tìm thấy cuộc hội thoại." };
  if (conv.driver_id !== user.id && conv.passenger_id !== user.id) {
    return { ok: false, message: "Bạn không thuộc cuộc hội thoại này." };
  }

  const ride = conv.rides as unknown as { status: string; departure_time: string };
  if (ride.status !== "OPEN") {
    return { ok: false, message: "Chuyến đã có người đi cùng hoặc không còn mở." };
  }

  const nowIso = new Date().toISOString();
  const isDriver = conv.driver_id === user.id;
  const driverConfirmedAt = isDriver ? nowIso : conv.driver_confirmed_at;
  const passengerConfirmedAt = !isDriver ? nowIso : conv.passenger_confirmed_at;
  const bothConfirmed = Boolean(driverConfirmedAt && passengerConfirmedAt);

  if (!bothConfirmed) {
    await supabase
      .from("conversations")
      .update(
        isDriver
          ? { driver_confirmed_at: nowIso }
          : { passenger_confirmed_at: nowIso }
      )
      .eq("id", conversationId);

    return {
      ok: true,
      message: isDriver
        ? "Bạn đã bấm Chốt chuyến. Đang chờ Bạn đi nhờ bấm Xác nhận đồng hành."
        : "Bạn đã Xác nhận đồng hành. Đang chờ Chủ xe bấm Chốt chuyến.",
      data: { matched: false },
    };
  }

  const shareExpiresAt = new Date(
    new Date(ride.departure_time).getTime() + 2 * 3_600_000
  ).toISOString();

  await supabase
    .from("conversations")
    .update({
      driver_confirmed_at: driverConfirmedAt,
      passenger_confirmed_at: passengerConfirmedAt,
      match_status: "CONFIRMED",
      share_token_expires_at: shareExpiresAt,
    })
    .eq("id", conversationId);

  if (isDriver) {
    await supabase
      .from("rides")
      .update({ status: "MATCHED" })
      .eq("id", conv.ride_id);
  }

  return {
    ok: true,
    message:
      "Chốt chuyến 2 chiều thành công! Trung tâm Quản lý KTX chỉ là cầu nối thông tin; hai bạn tự chịu trách nhiệm an toàn và tuân thủ Luật Giao thông.",
    data: { matched: true },
  };
}

export async function authorizeVoiceCall(
  conversationId: string
): Promise<ActionResult<{ channelName: string; peerId: string }>> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const { data: conv } = await supabase
    .from("conversations")
    .select("id, driver_id, passenger_id, match_status, rides!inner(departure_time)")
    .eq("id", conversationId)
    .single();

  if (!conv) return { ok: false, message: "Không tìm thấy cuộc hội thoại." };
  if (conv.match_status !== "CONFIRMED") {
    return { ok: false, message: "Chỉ có thể gọi thoại sau khi đã Chốt chuyến." };
  }

  const ride = conv.rides as unknown as { departure_time: string };
  if (!isWithinCallWindow(ride.departure_time)) {
    return {
      ok: false,
      message: "Nút Gọi thoại chỉ mở từ 30 phút trước giờ đi đến 1 giờ sau chuyến đi.",
    };
  }

  const peerId = conv.driver_id === user.id ? conv.passenger_id : conv.driver_id;
  return {
    ok: true,
    message: "Đã cấp quyền kết nối cuộc gọi WebRTC.",
    data: { channelName: `webrtc-call-${conversationId}`, peerId },
  };
}
