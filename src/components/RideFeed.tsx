"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { filterRides } from "@/lib/services/rides";
import { startOrGetConversation } from "@/lib/services/chat";
import type { Hotspot, RideWithDriver } from "@/types/database";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";

interface RideFeedProps {
  initialRides: RideWithDriver[];
  hotspots: Hotspot[];
}

export function RideFeed({ initialRides, hotspots }: RideFeedProps) {
  const router = useRouter();
  const [rides, setRides] = useState<RideWithDriver[]>(initialRides);
  const [originFilter, setOriginFilter] = useState<string>("");
  const [destFilter, setDestFilter] = useState<string>("");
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

    const res = await filterRides({
      originHotspotId: Number(originFilter),
      destHotspotId: Number(destFilter),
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
    <div className="space-y-4">
      <Card>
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
        <div className="space-y-3">
          {rides.map((ride) => {
            const isOnRoute = ride.match_priority === 2 || ride.match_priority === 3;
            const feeLabel =
              ride.proposed_fee === 0
                ? "0đ (Miễn phí)"
                : `${ride.proposed_fee.toLocaleString("vi-VN")}đ`;

            return (
              <Card key={ride.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#0f172a]">
                      {ride.driver.full_name}
                    </p>
                    <p className="text-xs font-normal text-[#475569]">
                      {ride.driver.university} • Uy tín {ride.driver.trust_score.toFixed(1)} • Đánh giá {ride.driver.rating_avg.toFixed(1)} sao
                    </p>
                  </div>
                  <div className="rounded-md bg-[#ccf1eb] px-2.5 py-1 text-sm font-bold text-[#0f766e]">
                    {feeLabel}
                  </div>
                </div>

                <div className="rounded-lg bg-[#f1f5f9] p-3 space-y-1">
                  <p className="text-sm font-bold text-[#0f172a]">
                    {ride.origin_hotspot.name} -&gt; {ride.dest_hotspot.name}
                  </p>
                  <p className="text-xs font-normal text-[#475569]">
                    Khởi hành: {new Date(ride.departure_time).toLocaleString("vi-VN")}
                  </p>
                </div>

                {isOnRoute && (
                  <div className="rounded-md bg-[#f0fdfa] px-2.5 py-1.5 text-xs font-bold text-[#0f766e]">
                    Đi ngang qua tuyến của bạn (khớp dọc lộ trình)
                  </div>
                )}

                <div className="space-y-1">
                  <p className="text-xs font-normal text-[#475569]">
                    Xe: {ride.driver.vehicle_desc || "Xe máy"} ({ride.driver.license_plate || "Chưa rõ"}) • {ride.has_extra_helmet ? "Có mũ bảo hiểm phụ" : "Không có mũ phụ"}
                  </p>
                  {ride.note && (
                    <p className="text-xs font-normal text-[#475569]">
                      Ghi chú: {ride.note}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Button
                    className="w-full"
                    onClick={() => handleOpenChat(ride)}
                  >
                    Nhắn tin trao đổi
                  </Button>
                  <p className="text-xs font-normal text-[#475569]">
                    Trao đổi trực tiếp qua Box Chat 1-1 trước khi bấm Chốt chuyến 2 chiều.
                  </p>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
