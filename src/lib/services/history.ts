import { createClient } from "@/lib/supabase/client";
import { HOTSPOTS_SEED } from "@/lib/constants/hotspots";
import { getBrowserSessionUid, readBrowserDb } from "@/lib/local-browser-db";
import type { GenderFilter, Hotspot, MatchStatus, RideStatus } from "@/types/database";

export interface DriverRideLog {
  id: string;
  origin_hotspot_id: number;
  dest_hotspot_id: number;
  departure_time: string;
  proposed_fee: number;
  has_extra_helmet: boolean;
  gender_filter: GenderFilter;
  note: string | null;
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
  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const driverRides: DriverRideLog[] = db.rides
      .filter((r) => r.driver_id === localUid)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((r) => ({
        id: r.id,
        origin_hotspot_id: r.origin_hotspot_id,
        dest_hotspot_id: r.dest_hotspot_id,
        departure_time: r.departure_time,
        proposed_fee: r.proposed_fee,
        has_extra_helmet: r.has_extra_helmet,
        gender_filter: r.gender_filter,
        note: r.note,
        status: r.status,
        created_at: r.created_at,
        origin_hotspot:
          HOTSPOTS_SEED.find((h) => h.id === r.origin_hotspot_id) || HOTSPOTS_SEED[0],
        dest_hotspot:
          HOTSPOTS_SEED.find((h) => h.id === r.dest_hotspot_id) || HOTSPOTS_SEED[0],
      }));

    const conversations: ConversationActivityLog[] = db.conversations
      .filter((c) => c.driver_id === localUid || c.passenger_id === localUid)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((c) => {
        const ride = db.rides.find((r) => r.id === c.ride_id);
        return {
          id: c.id,
          ride_id: c.ride_id,
          driver_id: c.driver_id,
          passenger_id: c.passenger_id,
          match_status: c.match_status,
          cancel_tier: c.cancel_tier,
          driver_checkin_at: c.driver_checkin_at,
          passenger_checkin_at: c.passenger_checkin_at,
          created_at: c.created_at,
          pickup: HOTSPOTS_SEED.find((h) => h.id === c.pickup_hotspot_id) || HOTSPOTS_SEED[0],
          dropoff: HOTSPOTS_SEED.find((h) => h.id === c.dropoff_hotspot_id) || HOTSPOTS_SEED[0],
          ride: {
            departure_time: ride?.departure_time || c.created_at,
            proposed_fee: ride?.proposed_fee ?? 0,
          },
        };
      });

    return { currentUserId: localUid, driverRides, conversations };
  }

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
        id, origin_hotspot_id, dest_hotspot_id, departure_time, proposed_fee,
        has_extra_helmet, gender_filter, note, status, created_at,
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
