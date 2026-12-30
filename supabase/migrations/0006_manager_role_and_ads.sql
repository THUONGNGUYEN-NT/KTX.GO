-- Migration 0006: Phân quyền 3 cấp (USER / MANAGER / ADMIN), tạm khóa tự mở lại và bảng quảng cáo
-- Cách chạy: Dán toàn bộ file này vào Supabase Dashboard -> SQL Editor -> Run.

-- 1. Cho phép vai trò MANAGER bên cạnh USER và ADMIN
do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.profiles'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%role%';

  if c_name is not null then
    execute format('alter table public.profiles drop constraint %I', c_name);
  end if;
end $$;

alter table public.profiles
  add constraint profiles_role_check check (role in ('USER', 'MANAGER', 'ADMIN'));

-- 2. Hàm kiểm tra quyền Quản lý hoặc Quản trị viên (SECURITY DEFINER)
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

create or replace function public.is_manager_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('MANAGER', 'ADMIN')
  );
$$;

-- 3. Tự động mở khóa tài khoản khi đã hết hạn tạm khóa
create or replace function public.auto_unlock_expired_accounts()
returns void
language sql
security definer
set search_path = public
as $$
  update public.profiles
  set locked_until = null
  where locked_until is not null and locked_until <= now();
$$;

grant execute on function public.auto_unlock_expired_accounts() to authenticated;

-- 4. Cập nhật RPC admin_list_profiles cho phép cả MANAGER và ADMIN xem danh sách
create or replace function public.admin_list_profiles()
returns setof public.profiles
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_manager_or_admin() then
    raise exception 'Không có quyền truy cập';
  end if;
  return query select * from public.profiles order by created_at desc limit 1000;
end;
$$;

grant execute on function public.admin_list_profiles() to authenticated;

-- 5. Bảng quảng cáo / thông báo nội bộ do Quản lý & Quản trị viên đăng tải
create table if not exists public.advertisements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  image_url text,
  link_url text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.advertisements enable row level security;

drop policy if exists "Everyone can read active advertisements" on public.advertisements;
create policy "Everyone can read active advertisements"
  on public.advertisements for select to authenticated
  using (is_active = true or public.is_manager_or_admin());

drop policy if exists "Manager or admin can manage advertisements" on public.advertisements;
create policy "Manager or admin can manage advertisements"
  on public.advertisements for all to authenticated
  using (public.is_manager_or_admin())
  with check (public.is_manager_or_admin());

-- 6. Cập nhật RLS cho phép MANAGER & ADMIN đọc chuyến đi, sự cố, cập nhật khóa tài khoản
drop policy if exists "Admin can read all rides" on public.rides;
create policy "Admin can read all rides" on public.rides for select to authenticated
  using (public.is_manager_or_admin());

drop policy if exists "Admin can read all conversations" on public.conversations;
create policy "Admin can read all conversations" on public.conversations for select to authenticated
  using (public.is_manager_or_admin());

drop policy if exists "Reporter or admin can read incident reports" on public.incident_reports;
create policy "Reporter or admin can read incident reports" on public.incident_reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_manager_or_admin());

drop policy if exists "Admin can update incident reports" on public.incident_reports;
create policy "Admin can update incident reports" on public.incident_reports for update to authenticated
  using (public.is_manager_or_admin())
  with check (public.is_manager_or_admin());

drop policy if exists "Admin can update any profile" on public.profiles;
create policy "Admin can update any profile" on public.profiles for update to authenticated
  using (
    public.is_admin()
    or (public.is_manager_or_admin() and role = 'USER')
  )
  with check (
    public.is_admin()
    or (public.is_manager_or_admin() and role = 'USER')
  );

drop policy if exists "Admin can delete any profile" on public.profiles;
create policy "Admin can delete any profile" on public.profiles for delete to authenticated
  using (public.is_admin());

drop policy if exists "Admin can insert any profile" on public.profiles;
create policy "Admin can insert any profile" on public.profiles for insert to authenticated
  with check (public.is_admin());

-- Hàm tạo tài khoản đầy đủ (auth.users + auth.identities + profiles) dành riêng cho Quản trị viên
create or replace function public.admin_create_user(
  p_email text,
  p_password text,
  p_full_name text,
  p_university text,
  p_dorm_zone text,
  p_gender text,
  p_role text,
  p_student_id_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_user_id uuid := gen_random_uuid();
  v_email text := lower(trim(p_email));
  v_pass text := coalesce(nullif(trim(p_password), ''), '123456');
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'message', 'Chỉ Quản trị viên mới có quyền thêm tài khoản mới.');
  end if;

  if exists (select 1 from auth.users where lower(email) = v_email) then
    return jsonb_build_object('ok', false, 'message', 'Gmail này đã tồn tại trên hệ thống.');
  end if;

  insert into auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change,
    email_change_token_current,
    reauthentication_token,
    phone_change,
    phone_change_token,
    is_super_admin,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
  ) values (
    '00000000-0000-0000-0000-000000000000',
    v_user_id,
    'authenticated',
    'authenticated',
    v_email,
    crypt(v_pass, gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    false,
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('role', p_role, 'full_name', trim(p_full_name)),
    now(),
    now()
  );

  insert into auth.identities (
    id,
    user_id,
    identity_data,
    provider,
    provider_id,
    last_sign_in_at,
    created_at,
    updated_at
  ) values (
    gen_random_uuid(),
    v_user_id,
    jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
    'email',
    v_user_id::text,
    now(),
    now(),
    now()
  );

  insert into public.profiles (
    id,
    full_name,
    student_email,
    student_id_hash,
    university,
    dorm_zone,
    gender,
    role,
    is_verified_student,
    is_permanently_banned,
    tos_accepted_at,
    trust_score,
    rating_avg,
    rating_count,
    yellow_cancel_count_month,
    no_show_count,
    driver_safety_pledged
  ) values (
    v_user_id,
    trim(p_full_name),
    v_email,
    p_student_id_hash,
    p_university,
    p_dorm_zone,
    p_gender,
    p_role,
    true,
    false,
    now(),
    5.0,
    5.0,
    0,
    0,
    0,
    false
  );

  return jsonb_build_object('ok', true, 'id', v_user_id, 'message', 'Đã tạo tài khoản thành công.');
end;
$$;

grant execute on function public.admin_create_user(text, text, text, text, text, text, text, text) to authenticated;

-- Sửa lỗi GoTrue "Database error querying schema" cho các tài khoản tạo trực tiếp trước đó (các cột token không được để NULL)
update auth.users
set
  confirmation_token = coalesce(confirmation_token, ''),
  recovery_token = coalesce(recovery_token, ''),
  email_change_token_new = coalesce(email_change_token_new, ''),
  email_change = coalesce(email_change, ''),
  email_change_token_current = coalesce(email_change_token_current, ''),
  reauthentication_token = coalesce(reauthentication_token, ''),
  phone_change = coalesce(phone_change, ''),
  phone_change_token = coalesce(phone_change_token, ''),
  is_super_admin = coalesce(is_super_admin, false)
where
  confirmation_token is null
  or recovery_token is null
  or email_change_token_new is null
  or email_change is null
  or email_change_token_current is null
  or reauthentication_token is null
  or phone_change is null
  or phone_change_token is null
  or is_super_admin is null;

-- 7. Làm sạch hậu tố (Chủ xe) / (Đi nhờ) trong tên người dùng mẫu đã có sẵn
update public.profiles
set full_name = trim(regexp_replace(full_name, '\s*\((Chủ xe|Đi nhờ|Người đi cùng|Tài xế|Hành khách)\)\s*$', '', 'i'))
where full_name ~* '\((Chủ xe|Đi nhờ|Người đi cùng|Tài xế|Hành khách)\)\s*$';

-- 8. Thêm một quảng cáo mẫu để hiển thị sẵn trên trang người dùng
insert into public.advertisements (title, content, is_active)
select
  'Đồng hành an toàn cùng KTXGo học kỳ mới',
  'Sinh viên KTX Khu A & Khu B nhớ mang theo mũ bảo hiểm cài quai đúng quy cách, kiểm tra điểm đón rõ ràng và xác nhận chuyến trước khi khởi hành nhé!',
  true
where not exists (
  select 1 from public.advertisements
  where title = 'Đồng hành an toàn cùng KTXGo học kỳ mới'
);
