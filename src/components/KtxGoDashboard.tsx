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
} from "lucide-react";
import {
  changePersonalPassword,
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
  const [internalTab, setInternalTab] = useState<DashboardTab>("FEED");
  const tab = activeTab ?? internalTab;
  const setTab = (next: DashboardTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [unreadTotal, setUnreadTotal] = useState<number>(0);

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

  return (
    <div className="space-y-5">
      {/* Desktop Top Navigation Bar */}
      <div className="hidden rounded-[16px] border border-[#DCE5EE] bg-[#FFFFFF] p-1.5 shadow-[0_1px_3px_rgba(24,43,67,0.06)] md:block">
        <nav aria-label="Điều hướng chính" className="grid grid-cols-6 gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center justify-center gap-2 rounded-[10px] px-3 py-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008F78]/35 ${
                  active
                    ? "bg-[#008F78] text-[#FFFFFF]"
                    : "text-[#60758A] hover:bg-[#DDF5EF] hover:text-[#087F72]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
                {item.badge && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                      active
                        ? "bg-[#FFFFFF] text-[#087F72]"
                        : "bg-[#008F78] text-[#FFFFFF]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Điều hướng di động"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-6 border-t border-[#DCE5EE] bg-[#FFFFFF] px-1 py-1.5 shadow-[0_-2px_8px_rgba(24,43,67,0.06)] md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-[10px] py-1 text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008F78]/30 ${
                active ? "text-[#087F72]" : "text-[#60758A]"
              }`}
            >
              <span
                className={`flex h-7 w-10 items-center justify-center rounded-[8px] transition-colors ${
                  active ? "bg-[#DDF5EF] text-[#087F72]" : ""
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="truncate">{item.mobileLabel}</span>
              {item.badge && (
                <span className="absolute right-2 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#008F78] px-1 text-[9px] font-bold text-white">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {isLocked && lockReason && (
        <div className="rounded-lg bg-[#ccf1eb] p-3 text-xs font-bold text-[#0f766e]">
          {lockReason}
        </div>
      )}

      {tab !== "FEED" && (
        <div>
          <button
            type="button"
            onClick={() => setTab("FEED")}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại Tìm chuyến
          </button>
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
    </div>
  );
}
