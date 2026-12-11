-- KTXGo Real-time Call System (Voice + Video 1:1, Atomic Reservation, Multi-Device Sync, Call History)
-- Migration 0002: Safe additive migration (does not drop or alter existing data)

-- 1. USER_DEVICES: Quản lý thiết bị / phiên đăng nhập theo tài khoản
create table if not exists public.user_devices (
  device_id text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null default 'web',
  user_agent text,
  is_online boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_user_devices_user_online on public.user_devices (user_id, is_online, last_seen_at desc);

-- 2. CALLS: Trạng thái tập trung & lịch sử cuộc gọi 1:1
create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  caller_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  call_type text not null check (call_type in ('audio', 'video')),
  call_status text not null check (
    call_status in (
      'initiating',
      'ringing',
      'accepted',
      'connecting',
      'connected',
      'rejected',
      'busy',
      'missed',
      'cancelled',
      'failed',
      'ended'
    )
  ),
  caller_device_id text,
  accepted_device_id text,
  ended_by uuid references public.profiles(id),
  ended_reason text,
  created_at timestamptz not null default now(),
  ringing_at timestamptz,
  accepted_at timestamptz,
  connected_at timestamptz,
  ended_at timestamptz,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  constraint chk_calls_distinct_users check (caller_id <> receiver_id)
);

create index if not exists idx_calls_receiver_status on public.calls (receiver_id, call_status, created_at desc);
create index if not exists idx_calls_caller_status on public.calls (caller_id, call_status, created_at desc);
create index if not exists idx_calls_conversation on public.calls (conversation_id, created_at desc);

-- 3. CALL_DEVICE_SESSIONS: Theo dõi từng thiết bị nhận chuông / chấp nhận cho 1 call_id
create table if not exists public.call_device_sessions (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.calls(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null,
  device_status text not null check (
    device_status in ('ringing', 'accepted', 'answered_elsewhere', 'rejected', 'missed', 'disconnected')
  ),
  accepted_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (call_id, device_id)
);

create index if not exists idx_call_device_sessions_call on public.call_device_sessions (call_id, user_id);

-- RLS Policies
alter table public.user_devices enable row level security;
alter table public.calls enable row level security;
alter table public.call_device_sessions enable row level security;

drop policy if exists "Users manage own devices" on public.user_devices;
create policy "Users manage own devices"
  on public.user_devices for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Call participants can read own calls" on public.calls;
create policy "Call participants can read own calls"
  on public.calls for select to authenticated
  using (
    caller_id = auth.uid()
    or receiver_id = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'ADMIN')
  );

drop policy if exists "Users can read own call device sessions" on public.call_device_sessions;
create policy "Users can read own call device sessions"
  on public.call_device_sessions for select to authenticated
  using (user_id = auth.uid());

grant select, insert, update, delete on public.user_devices to authenticated;
grant select on public.calls to authenticated;
grant select on public.call_device_sessions to authenticated;

-- Bật Realtime cho bảng calls để đồng bộ đa thiết bị & thông báo cuộc gọi đến
do $$
begin
  alter publication supabase_realtime add table public.calls;
exception
  when duplicate_object then null;
  when others then null;
end $$;

-- 4. RPC: Đăng ký / cập nhật thiết bị đang online (tối đa 2 thiết bị / tài khoản, chỉ online 1 thiết bị tại 1 thời điểm)
create or replace function public.register_user_device(
  p_device_id text,
  p_platform text default 'web',
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_id text := trim(coalesce(p_device_id, ''));
  v_exists boolean := false;
  v_count integer := 0;
begin
  if v_uid is null or v_clean_id = '' then
    return;
  end if;

  select exists(
    select 1 from public.user_devices where device_id = v_clean_id and user_id = v_uid
  ) into v_exists;

  if not v_exists then
    select count(*) into v_count from public.user_devices where user_id = v_uid;
    if v_count >= 2 then
      -- Giữ tối đa 2 thiết bị: xóa thiết bị cũ nhất trước khi thêm thiết bị mới
      delete from public.user_devices
       where device_id in (
         select device_id
           from public.user_devices
          where user_id = v_uid
          order by last_seen_at asc
          limit (v_count - 1)
       );
    end if;
  end if;

  -- Chỉ cho phép online trên 1 thiết bị tại một thời điểm
  update public.user_devices
     set is_online = false
   where user_id = v_uid
     and device_id <> v_clean_id
     and is_online = true;

  insert into public.user_devices (device_id, user_id, platform, user_agent, is_online, last_seen_at)
  values (v_clean_id, v_uid, coalesce(nullif(trim(p_platform), ''), 'web'), p_user_agent, true, now())
  on conflict (device_id) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        user_agent = excluded.user_agent,
        is_online = true,
        last_seen_at = now();
end;
$$;

create or replace function public.unregister_user_device(p_device_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or coalesce(trim(p_device_id), '') = '' then
    return;
  end if;

  update public.user_devices
     set is_online = false,
         last_seen_at = now()
   where device_id = trim(p_device_id)
     and user_id = v_uid;
end;
$$;

-- 5. RPC: Khởi tạo cuộc gọi với Atomic Reservation (chống race condition khi nhiều người gọi cùng lúc)
create or replace function public.initiate_call(
  p_conversation_id uuid,
  p_call_type text,
  p_device_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv record;
  v_receiver_id uuid;
  v_lock_a uuid;
  v_lock_b uuid;
  v_recent_count integer := 0;
  v_busy_call_id uuid;
  v_call_id uuid;
  v_now timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'status', 'unauthorized', 'message', 'Bạn cần đăng nhập.');
  end if;

  if p_call_type not in ('audio', 'video') then
    return jsonb_build_object('ok', false, 'status', 'invalid', 'message', 'Loại cuộc gọi không hợp lệ.');
  end if;

  select c.id, c.driver_id, c.passenger_id, c.match_status, r.departure_time
    into v_conv
    from public.conversations c
    join public.rides r on r.id = c.ride_id
   where c.id = p_conversation_id;

  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'message', 'Không tìm thấy cuộc hội thoại.');
  end if;

  if v_uid <> v_conv.driver_id and v_uid <> v_conv.passenger_id then
    return jsonb_build_object('ok', false, 'status', 'forbidden', 'message', 'Bạn không có quyền gọi trong cuộc hội thoại này.');
  end if;

  if v_conv.match_status in ('CANCELLED', 'NO_SHOW', 'EXPIRED')
     or (v_now - v_conv.departure_time) > interval '2 hours' then
    return jsonb_build_object('ok', false, 'status', 'closed', 'message', 'Cuộc hội thoại đã đóng (quá 2 giờ sau giờ khởi hành hoặc chuyến đã hủy/hết hạn).');
  end if;

  v_receiver_id := case when v_uid = v_conv.driver_id then v_conv.passenger_id else v_conv.driver_id end;

  -- Chống spam cuộc gọi (tối đa 6 lần / 60 giây)
  select count(*) into v_recent_count
    from public.calls
   where caller_id = v_uid
     and created_at > v_now - interval '60 seconds';
  if v_recent_count >= 6 then
    return jsonb_build_object('ok', false, 'status', 'rate_limited', 'message', 'Bạn thao tác gọi quá nhanh. Vui lòng thử lại sau ít giây.');
  end if;

  -- Khóa giao dịch theo thứ tự UUID để tuyệt đối không deadlock & không race condition
  if v_uid::text < v_receiver_id::text then
    v_lock_a := v_uid;
    v_lock_b := v_receiver_id;
  else
    v_lock_a := v_receiver_id;
    v_lock_b := v_uid;
  end if;
  perform pg_advisory_xact_lock(hashtext(v_lock_a::text));
  perform pg_advisory_xact_lock(hashtext(v_lock_b::text));

  -- Dọn các cuộc gọi ma bị treo quá 60s ở trạng thái chuông / đang kết nối
  update public.calls
     set call_status = 'missed',
         ended_at = v_now,
         ended_reason = 'timeout_cleanup'
   where call_status in ('initiating', 'ringing')
     and created_at < v_now - interval '60 seconds'
     and (caller_id in (v_uid, v_receiver_id) or receiver_id in (v_uid, v_receiver_id));

  update public.calls
     set call_status = 'failed',
         ended_at = v_now,
         ended_reason = 'stale_connecting_cleanup'
   where call_status in ('accepted', 'connecting')
     and coalesce(accepted_at, created_at) < v_now - interval '90 seconds'
     and (caller_id in (v_uid, v_receiver_id) or receiver_id in (v_uid, v_receiver_id));

  -- Kiểm tra người gọi hoặc người nhận có đang trong cuộc gọi khác không
  select id into v_busy_call_id
    from public.calls
   where call_status in ('initiating', 'ringing', 'accepted', 'connecting', 'connected')
     and (caller_id = v_receiver_id or receiver_id = v_receiver_id or caller_id = v_uid or receiver_id = v_uid)
   limit 1;

  if v_busy_call_id is not null then
    insert into public.calls (
      conversation_id, caller_id, receiver_id, call_type, call_status,
      caller_device_id, ended_by, ended_reason, created_at, ended_at
    ) values (
      p_conversation_id, v_uid, v_receiver_id, p_call_type, 'busy',
      p_device_id, v_receiver_id, 'receiver_busy', v_now, v_now
    )
    returning id into v_call_id;

    return jsonb_build_object(
      'ok', false,
      'status', 'busy',
      'call_id', v_call_id,
      'message', 'Người nhận đang bận trong một cuộc gọi khác.'
    );
  end if;

  -- Tạo cuộc gọi hợp lệ ở trạng thái ringing
  insert into public.calls (
    conversation_id, caller_id, receiver_id, call_type, call_status,
    caller_device_id, created_at, ringing_at
  ) values (
    p_conversation_id, v_uid, v_receiver_id, p_call_type, 'ringing',
    p_device_id, v_now, v_now
  )
  returning id into v_call_id;

  -- Ghi nhận phiên đổ chuông cho các thiết bị đang online của người nhận
  insert into public.call_device_sessions (call_id, user_id, device_id, device_status)
  select v_call_id, v_receiver_id, d.device_id, 'ringing'
    from public.user_devices d
   where d.user_id = v_receiver_id
     and d.is_online = true
     and d.last_seen_at > v_now - interval '24 hours'
  on conflict (call_id, device_id) do nothing;

  return jsonb_build_object(
    'ok', true,
    'status', 'ringing',
    'call_id', v_call_id,
    'conversation_id', p_conversation_id,
    'caller_id', v_uid,
    'receiver_id', v_receiver_id,
    'call_type', p_call_type
  );
end;
$$;

-- 6. RPC: Chấp nhận cuộc gọi nguyên tử (chỉ thiết bị đầu tiên thành công)
create or replace function public.accept_call(
  p_call_id uuid,
  p_device_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_call record;
  v_now timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'status', 'unauthorized', 'message', 'Bạn cần đăng nhập.');
  end if;

  perform pg_advisory_xact_lock(hashtext(p_call_id::text));

  select * into v_call from public.calls where id = p_call_id;
  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'message', 'Cuộc gọi không tồn tại.');
  end if;

  if v_call.receiver_id <> v_uid then
    return jsonb_build_object('ok', false, 'status', 'forbidden', 'message', 'Bạn không phải người nhận cuộc gọi này.');
  end if;

  if v_call.call_status in ('accepted', 'connecting', 'connected') then
    if v_call.accepted_device_id = p_device_id then
      return jsonb_build_object('ok', true, 'status', v_call.call_status, 'call_id', v_call.id);
    end if;
    return jsonb_build_object(
      'ok', false,
      'status', 'answered_elsewhere',
      'message', 'Cuộc gọi đã được tiếp nhận trên một thiết bị khác.'
    );
  end if;

  if v_call.call_status <> 'ringing' then
    return jsonb_build_object(
      'ok', false,
      'status', v_call.call_status,
      'message', 'Cuộc gọi đã kết thúc hoặc không còn ở trạng thái đổ chuông.'
    );
  end if;

  update public.calls
     set call_status = 'accepted',
         accepted_at = v_now,
         accepted_device_id = trim(p_device_id)
   where id = p_call_id;

  insert into public.call_device_sessions (call_id, user_id, device_id, device_status, accepted_at, updated_at)
  values (p_call_id, v_uid, trim(p_device_id), 'accepted', v_now, v_now)
  on conflict (call_id, device_id) do update
    set device_status = 'accepted',
        accepted_at = v_now,
        updated_at = v_now;

  update public.call_device_sessions
     set device_status = 'answered_elsewhere',
         updated_at = v_now
   where call_id = p_call_id
     and user_id = v_uid
     and device_id <> trim(p_device_id);

  return jsonb_build_object(
    'ok', true,
    'status', 'accepted',
    'call_id', v_call.id,
    'conversation_id', v_call.conversation_id,
    'caller_id', v_call.caller_id,
    'receiver_id', v_call.receiver_id,
    'call_type', v_call.call_type,
    'accepted_device_id', trim(p_device_id)
  );
end;
$$;

-- 7. RPC: Chuyển trạng thái cuộc gọi tập trung (connecting, connected, rejected, cancelled, missed, failed, ended)
create or replace function public.transition_call_state(
  p_call_id uuid,
  p_next_status text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_call record;
  v_now timestamptz := now();
  v_duration integer := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Bạn cần đăng nhập.');
  end if;

  perform pg_advisory_xact_lock(hashtext(p_call_id::text));

  select * into v_call from public.calls where id = p_call_id;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Không tìm thấy cuộc gọi.');
  end if;

  if v_uid <> v_call.caller_id and v_uid <> v_call.receiver_id then
    return jsonb_build_object('ok', false, 'message', 'Không có quyền cập nhật cuộc gọi này.');
  end if;

  -- Nếu đã ở trạng thái kết thúc rồi thì trả về idempotent
  if v_call.call_status in ('rejected', 'busy', 'missed', 'cancelled', 'failed', 'ended') then
    return jsonb_build_object(
      'ok', true,
      'status', v_call.call_status,
      'duration_seconds', v_call.duration_seconds
    );
  end if;

  if p_next_status = 'connecting' then
    if v_call.call_status not in ('accepted', 'connecting') then
      return jsonb_build_object('ok', false, 'message', 'Chỉ chuyển sang connecting sau khi accepted.');
    end if;
    update public.calls set call_status = 'connecting' where id = p_call_id;
    return jsonb_build_object('ok', true, 'status', 'connecting');
  end if;

  if p_next_status = 'connected' then
    if v_call.call_status not in ('accepted', 'connecting', 'connected') then
      return jsonb_build_object('ok', false, 'message', 'Chỉ chuyển sang connected sau khi accepted/connecting.');
    end if;
    update public.calls
       set call_status = 'connected',
           connected_at = coalesce(connected_at, v_now)
     where id = p_call_id;
    return jsonb_build_object('ok', true, 'status', 'connected');
  end if;

  if p_next_status = 'rejected' then
    if v_uid <> v_call.receiver_id or v_call.call_status <> 'ringing' then
      return jsonb_build_object('ok', false, 'message', 'Chỉ người nhận mới có thể từ chối khi đang đổ chuông.');
    end if;
    update public.calls
       set call_status = 'rejected', ended_by = v_uid, ended_reason = coalesce(p_reason, 'rejected'), ended_at = v_now
     where id = p_call_id;
    return jsonb_build_object('ok', true, 'status', 'rejected', 'duration_seconds', 0);
  end if;

  if p_next_status = 'cancelled' then
    if v_uid <> v_call.caller_id or v_call.call_status not in ('initiating', 'ringing') then
      return jsonb_build_object('ok', false, 'message', 'Chỉ người gọi mới có thể hủy khi chưa nghe máy.');
    end if;
    update public.calls
       set call_status = 'cancelled', ended_by = v_uid, ended_reason = coalesce(p_reason, 'caller_cancelled'), ended_at = v_now
     where id = p_call_id;
    return jsonb_build_object('ok', true, 'status', 'cancelled', 'duration_seconds', 0);
  end if;

  if p_next_status = 'missed' then
    if v_call.call_status not in ('initiating', 'ringing') then
      return jsonb_build_object('ok', false, 'message', 'Không thể đánh dấu nhỡ khi đã kết nối.');
    end if;
    update public.calls
       set call_status = 'missed', ended_by = v_uid, ended_reason = coalesce(p_reason, 'no_answer'), ended_at = v_now
     where id = p_call_id;
    return jsonb_build_object('ok', true, 'status', 'missed', 'duration_seconds', 0);
  end if;

  if p_next_status in ('ended', 'failed') then
    if v_call.connected_at is not null then
      v_duration := greatest(0, floor(extract(epoch from (v_now - v_call.connected_at)))::integer);
    end if;
    update public.calls
       set call_status = p_next_status,
           ended_by = v_uid,
           ended_reason = coalesce(p_reason, p_next_status),
           ended_at = v_now,
           duration_seconds = v_duration
     where id = p_call_id;
    return jsonb_build_object('ok', true, 'status', p_next_status, 'duration_seconds', v_duration);
  end if;

  return jsonb_build_object('ok', false, 'message', 'Trạng thái chuyển đổi không hợp lệ.');
end;
$$;

-- 8. RPC: Đồng bộ cuộc gọi đang hoạt động khi mất mạng / kết nối lại / mở thiết bị khác
create or replace function public.sync_active_call_state()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_call record;
  v_now timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'call', null);
  end if;

  update public.calls
     set call_status = 'missed', ended_at = v_now, ended_reason = 'timeout_cleanup'
   where call_status in ('initiating', 'ringing')
     and created_at < v_now - interval '60 seconds'
     and (caller_id = v_uid or receiver_id = v_uid);

  select c.*,
         p_caller.full_name as caller_name,
         p_caller.avatar_url as caller_avatar,
         p_recv.full_name as receiver_name,
         p_recv.avatar_url as receiver_avatar
    into v_call
    from public.calls c
    join public.profiles p_caller on p_caller.id = c.caller_id
    join public.profiles p_recv on p_recv.id = c.receiver_id
   where c.call_status in ('ringing', 'accepted', 'connecting', 'connected')
     and (c.caller_id = v_uid or c.receiver_id = v_uid)
   order by c.created_at desc
   limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'call', null);
  end if;

  return jsonb_build_object('ok', true, 'call', row_to_json(v_call));
end;
$$;

grant execute on function public.register_user_device(text, text, text) to authenticated;
grant execute on function public.unregister_user_device(text) to authenticated;
grant execute on function public.initiate_call(uuid, text, text) to authenticated;
grant execute on function public.accept_call(uuid, text) to authenticated;
grant execute on function public.transition_call_state(uuid, text, text) to authenticated;
grant execute on function public.sync_active_call_state() to authenticated;
