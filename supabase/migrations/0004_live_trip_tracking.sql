-- Live Trip Tracking (Grab / Be style) for KTXGo
-- Adds live GPS coordinates for driver & passenger on conversations and upgrades get_shared_trip_by_token

alter table public.conversations add column if not exists driver_live_lat double precision;
alter table public.conversations add column if not exists driver_live_lng double precision;
alter table public.conversations add column if not exists driver_live_updated_at timestamptz;
alter table public.conversations add column if not exists passenger_live_lat double precision;
alter table public.conversations add column if not exists passenger_live_lng double precision;
alter table public.conversations add column if not exists passenger_live_updated_at timestamptz;

create or replace function public.update_trip_live_location(
  p_conversation_id uuid,
  p_lat double precision,
  p_lng double precision
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conv public.conversations%rowtype;
begin
  if v_uid is null then
    raise exception 'Chưa đăng nhập';
  end if;

  select * into v_conv
  from public.conversations
  where id = p_conversation_id;

  if not found then
    return;
  end if;

  if v_uid = v_conv.driver_id then
    update public.conversations
    set driver_live_lat = p_lat,
        driver_live_lng = p_lng,
        driver_live_updated_at = now()
    where id = p_conversation_id;
  elsif v_uid = v_conv.passenger_id then
    update public.conversations
    set passenger_live_lat = p_lat,
        passenger_live_lng = p_lng,
        passenger_live_updated_at = now()
    where id = p_conversation_id;
  end if;
end;
$$;

grant execute on function public.update_trip_live_location(uuid, double precision, double precision) to authenticated;

drop function if exists public.get_shared_trip_by_token(uuid);

create or replace function public.get_shared_trip_by_token(p_token uuid)
returns table (
  conversation_id uuid,
  match_status text,
  driver_name text,
  university text,
  vehicle_desc text,
  license_plate text,
  pickup_name text,
  pickup_lat double precision,
  pickup_lng double precision,
  dropoff_name text,
  dropoff_lat double precision,
  dropoff_lng double precision,
  departure_time timestamptz,
  driver_checkin_at timestamptz,
  passenger_checkin_at timestamptz,
  driver_live_lat double precision,
  driver_live_lng double precision,
  driver_live_updated_at timestamptz,
  passenger_live_lat double precision,
  passenger_live_lng double precision,
  passenger_live_updated_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    c.id as conversation_id,
    c.match_status,
    p.full_name as driver_name,
    p.university,
    p.vehicle_desc,
    p.license_plate,
    h_pick.name as pickup_name,
    h_pick.lat as pickup_lat,
    h_pick.lng as pickup_lng,
    h_drop.name as dropoff_name,
    h_drop.lat as dropoff_lat,
    h_drop.lng as dropoff_lng,
    r.departure_time,
    c.driver_checkin_at,
    c.passenger_checkin_at,
    c.driver_live_lat,
    c.driver_live_lng,
    c.driver_live_updated_at,
    c.passenger_live_lat,
    c.passenger_live_lng,
    c.passenger_live_updated_at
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
