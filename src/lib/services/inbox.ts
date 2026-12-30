import { createClient } from "@/lib/supabase/client";
import { HOTSPOTS_SEED } from "@/lib/constants/hotspots";
import { getBrowserSessionUid, readBrowserDb } from "@/lib/local-browser-db";
import type { MatchStatus } from "@/types/database";

export interface InboxConversation {
  id: string;
  ride_id: string;
  driver_id: string;
  passenger_id: string;
  otherUserId: string;
  match_status: MatchStatus;
  created_at: string;
  otherPersonName: string;
  otherPersonUniversity: string;
  otherPersonAvatar: string | null;
  roleLabel: string;
  pickupName: string;
  dropoffName: string;
  departureTime: string;
  lastMessage: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  isExpired: boolean;
}

export interface GroupedInboxThread {
  otherUserId: string;
  otherPersonName: string;
  otherPersonUniversity: string;
  otherPersonAvatar: string | null;
  primaryConversation: InboxConversation;
  conversations: InboxConversation[];
  totalUnread: number;
  lastMessage: string | null;
  lastMessageAt: string | null;
  isExpired: boolean;
}

function isClosedStatus(status: MatchStatus): boolean {
  return (
    status === "CANCELLED" ||
    status === "NO_SHOW" ||
    status === "EXPIRED"
  );
}

export function groupInboxByUser(
  items: InboxConversation[]
): GroupedInboxThread[] {
  const byUser = new Map<string, InboxConversation[]>();
  for (const item of items) {
    const list = byUser.get(item.otherUserId) || [];
    list.push(item);
    byUser.set(item.otherUserId, list);
  }

  const threads: GroupedInboxThread[] = [];
  for (const [otherUserId, convs] of byUser.entries()) {
    // Ưu tiên cuộc trò chuyện mới nhất (đang mở trước nếu cùng thời điểm)
    const sorted = [...convs].sort((a, b) => {
      const tA = new Date(a.lastMessageAt || a.created_at).getTime();
      const tB = new Date(b.lastMessageAt || b.created_at).getTime();
      return tB - tA;
    });
    const latestActive = sorted.find((c) => !c.isExpired);
    const primary = latestActive || sorted[0];
    const latestMsgConv = sorted[0];

    threads.push({
      otherUserId,
      otherPersonName: primary.otherPersonName,
      otherPersonUniversity: primary.otherPersonUniversity,
      otherPersonAvatar: primary.otherPersonAvatar,
      primaryConversation: primary,
      conversations: sorted,
      totalUnread: sorted.reduce((acc, c) => acc + c.unreadCount, 0),
      lastMessage: latestMsgConv.lastMessage,
      lastMessageAt: latestMsgConv.lastMessageAt || latestMsgConv.created_at,
      isExpired: primary.isExpired,
    });
  }

  threads.sort((a, b) => {
    const tA = new Date(a.lastMessageAt || a.primaryConversation.created_at).getTime();
    const tB = new Date(b.lastMessageAt || b.primaryConversation.created_at).getTime();
    return tB - tA;
  });

  return threads;
}

export async function getUserInbox(): Promise<{
  currentUserId: string;
  items: InboxConversation[];
  threads: GroupedInboxThread[];
  totalUnread: number;
} | null> {
  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const items: InboxConversation[] = db.conversations
      .filter((c) => c.driver_id === localUid || c.passenger_id === localUid)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((c) => {
        const isDriver = c.driver_id === localUid;
        const otherUserId = isDriver ? c.passenger_id : c.driver_id;
        const other = db.profiles.find((p) => p.id === otherUserId);
        const ride = db.rides.find((r) => r.id === c.ride_id);
        const pickup = HOTSPOTS_SEED.find((h) => h.id === c.pickup_hotspot_id);
        const dropoff = HOTSPOTS_SEED.find((h) => h.id === c.dropoff_hotspot_id);
        const msgs = db.messages.filter((m) => m.conversation_id === c.id);
        const last = msgs[msgs.length - 1];
        const status = c.match_status as MatchStatus;
        return {
          id: c.id,
          ride_id: c.ride_id,
          driver_id: c.driver_id,
          passenger_id: c.passenger_id,
          otherUserId,
          match_status: status,
          created_at: c.created_at,
          otherPersonName: other?.full_name || "Sinh viên",
          otherPersonUniversity: other?.university || "",
          otherPersonAvatar: other?.avatar_url ?? null,
          roleLabel: isDriver ? "Bạn chở" : "Chủ xe",
          pickupName: pickup?.name || "Điểm đón",
          dropoffName: dropoff?.name || "Điểm đến",
          departureTime: ride?.departure_time || c.created_at,
          lastMessage: last?.content || (last?.image_url ? "[Hình ảnh]" : null),
          lastMessageAt: last?.created_at || null,
          unreadCount: 0,
          isExpired: isClosedStatus(status),
        };
      });
    const threads = groupInboxByUser(items);
    return { currentUserId: localUid, items, threads, totalUnread: 0 };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: convs, error } = await supabase
    .from("conversations")
    .select(
      `
      id, ride_id, driver_id, passenger_id, match_status, created_at,
      driver:profiles!conversations_driver_id_fkey(full_name, university, avatar_url),
      passenger:profiles!conversations_passenger_id_fkey(full_name, university, avatar_url),
      pickup:hotspots!conversations_pickup_hotspot_id_fkey(name),
      dropoff:hotspots!conversations_dropoff_hotspot_id_fkey(name),
      ride:rides!inner(departure_time)
    `
    )
    .or(`driver_id.eq.${user.id},passenger_id.eq.${user.id}`)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error || !convs) {
    return { currentUserId: user.id, items: [], threads: [], totalUnread: 0 };
  }

  const convIds = convs.map((c) => c.id);
  const messagesByConv = new Map<
    string,
    {
      content: string | null;
      image_url: string | null;
      created_at: string;
      sender_id: string;
      is_read: boolean;
    }[]
  >();

  if (convIds.length > 0) {
    const { data: msgs } = await supabase
      .from("messages")
      .select("conversation_id, content, image_url, created_at, sender_id, is_read")
      .in("conversation_id", convIds)
      .order("created_at", { ascending: false });

    for (const m of msgs || []) {
      const list = messagesByConv.get(m.conversation_id) || [];
      list.push(m);
      messagesByConv.set(m.conversation_id, list);
    }
  }

  let totalUnread = 0;

  const items: InboxConversation[] = convs.map((c) => {
    const isDriver = c.driver_id === user.id;
    const otherUserId = isDriver ? c.passenger_id : c.driver_id;
    const driver = c.driver as unknown as {
      full_name: string;
      university: string;
      avatar_url?: string | null;
    } | null;
    const passenger = c.passenger as unknown as {
      full_name: string;
      university: string;
      avatar_url?: string | null;
    } | null;
    const pickup = c.pickup as unknown as { name: string };
    const dropoff = c.dropoff as unknown as { name: string };
    const ride = c.ride as unknown as { departure_time: string };

    const other = isDriver ? passenger : driver;
    const convMsgs = messagesByConv.get(c.id) || [];
    const latest = convMsgs[0] ?? null;
    const unreadCount = convMsgs.filter(
      (m) => m.sender_id !== user.id && !m.is_read
    ).length;

    totalUnread += unreadCount;
    const status = c.match_status as MatchStatus;

    return {
      id: c.id,
      ride_id: c.ride_id,
      driver_id: c.driver_id,
      passenger_id: c.passenger_id,
      otherUserId,
      match_status: status,
      created_at: c.created_at,
      otherPersonName: other?.full_name || "Sinh viên KTX",
      otherPersonUniversity: other?.university || "ĐHQG-HCM",
      otherPersonAvatar: other?.avatar_url ?? null,
      roleLabel: isDriver ? "Chuyến của bạn" : "Chuyến bạn đi nhờ",
      pickupName: pickup.name,
      dropoffName: dropoff.name,
      departureTime: ride.departure_time,
      lastMessage: latest?.content || (latest?.image_url ? "[Hình ảnh]" : null),
      lastMessageAt: latest?.created_at ?? null,
      unreadCount,
      isExpired: isClosedStatus(status),
    };
  });

  items.sort((a, b) => {
    const tA = new Date(a.lastMessageAt || a.created_at).getTime();
    const tB = new Date(b.lastMessageAt || b.created_at).getTime();
    return tB - tA;
  });

  const threads = groupInboxByUser(items);
  return { currentUserId: user.id, items, threads, totalUnread };
}
