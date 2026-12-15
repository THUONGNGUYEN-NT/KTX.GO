"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { signOut } from "@/lib/services/auth";
import { getUserInbox } from "@/lib/services/inbox";
import {
  getUserActivityHistory,
  type ActivityHistoryData,
  type DriverRideLog,
} from "@/lib/services/history";
import { deleteMyRide } from "@/lib/services/rides";
import { formatShortDateTime } from "@/lib/utils/format";
import {
  DeleteRideConfirmModal,
  EditRideModal,
  getRideStatusMeta,
  isRideEditable,
} from "@/components/EditRideModal";
import {
  getSavedRingtone,
  KTX_RINGTONES,
  playMessageSound,
  playRingtoneBurst,
  saveRingtone,
  type KtxRingtoneId,
} from "@/lib/utils/sound";
import type { Hotspot, Profile, RideWithDriver } from "@/types/database";
import { RideFeed } from "@/components/RideFeed";
import { CreateRideForm } from "@/components/CreateRideForm";
import { ChatInbox } from "@/components/ChatInbox";
import { ActivityHistory } from "@/components/ActivityHistory";
import { KtxAiAssistant } from "@/components/KtxAiAssistant";
import { ThemeSwitcherButton, ThemePickerGrid } from "@/components/ThemeSwitcher";
import { PushSubscribeButton } from "@/components/PushSubscribeButton";
import { triggerWebPush } from "@/lib/services/push";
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
  ShieldCheck,
  LogOut,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  Upload,
  X,
  Palette,
  Edit3,
} from "lucide-react";
import {
  changePersonalPassword,
  deleteMyAccount,
  getLocalSessionToken,
  updateDriverVehicle,
  updatePersonalProfile,
} from "@/lib/services/auth";
import { uploadVerificationImage } from "@/lib/utils/image-upload";
import {
  getDriverPostingGate,
  parseIdentityDocs,
  parseVehicleDocs,
} from "@/lib/utils/driver-docs";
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
  const [ringtoneId, setRingtoneId] = useState<KtxRingtoneId>(() => getSavedRingtone());
  const [upcomingReminder, setUpcomingReminder] = useState<{
    id: string;
    pickupName: string;
    dropoffName: string;
    minsLeft: number;
  } | null>(null);

  // Tab Đăng chuyến: danh sách chuyến đã đăng + nút mở form tạo chuyến mới + sửa/xóa tin còn hạn
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [myDriverRides, setMyDriverRides] = useState<ActivityHistoryData["driverRides"]>([]);
  const [loadingMyRides, setLoadingMyRides] = useState(false);
  const [editingMyRide, setEditingMyRide] = useState<DriverRideLog | null>(null);
  const [deletingMyRide, setDeletingMyRide] = useState<DriverRideLog | null>(null);
  const [myRideNotice, setMyRideNotice] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);

  // Tab Cá nhân: chia thành 3 tab con (Hồ sơ, Xe của tôi, Cài đặt & bảo mật)
  const [profileSubTab, setProfileSubTab] = useState<
    "INFO" | "VEHICLE" | "SECURITY"
  >("INFO");

  const loadMyDriverRides = useCallback(async () => {
    setLoadingMyRides(true);
    const res = await getUserActivityHistory();
    setMyDriverRides(res?.driverRides ?? []);
    setLoadingMyRides(false);
  }, []);

  useEffect(() => {
    if (tab === "CREATE") {
      void loadMyDriverRides();
    } else {
      setShowCreateForm(false);
    }
  }, [tab, loadMyDriverRides]);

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
  const [phone, setPhone] = useState<string>(profile.phone || "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatar_url ?? null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  // Vehicle edit state
  const existingVehicleDocs = parseVehicleDocs(profile);
  const existingIdentityDocs = parseIdentityDocs(profile.student_card_url);
  const [licensePlate, setLicensePlate] = useState(profile.license_plate || "");
  const [vehicleType, setVehicleType] = useState(
    existingVehicleDocs.vehicleType || profile.vehicle_desc || ""
  );
  const [vehicleColor, setVehicleColor] = useState(existingVehicleDocs.vehicleColor || "");
  const [vehicleRegNumber, setVehicleRegNumber] = useState(
    existingVehicleDocs.vehicleRegNumber || ""
  );
  const [driverLicenseNumber, setDriverLicenseNumber] = useState(
    existingVehicleDocs.driverLicenseNumber || ""
  );
  const [pledged, setPledged] = useState(profile.driver_safety_pledged);
  const [driverLicenseUrl, setDriverLicenseUrl] = useState<string>(
    existingVehicleDocs.driverLicenseUrl || ""
  );
  const [vehicleRegUrl, setVehicleRegUrl] = useState<string>(
    existingVehicleDocs.vehicleRegUrl || ""
  );
  const [cccdUrl, setCccdUrl] = useState<string>(
    existingVehicleDocs.cccdUrl || existingIdentityDocs.cccdUrl || ""
  );
  const [uploadingVehicleDoc, setUploadingVehicleDoc] = useState<
    "license" | "reg" | "cccd" | null
  >(null);
  const [savingVehicle, setSavingVehicle] = useState(false);
  const [vehicleNotice, setVehicleNotice] = useState<string | null>(null);
  const [vehicleError, setVehicleError] = useState<string | null>(null);

  // Password change state
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPass, setSavingPass] = useState(false);
  const [passNotice, setPassNotice] = useState<string | null>(null);

  // Delete account modal state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteAck, setDeleteAck] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const vDocs = parseVehicleDocs(profile);
    const iDocs = parseIdentityDocs(profile.student_card_url);
    setPhone(profile.phone || "");
    setLicensePlate(profile.license_plate || "");
    setVehicleType(vDocs.vehicleType || profile.vehicle_desc || "");
    setVehicleColor(vDocs.vehicleColor || "");
    setVehicleRegNumber(vDocs.vehicleRegNumber || "");
    setDriverLicenseNumber(vDocs.driverLicenseNumber || "");
    setPledged(profile.driver_safety_pledged || Boolean(vDocs.driverLicenseUrl));
    setDriverLicenseUrl(vDocs.driverLicenseUrl || "");
    setVehicleRegUrl(vDocs.vehicleRegUrl || "");
    setCccdUrl(vDocs.cccdUrl || iDocs.cccdUrl || "");
  }, [profile]);

  const refreshUnread = useCallback(async () => {
    const res = await getUserInbox();
    if (res) {
      setUnreadTotal((prev) => {
        if (res.totalUnread > prev) {
          playMessageSound();
        }
        return res.totalUnread;
      });

      const nowMs = Date.now();
      const soonTrip = res.items.find((item) => {
        if (item.match_status !== "CONFIRMED") return false;
        const diff = new Date(item.departureTime).getTime() - nowMs;
        return diff > 0 && diff <= 15 * 60_000;
      });

      if (soonTrip) {
        const minsLeft = Math.max(
          1,
          Math.ceil((new Date(soonTrip.departureTime).getTime() - nowMs) / 60_000)
        );
        setUpcomingReminder({
          id: soonTrip.id,
          pickupName: soonTrip.pickupName,
          dropoffName: soonTrip.dropoffName,
          minsLeft,
        });

        if (typeof window !== "undefined") {
          const remindedKey = `ktxgo_reminded_15m_${soonTrip.id}`;
          if (!window.localStorage.getItem(remindedKey)) {
            window.localStorage.setItem(remindedKey, "1");
            playMessageSound();
            if ("Notification" in window && Notification.permission === "granted") {
              try {
                new Notification("⏰ Chuyến đi sắp khởi hành!", {
                  body: `${soonTrip.pickupName} → ${soonTrip.dropoffName} sẽ bắt đầu sau ${minsLeft} phút.`,
                  tag: `ktxgo-reminder-${soonTrip.id}`,
                });
              } catch {
                // Ignore restricted browser notification errors
              }
            }
            void triggerWebPush({
              recipientUserId: profile.id,
              title: "⏰ Chuyến đi sắp khởi hành!",
              body: `${soonTrip.pickupName} → ${soonTrip.dropoffName} bắt đầu sau ${minsLeft} phút.`,
              url: `/chat?id=${soonTrip.id}`,
              tag: `ktxgo-reminder-${soonTrip.id}`,
              type: "reminder",
            });
          }
        }
      } else {
        setUpcomingReminder(null);
      }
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

  const driverGate = getDriverPostingGate(profile);
  const canPostRide = !isLocked && driverGate.allowed;
  const effectiveLockReason = lockReason || driverGate.reason;

  async function handleVehicleDocUpload(
    kind: "license" | "reg" | "cccd",
    file: File | undefined
  ) {
    if (!file) return;
    setUploadingVehicleDoc(kind);
    setVehicleError(null);
    setVehicleNotice(null);
    try {
      const folder =
        kind === "license"
          ? "driver-license"
          : kind === "reg"
            ? "vehicle-reg"
            : "cccd";
      const url = await uploadVerificationImage(folder, file);
      if (kind === "license") setDriverLicenseUrl(url);
      else if (kind === "reg") setVehicleRegUrl(url);
      else setCccdUrl(url);
    } catch {
      setVehicleError("Không thể tải ảnh giấy tờ lên. Vui lòng thử lại.");
    } finally {
      setUploadingVehicleDoc(null);
    }
  }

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
            <img
              src={`${BASE_PATH}/images/ktxgo-logo.jpg`}
              alt="KTXGo Logo"
              className="h-11 w-11 shrink-0 rounded-[12px] border border-[#E2EAF2] bg-white object-cover p-0.5 shadow-xs"
            />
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
          <div className="overflow-hidden rounded-[14px] border border-[#E2EAF2]">
            <img
              src={`${BASE_PATH}/images/ktx-sidebar.jpg`}
              alt="Ký túc xá ĐHQG-HCM"
              className="h-28 w-full object-cover"
            />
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
                <img
                  src={`${BASE_PATH}/images/ktxgo-logo.jpg`}
                  alt="KTXGo Logo"
                  className="h-8 w-8 shrink-0 rounded-[10px] border border-[#E2EAF2] bg-white object-cover p-0.5"
                />
                <span className="text-base font-bold text-[#182B43]">KTXGo</span>
              </div>
            </div>

            {/* Center: Tablet Top Tabs (ẩn trên lg+ vì đã có thanh điều hướng bên trái #16) */}
            <nav
              aria-label="Điều hướng trên cùng"
              className="hidden items-center gap-1 rounded-full border border-[#E2EAF2] bg-[#FFFFFF] p-1 shadow-[0_1px_3px_rgba(24,43,67,0.05)] md:flex lg:hidden"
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

            {/* Right: Theme Switcher + User Account Pill */}
            <div className="flex items-center gap-2">
              <ThemeSwitcherButton />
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
          </div>
        </header>

        {/* MAIN CONTENT CONTAINER */}
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-5 sm:px-6">
          {upcomingReminder && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#F4B942]/60 bg-[#F4B942]/15 px-4 py-3 text-sm text-[#182B43]">
              <div className="flex items-center gap-2.5">
                <Clock className="h-5 w-5 shrink-0 text-[#9A6B06]" />
                <p>
                  <strong>Nhắc lịch khởi hành ({upcomingReminder.minsLeft} phút nữa):</strong>{" "}
                  {upcomingReminder.pickupName} → {upcomingReminder.dropoffName}. Hãy chuẩn bị ra điểm đón &amp; Check-in GPS!
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                onClick={() => router.push(`/chat?id=${upcomingReminder.id}`)}
                className="h-8 px-3 text-xs"
              >
                Mở Box Chat &amp; Check-in
              </Button>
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
        <div className="mx-auto max-w-3xl space-y-4">
          {showCreateForm ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreateForm(false)}
                  className="h-9 px-3 text-xs"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Quay lại danh sách chuyến đã đăng
                </Button>
              </div>
              <CreateRideForm
                hotspots={hotspots}
                canPostRide={canPostRide}
                lockReason={effectiveLockReason}
                onGoToVehicleProfile={() => {
                  setProfileSubTab("VEHICLE");
                  setTab("PROFILE");
                }}
                onSuccess={() => {
                  setShowCreateForm(false);
                  void loadMyDriverRides();
                  onRefresh?.();
                }}
              />
            </div>
          ) : (
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#182B43]">
                    Chuyến xe bạn đã đăng ({myDriverRides.length})
                  </h2>
                  <p className="text-xs text-[#60758A]">
                    Quản lý các chuyến đi bạn đã tạo với tư cách Chủ xe.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => setShowCreateForm(true)}
                  className="h-9 px-3.5 text-xs"
                >
                  <PlusCircle className="h-4 w-4" />
                  Tạo chuyến mới
                </Button>
              </div>

              {myRideNotice && (
                <p
                  className={`rounded-[10px] p-2.5 text-xs font-bold ${
                    myRideNotice.isError
                      ? "bg-[#E76F75]/15 text-[#C8434A]"
                      : "bg-[#DDF5EF] text-[#087F72]"
                  }`}
                >
                  {myRideNotice.text}
                </p>
              )}

              {loadingMyRides ? (
                <p className="text-xs font-medium text-[#60758A]">
                  Đang tải danh sách chuyến đã đăng...
                </p>
              ) : myDriverRides.length === 0 ? (
                <div className="rounded-[12px] border border-[#E2EAF2] bg-[#F7FAFC] p-5 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#182B43]">
                    Bạn chưa đăng chuyến xe nào.
                  </p>
                  <p className="text-xs text-[#60758A]">
                    Bấm nút <strong>Tạo chuyến mới</strong> ở góc trên bên phải để đăng chuyến cho bạn bè KTX đi nhờ.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {myDriverRides.map((r) => {
                    const editable = isRideEditable(r);
                    const rMeta = getRideStatusMeta(r);
                    return (
                      <div
                        key={r.id}
                        className="rounded-[12px] border border-[#E2EAF2] bg-[#F7FBFA] p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-bold text-[#182B43]">
                            {r.origin_hotspot.name} → {r.dest_hotspot.name}
                          </p>
                          <span
                            className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-bold ${rMeta.badgeClass}`}
                          >
                            {rMeta.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-[#60758A]">
                            Giờ đi: {formatShortDateTime(r.departure_time)} · Chia sẻ chi phí:{" "}
                            <strong className="text-[#182B43]">
                              {r.proposed_fee === 0
                                ? "0đ (Miễn phí)"
                                : `${r.proposed_fee.toLocaleString("vi-VN")}đ`}
                            </strong>
                          </p>
                          {editable && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setMyRideNotice(null);
                                  setEditingMyRide(r);
                                }}
                                className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[#DCE5EE] bg-white px-2.5 text-xs font-semibold text-[#182B43] transition hover:bg-[#F2F6FA]"
                              >
                                <Edit3 className="h-3.5 w-3.5 text-[#008F78]" />
                                <span>Sửa</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMyRideNotice(null);
                                  setDeletingMyRide(r);
                                }}
                                className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[#E76F75]/35 bg-[#E76F75]/12 px-2.5 text-xs font-semibold text-[#C8434A] transition hover:bg-[#E76F75]/20"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Xóa</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}

          {editingMyRide && (
            <EditRideModal
              ride={editingMyRide}
              onClose={() => setEditingMyRide(null)}
              onSaved={async () => {
                setEditingMyRide(null);
                setMyRideNotice({ text: "Đã cập nhật tin đăng thành công!" });
                await loadMyDriverRides();
                onRefresh?.();
              }}
            />
          )}

          {deletingMyRide && (
            <DeleteRideConfirmModal
              routeLabel={`${deletingMyRide.origin_hotspot.name} → ${deletingMyRide.dest_hotspot.name}`}
              onClose={() => setDeletingMyRide(null)}
              onConfirm={async () => {
                const target = deletingMyRide;
                const res = await deleteMyRide(target.id);
                setDeletingMyRide(null);
                setMyRideNotice({ text: res.message, isError: !res.ok });
                if (res.ok) {
                  await loadMyDriverRides();
                  onRefresh?.();
                }
              }}
            />
          )}
        </div>
      )}

      {tab === "INBOX" && <ChatInbox onUnreadChange={setUnreadTotal} />}

      {tab === "HISTORY" && <ActivityHistory onRideMutated={onRefresh} />}

      {tab === "AI" && <KtxAiAssistant onNavigateTab={setTab} />}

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

          {/* Thanh chuyển 3 tab con: Hồ sơ | Xe của tôi | Cài đặt & bảo mật */}
          <div
            role="tablist"
            aria-label="Phân mục trang Cá nhân"
            className="grid grid-cols-3 gap-1.5 rounded-[14px] border border-[#E2EAF2] bg-[#FFFFFF] p-1.5 shadow-xs"
          >
            {(
              [
                { id: "INFO" as const, label: "Hồ sơ", icon: UserCog },
                { id: "VEHICLE" as const, label: "Xe của tôi", icon: Bike },
                {
                  id: "SECURITY" as const,
                  label: "Cài đặt & bảo mật",
                  icon: KeyRound,
                },
              ]
            ).map((st) => {
              const Icon = st.icon;
              const active = profileSubTab === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setProfileSubTab(st.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] px-2.5 py-2 text-xs font-bold transition-colors sm:text-[13px] ${
                    active
                      ? "bg-[#008F78] text-white shadow-xs"
                      : "text-[#60758A] hover:bg-[#F2F6FA] hover:text-[#182B43]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{st.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB CON 3: CÀI ĐẶT & BẢO MẬT (Giao diện, Nhạc chuông, Web Push) */}
          {profileSubTab === "SECURITY" && (
          <Card className="space-y-3">
            <h3 className="inline-flex items-center gap-2 text-sm font-bold text-[#0f172a]">
              <Palette className="h-4 w-4 text-[#0f766e]" />
              Giao diện sáng / tối
            </h3>
            <p className="text-xs text-[#475569]">
              Chọn bảng màu yêu thích — giao diện sẽ thay đổi tức thì và tự lưu cho các lần truy cập sau.
            </p>
            <ThemePickerGrid />
            <div className="border-t border-[#E2EAF2] pt-3 space-y-3">
              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#182B43]">
                  Nhạc chuông cuộc gọi đến
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={ringtoneId}
                    onChange={(e) => {
                      const next = e.target.value as KtxRingtoneId;
                      setRingtoneId(next);
                      saveRingtone(next);
                      playRingtoneBurst(next);
                    }}
                    className="h-9 flex-1 min-w-[200px] rounded-[10px] border border-[#DCE5EE] bg-white px-3 text-xs font-medium text-[#182B43] focus:border-[#008F78] focus:outline-none"
                  >
                    {KTX_RINGTONES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => playRingtoneBurst(ringtoneId)}
                    className="h-9 px-3 text-xs"
                  >
                    Nghe thử
                  </Button>
                </div>
              </div>

              <div>
                  <p className="mb-2 text-xs font-semibold text-[#182B43]">
                    Thông báo đẩy Web Push (nhận tin nhắn &amp; cuộc gọi khi đóng tab)
                  </p>
                  <PushSubscribeButton />
                </div>
              </div>
            </Card>
          )}

          {/* TAB CON 1: HỒ SƠ CÁ NHÂN & AVATAR */}
          {profileSubTab === "INFO" && (
          <Card>
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingProfile(true);
                setProfileNotice(null);
                const res = await updatePersonalProfile({
                  fullName,
                  phone,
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
                  <label className="block text-xs font-semibold text-[#475569]">
                    Email sinh viên (.edu) — Không thể sửa
                  </label>
                  <input
                    type="email"
                    readOnly
                    disabled
                    value={profile.student_email}
                    className="mt-1 w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#475569]">
                    Số điện thoại
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="09xxxxxxxx"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#0f766e] focus:bg-white focus:outline-none"
                  />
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
          )}

          {/* TAB CON 2: XE CỦA TÔI (Cập nhật thông tin xe & hồ sơ giấy tờ chờ Admin duyệt) */}
          {profileSubTab === "VEHICLE" && (
          <Card id="vehicle-section">
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                setVehicleError(null);
                setVehicleNotice(null);
                if (!licensePlate.trim() || !vehicleType.trim() || !vehicleColor.trim() || !vehicleRegNumber.trim() || !driverLicenseNumber.trim()) {
                  setVehicleError(
                    "Vui lòng nhập đầy đủ: Loại xe, Màu sắc, Biển số xe, Số giấy chứng nhận đăng ký xe và Số giấy phép lái xe."
                  );
                  return;
                }
                if (!driverLicenseUrl || !vehicleRegUrl || !cccdUrl) {
                  setVehicleError(
                    "Vui lòng tải đủ 3 ảnh giấy tờ: Giấy phép lái xe (GPLX), Cà vẹt xe và Căn cước công dân (CCCD)."
                  );
                  return;
                }
                if (!pledged) {
                  setVehicleError(
                    "Vui lòng tích chọn cam kết có GPLX (A/A1), Đăng ký xe & Bảo hiểm TNDS còn hiệu lực."
                  );
                  return;
                }
                setSavingVehicle(true);
                const combinedDesc = [vehicleType.trim(), vehicleColor.trim()].filter(Boolean).join(" ");
                const res = await updateDriverVehicle({
                  licensePlate,
                  vehicleDesc: combinedDesc,
                  vehicleType,
                  vehicleColor,
                  vehicleRegNumber,
                  driverLicenseNumber,
                  driverSafetyPledged: pledged,
                  driverLicenseUrl,
                  vehicleRegUrl,
                  cccdUrl,
                });
                setSavingVehicle(false);
                if (!res.ok) {
                  setVehicleError(res.message);
                } else {
                  setVehicleNotice(res.message);
                  onRefresh?.();
                }
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-2 text-sm font-bold text-[#182B43]">
                  <Bike className="h-4 w-4 text-[#008F78]" />
                  Thông tin Xe máy (Dành cho Chủ xe)
                </h3>

                {driverGate.status === "APPROVED" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#DDF5EF] px-2.5 py-1 text-[11px] font-bold text-[#087F72]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Đã duyệt
                  </span>
                )}
                {driverGate.status === "PENDING" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F4B942]/20 px-2.5 py-1 text-[11px] font-bold text-[#9A6B06]">
                    <Clock className="h-3.5 w-3.5" />
                    Chờ duyệt
                  </span>
                )}
                {driverGate.status === "REJECTED" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E76F75]/15 px-2.5 py-1 text-[11px] font-bold text-[#C8434A]">
                    <XCircle className="h-3.5 w-3.5" />
                    Hồ sơ xe bị từ chối
                  </span>
                )}
              </div>

              {driverGate.status === "REJECTED" && driverGate.rejectionReason && (
                <div className="rounded-[12px] border border-[#E76F75]/40 bg-[#FFF5F5] p-3 text-xs text-[#C8434A]">
                  <span className="font-bold">Lý do từ chối từ Cán bộ quản lý: </span>
                  <span>{driverGate.rejectionReason}</span>
                </div>
              )}

              <p className="text-xs italic text-[#60758A]">
                *Để đăng chuyến cho đi nhờ, bạn cần cập nhật thông tin xe kèm ảnh GPLX, Cà vẹt xe và CCCD để Cán bộ quản lý xét duyệt.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#475569]">Loại xe *</label>
                  <input
                    type="text"
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    placeholder="VD: Honda Vision / Wave Alpha"
                    className="mt-1 w-full rounded-[12px] border border-[#DCE4EE] bg-[#F2F6FA] px-3 py-2 text-sm text-[#182B43] focus:border-[#008F78] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#475569]">Màu sắc *</label>
                  <input
                    type="text"
                    value={vehicleColor}
                    onChange={(e) => setVehicleColor(e.target.value)}
                    placeholder="VD: Trắng / Đen nhám"
                    className="mt-1 w-full rounded-[12px] border border-[#DCE4EE] bg-[#F2F6FA] px-3 py-2 text-sm text-[#182B43] focus:border-[#008F78] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-[#475569]">Biển số xe *</label>
                  <input
                    type="text"
                    value={licensePlate}
                    onChange={(e) => setLicensePlate(e.target.value)}
                    placeholder="59X1-123.45"
                    className="mt-1 w-full rounded-[12px] border border-[#DCE4EE] bg-[#F2F6FA] px-3 py-2 text-sm uppercase text-[#182B43] focus:border-[#008F78] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#475569]">
                    Số GCN đăng ký xe *
                  </label>
                  <input
                    type="text"
                    value={vehicleRegNumber}
                    onChange={(e) => setVehicleRegNumber(e.target.value)}
                    placeholder="01234567"
                    className="mt-1 w-full rounded-[12px] border border-[#DCE4EE] bg-[#F2F6FA] px-3 py-2 text-sm uppercase text-[#182B43] focus:border-[#008F78] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#475569]">
                    Số giấy phép lái xe *
                  </label>
                  <input
                    type="text"
                    value={driverLicenseNumber}
                    onChange={(e) => setDriverLicenseNumber(e.target.value)}
                    placeholder="790210012345"
                    className="mt-1 w-full rounded-[12px] border border-[#DCE4EE] bg-[#F2F6FA] px-3 py-2 text-sm uppercase text-[#182B43] focus:border-[#008F78] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* 3 ô nộp hình ảnh giấy tờ bắt buộc */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  {
                    key: "license" as const,
                    label: "Ảnh Giấy phép lái xe (GPLX) *",
                    url: driverLicenseUrl,
                  },
                  {
                    key: "reg" as const,
                    label: "Ảnh Cà vẹt xe (Đăng ký xe) *",
                    url: vehicleRegUrl,
                  },
                  {
                    key: "cccd" as const,
                    label: "Ảnh Căn cước công dân (CCCD) *",
                    url: cccdUrl,
                  },
                ].map((doc) => (
                  <div
                    key={doc.key}
                    className="flex flex-col justify-between gap-2 rounded-[12px] border border-[#E2EAF2] bg-[#F8FAFC] p-3"
                  >
                    <span className="text-xs font-semibold text-[#182B43]">
                      {doc.label}
                    </span>
                    {doc.url ? (
                      <div className="relative overflow-hidden rounded-[10px] border border-[#DCE4EE] bg-white">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={doc.url}
                          alt={doc.label}
                          className="h-24 w-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="flex h-24 items-center justify-center rounded-[10px] border border-dashed border-[#CBD5E1] bg-white text-[11px] text-[#60758A]">
                        Chưa tải ảnh
                      </div>
                    )}
                    <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-[#DCE4EE] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#008F78] transition hover:bg-[#DDF5EF]/60">
                      <Upload className="h-3.5 w-3.5" />
                      <span>
                        {uploadingVehicleDoc === doc.key
                          ? "Đang tải..."
                          : doc.url
                            ? "Đổi ảnh"
                            : "Chọn ảnh"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingVehicleDoc !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          void handleVehicleDocUpload(doc.key, f);
                        }}
                      />
                    </label>
                  </div>
                ))}
              </div>

              <label className="flex cursor-pointer items-start gap-2 rounded-[12px] bg-[#DDF5EF]/70 p-2.5 text-xs text-[#182B43]">
                <input
                  type="checkbox"
                  checked={pledged}
                  onChange={(e) => setPledged(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#008F78]"
                />
                <span>
                  Cam kết có GPLX (A/A1), Đăng ký xe (Cà vẹt) &amp; Bảo hiểm TNDS còn hiệu lực và thông tin hoàn toàn chính xác.
                </span>
              </label>

              {vehicleError && (
                <p className="rounded-[10px] border border-[#E76F75]/40 bg-[#E76F75]/15 p-2.5 text-xs font-semibold text-[#C8434A]">
                  {vehicleError}
                </p>
              )}
              {vehicleNotice && (
                <p className="rounded-[10px] bg-[#DDF5EF] p-2.5 text-xs font-bold text-[#087F72]">
                  {vehicleNotice}
                </p>
              )}

              <Button
                type="submit"
                disabled={savingVehicle || uploadingVehicleDoc !== null}
                className="w-full"
              >
                {savingVehicle
                  ? "Đang gửi hồ sơ..."
                  : "Gửi hồ sơ xe cho Cán bộ quản lý duyệt"}
              </Button>
            </form>
          </Card>
          )}

          {/* TAB CON 3 (tiếp): Đổi mật khẩu, Đăng xuất & Xóa tài khoản */}
          {profileSubTab === "SECURITY" && (
            <>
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
                <div>
                  <label className="block text-xs font-semibold text-[#475569]">
                    Mật khẩu mới (tối thiểu 6 ký tự)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mật khẩu mới (≥ 6 ký tự)"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#0f766e] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#475569]">
                    Nhập lại mật khẩu mới
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu mới"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#0f766e] focus:bg-white focus:outline-none"
                  />
                </div>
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

          {/* Đăng xuất & Xóa tài khoản */}
          <Card className="space-y-3">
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

          {/* Vùng nguy hiểm: Xóa tài khoản */}
          <Card className="space-y-3 border-[#E76F75]/40 bg-[#FFF8F8]">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#E76F75]/15 text-[#C8434A]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#C8434A]">
                  Xóa tài khoản vĩnh viễn
                </h3>
                <p className="text-xs leading-relaxed text-[#60758A]">
                  Hành động này không thể hoàn tác. Mọi thông tin hồ sơ cá nhân, giấy tờ xe đã nộp và các tin đăng chuyến đang mở của bạn sẽ bị hủy bỏ vĩnh viễn.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDeleteAck(false);
                setDeleteConfirmText("");
                setDeleteError(null);
                setShowDeleteModal(true);
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-[12px] border border-[#E76F75] bg-white px-4 py-2.5 text-sm font-semibold text-[#C8434A] transition hover:bg-[#E76F75] hover:text-white"
            >
              <Trash2 className="h-4 w-4" />
              <span>Xóa tài khoản</span>
            </button>
          </Card>
            </>
          )}
        </div>
      )}

      {/* Modal cảnh báo & xác nhận xóa tài khoản */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#182B43]/60 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md space-y-4 rounded-[16px] border border-[#E76F75]/40 bg-white p-5 shadow-[0_12px_32px_rgba(24,43,67,0.22)]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E76F75]/15 text-[#C8434A]">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#182B43]">
                    Cảnh báo xóa tài khoản
                  </h3>
                  <p className="text-xs text-[#60758A]">
                    Hành động này không thể khôi phục
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setShowDeleteModal(false)}
                className="rounded-lg p-1 text-[#60758A] hover:bg-[#F2F6FA]"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5 rounded-[12px] border border-[#E76F75]/30 bg-[#FFF5F5] p-3 text-xs text-[#182B43]">
              <p className="font-bold text-[#C8434A]">
                Trước khi xác nhận, vui lòng lưu ý:
              </p>
              <ul className="list-disc space-y-1 pl-4 text-[#60758A]">
                <li>Toàn bộ tin đăng chuyến xe đang mở sẽ tự động bị hủy.</li>
                <li>Hồ sơ cá nhân, ảnh giấy tờ xe (GPLX, Cà vẹt, CCCD) và điểm uy tín sẽ bị xóa.</li>
                <li>Bạn sẽ không thể đăng nhập lại bằng tài khoản này sau khi xóa.</li>
              </ul>
            </div>

            <label className="flex cursor-pointer items-start gap-2 text-xs text-[#182B43]">
              <input
                type="checkbox"
                checked={deleteAck}
                onChange={(e) => setDeleteAck(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#E76F75]"
              />
              <span>
                Tôi đã đọc kỹ cảnh báo và đồng ý xóa vĩnh viễn tài khoản KTXGo của mình.
              </span>
            </label>

            <div>
              <label className="block text-xs font-semibold text-[#182B43]">
                Nhập chữ <span className="font-bold text-[#C8434A]">XOA</span> để xác nhận:
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="Nhập XOA"
                className="mt-1 w-full rounded-[10px] border border-[#DCE4EE] bg-[#F2F6FA] px-3 py-2 text-sm uppercase text-[#182B43] focus:border-[#E76F75] focus:bg-white focus:outline-none"
              />
            </div>

            {deleteError && (
              <p className="rounded-[10px] bg-[#E76F75]/15 p-2.5 text-xs font-semibold text-[#C8434A]">
                {deleteError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={deletingAccount}
                onClick={() => setShowDeleteModal(false)}
              >
                Hủy bỏ
              </Button>
              <button
                type="button"
                disabled={
                  deletingAccount ||
                  !deleteAck ||
                  deleteConfirmText.trim().toUpperCase() !== "XOA"
                }
                onClick={async () => {
                  setDeletingAccount(true);
                  setDeleteError(null);
                  const res = await deleteMyAccount();
                  setDeletingAccount(false);
                  if (!res.ok) {
                    setDeleteError(res.message);
                    return;
                  }
                  setShowDeleteModal(false);
                  onSignedOut?.();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-[12px] bg-[#E76F75] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#D45B61] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>
                  {deletingAccount ? "Đang xóa..." : "Xác nhận xóa vĩnh viễn"}
                </span>
              </button>
            </div>
          </div>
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
