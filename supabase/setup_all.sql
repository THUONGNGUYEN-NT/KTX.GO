-- KTXGo MVP Schema (PostgreSQL / Supabase)
-- Matches SRS Section 5.2

create extension if not exists "pgcrypto";

-- 1. PROFILES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  student_email text not null unique,
  student_id_hash text not null unique,
  university text not null,
  dorm_zone text not null check (dorm_zone in ('KHU_A', 'KHU_B')),
  gender text not null check (gender in ('NAM', 'NU', 'KHAC')),
  role text not null default 'USER' check (role in ('USER', 'ADMIN')),
  is_verified_student boolean not null default true,
  license_plate text,
  vehicle_desc text,
  driver_safety_pledged boolean not null default false,
  tos_accepted_at timestamptz not null,
  trust_score double precision not null default 5.0,
  rating_avg double precision not null default 5.0,
  rating_count integer not null default 0,
  yellow_cancel_count_month integer not null default 0,
  no_show_count integer not null default 0,
  locked_until timestamptz,
  is_permanently_banned boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists vehicle_type text;
alter table public.profiles add column if not exists vehicle_color text;
alter table public.profiles add column if not exists vehicle_reg_number text;
alter table public.profiles add column if not exists driver_license_number text;

-- 2. HOTSPOTS (Làng Đại học ĐHQG-HCM)
create table if not exists public.hotspots (
  id integer primary key,
  name text not null,
  zone_group text not null,
  lat double precision not null,
  lng double precision not null
);

-- 3. ROUTE_SUGGESTIONS (Khoảng giá xăng gợi ý theo cặp tuyến)
create table if not exists public.route_suggestions (
  id serial primary key,
  origin_hotspot_id integer not null references public.hotspots(id) on delete cascade,
  dest_hotspot_id integer not null references public.hotspots(id) on delete cascade,
  suggested_fee_min integer not null check (suggested_fee_min >= 0),
  suggested_fee_max integer not null check (suggested_fee_max >= suggested_fee_min),
  unique (origin_hotspot_id, dest_hotspot_id)
);

-- 4. RIDES (Không giới hạn số lượt đăng/chốt mỗi ngày)
create table if not exists public.rides (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.profiles(id) on delete cascade,
  origin_hotspot_id integer not null references public.hotspots(id),
  dest_hotspot_id integer not null references public.hotspots(id),
  route_hotspot_ids integer[] not null default '{}',
  departure_time timestamptz not null,
  proposed_fee integer not null default 0 check (proposed_fee >= 0),
  gender_filter text not null default 'ALL' check (gender_filter in ('ALL', 'SAME_GENDER')),
  has_extra_helmet boolean not null default false,
  note text,
  status text not null default 'OPEN' check (status in ('OPEN', 'MATCHED', 'COMPLETED', 'CANCELLED')),
  created_at timestamptz not null default now()
);

create index if not exists idx_rides_status_departure on public.rides (status, departure_time);
create index if not exists idx_rides_driver on public.rides (driver_id);

-- 5. CONVERSATIONS
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  driver_id uuid not null references public.profiles(id) on delete cascade,
  passenger_id uuid not null references public.profiles(id) on delete cascade,
  pickup_hotspot_id integer not null references public.hotspots(id),
  dropoff_hotspot_id integer not null references public.hotspots(id),
  driver_confirmed_at timestamptz,
  passenger_confirmed_at timestamptz,
  match_status text not null default 'CHATTING' check (
    match_status in ('CHATTING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'EXPIRED')
  ),
  driver_checkin_at timestamptz,
  passenger_checkin_at timestamptz,
  cancel_tier text check (cancel_tier in ('GREEN', 'YELLOW', 'RED')),
  share_token uuid default gen_random_uuid(),
  share_token_expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (ride_id, passenger_id)
);

-- 6. MESSAGES
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text,
  image_url text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conv_created on public.messages (conversation_id, created_at);

-- 7. INCIDENT_REPORTS
create table if not exists public.incident_reports (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('NO_SHOW', 'UNSAFE', 'APPEAL', 'OTHER')),
  evidence_image_url text,
  admin_resolution text,
  created_at timestamptz not null default now()
);

-- 8. REVIEWS
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  reviewee_id uuid not null references public.profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  unique (conversation_id, reviewer_id)
);

-- ==========================================
-- ROW LEVEL SECURITY (RLS)
-- ==========================================
alter table public.profiles enable row level security;
alter table public.hotspots enable row level security;
alter table public.route_suggestions enable row level security;
alter table public.rides enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.incident_reports enable row level security;
alter table public.reviews enable row level security;

-- Hotspots & Route Suggestions: public read for authenticated users
create policy "Hotspots readable by authenticated users"
  on public.hotspots for select to authenticated using (true);

create policy "Route suggestions readable by authenticated users"
  on public.route_suggestions for select to authenticated using (true);

-- Profiles: authenticated users can view profiles (no phone stored); users manage own row
create policy "Profiles readable by authenticated users"
  on public.profiles for select to authenticated using (true);

create policy "Users can insert own profile"
  on public.profiles for insert to authenticated with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update to authenticated using (auth.uid() = id);

-- Rides: authenticated users can read OPEN rides or their own rides
create policy "Rides readable when open or owned"
  on public.rides for select to authenticated
  using (status = 'OPEN' or driver_id = auth.uid());

create policy "Drivers can insert own rides when not banned/locked"
  on public.rides for insert to authenticated
  with check (
    driver_id = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.is_permanently_banned = false
        and (p.locked_until is null or p.locked_until <= now())
    )
  );

create policy "Drivers can update own rides"
  on public.rides for update to authenticated using (driver_id = auth.uid());

-- Conversations: only driver or passenger in the conversation
create policy "Conversation participants can read"
  on public.conversations for select to authenticated
  using (driver_id = auth.uid() or passenger_id = auth.uid());

create policy "Passenger can start conversation when not banned/locked"
  on public.conversations for insert to authenticated
  with check (
    passenger_id = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.is_permanently_banned = false
        and (p.locked_until is null or p.locked_until <= now())
    )
  );

create policy "Conversation participants can update"
  on public.conversations for update to authenticated
  using (driver_id = auth.uid() or passenger_id = auth.uid());

-- Messages: strictly 2 participants in the conversation
create policy "Participants can read messages"
  on public.messages for select to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.driver_id = auth.uid() or c.passenger_id = auth.uid())
    )
  );

create policy "Participants can send messages"
  on public.messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.driver_id = auth.uid() or c.passenger_id = auth.uid())
    )
  );

-- Incident reports: reporter or admin can read; participants can insert (even when locked for 2h appeal)
create policy "Reporter or admin can read incident reports"
  on public.incident_reports for select to authenticated
  using (
    reporter_id = auth.uid()
    or exists (
      select 1 from public.profiles p where p.id = auth.uid() and p.role = 'ADMIN'
    )
  );

create policy "Participants can file incident reports or appeals"
  on public.incident_reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.driver_id = auth.uid() or c.passenger_id = auth.uid())
    )
  );

-- Reviews: authenticated read; participant insert
create policy "Reviews readable by authenticated users"
  on public.reviews for select to authenticated using (true);

create policy "Participants can submit review on completed conversation"
  on public.reviews for insert to authenticated
  with check (
    reviewer_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and c.match_status = 'COMPLETED'
        and (c.driver_id = auth.uid() or c.passenger_id = auth.uid())
    )
  );


-- Seed 18 Hotspots nội khu Làng Đại học ĐHQG-HCM (SRS Mục 3.2)
-- Tọa độ GPS tham khảo tại khu vực Linh Trung (Thủ Đức) / Đông Hòa (Dĩ An)

insert into public.hotspots (id, name, zone_group, lat, lng) values
  (1, 'Cổng chính KTX Khu B (Trạm xe buýt)', 'KTX Khu B', 10.88235, 106.78245),
  (2, 'Cụm tòa C - D KTX Khu B (Cổng sau hướng QL1K)', 'KTX Khu B', 10.88420, 106.78010),
  (3, 'Cổng chính KTX Khu A (Đường Tạ Quang Bửu)', 'KTX Khu A', 10.87815, 106.80650),
  (5, 'ĐH Bách Khoa (BK) - Cổng chính / Nhà xe', 'Trường Thành viên ĐHQG', 10.88055, 106.80540),
  (6, 'ĐH Khoa học Tự nhiên (HCMUS) - Giảng đường E/F', 'Trường Thành viên ĐHQG', 10.87580, 106.79920),
  (7, 'ĐH Công nghệ Thông tin (UIT) - Cổng chính', 'Trường Thành viên ĐHQG', 10.87005, 106.80305),
  (8, 'ĐH KHXH & Nhân văn (USSH) - Cổng chính / Cổng phụ', 'Trường Thành viên ĐHQG', 10.87260, 106.80170),
  (9, 'ĐH Quốc tế (IU) - Nhà xe sinh viên', 'Trường Thành viên ĐHQG', 10.87755, 106.80165),
  (10, 'ĐH Kinh tế - Luật (UEL) - Cổng Quốc lộ 1A', 'Trường Thành viên ĐHQG', 10.87075, 106.77820),
  (11, 'ĐH Khoa học Sức khỏe (UHS) - Khu hành chính / Khoa Y', 'Trường Thành viên ĐHQG', 10.87910, 106.79550),
  (12, 'Trung tâm GDQP & AN (Khu Quân sự) - Cổng chính', 'Khu Quân sự & Học tập chung', 10.88190, 106.79020),
  (13, 'Nhà Văn hóa Sinh viên ĐHQG - Sảnh chính / Bãi giữ xe', 'Khu Quân sự & Học tập chung', 10.87520, 106.80070),
  (14, 'Thư viện Trung tâm ĐHQG - Cổng chính', 'Khu Quân sự & Học tập chung', 10.87710, 106.79880),
  (15, 'Trung tâm Khởi nghiệp & ĐMST (IEC) / Nhà điều hành ĐHQG', 'Khu Quân sự & Học tập chung', 10.87845, 106.79710),
  (16, 'Chợ đêm Làng Đại học / Quảng trường Sáng tạo', 'Tiện ích & Trung chuyển nội khu', 10.87680, 106.80320),
  (17, 'Khu vực Công viên ĐHQG / Ngã tư Hồ Đá', 'Tiện ích & Trung chuyển nội khu', 10.87940, 106.80210),
  (18, 'Trạm xe buýt nội khu Làng Đại học (Trục chính)', 'Tiện ích & Trung chuyển nội khu', 10.87490, 106.79640)
on conflict (id) do update set
  name = excluded.name,
  zone_group = excluded.zone_group,
  lat = excluded.lat,
  lng = excluded.lng;

-- Gợi ý giá xăng tham khảo theo một số cặp tuyến phổ biến (FR-03.3)
insert into public.route_suggestions (origin_hotspot_id, dest_hotspot_id, suggested_fee_min, suggested_fee_max) values
  (1, 12, 5000, 8000),
  (1, 13, 7000, 10000),
  (1, 7, 7000, 10000),
  (1, 5, 7000, 10000),
  (1, 10, 10000, 15000),
  (3, 5, 5000, 8000),
  (3, 7, 5000, 8000),
  (3, 10, 10000, 15000)
on conflict (origin_hotspot_id, dest_hotspot_id) do update set
  suggested_fee_min = excluded.suggested_fee_min,
  suggested_fee_max = excluded.suggested_fee_max;



-- ==========================================
-- BAT REALTIME CHO BOX CHAT & CHOT CHUYEN
-- ==========================================
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.conversations;
