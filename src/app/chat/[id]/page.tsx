import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ChatRoom } from "@/components/ChatRoom";
import type { MatchStatus } from "@/types/database";

export default async function ChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/");

  const { data: conv } = await supabase
    .from("conversations")
    .select(
      `
      id, driver_id, passenger_id, match_status,
      driver_confirmed_at, passenger_confirmed_at,
      driver_checkin_at, passenger_checkin_at,
      share_token,
      ride:rides!inner(departure_time),
      pickup:hotspots!conversations_pickup_hotspot_id_fkey(name),
      dropoff:hotspots!conversations_dropoff_hotspot_id_fkey(name)
    `
    )
    .eq("id", id)
    .single();

  if (!conv) notFound();
  if (conv.driver_id !== user.id && conv.passenger_id !== user.id) {
    redirect("/");
  }

  const { data: messages } = await supabase
    .from("messages")
    .select("id, sender_id, content, image_url, created_at")
    .eq("conversation_id", id)
    .order("created_at", { ascending: true });

  const ride = conv.ride as unknown as { departure_time: string };
  const pickup = conv.pickup as unknown as { name: string };
  const dropoff = conv.dropoff as unknown as { name: string };

  return (
    <ChatRoom
      conversationId={conv.id}
      currentUserId={user.id}
      isDriver={conv.driver_id === user.id}
      initialMessages={messages || []}
      initialMatchStatus={conv.match_status as MatchStatus}
      initialDriverConfirmedAt={conv.driver_confirmed_at}
      initialPassengerConfirmedAt={conv.passenger_confirmed_at}
      initialDriverCheckinAt={conv.driver_checkin_at}
      initialPassengerCheckinAt={conv.passenger_checkin_at}
      pickupName={pickup.name}
      dropoffName={dropoff.name}
      departureTime={ride.departure_time}
      shareToken={conv.share_token}
    />
  );
}
