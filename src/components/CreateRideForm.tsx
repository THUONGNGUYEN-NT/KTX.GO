"use client";

import { useMemo, useState } from "react";
import { createRide } from "@/lib/services/rides";
import { QUICK_SHIFT_TIMES } from "@/lib/constants/domains";
import { suggestRouteHotspotIds } from "@/lib/constants/hotspots";
import {
  DestinationMapModal,
  DestinationPreviewCard,
} from "@/components/DestinationMapModal";
import type { GenderFilter, Hotspot } from "@/types/database";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";

interface CreateRideFormProps {
  hotspots: Hotspot[];
  canPostRide: boolean;
  lockReason?: string;
  onSuccess?: () => void;
}

function getDefaultDateTimeLocal(shiftTime?: string): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  if (shiftTime) {
    return `${yyyy}-${mm}-${dd}T${shiftTime}`;
  }
  const nextHour = new Date(now.getTime() + 60 * 60_000);
  const hh = String(nextHour.getHours()).padStart(2, "0");
  const min = String(nextHour.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function CreateRideForm({
  hotspots,
  canPostRide,
  lockReason,
  onSuccess,
}: CreateRideFormProps) {
  const [originId, setOriginId] = useState<number>(hotspots[0]?.id ?? 1);
  const [destId, setDestId] = useState<number>(hotspots[6]?.id ?? 7);
  const [departureLocal, setDepartureLocal] = useState<string>(() =>
    getDefaultDateTimeLocal()
  );
  const [proposedFee, setProposedFee] = useState<string>("5000");
  const [genderFilter, setGenderFilter] = useState<GenderFilter>("ALL");
  const [hasExtraHelmet, setHasExtraHelmet] = useState<boolean>(true);
  const [note, setNote] = useState<string>("");
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showDestMap, setShowDestMap] = useState(false);

  const selectedOrigin = useMemo(
    () => hotspots.find((h) => h.id === originId) || null,
    [hotspots, originId]
  );
  const selectedDest = useMemo(
    () => hotspots.find((h) => h.id === destId) || null,
    [hotspots, destId]
  );

  const routeHotspotIds = useMemo(
    () => suggestRouteHotspotIds(originId, destId),
    [originId, destId]
  );

  const routeNames = useMemo(() => {
    const map = new Map(hotspots.map((h) => [h.id, h.name]));
    return routeHotspotIds.map((id) => map.get(id) || `#${id}`).join(" -> ");
  }, [hotspots, routeHotspotIds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setNotice(null);

    const res = await createRide({
      originHotspotId: originId,
      destHotspotId: destId,
      routeHotspotIds,
      departureTime: new Date(departureLocal).toISOString(),
      proposedFee: Number(proposedFee) || 0,
      genderFilter,
      hasExtraHelmet,
      note,
    });

    setNotice(res.message);
    setLoading(false);
    if (res.ok && onSuccess) {
      onSuccess();
    }
  };

  if (!canPostRide) {
    return (
      <Card className="space-y-2">
        <h2 className="text-lg font-bold text-[#0f172a]">Đăng chuyến mới</h2>
        <p className="text-sm font-normal text-[#475569]">
          {lockReason ||
            "Bạn cần khai báo Biển số xe, Mô tả xe và cam kết GPLX + Bảo hiểm TNDS trong hồ sơ để đăng chuyến."}
        </p>
        <p className="text-xs font-normal text-[#475569]">
          Tài khoản chưa đăng ký xe vẫn có thể tìm chuyến và đi nhờ trên Bảng tin.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#182B43]">
            Đăng chuyến mới (Chủ xe)
          </h2>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="origin-hotspot">Điểm xuất phát</Label>
          <Select
            id="origin-hotspot"
            value={originId}
            onChange={(e) => setOriginId(Number(e.target.value))}
          >
            {hotspots.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="dest-hotspot">Điểm đến</Label>
          <Select
            id="dest-hotspot"
            value={destId}
            onChange={(e) => setDestId(Number(e.target.value))}
          >
            {hotspots.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </Select>
          {selectedDest && (
            <div className="pt-1">
              <DestinationPreviewCard
                hotspot={selectedDest}
                label="Hình ảnh & bản đồ điểm đến"
                onOpenMap={() => setShowDestMap(true)}
              />
            </div>
          )}
          <p className="text-xs italic text-[#60758A]">
            *Lộ trình dự kiến: {routeNames}
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="departure-time">Giờ xuất phát</Label>
          <div className="grid grid-cols-3 gap-2">
            {QUICK_SHIFT_TIMES.map((time) => {
              const currentClock = departureLocal.split("T")[1]?.slice(0, 5);
              const isSelected = currentClock === time;
              return (
                <button
                  key={time}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setDepartureLocal(getDefaultDateTimeLocal(time))}
                  className={`inline-flex h-10 items-center justify-center rounded-[12px] border text-[14px] font-bold transition-all ${
                    isSelected
                      ? "border-[#008F78] bg-[#008F78] text-[#FFFFFF] shadow-[0_2px_8px_rgba(0,143,120,0.28)] ring-2 ring-[#008F78]/30"
                      : "border-[#DCE5EE] bg-[#F2F6FA] text-[#182B43] hover:border-[#008F78]/50 hover:bg-[#DDF5EF]/60"
                  }`}
                >
                  {time}
                </button>
              );
            })}
          </div>
          <Input
            id="departure-time"
            type="datetime-local"
            required
            value={departureLocal}
            onChange={(e) => setDepartureLocal(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="proposed-fee">
            Số tiền đề xuất chia sẻ xăng xe (VNĐ)
          </Label>
          <div className="flex gap-2">
            <Input
              id="proposed-fee"
              type="number"
              min={0}
              step={1000}
              required
              value={proposedFee}
              onChange={(e) => setProposedFee(e.target.value)}
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => setProposedFee("0")}
              className="shrink-0"
            >
              0đ Miễn phí
            </Button>
          </div>
          <p className="text-xs italic text-[#60758A]">
            *Chủ xe tự nhập số tiền đề xuất chia sẻ xăng xe hoặc bấm 0đ Miễn phí
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="gender-filter">Đối tượng hiển thị</Label>
          <Select
            id="gender-filter"
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as GenderFilter)}
          >
            <option value="ALL">Tất cả sinh viên</option>
            <option value="SAME_GENDER">Chỉ bạn cùng giới</option>
          </Select>
          <p className="text-xs italic text-[#60758A]">
            *Chuyến gắn cờ Chỉ cùng giới sẽ tự động ẩn với tài khoản khác giới
          </p>
        </div>

        <div>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm font-bold text-[#182B43]">
            <Checkbox
              checked={hasExtraHelmet}
              onChange={(e) => setHasExtraHelmet(e.target.checked)}
            />
            <span>Có sẵn mũ bảo hiểm phụ cho bạn đi nhờ</span>
          </label>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ride-note">Ghi chú thêm (tùy chọn)</Label>
          <Input
            id="ride-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Đợi ở trạm xe buýt cổng chính..."
          />
          <p className="text-xs italic text-[#60758A]">
            *Mô tả ngắn vị trí đứng hoặc lưu ý giờ giấc cho bạn đồng hành
          </p>
        </div>

        <div className="space-y-1.5">
          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Đang đăng chuyến..." : "Đăng chuyến ngay"}
          </Button>
          <p className="text-xs italic text-[#60758A]">
            *Chuyến đi sẽ hiển thị ngay trên Bảng tin tìm chuyến nội khu
          </p>
        </div>

        {notice && (
          <div className="rounded-[12px] bg-[#DDF5EF] p-3 text-xs font-bold text-[#087F72]">
            {notice}
          </div>
        )}
      </form>

      {showDestMap && selectedDest && (
        <DestinationMapModal
          destination={selectedDest}
          origin={selectedOrigin}
          onClose={() => setShowDestMap(false)}
        />
      )}
    </Card>
  );
}
