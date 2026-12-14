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
  avatar_url text,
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
  active_session_token text,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists active_session_token text;
alter table public.profiles add column if not exists student_card_url text;
alter table public.profiles add column if not exists vehicle_doc_url text;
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
  status text not null default 'OPEN' check (status in ('OPEN', 'MATCHED', 'COMPLETED', 'CANCELLED', 'EXPIRED')),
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
  deleted_at timestamptz,
  purge_after timestamptz,
  created_at timestamptz not null default now()
);

alter table public.messages add column if not exists deleted_at timestamptz;
alter table public.messages add column if not exists purge_after timestamptz;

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

-- Hotspots & Route Suggestions: readable by anon and authenticated users
drop policy if exists "Hotspots readable by authenticated users" on public.hotspots;
drop policy if exists "Hotspots readable by everyone" on public.hotspots;
create policy "Hotspots readable by everyone"
  on public.hotspots for select to anon, authenticated using (true);

drop policy if exists "Route suggestions readable by authenticated users" on public.route_suggestions;
drop policy if exists "Route suggestions readable by everyone" on public.route_suggestions;
create policy "Route suggestions readable by everyone"
  on public.route_suggestions for select to anon, authenticated using (true);

-- Profiles: authenticated users can view profiles (no phone stored); users manage own row
drop policy if exists "Profiles readable by authenticated users" on public.profiles;
create policy "Profiles readable by authenticated users"
  on public.profiles for select to authenticated using (true);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert to authenticated with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update to authenticated using (auth.uid() = id);

-- Rides: authenticated users can read OPEN rides or their own rides
drop policy if exists "Rides readable when open or owned" on public.rides;
create policy "Rides readable when open or owned"
  on public.rides for select to authenticated
  using (status = 'OPEN' or driver_id = auth.uid());

drop policy if exists "Drivers can insert own rides when not banned/locked" on public.rides;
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

drop policy if exists "Drivers can update own rides" on public.rides;
create policy "Drivers can update own rides"
  on public.rides for update to authenticated using (driver_id = auth.uid());

-- Conversations: only driver or passenger in the conversation
drop policy if exists "Conversation participants can read" on public.conversations;
create policy "Conversation participants can read"
  on public.conversations for select to authenticated
  using (driver_id = auth.uid() or passenger_id = auth.uid());

drop policy if exists "Passenger can start conversation when not banned/locked" on public.conversations;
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

drop policy if exists "Conversation participants can update" on public.conversations;
create policy "Conversation participants can update"
  on public.conversations for update to authenticated
  using (driver_id = auth.uid() or passenger_id = auth.uid());

-- Messages: participants only see non-deleted messages; ADMIN can inspect deleted messages for 30 days
drop policy if exists "Participants can read messages" on public.messages;
create policy "Participants can read messages"
  on public.messages for select to authenticated
  using (
    (
      deleted_at is null
      and exists (
        select 1 from public.conversations c
        where c.id = conversation_id
          and (c.driver_id = auth.uid() or c.passenger_id = auth.uid())
      )
    )
    or exists (
      select 1 from public.profiles p where p.id = auth.uid() and p.role = 'ADMIN'
    )
  );

drop policy if exists "Participants can send messages" on public.messages;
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

drop policy if exists "Participants can update messages" on public.messages;
create policy "Participants can update messages"
  on public.messages for update to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.driver_id = auth.uid() or c.passenger_id = auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.driver_id = auth.uid() or c.passenger_id = auth.uid())
    )
  );

drop policy if exists "Participants can delete messages" on public.messages;
drop policy if exists "Admin can delete messages" on public.messages;
create policy "Admin can delete messages"
  on public.messages for delete to authenticated
  using (
    exists (
      select 1 from public.profiles p where p.id = auth.uid() and p.role = 'ADMIN'
    )
  );

create or replace function public.recall_message(p_message_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_count integer;
begin
  if auth.uid() is null then
    return false;
  end if;

  update public.messages m
  set deleted_at = now(),
      purge_after = now() + interval '30 days'
  from public.conversations c
  where m.id = p_message_id
    and m.conversation_id = c.id
    and m.sender_id = auth.uid()
    and m.deleted_at is null
    and (c.driver_id = auth.uid() or c.passenger_id = auth.uid());

  get diagnostics updated_count = row_count;
  return updated_count > 0;
end;
$$;

create or replace function public.clear_conversation_messages(p_conversation_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_count integer;
begin
  if auth.uid() is null then
    return 0;
  end if;

  if not exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id
      and (c.driver_id = auth.uid() or c.passenger_id = auth.uid())
  ) then
    raise exception 'Bạn không thuộc cuộc hội thoại này.';
  end if;

  update public.messages
  set deleted_at = now(),
      purge_after = now() + interval '30 days'
  where conversation_id = p_conversation_id
    and deleted_at is null;

  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

grant execute on function public.recall_message(uuid) to authenticated;
grant execute on function public.clear_conversation_messages(uuid) to authenticated;

create or replace function public.purge_expired_deleted_messages()
returns integer
language plpgsql
security definer
as $$
declare
  removed_count integer;
begin
  delete from public.messages
  where purge_after is not null and purge_after <= now();
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

-- Incident reports: reporter or admin can read; participants can insert (even when locked for 2h appeal)
drop policy if exists "Reporter or admin can read incident reports" on public.incident_reports;
create policy "Reporter or admin can read incident reports"
  on public.incident_reports for select to authenticated
  using (
    reporter_id = auth.uid()
    or exists (
      select 1 from public.profiles p where p.id = auth.uid() and p.role = 'ADMIN'
    )
  );

drop policy if exists "Participants can file incident reports or appeals" on public.incident_reports;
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
drop policy if exists "Reviews readable by authenticated users" on public.reviews;
create policy "Reviews readable by authenticated users"
  on public.reviews for select to authenticated using (true);

drop policy if exists "Participants can submit review on completed conversation" on public.reviews;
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

-- Enable Supabase Realtime for 1-1 Chat & Match Status updates (idempotent)
do $$
begin
  alter publication supabase_realtime add table public.messages, public.conversations, public.profiles;
exception
  when duplicate_object then null;
end $$;

-- Schema & Table Grants for Supabase API roles (anon, authenticated, service_role)
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant select on public.hotspots, public.route_suggestions to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- 9. PUSH_SUBSCRIPTIONS (Web Push thông báo tin nhắn mới khi chưa đọc sau 3 phút)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Users manage own push subscriptions" on public.push_subscriptions;
create policy "Users manage own push subscriptions"
  on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

-- Public Share Trip RPC (cho phép người thân xem thông tin tối giản qua share_token còn hạn mà không mở RLS bảng conversations)
create or replace function public.get_shared_trip_by_token(p_token uuid)
returns table (
  match_status text,
  driver_name text,
  university text,
  vehicle_desc text,
  license_plate text,
  pickup_name text,
  dropoff_name text,
  departure_time timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    c.match_status,
    p.full_name as driver_name,
    p.university,
    p.vehicle_desc,
    p.license_plate,
    h_pick.name as pickup_name,
    h_drop.name as dropoff_name,
    r.departure_time
  from public.conversations c
  join public.profiles p on p.id = c.driver_id
  join public.rides r on r.id = c.ride_id
  join public.hotspots h_pick on h_pick.id = c.pickup_hotspot_id
  join public.hotspots h_drop on h_drop.id = c.dropoff_hotspot_id
  where c.share_token = p_token
    and c.share_token_expires_at is not null
    and c.share_token_expires_at > now()
  limit 1;
$$;

grant execute on function public.get_shared_trip_by_token(uuid) to anon, authenticated;

-- 10. EMAIL_OTPS (Lưu mã OTP 6 số hiệu lực 5 phút cho xác thực Email .edu qua Edge Function)
create table if not exists public.email_otps (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  otp_hash text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_email_otps_email_created on public.email_otps (email, created_at desc);
alter table public.email_otps enable row level security;

-- 11. Tự động hết hạn các chuyến OPEN quá giờ khởi hành & hội thoại CHATTING quá 15 phút
alter table public.rides drop constraint if exists rides_status_check;
alter table public.rides add constraint rides_status_check
  check (status in ('OPEN', 'MATCHED', 'COMPLETED', 'CANCELLED', 'EXPIRED'));

create or replace function public.expire_overdue_rides()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  update public.rides
     set status = 'EXPIRED'
   where status = 'OPEN'
     and departure_time < now();
  get diagnostics v_count = row_count;

  update public.conversations c
     set match_status = 'EXPIRED'
    from public.rides r
   where c.ride_id = r.id
     and c.match_status = 'CHATTING'
     and r.departure_time < now() - interval '15 minutes';

  return v_count;
end;
$$;

grant execute on function public.expire_overdue_rides() to authenticated;

-- 12. SUPABASE STORAGE BUCKET "chat-images" (Lưu ảnh chat & minh chứng trên Cloud thay vì Base64)
insert into storage.buckets (id, name, public)
values ('chat-images', 'chat-images', true)
on conflict (id) do update set public = true;

drop policy if exists "Authenticated users can upload chat-images" on storage.objects;
create policy "Authenticated users can upload chat-images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-images');

drop policy if exists "Public can read chat-images" on storage.objects;
create policy "Public can read chat-images"
  on storage.objects for select to public
  using (bucket_id = 'chat-images');

drop policy if exists "Users can delete own chat-images" on storage.objects;
create policy "Users can delete own chat-images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'chat-images' and owner = auth.uid());

-- 13. PG_CRON TỰ ĐỘNG DỌN TIN NHẮN ĐÃ XÓA QUÁ 30 NGÀY MỖI NGÀY LÚC 02:00 UTC (09:00 VN)
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule('ktxgo-purge-deleted-messages')
  where exists (select 1 from cron.job where jobname = 'ktxgo-purge-deleted-messages');
  perform cron.schedule(
    'ktxgo-purge-deleted-messages',
    '0 2 * * *',
    'select public.purge_expired_deleted_messages();'
  );
exception
  when others then
    raise notice 'Bỏ qua pg_cron nếu gói Supabase chưa bật extension pg_cron: %', sqlerrm;
end $$;
