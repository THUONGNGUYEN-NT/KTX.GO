"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  getUserActivityHistory,
  type ActivityHistoryData,
} from "@/lib/services/history";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function ActivityHistory() {
  const [data, setData] = useState<ActivityHistoryData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    const res = await getUserActivityHistory();
    setData(res);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <div className="space-y-4">
      <Card className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-[#0f172a]">
            Lịch sử hoạt động
          </h2>
          <Button variant="subtle" onClick={loadHistory} className="px-3 py-1.5">
            Làm mới
          </Button>
        </div>
        <p className="text-xs font-normal text-[#475569]">
          Lưu lại toàn bộ nhật ký ghép chuyến, trạng thái Check-in GPS, hủy chuyến và các chuyến bạn đã đăng.
        </p>
      </Card>

      {loading ? (
        <Card className="space-y-1">
          <p className="text-sm font-bold text-[#0f172a]">
            Đang tải nhật ký hoạt động...
          </p>
          <p className="text-xs font-normal text-[#475569]">
            Đồng bộ dữ liệu lịch sử từ Supabase.
          </p>
        </Card>
      ) : !data ? (
        <Card>
          <p className="text-sm font-bold text-[#0f172a]">
            Không thể tải lịch sử hoạt động.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start">
          {/* Nhật ký Ghép chuyến & Trao đổi */}
          <Card className="space-y-3">
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-[#0f172a]">
                Nhật ký ghép chuyến ({data.conversations.length})
              </h3>
              <p className="text-xs font-normal text-[#475569]">
                Các phiên trao đổi 1-1, chốt chuyến và kết quả hoàn thành.
              </p>
            </div>

            {data.conversations.length === 0 ? (
              <p className="text-xs font-normal text-[#475569]">
                Bạn chưa có cuộc trao đổi hoặc ghép chuyến nào.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.conversations.map((c) => {
                  const isDriver = c.driver_id === data.currentUserId;
                  const roleLabel = isDriver ? "Vai trò: Chủ xe" : "Vai trò: Bạn đi nhờ";
                  const myCheckin = isDriver
                    ? c.driver_checkin_at
                    : c.passenger_checkin_at;

                  return (
                    <div
                      key={c.id}
                      className="rounded-lg bg-[#f1f5f9] p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-[#0f766e]">
                          {roleLabel}
                        </p>
                        <span className="rounded-md bg-[#ccf1eb] px-2 py-0.5 text-xs font-bold text-[#0f766e]">
                          {c.match_status}
                        </span>
                      </div>

                      <p className="text-sm font-bold text-[#0f172a]">
                        {c.pickup.name} -&gt; {c.dropoff.name}
                      </p>

                      <p className="text-xs font-normal text-[#475569]">
                        Khởi hành: {new Date(c.ride.departure_time).toLocaleString("vi-VN")} • {myCheckin ? "Đã Check-in GPS" : "Chưa Check-in"}
                        {c.cancel_tier ? ` • Mốc hủy: ${c.cancel_tier}` : ""}
                      </p>

                      <Link
                        href={`/chat?id=${c.id}`}
                        className="inline-flex w-full items-center justify-center rounded-lg bg-[#0f766e] px-3 py-2 text-xs font-bold text-white"
                      >
                        Mở Box Chat / Chi tiết
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Nhật ký Chuyến đã đăng (Chủ xe) */}
          <Card className="space-y-3">
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-[#0f172a]">
                Chuyến xe bạn đã đăng ({data.driverRides.length})
              </h3>
              <p className="text-xs font-normal text-[#475569]">
                Lịch sử các chuyến đi bạn tạo với tư cách Chủ xe.
              </p>
            </div>

            {data.driverRides.length === 0 ? (
              <p className="text-xs font-normal text-[#475569]">
                Bạn chưa đăng chuyến xe nào.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.driverRides.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-lg bg-[#f0fdfa] p-3 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-[#0f172a]">
                        {r.origin_hotspot.name} -&gt; {r.dest_hotspot.name}
                      </p>
                      <span className="rounded-md bg-[#ccf1eb] px-2 py-0.5 text-xs font-bold text-[#0f766e]">
                        {r.status}
                      </span>
                    </div>
                    <p className="text-xs font-normal text-[#475569]">
                      Giờ đi: {new Date(r.departure_time).toLocaleString("vi-VN")} • Đề xuất:{" "}
                      {r.proposed_fee === 0
                        ? "0đ (Miễn phí)"
                        : `${r.proposed_fee.toLocaleString("vi-VN")}đ`}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
