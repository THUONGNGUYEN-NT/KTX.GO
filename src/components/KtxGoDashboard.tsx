"use client";

import { useState } from "react";
import { signOut } from "@/lib/services/auth";
import type { Hotspot, Profile, RideWithDriver } from "@/types/database";
import { RideFeed } from "@/components/RideFeed";
import { CreateRideForm } from "@/components/CreateRideForm";
import { PushSubscribeButton } from "@/components/PushSubscribeButton";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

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
  const [tab, setTab] = useState<"FEED" | "CREATE">("FEED");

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
    <div className="space-y-4">
      {/* User Summary Card */}
      <Card className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-[#0f172a]">
              {profile.full_name}
            </p>
            <p className="text-xs font-normal text-[#475569]">
              {profile.university} • {dormLabel}
            </p>
          </div>
          <Button
            variant="subtle"
            className="px-3 py-1.5"
            onClick={async () => {
              await signOut();
              onSignedOut?.();
            }}
          >
            Đăng xuất
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-[#f0fdfa] p-2.5">
            <p className="text-lg font-bold text-[#0f766e]">
              {profile.trust_score.toFixed(1)}
            </p>
            <p className="text-xs font-normal text-[#475569]">
              Điểm Uy Tín hệ thống
            </p>
          </div>
          <div className="rounded-lg bg-[#f1f5f9] p-2.5">
            <p className="text-lg font-bold text-[#0f172a]">
              {profile.rating_avg.toFixed(1)} sao
            </p>
            <p className="text-xs font-normal text-[#475569]">
              Đánh giá từ bạn đồng hành
            </p>
          </div>
        </div>

        <div className="space-y-1">
          <PushSubscribeButton />
          <p className="text-xs font-normal text-[#475569]">
            Nhận thông báo Web Push nếu tin nhắn đầu tiên trong Box Chat chưa đọc sau 3 phút.
          </p>
        </div>

        {isLocked && lockReason && (
          <div className="rounded-lg bg-[#ccf1eb] p-3 text-xs font-bold text-[#0f766e]">
            {lockReason}
          </div>
        )}
      </Card>

      {/* Mobile-first Tab Switcher */}
      <Card className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant={tab === "FEED" ? "primary" : "subtle"}
            onClick={() => setTab("FEED")}
            className="w-full"
          >
            Tìm chuyến đi
          </Button>
          <Button
            variant={tab === "CREATE" ? "primary" : "subtle"}
            onClick={() => setTab("CREATE")}
            className="w-full"
          >
            Đăng chuyến (Chủ xe)
          </Button>
        </div>
        <p className="text-xs font-normal text-[#475569]">
          Chuyển nhanh giữa chế độ Bạn đi nhờ và Chủ xe trong Làng Đại học.
        </p>
      </Card>

      {tab === "FEED" ? (
        <RideFeed initialRides={initialRides} hotspots={hotspots} />
      ) : (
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
    </div>
  );
}
