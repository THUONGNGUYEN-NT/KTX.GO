-- Migration 0003: Tăng cường bảo mật RLS, Trigger chống leo thang quyền & RPC nghiệp vụ phía Server
-- Thực thi trên Supabase SQL Editor (nên test trước trên môi trường thử nghiệm)

-- ============================================================================
-- 1. S1: Hàm is_admin(), me_can_act() & Trigger bảo vệ cột nhạy cảm trên profiles
-- ============================================================================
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
      and is_verified_student = true
      and is_permanently_banned = false
      and (locked_until is null or locked_until <= now())
  );
$$;

create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Cho phép hàm security definer (chạy dưới quyền owner/postgres), service_role, hoặc ADMIN
  if current_user not in ('authenticated', 'anon') or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.role := 'USER';
    new.is_verified_student := false;
    new.driver_safety_pledged := false;
    new.trust_score := 5.0;
    new.rating_avg := 5.0;
    new.rating_count := 0;
    new.yellow_cancel_count_month := 0;
    new.no_show_count := 0;
    new.locked_until := null;
    new.is_permanently_banned := false;
  else
    new.role := old.role;
    new.is_verified_student := old.is_verified_student;
    new.driver_safety_pledged := old.driver_safety_pledged;
    new.trust_score := old.trust_score;
    new.rating_avg := old.rating_avg;
    new.rating_count := old.rating_count;
    new.yellow_cancel_count_month := old.yellow_cancel_count_month;
    new.no_show_count := old.no_show_count;
    new.locked_until := old.locked_until;
    new.is_permanently_banned := old.is_permanently_banned;
    new.student_email := old.student_email;
    new.student_id_hash := old.student_id_hash;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile on public.profiles;
create trigger trg_protect_profile
  before insert or update on public.profiles
  for each row execute function public.protect_profile_columns();

alter table public.profiles alter column is_verified_student set default false;

-- ============================================================================
-- 2. S2: Bucket riêng tư verification-docs cho ảnh CCCD, Thẻ SV, GPLX, Cà vẹt
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('verification-docs', 'verification-docs', false)
on conflict (id) do update set public = false;

drop policy if exists "Owner uploads own verification docs" on storage.objects;
create policy "Owner uploads own verification docs"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'verification-docs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Owner or admin reads verification docs" on storage.objects;
create policy "Owner or admin reads verification docs"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'verification-docs'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

-- ============================================================================
-- 3. S6: Siết RLS bảng rides, conversations, reviews & Trigger tính điểm đánh giá
-- ============================================================================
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

-- Không cho client sửa trực tiếp hội thoại; mọi chuyển trạng thái đi qua RPC
drop policy if exists "Conversation participants can update" on public.conversations;

drop policy if exists "Participants can submit review on completed conversation" on public.reviews;
create policy "Participants can submit review on completed conversation"
  on public.reviews for insert to authenticated
  with check (
    reviewer_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = reviews.conversation_id
        and c.match_status = 'COMPLETED'
        and auth.uid() in (c.driver_id, c.passenger_id)
        and reviews.reviewee_id = case
          when c.driver_id = auth.uid() then c.passenger_id
          else c.driver_id
        end
    )
  );

-- Tự động cập nhật rating_avg & rating_count sau mỗi đánh giá (Lỗi quy trình #3)
create or replace function public.refresh_rating()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles p
  set
    rating_count = s.cnt,
    rating_avg = coalesce(s.avg_rating, 5.0)
  from (
    select count(*)::int as cnt, round(avg(rating)::numeric, 2)::float8 as avg_rating
    from public.reviews
    where reviewee_id = new.reviewee_id
  ) s
  where p.id = new.reviewee_id;
  return new;
end;
$$;

drop trigger if exists trg_reviews_refresh_rating on public.reviews;
create trigger trg_reviews_refresh_rating
  after insert on public.reviews
  for each row execute function public.refresh_rating();

-- ============================================================================
-- 4. S7: Chặn client sửa trực tiếp tin nhắn người khác & RPC đánh dấu đã đọc
-- ============================================================================
drop policy if exists "Participants can update messages" on public.messages;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update public.messages m
  set is_read = true
  from public.conversations c
  where m.conversation_id = p_conversation_id
    and c.id = m.conversation_id
    and auth.uid() in (c.driver_id, c.passenger_id)
    and m.sender_id <> auth.uid()
    and m.is_read = false;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ============================================================================
-- 5. S8 & Lỗi quy trình 1-5, 10: Các RPC nghiệp vụ chạy ở Server
-- ============================================================================

-- 5a. Chốt chuyến 2 chiều (khóa dòng rides, hủy hội thoại khác, đúng dù ai chốt sau)
create or replace function public.confirm_match(p_conversation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv public.conversations%rowtype;
  v_ride public.rides%rowtype;
  v_now timestamptz := now();
  v_both_confirmed boolean;
begin
  if v_uid is null then
    raise exception 'Chưa đăng nhập.';
  end if;

  select * into v_conv from public.conversations
  where id = p_conversation_id for update;
  if not found or v_uid not in (v_conv.driver_id, v_conv.passenger_id) then
    raise exception 'Không tìm thấy cuộc hội thoại.';
  end if;

  if v_conv.match_status not in ('CHATTING', 'CONFIRMED') then
    raise exception 'Chuyến đi không còn ở trạng thái có thể chốt.';
  end if;

  select * into v_ride from public.rides
  where id = v_conv.ride_id for update;
  if not found or v_ride.departure_time <= v_now then
    raise exception 'Chuyến đi đã quá giờ khởi hành.';
  end if;

  if v_ride.status <> 'OPEN' and v_conv.match_status <> 'CONFIRMED' then
    raise exception 'Chuyến đã có người đi cùng.';
  end if;

  if v_uid = v_conv.driver_id then
    v_conv.driver_confirmed_at := coalesce(v_conv.driver_confirmed_at, v_now);
  else
    v_conv.passenger_confirmed_at := coalesce(v_conv.passenger_confirmed_at, v_now);
  end if;

  v_both_confirmed := (v_conv.driver_confirmed_at is not null and v_conv.passenger_confirmed_at is not null);

  if v_both_confirmed then
    update public.conversations
    set
      driver_confirmed_at = v_conv.driver_confirmed_at,
      passenger_confirmed_at = v_conv.passenger_confirmed_at,
      match_status = 'CONFIRMED',
      share_token_expires_at = v_ride.departure_time + interval '2 hours'
    where id = p_conversation_id;

    update public.rides
    set status = 'MATCHED'
    where id = v_ride.id;

    -- Hủy các cuộc hội thoại CHATTING khác của cùng chuyến (tránh 1 xe chốt nhiều người)
    update public.conversations
    set match_status = 'CANCELLED'
    where ride_id = v_ride.id
      and id <> p_conversation_id
      and match_status = 'CHATTING';
  else
    update public.conversations
    set
      driver_confirmed_at = v_conv.driver_confirmed_at,
      passenger_confirmed_at = v_conv.passenger_confirmed_at
    where id = p_conversation_id;
  end if;

  return jsonb_build_object('both_confirmed', v_both_confirmed);
end;
$$;

-- 5b. Check-in GPS phía server (cửa sổ +-10 phút, bán kính Haversine <= 200m)
create or replace function public.check_in_trip(
  p_conversation_id uuid,
  p_lat double precision,
  p_lng double precision
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv public.conversations%rowtype;
  v_ride public.rides%rowtype;
  v_hs public.hotspots%rowtype;
  v_diff_min numeric;
  v_dlat double precision;
  v_dlng double precision;
  v_a double precision;
  v_dist_m integer;
begin
  if v_uid is null then
    raise exception 'Chưa đăng nhập.';
  end if;

  select * into v_conv from public.conversations where id = p_conversation_id for update;
  if not found or v_uid not in (v_conv.driver_id, v_conv.passenger_id) then
    raise exception 'Không tìm thấy chuyến đi.';
  end if;
  if v_conv.match_status <> 'CONFIRMED' then
    raise exception 'Chỉ có thể Check-in khi chuyến đã chốt.';
  end if;

  select * into v_ride from public.rides where id = v_conv.ride_id;
  v_diff_min := extract(epoch from (now() - v_ride.departure_time)) / 60.0;
  if v_diff_min < -10 or v_diff_min > 10 then
    raise exception 'Cửa sổ Check-in GPS chỉ mở trong khoảng ±10 phút quanh giờ khởi hành.';
  end if;

  select * into v_hs from public.hotspots where id = v_conv.pickup_hotspot_id;
  v_dlat := radians(p_lat - v_hs.lat);
  v_dlng := radians(p_lng - v_hs.lng);
  v_a := sin(v_dlat / 2)^2 + cos(radians(v_hs.lat)) * cos(radians(p_lat)) * sin(v_dlng / 2)^2;
  v_dist_m := round(6371000 * 2 * atan2(sqrt(v_a), sqrt(1 - v_a)));

  if v_dist_m > 200 then
    raise exception 'Bạn đang cách điểm đón %m (yêu cầu trong bán kính 200m).', v_dist_m;
  end if;

  if v_uid = v_conv.driver_id then
    update public.conversations set driver_checkin_at = now() where id = p_conversation_id;
  else
    update public.conversations set passenger_checkin_at = now() where id = p_conversation_id;
  end if;

  return jsonb_build_object('distance_meters', v_dist_m);
end;
$$;

-- 5c. Hủy chuyến & áp chế tài 3 mốc theo giờ server
create or replace function public.cancel_confirmed_trip(p_conversation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv public.conversations%rowtype;
  v_ride public.rides%rowtype;
  v_mins numeric;
  v_tier text := 'GREEN';
  v_is_confirmed boolean;
begin
  if v_uid is null then
    raise exception 'Chưa đăng nhập.';
  end if;

  select * into v_conv from public.conversations where id = p_conversation_id for update;
  if not found or v_uid not in (v_conv.driver_id, v_conv.passenger_id) then
    raise exception 'Không tìm thấy chuyến đi.';
  end if;

  if v_conv.match_status not in ('CHATTING', 'CONFIRMED') then
    raise exception 'Chuyến đi không còn ở trạng thái có thể hủy.';
  end if;

  v_is_confirmed := (v_conv.match_status = 'CONFIRMED');
  select * into v_ride from public.rides where id = v_conv.ride_id for update;
  v_mins := extract(epoch from (v_ride.departure_time - now())) / 60.0;

  if v_is_confirmed and v_mins <= 0 then
    raise exception 'Đã quá giờ hẹn, không thể hủy chuyến.';
  end if;

  if v_is_confirmed then
    v_tier := case
      when v_mins >= 30 then 'GREEN'
      when v_mins >= 15 then 'YELLOW'
      else 'RED'
    end;
  end if;

  update public.conversations
  set match_status = 'CANCELLED', cancel_tier = v_tier
  where id = p_conversation_id;

  if v_is_confirmed then
    if v_uid = v_conv.driver_id then
      update public.rides set status = 'CANCELLED' where id = v_ride.id;
    else
      update public.rides set status = 'OPEN' where id = v_ride.id and status = 'MATCHED';
    end if;

    if v_tier = 'YELLOW' then
      update public.profiles
      set
        trust_score = greatest(0, trust_score - 0.5),
        yellow_cancel_count_month = yellow_cancel_count_month + 1,
        locked_until = case
          when yellow_cancel_count_month + 1 >= 2 then now() + interval '3 days'
          else locked_until
        end
      where id = v_uid;
    elsif v_tier = 'RED' then
      update public.profiles
      set
        trust_score = greatest(0, trust_score - 1.0),
        locked_until = now() + interval '5 days'
      where id = v_uid;
    end if;
  end if;

  return jsonb_build_object('tier', v_tier);
end;
$$;

-- 5d. Hoàn thành chuyến đi (chỉ khi CONFIRMED và đã tới/qua giờ khởi hành)
create or replace function public.complete_trip(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv public.conversations%rowtype;
  v_ride public.rides%rowtype;
begin
  if v_uid is null then
    raise exception 'Chưa đăng nhập.';
  end if;

  select * into v_conv from public.conversations where id = p_conversation_id for update;
  if not found or v_uid not in (v_conv.driver_id, v_conv.passenger_id) then
    raise exception 'Không tìm thấy chuyến đi.';
  end if;
  if v_conv.match_status <> 'CONFIRMED' then
    raise exception 'Chỉ có thể hoàn thành chuyến đã chốt.';
  end if;

  select * into v_ride from public.rides where id = v_conv.ride_id for update;
  if v_ride.departure_time > now() then
    raise exception 'Chưa đến giờ khởi hành, chưa thể đánh dấu hoàn thành.';
  end if;

  update public.conversations set match_status = 'COMPLETED' where id = p_conversation_id;
  update public.rides set status = 'COMPLETED' where id = v_ride.id;
end;
$$;

-- ============================================================================
-- 6. S10: Bảo mật quyền gọi hàm (search_path & revoke PUBLIC)
-- ============================================================================
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

revoke all on function public.me_can_act() from public, anon;
grant execute on function public.me_can_act() to authenticated;

revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

revoke all on function public.confirm_match(uuid) from public, anon;
grant execute on function public.confirm_match(uuid) to authenticated;

revoke all on function public.check_in_trip(uuid, double precision, double precision) from public, anon;
grant execute on function public.check_in_trip(uuid, double precision, double precision) to authenticated;

revoke all on function public.cancel_confirmed_trip(uuid) from public, anon;
grant execute on function public.cancel_confirmed_trip(uuid) to authenticated;

revoke all on function public.complete_trip(uuid) from public, anon;
grant execute on function public.complete_trip(uuid) to authenticated;
