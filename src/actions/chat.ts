"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkAccountLock } from "@/lib/utils/lock";
import { isWithinCallWindow } from "@/lib/utils/penalties";
import type { ActionResult } from "@/actions/auth";

/**
 * FR-05.1: Mở hoặc lấy Box Chat 1-1 giữa Bạn đi nhờ và Chủ xe cho 1 chuyến đi.
 */
export async function startOrGetConversation(
  rideId: string,
  pickupHotspotId: number,
  dropoffHotspotId: number
): Promise<ActionResult<{ conversationId: string }>> {
  const supabase = await createClient();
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

/**
 * FR-05.1 & FR-05.2: Gửi tin nhắn văn bản hoặc Quick Reply vào Box Chat 1-1.
 */
export async function sendMessage(
  conversationId: string,
  content: string,
  imageUrl?: string
): Promise<ActionResult> {
  const cleanContent = content.trim();
  if (!cleanContent && !imageUrl) {
    return { ok: false, message: "Tin nhắn không được để trống." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const { error } = await supabase.from("messages").insert({
    conversation_id: conversationId,
    sender_id: user.id,
    content: cleanContent || null,
    image_url: imageUrl || null,
  });

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Đã gửi" };
}

/**
 * FR-05.3: Chốt chuyến 2 chiều.
 * - Chủ xe bấm "Chốt đi cùng bạn này" -> cập nhật driver_confirmed_at
 * - Bạn đi nhờ bấm "Xác nhận đồng hành" -> cập nhật passenger_confirmed_at
 * Khi cả 2 bên đã bấm xác nhận:
 * - Chuyển RIDES.status = 'MATCHED'
 * - Chuyển CONVERSATIONS.match_status = 'CONFIRMED' & đặt share_token_expires_at = departure_time + 2h
 * - Đóng các cuộc hội thoại CHATTING khác của cùng chuyến để tránh trùng khách.
 */
export async function confirmTwoWayMatch(
  conversationId: string
): Promise<ActionResult<{ matched: boolean }>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const admin = createAdminClient();
  const { data: conv } = await admin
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
    return {
      ok: false,
      message: "Chuyến đã có người đi cùng hoặc không còn ở trạng thái mở.",
    };
  }

  if (conv.match_status !== "CHATTING") {
    return { ok: false, message: "Cuộc hội thoại không ở trạng thái chờ chốt." };
  }

  const nowIso = new Date().toISOString();
  const isDriver = conv.driver_id === user.id;

  const driverConfirmedAt = isDriver ? nowIso : conv.driver_confirmed_at;
  const passengerConfirmedAt = !isDriver ? nowIso : conv.passenger_confirmed_at;
  const bothConfirmed = Boolean(driverConfirmedAt && passengerConfirmedAt);

  if (!bothConfirmed) {
    await admin
      .from("conversations")
      .update(
        isDriver
          ? { driver_confirmed_at: nowIso }
          : { passenger_confirmed_at: nowIso }
      )
      .eq("id", conversationId);

    revalidatePath(`/chat/${conversationId}`);
    return {
      ok: true,
      message: isDriver
        ? "Bạn đã bấm Chốt chuyến. Đang chờ Bạn đi nhờ bấm Xác nhận đồng hành."
        : "Bạn đã Xác nhận đồng hành. Đang chờ Chủ xe bấm Chốt chuyến.",
      data: { matched: false },
    };
  }

  // Atomic check & update khi cả 2 bên đã xác nhận
  const { data: lockedRide } = await admin
    .from("rides")
    .update({ status: "MATCHED" })
    .eq("id", conv.ride_id)
    .eq("status", "OPEN")
    .select("id")
    .maybeSingle();

  if (!lockedRide) {
    return {
      ok: false,
      message: "Chuyến đã có người khác chốt trước đó.",
    };
  }

  const shareExpiresAt = new Date(
    new Date(ride.departure_time).getTime() + 2 * 3_600_000
  ).toISOString();

  await admin
    .from("conversations")
    .update({
      driver_confirmed_at: driverConfirmedAt,
      passenger_confirmed_at: passengerConfirmedAt,
      match_status: "CONFIRMED",
      share_token_expires_at: shareExpiresAt,
    })
    .eq("id", conversationId);

  // Tự động đóng nút chốt ở các cuộc hội thoại khác của cùng chuyến
  await admin
    .from("conversations")
    .update({ match_status: "CANCELLED" })
    .eq("ride_id", conv.ride_id)
    .neq("id", conversationId)
    .eq("match_status", "CHATTING");

  revalidatePath("/");
  revalidatePath(`/chat/${conversationId}`);
  return {
    ok: true,
    message:
      "Chốt chuyến 2 chiều thành công! Hãy nhớ: Trung tâm Quản lý KTX chỉ là cầu nối thông tin; hai bạn tự chịu trách nhiệm an toàn và tuân thủ Luật Giao thông.",
    data: { matched: true },
  };
}

/**
 * Mục 2.3 (Lớp 2) & Mục 4: Kiểm tra quyền khởi tạo cuộc gọi thoại WebRTC qua ID tài khoản
 * (chỉ cho phép trong khung [giờ đi - 30p, giờ đi + 1h] khi đã CONFIRMED).
 */
export async function authorizeVoiceCall(
  conversationId: string
): Promise<ActionResult<{ channelName: string; peerId: string }>> {
  const supabase = await createClient();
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
  if (conv.driver_id !== user.id && conv.passenger_id !== user.id) {
    return { ok: false, message: "Không có quyền truy cập." };
  }

  if (conv.match_status !== "CONFIRMED") {
    return {
      ok: false,
      message: "Chỉ có thể gọi thoại nội bộ sau khi hai bên đã Chốt chuyến.",
    };
  }

  const ride = conv.rides as unknown as { departure_time: string };
  if (!isWithinCallWindow(ride.departure_time)) {
    return {
      ok: false,
      message:
        "Nút Gọi thoại chỉ mở trong khung từ 30 phút trước giờ đi đến 1 giờ sau chuyến đi.",
    };
  }

  const peerId = conv.driver_id === user.id ? conv.passenger_id : conv.driver_id;
  return {
    ok: true,
    message: "Đã cấp quyền kết nối cuộc gọi WebRTC.",
    data: {
      channelName: `webrtc-call-${conversationId}`,
      peerId,
    },
  };
}
