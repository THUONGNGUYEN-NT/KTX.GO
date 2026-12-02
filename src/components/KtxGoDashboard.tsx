"use client";

import { useState } from "react";
import Link from "next/link";
import { signOut } from "@/lib/services/auth";
import type { Hotspot, Profile, RideWithDriver } from "@/types/database";
import { RideFeed } from "@/components/RideFeed";
import { CreateRideForm } from "@/components/CreateRideForm";
import { ActivityHistory } from "@/components/ActivityHistory";
import { PushSubscribeButton } from "@/components/PushSubscribeButton";
import { PwaInstallGuide } from "@/components/PwaInstallGuide";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Search, PlusCircle, History, User } from "lucide-react";

interface KtxGoDashboardProps {
  profile: Profile;
  hotspots: Hotspot[];
  initialRides: RideWithDriver[];
  isLocked: boolean;
  lockReason?: string;
  onRefresh?: () => void;
  onSignedOut?: () => void;
}

export function KtxGoDashboard({
  profile,
  hotspots,
  initialRides,
  isLocked,
  lockReason,
  onRefresh,
  onSignedOut,
}: KtxGoDashboardProps) {
  const [tab, setTab] = useState<"FEED" | "CREATE" | "HISTORY" | "PROFILE">("FEED");

  const canPostRide =
    !isLocked &&
    Boolean(
      profile.license_plate &&
        profile.vehicle_desc &&
        profile.driver_safety_pledged
    );

  const dormLabel =
    profile.dorm_zone === "KHU_B"
      ? "KTX Khu B"
      : profile.dorm_zone === "KHU_A"
      ? "KTX Khu A"
      : "Khu A Mở rộng";

  return (
    <div className="space-y-4 pb-20">
      {isLocked && lockReason && (
        <div className="rounded-lg bg-[#ccf1eb] p-3 text-xs font-bold text-[#0f766e]">
          {lockReason}
        </div>
      )}

      {tab === "FEED" && (
        <RideFeed initialRides={initialRides} hotspots={hotspots} />
      )}

      {tab === "CREATE" && (
        <CreateRideForm
          hotspots={hotspots}
          canPostRide={canPostRide}
          lockReason={lockReason}
          onSuccess={() => {
            setTab("FEED");
            onRefresh?.();
          }}
        />
      )}

      {tab === "HISTORY" && <ActivityHistory />}

      {tab === "PROFILE" && (
        <div className="space-y-4">
          <Card className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[#0f172a]">
                {profile.full_name}
              </h2>
              <p className="text-xs font-normal text-[#475569]">
                {profile.university} • {dormLabel} • {profile.student_email}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-[#f0fdfa] p-3 space-y-0.5">
                <p className="text-lg font-bold text-[#0f766e]">
                  {profile.trust_score.toFixed(1)}
                </p>
                <p className="text-xs font-normal text-[#475569]">
                  Điểm Uy Tín hệ thống
                </p>
              </div>
              <div className="rounded-lg bg-[#f1f5f9] p-3 space-y-0.5">
                <p className="text-lg font-bold text-[#0f172a]">
                  {profile.rating_avg.toFixed(1)} sao
                </p>
                <p className="text-xs font-normal text-[#475569]">
                  Đánh giá ({profile.rating_count} lượt)
                </p>
              </div>
            </div>

            {profile.license_plate && (
              <div className="rounded-lg bg-[#f1f5f9] p-3 space-y-1">
                <p className="text-sm font-bold text-[#0f172a]">
                  Phương tiện: {profile.vehicle_desc} ({profile.license_plate})
                </p>
                <p className="text-xs font-normal text-[#475569]">
                  Đã xác nhận cam kết GPLX và Bảo hiểm TNDS bắt buộc.
                </p>
              </div>
            )}

            <div className="space-y-1">
              <PushSubscribeButton />
              <p className="text-xs font-normal text-[#475569]">
                Nhận thông báo Web Push nếu tin nhắn đầu tiên chưa đọc sau 3 phút.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/gps-test"
                className="inline-flex items-center justify-center rounded-lg bg-[#f1f5f9] px-3 py-2 text-xs font-bold text-[#0f172a]"
              >
                Đo GPS thực địa
              </Link>
              {profile.role === "ADMIN" ? (
                <Link
                  href="/admin"
                  className="inline-flex items-center justify-center rounded-lg bg-[#ccf1eb] px-3 py-2 text-xs font-bold text-[#0f766e]"
                >
                  Trang Admin
                </Link>
              ) : (
                <Button
                  variant="subtle"
                  onClick={async () => {
                    await signOut();
                    onSignedOut?.();
                  }}
                >
                  Đăng xuất
                </Button>
              )}
            </div>

            {profile.role === "ADMIN" && (
              <div className="space-y-1">
                <Button
                  variant="subtle"
                  className="w-full"
                  onClick={async () => {
                    await signOut();
                    onSignedOut?.();
                  }}
                >
                  Đăng xuất tài khoản
                </Button>
                <p className="text-xs font-normal text-[#475569]">
                  Thoát phiên đăng nhập trên thiết bị này.
                </p>
              </div>
            )}
          </Card>

          <PwaInstallGuide />
        </div>
      )}

      {/* Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Điều hướng chính"
        className="fixed bottom-0 left-0 right-0 z-20 bg-white px-4 py-2"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1.5">
          <Button
            variant={tab === "FEED" ? "primary" : "subtle"}
            onClick={() => setTab("FEED")}
            className="flex-col gap-0.5 px-1 py-2 text-xs"
          >
            <Search className="h-4 w-4" />
            <span>Tìm chuyến</span>
          </Button>
          <Button
            variant={tab === "CREATE" ? "primary" : "subtle"}
            onClick={() => setTab("CREATE")}
            className="flex-col gap-0.5 px-1 py-2 text-xs"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Đăng chuyến</span>
          </Button>
          <Button
            variant={tab === "HISTORY" ? "primary" : "subtle"}
            onClick={() => setTab("HISTORY")}
            className="flex-col gap-0.5 px-1 py-2 text-xs"
          >
            <History className="h-4 w-4" />
            <span>Lịch sử</span>
          </Button>
          <Button
            variant={tab === "PROFILE" ? "primary" : "subtle"}
            onClick={() => setTab("PROFILE")}
            className="flex-col gap-0.5 px-1 py-2 text-xs"
          >
            <User className="h-4 w-4" />
            <span>Cá nhân</span>
          </Button>
        </div>
      </nav>
    </div>
  );
}
