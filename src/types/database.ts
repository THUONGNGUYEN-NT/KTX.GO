export type UserRole = "USER" | "MANAGER" | "ADMIN";

export interface Advertisement {
  id: string;
  title: string;
  content: string;
  image_url?: string | null;
  link_url?: string | null;
  is_active: boolean;
  created_by?: string | null;
  created_at: string;
}
export type DormZone = "KHU_A" | "KHU_B";
export type Gender = "NAM" | "NU" | "KHAC";
export type GenderFilter = "ALL" | "SAME_GENDER";
export type RideStatus = "OPEN" | "MATCHED" | "COMPLETED" | "CANCELLED" | "EXPIRED";
export type MatchStatus =
  | "CHATTING"
  | "CONFIRMED"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_SHOW"
  | "EXPIRED";

export interface Profile {
  id: string;
  full_name: string;
  student_email: string;
  student_id_hash: string;
  university: string;
  dorm_zone: DormZone;
  gender: Gender;
  role: UserRole;
  is_verified_student: boolean;
  phone?: string | null;
  avatar_url?: string | null;
  student_card_url?: string | null;
  vehicle_doc_url?: string | null;
  license_plate: string | null;
  vehicle_desc: string | null;
  vehicle_type?: string | null;
  vehicle_color?: string | null;
  vehicle_reg_number?: string | null;
  driver_license_number?: string | null;
  driver_safety_pledged: boolean;
  tos_accepted_at: string | null;
  trust_score: number;
  rating_avg: number;
  rating_count: number;
  yellow_cancel_count_month: number;
  no_show_count: number;
  locked_until: string | null;
  is_permanently_banned: boolean;
  active_session_token?: string | null;
  created_at: string;
}

export interface Hotspot {
  id: number;
  name: string;
  zone_group: string;
  lat: number;
  lng: number;
}

export interface Ride {
  id: string;
  driver_id: string;
  origin_hotspot_id: number;
  dest_hotspot_id: number;
  route_hotspot_ids: number[];
  departure_time: string;
  proposed_fee: number;
  gender_filter: GenderFilter;
  has_extra_helmet: boolean;
  note: string | null;
  status: RideStatus;
  created_at: string;
}

export interface RideWithDriver extends Ride {
  driver: Pick<
    Profile,
    | "id"
    | "full_name"
    | "university"
    | "dorm_zone"
    | "gender"
    | "avatar_url"
    | "license_plate"
    | "vehicle_desc"
    | "trust_score"
    | "rating_avg"
    | "rating_count"
  >;
  origin_hotspot: Hotspot;
  dest_hotspot: Hotspot;
  /** 1 = exact match, 2 = same origin & dropoff on route, 3 = pickup & dropoff on route */
  match_priority?: 1 | 2 | 3;
}

export type CancelTier = "GREEN" | "YELLOW" | "RED";

export interface Conversation {
  id: string;
  ride_id: string;
  driver_id: string;
  passenger_id: string;
  pickup_hotspot_id: number;
  dropoff_hotspot_id: number;
  driver_confirmed_at: string | null;
  passenger_confirmed_at: string | null;
  match_status: MatchStatus;
  driver_checkin_at: string | null;
  passenger_checkin_at: string | null;
  cancel_tier: CancelTier | null;
  share_token: string;
  share_token_expires_at: string | null;
  created_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string | null;
  image_url: string | null;
  is_read: boolean;
  created_at: string;
}
