"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { HOTSPOTS_SEED } from "@/lib/constants/hotspots";
import { getBrowserSessionUid, readBrowserDb } from "@/lib/local-browser-db";
import { ChatRoom } from "@/components/ChatRoom";
import { Card } from "@/components/ui/card";
import type { MatchStatus } from "@/types/database";

interface LoadedChat {
  conversationId: string;
  currentUserId: string;
  currentUserName: string;
  currentUserAvatar: string | null;
  peerId: string;
  peerName: string;
  peerAvatar: string | null;
  isDriver: boolean;
  messages: {
    id: string;
    sender_id: string;
    content: string | null;
    image_url: string | null;
    created_at: string;
  }[];
  hasMoreOlder: boolean;
  matchStatus: MatchStatus;
  driverConfirmedAt: string | null;
  passengerConfirmedAt: string | null;
  driverCheckinAt: string | null;
  passengerCheckinAt: string | null;
  pickupName: string;
  pickupLat: number;
  pickupLng: number;
  dropoffName: string;
  dropoffLat: number;
  dropoffLng: number;
  departureTime: string;
  shareToken: string | null;
}

function ChatContent() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  const acceptCall = searchParams.get("acceptCall") === "1";
  const initialCallId = searchParams.get("callId");
  const initialCallType =
    searchParams.get("callType") === "video" ? "video" : "audio";
  const [data, setData] = useState<LoadedChat | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setError("Thiếu mã cuộc hội thoại.");
      return;
    }

    (async () => {
      const localUid = getBrowserSessionUid();
      if (localUid) {
        const db = readBrowserDb();
        const conv = db.conversations.find((c) => c.id === id);
        if (!conv) {
          setError("Không tìm thấy cuộc hội thoại.");
          return;
        }
        const ride = db.rides.find((r) => r.id === conv.ride_id);
        const pickup = HOTSPOTS_SEED.find((h) => h.id === conv.pickup_hotspot_id);
        const dropoff = HOTSPOTS_SEED.find((h) => h.id === conv.dropoff_hotspot_id);
        const allConvMsgs = db.messages
          .filter((m) => m.conversation_id === id)
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        const hasMoreOlder = allConvMsgs.length > 40;
        const messages = allConvMsgs.slice(0, 40).reverse();
        const peerId = conv.driver_id === localUid ? conv.passenger_id : conv.driver_id;
        const meProf = db.profiles.find((p) => p.id === localUid);
        const peerProf = db.profiles.find((p) => p.id === peerId);
        const peerRoleLabel = conv.driver_id === localUid ? "Đi nhờ" : "Chủ xe";
        const myRoleLabel = conv.driver_id === localUid ? "Chủ xe" : "Đi nhờ";
        setData({
          conversationId: conv.id,
          currentUserId: localUid,
          currentUserName: `${meProf?.full_name || "Bạn"} (${myRoleLabel})`,
          currentUserAvatar: meProf?.avatar_url ?? null,
          peerId,
          peerName: `${peerProf?.full_name || "Bạn đồng hành"} (${peerRoleLabel})`,
          peerAvatar: peerProf?.avatar_url ?? null,
          isDriver: conv.driver_id === localUid,
          messages,
          hasMoreOlder,
          matchStatus: conv.match_status,
          driverConfirmedAt: conv.driver_confirmed_at,
          passengerConfirmedAt: conv.passenger_confirmed_at,
          driverCheckinAt: conv.driver_checkin_at,
          passengerCheckinAt: conv.passenger_checkin_at,
          pickupName: pickup?.name || "Điểm đón",
          pickupLat: pickup?.lat ?? 10.8781,
          pickupLng: pickup?.lng ?? 106.8065,
          dropoffName: dropoff?.name || "Điểm đến",
          dropoffLat: dropoff?.lat ?? 10.8731,
          dropoffLng: dropoff?.lng ?? 106.802,
          departureTime: ride?.departure_time || new Date().toISOString(),
          shareToken: conv.share_token,
        });
        return;
      }

      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setError("Bạn cần đăng nhập để xem cuộc trò chuyện.");
        return;
      }

      const { data: convData, error: convErr } = await supabase
        .from("conversations")
        .select(
          `
          id, driver_id, passenger_id, pickup_hotspot_id, dropoff_hotspot_id, match_status,
          driver_confirmed_at, passenger_confirmed_at,
          driver_checkin_at, passenger_checkin_at,
          share_token,
          ride:rides!inner(departure_time),
          pickup:hotspots!conversations_pickup_hotspot_id_fkey(name, lat, lng),
          dropoff:hotspots!conversations_dropoff_hotspot_id_fkey(name, lat, lng),
          driver:profiles!conversations_driver_id_fkey(full_name, avatar_url),
          passenger:profiles!conversations_passenger_id_fkey(full_name, avatar_url)
        `
        )
        .eq("id", id)
        .maybeSingle();

      type ConvQueryRow = {
        id: string;
        driver_id: string;
        passenger_id: string;
        match_status: string;
        driver_confirmed_at: string | null;
        passenger_confirmed_at: string | null;
        driver_checkin_at: string | null;
        passenger_checkin_at: string | null;
        share_token: string | null;
        ride: unknown;
        pickup: unknown;
        dropoff: unknown;
        driver: unknown;
        passenger: unknown;
      };

      let conv = convData as ConvQueryRow | null;

      // Fallback an toàn nếu FK join hoặc cột avatar_url trên DB cũ bị lỗi
      if (!conv && convErr) {
        const { data: basicConv } = await supabase
          .from("conversations")
          .select(
            "id, ride_id, driver_id, passenger_id, pickup_hotspot_id, dropoff_hotspot_id, match_status, driver_confirmed_at, passenger_confirmed_at, driver_checkin_at, passenger_checkin_at, share_token"
          )
          .eq("id", id)
          .maybeSingle();

        if (basicConv) {
          const [{ data: rideRow }, { data: profRows }] = await Promise.all([
            supabase
              .from("rides")
              .select("departure_time")
              .eq("id", basicConv.ride_id)
              .maybeSingle(),
            supabase
              .from("profiles")
              .select("id, full_name")
              .in("id", [basicConv.driver_id, basicConv.passenger_id]),
          ]);
          const pSeed = HOTSPOTS_SEED.find((h) => h.id === basicConv.pickup_hotspot_id);
          const dSeed = HOTSPOTS_SEED.find((h) => h.id === basicConv.dropoff_hotspot_id);
          const driverRow = profRows?.find((p) => p.id === basicConv.driver_id);
          const passengerRow = profRows?.find((p) => p.id === basicConv.passenger_id);
          conv = {
            ...basicConv,
            ride: { departure_time: rideRow?.departure_time || new Date().toISOString() },
            pickup: {
              name: pSeed?.name || "Điểm đón",
              lat: pSeed?.lat ?? 10.8781,
              lng: pSeed?.lng ?? 106.8065,
            },
            dropoff: { name: dSeed?.name || "Điểm đến" },
            driver: { full_name: driverRow?.full_name || "Chủ xe", avatar_url: null },
            passenger: { full_name: passengerRow?.full_name || "Bạn đi nhờ", avatar_url: null },
          };
        }
      }

      if (!conv) {
        setError(convErr?.message || "Không tìm thấy cuộc hội thoại.");
        return;
      }

      const { data: rawMessages } = await supabase
        .from("messages")
        .select("id, sender_id, content, image_url, created_at")
        .eq("conversation_id", id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(41);

      const descMessages = rawMessages || [];
      const hasMoreOlder = descMessages.length > 40;
      const messages = descMessages.slice(0, 40).reverse();

      const ride = conv.ride as unknown as { departure_time: string };
      const pickup = conv.pickup as unknown as { name: string; lat: number; lng: number };
      const dropoff = conv.dropoff as unknown as { name: string; lat?: number; lng?: number };
      const driverProf = conv.driver as unknown as {
        full_name?: string;
        avatar_url?: string | null;
      } | null;
      const passengerProf = conv.passenger as unknown as {
        full_name?: string;
        avatar_url?: string | null;
      } | null;
      const isDriver = conv.driver_id === user.id;

      const peerRoleLabel = isDriver ? "Đi nhờ" : "Chủ xe";
      const myRoleLabel = isDriver ? "Chủ xe" : "Đi nhờ";
      const myRawName = isDriver
        ? driverProf?.full_name || "Bạn"
        : passengerProf?.full_name || "Bạn";
      const peerRawName = isDriver
        ? passengerProf?.full_name || "Bạn đồng hành"
        : driverProf?.full_name || "Bạn đồng hành";

      setData({
        conversationId: conv.id,
        currentUserId: user.id,
        currentUserName: `${myRawName} (${myRoleLabel})`,
        currentUserAvatar: isDriver
          ? driverProf?.avatar_url ?? null
          : passengerProf?.avatar_url ?? null,
        peerId: isDriver ? conv.passenger_id : conv.driver_id,
        peerName: `${peerRawName} (${peerRoleLabel})`,
        peerAvatar: isDriver
          ? passengerProf?.avatar_url ?? null
          : driverProf?.avatar_url ?? null,
        isDriver,
        messages,
        hasMoreOlder,
        matchStatus: conv.match_status as MatchStatus,
        driverConfirmedAt: conv.driver_confirmed_at,
        passengerConfirmedAt: conv.passenger_confirmed_at,
        driverCheckinAt: conv.driver_checkin_at,
        passengerCheckinAt: conv.passenger_checkin_at,
        pickupName: pickup.name,
        pickupLat: pickup.lat,
        pickupLng: pickup.lng,
        dropoffName: dropoff.name,
        dropoffLat: dropoff.lat ?? 10.8731,
        dropoffLng: dropoff.lng ?? 106.802,
        departureTime: ride.departure_time,
        shareToken: conv.share_token,
      });
    })();
  }, [id]);

  if (error) {
    return (
      <main className="mx-auto min-h-screen max-w-4xl px-4 py-6 space-y-4">
        <Card className="space-y-2">
          <p className="text-sm font-bold text-[#0f172a]">{error}</p>
          <Link href="/" className="text-xs font-bold text-[#0f766e]">
            Quay lại trang chủ
          </Link>
        </Card>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="mx-auto min-h-screen max-w-4xl px-4 py-6">
        <Card className="space-y-1">
          <p className="text-sm font-bold text-[#0f172a]">Đang mở cuộc trò chuyện...</p>
          <p className="text-xs font-normal text-[#475569]">
            Đang kết nối dữ liệu thời gian thực.
          </p>
        </Card>
      </main>
    );
  }

  return (
    <ChatRoom
      conversationId={data.conversationId}
      currentUserId={data.currentUserId}
      currentUserName={data.currentUserName}
      currentUserAvatar={data.currentUserAvatar}
      peerId={data.peerId}
      peerName={data.peerName}
      peerAvatar={data.peerAvatar}
      isDriver={data.isDriver}
      initialMessages={data.messages}
      initialHasMoreOlder={data.hasMoreOlder}
      initialMatchStatus={data.matchStatus}
      initialDriverConfirmedAt={data.driverConfirmedAt}
      initialPassengerConfirmedAt={data.passengerConfirmedAt}
      initialDriverCheckinAt={data.driverCheckinAt}
      initialPassengerCheckinAt={data.passengerCheckinAt}
      pickupName={data.pickupName}
      pickupLat={data.pickupLat}
      pickupLng={data.pickupLng}
      dropoffName={data.dropoffName}
      dropoffLat={data.dropoffLat}
      dropoffLng={data.dropoffLng}
      departureTime={data.departureTime}
      shareToken={data.shareToken}
      autoAcceptCall={acceptCall}
      initialCallId={initialCallId}
      initialCallType={initialCallType}
    />
  );
}

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto min-h-screen max-w-4xl px-4 py-6">
          <Card>
            <p className="text-sm font-bold text-[#0f172a]">Đang tải...</p>
          </Card>
        </main>
      }
    >
      <ChatContent />
    </Suspense>
  );
}
