import { createClient } from "@/lib/supabase/client";
import { checkAccountLock } from "@/lib/utils/lock";
import {
  getBrowserSessionUid,
  newBrowserUuid,
  readBrowserDb,
  writeBrowserDb,
} from "@/lib/local-browser-db";
import type { ActionResult } from "@/lib/services/auth";

export async function startOrGetConversation(
  rideId: string,
  pickupHotspotId: number,
  dropoffHotspotId: number
): Promise<ActionResult<{ conversationId: string }>> {
  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const existing = db.conversations.find(
      (c) => c.ride_id === rideId && c.passenger_id === localUid
    );
    if (existing) return { ok: true, message: "OK", data: { conversationId: existing.id } };

    const ride = db.rides.find((r) => r.id === rideId);
    if (!ride || ride.status !== "OPEN") {
      return { ok: false, message: "Chuyến đi không còn mở để ghép." };
    }
    if (ride.driver_id === localUid) {
      return { ok: false, message: "Bạn không thể tự nhắn tin cho chuyến của chính mình." };
    }
    const id = newBrowserUuid();
    db.conversations.push({
      id,
      ride_id: rideId,
      driver_id: ride.driver_id,
      passenger_id: localUid,
      pickup_hotspot_id: pickupHotspotId,
      dropoff_hotspot_id: dropoffHotspotId,
      driver_confirmed_at: null,
      passenger_confirmed_at: null,
      match_status: "CHATTING",
      driver_checkin_at: null,
      passenger_checkin_at: null,
      cancel_tier: null,
      share_token: newBrowserUuid(),
      share_token_expires_at: null,
      created_at: new Date().toISOString(),
    });
    writeBrowserDb(db);
    return { ok: true, message: "Đã mở Box Chat 1-1!", data: { conversationId: id } };
  }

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

  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const conv = db.conversations.find((c) => c.id === conversationId);
    const ride = conv ? db.rides.find((r) => r.id === conv.ride_id) : null;
    const isOverdue =
      ride && Date.now() - new Date(ride.departure_time).getTime() > 2 * 60 * 60 * 1000;
    if (
      conv &&
      (isOverdue ||
        conv.match_status === "CANCELLED" ||
        conv.match_status === "NO_SHOW" ||
        conv.match_status === "EXPIRED")
    ) {
      return {
        ok: false,
        message: "Cuộc hội thoại đã đóng (quá 2 giờ sau giờ khởi hành). Không thể nhắn tin hoặc gọi thoại.",
      };
    }

    const row = {
      id: newBrowserUuid(),
      conversation_id: conversationId,
      sender_id: localUid,
      content: cleanContent || null,
      image_url: imageUrl || null,
      is_read: false,
      created_at: new Date().toISOString(),
    };
    db.messages.push(row);
    writeBrowserDb(db);
    return {
      ok: true,
      message: "Đã gửi",
      data: {
        id: row.id,
        sender_id: row.sender_id,
        content: row.content,
        image_url: row.image_url,
        created_at: row.created_at,
      },
    };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const { data: convMeta } = await supabase
    .from("conversations")
    .select("match_status, ride:rides!inner(departure_time)")
    .eq("id", conversationId)
    .maybeSingle();

  if (convMeta) {
    const rideObj = convMeta.ride as unknown as { departure_time?: string } | null;
    const isOverdue =
      rideObj?.departure_time &&
      Date.now() - new Date(rideObj.departure_time).getTime() > 2 * 60 * 60 * 1000;
    if (
      isOverdue ||
      convMeta.match_status === "CANCELLED" ||
      convMeta.match_status === "NO_SHOW" ||
      convMeta.match_status === "EXPIRED"
    ) {
      return {
        ok: false,
        message: "Cuộc hội thoại đã đóng (quá 2 giờ sau giờ khởi hành). Không thể nhắn tin hoặc gọi thoại.",
      };
    }
  }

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

  // S8 + Lỗi quy trình #1, #2: Ưu tiên gọi RPC confirm_match ở server
  const rpcRes = await supabase.rpc("confirm_match", {
    p_conversation_id: conversationId,
  });

  if (!rpcRes.error && rpcRes.data) {
    const bothConfirmed = Boolean(
      (rpcRes.data as { both_confirmed?: boolean })?.both_confirmed
    );
    return {
      ok: true,
      message: bothConfirmed
        ? "Chốt chuyến 2 chiều thành công! Trung tâm Quản lý KTX chỉ là cầu nối thông tin; hai bạn tự chịu trách nhiệm an toàn và tuân thủ Luật Giao thông."
        : "Đã xác nhận chốt chuyến. Đang chờ đối phương xác nhận đồng hành.",
      data: { matched: bothConfirmed },
    };
  }

  const rpcMissing =
    rpcRes.error &&
    (/42883|Could not find the function|does not exist/i.test(rpcRes.error.message) ||
      rpcRes.error.code === "PGRST202");

  if (rpcRes.error && !rpcMissing) {
    return { ok: false, message: rpcRes.error.message };
  }

  // Fallback tương thích ngược khi chưa chạy migration 0003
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
    const { error: updErr } = await supabase
      .from("conversations")
      .update(
        isDriver
          ? { driver_confirmed_at: nowIso }
          : { passenger_confirmed_at: nowIso }
      )
      .eq("id", conversationId);

    if (updErr) {
      return { ok: false, message: updErr.message || "Không thể xác nhận chốt chuyến." };
    }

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

  const { error: matchErr } = await supabase
    .from("conversations")
    .update({
      driver_confirmed_at: driverConfirmedAt,
      passenger_confirmed_at: passengerConfirmedAt,
      match_status: "CONFIRMED",
      share_token_expires_at: shareExpiresAt,
    })
    .eq("id", conversationId);

  if (matchErr) {
    return { ok: false, message: matchErr.message || "Không thể hoàn tất chốt chuyến." };
  }

  // Luôn cập nhật chuyến sang MATCHED bất kể ai xác nhận sau (sửa lỗi #1)
  await supabase
    .from("rides")
    .update({ status: "MATCHED" })
    .eq("id", conv.ride_id);

  return {
    ok: true,
    message:
      "Chốt chuyến 2 chiều thành công! Trung tâm Quản lý KTX chỉ là cầu nối thông tin; hai bạn tự chịu trách nhiệm an toàn và tuân thủ Luật Giao thông.",
    data: { matched: true },
  };
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const supabase = createClient();
  const rpcRes = await supabase.rpc("mark_conversation_read", {
    p_conversation_id: conversationId,
  });
  if (!rpcRes.error) return;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("messages")
    .update({ is_read: true })
    .eq("conversation_id", conversationId)
    .neq("sender_id", user.id)
    .eq("is_read", false);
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
    .select("id, driver_id, passenger_id")
    .eq("id", conversationId)
    .single();

  if (!conv) return { ok: false, message: "Không tìm thấy cuộc hội thoại." };
  if (conv.driver_id !== user.id && conv.passenger_id !== user.id) {
    return { ok: false, message: "Bạn không thuộc cuộc hội thoại này." };
  }

  const peerId = conv.driver_id === user.id ? conv.passenger_id : conv.driver_id;
  return {
    ok: true,
    message: "Đã cấp quyền kết nối cuộc gọi WebRTC.",
    data: { channelName: `webrtc-call-${conversationId}`, peerId },
  };
}

export async function deleteMessage(messageId: string): Promise<ActionResult> {
  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    db.messages = db.messages.filter(
      (m) => !(m.id === messageId && m.sender_id === localUid)
    );
    writeBrowserDb(db);
    return {
      ok: true,
      message: "Đã thu hồi tin nhắn khỏi giao diện hai bên.",
    };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const { data, error } = await supabase.rpc("recall_message", {
    p_message_id: messageId,
  });

  if (error) return { ok: false, message: error.message };
  if (!data) {
    return {
      ok: false,
      message: "Không thể thu hồi tin nhắn này.",
    };
  }
  return {
    ok: true,
    message: "Đã thu hồi tin nhắn khỏi giao diện hai bên.",
  };
}

export async function clearConversationMessages(
  conversationId: string
): Promise<ActionResult> {
  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    db.messages = db.messages.filter((m) => m.conversation_id !== conversationId);
    writeBrowserDb(db);
    return {
      ok: true,
      message:
        "Đã xóa nội dung đoạn chat khỏi giao diện hai bên (hệ thống lưu trữ 30 ngày để hỗ trợ xử lý báo cáo vi phạm).",
    };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Bạn cần đăng nhập." };

  const { error } = await supabase.rpc("clear_conversation_messages", {
    p_conversation_id: conversationId,
  });

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message:
      "Đã xóa nội dung đoạn chat khỏi giao diện hai bên (hệ thống lưu trữ 30 ngày để hỗ trợ xử lý báo cáo vi phạm).",
  };
}

export async function loadOlderMessages(
  conversationId: string,
  beforeIso: string,
  limit = 40
): Promise<{ messages: SentMessageRow[]; hasMore: boolean }> {
  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const older = db.messages
      .filter(
        (m) => m.conversation_id === conversationId && m.created_at < beforeIso
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const hasMore = older.length > limit;
    return {
      messages: older.slice(0, limit).reverse(),
      hasMore,
    };
  }

  const supabase = createClient();
  const { data } = await supabase
    .from("messages")
    .select("id, sender_id, content, image_url, created_at")
    .eq("conversation_id", conversationId)
    .is("deleted_at", null)
    .lt("created_at", beforeIso)
    .order("created_at", { ascending: false })
    .limit(limit + 1);

  const rows = (data || []) as SentMessageRow[];
  const hasMore = rows.length > limit;
  return {
    messages: rows.slice(0, limit).reverse(),
    hasMore,
  };
}
