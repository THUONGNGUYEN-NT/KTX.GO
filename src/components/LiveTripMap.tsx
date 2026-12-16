"use client";

import { useEffect, useRef, useState } from "react";
import { Compass, Navigation } from "lucide-react";

export interface LiveCoord {
  lat: number;
  lng: number;
  updatedAt?: number;
}

interface LiveTripMapProps {
  pickup: { name: string; lat: number; lng: number };
  dropoff: { name: string; lat: number; lng: number };
  driverLoc?: LiveCoord | null;
  passengerLoc?: LiveCoord | null;
  isOnTrip?: boolean;
  heightClass?: string;
}

interface LeafletLike {
  map: (el: HTMLElement, opts?: Record<string, unknown>) => LeafletMapLike;
  tileLayer: (url: string, opts?: Record<string, unknown>) => { addTo: (m: LeafletMapLike) => void };
  divIcon: (opts: Record<string, unknown>) => unknown;
  marker: (latlng: [number, number], opts?: Record<string, unknown>) => LeafletMarkerLike;
  polyline: (latlngs: Array<[number, number]>, opts?: Record<string, unknown>) => LeafletLayerLike;
  latLngBounds: (latlngs: Array<[number, number]>) => { pad: (v: number) => unknown };
}

interface LeafletLayerLike {
  addTo: (m: LeafletMapLike) => this;
  remove: () => void;
}

interface LeafletMarkerLike extends LeafletLayerLike {
  bindTooltip: (html: string, opts?: Record<string, unknown>) => LeafletMarkerLike;
  setLatLng: (latlng: [number, number]) => void;
}

interface LeafletMapLike {
  setView: (latlng: [number, number], zoom: number) => void;
  fitBounds: (bounds: unknown, opts?: Record<string, unknown>) => void;
  remove: () => void;
}

declare global {
  interface Window {
    L?: LeafletLike;
    __ktxLeafletPromise?: Promise<LeafletLike>;
  }
}

function loadLeaflet(): Promise<LeafletLike> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("SSR"));
  }
  if (window.L) return Promise.resolve(window.L);
  if (window.__ktxLeafletPromise) return window.__ktxLeafletPromise;

  window.__ktxLeafletPromise = new Promise<LeafletLike>((resolve, reject) => {
    const cssId = "ktxgo-leaflet-css";
    if (!document.getElementById(cssId)) {
      const link = document.createElement("link");
      link.id = cssId;
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(link);
    }

    const existingScript = document.getElementById("ktxgo-leaflet-js") as HTMLScriptElement | null;
    if (existingScript && window.L) {
      resolve(window.L);
      return;
    }

    const script = document.createElement("script");
    script.id = "ktxgo-leaflet-js";
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.async = true;
    script.onload = () => {
      if (window.L) resolve(window.L);
      else reject(new Error("Leaflet failed to initialize"));
    };
    script.onerror = () => reject(new Error("Cannot load Leaflet CDN"));
    document.head.appendChild(script);
  });

  return window.__ktxLeafletPromise;
}

export function LiveTripMap({
  pickup,
  dropoff,
  driverLoc,
  passengerLoc,
  isOnTrip = false,
  heightClass = "h-64 sm:h-72",
}: LiveTripMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMapLike | null>(null);
  const layersRef = useRef<LeafletLayerLike[]>([]);
  const hasFittedRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);

  const fitAllPoints = () => {
    const L = window.L;
    const map = mapRef.current;
    if (!L || !map) return;
    const pts: Array<[number, number]> = [
      [pickup.lat, pickup.lng],
      [dropoff.lat, dropoff.lng],
    ];
    if (driverLoc) pts.push([driverLoc.lat, driverLoc.lng]);
    if (passengerLoc) pts.push([passengerLoc.lat, passengerLoc.lng]);
    map.fitBounds(L.latLngBounds(pts).pad(0.22), { animate: true, maxZoom: 16 });
  };

  useEffect(() => {
    let cancelled = false;
    loadLeaflet()
      .then((L) => {
        if (cancelled || !containerRef.current || mapRef.current) return;
        const map = L.map(containerRef.current, {
          zoomControl: true,
          attributionControl: false,
        });
        map.setView([pickup.lat, pickup.lng], 15);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
        }).addTo(map);
        mapRef.current = map;
        setMapReady(true);
      })
      .catch(() => {
        if (!cancelled) setMapError(true);
      });

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      hasFittedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const L = window.L;
    const map = mapRef.current;
    if (!mapReady || !L || !map) return;

    for (const layer of layersRef.current) {
      layer.remove();
    }
    layersRef.current = [];

    // 1. Tuyến đường dự kiến Điểm đón -> Điểm trả
    const plannedLine = L.polyline(
      [
        [pickup.lat, pickup.lng],
        [dropoff.lat, dropoff.lng],
      ],
      {
        color: "#008F78",
        weight: 4,
        opacity: 0.75,
        dashArray: "7 7",
      }
    ).addTo(map);
    layersRef.current.push(plannedLine);

    // 2. Đường nối từ Chủ xe tới mục tiêu hiện tại (Điểm đón hoặc Điểm trả)
    if (driverLoc) {
      const target: [number, number] = isOnTrip
        ? [dropoff.lat, dropoff.lng]
        : [pickup.lat, pickup.lng];
      const activeLine = L.polyline(
        [[driverLoc.lat, driverLoc.lng], target],
        {
          color: "#1264A3",
          weight: 4,
          opacity: 0.9,
        }
      ).addTo(map);
      layersRef.current.push(activeLine);
    }

    // 3. Pin Điểm đón (Xanh lá)
    const pickupIcon = L.divIcon({
      className: "",
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:#10b981;color:#fff;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.3);font-size:11px;font-weight:800;">Đ</div>`,
    });
    const pickupMarker = L.marker([pickup.lat, pickup.lng], { icon: pickupIcon })
      .addTo(map)
      .bindTooltip(`Điểm đón: ${pickup.name}`, { direction: "top" });
    layersRef.current.push(pickupMarker);

    // 4. Pin Điểm trả (Đỏ/Cam)
    const dropoffIcon = L.divIcon({
      className: "",
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:#ef4444;color:#fff;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.3);font-size:11px;font-weight:800;">T</div>`,
    });
    const dropoffMarker = L.marker([dropoff.lat, dropoff.lng], { icon: dropoffIcon })
      .addTo(map)
      .bindTooltip(`Điểm đến: ${dropoff.name}`, { direction: "top" });
    layersRef.current.push(dropoffMarker);

    // 5. Marker Chủ xe realtime (Grab/Be scooter badge)
    if (driverLoc) {
      const driverIcon = L.divIcon({
        className: "",
        iconSize: [38, 38],
        iconAnchor: [19, 19],
        html: `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:38px;height:38px;">
          <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(18,100,163,0.28);"></span>
          <div style="position:relative;display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:#1264A3;color:#fff;border:2.5px solid #fff;box-shadow:0 3px 10px rgba(18,100,163,0.45);font-size:14px;">🏍️</div>
        </div>`,
      });
      const driverMarker = L.marker([driverLoc.lat, driverLoc.lng], { icon: driverIcon })
        .addTo(map)
        .bindTooltip("Vị trí Chủ xe (Trực tiếp)", { direction: "top" });
      layersRef.current.push(driverMarker);
    }

    // 6. Marker Bạn đi nhờ realtime
    if (passengerLoc) {
      const passengerIcon = L.divIcon({
        className: "",
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        html: `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:36px;height:36px;">
          <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(124,58,237,0.25);"></span>
          <div style="position:relative;display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:#7c3aed;color:#fff;border:2.5px solid #fff;box-shadow:0 3px 10px rgba(124,58,237,0.4);font-size:13px;">🙋</div>
        </div>`,
      });
      const passengerMarker = L.marker([passengerLoc.lat, passengerLoc.lng], { icon: passengerIcon })
        .addTo(map)
        .bindTooltip("Vị trí Bạn đi nhờ (Trực tiếp)", { direction: "top" });
      layersRef.current.push(passengerMarker);
    }

    if (!hasFittedRef.current) {
      fitAllPoints();
      hasFittedRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, pickup.lat, pickup.lng, dropoff.lat, dropoff.lng, driverLoc, passengerLoc, isOnTrip]);

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl border border-[#DCE5EE] bg-[#EAF2F8] ${heightClass}`}>
      <div ref={containerRef} className="h-full w-full z-0" />

      {!mapReady && !mapError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#EAF2F8] text-xs font-semibold text-[#475569]">
          <Navigation className="h-5 w-5 animate-pulse text-[#1264A3]" />
          <span>Đang tải bản đồ hành trình trực tiếp...</span>
        </div>
      )}

      {mapError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[#EAF2F8] p-4 text-center text-xs text-[#475569]">
          <p className="font-bold text-[#182B43]">Không tải được bản đồ nền OpenStreetMap</p>
          <p>Thông số khoảng cách GPS trực tiếp vẫn đang cập nhật bên dưới.</p>
        </div>
      )}

      {/* Legend + Fit bounds button */}
      {mapReady && (
        <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-[400] flex items-start justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl bg-white/92 px-2.5 py-1.5 text-[11px] font-semibold text-[#182B43] shadow-sm backdrop-blur-xs">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Đón
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Trả
            </span>
            {driverLoc && (
              <span className="inline-flex items-center gap-1 text-[#1264A3]">
                <span>🏍️</span> Chủ xe
              </span>
            )}
            {passengerLoc && (
              <span className="inline-flex items-center gap-1 text-violet-700">
                <span>🙋</span> Đi nhờ
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={fitAllPoints}
            className="pointer-events-auto inline-flex items-center gap-1 rounded-xl bg-white/95 px-2.5 py-1.5 text-[11px] font-bold text-[#182B43] shadow-sm transition hover:bg-white"
            title="Thu gọn toàn bộ lộ trình"
          >
            <Compass className="h-3.5 w-3.5 text-[#1264A3]" />
            Toàn tuyến
          </button>
        </div>
      )}
    </div>
  );
}
