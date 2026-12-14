"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  getUserActivityHistory,
  type ActivityHistoryData,
} from "@/lib/services/history";
import { formatShortDateTime, getMatchStatusMeta } from "@/lib/utils/format";
import { fetchCallHistory, type CallRecord } from "@/lib/services/calls";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from "lucide-react";

function formatCallSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function ActivityHistory() {
  const [data, setData] = useState<ActivityHistoryData | null>(null);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [callUid, setCallUid] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    const [res, callRes] = await Promise.all([
      getUserActivityHistory(),
      fetchCallHistory(40),
    ]);
    setData(res);
    setCalls(callRes.calls);
    setCallUid(callRes.currentUserId);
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

                  const statusMeta = getMatchStatusMeta(c.match_status);

                  return (
                    <div
                      key={c.id}
                      className="rounded-lg bg-[#f1f5f9] p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-[#0f766e]">
                          {roleLabel}
                        </p>
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-bold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <p className="text-sm font-bold text-[#0f172a]">
                        {c.pickup.name} → {c.dropoff.name}
                      </p>

                      <p className="text-xs font-normal text-[#475569]">
                        Khởi hành: {formatShortDateTime(c.ride.departure_time)} • {myCheckin ? "Đã Check-in GPS" : "Chưa Check-in"}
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

          {/* Lịch sử cuộc gọi (Thoại & Video 1:1) */}
          <Card className="space-y-3 lg:col-span-2">
            <div className="space-y-0.5">
              <h3 className="text-base font-bold text-[#0f172a]">
                Lịch sử cuộc gọi ({calls.length})
              </h3>
              <p className="text-xs font-normal text-[#475569]">
                Lưu lại các cuộc gọi đi, cuộc gọi đến, cuộc gọi nhỡ, từ chối và máy bận giữa hai sinh viên.
              </p>
            </div>

            {calls.length === 0 ? (
              <p className="text-xs font-normal text-[#475569]">
                Chưa có cuộc gọi nào được ghi nhận.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {calls.map((c) => {
                  const isOutgoing = c.caller_id === callUid;
                  const otherName = isOutgoing
                    ? c.receiver_name || "Người nhận"
                    : c.caller_name || "Người gọi";
                  const isMissed =
                    c.call_status === "missed" ||
                    c.call_status === "rejected" ||
                    c.call_status === "busy" ||
                    c.call_status === "cancelled" ||
                    c.call_status === "failed";
                  const statusLabel =
                    c.call_status === "missed"
                      ? isOutgoing
                        ? "Không trả lời"
                        : "Cuộc gọi nhỡ"
                      : c.call_status === "rejected"
                        ? "Đã từ chối"
                        : c.call_status === "busy"
                          ? "Máy bận"
                          : c.call_status === "cancelled"
                            ? "Đã hủy"
                            : c.call_status === "failed"
                              ? "Lỗi kết nối"
                              : c.call_status === "ended"
                                ? `Đã gọi ${formatCallSec(c.duration_seconds)}`
                                : c.call_status;

                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-[#f1f5f9] p-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                            isMissed
                              ? "bg-rose-100 text-rose-600"
                              : "bg-[#ccf1eb] text-[#0f766e]"
                          }`}
                        >
                          {isMissed ? (
                            <PhoneMissed className="h-4 w-4" />
                          ) : isOutgoing ? (
                            <PhoneOutgoing className="h-4 w-4" />
                          ) : (
                            <PhoneIncoming className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#0f172a]">
                            {otherName}
                          </p>
                          <p className="inline-flex items-center gap-1 text-xs text-[#475569]">
                            {c.call_type === "video" ? (
                              <Video className="h-3 w-3 text-[#0f766e]" />
                            ) : (
                              <Phone className="h-3 w-3 text-[#0f766e]" />
                            )}
                            <span>
                              {c.call_type === "video" ? "Video" : "Thoại"} • {statusLabel}
                            </span>
                          </p>
                          <p className="text-[11px] text-[#60758A]">
                            {new Date(c.created_at).toLocaleString("vi-VN")}
                          </p>
                        </div>
                      </div>
                      <Link
                        href={`/chat?id=${c.conversation_id}`}
                        className="shrink-0 rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-[#0f766e] hover:bg-[#ccf1eb]"
                      >
                        Mở chat
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
