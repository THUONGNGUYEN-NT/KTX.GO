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
