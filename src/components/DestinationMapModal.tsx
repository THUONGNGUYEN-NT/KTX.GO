"use client";

import { useState } from "react";
import {
  Compass,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  Map,
  MapPin,
  Navigation,
  Satellite,
  X,
} from "lucide-react";
import {
  getGoogleDirectionsUrl,
  getHotspotVisualInfo,
} from "@/lib/constants/hotspots";
import type { Hotspot } from "@/types/database";

interface DestinationMapModalProps {
  destination: Hotspot;
  origin?: Hotspot | null;
  onClose: () => void;
}

export function DestinationMapModal({
  destination,
  origin,
  onClose,
}: DestinationMapModalProps) {
  const info = getHotspotVisualInfo(destination);
  const hasPhoto = Boolean(info.imageUrl);
  const [viewMode, setViewMode] = useState<"SPLIT" | "MAP" | "SATELLITE">(
    hasPhoto ? "SPLIT" : "MAP"
  );
  const effectiveMode = !hasPhoto && viewMode === "SPLIT" ? "MAP" : viewMode;

  const directionsUrl =
    origin && origin.id !== destination.id
      ? getGoogleDirectionsUrl(origin, destination)
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#182B43]/55 p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl overflow-hidden rounded-[16px] border border-[#E2EAF2] bg-[#FFFFFF] shadow-[0_16px_40px_rgba(24,43,67,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F6] bg-[#F2F6FA] px-5 py-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-[8px] bg-[#DDF5EF] px-2.5 py-0.5 text-[11px] font-bold text-[#008F78]">
                <MapPin className="h-3.5 w-3.5" />
                {destination.zone_group || "Làng Đại học ĐHQG-HCM"}
              </span>
              <span className="text-[11px] font-medium text-[#60758A]">
                GPS: {info.verifiedLat.toFixed(5)}, {info.verifiedLng.toFixed(5)}
              </span>
            </div>
            <h3 className="text-[17px] font-bold leading-snug text-[#182B43] sm:text-[19px]">
              {destination.name}
            </h3>
            <p className="text-[12.5px] text-[#60758A]">{info.landmarkNote}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ bản đồ"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#DCE5EE] bg-[#FFFFFF] text-[#60758A] transition-colors hover:bg-[#E76F75]/10 hover:text-[#C8434A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F6] px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {hasPhoto && (
              <button
                type="button"
                onClick={() => setViewMode("SPLIT")}
                className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
                  effectiveMode === "SPLIT"
                    ? "bg-[#008F78] text-white"
                    : "bg-[#F2F6FA] text-[#60758A] hover:text-[#182B43]"
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Ảnh thực tế + Bản đồ
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode("MAP")}
              className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
                effectiveMode === "MAP"
                  ? "bg-[#008F78] text-white"
                  : "bg-[#F2F6FA] text-[#60758A] hover:text-[#182B43]"
              }`}
            >
              <Map className="h-3.5 w-3.5" />
              Bản đồ chi tiết
            </button>
            <button
              type="button"
              onClick={() => setViewMode("SATELLITE")}
              className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
                effectiveMode === "SATELLITE"
                  ? "bg-[#008F78] text-white"
                  : "bg-[#F2F6FA] text-[#60758A] hover:text-[#182B43]"
              }`}
            >
              <Satellite className="h-3.5 w-3.5" />
              Ảnh vệ tinh
            </button>
          </div>

          {origin && origin.id !== destination.id && (
            <span className="truncate text-[12px] font-medium text-[#60758A]">
              Từ: <strong className="text-[#182B43]">{origin.name}</strong>
            </span>
          )}
        </div>

        {/* Visual Content Area */}
        <div className="p-5">
          {effectiveMode === "SPLIT" && info.imageUrl ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              {/* Real Destination Photo */}
              <div className="overflow-hidden rounded-[14px] border border-[#E2EAF2] bg-[#F2F6FA] md:col-span-6">
                <div className="relative h-64 w-full sm:h-72">
                  <img
                    src={info.imageUrl}
                    alt={destination.name}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute bottom-2.5 left-2.5 rounded-[8px] bg-[#182B43]/80 px-2.5 py-1 text-[11px] font-semibold text-white">
                    Hình ảnh khu vực địa điểm
                  </span>
                </div>
              </div>

              {/* Live Interactive Google Maps Embed */}
              <div className="overflow-hidden rounded-[14px] border border-[#E2EAF2] bg-[#F2F6FA] md:col-span-6">
                <iframe
                  title={`Bản đồ ${destination.name}`}
                  src={info.mapEmbedUrl}
                  className="h-64 w-full border-0 sm:h-72"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-[14px] border border-[#E2EAF2] bg-[#F2F6FA]">
              <iframe
                title={`Bản đồ ${destination.name}`}
                src={
                  effectiveMode === "SATELLITE"
                    ? info.satelliteEmbedUrl
                    : info.mapEmbedUrl
                }
                className="h-80 w-full border-0 sm:h-96"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          )}
        </div>

        {/* Footer Actions: Open Google Maps / Street View 360 / Directions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#EEF2F6] bg-[#F2F6FA] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={info.googleMapsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#008F78] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#087F72]"
            >
              <Compass className="h-4 w-4" />
              Mở Google Maps
              <ExternalLink className="h-3.5 w-3.5" />
            </a>

            <a
              href={info.streetViewUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#DCE5EE] bg-[#FFFFFF] px-3.5 text-[13px] font-semibold text-[#182B43] transition-colors hover:bg-[#DDF5EF] hover:text-[#008F78]"
            >
              <Eye className="h-4 w-4 text-[#008F78]" />
              Street View 360°
            </a>

            {directionsUrl && (
              <a
                href={directionsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#DDF5EF] px-3.5 text-[13px] font-semibold text-[#087F72] transition-colors hover:bg-[#CBECE3]"
              >
                <Navigation className="h-3.5 w-3.5" />
                Chỉ đường xe máy
              </a>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-[10px] px-3 py-1.5 text-[13px] font-semibold text-[#60758A] hover:text-[#182B43]"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}

interface DestinationPreviewCardProps {
  hotspot: Hotspot;
  label?: string;
  onOpenMap: () => void;
}

export function DestinationPreviewCard({
  hotspot,
  label = "Điểm đến đã chọn",
  onOpenMap,
}: DestinationPreviewCardProps) {
  const info = getHotspotVisualInfo(hotspot);

  return (
    <div className="space-y-2 rounded-[12px] border border-[#DCE5EE] bg-[#F2F6FA]/85 p-2.5 transition-colors hover:border-[#008F78]/45">
      <div className="flex items-center gap-2.5">
        {info.imageUrl ? (
          <button
            type="button"
            onClick={onOpenMap}
            className="relative h-14 w-18 shrink-0 overflow-hidden rounded-[10px] border border-[#DCE5EE] bg-[#FFFFFF]"
            title="Bấm để xem ảnh lớn & bản đồ"
          >
            <img
              src={info.imageUrl}
              alt={hotspot.name}
              className="h-full w-full object-cover"
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenMap}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[#DDF5EF] text-[#008F78] transition-colors hover:bg-[#008F78] hover:text-white"
            title="Bấm để xem bản đồ Google Maps"
          >
            <MapPin className="h-5 w-5" />
          </button>
        )}

        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#008F78]">
            {label}
          </p>
          <p className="line-clamp-2 text-[12.5px] font-bold leading-snug text-[#182B43]">
            {hotspot.name}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenMap}
        className="flex w-full items-center justify-center gap-1.5 rounded-[9px] bg-[#DDF5EF] px-3 py-1.5 text-[12px] font-bold text-[#008F78] transition-colors hover:bg-[#008F78] hover:text-white"
      >
        <Map className="h-3.5 w-3.5 shrink-0" />
        <span>
          {info.imageUrl
            ? "Xem hình ảnh & Bản đồ Google Maps"
            : "Xem Bản đồ Google Maps"}
        </span>
      </button>
    </div>
  );
}
