-- Migration 0002: Quyền đọc thống kê tổng quan & duyệt xử lý sự cố cho Cán bộ quản lý (ADMIN)
-- Chạy file này trong Supabase SQL Editor để kích hoạt đầy đủ thống kê & xử lý trên trang /admin

-- 1. Cho phép ADMIN xem toàn bộ tin đăng (rides) ở mọi trạng thái
drop policy if exists "Admin can read all rides" on public.rides;
create policy "Admin can read all rides"
  on public.rides for select to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'ADMIN'
    )
  );

-- 2. Cho phép ADMIN xem toàn bộ lượt đi chung (conversations) để thống kê thành công / thất bại
drop policy if exists "Admin can read all conversations" on public.conversations;
create policy "Admin can read all conversations"
  on public.conversations for select to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'ADMIN'
    )
  );

-- 3. Cho phép ADMIN duyệt & cập nhật kết luận xử lý trên bảng incident_reports
drop policy if exists "Admin can update incident reports" on public.incident_reports;
create policy "Admin can update incident reports"
  on public.incident_reports for update to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'ADMIN'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'ADMIN'
    )
  );

-- 4. Cho phép ADMIN khóa/gỡ khóa tài khoản vi phạm trên bảng profiles
drop policy if exists "Admin can update any profile" on public.profiles;
create policy "Admin can update any profile"
  on public.profiles for update to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'ADMIN'
    )
  );

-- 5. Đảm bảo các cột lưu ảnh giấy tờ xác thực (Thẻ SV, CCCD, GPLX, Cà vẹt xe) tồn tại
alter table public.profiles add column if not exists student_card_url text;
alter table public.profiles add column if not exists vehicle_doc_url text;

-- 6. Hàm cho phép sinh viên tự xóa vĩnh viễn tài khoản của chính mình
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Chưa đăng nhập.';
  end if;

  update public.rides
    set status = 'CANCELLED'
    where driver_id = v_uid and status = 'OPEN';

  delete from public.profiles where id = v_uid;
  delete from auth.users where id = v_uid;
end;
$$;

grant execute on function public.delete_own_account() to authenticated;
