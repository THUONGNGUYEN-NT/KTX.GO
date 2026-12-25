-- Migration 0005: Sửa dứt điểm lỗi "permission denied for table profiles"
-- Nguyên nhân: 0004_s5_profile_privacy.sql thu hồi quyền SELECT toàn bảng profiles,
-- khiến các policy cũ (0001_init.sql) trên conversations/rides đọc cột is_permanently_banned,
-- locked_until hoặc thao tác upsert bị từ chối quyền.
-- Cách chạy: Dán toàn bộ file này vào Supabase Dashboard -> SQL Editor -> Run.

-- 1. Đảm bảo các hàm bảo mật SECURITY DEFINER tồn tại (không bị giới hạn bởi REVOKE SELECT)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'ADMIN'
  );
$$;

create or replace function public.me_can_act()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and is_permanently_banned = false
      and (locked_until is null or locked_until <= now())
  );
$$;

-- 2. Cập nhật RLS policy trên conversations dùng me_can_act() (không đọc trực tiếp cột ẩn của profiles)
drop policy if exists "Passenger can start conversation when not banned/locked" on public.conversations;
create policy "Passenger can start conversation when not banned/locked"
  on public.conversations for insert to authenticated
  with check (
    conversations.passenger_id = auth.uid()
    and conversations.match_status = 'CHATTING'
    and conversations.driver_confirmed_at is null
    and conversations.passenger_confirmed_at is null
    and conversations.driver_checkin_at is null
    and conversations.passenger_checkin_at is null
    and conversations.cancel_tier is null
    and conversations.share_token_expires_at is null
    and public.me_can_act()
    and exists (
      select 1
      from public.rides r
      join public.profiles d on d.id = r.driver_id
      join public.profiles me on me.id = auth.uid()
      where r.id = conversations.ride_id
        and r.driver_id = conversations.driver_id
        and r.driver_id <> auth.uid()
        and r.status = 'OPEN'
        and r.departure_time > now()
        and (r.gender_filter = 'ALL' or d.gender = me.gender)
    )
  );

-- 3. Cập nhật RLS policy trên rides dùng me_can_act()
drop policy if exists "Drivers can insert own rides when not banned/locked" on public.rides;
drop policy if exists "Verified driver can create rides" on public.rides;
create policy "Verified driver can create rides"
  on public.rides for insert to authenticated
  with check (
    driver_id = auth.uid()
    and public.me_can_act()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.driver_safety_pledged = true
        and p.license_plate is not null
        and p.vehicle_desc is not null
    )
  );

-- 4. Đảm bảo quyền INSERT/UPDATE trên profiles và các cột cần thiết cho nghiệp vụ (vẫn ẩn email, mssv_hash, SĐT, GPLX...)
grant insert, update on public.profiles to authenticated;
grant select (
  id,
  full_name,
  university,
  dorm_zone,
  gender,
  avatar_url,
  license_plate,
  vehicle_desc,
  vehicle_type,
  vehicle_color,
  driver_safety_pledged,
  trust_score,
  rating_avg,
  rating_count,
  yellow_cancel_count_month,
  no_show_count,
  role,
  is_verified_student,
  created_at
) on public.profiles to authenticated;
