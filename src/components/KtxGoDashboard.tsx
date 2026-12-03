"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { signOut } from "@/lib/services/auth";
import { getUserInbox } from "@/lib/services/inbox";
import { playMessageSound } from "@/lib/utils/sound";
import type { Hotspot, Profile, RideWithDriver } from "@/types/database";
import { RideFeed } from "@/components/RideFeed";
import { CreateRideForm } from "@/components/CreateRideForm";
import { ChatInbox } from "@/components/ChatInbox";
import { ActivityHistory } from "@/components/ActivityHistory";
import { KtxAiAssistant } from "@/components/KtxAiAssistant";
import { PushSubscribeButton } from "@/components/PushSubscribeButton";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Search,
  PlusCircle,
  MessageSquare,
  History,
  Bot,
  User,
} from "lucide-react";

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
  const [tab, setTab] = useState<
    "FEED" | "CREATE" | "INBOX" | "HISTORY" | "AI" | "PROFILE"
  >("FEED");
  const [unreadTotal, setUnreadTotal] = useState<number>(0);

  const refreshUnread = useCallback(async () => {
    const res = await getUserInbox();
    if (res) {
      setUnreadTotal((prev) => {
        if (res.totalUnread > prev) {
          playMessageSound();
        }
        return res.totalUnread;
      });
    }
  }, []);

  useEffect(() => {
    refreshUnread();
    const supabase = createClient();

    const channel = supabase
      .channel(`ktxgo-badge-${profile.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        () => {
          refreshUnread();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversations" },
        () => {
          refreshUnread();
        }
      )
      .subscribe();

    const poll = setInterval(refreshUnread, 6000);
    return () => {
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [profile.id, refreshUnread]);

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
    <div className="space-y-6">
      {/* Web Top Navigation Bar */}
      <Card className="space-y-2">
        <nav aria-label="Điều hướng chính" className="grid grid-cols-2 gap-2 sm:grid-cols-6">
          <Button
            variant={tab === "FEED" ? "primary" : "subtle"}
            onClick={() => setTab("FEED")}
            className="w-full"
          >
            <Search className="h-4 w-4" />
            <span>Tìm chuyến</span>
          </Button>
          <Button
            variant={tab === "CREATE" ? "primary" : "subtle"}
            onClick={() => setTab("CREATE")}
            className="w-full"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Đăng chuyến</span>
          </Button>
          <Button
            variant={tab === "INBOX" ? "primary" : "subtle"}
            onClick={() => setTab("INBOX")}
            className="w-full"
          >
            <MessageSquare className="h-4 w-4" />
            <span>{unreadTotal > 0 ? `Chat (${unreadTotal})` : "Chat"}</span>
          </Button>
          <Button
            variant={tab === "HISTORY" ? "primary" : "subtle"}
            onClick={() => setTab("HISTORY")}
            className="w-full"
          >
            <History className="h-4 w-4" />
            <span>Lịch sử</span>
          </Button>
          <Button
            variant={tab === "AI" ? "primary" : "subtle"}
            onClick={() => setTab("AI")}
            className="w-full"
          >
            <Bot className="h-4 w-4" />
            <span>Trợ lý AI</span>
          </Button>
          <Button
            variant={tab === "PROFILE" ? "primary" : "subtle"}
            onClick={() => setTab("PROFILE")}
            className="w-full"
          >
            <User className="h-4 w-4" />
            <span>Cá nhân</span>
          </Button>
        </nav>
        <p className="text-xs font-normal text-[#475569]">
          Chuyển nhanh giữa các mục Tìm chuyến, Đăng chuyến, Hộp thư Chat 1-1, Lịch sử và Hồ sơ cá nhân.
        </p>
      </Card>

      {isLocked && lockReason && (
        <div className="rounded-lg bg-[#ccf1eb] p-3 text-xs font-bold text-[#0f766e]">
          {lockReason}
        </div>
      )}

      {tab === "FEED" && (
        <RideFeed initialRides={initialRides} hotspots={hotspots} />
      )}

      {tab === "CREATE" && (
        <div className="mx-auto max-w-2xl">
          <CreateRideForm
            hotspots={hotspots}
            canPostRide={canPostRide}
            lockReason={lockReason}
            onSuccess={() => {
              setTab("FEED");
              onRefresh?.();
            }}
          />
        </div>
      )}

      {tab === "INBOX" && <ChatInbox onUnreadChange={setUnreadTotal} />}

      {tab === "HISTORY" && <ActivityHistory />}

      {tab === "AI" && <KtxAiAssistant />}

      {tab === "PROFILE" && (
        <div className="mx-auto max-w-2xl">
          <Card className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[#0f172a]">
                {profile.full_name}
              </h2>
              <p className="text-xs font-normal text-[#475569]">
                {profile.university} • {dormLabel} • {profile.student_email}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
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
                Nhận thông báo trình duyệt nếu tin nhắn đầu tiên chưa đọc sau 3 phút.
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
                  Thoát phiên đăng nhập trên trình duyệt này.
                </p>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
