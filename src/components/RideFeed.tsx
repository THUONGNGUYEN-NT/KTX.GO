"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Bike,
  Clock,
  Edit3,
  Filter,
  HardHat,
  MapPin,
  MessageSquare,
  RotateCcw,
  SearchX,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { deleteMyRide, filterRides } from "@/lib/services/rides";
import { startOrGetConversation } from "@/lib/services/chat";
import { EditRideModal } from "@/components/EditRideModal";
import type { Hotspot, RideWithDriver } from "@/types/database";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface RideFeedProps {
  initialRides: RideWithDriver[];
  hotspots: Hotspot[];
  currentUserId?: string;
  onRideMutated?: () => void;
}

type TimeSlotOption =
  | ""
  | "NEXT_1H"
  | "NEXT_2H"
  | "MORNING"
  | "NOON"
  | "AFTERNOON"
  | "CUSTOM";

function buildTimeRange(
  slot: TimeSlotOption,
  customFrom: string
): { timeFrom?: string; timeTo?: string } {
  const now = new Date();
  if (!slot) return {};
  if (slot === "NEXT_1H") {
    return {
      timeFrom: now.toISOString(),
      timeTo: new Date(now.getTime() + 3_600_000).toISOString(),
    };
  }
  if (slot === "NEXT_2H") {
    return {
      timeFrom: now.toISOString(),
      timeTo: new Date(now.getTime() + 2 * 3_600_000).toISOString(),
    };
  }
  if (slot === "CUSTOM" && customFrom) {
    const start = new Date(customFrom);
    if (!Number.isNaN(start.getTime())) {
      return {
        timeFrom: start.toISOString(),
        timeTo: new Date(start.getTime() + 2 * 3_600_000).toISOString(),
      };
    }
    return {};
  }

  const start = new Date(now);
  const end = new Date(now);
  if (slot === "MORNING") {
    start.setHours(6, 0, 0, 0);
    end.setHours(9, 30, 0, 0);
  } else if (slot === "NOON") {
    start.setHours(11, 0, 0, 0);
    end.setHours(13, 30, 0, 0);
  } else if (slot === "AFTERNOON") {
    start.setHours(14, 0, 0, 0);
    end.setHours(18, 0, 0, 0);
  }

  const effectiveStart = start.getTime() < now.getTime() ? now : start;
  return {
    timeFrom: effectiveStart.toISOString(),
    timeTo: end.toISOString(),
  };
}

export function RideFeed({
  initialRides,
  hotspots,
  currentUserId,
  onRideMutated,
}: RideFeedProps) {
  const router = useRouter();
  const [rides, setRides] = useState<RideWithDriver[]>(initialRides);
  const [editingRide, setEditingRide] = useState<RideWithDriver | null>(null);
  const [originFilter, setOriginFilter] = useState<string>("");
  const [destFilter, setDestFilter] = useState<string>("");
  const [timeSlot, setTimeSlot] = useState<TimeSlotOption>("");
  const [customTimeFrom, setCustomTimeFrom] = useState<string>("");
  const [onlySameGender, setOnlySameGender] = useState(false);
  const [loading, setLoading] = useState(false);
  const [chatBusyId, setChatBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleFilter = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (originFilter && destFilter && originFilter === destFilter) {
      setErrorMsg("Điểm đón và Điểm đến không được trùng nhau.");
      return;
    }

    setLoading(true);
    const { timeFrom, timeTo } = buildTimeRange(timeSlot, customTimeFrom);

    const res = await filterRides({
      originHotspotId: originFilter ? Number(originFilter) : undefined,
      destHotspotId: destFilter ? Number(destFilter) : undefined,
      timeFrom,
      timeTo,
      onlySameGender,
    });

    if (res.ok && res.data) {
      setRides(res.data);
    } else {
      setErrorMsg(res.message || "Không thể tải danh sách chuyến đi.");
    }
    setLoading(false);
  };

  const handleReset = async () => {
    setOriginFilter("");
    setDestFilter("");
    setTimeSlot("");
    setCustomTimeFrom("");
    setOnlySameGender(false);
    setLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    const res = await filterRides({});
    if (res.ok && res.data) {
      setRides(res.data);
    } else {
      setErrorMsg(res.message || "Không thể tải lại danh sách chuyến đi.");
    }
    setLoading(false);
  };

  const handleOpenChat = async (ride: RideWithDriver) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setChatBusyId(ride.id);
    const pickupId = originFilter ? Number(originFilter) : ride.origin_hotspot_id;
    const dropoffId = destFilter ? Number(destFilter) : ride.dest_hotspot_id;

    const res = await startOrGetConversation(ride.id, pickupId, dropoffId);
    setChatBusyId(null);
    if (res.ok && res.data) {
      router.push(`/chat?id=${res.data.conversationId}`);
    } else {
      setErrorMsg(res.message);
    }
  };

  const hasActiveFilter = Boolean(
    originFilter || destFilter || timeSlot || onlySameGender
  );

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left Column: Filter Panel */}
      <Card className="lg:sticky lg:top-4 lg:col-span-4">
        <form onSubmit={handleFilter} className="space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-[#008F78]" />
              <h2 className="text-base font-bold text-[#182B43]">Tìm chuyến</h2>
            </div>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#60758A] hover:text-[#087F72]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Đặt lại
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-origin">Điểm đón của bạn</Label>
            <Select
              id="filter-origin"
              value={originFilter}
              onChange={(e) => setOriginFilter(e.target.value)}
            >
              <option value="">Tất cả điểm đón</option>
              {hotspots.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-dest">Điểm đến của bạn</Label>
            <Select
              id="filter-dest"
              value={destFilter}
              onChange={(e) => setDestFilter(e.target.value)}
            >
              <option value="">Tất cả điểm đến</option>
              {hotspots.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-time">Ngày / Khung giờ khởi hành</Label>
            <Select
              id="filter-time"
              value={timeSlot}
              onChange={(e) => setTimeSlot(e.target.value as TimeSlotOption)}
            >
              <option value="">Tất cả khung giờ sắp tới</option>
              <option value="NEXT_1H">Trong 1 giờ tới</option>
              <option value="NEXT_2H">Trong 2 giờ tới</option>
              <option value="MORNING">Ca sáng (06:00 – 09:30)</option>
              <option value="NOON">Ca trưa (11:00 – 13:30)</option>
              <option value="AFTERNOON">Ca chiều (14:00 – 18:00)</option>
              <option value="CUSTOM">Chọn ngày &amp; giờ cụ thể...</option>
            </Select>
            {timeSlot === "CUSTOM" && (
              <Input
                type="datetime-local"
                value={customTimeFrom}
                onChange={(e) => setCustomTimeFrom(e.target.value)}
              />
            )}
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-[10px] border border-[#DCE5EE] bg-[#F0F5F9] px-3 py-2.5 text-xs font-semibold text-[#182B43]">
            <span>Chỉ hiện Chủ xe cùng giới tính</span>
            <Checkbox
              checked={onlySameGender}
              onChange={(e) => setOnlySameGender(e.target.checked)}
            />
          </label>

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Đang tìm chuyến..." : "Tìm chuyến phù hợp"}
          </Button>
        </form>
      </Card>

      {/* Right Column: Ride Results */}
      <div className="space-y-4 lg:col-span-8">
        {/* Section Header */}
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#182B43]">
            Chuyến đang mở{" "}
            <span className="font-semibold text-[#60758A]">({rides.length})</span>
          </h2>
          <span className="text-xs text-[#60758A]">
            Ưu tiên khớp tuyến &amp; giờ gần nhất
          </span>
        </div>

        {/* Info Notice */}
        {infoMsg && (
          <div className="rounded-[12px] bg-[#DDF5EF] px-4 py-3 text-xs font-semibold text-[#087F72]">
            {infoMsg}
          </div>
        )}

        {/* Error State */}
        {errorMsg && (
          <Card className="flex flex-wrap items-center justify-between gap-3 border-[#FECACA] bg-[#FEE2E2]/60 p-4">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
              <div>
                <p className="text-xs font-bold text-[#B91C1C]">Đã xảy ra lỗi</p>
                <p className="text-xs text-[#60758A]">{errorMsg}</p>
              </div>
            </div>
            <Button variant="outline" onClick={() => handleFilter()} className="px-3 py-1.5 text-xs">
              Thử lại
            </Button>
          </Card>
        )}

        {/* Loading State (Skeleton Cards) */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[1, 2].map((n) => (
              <Card key={n} className="animate-pulse space-y-4">
                <div className="h-24 w-full rounded-[12px] bg-[#F0F5F9]" />
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-full bg-[#E2E8F0]" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3.5 w-1/2 rounded bg-[#E2E8F0]" />
                    <div className="h-3 w-2/3 rounded bg-[#F0F5F9]" />
                  </div>
                </div>
                <div className="h-10 w-full rounded-[10px] bg-[#E2E8F0]" />
              </Card>
            ))}
          </div>
        ) : rides.length === 0 ? (
          /* Empty State */
          <Card className="flex flex-col items-center justify-center py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#DDF5EF] text-[#087F72]">
              <SearchX className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-bold text-[#182B43]">
              Chưa tìm thấy chuyến phù hợp
            </p>
            <p className="mt-1 max-w-sm text-xs text-[#60758A]">
              Thử bỏ bớt điều kiện lọc hoặc quay lại gần khung giờ vào ca (06:45, 09:00, 12:30).
            </p>
            {hasActiveFilter && (
              <Button variant="secondary" onClick={handleReset} className="mt-4">
                <RotateCcw className="h-3.5 w-3.5" />
                Đặt lại bộ lọc
              </Button>
            )}
          </Card>
        ) : (
          /* Ride Cards List */
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {rides.map((ride) => {
              const isOnRoute = ride.match_priority === 2 || ride.match_priority === 3;
              const isOwnRide = Boolean(currentUserId && ride.driver_id === currentUserId);
              const dep = new Date(ride.departure_time);
              const timeStr = dep.toLocaleTimeString("vi-VN", {
                hour: "2-digit",
                minute: "2-digit",
              });
              const dateStr = dep.toLocaleDateString("vi-VN", {
                day: "2-digit",
                month: "2-digit",
              });
              const feeLabel =
                ride.proposed_fee === 0
                  ? "0đ • Miễn phí"
                  : `${ride.proposed_fee.toLocaleString("vi-VN")}đ`;

              return (
                <Card
                  key={ride.id}
                  className="flex flex-col justify-between space-y-4 transition-shadow hover:shadow-[0_4px_12px_rgba(24,43,67,0.08)]"
                >
                  <div className="space-y-3.5">
                    {/* TIER 1 (Primary Focus): Thời gian, Giá & Tuyến đường */}
                    <div className="rounded-[12px] border border-[#DCE5EE] bg-[#F0F5F9] p-3.5">
                      <div className="mb-2.5 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#087F72]">
                          <Clock className="h-3.5 w-3.5" />
                          {timeStr} • {dateStr}
                        </span>
                        <Badge variant="mint" className="px-2.5 py-1 text-xs font-bold">
                          {feeLabel}
                        </Badge>
                      </div>

                      <div className="relative space-y-2 pl-5 text-sm font-semibold leading-snug text-[#182B43]">
                        <span className="absolute left-1 top-1.5 h-2.5 w-2.5 rounded-full bg-[#008F78]" />
                        <span className="absolute bottom-3.5 left-[8px] top-4 w-px border-l border-dashed border-[#94A3B8]" />
                        <MapPin className="absolute bottom-0.5 left-0 h-4 w-4 text-[#087F72]" />
                        <p>{ride.origin_hotspot.name}</p>
                        <p>{ride.dest_hotspot.name}</p>
                      </div>

                      {isOnRoute && (
                        <p className="mt-2.5 inline-block rounded-[6px] bg-[#DDF5EF] px-2 py-0.5 text-[11px] font-semibold text-[#087F72]">
                          Đi ngang qua tuyến của bạn
                        </p>
                      )}
                    </div>

                    {/* TIER 2: Người đăng & Đánh giá */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {ride.driver.avatar_url ? (
                          <img
                            src={ride.driver.avatar_url}
                            alt={ride.driver.full_name}
                            className="h-9 w-9 shrink-0 rounded-full border border-[#DCE5EE] object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#DDF5EF] text-xs font-bold text-[#087F72]">
                            {ride.driver.full_name.trim().charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#182B43]">
                            {ride.driver.full_name}
                          </p>
                          <p className="truncate text-xs text-[#60758A]">
                            {ride.driver.university}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#182B43]">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          {ride.driver.rating_avg.toFixed(1)}
                        </span>
                        <p className="text-[11px] text-[#60758A]">
                          Uy tín {ride.driver.trust_score.toFixed(1)}
                        </p>
                      </div>
                    </div>

                    {/* TIER 3: Compact Metadata (Số chỗ, Mũ bảo hiểm, Xe) */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[#E2E8F0] pt-3 text-xs text-[#60758A]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#087F72]">
                        <Users className="h-3.5 w-3.5" />
                        Còn 1 chỗ
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <HardHat className="h-3.5 w-3.5" />
                        {ride.has_extra_helmet ? "Có mũ phụ" : "Tự mang mũ"}
                      </span>
                      {(ride.driver.vehicle_desc || ride.driver.license_plate) && (
                        <span className="inline-flex items-center gap-1">
                          <Bike className="h-3.5 w-3.5" />
                          {ride.driver.vehicle_desc || "Xe máy"}
                          {ride.driver.license_plate ? ` (${ride.driver.license_plate})` : ""}
                        </span>
                      )}
                    </div>

                    {ride.note && (
                      <p className="rounded-[10px] bg-[#F0F5F9] px-3 py-2 text-xs text-[#60758A]">
                        “{ride.note}”
                      </p>
                    )}
                  </div>

                  {/* TIER 4: Primary Action */}
                  <div className="pt-1">
                    {isOwnRide ? (
                      <div className="flex items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
                        <span className="text-xs font-semibold text-[#087F72]">
                          Tin đăng của bạn
                        </span>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            onClick={() => setEditingRide(ride)}
                            className="px-3 py-1.5 text-xs"
                          >
                            <Edit3 className="h-3.5 w-3.5 text-[#008F78]" />
                            Sửa
                          </Button>
                          <Button
                            variant="danger"
                            onClick={async () => {
                              if (!window.confirm("Xóa tin đăng này khỏi bảng tin?")) return;
                              const res = await deleteMyRide(ride.id);
                              if (res.ok) {
                                setInfoMsg(res.message);
                                setRides((prev) => prev.filter((x) => x.id !== ride.id));
                                onRideMutated?.();
                              } else {
                                setErrorMsg(res.message);
                              }
                            }}
                            className="px-3 py-1.5 text-xs"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Xóa
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        variant="primary"
                        disabled={chatBusyId === ride.id}
                        onClick={() => handleOpenChat(ride)}
                        className="w-full"
                      >
                        <MessageSquare className="h-4 w-4" />
                        {chatBusyId === ride.id ? "Đang mở Chat..." : "Nhắn tin / Trao đổi"}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {editingRide && (
        <EditRideModal
          ride={editingRide}
          onClose={() => setEditingRide(null)}
          onSaved={async () => {
            setEditingRide(null);
            const res = await filterRides({});
            if (res.ok && res.data) setRides(res.data);
            onRideMutated?.();
          }}
        />
      )}
    </div>
  );
}
