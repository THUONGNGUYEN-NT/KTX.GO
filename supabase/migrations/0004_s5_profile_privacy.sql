-- Migration 0004: S5 - Thu hẹp cột công khai trên profiles, tắt Realtime profiles & Băm HMAC MSSV
-- Thực thi trên Supabase SQL Editor SAU khi đã chạy 0003_security_hardening.sql

create extension if not exists pgcrypto with schema extensions;

-- Đảm bảo xóa policy cũ tham chiếu trực tiếp cột bị ẩn trên profiles
drop policy if exists "Drivers can insert own rides when not banned/locked" on public.rides;

-- ============================================================================
-- 1. Kho khóa bí mật nội bộ & Chuyển đổi mã băm MSSV sang HMAC-SHA256
-- ============================================================================
create table if not exists public.app_private_secrets (
  key text primary key,
  secret text not null,
  created_at timestamptz not null default now()
);

alter table public.app_private_secrets enable row level security;
revoke all on table public.app_private_secrets from public, anon, authenticated;

insert into public.app_private_secrets (key, secret)
values ('mssv_hmac_key', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

-- Chuyển đổi toàn bộ hash SHA-256 cũ sang HMAC(secret, old_hash) mà không cần biết MSSV gốc
update public.profiles p
set student_id_hash =
  'hmac:' || encode(
    extensions.hmac(lower(trim(p.student_id_hash))::bytea, s.secret::bytea, 'sha256'),
    'hex'
  )
from public.app_private_secrets s
where s.key = 'mssv_hmac_key'
  and p.student_id_hash is not null
  and p.student_id_hash not like 'hmac:%';

-- RPC tính HMAC MSSV ở server & kiểm tra trùng / bị cấm vĩnh viễn
create or replace function public.prepare_student_id_hmac(p_client_sha256 text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := lower(trim(coalesce(p_client_sha256, '')));
  v_secret text;
  v_hmac text;
  v_existing record;
begin
  if v_uid is null then
    raise exception 'Chưa đăng nhập.';
  end if;
  if v_clean !~ '^[0-9a-f]{64}$' then
    raise exception 'Định dạng mã băm MSSV không hợp lệ.';
  end if;

  select secret into v_secret
  from public.app_private_secrets
  where key = 'mssv_hmac_key';

  v_hmac := 'hmac:' || encode(
    extensions.hmac(v_clean::bytea, v_secret::bytea, 'sha256'),
    'hex'
  );

  select id, is_permanently_banned into v_existing
  from public.profiles
  where id <> v_uid
    and student_id_hash in (v_hmac, v_clean)
  limit 1;

  if found then
    if v_existing.is_permanently_banned then
      return jsonb_build_object('status', 'BANNED', 'hash', v_hmac);
    end if;
    return jsonb_build_object('status', 'TAKEN', 'hash', v_hmac);
  end if;

  return jsonb_build_object('status', 'OK', 'hash', v_hmac);
end;
$$;

revoke all on function public.prepare_student_id_hmac(text) from public, anon;
grant execute on function public.prepare_student_id_hmac(text) to authenticated;

-- ============================================================================
-- 2. Các hàm RPC đọc hồ sơ đầy đủ cho chủ tài khoản & Admin
-- ============================================================================
create or replace function public.get_my_profile()
returns setof public.profiles
language sql
stable
security definer
set search_path = public
as $$
  select * from public.profiles where id = auth.uid();
$$;

revoke all on function public.get_my_profile() from public, anon;
grant execute on function public.get_my_profile() to authenticated;

create or replace function public.admin_list_profiles()
returns setof public.profiles
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Forbidden';
  end if;
  return query
  select * from public.profiles
  order by created_at desc
  limit 500;
end;
$$;

revoke all on function public.admin_list_profiles() from public, anon;
grant execute on function public.admin_list_profiles() to authenticated;

create or replace function public.admin_get_profile(p_user_id uuid)
returns setof public.profiles
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Forbidden';
  end if;
  return query
  select * from public.profiles
  where id = p_user_id;
end;
$$;

revoke all on function public.admin_get_profile(uuid) from public, anon;
grant execute on function public.admin_get_profile(uuid) to authenticated;

-- ============================================================================
-- 3. Thu hồi quyền đọc cột nhạy cảm trên profiles (chỉ giữ các cột công khai)
-- ============================================================================
revoke select on public.profiles from public, anon, authenticated;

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
  role,
  is_verified_student,
  created_at
) on public.profiles to authenticated;

-- Phục vụ trang /share công khai đọc thông tin tài xế qua share_token
grant select (
  id,
  full_name,
  university,
  vehicle_desc,
  license_plate
) on public.profiles to anon;

-- ============================================================================
-- 4. Bỏ bảng profiles khỏi kênh phát sóng Realtime
-- ============================================================================
do $$
begin
  alter publication supabase_realtime drop table public.profiles;
exception when others then
  null;
end $$;
