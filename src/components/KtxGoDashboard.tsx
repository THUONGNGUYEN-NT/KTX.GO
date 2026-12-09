"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { signOut } from "@/lib/services/auth";
import { getUserInbox } from "@/lib/services/inbox";
import { sendMessage } from "@/lib/services/chat";
import { playMessageSound, startRingtone, stopRingtone } from "@/lib/utils/sound";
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
  ArrowLeft,
  Search,
  PlusCircle,
  MessageSquare,
  History,
  Bot,
  User,
  Camera,
  Trash2,
  UserCog,
  Bike,
  KeyRound,
  Star,
  Phone,
  PhoneOff,
  ShieldCheck,
  LogOut,
} from "lucide-react";
import {
  changePersonalPassword,
  getLocalSessionToken,
  updateDriverVehicle,
  updatePersonalProfile,
} from "@/lib/services/auth";
import { UNIVERSITIES } from "@/lib/constants/domains";
import type { DormZone, Gender } from "@/types/database";

export type DashboardTab =
  | "FEED"
  | "CREATE"
  | "INBOX"
  | "HISTORY"
  | "AI"
  | "PROFILE";

interface KtxGoDashboardProps {
  profile: Profile;
  hotspots: Hotspot[];
  initialRides: RideWithDriver[];
  isLocked: boolean;
  lockReason?: string;
  activeTab?: DashboardTab;
  onTabChange?: (tab: DashboardTab) => void;
  onRefresh?: () => void;
  onSignedOut?: () => void;
}

export function KtxGoDashboard({
  profile,
  hotspots,
  initialRides,
  isLocked,
  lockReason,
  activeTab,
  onTabChange,
  onRefresh,
  onSignedOut,
}: KtxGoDashboardProps) {
  const router = useRouter();
  const [internalTab, setInternalTab] = useState<DashboardTab>("FEED");
  const tab = activeTab ?? internalTab;
  const setTab = (next: DashboardTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [unreadTotal, setUnreadTotal] = useState<number>(0);
  const [incomingCallConvId, setIncomingCallConvId] = useState<string | null>(null);

  // Profile edit state
  const [fullName, setFullName] = useState(profile.full_name);
  const [university, setUniversity] = useState(
    UNIVERSITIES.includes(profile.university as (typeof UNIVERSITIES)[number])
      ? profile.university
      : UNIVERSITIES[0]
  );
  const [dormZone, setDormZone] = useState<DormZone>(
    profile.dorm_zone === "KHU_A" ? "KHU_A" : "KHU_B"
  );
  const [gender, setGender] = useState<Gender>(profile.gender);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatar_url ?? null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  // Vehicle edit state
  const [licensePlate, setLicensePlate] = useState(profile.license_plate || "");
  const [vehicleDesc, setVehicleDesc] = useState(profile.vehicle_desc || "");
  const [pledged, setPledged] = useState(profile.driver_safety_pledged);
  const [savingVehicle, setSavingVehicle] = useState(false);
  const [vehicleNotice, setVehicleNotice] = useState<string | null>(null);

  // Password change state
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPass, setSavingPass] = useState(false);
  const [passNotice, setPassNotice] = useState<string | null>(null);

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

    const callChannel = supabase
      .channel(`user-call-${profile.id}`)
      .on("broadcast", { event: "incoming-call" }, ({ payload }) => {
        if (payload?.conversationId && payload.from !== profile.id) {
          setIncomingCallConvId(payload.conversationId);
          startRingtone();
        }
      })
      .subscribe();

    const sessionChannel = supabase
      .channel(`ktxgo-single-session-${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${profile.id}`,
        },
        async (payload) => {
          const nextToken = (payload.new as { active_session_token?: string | null })
            ?.active_session_token;
          const localToken = getLocalSessionToken();
          if (nextToken && localToken && nextToken !== localToken) {
            stopRingtone();
            await signOut();
            window.alert(
              "Tài khoản đã được đăng nhập trên thiết bị khác. Phiên trên thiết bị này sẽ tự động đăng xuất."
            );
            onSignedOut?.();
          }
        }
      )
      .subscribe();

    const poll = setInterval(refreshUnread, 6000);
    return () => {
      clearInterval(poll);
      stopRingtone();
      supabase.removeChannel(channel);
      supabase.removeChannel(callChannel);
      supabase.removeChannel(sessionChannel);
    };
  }, [profile.id, refreshUnread, onSignedOut]);

  const canPostRide =
    !isLocked &&
    Boolean(
      profile.license_plate &&
        profile.vehicle_desc &&
        profile.driver_safety_pledged
    );

  const dormLabel = dormZone === "KHU_B" ? "KTX Khu B" : "KTX Khu A";

  function handleAvatarFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(256 / img.width, 256 / img.height, 1);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setAvatarUrl(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  }

  const BASE_PATH = process.env.NODE_ENV === "production" ? "/KTX.GO" : "";

  const navItems: {
    id: DashboardTab;
    label: string;
    mobileLabel: string;
    icon: typeof Search;
    badge?: number;
  }[] = [
    { id: "FEED", label: "Tìm chuyến", mobileLabel: "Tìm", icon: Search },
    { id: "CREATE", label: "Đăng chuyến", mobileLabel: "Đăng", icon: PlusCircle },
    {
      id: "INBOX",
      label: "Chat",
      mobileLabel: "Chat",
      icon: MessageSquare,
      badge: unreadTotal > 0 ? unreadTotal : undefined,
    },
    { id: "HISTORY", label: "Lịch sử", mobileLabel: "Lịch sử", icon: History },
    { id: "AI", label: "Trợ lý AI", mobileLabel: "AI", icon: Bot },
    { id: "PROFILE", label: "Cá nhân", mobileLabel: "Cá nhân", icon: User },
  ];

  const handleTopBack = () => {
    if (tab !== "FEED") {
      setTab("FEED");
    } else if (typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
    }
  };

  return (
    <div className="flex min-h-screen bg-[#F2F6FA] text-[#182B43]">
      {/* LEFT SIDEBAR (Desktop lg+) */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[236px] lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-[#E2EAF2] lg:bg-[#FFFFFF]">
        <div className="p-5">
          {/* Brand Logo */}
          <div className="flex items-center gap-2.5 pb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#008F78] text-[#FFFFFF]">
              <Bike className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold leading-none tracking-tight text-[#008F78]">
                KTXGo
              </h1>
              <p className="mt-1 text-[11px] leading-tight text-[#60758A]">
                Cùng đi xa hơn trong Làng Đại học
              </p>
            </div>
          </div>

          {/* Vertical Nav */}
          <nav aria-label="Điều hướng bên trái" className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-[12px] px-3.5 py-2.5 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008F78]/30 ${
                    active
                      ? "bg-[#DDF5EF] text-[#008F78]"
                      : "text-[#60758A] hover:bg-[#F2F6FA] hover:text-[#182B43]"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge && (
                    <span className="rounded-full bg-[#008F78] px-2 py-0.5 text-[11px] font-bold text-[#FFFFFF]">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
            {profile.role === "ADMIN" && (
              <Link
                href="/admin"
                className="mt-2 flex w-full items-center justify-between rounded-[12px] border border-[#C3EAE0] bg-[#DDF5EF]/70 px-3.5 py-2.5 text-[14px] font-bold text-[#008F78] transition-colors hover:bg-[#DDF5EF]"
              >
                <span className="flex items-center gap-3">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>Quản trị (Admin)</span>
                </span>
              </Link>
            )}
          </nav>
        </div>

        {/* Bottom Campus Photo Card & Student Logout Button */}
        <div className="space-y-3 border-t border-[#EEF2F6] p-4">
          <div className="overflow-hidden rounded-[14px] border border-[#E2EAF2] bg-[#F2F6FA]">
            <img
              src={`${BASE_PATH}/images/ktx-dhqg.jpg?v=2`}
              alt="Ký túc xá ĐHQG-HCM"
              className="h-24 w-full object-cover"
            />
            <div className="px-3 py-2">
              <p className="text-[11px] font-semibold text-[#182B43]">
                KTX Khu A &amp; Khu B
              </p>
              <p className="text-[10px] text-[#60758A]">
                Nội khu ĐHQG TP.HCM
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={async () => {
              await signOut();
              onSignedOut?.();
            }}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-[12px] border border-[#E76F75]/35 bg-[#FFFFFF] px-3.5 text-[13.5px] font-semibold text-[#C8434A] transition-colors hover:bg-[#E76F75]/10"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* RIGHT MAIN CANVAS */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-8">
        {/* TOP HEADER BAR */}
        <header className="sticky top-0 z-30 border-b border-[#E2EAF2] bg-[#F2F6FA]/95 px-4 py-3 sm:px-6">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            {/* Left: Back Arrow + Mobile Brand */}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleTopBack}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#E2EAF2] bg-[#FFFFFF] text-[#182B43] shadow-[0_1px_2px_rgba(24,43,67,0.04)] transition-colors hover:bg-[#DDF5EF] hover:text-[#008F78] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008F78]/30"
                title="Quay lại"
                aria-label="Quay lại"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2 lg:hidden">
                <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#008F78] text-[#FFFFFF]">
                  <Bike className="h-4 w-4" />
                </div>
                <span className="text-base font-bold text-[#182B43]">KTXGo</span>
              </div>
            </div>

            {/* Center: Desktop Top Tabs (like reference mockup) */}
            <nav
              aria-label="Điều hướng trên cùng"
              className="hidden items-center gap-1 rounded-full border border-[#E2EAF2] bg-[#FFFFFF] p-1 shadow-[0_1px_3px_rgba(24,43,67,0.05)] md:flex"
            >
              {navItems.slice(0, 5).map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                      active
                        ? "bg-[#DDF5EF] text-[#008F78]"
                        : "text-[#60758A] hover:bg-[#F2F6FA] hover:text-[#182B43]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                    {item.badge && (
                      <span className="rounded-full bg-[#008F78] px-1.5 py-0.5 text-[10px] font-bold text-[#FFFFFF]">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Right: User Account Pill */}
            <button
              type="button"
              onClick={() => setTab("PROFILE")}
              className="flex items-center gap-2.5 rounded-full border border-[#E2EAF2] bg-[#FFFFFF] py-1 pl-1.5 pr-3.5 shadow-[0_1px_3px_rgba(24,43,67,0.05)] transition-colors hover:border-[#008F78]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008F78]/30"
            >
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  className="h-8 w-8 rounded-full border border-[#E2EAF2] object-cover"
                />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#DDF5EF] text-xs font-bold text-[#008F78]">
                  {profile.full_name.trim().charAt(0).toUpperCase()}
                </div>
              )}
              <div className="text-left">
                <p className="max-w-[110px] truncate text-xs font-bold text-[#182B43]">
                  {profile.full_name}
                </p>
                <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#182B43]">
                  <Star className="h-3 w-3 fill-[#F4B942] text-[#F4B942]" />
                  <span>{profile.rating_avg.toFixed(1)}</span>
                </p>
              </div>
            </button>
          </div>
        </header>

        {/* MAIN CONTENT CONTAINER */}
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-5 sm:px-6">
          {incomingCallConvId && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-gradient-to-b from-[#0b3b36] via-[#0f172a] to-[#020617] px-6 py-12 text-white backdrop-blur-md">
          <p className="text-xs font-bold uppercase tracking-wider text-[#5eead4]">
            KTXGo Voice Call
          </p>

          <div className="flex flex-col items-center space-y-5 text-center">
            <div className="relative flex items-center justify-center">
              <span className="absolute h-36 w-36 animate-ping rounded-full bg-[#14b8a6]/25" />
              <span className="absolute h-32 w-32 animate-pulse rounded-full bg-[#14b8a6]/30" />
              <div className="relative flex h-28 w-28 items-center justify-center rounded-full border-4 border-[#2dd4bf]/60 bg-[#0f766e] shadow-2xl">
                <User className="h-14 w-14 text-white" />
              </div>
            </div>
            <div className="space-y-1.5">
              <h2 className="text-2xl font-bold tracking-tight">
                Cuộc gọi thoại đến
              </h2>
              <p className="text-sm font-medium text-[#99f6e4]">
                Bạn đồng hành đang gọi qua ID tài khoản KTXGo...
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-10 pb-4">
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  stopRingtone();
                  const id = incomingCallConvId;
                  setIncomingCallConvId(null);
                  const supabase = createClient();
                  const ch = supabase.channel(`webrtc-call-${id}`);
                  ch.subscribe((status) => {
                    if (status === "SUBSCRIBED") {
                      ch.send({
                        type: "broadcast",
                        event: "webrtc-signal",
                        payload: { type: "call-end", from: profile.id },
                      });
                      setTimeout(() => supabase.removeChannel(ch), 1200);
                    }
                  });
                  await sendMessage(id, "📞 Đã từ chối cuộc gọi thoại");
                }}
                className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg transition hover:bg-rose-500 active:scale-95"
                aria-label="Từ chối"
              >
                <PhoneOff className="h-7 w-7" />
              </button>
              <span className="text-xs font-medium text-slate-200">Từ chối</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  stopRingtone();
                  const id = incomingCallConvId;
                  setIncomingCallConvId(null);
                  router.push(`/chat?id=${id}`);
                }}
                className="flex h-16 w-16 animate-bounce items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg transition hover:bg-emerald-400 active:scale-95"
                aria-label="Mở Box Chat & Nghe"
              >
                <Phone className="h-7 w-7" />
              </button>
              <span className="text-xs font-medium text-emerald-200">Nghe máy</span>
            </div>
          </div>
        </div>
      )}

      {isLocked && lockReason && (
            <div className="rounded-[12px] border border-[#E76F75]/40 bg-[#E76F75]/15 p-3.5 text-sm font-semibold text-[#C8434A]">
              {lockReason}
            </div>
          )}

      {tab === "FEED" && (
        <RideFeed
          initialRides={initialRides}
          hotspots={hotspots}
          currentUserId={profile.id}
          onRideMutated={onRefresh}
        />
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
        <div className="mx-auto max-w-2xl space-y-4">
          {/* Header + Avatar */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <label className="relative cursor-pointer">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={fullName}
                      className="h-14 w-14 rounded-full border-2 border-[#0f766e]/30 object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#ccf1eb] text-xl font-bold text-[#0f766e]">
                      {(fullName || profile.full_name).trim().charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-[#0f766e] text-white shadow">
                    <Camera className="h-3 w-3" />
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleAvatarFile(f);
                    }}
                  />
                </label>
                <div>
                  <h2 className="text-lg font-bold text-[#0f172a]">
                    {fullName || profile.full_name}
                  </h2>
                  <p className="text-xs font-normal text-[#475569]">
                    {university} • {dormLabel} • {profile.student_email}
                  </p>
                </div>
              </div>
              <div className="rounded-xl bg-[#f0fdfa] px-3 py-2 text-center">
                <p className="inline-flex items-center gap-1 text-sm font-bold text-[#0f766e]">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                  {profile.trust_score.toFixed(1)}
                </p>
                <p className="text-[11px] text-[#475569]">Uy tín</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#f0fdfa] p-3">
                <p className="text-base font-bold text-[#0f766e]">
                  {profile.rating_avg.toFixed(1)} sao
                </p>
                <p className="text-xs text-[#475569]">
                  Đánh giá ({profile.rating_count} lượt)
                </p>
              </div>
              <div className="rounded-xl bg-[#f1f5f9] p-3">
                <p className="text-base font-bold text-[#0f172a]">
                  {profile.no_show_count} lần
                </p>
                <p className="text-xs text-[#475569]">Lỗi bỏ hẹn (No-Show)</p>
              </div>
            </div>

            {/* Đưa Lịch sử & Quản lý tin đã đăng lên đầu trang Hồ sơ */}
            <Button
              variant="secondary"
              onClick={() => setTab("HISTORY")}
              className="w-full"
            >
              <History className="h-4 w-4" />
              <span>Lịch sử &amp; Quản lý tin đã đăng</span>
            </Button>
          </Card>

          {/* Chỉnh sửa thông tin cá nhân & Avatar */}
          <Card>
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingProfile(true);
                setProfileNotice(null);
                const res = await updatePersonalProfile({
                  fullName,
                  university,
                  dormZone,
                  gender,
                  avatarUrl,
                });
                setSavingProfile(false);
                setProfileNotice(res.message);
                if (res.ok) onRefresh?.();
              }}
            >
              <div className="flex items-center justify-between">
                <h3 className="inline-flex items-center gap-2 text-sm font-bold text-[#0f172a]">
                  <UserCog className="h-4 w-4 text-[#0f766e]" />
                  Chỉnh sửa thông tin cá nhân &amp; Ảnh đại diện
                </h3>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl(null)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa ảnh
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#475569]">Họ và tên</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#0f766e] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#475569]">Giới tính</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as Gender)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#0f766e] focus:bg-white focus:outline-none"
                  >
                    <option value="NAM">Nam</option>
                    <option value="NU">Nữ</option>
                    <option value="KHAC">Khác</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#475569]">Trường</label>
                  <select
                    value={university}
                    onChange={(e) => setUniversity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#0f766e] focus:bg-white focus:outline-none"
                  >
                    {UNIVERSITIES.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#475569]">Khu KTX</label>
                  <select
                    value={dormZone}
                    onChange={(e) => setDormZone(e.target.value as DormZone)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#0f766e] focus:bg-white focus:outline-none"
                  >
                    <option value="KHU_B">KTX Khu B</option>
                    <option value="KHU_A">KTX Khu A</option>
                  </select>
                </div>
              </div>

              {profileNotice && (
                <p className="rounded-lg bg-[#ccf1eb] p-2.5 text-xs font-bold text-[#0f766e]">
                  {profileNotice}
                </p>
              )}

              <Button type="submit" disabled={savingProfile} className="w-full">
                {savingProfile ? "Đang lưu..." : "Lưu thông tin cá nhân & ảnh đại diện"}
              </Button>
            </form>
          </Card>

          {/* Cập nhật thông tin xe */}
          <Card>
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingVehicle(true);
                setVehicleNotice(null);
                const res = await updateDriverVehicle({
                  licensePlate,
                  vehicleDesc,
                  driverSafetyPledged: pledged,
                });
                setSavingVehicle(false);
                setVehicleNotice(res.message);
                if (res.ok) onRefresh?.();
              }}
            >
              <h3 className="inline-flex items-center gap-2 text-sm font-bold text-[#0f172a]">
                <Bike className="h-4 w-4 text-[#0f766e]" />
                Thông tin Xe máy (Dành cho Chủ xe)
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={licensePlate}
                  onChange={(e) => setLicensePlate(e.target.value)}
                  placeholder="Biển số (VD: 59X1-123.45)"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm uppercase focus:border-[#0f766e] focus:bg-white focus:outline-none"
                />
                <input
                  type="text"
                  value={vehicleDesc}
                  onChange={(e) => setVehicleDesc(e.target.value)}
                  placeholder="Dòng xe & màu"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#0f766e] focus:bg-white focus:outline-none"
                />
              </div>
              <label className="flex cursor-pointer items-start gap-2 rounded-xl bg-[#f0fdfa] p-2.5 text-xs text-[#0f172a]">
                <input
                  type="checkbox"
                  checked={pledged}
                  onChange={(e) => setPledged(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#0f766e]"
                />
                <span>Cam kết có GPLX (A/A1), Đăng ký xe &amp; Bảo hiểm TNDS còn hiệu lực.</span>
              </label>
              {vehicleNotice && (
                <p className="rounded-lg bg-[#ccf1eb] p-2.5 text-xs font-bold text-[#0f766e]">
                  {vehicleNotice}
                </p>
              )}
              <Button type="submit" variant="subtle" disabled={savingVehicle} className="w-full">
                {savingVehicle ? "Đang lưu..." : "Lưu thông tin xe"}
              </Button>
            </form>
          </Card>

          {/* Đổi mật khẩu cá nhân */}
          <Card>
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingPass(true);
                setPassNotice(null);
                const res = await changePersonalPassword({
                  newPassword,
                  confirmPassword,
                });
                setSavingPass(false);
                setPassNotice(res.message);
                if (res.ok) {
                  setNewPassword("");
                  setConfirmPassword("");
                }
              }}
            >
              <h3 className="inline-flex items-center gap-2 text-sm font-bold text-[#0f172a]">
                <KeyRound className="h-4 w-4 text-[#0f766e]" />
                Đổi mật khẩu cá nhân
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="password"
                  required
                  minLength={5}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mật khẩu mới (≥ 5 ký tự)"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#0f766e] focus:bg-white focus:outline-none"
                />
                <input
                  type="password"
                  required
                  minLength={5}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#0f766e] focus:bg-white focus:outline-none"
                />
              </div>
              {passNotice && (
                <p className="rounded-lg bg-[#ccf1eb] p-2.5 text-xs font-bold text-[#0f766e]">
                  {passNotice}
                </p>
              )}
              <Button type="submit" variant="subtle" disabled={savingPass} className="w-full">
                {savingPass ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
              </Button>
            </form>
          </Card>

          {/* Tiện ích & Đăng xuất */}
          <Card className="space-y-3">
            <PushSubscribeButton />
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/gps-test"
                className="inline-flex items-center justify-center rounded-[10px] border border-[#DCE5EE] bg-[#F0F5F9] px-3 py-2 text-xs font-semibold text-[#182B43] hover:bg-[#DDF5EF] hover:text-[#087F72]"
              >
                Đo GPS thực địa
              </Link>
              <Link
                href="/design-system"
                className="inline-flex items-center justify-center rounded-[10px] border border-[#DCE5EE] bg-[#F0F5F9] px-3 py-2 text-xs font-semibold text-[#182B43] hover:bg-[#DDF5EF] hover:text-[#087F72]"
              >
                Design System
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {profile.role === "ADMIN" && (
                <Link
                  href="/admin"
                  className="inline-flex items-center justify-center rounded-[10px] bg-[#DDF5EF] px-3 py-2 text-xs font-bold text-[#087F72] hover:bg-[#CBECE3]"
                >
                  Mở Trang Admin
                </Link>
              )}
              <Button
                variant="outline"
                className="w-full"
                onClick={async () => {
                  await signOut();
                  onSignedOut?.();
                }}
              >
                Đăng xuất tài khoản
              </Button>
            </div>
          </Card>
        </div>
      )}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION (< md) */}
      <nav
        aria-label="Điều hướng di động"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-6 border-t border-[#E2EAF2] bg-[#FFFFFF] px-1 py-1.5 shadow-[0_-2px_8px_rgba(24,43,67,0.06)] md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-[10px] py-1 text-[10px] font-semibold transition-colors ${
                active ? "text-[#008F78]" : "text-[#60758A]"
              }`}
            >
              <span
                className={`flex h-7 w-10 items-center justify-center rounded-[8px] transition-colors ${
                  active ? "bg-[#DDF5EF] text-[#008F78]" : ""
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="truncate">{item.mobileLabel}</span>
              {item.badge && (
                <span className="absolute right-2 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#008F78] px-1 text-[9px] font-bold text-[#FFFFFF]">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
