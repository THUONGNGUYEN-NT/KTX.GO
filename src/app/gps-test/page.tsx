"use client";

import { useState } from "react";
import Link from "next/link";
import { HOTSPOTS_SEED } from "@/lib/constants/hotspots";
import {
  CHECKIN_MAX_RADIUS_METERS,
  calculateHaversineDistanceMeters,
} from "@/lib/utils/gps";
import { ArrowLeft, MapPin, RefreshCw } from "lucide-react";

interface GpsReading {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: string;
}

export default function GpsFieldTestPage() {
  const [reading, setReading] = useState<GpsReading | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const measureGps = () => {
    if (!navigator.geolocation) {
      setError("Thiết bị không hỗ trợ Geolocation.");
      return;
    }
    setLoading(true);
    setError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setReading({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
          timestamp: new Date(pos.timestamp).toLocaleTimeString("vi-VN"),
        });
        setLoading(false);
      },
      (err) => {
        setError(`Lỗi GPS (${err.code}): ${err.message}`);
        setLoading(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const hotspotsWithDistance = HOTSPOTS_SEED.map((h) => {
    const distance = reading
      ? Math.round(
          calculateHaversineDistanceMeters(reading.lat, reading.lng, h.lat, h.lng)
        )
      : null;
    return { ...h, distance };
  }).sort((a, b) => {
    if (a.distance === null || b.distance === null) return a.id - b.id;
    return a.distance - b.distance;
  });

  return (
    <main className="mx-auto max-w-4xl px-4 py-6">
      <Link
        href="/"
        className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Quay lại
      </Link>
      <h1 className="text-lg font-bold text-slate-900">
        Đo thực địa sai số GPS (Làng ĐHQG-HCM)
      </h1>
      <p className="mt-1 text-xs text-slate-500">
        Mở trang này bằng 4G tại cổng KTX Khu A, Khu B, Nhà VH SV, Khu Quân sự để kiểm tra sai số thực tế so với bán kính Check-in {CHECKIN_MAX_RADIUS_METERS}m.
      </p>

      <button
        type="button"
        onClick={measureGps}
        disabled={loading}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3 text-sm font-semibold text-white disabled:opacity-60"
      >
        <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        {loading ? "Đang lấy tọa độ GPS..." : "Đo tọa độ GPS hiện tại"}
      </button>

      {error && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {reading && (
        <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900">
          <p className="font-semibold">
            Tọa độ của bạn ({reading.timestamp}):
          </p>
          <p className="mt-1 font-mono">
            lat: {reading.lat.toFixed(6)}, lng: {reading.lng.toFixed(6)}
          </p>
          <p className="mt-0.5">
            Sai số thiết bị báo (accuracy): <strong>±{reading.accuracy}m</strong>
          </p>
        </div>
      )}

      <ul className="mt-4 space-y-2">
        {hotspotsWithDistance.map((h) => {
          const inRange =
            h.distance !== null && h.distance <= CHECKIN_MAX_RADIUS_METERS;
          return (
            <li
              key={h.id}
              className={`flex items-center justify-between rounded-xl border p-3 text-xs ${
                inRange
                  ? "border-emerald-300 bg-emerald-50"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div>
                <p className="font-semibold text-slate-900">{h.name}</p>
                <p className="text-slate-400">
                  {h.lat.toFixed(5)}, {h.lng.toFixed(5)}
                </p>
              </div>
              <div className="flex items-center gap-1 font-mono font-semibold">
                <MapPin className="h-3.5 w-3.5 text-teal-700" />
                {h.distance !== null ? (
                  <span className={inRange ? "text-emerald-700" : "text-slate-600"}>
                    {h.distance}m
                  </span>
                ) : (
                  <span className="text-slate-400">--</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
