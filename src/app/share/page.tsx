"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Bike, Clock, MapPin, Navigation, PhoneCall, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { HOTSPOTS_SEED } from "@/lib/constants/hotspots";
import { calculateHaversineDistanceMeters } from "@/lib/utils/gps";
import { formatShortDateTime, getMatchStatusMeta } from "@/lib/utils/format";
import { LiveTripMap, type LiveCoord } from "@/components/LiveTripMap";
import { Card } from "@/components/ui/card";

interface SharedTripInfo {
  conversationId?: string;
  match_status: string;
  driverName: string;
  university: string;
  vehicleDesc: string | null;
  licensePlate: string | null;
  pickupName: string;
  pickupLat: number;
  pickupLng: number;
  dropoffName: string;
  dropoffLat: number;
  dropoffLng: number;
  departureTime: string;
  driverCheckinAt: string | null;
  passengerCheckinAt: string | null;
  driverLoc: LiveCoord | null;
  passengerLoc: LiveCoord | null;
}

function findFallbackHotspotCoords(name: string, fallback: { lat: number; lng: number }) {
  const hit = HOTSPOTS_SEED.find((h) => h.name === name);
  return hit ? { lat: hit.lat, lng: hit.lng } : fallback;
}

function ShareContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [info, setInfo] = useState<SharedTripInfo | null>(null);
  const [expired, setExpired] = useState(false);

  const loadSharedTrip = useCallback(async () => {
    if (!token) {
      setExpired(true);
      return;
    }

    const supabase = createClient();

    // Ưu tiên gọi RPC công khai (hỗ trợ người thân không cần đăng nhập KTXGo)
    const { data: rpcRows, error: rpcErr } = await supabase.rpc(
      "get_shared_trip_by_token",
      { p_token: token }
    );

    if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
      const row = rpcRows[0] as {
        conversation_id?: string;
        match_status: string;
        driver_name: string;
        university: string;
        vehicle_desc: string | null;
        license_plate: string | null;
        pickup_name: string;
        pickup_lat?: number;
        pickup_lng?: number;
        dropoff_name: string;
        dropoff_lat?: number;
        dropoff_lng?: number;
        departure_time: string;
        driver_checkin_at?: string | null;
        passenger_checkin_at?: string | null;
        driver_live_lat?: number | null;
        driver_live_lng?: number | null;
        driver_live_updated_at?: string | null;
        passenger_live_lat?: number | null;
        passenger_live_lng?: number | null;
        passenger_live_updated_at?: string | null;
      };

      const pFallback = findFallbackHotspotCoords(row.pickup_name, { lat: 10.8781, lng: 106.8065 });
      const dFallback = findFallbackHotspotCoords(row.dropoff_name, { lat: 10.8731, lng: 106.802 });

      setInfo((prev) => ({
        conversationId: row.conversation_id,
        match_status: row.match_status,
        driverName: row.driver_name,
        university: row.university,
        vehicleDesc: row.vehicle_desc,
        licensePlate: row.license_plate,
        pickupName: row.pickup_name,
        pickupLat: row.pickup_lat ?? pFallback.lat,
        pickupLng: row.pickup_lng ?? pFallback.lng,
        dropoffName: row.dropoff_name,
        dropoffLat: row.dropoff_lat ?? dFallback.lat,
        dropoffLng: row.dropoff_lng ?? dFallback.lng,
        departureTime: row.departure_time,
        driverCheckinAt: row.driver_checkin_at ?? null,
        passengerCheckinAt: row.passenger_checkin_at ?? null,
        driverLoc:
          row.driver_live_lat != null && row.driver_live_lng != null
            ? {
                lat: row.driver_live_lat,
                lng: row.driver_live_lng,
                updatedAt: row.driver_live_updated_at
                  ? new Date(row.driver_live_updated_at).getTime()
                  : Date.now(),
              }
            : prev?.driverLoc ?? null,
        passengerLoc:
          row.passenger_live_lat != null && row.passenger_live_lng != null
            ? {
                lat: row.passenger_live_lat,
                lng: row.passenger_live_lng,
                updatedAt: row.passenger_live_updated_at
                  ? new Date(row.passenger_live_updated_at).getTime()
                  : Date.now(),
              }
            : prev?.passengerLoc ?? null,
      }));
      return;
    }

    const { data: conv } = await supabase
      .from("conversations")
      .select(
        `
        id, match_status, share_token_expires_at, driver_checkin_at, passenger_checkin_at,
        driver:profiles!conversations_driver_id_fkey(full_name, university, vehicle_desc, license_plate),
        pickup:hotspots!conversations_pickup_hotspot_id_fkey(name, lat, lng),
        dropoff:hotspots!conversations_dropoff_hotspot_id_fkey(name, lat, lng),
        ride:rides!inner(departure_time)
      `
      )
      .eq("share_token", token)
      .maybeSingle();

    if (
      !conv ||
      !conv.share_token_expires_at ||
      new Date(conv.share_token_expires_at).getTime() < Date.now()
    ) {
      setExpired(true);
      return;
    }

    const driver = conv.driver as unknown as {
      full_name: string;
      university: string;
      vehicle_desc: string | null;
      license_plate: string | null;
    };
    const pickup = conv.pickup as unknown as { name: string; lat?: number; lng?: number };
    const dropoff = conv.dropoff as unknown as { name: string; lat?: number; lng?: number };
    const ride = conv.ride as unknown as { departure_time: string };

    setInfo((prev) => ({
      conversationId: conv.id,
      match_status: conv.match_status,
      driverName: driver.full_name,
      university: driver.university,
      vehicleDesc: driver.vehicle_desc,
      licensePlate: driver.license_plate,
      pickupName: pickup.name,
      pickupLat: pickup.lat ?? 10.8781,
      pickupLng: pickup.lng ?? 106.8065,
      dropoffName: dropoff.name,
      dropoffLat: dropoff.lat ?? 10.8731,
      dropoffLng: dropoff.lng ?? 106.802,
      departureTime: ride.departure_time,
      driverCheckinAt: conv.driver_checkin_at ?? null,
      passengerCheckinAt: conv.passenger_checkin_at ?? null,
      driverLoc: prev?.driverLoc ?? null,
      passengerLoc: prev?.passengerLoc ?? null,
    }));
  }, [token]);

  useEffect(() => {
    void loadSharedTrip();
    if (!token) return;

    const timer = window.setInterval(() => {
      void loadSharedTrip();
    }, 6000);

    const supabase = createClient();
    const ch = supabase
      .channel(`share-trip-${token}`)
      .on("broadcast", { event: "loc-update" }, ({ payload }) => {
        if (!payload || payload.lat == null || payload.lng == null) return;
        const coord: LiveCoord = {
          lat: Number(payload.lat),
          lng: Number(payload.lng),
          updatedAt: Number(payload.updatedAt) || Date.now(),
        };
        setInfo((prev) => {
          if (!prev) return prev;
          if (payload.role === "DRIVER") {
            return { ...prev, driverLoc: coord };
          }
          if (payload.role === "PASSENGER") {
            return { ...prev, passengerLoc: coord };
          }
          return prev;
        });
      })
      .subscribe();

    return () => {
      window.clearInterval(timer);
      supabase.removeChannel(ch);
    };
  }, [token, loadSharedTrip]);

  if (expired) {
    return (
      <main className="mx-auto min-h-screen max-w-2xl px-4 py-6 space-y-4">
        <header className="rounded-xl bg-[#1264A3] p-5 text-white space-y-1">
          <h1 className="text-2xl font-bold">KTXGo Chia sẻ hành trình</h1>
          <p className="text-xs font-normal text-white/90">
            Liên kết theo dõi an toàn dành cho người thân và bạn cùng phòng KTX.
          </p>
        </header>
        <Card className="space-y-2">
          <p className="text-lg font-bold text-[#0f172a]">
            Liên kết không tồn tại hoặc đã hết hạn
          </p>
          <p className="text-xs font-normal text-[#475569]">
            Vì lý do bảo vệ dữ liệu cá nhân (NĐ 13/2023), link chia sẻ hành trình tự động hết hiệu lực sau khi chuyến đi kết thúc 2 giờ.
          </p>
        </Card>
      </main>
    );
  }

  if (!info) {
    return (
      <main className="mx-auto min-h-screen max-w-md px-4 py-6">
        <Card>
          <p className="text-sm font-bold text-[#0f172a]">
            Đang tải bản đồ hành trình trực tiếp...
          </p>
        </Card>
      </main>
    );
  }

  const isOnTrip = Boolean(info.driverCheckinAt && info.passengerCheckinAt);
  const activeCoord = info.driverLoc || info.passengerLoc;
  const remainingMeters = activeCoord
    ? Math.round(
        calculateHaversineDistanceMeters(
          activeCoord.lat,
          activeCoord.lng,
          isOnTrip ? info.dropoffLat : info.pickupLat,
          isOnTrip ? info.dropoffLng : info.pickupLng
        )
      )
    : null;
  const etaMinutes =
    remainingMeters !== null ? Math.max(1, Math.round(((remainingMeters / 1000) / 25) * 60)) : null;

  let liveHeadline = "Chủ xe & bạn đi nhờ đang chuẩn bị xuất phát";
  if (info.match_status === "COMPLETED") {
    liveHeadline = `Đã hoàn thành chuyến đi tới ${info.dropoffName}`;
  } else if (isOnTrip) {
    liveHeadline = `Đang di chuyển tới ${info.dropoffName}`;
  } else if (info.driverLoc || info.passengerLoc) {
    liveHeadline = `Đang tiến tới điểm đón: ${info.pickupName}`;
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-4 py-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại KTXGo
        </Link>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
          THEO DÕI TRỰC TIẾP
        </span>
      </div>

      {/* Grab / Be style Live Status Banner */}
      <div className="rounded-2xl bg-[#1264A3] p-4 text-white shadow-sm space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-white/85">
            <Navigation className="h-3.5 w-3.5" />
            {getMatchStatusMeta(info.match_status).label}
          </p>
          {etaMinutes !== null && info.match_status !== "COMPLETED" && (
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold">
              Còn {remainingMeters! >= 1000 ? `${(remainingMeters! / 1000).toFixed(2)} km` : `${remainingMeters} m`} (~{etaMinutes} phút)
            </span>
          )}
        </div>
        <h1 className="text-base font-bold sm:text-lg">{liveHeadline}</h1>
        <p className="text-[11.5px] text-white/85">
          {info.driverLoc || info.passengerLoc
            ? "Vị trí GPS đang được cập nhật theo thời gian thực trên bản đồ bên dưới."
            : "Đang chờ Chủ xe hoặc Bạn đi nhờ bật chia sẻ GPS trực tiếp trong Box Chat."}
        </p>
      </div>

      {/* Real-time Map */}
      <LiveTripMap
        pickup={{ name: info.pickupName, lat: info.pickupLat, lng: info.pickupLng }}
        dropoff={{ name: info.dropoffName, lat: info.dropoffLat, lng: info.dropoffLng }}
        driverLoc={info.driverLoc}
        passengerLoc={info.passengerLoc}
        isOnTrip={isOnTrip}
        heightClass="h-72 sm:h-80"
      />

      {/* Grab-style Driver & Route Bottom Card */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E8F3FC] text-[#1264A3] font-bold">
              {info.driverName.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <p className="text-base font-bold text-[#0f172a]">{info.driverName}</p>
              <p className="text-xs text-[#475569]">{info.university}</p>
            </div>
          </div>

          <div className="text-right">
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#E8F3FC] px-2.5 py-1 text-xs font-bold text-[#1264A3]">
              <Bike className="h-3.5 w-3.5" />
              {info.licensePlate || "Chưa rõ biển số"}
            </span>
            <p className="mt-1 text-[11px] font-medium text-[#60758A]">
              {info.vehicleDesc || "Xe máy"}
            </p>
          </div>
        </div>

        {/* 2-point Grab Route Timeline */}
        <div className="space-y-2.5 rounded-xl bg-[#F8FAFC] p-3.5 border border-[#E2EAF2]">
          <div className="flex items-start gap-2.5">
            <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase text-[#60758A]">Điểm đón</p>
              <p className="text-sm font-bold text-[#0f172a]">{info.pickupName}</p>
            </div>
          </div>
          <div className="ml-1 h-3 border-l-2 border-dashed border-slate-300" />
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase text-[#60758A]">Điểm đến</p>
              <p className="text-sm font-bold text-[#0f172a]">{info.dropoffName}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 pt-1 text-xs text-[#475569]">
            <Clock className="h-3.5 w-3.5 text-[#1264A3]" />
            <span>Giờ khởi hành dự kiến: <strong>{formatShortDateTime(info.departureTime)}</strong></span>
          </div>
        </div>

        {/* SOS & Safety */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50/70 p-3 text-xs text-[#0f172a] border border-emerald-200/70">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
            <ShieldCheck className="h-4 w-4" />
            An toàn nội khu ĐHQG-HCM
          </span>
          <div className="flex items-center gap-2">
            <a
              href="tel:02837242160"
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-bold text-[#1264A3] ring-1 ring-slate-200 hover:bg-slate-50"
            >
              <PhoneCall className="h-3 w-3" />
              An ninh ĐHQG
            </a>
            <a
              href="tel:113"
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 font-bold text-white hover:bg-rose-700"
            >
              <PhoneCall className="h-3 w-3" />
              113
            </a>
          </div>
        </div>
      </Card>
    </main>
  );
}

export default function ShareTripPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto min-h-screen max-w-md px-4 py-6">
          <Card>
            <p className="text-sm font-bold text-[#0f172a]">Đang tải...</p>
          </Card>
        </main>
      }
    >
      <ShareContent />
    </Suspense>
  );
}
