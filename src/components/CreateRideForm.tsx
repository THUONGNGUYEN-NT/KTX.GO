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
  onGoToVehicleProfile?: () => void;
  onSuccess?: () => void;
}

const QUICK_FEES = [0, 5000, 8000, 10000, 15000];

function getDefaultDateTimeLocal(shiftTime?: string): { value: string; isTomorrow: boolean } {
  const now = new Date();
  if (shiftTime) {
    const [hhStr, mmStr] = shiftTime.split(":");
    const target = new Date(now);
    target.setHours(Number(hhStr), Number(mmStr), 0, 0);
    let isTomorrow = false;
    // Nếu giờ chọn nhanh đã qua hôm nay, tự động chuyển sang ngày mai (#9)
    if (target.getTime() <= now.getTime() + 60_000) {
      target.setDate(target.getDate() + 1);
      isTomorrow = true;
    }
    const yyyy = target.getFullYear();
    const mm = String(target.getMonth() + 1).padStart(2, "0");
    const dd = String(target.getDate()).padStart(2, "0");
    return { value: `${yyyy}-${mm}-${dd}T${shiftTime}`, isTomorrow };
  }
  const nextHour = new Date(now.getTime() + 60 * 60_000);
  const yyyy = nextHour.getFullYear();
  const mm = String(nextHour.getMonth() + 1).padStart(2, "0");
  const dd = String(nextHour.getDate()).padStart(2, "0");
  const hh = String(nextHour.getHours()).padStart(2, "0");
  const min = String(nextHour.getMinutes()).padStart(2, "0");
  return { value: `${yyyy}-${mm}-${dd}T${hh}:${min}`, isTomorrow: false };
}

export function CreateRideForm({
  hotspots,
  canPostRide,
  lockReason,
  onGoToVehicleProfile,
  onSuccess,
}: CreateRideFormProps) {
  const [originId, setOriginId] = useState<number>(hotspots[0]?.id ?? 1);
  const [destId, setDestId] = useState<number>(hotspots[6]?.id ?? 7);
  const [departureLocal, setDepartureLocal] = useState<string>(
    () => getDefaultDateTimeLocal().value
  );
  const [proposedFee, setProposedFee] = useState<string>("5000");
  const [genderFilter, setGenderFilter] = useState<GenderFilter>("ALL");
  const [hasExtraHelmet, setHasExtraHelmet] = useState<boolean>(true);
  const [note, setNote] = useState<string>("");
  const [notice, setNotice] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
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
    return routeHotspotIds.map((id) => map.get(id) || `#${id}`).join(" → ");
  }, [hotspots, routeHotspotIds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setNotice(null);
    setIsError(false);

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

    setIsError(!res.ok);
    setNotice(res.message);
    setLoading(false);
    if (res.ok && onSuccess) {
      onSuccess();
    }
  };

  if (!canPostRide) {
    return (
      <Card className="space-y-4">
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-[#182B43]">Đăng chuyến mới</h2>
          <p className="text-sm font-normal text-[#475569]">
            {lockReason ||
              "Bạn cần khai báo Biển số xe, Loại xe, Màu sắc và nộp ảnh GPLX, Cà vẹt xe, CCCD trong mục Cá nhân (được Cán bộ phê duyệt) để đăng chuyến."}
          </p>
        </div>
        <div className="rounded-[12px] border border-[#E2EAF2] bg-[#F2F6FA] p-3.5 text-xs text-[#182B43] space-y-1.5">
          <p className="font-bold">Các bước mở quyền Chủ xe:</p>
          <ul className="list-disc pl-4 space-y-1 text-[#475569]">
            <li>Điền Biển số, Loại xe, Màu xe, Số đăng ký xe và Số GPLX.</li>
            <li>Tải lên đủ 3 ảnh rõ nét: GPLX, Cà vẹt xe và CCCD.</li>
            <li>Bấm gửi và chờ Cán bộ quản lý KTX phê duyệt.</li>
          </ul>
        </div>
        {onGoToVehicleProfile && (
          <Button type="button" onClick={onGoToVehicleProfile} className="w-full">
            Khai báo / Kiểm tra hồ sơ xe ngay
          </Button>
        )}
        <p className="text-xs font-normal text-[#60758A]">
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
              const shiftInfo = getDefaultDateTimeLocal(time);
              return (
                <button
                  key={time}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setDepartureLocal(shiftInfo.value)}
                  className={`inline-flex flex-col items-center justify-center rounded-[12px] border py-1.5 text-[14px] font-bold transition-all ${
                    isSelected
                      ? "border-[#008F78] bg-[#008F78] text-[#FFFFFF] shadow-[0_2px_8px_rgba(0,143,120,0.28)] ring-2 ring-[#008F78]/30"
                      : "border-[#DCE5EE] bg-[#F2F6FA] text-[#182B43] hover:border-[#008F78]/50 hover:bg-[#DDF5EF]/60"
                  }`}
                >
                  <span>{time}</span>
                  {shiftInfo.isTomorrow && (
                    <span
                      className={`text-[10px] font-semibold leading-tight ${
                        isSelected ? "text-white/90" : "text-[#60758A]"
                      }`}
                    >
                      Ngày mai
                    </span>
                  )}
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
            Số tiền đề xuất chia sẻ chi phí (VNĐ)
          </Label>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_FEES.map((fee) => {
              const active = Number(proposedFee) === fee;
              return (
                <button
                  key={fee}
                  type="button"
                  onClick={() => setProposedFee(String(fee))}
                  className={`rounded-[10px] border px-2.5 py-1 text-xs font-bold transition-colors ${
                    active
                      ? "border-[#008F78] bg-[#008F78] text-white"
                      : "border-[#DCE5EE] bg-[#F2F6FA] text-[#182B43] hover:bg-[#DDF5EF]/60"
                  }`}
                >
                  {fee === 0 ? "0đ Miễn phí" : `${fee.toLocaleString("vi-VN")}đ`}
                </button>
              );
            })}
          </div>
          <Input
            id="proposed-fee"
            type="number"
            min={0}
            step={1000}
            required
            value={proposedFee}
            onChange={(e) => setProposedFee(e.target.value)}
          />
          <p className="text-xs italic text-[#60758A]">
            *Chủ xe tự nhập số tiền đề xuất chia sẻ chi phí hoặc bấm 0đ Miễn phí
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
          <div
            className={`rounded-[12px] p-3 text-xs font-bold ${
              isError
                ? "border border-[#E76F75]/40 bg-[#E76F75]/15 text-[#C8434A]"
                : "bg-[#DDF5EF] text-[#087F72]"
            }`}
          >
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
