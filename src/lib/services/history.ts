import { createClient } from "@/lib/supabase/client";
import type { Hotspot, MatchStatus, RideStatus } from "@/types/database";

export interface DriverRideLog {
  id: string;
  departure_time: string;
  proposed_fee: number;
  status: RideStatus;
  created_at: string;
  origin_hotspot: Hotspot;
  dest_hotspot: Hotspot;
}

export interface ConversationActivityLog {
  id: string;
  ride_id: string;
  driver_id: string;
  passenger_id: string;
  match_status: MatchStatus;
  cancel_tier: string | null;
  driver_checkin_at: string | null;
  passenger_checkin_at: string | null;
  created_at: string;
  pickup: Hotspot;
  dropoff: Hotspot;
  ride: {
    departure_time: string;
    proposed_fee: number;
  };
}

export interface ActivityHistoryData {
  currentUserId: string;
  driverRides: DriverRideLog[];
  conversations: ConversationActivityLog[];
}

export async function getUserActivityHistory(): Promise<ActivityHistoryData | null> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const [ridesRes, convsRes] = await Promise.all([
    supabase
      .from("rides")
      .select(
        `
        id, departure_time, proposed_fee, status, created_at,
        origin_hotspot:hotspots!rides_origin_hotspot_id_fkey(*),
        dest_hotspot:hotspots!rides_dest_hotspot_id_fkey(*)
      `
      )
      .eq("driver_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("conversations")
      .select(
        `
        id, ride_id, driver_id, passenger_id, match_status, cancel_tier,
        driver_checkin_at, passenger_checkin_at, created_at,
        pickup:hotspots!conversations_pickup_hotspot_id_fkey(*),
        dropoff:hotspots!conversations_dropoff_hotspot_id_fkey(*),
        ride:rides!inner(departure_time, proposed_fee)
      `
      )
      .or(`driver_id.eq.${user.id},passenger_id.eq.${user.id}`)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  return {
    currentUserId: user.id,
    driverRides: (ridesRes.data || []) as unknown as DriverRideLog[],
    conversations: (convsRes.data || []) as unknown as ConversationActivityLog[],
  };
}
