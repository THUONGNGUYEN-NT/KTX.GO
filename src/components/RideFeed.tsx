"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bike, Clock, Edit3, HardHat, MapPin, Trash2 } from "lucide-react";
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
  const [notice, setNotice] = useState<string | null>(null);

  const handleFilter = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!originFilter || !destFilter) {
      setNotice("Vui lòng chọn cả Điểm đón và Điểm đến của bạn để tìm chuyến.");
      return;
    }
    if (originFilter === destFilter) {
      setNotice("Điểm đón và Điểm đến không được trùng nhau.");
      return;
    }

    setLoading(true);
    setNotice(null);

    const { timeFrom, timeTo } = buildTimeRange(timeSlot, customTimeFrom);

    const res = await filterRides({
      originHotspotId: Number(originFilter),
      destHotspotId: Number(destFilter),
      timeFrom,
      timeTo,
      onlySameGender,
    });

    if (res.ok && res.data) {
      setRides(res.data);
    } else {
      setNotice(res.message);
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
    setNotice(null);
    const res = await filterRides({});
    if (res.ok && res.data) {
      setRides(res.data);
    }
    setLoading(false);
  };

  const handleOpenChat = async (ride: RideWithDriver) => {
    setNotice(null);
    const pickupId = originFilter ? Number(originFilter) : ride.origin_hotspot_id;
    const dropoffId = destFilter ? Number(destFilter) : ride.dest_hotspot_id;

    const res = await startOrGetConversation(ride.id, pickupId, dropoffId);
    if (res.ok && res.data) {
      router.push(`/chat?id=${res.data.conversationId}`);
    } else {
      setNotice(res.message);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      <Card className="lg:col-span-4">
        <form onSubmit={handleFilter} className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#0f172a]">
              Bảng tin Tìm chuyến
            </h2>
            <p className="mt-1 text-xs font-normal text-[#475569]">
              Ưu tiên chuyến trùng điểm đầu và điểm cuối, sau đó đến chuyến đi ngang qua lộ trình.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-origin">Điểm đón của bạn</Label>
            <Select
              id="filter-origin"
              value={originFilter}
              onChange={(e) => setOriginFilter(e.target.value)}
            >
              <option value="" disabled>
                Chọn điểm xuất phát
              </option>
              {hotspots.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </Select>
            <p className="text-xs font-normal text-[#475569]">
              Có thể chọn điểm đón dọc đường trên tuyến của Chủ xe.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-dest">Điểm đến của bạn</Label>
            <Select
              id="filter-dest"
              value={destFilter}
              onChange={(e) => setDestFilter(e.target.value)}
            >
              <option value="" disabled>
                Chọn điểm đến
              </option>
              {hotspots.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </Select>
            <p className="text-xs font-normal text-[#475569]">
              Điểm kết thúc của bạn không vượt quá điểm cuối của Chủ xe.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-time">Khung giờ khởi hành</Label>
            <Select
              id="filter-time"
              value={timeSlot}
              onChange={(e) => setTimeSlot(e.target.value as TimeSlotOption)}
            >
              <option value="">Tất cả khung giờ sắp tới</option>
              <option value="NEXT_1H">Trong 1 giờ tới</option>
              <option value="NEXT_2H">Trong 2 giờ tới</option>
              <option value="MORNING">Ca sáng (06:00 - 09:30)</option>
              <option value="NOON">Ca trưa (11:00 - 13:30)</option>
              <option value="AFTERNOON">Ca chiều (14:00 - 18:00)</option>
              <option value="CUSTOM">Chọn giờ cụ thể...</option>
            </Select>
            {timeSlot === "CUSTOM" && (
              <Input
                type="datetime-local"
                value={customTimeFrom}
                onChange={(e) => setCustomTimeFrom(e.target.value)}
              />
            )}
            <p className="text-xs font-normal text-[#475569]">
              Lọc các chuyến xuất phát trong khung giờ hoặc ca học bạn cần.
            </p>
          </div>

          <div className="space-y-1">
            <label className="flex items-start gap-2.5 text-sm font-bold text-[#0f172a]">
              <Checkbox
                checked={onlySameGender}
                onChange={(e) => setOnlySameGender(e.target.checked)}
              />
              <span>Chỉ hiện Chủ xe cùng giới tính</span>
            </label>
            <p className="text-xs font-normal text-[#475569]">
              Lớp bảo vệ an toàn giúp bạn lọc nhanh bạn đồng hành phù hợp.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="grid grid-cols-3 gap-2">
              <Button type="submit" disabled={loading} className="col-span-2 w-full">
                {loading ? "Đang tìm chuyến..." : "Tìm chuyến phù hợp"}
              </Button>
              <Button
                variant="subtle"
                disabled={loading}
                onClick={handleReset}
                className="w-full"
              >
                Mặc định
              </Button>
            </div>
            <p className="text-xs font-normal text-[#475569]">
              Hiển thị các chuyến đang mở và sắp khởi hành.
            </p>
          </div>
        </form>
      </Card>

      <div className="space-y-4 lg:col-span-8">
        {notice && (
          <div className="rounded-lg bg-[#ccf1eb] p-3 text-xs font-bold text-[#0f766e]">
            {notice}
          </div>
        )}

        {rides.length === 0 ? (
          <Card className="space-y-1">
            <p className="text-sm font-bold text-[#0f172a]">
              Chưa có chuyến phù hợp với bộ lọc hiện tại
            </p>
            <p className="text-xs font-normal text-[#475569]">
              Thử bỏ chọn điểm đến hoặc quay lại gần giờ cao điểm (06h45, 12h30).
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {rides.map((ride) => {
            const isOnRoute = ride.match_priority === 2 || ride.match_priority === 3;
            const isOwnRide = Boolean(currentUserId && ride.driver_id === currentUserId);
            const feeLabel =
              ride.proposed_fee === 0
                ? "0đ (Miễn phí)"
                : `${ride.proposed_fee.toLocaleString("vi-VN")}đ`;

            return (
              <Card key={ride.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {ride.driver.avatar_url ? (
                      <img
                        src={ride.driver.avatar_url}
                        alt={ride.driver.full_name}
                        className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-slate-200"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ccf1eb] text-xs font-bold text-[#0f766e]">
                        {ride.driver.full_name.trim().charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-bold text-[#0f172a]">
                        {ride.driver.full_name}
                      </p>
                      <p className="text-xs font-normal text-[#475569]">
                        {ride.driver.university} • Uy tín {ride.driver.trust_score.toFixed(1)} • {ride.driver.rating_avg.toFixed(1)} sao
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 rounded-md bg-[#ccf1eb] px-2.5 py-1 text-sm font-bold text-[#0f766e]">
                    {feeLabel}
                  </div>
                </div>

                <div className="relative space-y-2 rounded-xl bg-slate-50/90 p-3 pl-8 text-xs">
                  <span className="absolute left-3.5 top-4 h-2.5 w-2.5 rounded-full bg-teal-600 ring-4 ring-teal-100" />
                  <span className="absolute bottom-5 left-[18px] top-6 w-px border-l border-dashed border-slate-300" />
                  <MapPin className="absolute bottom-3 left-2.5 h-4 w-4 text-rose-500" />

                  <p className="font-bold text-slate-800">
                    {ride.origin_hotspot.name}
                  </p>
                  <p className="font-bold text-slate-800">
                    {ride.dest_hotspot.name}
                  </p>
                </div>

                {isOnRoute && (
                  <div className="rounded-lg bg-teal-50 px-3 py-1.5 text-[11px] font-bold text-teal-800">
                    Đi ngang qua tuyến của bạn (khớp dọc lộ trình)
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-800">
                    <Clock className="h-3 w-3 text-teal-700" />
                    {new Date(ride.departure_time).toLocaleString("vi-VN", {
                      hour: "2-digit",
                      minute: "2-digit",
                      day: "2-digit",
                      month: "2-digit",
                    })}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1">
                    <Bike className="h-3 w-3 text-slate-500" />
                    {ride.driver.vehicle_desc || "Xe máy"} ({ride.driver.license_plate || "Chưa rõ"})
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1">
                    <HardHat className="h-3 w-3 text-slate-500" />
                    {ride.has_extra_helmet ? "Có mũ phụ" : "Tự mang mũ"}
                  </span>
                </div>
                {ride.note && (
                  <p className="rounded-lg bg-slate-50 px-3 py-1.5 text-xs italic text-slate-600">
                    “{ride.note}”
                  </p>
                )}

                <div className="space-y-1.5">
                  {isOwnRide ? (
                    <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                      <span className="text-xs font-bold text-[#0f766e]">
                        Chuyến do bạn đăng
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingRide(ride)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5 text-[#0f766e]" />
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm("Xóa tin đăng này khỏi bảng tin?")) return;
                            const res = await deleteMyRide(ride.id);
                            setNotice(res.message);
                            if (res.ok) {
                              setRides((prev) => prev.filter((x) => x.id !== ride.id));
                              onRideMutated?.();
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Xóa
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <Button
                        className="w-full"
                        onClick={() => handleOpenChat(ride)}
                      >
                        Nhắn tin trao đổi
                      </Button>
                      <p className="text-xs font-normal text-[#475569]">
                        Trao đổi trực tiếp qua Box Chat 1-1 trước khi bấm Chốt chuyến 2 chiều.
                      </p>
                    </>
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
