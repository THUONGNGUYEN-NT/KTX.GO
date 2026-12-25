"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  AlertCircle,
  ArrowUpDown,
  Bike,
  CalendarClock,
  Clock,
  Edit3,
  HardHat,
  Leaf,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  RotateCcw,
  Search,
  SearchX,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { deleteMyRide, filterRides } from "@/lib/services/rides";
import { startOrGetConversation } from "@/lib/services/chat";
import {
  DeleteRideConfirmModal,
  EditRideModal,
  isRideEditable,
} from "@/components/EditRideModal";
import {
  DestinationMapModal,
  DestinationPreviewCard,
} from "@/components/DestinationMapModal";
import { getHotspotVisualInfo } from "@/lib/constants/hotspots";
import type { Hotspot, RideWithDriver } from "@/types/database";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { maskLicensePlate } from "@/lib/utils/format";

interface RideFeedProps {
  initialRides: RideWithDriver[];
  hotspots: Hotspot[];
  currentUserId?: string;
  priceFilter?: QuickPriceFilter;
  onPriceFilterChange?: (next: QuickPriceFilter) => void;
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

export type QuickPriceFilter = "ALL" | "FREE" | "SHARED";
type SortOption = "SOONEST" | "RATING" | "PRICE_ASC";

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
  priceFilter,
  onPriceFilterChange,
  onRideMutated,
}: RideFeedProps) {
  const router = useRouter();
  const [rides, setRides] = useState<RideWithDriver[]>(initialRides);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const didMountFilterRef = useRef(false);
  const [editingRide, setEditingRide] = useState<RideWithDriver | null>(null);
  const [deletingRide, setDeletingRide] = useState<RideWithDriver | null>(null);
  const [mapPreview, setMapPreview] = useState<{
    dest: Hotspot;
    origin?: Hotspot | null;
  } | null>(null);
  const [originFilter, setOriginFilter] = useState<string>("");
  const [destFilter, setDestFilter] = useState<string>("");
  const [timeSlot, setTimeSlot] = useState<TimeSlotOption>("");
  const [customTimeFrom, setCustomTimeFrom] = useState<string>("");
  const [onlySameGender, setOnlySameGender] = useState(false);
  const [internalPriceFilter, setInternalPriceFilter] =
    useState<QuickPriceFilter>("ALL");
  const quickPriceFilter = priceFilter ?? internalPriceFilter;
  const setQuickPriceFilter = (next: QuickPriceFilter) => {
    setInternalPriceFilter(next);
    onPriceFilterChange?.(next);
  };
  const [sortBy, setSortBy] = useState<SortOption>("SOONEST");
  const [loading, setLoading] = useState(false);
  const [chatBusyId, setChatBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    setRides(initialRides);
  }, [initialRides]);

  const filterParamsRef = useRef({
    originFilter,
    destFilter,
    timeSlot,
    customTimeFrom,
    onlySameGender,
  });

  useEffect(() => {
    filterParamsRef.current = {
      originFilter,
      destFilter,
      timeSlot,
      customTimeFrom,
      onlySameGender,
    };
  }, [originFilter, destFilter, timeSlot, customTimeFrom, onlySameGender]);

  // Tự động đồng bộ bảng tin khi tài khoản khác đăng/sửa/xóa chuyến trên Supabase Cloud
  useEffect(() => {
    const supabase = createClient();
    const reloadSilently = async () => {
      const f = filterParamsRef.current;
      if (f.originFilter && f.destFilter && f.originFilter === f.destFilter) return;
      const { timeFrom, timeTo } = buildTimeRange(f.timeSlot, f.customTimeFrom);
      const res = await filterRides({
        originHotspotId: f.originFilter ? Number(f.originFilter) : undefined,
        destHotspotId: f.destFilter ? Number(f.destFilter) : undefined,
        timeFrom,
        timeTo,
        onlySameGender: f.onlySameGender,
      });
      if (res.ok && res.data) {
        setRides(res.data);
      }
    };

    const channel = supabase
      .channel("ktxgo-rides-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rides" },
        () => {
          void reloadSilently();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // #12: Tự động lọc ngay khi người dùng thay đổi Điểm đi / Điểm đến / Giờ / Cùng giới
  useEffect(() => {
    if (!didMountFilterRef.current) {
      didMountFilterRef.current = true;
      return;
    }
    if (originFilter && destFilter && originFilter === destFilter) {
      setErrorMsg("Điểm đi và Điểm đến không được trùng nhau.");
      return;
    }
    setErrorMsg(null);
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const { timeFrom, timeTo } = buildTimeRange(timeSlot, customTimeFrom);
        const res = await filterRides({
          originHotspotId: originFilter ? Number(originFilter) : undefined,
          destHotspotId: destFilter ? Number(destFilter) : undefined,
          timeFrom,
          timeTo,
          onlySameGender,
        });
        if (!cancelled && res.ok && res.data) {
          setRides(res.data);
          setInfoMsg(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [originFilter, destFilter, timeSlot, customTimeFrom, onlySameGender]);

  const handleSwapEndpoints = () => {
    setOriginFilter(destFilter);
    setDestFilter(originFilter);
  };

  const handleFilter = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (loading) return;
    setErrorMsg(null);
    setInfoMsg(null);

    if (originFilter && destFilter && originFilter === destFilter) {
      setErrorMsg("Điểm đi và Điểm đến không được trùng nhau.");
      return;
    }

    setLoading(true);
    try {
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
        setInfoMsg(
          res.data.length > 0
            ? `Đã tìm thấy ${res.data.length} chuyến phù hợp.`
            : "Đã tìm xong: chưa có chuyến nào khớp bộ lọc (kiểm tra lại điểm đi/đến, khung giờ hoặc bộ lọc cùng giới)."
        );
      } else {
        setErrorMsg(res.message || "Không thể tải danh sách chuyến đi.");
      }

      // Đợi trình duyệt render xong danh sách kết quả rồi mới mở lại nút
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async () => {
    setOriginFilter("");
    setDestFilter("");
    setTimeSlot("");
    setCustomTimeFrom("");
    setOnlySameGender(false);
    setQuickPriceFilter("ALL");
    setSortBy("SOONEST");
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

  const displayedRides = useMemo(() => {
    let list = rides.filter((r) => r.driver_id !== currentUserId);
    if (quickPriceFilter === "FREE") {
      list = list.filter((r) => r.proposed_fee === 0);
    } else if (quickPriceFilter === "SHARED") {
      list = list.filter((r) => r.proposed_fee > 0);
    }

    if (sortBy === "RATING") {
      list.sort(
        (a, b) =>
          b.driver.rating_avg - a.driver.rating_avg ||
          b.driver.trust_score - a.driver.trust_score
      );
    } else if (sortBy === "PRICE_ASC") {
      list.sort(
        (a, b) =>
          a.proposed_fee - b.proposed_fee ||
          new Date(a.departure_time).getTime() - new Date(b.departure_time).getTime()
      );
    } else {
      list.sort((a, b) => {
        const pa = a.match_priority ?? 1;
        const pb = b.match_priority ?? 1;
        if (pa !== pb) return pa - pb;
        return new Date(a.departure_time).getTime() - new Date(b.departure_time).getTime();
      });
    }
    return list;
  }, [rides, quickPriceFilter, sortBy]);

  const hasActiveFilter = Boolean(
    originFilter || destFilter || timeSlot || onlySameGender || quickPriceFilter !== "ALL"
  );

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[295px_minmax(0,1fr)] lg:items-start">
      {/* Left Column: Search Panel & Safety Info Card */}
      <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
        <div className="overflow-hidden rounded-[16px] border border-[#E2EAF2] bg-[#FFFFFF] shadow-[0_2px_10px_rgba(24,43,67,0.05)]">
          {/* Top Mint Header Banner */}
          <div className="bg-[#DDF5EF] px-5 py-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[18px] font-bold leading-snug tracking-tight text-[#182B43] lg:text-[24px]">
                  Tìm chuyến đi cùng bạn bè KTX
                </h2>
                <p className="mt-1 text-[12.5px] font-medium text-[#60758A]">
                  Nhanh chóng · An toàn · Tiết kiệm
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex shrink-0 items-center gap-1 rounded-[10px] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-semibold text-[#087F72] shadow-xs transition-colors hover:bg-[#F2F6FA]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Đặt lại
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-[10px] bg-[#008F78] px-3 py-1.5 text-xs font-bold text-white shadow-xs lg:hidden"
                >
                  <Search className="h-3.5 w-3.5" />
                  {mobileFilterOpen ? "Thu gọn" : "Bộ lọc"}
                </button>
              </div>
            </div>
          </div>

          {/* Search Form (thu gọn mặc định trên mobile để thấy ngay chuyến đi đầu tiên #11) */}
          <form
            onSubmit={(e) => {
              void handleFilter(e);
              setMobileFilterOpen(false);
            }}
            className={`${mobileFilterOpen ? "block" : "hidden"} space-y-4 p-5 lg:block`}
          >
            {/* Origin & Destination with Swap Button */}
            <div className="relative space-y-3">
              <div className="space-y-1.5">
                <Label
                  htmlFor="filter-origin"
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#182B43]"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#008F78]" />
                  Điểm đi
                </Label>
                <Select
                  id="filter-origin"
                  value={originFilter}
                  onChange={(e) => setOriginFilter(e.target.value)}
                  className="h-11 rounded-[12px] border-[#DCE5EE] bg-[#F2F6FA]/70 text-[14px] text-[#182B43] focus:bg-[#FFFFFF]"
                >
                  <option value="">Tất cả điểm đón</option>
                  {hotspots.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </Select>
                {originFilter &&
                  (() => {
                    const originObj = hotspots.find(
                      (h) => h.id === Number(originFilter)
                    );
                    if (!originObj) return null;
                    return (
                      <div className="pt-1">
                        <DestinationPreviewCard
                          hotspot={originObj}
                          label="Điểm đón đã chọn"
                          onOpenMap={() =>
                            setMapPreview({ dest: originObj, origin: null })
                          }
                        />
                      </div>
                    );
                  })()}
              </div>

              <div className="flex items-center justify-end -my-1.5 pr-1">
                <button
                  type="button"
                  onClick={handleSwapEndpoints}
                  title="Đổi điểm đi và điểm đến"
                  aria-label="Đổi điểm đi và điểm đến"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#DCE5EE] bg-[#FFFFFF] text-[#008F78] shadow-xs transition-colors hover:border-[#008F78] hover:bg-[#DDF5EF]"
                >
                  <ArrowUpDown className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="filter-dest"
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#182B43]"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#E76F75]" />
                  Điểm đến
                </Label>
                <Select
                  id="filter-dest"
                  value={destFilter}
                  onChange={(e) => setDestFilter(e.target.value)}
                  className="h-11 rounded-[12px] border-[#DCE5EE] bg-[#F2F6FA]/70 text-[14px] text-[#182B43] focus:bg-[#FFFFFF]"
                >
                  <option value="">Tất cả điểm đến</option>
                  {hotspots.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </Select>
                {destFilter &&
                  (() => {
                    const destObj = hotspots.find(
                      (h) => h.id === Number(destFilter)
                    );
                    const originObj = originFilter
                      ? hotspots.find((h) => h.id === Number(originFilter)) || null
                      : null;
                    if (!destObj) return null;
                    return (
                      <div className="pt-1">
                        <DestinationPreviewCard
                          hotspot={destObj}
                          onOpenMap={() =>
                            setMapPreview({ dest: destObj, origin: originObj })
                          }
                        />
                      </div>
                    );
                  })()}
              </div>
            </div>

            {/* Departure Time */}
            <div className="space-y-1.5">
              <Label
                htmlFor="filter-time"
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#182B43]"
              >
                <CalendarClock className="h-3.5 w-3.5 text-[#008F78]" />
                Thời gian đi
              </Label>
              <Select
                id="filter-time"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value as TimeSlotOption)}
                className="h-11 rounded-[12px] border-[#DCE5EE] bg-[#F2F6FA]/70 text-[14px] text-[#182B43] focus:bg-[#FFFFFF]"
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
                  className="h-11 rounded-[12px]"
                />
              )}
            </div>

            {/* Same Gender Toggle */}
            <label className="flex cursor-pointer items-center justify-between rounded-[12px] border border-[#DCE5EE] bg-[#F2F6FA] px-3.5 py-2.5 text-[13px] font-semibold text-[#182B43]">
              <span>Chỉ hiện Chủ xe cùng giới tính</span>
              <Checkbox
                checked={onlySameGender}
                onChange={(e) => setOnlySameGender(e.target.checked)}
              />
            </label>

            <Button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className={`h-11 w-full rounded-[12px] text-[15px] font-semibold ${
                loading
                  ? "pointer-events-none cursor-not-allowed bg-[#9BDAC9] text-[#087F72] opacity-80"
                  : ""
              }`}
            >
              <Search className="h-4 w-4" />
              {loading ? "Đang tìm chuyến..." : "Tìm chuyến"}
            </Button>
          </form>
        </div>

        {/* Safety Info Box (chỉ hiện trên desktop để không đẩy chuyến xuống dưới trên mobile #11) */}
        <div className="hidden items-start gap-3 rounded-[16px] border border-[#C3EAE0] bg-[#DDF5EF] p-4 lg:flex">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#FFFFFF] text-[#008F78]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[14px] font-bold text-[#182B43]">Kết nối an toàn</p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-[#60758A]">
              Chỉ dành cho sinh viên KTX và được xác thực qua email .edu.vn thuộc 24 trường hợp tác.
            </p>
          </div>
        </div>
      </div>

      {/* Right Column: Filter Bar & Horizontal 3-Column Ride Cards */}
      <div className="min-w-0 space-y-4">
        {/* Top Quick Filter Pills & Sort Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "ALL", label: `Tất cả (${rides.length})` },
                { id: "FREE", label: "Miễn phí" },
                { id: "SHARED", label: "Chia sẻ chi phí" },
              ] as const
            ).map((pill) => {
              const active = quickPriceFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setQuickPriceFilter(pill.id)}
                  className={`rounded-full px-4 py-2 text-[13px] font-semibold transition-colors ${
                    active
                      ? "bg-[#008F78] text-[#FFFFFF] shadow-xs"
                      : "border border-[#DCE5EE] bg-[#FFFFFF] text-[#60758A] hover:bg-[#DDF5EF]/60 hover:text-[#182B43]"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 rounded-[12px] border border-[#DCE5EE] bg-[#FFFFFF] px-3 py-1.5">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#60758A]" />
            <span className="text-xs font-medium text-[#60758A]">Sắp xếp:</span>
            <select
              aria-label="Sắp xếp chuyến đi"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="bg-transparent text-xs font-semibold text-[#182B43] outline-none"
            >
              <option value="SOONEST">Gần nhất</option>
              <option value="RATING">Uy tín cao</option>
              <option value="PRICE_ASC">Giá thấp nhất</option>
            </select>
          </div>
        </div>

        {/* Info Notice */}
        {infoMsg && (
          <div className="rounded-[12px] border border-[#C3EAE0] bg-[#DDF5EF] px-4 py-3 text-[13px] font-semibold text-[#087F72]">
            {infoMsg}
          </div>
        )}

        {/* Error State (#E76F75 Coral Danger) */}
        {errorMsg && (
          <Card className="flex flex-wrap items-center justify-between gap-3 border-[#E76F75]/40 bg-[#E76F75]/10 p-4">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E76F75]" />
              <div>
                <p className="text-[13px] font-bold text-[#182B43]">Đã xảy ra lỗi</p>
                <p className="text-[13px] text-[#60758A]">{errorMsg}</p>
              </div>
            </div>
            <Button
              variant="outline"
              onClick={() => handleFilter()}
              className="h-9 px-3 text-xs"
            >
              Thử lại
            </Button>
          </Card>
        )}

        {/* Loading State (Horizontal Skeleton Cards) */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="animate-pulse rounded-[16px] border border-[#E2EAF2] bg-[#FFFFFF] p-5"
              >
                <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-center">
                  <div className="flex items-center gap-3 md:col-span-3">
                    <div className="h-12 w-12 rounded-full bg-[#E2EAF2]" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-24 rounded bg-[#E2EAF2]" />
                      <div className="h-3 w-16 rounded bg-[#F2F6FA]" />
                    </div>
                  </div>
                  <div className="space-y-2.5 md:col-span-6">
                    <div className="h-4 w-4/5 rounded bg-[#E2EAF2]" />
                    <div className="h-3.5 w-1/2 rounded bg-[#F2F6FA]" />
                    <div className="h-3 w-2/3 rounded bg-[#F2F6FA]" />
                  </div>
                  <div className="space-y-2 md:col-span-3">
                    <div className="h-8 w-full rounded-[10px] bg-[#DDF5EF]" />
                    <div className="h-10 w-full rounded-[12px] bg-[#E2EAF2]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : displayedRides.length === 0 ? (
          /* Empty State */
          <Card className="flex flex-col items-center justify-center rounded-[16px] border-[#E2EAF2] py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#DDF5EF] text-[#008F78]">
              <SearchX className="h-6 w-6" />
            </div>
            <p className="mt-3 text-[16px] font-bold text-[#182B43]">
              Chưa tìm thấy chuyến phù hợp
            </p>
            <p className="mt-1 max-w-sm text-[13px] text-[#60758A]">
              Thử bỏ bớt điều kiện lọc hoặc quay lại gần khung giờ vào ca (06:45, 09:00, 12:30).
            </p>
            {hasActiveFilter && (
              <Button variant="secondary" onClick={handleReset} className="mt-4">
                <RotateCcw className="h-4 w-4" />
                Đặt lại bộ lọc
              </Button>
            )}
          </Card>
        ) : (
          /* Wide Horizontal 3-Column Ride Cards */
          <div className="space-y-4">
            {displayedRides.map((ride) => {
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
              const dormLabel =
                ride.driver.dorm_zone === "KHU_B" ? "KTX Khu B" : "KTX Khu A";

              return (
                <article
                  key={ride.id}
                  className="overflow-hidden rounded-[16px] border border-[#E2EAF2] bg-[#FFFFFF] p-4 shadow-[0_2px_8px_rgba(24,43,67,0.04)] transition-all hover:border-[#008F78]/40 hover:shadow-[0_6px_16px_rgba(24,43,67,0.08)] sm:p-5"
                >
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,180px)_minmax(0,1fr)_minmax(0,176px)] md:items-center md:gap-4">
                    {/* COLUMN 1: Driver Profile & Verification */}
                    <div className="flex min-w-0 items-center justify-between gap-3 md:flex-col md:items-start">
                      <div className="flex w-full min-w-0 items-center gap-3">
                        {ride.driver.avatar_url ? (
                          <img
                            src={ride.driver.avatar_url}
                            alt={ride.driver.full_name}
                            className="h-11 w-11 shrink-0 rounded-full border border-[#DCE5EE] object-cover"
                          />
                        ) : (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#DDF5EF] text-[15px] font-bold text-[#008F78]">
                            {ride.driver.full_name.trim().charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-bold text-[#182B43]">
                            {ride.driver.full_name}
                          </p>
                          <div className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-[#182B43]">
                            <Star className="h-3.5 w-3.5 shrink-0 fill-[#F4B942] text-[#F4B942]" />
                            <span>{ride.driver.rating_avg.toFixed(1)}</span>
                          </div>
                          <p
                            title={`${dormLabel} · ${ride.driver.university}`}
                            className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-[#60758A]"
                          >
                            {dormLabel} · {ride.driver.university}
                          </p>
                        </div>
                      </div>

                      <span className="inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-[#DDF5EF] px-2.5 py-1 text-[11px] font-semibold text-[#008F78]">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        Đã xác thực
                      </span>
                    </div>

                    {/* COLUMN 2: Route, Destination Photo/Map Preview, Time, Vehicle */}
                    <div className="min-w-0 space-y-2.5 md:border-l md:border-[#EEF2F6] md:pl-4">
                      {/* Clean 2-Stop Route + Destination Thumbnail & Map Button */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="relative min-w-0 flex-1 space-y-1.5 pl-6 text-[14px] font-bold leading-snug text-[#182B43]">
                          <MapPin className="absolute left-0 top-0.5 h-4 w-4 text-[#008F78]" />
                          <span className="absolute bottom-3.5 left-[7.5px] top-5 w-px border-l border-dashed border-[#CBD5E1]" />
                          <MapPin className="absolute bottom-0.5 left-0 h-4 w-4 text-[#E76F75]" />
                          <p className="break-words">{ride.origin_hotspot.name}</p>
                          <p className="break-words">
                            <button
                              type="button"
                              onClick={() =>
                                setMapPreview({
                                  dest: ride.dest_hotspot,
                                  origin: ride.origin_hotspot,
                                })
                              }
                              className="text-left transition-colors hover:text-[#008F78] hover:underline"
                              title="Bấm để xem hình ảnh & bản đồ điểm đến"
                            >
                              {ride.dest_hotspot.name}
                            </button>
                          </p>
                        </div>

                        {(() => {
                          const destVisual = getHotspotVisualInfo(ride.dest_hotspot);
                          return destVisual.imageUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setMapPreview({
                                  dest: ride.dest_hotspot,
                                  origin: ride.origin_hotspot,
                                })
                              }
                              title="Xem hình ảnh thực tế & Google Maps điểm đến"
                              className="group relative h-12 w-16 shrink-0 overflow-hidden rounded-[10px] border border-[#DCE5EE] bg-[#F2F6FA] shadow-xs transition-all hover:border-[#008F78]"
                            >
                              <img
                                src={destVisual.imageUrl}
                                alt={ride.dest_hotspot.name}
                                className="h-full w-full object-cover transition-transform group-hover:scale-105"
                              />
                              <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-0.5 bg-[#182B43]/75 py-0.5 text-[9.5px] font-bold text-white">
                                <MapIcon className="h-2.5 w-2.5" />
                                Map
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setMapPreview({
                                  dest: ride.dest_hotspot,
                                  origin: ride.origin_hotspot,
                                })
                              }
                              title="Xem Bản đồ Google Maps điểm đến"
                              className="inline-flex shrink-0 items-center gap-1 rounded-[10px] border border-[#C3EAE0] bg-[#DDF5EF]/70 px-2.5 py-1.5 text-[11.5px] font-bold text-[#008F78] transition-colors hover:bg-[#008F78] hover:text-white"
                            >
                              <MapIcon className="h-3.5 w-3.5" />
                              <span>Map</span>
                            </button>
                          );
                        })()}
                      </div>

                      {isOnRoute && (
                        <span className="inline-block rounded-[8px] bg-[#DDF5EF] px-2.5 py-0.5 text-[11px] font-semibold text-[#087F72]">
                          Đi ngang qua tuyến của bạn
                        </span>
                      )}

                      {/* Time & Remaining Seats */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
                        <span className="inline-flex items-center gap-1.5 font-bold text-[#182B43]">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-[#008F78]" />
                          {timeStr} · {dateStr}
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#087F72]">
                          <Users className="h-3.5 w-3.5 shrink-0" />
                          Còn 1 chỗ
                        </span>
                      </div>

                      {/* Vehicle & Helmet Info */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[#60758A]">
                        {(ride.driver.vehicle_desc || ride.driver.license_plate) && (
                          <span className="inline-flex items-center gap-1.5">
                            <Bike className="h-3.5 w-3.5 shrink-0 text-[#60758A]" />
                            <span className="break-words">
                              {ride.driver.vehicle_desc || "Xe máy"}
                              {ride.driver.license_plate
                                ? ` (${
                                    ride.driver_id === currentUserId
                                      ? ride.driver.license_plate
                                      : maskLicensePlate(ride.driver.license_plate)
                                  })`
                                : ""}
                            </span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5">
                          <HardHat className="h-3.5 w-3.5 shrink-0 text-[#60758A]" />
                          {ride.has_extra_helmet ? "Có nón phụ" : "Tự mang nón"}
                        </span>
                      </div>

                      {/* Driver Note */}
                      {ride.note && (
                        <p className="rounded-[10px] bg-[#F2F6FA] px-3 py-1.5 text-[12px] italic text-[#60758A]">
                          “{ride.note}”
                        </p>
                      )}
                    </div>

                    {/* COLUMN 3: Price & Primary Action */}
                    <div className="flex min-w-0 items-center justify-between gap-3 border-t border-[#EEF2F6] pt-3 md:flex-col md:items-stretch md:justify-center md:border-l md:border-t-0 md:pl-4 md:pt-0">
                      {/* Price Display */}
                      {ride.proposed_fee === 0 ? (
                        <span className="inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-[#DDF5EF] px-3 py-1.5 text-[13px] font-bold text-[#008F78]">
                          <Leaf className="h-4 w-4 shrink-0" />
                          Miễn phí
                        </span>
                      ) : (
                        <div className="text-left md:text-center">
                          <span className="text-[17px] font-bold text-[#008F78]">
                            {ride.proposed_fee.toLocaleString("vi-VN")}đ
                          </span>
                          <span className="text-[12px] font-medium text-[#60758A]">
                            /lượt
                          </span>
                        </div>
                      )}

                      {/* CTA Button or Own-Ride Controls */}
                      {isOwnRide ? (
                        <div className="flex flex-col items-end gap-1.5 md:w-full md:items-stretch">
                          <span className="text-center text-[11px] font-semibold text-[#087F72]">
                            Tin đăng của bạn
                          </span>
                          {isRideEditable(ride) && (
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingRide(ride)}
                                className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#DCE5EE] bg-[#FFFFFF] px-2.5 text-[12.5px] font-semibold text-[#182B43] transition-colors hover:bg-[#F2F6FA]"
                              >
                                <Edit3 className="h-3.5 w-3.5 shrink-0 text-[#008F78]" />
                                <span>Sửa</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingRide(ride)}
                                className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#E76F75]/35 bg-[#E76F75]/12 px-2.5 text-[12.5px] font-semibold text-[#C8434A] transition-colors hover:bg-[#E76F75]/20"
                              >
                                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                                <span>Xóa</span>
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <Button
                          variant="primary"
                          disabled={chatBusyId === ride.id}
                          onClick={() => handleOpenChat(ride)}
                          className="h-10 min-w-[116px] rounded-[12px] px-3 text-[14px] font-semibold md:w-full"
                        >
                          <MessageSquare className="h-4 w-4 shrink-0" />
                          {chatBusyId === ride.id ? "Đang mở..." : "Nhắn tin"}
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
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

      {deletingRide && (
        <DeleteRideConfirmModal
          routeLabel={`${deletingRide.origin_hotspot.name} → ${deletingRide.dest_hotspot.name}`}
          onClose={() => setDeletingRide(null)}
          onConfirm={async () => {
            const target = deletingRide;
            const res = await deleteMyRide(target.id);
            setDeletingRide(null);
            if (res.ok) {
              setInfoMsg(res.message);
              setRides((prev) => prev.filter((x) => x.id !== target.id));
              onRideMutated?.();
            } else {
              setErrorMsg(res.message);
            }
          }}
        />
      )}

      {mapPreview && (
        <DestinationMapModal
          destination={mapPreview.dest}
          origin={mapPreview.origin}
          onClose={() => setMapPreview(null)}
        />
      )}
    </div>
  );
}
