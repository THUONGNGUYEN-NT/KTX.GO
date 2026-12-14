"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Ban,
  Bike,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileWarning,
  KeyRound,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Route,
  Search,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Unlock,
  UserCheck,
  UserCog,
  Users,
  UserX,
  XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { expireOverdueOpenRides } from "@/lib/services/rides";
import { downloadCsvReport } from "@/lib/utils/csv-export";
import {
  changePersonalPassword,
  signOut,
  updatePersonalProfile,
} from "@/lib/services/auth";
import {
  approveDriverVehicle,
  approveStudentRegistration,
  banUserDirectly,
  fetchAdminDashboardData,
  rejectDriverVehicle,
  rejectStudentRegistration,
  unlockOrUnbanUser,
  type AdminDashboardData,
  type AdminManagedUser,
} from "@/lib/services/admin";
import {
  parseIdentityDocs,
  parseVehicleDocs,
} from "@/lib/utils/driver-docs";
import { UNIVERSITIES } from "@/lib/constants/domains";
import { AdminReportActions } from "@/components/AdminReportActions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import type { DormZone, Gender, MatchStatus, Profile } from "@/types/database";

type AdminSection =
  | "OVERVIEW"
  | "APPROVALS"
  | "TRIPS"
  | "REPORTS"
  | "USERS"
  | "PROFILE";
type ReportStatusFilter = "ALL" | "PENDING" | "RESOLVED";
type ReportReasonFilter = "ALL" | "NO_SHOW" | "UNSAFE" | "APPEAL" | "OTHER";
type TripStatusFilter = "ALL" | "SUCCESS" | "ACTIVE" | "FAILED";
type UserStatusFilter = "LOCKED_OR_BANNED" | "ALL";

interface AdminDashboardProps {
  profile: Profile;
  onRefresh?: () => void;
  onSignedOut?: () => void;
}

const ADMIN_RLS_SQL = `-- Cấp quyền đọc thống kê & duyệt tài khoản/sự cố cho Cán bộ quản lý (ADMIN)
drop policy if exists "Admin can read all rides" on public.rides;
create policy "Admin can read all rides" on public.rides for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'ADMIN'));

drop policy if exists "Admin can read all conversations" on public.conversations;
create policy "Admin can read all conversations" on public.conversations for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'ADMIN'));

drop policy if exists "Reporter or admin can read incident reports" on public.incident_reports;
create policy "Reporter or admin can read incident reports" on public.incident_reports for select to authenticated
  using (
    reporter_id = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'ADMIN')
  );

drop policy if exists "Admin can update incident reports" on public.incident_reports;
create policy "Admin can update incident reports" on public.incident_reports for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'ADMIN'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'ADMIN'));

drop policy if exists "Admin can update any profile" on public.profiles;
create policy "Admin can update any profile" on public.profiles for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'ADMIN'));

alter table public.profiles add column if not exists student_card_url text;
alter table public.profiles add column if not exists vehicle_doc_url text;`;

const REASON_META: Record<string, { label: string; badgeClass: string }> = {
  NO_SHOW: {
    label: "Bùng kèo (No-show)",
    badgeClass: "bg-[#E76F75]/15 text-[#C8434A]",
  },
  UNSAFE: {
    label: "Mất an toàn",
    badgeClass: "bg-[#E76F75]/20 text-[#B8323A]",
  },
  APPEAL: {
    label: "Khiếu nại gỡ phạt",
    badgeClass: "bg-[#F4B942]/20 text-[#9A6B06]",
  },
  OTHER: {
    label: "Sự cố khác",
    badgeClass: "bg-[#F2F6FA] text-[#60758A]",
  },
};

const MATCH_STATUS_META: Record<
  MatchStatus,
  { label: string; badgeClass: string }
> = {
  COMPLETED: {
    label: "Thành công",
    badgeClass: "bg-[#DDF5EF] text-[#008F78]",
  },
  CONFIRMED: {
    label: "Đã chốt chuyến",
    badgeClass: "bg-[#F4B942]/20 text-[#9A6B06]",
  },
  CHATTING: {
    label: "Đang trao đổi",
    badgeClass: "bg-[#F2F6FA] text-[#60758A]",
  },
  CANCELLED: {
    label: "Đã hủy",
    badgeClass: "bg-[#E76F75]/15 text-[#C8434A]",
  },
  NO_SHOW: {
    label: "Bùng kèo",
    badgeClass: "bg-[#E76F75]/20 text-[#B8323A]",
  },
  EXPIRED: {
    label: "Hết hạn",
    badgeClass: "bg-[#E76F75]/10 text-[#9A4A4F]",
  },
};

function getResolutionBadge(resolution: string | null) {
  if (!resolution) {
    return { label: "Chờ duyệt", cls: "bg-[#F4B942]/20 text-[#9A6B06]" };
  }
  if (resolution.startsWith("BANNED")) {
    return { label: "Đã khóa vĩnh viễn", cls: "bg-[#E76F75]/20 text-[#B8323A]" };
  }
  if (resolution.startsWith("REJECTED")) {
    return { label: "Đã từ chối", cls: "bg-[#F2F6FA] text-[#60758A]" };
  }
  return { label: "Đã duyệt xử lý", cls: "bg-[#DDF5EF] text-[#008F78]" };
}

export function AdminDashboard({
  profile,
  onRefresh,
  onSignedOut,
}: AdminDashboardProps) {
  const router = useRouter();
  const [section, setSection] = useState<AdminSection>("OVERVIEW");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [userActionMsg, setUserActionMsg] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    url: string;
    title: string;
  } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{
    type: "VEHICLE" | "REGISTRATION";
    user: AdminManagedUser;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectFormError, setRejectFormError] = useState<string | null>(null);

  // Admin Personal Profile State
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
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    profile.avatar_url ?? null
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPass, setSavingPass] = useState(false);
  const [passNotice, setPassNotice] = useState<string | null>(null);

  // Filters
  const [approvalQuery, setApprovalQuery] = useState("");
  const [tripFilter, setTripFilter] = useState<TripStatusFilter>("ALL");
  const [tripQuery, setTripQuery] = useState("");
  const [reportStatusFilter, setReportStatusFilter] =
    useState<ReportStatusFilter>("ALL");
  const [reportReasonFilter, setReportReasonFilter] =
    useState<ReportReasonFilter>("ALL");
  const [reportQuery, setReportQuery] = useState("");
  const [userFilter, setUserFilter] =
    useState<UserStatusFilter>("LOCKED_OR_BANNED");
  const [userQuery, setUserQuery] = useState("");
  const [exportPeriod, setExportPeriod] = useState<"WEEK" | "MONTH" | "ALL">("WEEK");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    await expireOverdueOpenRides();
    const res = await fetchAdminDashboardData();
    if (res.ok && res.data) {
      setData(res.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  // Tự động cập nhật khi có sinh viên đăng ký mới hoặc có báo cáo sự cố mới
  useEffect(() => {
    const supabase = createClient();
    const ch = supabase
      .channel("ktxgo-admin-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        () => void loadDashboard()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "incident_reports" },
        () => void loadDashboard()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadDashboard]);

  const handleAvatarFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX = 256;
        let w = img.width;
        let h = img.height;
        if (w > h && w > MAX) {
          h = Math.round((h * MAX) / w);
          w = MAX;
        } else if (h > MAX) {
          w = Math.round((w * MAX) / h);
          h = MAX;
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setAvatarUrl(canvas.toDataURL("image/jpeg", 0.85));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSignOut = async () => {
    await signOut();
    if (onSignedOut) onSignedOut();
    else router.push("/");
  };

  const stats = data?.stats;
  const totalFinished = (stats?.completedTrips ?? 0) + (stats?.failedTrips ?? 0);
  const completedPct =
    totalFinished > 0
      ? Math.round(((stats?.completedTrips ?? 0) / totalFinished) * 100)
      : 0;
  const failedPct = totalFinished > 0 ? 100 - completedPct : 0;

  const pendingRegistrationsList = useMemo(() => {
    if (!data) return [];
    const q = approvalQuery.trim().toLowerCase();
    return data.users.filter((u) => {
      if (u.is_verified_student || u.is_permanently_banned) return false;
      if (q) {
        const hay = `${u.full_name} ${u.student_email} ${u.university} ${u.license_plate || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, approvalQuery]);

  const pendingVehiclesList = useMemo(() => {
    if (!data) return [];
    const q = approvalQuery.trim().toLowerCase();
    return data.users.filter((u) => {
      if (!u.is_verified_student || u.is_permanently_banned) return false;
      if (parseVehicleDocs(u).approvalStatus !== "PENDING") return false;
      if (q) {
        const hay = `${u.full_name} ${u.student_email} ${u.university} ${u.license_plate || ""} ${u.vehicle_desc || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, approvalQuery]);

  const filteredTrips = useMemo(() => {
    if (!data) return [];
    const q = tripQuery.trim().toLowerCase();
    return data.trips.filter((t) => {
      if (tripFilter === "SUCCESS" && t.match_status !== "COMPLETED") return false;
      if (
        tripFilter === "ACTIVE" &&
        t.match_status !== "CHATTING" &&
        t.match_status !== "CONFIRMED"
      ) {
        return false;
      }
      if (
        tripFilter === "FAILED" &&
        t.match_status !== "CANCELLED" &&
        t.match_status !== "NO_SHOW" &&
        t.match_status !== "EXPIRED"
      ) {
        return false;
      }
      if (q) {
        const hay = `${t.driver_name} ${t.passenger_name} ${t.origin_name} ${t.dest_name} ${t.cancel_reason || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, tripFilter, tripQuery]);

  const filteredReports = useMemo(() => {
    if (!data) return [];
    const q = reportQuery.trim().toLowerCase();
    return data.reports.filter((r) => {
      if (reportStatusFilter === "PENDING" && r.admin_resolution) return false;
      if (reportStatusFilter === "RESOLVED" && !r.admin_resolution) return false;
      if (reportReasonFilter !== "ALL" && r.reason !== reportReasonFilter)
        return false;
      if (q) {
        const hay = `${r.reporter_name} ${r.reporter_email} ${r.accused_user_name || ""} ${r.reason} ${r.admin_resolution || ""} ${r.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, reportStatusFilter, reportReasonFilter, reportQuery]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const nowMs = Date.now();
    const q = userQuery.trim().toLowerCase();
    return data.users.filter((u) => {
      const isLocked =
        u.is_permanently_banned ||
        Boolean(u.locked_until && new Date(u.locked_until).getTime() > nowMs);
      if (userFilter === "LOCKED_OR_BANNED" && !isLocked) return false;
      if (q) {
        const hay = `${u.full_name} ${u.student_email} ${u.university}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, userFilter, userQuery]);

  const navItems: Array<{
    id: AdminSection;
    label: string;
    mobileLabel: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    {
      id: "OVERVIEW",
      label: "Tổng quan & Thống kê",
      mobileLabel: "Tổng quan",
      icon: LayoutDashboard,
    },
    {
      id: "APPROVALS",
      label: "Duyệt ĐK & Hồ sơ xe",
      mobileLabel: "Duyệt ĐK",
      icon: UserCheck,
      badge:
        (stats?.pendingRegistrations ?? 0) +
          (stats?.pendingVehicleApprovals ?? 0) || undefined,
    },
    {
      id: "TRIPS",
      label: "Theo dõi chuyến đi",
      mobileLabel: "Chuyến đi",
      icon: Route,
    },
    {
      id: "REPORTS",
      label: "Báo cáo sự cố",
      mobileLabel: "Sự cố",
      icon: FileWarning,
      badge: stats?.pendingReports || undefined,
    },
    {
      id: "USERS",
      label: "Tài khoản bị khóa / Ban",
      mobileLabel: "Bị khóa",
      icon: UserX,
      badge: stats?.lockedOrBannedUsers || undefined,
    },
    {
      id: "PROFILE",
      label: "Hồ sơ cá nhân",
      mobileLabel: "Cá nhân",
      icon: UserCog,
    },
  ];

  const sectionTitle: Record<AdminSection, { title: string; desc: string }> = {
    OVERVIEW: {
      title: "Tổng quan quản lý đi chung KTX",
      desc: "Báo cáo số lượt đi chung thành công, thất bại, duyệt đăng ký mới và sự cố nội khu ĐHQG-HCM",
    },
    APPROVALS: {
      title: "Duyệt đăng ký mới & Hồ sơ xe máy",
      desc: "Đối chiếu ảnh Thẻ sinh viên, CCCD, GPLX, Cà vẹt xe để kích hoạt tài khoản và quyền đăng chuyến",
    },
    TRIPS: {
      title: "Theo dõi toàn bộ lượt đi chung",
      desc: "Giám sát trạng thái ghép chuyến giữa sinh viên KTX Khu A & Khu B",
    },
    REPORTS: {
      title: "Duyệt & Xử lý báo cáo sự cố",
      desc: "Xem ảnh minh chứng, xét duyệt khiếu nại khẩn cấp (APPEAL) và xử lý vi phạm",
    },
    USERS: {
      title: "Quản lý tài khoản bị khóa / Ban",
      desc: "Xử lý các tài khoản bị hệ thống khóa tự động hoặc vi phạm quy chế đi chung",
    },
    PROFILE: {
      title: "Hồ sơ Cán bộ quản lý",
      desc: "Quản lý thông tin cá nhân, ảnh đại diện, vai trò và bảo mật mật khẩu tài khoản quản trị",
    },
  };

  return (
    <div className="flex min-h-screen bg-[#F2F6FA] text-[#182B43]">
      {/* LEFT DEDICATED ADMIN SIDEBAR */}
      <aside className="hidden w-[256px] shrink-0 flex-col justify-between border-r border-[#E2EAF2] bg-[#FFFFFF] lg:flex lg:sticky lg:top-0 lg:h-screen">
        <div>
          {/* Admin Brand Header */}
          <div className="flex items-center gap-3 border-b border-[#EEF2F6] px-5 py-5">
            <img
              src={`${process.env.NODE_ENV === "production" ? "/KTX.GO" : ""}/images/ktxgo-logo.jpg`}
              alt="KTXGo Admin Logo"
              className="h-10 w-10 shrink-0 rounded-[12px] border border-[#E2EAF2] bg-white object-cover p-0.5"
            />
            <div className="min-w-0">
              <p className="text-[18px] font-bold leading-none tracking-tight text-[#182B43]">
                KTXGo Admin
              </p>
              <p className="mt-1 text-[11px] font-medium text-[#60758A]">
                Cổng Cán bộ Quản lý KTX
              </p>
            </div>
          </div>

          {/* Admin Navigation */}
          <nav aria-label="Điều hướng quản trị" className="space-y-1.5 px-3 py-4">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex w-full items-center justify-between rounded-[12px] px-3.5 py-2.5 text-[14px] font-semibold transition-colors ${
                    active
                      ? "bg-[#DDF5EF] text-[#008F78]"
                      : "text-[#60758A] hover:bg-[#F2F6FA] hover:text-[#182B43]"
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span className="rounded-full bg-[#E76F75] px-2 py-0.5 text-[11px] font-bold text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Manager Profile Card & Sign Out */}
        <div className="space-y-3 border-t border-[#EEF2F6] p-4">
          <button
            type="button"
            onClick={() => setSection("PROFILE")}
            className="flex w-full items-center gap-3 rounded-[12px] bg-[#F2F6FA] p-3 text-left transition-colors hover:bg-[#DDF5EF]/60"
          >
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={fullName}
                className="h-10 w-10 shrink-0 rounded-full border border-[#DCE5EE] object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#008F78] text-sm font-bold text-white">
                {(fullName || profile.full_name).trim().charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold text-[#182B43]">
                {fullName || profile.full_name}
              </p>
              <p className="truncate text-[11px] text-[#60758A]">
                {profile.student_email}
              </p>
              <span className="mt-1 inline-flex items-center gap-1 rounded-[6px] bg-[#DDF5EF] px-2 py-0.5 text-[10px] font-bold text-[#008F78]">
                Cán bộ quản lý (ADMIN)
              </span>
            </div>
          </button>

          <Button
            type="button"
            variant="outline"
            onClick={handleSignOut}
            className="h-10 w-full rounded-[12px] text-[13px] text-[#C8434A] hover:border-[#E76F75]/40 hover:bg-[#E76F75]/10"
          >
            <LogOut className="h-4 w-4" />
            Đăng xuất
          </Button>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-10">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 border-b border-[#E2EAF2] bg-[#FFFFFF]/95 px-4 py-3.5 sm:px-6">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#008F78] text-white lg:hidden">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <h1 className="truncate text-[19px] font-bold text-[#182B43] sm:text-[22px]">
                  {sectionTitle[section].title}
                </h1>
              </div>
              <p className="mt-0.5 text-[12px] text-[#60758A]">
                {sectionTitle[section].desc}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={loading}
                onClick={loadDashboard}
                className="h-9 rounded-[10px] px-3 text-[13px]"
              >
                <RefreshCw
                  className={`h-4 w-4 text-[#008F78] ${loading ? "animate-spin" : ""}`}
                />
                Làm mới
              </Button>
              <button
                type="button"
                onClick={() => setSection("PROFILE")}
                className="hidden items-center gap-2 rounded-full border border-[#E2EAF2] bg-[#F2F6FA] px-3 py-1.5 transition-colors hover:bg-[#DDF5EF]/60 sm:flex"
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={fullName}
                    className="h-6 w-6 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#008F78] text-[11px] font-bold text-white">
                    {(fullName || profile.full_name).trim().charAt(0).toUpperCase()}
                  </div>
                )}
                <span className="text-[12.5px] font-semibold text-[#182B43]">
                  {fullName || profile.full_name}
                </span>
              </button>
              <Button
                type="button"
                variant="outline"
                onClick={handleSignOut}
                className="h-9 rounded-[10px] px-3 text-[13px] text-[#C8434A] lg:hidden"
              >
                <LogOut className="h-4 w-4" />
                Thoát
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl space-y-6 px-4 pt-6 sm:px-6">
          {/* RLS Setup Warning with 1-Click Copy SQL */}
          {data?.rlsWarning && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[#F4B942]/50 bg-[#F4B942]/10 p-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#9A6B06]" />
                <p className="text-[13px] text-[#182B43]">{data.rlsWarning}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(ADMIN_RLS_SQL);
                  setCopiedSql(true);
                  setTimeout(() => setCopiedSql(false), 2500);
                }}
                className="h-9 shrink-0 px-3 text-xs"
              >
                {copiedSql ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#008F78]" />
                    Đã chép SQL!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#008F78]" />
                    Sao chép SQL cấp quyền
                  </>
                )}
              </Button>
            </div>
          )}

          {/* ==================== VIEW 1: OVERVIEW & ANALYTICS ==================== */}
          {section === "OVERVIEW" && (
            <>
              {/* Xuất báo cáo Excel/CSV theo tuần / tháng */}
              <Card className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border-[#E2EAF2] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#182B43]">
                    <Download className="h-4 w-4 text-[#008F78]" />
                    Xuất báo cáo Excel / CSV:
                  </span>
                  <div className="inline-flex rounded-[10px] border border-[#DCE5EE] bg-[#F2F6FA] p-0.5 text-xs">
                    {(
                      [
                        { id: "WEEK", label: "Tuần này (7 ngày)" },
                        { id: "MONTH", label: "Tháng này (30 ngày)" },
                        { id: "ALL", label: "Tất cả" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setExportPeriod(opt.id)}
                        className={`rounded-[8px] px-2.5 py-1 font-semibold transition-colors ${
                          exportPeriod === opt.id
                            ? "bg-white text-[#008F78] shadow-xs"
                            : "text-[#60758A] hover:text-[#182B43]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-8 px-3 text-xs"
                    onClick={() => {
                      const cutoff =
                        exportPeriod === "WEEK"
                          ? Date.now() - 7 * 86_400_000
                          : exportPeriod === "MONTH"
                            ? Date.now() - 30 * 86_400_000
                            : 0;
                      const rows = (data?.trips || [])
                        .filter((t) => !cutoff || new Date(t.created_at).getTime() >= cutoff)
                        .map((t, i) => [
                          i + 1,
                          t.id,
                          t.driver_name,
                          t.passenger_name,
                          t.origin_name,
                          t.dest_name,
                          t.match_status,
                          t.cancel_reason || "",
                          new Date(t.created_at).toLocaleString("vi-VN"),
                        ]);
                      downloadCsvReport(
                        `ktxgo_chuyen_di_${exportPeriod.toLowerCase()}.csv`,
                        ["STT", "Mã chuyến", "Chủ xe", "Người đi cùng", "Điểm đón", "Điểm trả", "Trạng thái", "Mức hủy", "Thời gian tạo"],
                        rows
                      );
                    }}
                  >
                    <Download className="h-3.5 w-3.5 text-[#008F78]" />
                    Chuyến đi
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    className="h-8 px-3 text-xs"
                    onClick={() => {
                      const cutoff =
                        exportPeriod === "WEEK"
                          ? Date.now() - 7 * 86_400_000
                          : exportPeriod === "MONTH"
                            ? Date.now() - 30 * 86_400_000
                            : 0;
                      const rows = (data?.reports || [])
                        .filter((r) => !cutoff || new Date(r.created_at).getTime() >= cutoff)
                        .map((r, i) => [
                          i + 1,
                          r.reporter_name,
                          r.reporter_email,
                          r.reporter_university,
                          r.accused_user_name || "",
                          r.reason,
                          r.admin_resolution || "Chờ xử lý",
                          new Date(r.created_at).toLocaleString("vi-VN"),
                        ]);
                      downloadCsvReport(
                        `ktxgo_vi_pham_su_co_${exportPeriod.toLowerCase()}.csv`,
                        ["STT", "Người báo cáo", "Email", "Trường", "Người bị báo cáo", "Lý do", "Kết quả xử lý", "Thời gian"],
                        rows
                      );
                    }}
                  >
                    <Download className="h-3.5 w-3.5 text-[#C8434A]" />
                    Sự cố &amp; Vi phạm
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    className="h-8 px-3 text-xs"
                    onClick={() => {
                      const cutoff =
                        exportPeriod === "WEEK"
                          ? Date.now() - 7 * 86_400_000
                          : exportPeriod === "MONTH"
                            ? Date.now() - 30 * 86_400_000
                            : 0;
                      const rows = (data?.users || [])
                        .filter(
                          (u) =>
                            u.is_verified_student &&
                            (!cutoff || new Date(u.created_at).getTime() >= cutoff)
                        )
                        .map((u, i) => [
                          i + 1,
                          u.full_name,
                          u.student_email,
                          u.university,
                          u.dorm_zone === "KHU_B" ? "KTX Khu B" : "KTX Khu A",
                          u.gender === "NU" ? "Nữ" : u.gender === "NAM" ? "Nam" : "Khác",
                          u.license_plate ? `${u.vehicle_desc || "Xe máy"} (${u.license_plate})` : "Chỉ đi cùng",
                          u.trust_score,
                          u.no_show_count,
                          new Date(u.created_at).toLocaleString("vi-VN"),
                        ]);
                      downloadCsvReport(
                        `ktxgo_sinh_vien_da_duyet_${exportPeriod.toLowerCase()}.csv`,
                        ["STT", "Họ và tên", "Email .edu", "Trường", "Khu KTX", "Giới tính", "Xe đăng ký", "Điểm uy tín", "Số lần No-Show", "Ngày đăng ký"],
                        rows
                      );
                    }}
                  >
                    <Download className="h-3.5 w-3.5 text-[#008F78]" />
                    Sinh viên đã duyệt
                  </Button>
                </div>
              </Card>

              {/* 4 KPI Cards */}
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="rounded-[16px] border-[#E2EAF2] p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[#60758A]">
                      Tổng lượt đi chung
                    </span>
                    <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#F2F6FA] text-[#182B43]">
                      <Bike className="h-5 w-5" />
                    </div>
                  </div>
                  <p className="mt-3 text-[28px] font-bold text-[#182B43]">
                    {stats?.totalTrips ?? 0}
                  </p>
                  <p className="mt-1 text-[12px] text-[#60758A]">
                    {stats?.totalRidesPosted ?? 0} tin đăng · {stats?.openRides ?? 0} đang mở
                  </p>
                </Card>

                <Card className="rounded-[16px] border-[#E2EAF2] p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[#60758A]">
                      Đi chung thành công
                    </span>
                    <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#DDF5EF] text-[#008F78]">
                      <CheckCircle2 className="h-5 w-5" />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <p className="text-[28px] font-bold text-[#008F78]">
                      {stats?.completedTrips ?? 0}
                    </p>
                    <span className="rounded-[8px] bg-[#DDF5EF] px-2 py-0.5 text-[12px] font-bold text-[#087F72]">
                      {stats?.successRate ?? 0}%
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] text-[#60758A]">
                    {stats?.inProgressTrips ?? 0} lượt đang trao đổi / đã chốt
                  </p>
                </Card>

                <Card className="rounded-[16px] border-[#E2EAF2] p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[#60758A]">
                      Chuyến thất bại / Hủy
                    </span>
                    <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#E76F75]/15 text-[#E76F75]">
                      <XCircle className="h-5 w-5" />
                    </div>
                  </div>
                  <p className="mt-3 text-[28px] font-bold text-[#E76F75]">
                    {stats?.failedTrips ?? 0}
                  </p>
                  <p className="mt-1 text-[12px] text-[#60758A]">
                    Hủy: {stats?.cancelledTrips ?? 0} · Bùng kèo: {stats?.noShowTrips ?? 0} · Quá hạn:{" "}
                    {stats?.expiredTrips ?? 0}
                  </p>
                </Card>

                <Card
                  onClick={() => setSection("APPROVALS")}
                  className="cursor-pointer rounded-[16px] border-[#E2EAF2] p-5 transition-colors hover:border-[#008F78]/40"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[#60758A]">
                      Đăng ký mới chờ duyệt
                    </span>
                    <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#F4B942]/20 text-[#9A6B06]">
                      <UserCheck className="h-5 w-5" />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <p className="text-[28px] font-bold text-[#182B43]">
                      {stats?.pendingRegistrations ?? 0}
                    </p>
                    <span className="text-[12px] font-semibold text-[#60758A]">
                      tài khoản mới
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] font-semibold text-[#008F78]">
                    {stats?.pendingReports ?? 0} báo cáo sự cố chờ xử lý →
                  </p>
                </Card>
              </section>

              {/* Charts & Dorm Summary */}
              <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <Card className="space-y-4 rounded-[16px] border-[#E2EAF2] p-5 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="h-5 w-5 text-[#008F78]" />
                      <h2 className="text-[16px] font-bold text-[#182B43]">
                        Biểu đồ tỉ lệ Thành công &amp; Thất bại
                      </h2>
                    </div>
                    <span className="text-[12px] font-semibold text-[#60758A]">
                      {totalFinished} lượt đã kết thúc
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex h-4 w-full overflow-hidden rounded-full bg-[#F2F6FA]">
                      {totalFinished > 0 ? (
                        <>
                          <div
                            style={{ width: `${completedPct}%` }}
                            className="h-full bg-[#008F78] transition-all"
                          />
                          <div
                            style={{ width: `${failedPct}%` }}
                            className="h-full bg-[#E76F75] transition-all"
                          />
                        </>
                      ) : (
                        <div className="h-full w-full bg-[#E2EAF2]" />
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[12px] font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-[#008F78]">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#008F78]" />
                        Thành công ({completedPct}%)
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#E76F75]">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#E76F75]" />
                        Thất bại ({failedPct}%)
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-[#EEF2F6] rounded-[12px] border border-[#E2EAF2] bg-[#F2F6FA]/50 px-4">
                    {[
                      {
                        label: "Hoàn thành thành công (COMPLETED)",
                        count: stats?.completedTrips ?? 0,
                        color: "text-[#008F78]",
                      },
                      {
                        label: "Đang trao đổi / Đã chốt chuyến",
                        count: stats?.inProgressTrips ?? 0,
                        color: "text-[#9A6B06]",
                      },
                      {
                        label: "Hủy chuyến (CANCELLED)",
                        count: stats?.cancelledTrips ?? 0,
                        color: "text-[#E76F75]",
                      },
                      {
                        label: "Bùng kèo không đến (NO_SHOW)",
                        count: stats?.noShowTrips ?? 0,
                        color: "text-[#C8434A]",
                      },
                      {
                        label: "Quá hạn chưa xác nhận (EXPIRED)",
                        count: stats?.expiredTrips ?? 0,
                        color: "text-[#60758A]",
                      },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between py-2.5 text-[13px]"
                      >
                        <span className="text-[#60758A]">{row.label}</span>
                        <span className={`font-bold ${row.color}`}>{row.count}</span>
                      </div>
                    ))}
                  </div>
                </Card>

                {/* Right: Dorm Student Overview & Quick Actions */}
                <Card className="flex flex-col justify-between space-y-4 rounded-[16px] border-[#E2EAF2] p-5 lg:col-span-5">
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-5 w-5 text-[#008F78]" />
                      <h2 className="text-[16px] font-bold text-[#182B43]">
                        Sinh viên tham gia theo Khu KTX
                      </h2>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-[12px] border border-[#E2EAF2] bg-[#F2F6FA] p-4">
                        <p className="text-[12px] font-semibold text-[#60758A]">
                          KTX Khu A
                        </p>
                        <p className="mt-1 text-[24px] font-bold text-[#182B43]">
                          {stats?.khuAUsers ?? 0}
                        </p>
                        <p className="text-[11px] text-[#60758A]">đã duyệt kích hoạt</p>
                      </div>
                      <div className="rounded-[12px] border border-[#E2EAF2] bg-[#DDF5EF]/60 p-4">
                        <p className="text-[12px] font-semibold text-[#087F72]">
                          KTX Khu B
                        </p>
                        <p className="mt-1 text-[24px] font-bold text-[#008F78]">
                          {stats?.khuBUsers ?? 0}
                        </p>
                        <p className="text-[11px] text-[#60758A]">đã duyệt kích hoạt</p>
                      </div>
                    </div>

                    <div className="space-y-2 rounded-[12px] border border-[#E2EAF2] bg-[#FFFFFF] p-4">
                      <p className="text-[13px] font-bold text-[#182B43]">
                        Tình trạng tài khoản &amp; kỷ luật
                      </p>
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="text-[#60758A]">Tổng tài khoản sinh viên</span>
                        <span className="font-bold text-[#182B43]">
                          {stats?.totalUsers ?? 0}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="text-[#60758A]">Đăng ký mới chờ duyệt</span>
                        <span className="font-bold text-[#9A6B06]">
                          {stats?.pendingRegistrations ?? 0}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="text-[#60758A]">Đang bị khóa / Ban</span>
                        <span className="font-bold text-[#E76F75]">
                          {stats?.lockedOrBannedUsers ?? 0}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => setSection("APPROVALS")}
                      className="h-10 text-[13px]"
                    >
                      Duyệt ĐK mới ({stats?.pendingRegistrations ?? 0})
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setSection("REPORTS")}
                      className="h-10 text-[13px]"
                    >
                      Duyệt sự cố ({stats?.pendingReports ?? 0})
                    </Button>
                  </div>
                </Card>
              </section>
            </>
          )}

          {/* ==================== VIEW 2: NEW ACCOUNT & VEHICLE APPROVALS ==================== */}
          {section === "APPROVALS" && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[13px] font-semibold text-[#60758A]">
                  <strong className="text-[#182B43]">
                    {pendingRegistrationsList.length}
                  </strong>{" "}
                  tài khoản mới chờ duyệt ·{" "}
                  <strong className="text-[#008F78]">
                    {pendingVehiclesList.length}
                  </strong>{" "}
                  hồ sơ xe máy (GPLX, Cà vẹt, CCCD) chờ duyệt.
                </p>
                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#60758A]" />
                  <Input
                    value={approvalQuery}
                    onChange={(e) => setApprovalQuery(e.target.value)}
                    placeholder="Tìm tên, email .edu.vn, biển số..."
                    className="h-10 rounded-[10px] pl-9 text-[13px]"
                  />
                </div>
              </div>

              {userActionMsg && (
                <div className="rounded-[12px] border border-[#C3EAE0] bg-[#DDF5EF] px-4 py-3 text-[13px] font-semibold text-[#087F72]">
                  {userActionMsg}
                </div>
              )}

              {/* PHẦN A: HỒ SƠ ĐĂNG KÝ XE MÁY CHỜ DUYỆT TỪ TRANG CÁ NHÂN */}
              <div className="space-y-3">
                <h2 className="flex items-center gap-2 text-[15px] font-bold text-[#182B43]">
                  <Bike className="h-4 w-4 text-[#008F78]" />
                  Hồ sơ đăng ký / cập nhật Xe máy chờ duyệt ({pendingVehiclesList.length})
                </h2>

                {pendingVehiclesList.length === 0 ? (
                  <Card className="rounded-[14px] border-[#E2EAF2] p-5 text-center text-[13px] text-[#60758A]">
                    Không có hồ sơ xe máy nào đang chờ phê duyệt.
                  </Card>
                ) : (
                  <div className="space-y-3">
                    {pendingVehiclesList.map((u) => {
                      const vDocs = parseVehicleDocs(u);
                      const docItems = [
                        { label: "Giấy phép lái xe (GPLX)", url: vDocs.driverLicenseUrl },
                        { label: "Cà vẹt xe", url: vDocs.vehicleRegUrl },
                        { label: "Căn cước công dân (CCCD)", url: vDocs.cccdUrl },
                      ];
                      return (
                        <Card
                          key={`veh-${u.id}`}
                          className="flex flex-col gap-4 rounded-[16px] border-[#C3EAE0] bg-[#FFFFFF] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                        >
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-[15px] font-bold text-[#182B43]">
                                {u.full_name}
                              </p>
                              <span className="rounded-[8px] bg-[#F4B942]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#9A6B06]">
                                Chờ duyệt hồ sơ xe
                              </span>
                              <span className="rounded-[8px] bg-[#DDF5EF] px-2.5 py-0.5 text-[11px] font-bold text-[#008F78]">
                                {u.vehicle_desc || "Xe máy"} ({u.license_plate})
                              </span>
                            </div>
                            <p className="text-[12.5px] text-[#60758A]">
                              {u.student_email}
                              {u.phone ? ` · SĐT: ${u.phone}` : ""} · {u.university} ·{" "}
                              {u.dorm_zone === "KHU_B" ? "KTX Khu B" : "KTX Khu A"}
                            </p>
                            {(vDocs.vehicleRegNumber || vDocs.driverLicenseNumber) && (
                              <p className="text-[12px] font-medium text-[#182B43]">
                                {vDocs.vehicleType ? `Loại xe: ${vDocs.vehicleType}` : ""}
                                {vDocs.vehicleColor ? ` · Màu: ${vDocs.vehicleColor}` : ""}
                                {vDocs.vehicleRegNumber ? ` · Số ĐK xe: ${vDocs.vehicleRegNumber}` : ""}
                                {vDocs.driverLicenseNumber ? ` · Số GPLX: ${vDocs.driverLicenseNumber}` : ""}
                              </p>
                            )}

                            <div className="flex flex-wrap gap-2.5 pt-1">
                              {docItems.map((doc) =>
                                doc.url ? (
                                  <button
                                    key={doc.label}
                                    type="button"
                                    onClick={() =>
                                      setPreviewDoc({
                                        url: doc.url!,
                                        title: `${doc.label} — ${u.full_name} (${u.license_plate || ""})`,
                                      })
                                    }
                                    className="group flex items-center gap-2 rounded-[10px] border border-[#C3EAE0] bg-[#F7FBFA] p-2 text-left transition-colors hover:border-[#008F78]"
                                  >
                                    <img
                                      src={doc.url}
                                      alt={doc.label}
                                      className="h-12 w-16 rounded-[6px] border border-[#DCE5EE] object-cover"
                                    />
                                    <div>
                                      <p className="text-[11.5px] font-bold text-[#008F78] group-hover:underline">
                                        {doc.label}
                                      </p>
                                      <p className="text-[10.5px] text-[#60758A]">
                                        Bấm xem lớn
                                      </p>
                                    </div>
                                  </button>
                                ) : (
                                  <span
                                    key={doc.label}
                                    className="inline-flex items-center gap-1 rounded-[8px] border border-[#F4B942]/50 bg-[#F4B942]/10 px-2.5 py-1 text-[11px] font-semibold text-[#9A6B06]"
                                  >
                                    Thiếu ảnh: {doc.label}
                                  </span>
                                )
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="primary"
                              disabled={busyUserId === u.id}
                              onClick={async () => {
                                setBusyUserId(u.id);
                                setUserActionMsg(null);
                                const res = await approveDriverVehicle(u.id);
                                setUserActionMsg(res.message);
                                setBusyUserId(null);
                                if (res.ok) await loadDashboard();
                              }}
                              className="h-9 px-3.5 text-[13px]"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              Duyệt hồ sơ xe
                            </Button>
                            <Button
                              type="button"
                              variant="danger"
                              disabled={busyUserId === u.id}
                              onClick={() => {
                                setRejectReason("");
                                setRejectFormError(null);
                                setRejectTarget({ type: "VEHICLE", user: u });
                              }}
                              className="h-9 px-3.5 text-[13px]"
                            >
                              <XCircle className="h-4 w-4" />
                              Từ chối xe
                            </Button>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* PHẦN B: TÀI KHOẢN SINH VIÊN ĐĂNG KÝ MỚI */}
              <div className="space-y-3">
                <h2 className="flex items-center gap-2 text-[15px] font-bold text-[#182B43]">
                  <UserCheck className="h-4 w-4 text-[#008F78]" />
                  Tài khoản đăng ký mới chờ duyệt ({pendingRegistrationsList.length})
                </h2>

              {pendingRegistrationsList.length === 0 ? (
                <Card className="flex flex-col items-center justify-center rounded-[16px] border-[#E2EAF2] py-10 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#DDF5EF] text-[#008F78]">
                    <UserCheck className="h-6 w-6" />
                  </div>
                  <p className="mt-3 text-[15px] font-bold text-[#182B43]">
                    Hiện không có tài khoản đăng ký mới nào chờ duyệt
                  </p>
                  <p className="mt-1 max-w-md text-[13px] text-[#60758A]">
                    Khi sinh viên mới đăng ký bằng email .edu.vn và nộp ảnh CCCD / GPLX / Cà vẹt xe, hồ sơ sẽ xuất hiện ngay tại đây.
                  </p>
                </Card>
              ) : (
                <div className="space-y-3">
                  {pendingRegistrationsList.map((u) => {
                    const idDocs = parseIdentityDocs(u.student_card_url);
                    const vDocs = parseVehicleDocs(u);
                    const docCards = [
                      { label: "Thẻ sinh viên", url: idDocs.studentCardUrl, required: false },
                      { label: "Căn cước công dân (CCCD)", url: vDocs.cccdUrl || idDocs.cccdUrl, required: true },
                      ...(u.license_plate
                        ? [
                            { label: "Giấy phép lái xe (GPLX)", url: vDocs.driverLicenseUrl, required: true },
                            { label: "Cà vẹt xe", url: vDocs.vehicleRegUrl, required: true },
                          ]
                        : []),
                    ];

                    return (
                    <Card
                      key={u.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border-[#E2EAF2] p-5"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[15px] font-bold text-[#182B43]">
                            {u.full_name}
                          </p>
                          <span className="rounded-[8px] bg-[#F4B942]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#9A6B06]">
                            Chờ Cán bộ duyệt
                          </span>
                          <span className="rounded-[8px] bg-[#DDF5EF] px-2.5 py-0.5 text-[11px] font-semibold text-[#008F78]">
                            Đã xác thực OTP .edu.vn
                          </span>
                        </div>
                        <p className="text-[13px] text-[#60758A]">
                          Email:{" "}
                          <strong className="text-[#182B43]">
                            {u.student_email}
                          </strong>{" "}
                          · Trường:{" "}
                          <strong className="text-[#182B43]">
                            {u.university}
                          </strong>
                        </p>
                        <p className="text-[12.5px] text-[#60758A]">
                          Lưu trú:{" "}
                          <strong className="text-[#182B43]">
                            {u.dorm_zone === "KHU_B" ? "KTX Khu B" : "KTX Khu A"}
                          </strong>{" "}
                          · Giới tính:{" "}
                          <strong className="text-[#182B43]">
                            {u.gender === "NU"
                              ? "Nữ"
                              : u.gender === "NAM"
                                ? "Nam"
                                : "Khác"}
                          </strong>
                          {u.license_plate && (
                            <>
                              {" "}
                              · Đăng ký Chủ xe:{" "}
                              <strong className="text-[#008F78]">
                                {u.vehicle_desc || "Xe máy"} ({u.license_plate})
                              </strong>
                            </>
                          )}
                        </p>
                        {u.created_at && (
                          <p className="text-[11.5px] text-[#60758A]">
                            Gửi lúc: {new Date(u.created_at).toLocaleString("vi-VN")}
                          </p>
                        )}

                        {/* Minh chứng Thẻ SV, CCCD, GPLX, Cà vẹt xe */}
                        <div className="mt-2 flex flex-wrap gap-2.5 pt-1">
                          {docCards.map((doc) =>
                            doc.url ? (
                              <button
                                key={doc.label}
                                type="button"
                                onClick={() =>
                                  setPreviewDoc({
                                    url: doc.url!,
                                    title: `${doc.label} — ${u.full_name} (${u.student_email})`,
                                  })
                                }
                                className="group flex items-center gap-2 rounded-[10px] border border-[#C3EAE0] bg-[#F7FBFA] p-2 text-left transition-colors hover:border-[#008F78]"
                              >
                                <img
                                  src={doc.url}
                                  alt={doc.label}
                                  className="h-12 w-16 rounded-[6px] border border-[#DCE5EE] object-cover"
                                />
                                <div>
                                  <p className="text-[11.5px] font-bold text-[#008F78] group-hover:underline">
                                    {doc.label}
                                  </p>
                                  <p className="text-[10.5px] text-[#60758A]">
                                    Bấm phóng to
                                  </p>
                                </div>
                              </button>
                            ) : doc.required ? (
                              <div
                                key={doc.label}
                                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#F4B942]/60 bg-[#F4B942]/10 px-3 py-1.5 text-[11.5px] font-semibold text-[#9A6B06]"
                              >
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                Chưa nộp: {doc.label}
                              </div>
                            ) : null
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="primary"
                          disabled={busyUserId === u.id}
                          onClick={async () => {
                            setBusyUserId(u.id);
                            setUserActionMsg(null);
                            const res = await approveStudentRegistration(u.id, true);
                            setUserActionMsg(res.message);
                            setBusyUserId(null);
                            if (res.ok) await loadDashboard();
                          }}
                          className="h-9 px-3.5 text-[13px]"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {u.license_plate ? "Duyệt TK & Xe" : "Phê duyệt đăng ký"}
                        </Button>
                        {u.license_plate && (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={busyUserId === u.id}
                            onClick={async () => {
                              setBusyUserId(u.id);
                              setUserActionMsg(null);
                              const res = await approveStudentRegistration(u.id, false);
                              setUserActionMsg(res.message);
                              setBusyUserId(null);
                              if (res.ok) await loadDashboard();
                            }}
                            className="h-9 px-3 text-[12px]"
                          >
                            Chỉ duyệt TK
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="danger"
                          disabled={busyUserId === u.id}
                          onClick={() => {
                            setRejectReason("");
                            setRejectFormError(null);
                            setRejectTarget({ type: "REGISTRATION", user: u });
                          }}
                          className="h-9 px-3.5 text-[13px]"
                        >
                          <XCircle className="h-4 w-4" />
                          Từ chối
                        </Button>
                      </div>
                    </Card>
                    );
                  })}
                </div>
              )}
              </div>
            </section>
          )}

          {/* ==================== VIEW 3: ALL TRIPS MONITORING ==================== */}
          {section === "TRIPS" && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: "ALL", label: `Tất cả (${stats?.totalTrips ?? 0})` },
                      { id: "SUCCESS", label: `Thành công (${stats?.completedTrips ?? 0})` },
                      { id: "ACTIVE", label: `Đang diễn ra (${stats?.inProgressTrips ?? 0})` },
                      { id: "FAILED", label: `Thất bại / Hủy (${stats?.failedTrips ?? 0})` },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setTripFilter(pill.id)}
                      className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                        tripFilter === pill.id
                          ? "bg-[#008F78] text-white"
                          : "border border-[#DCE5EE] bg-white text-[#60758A] hover:bg-[#DDF5EF]/60"
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#60758A]" />
                  <Input
                    value={tripQuery}
                    onChange={(e) => setTripQuery(e.target.value)}
                    placeholder="Tìm theo tên sinh viên, tuyến đường..."
                    className="h-10 rounded-[10px] pl-9 text-[13px]"
                  />
                </div>
              </div>

              <Card className="overflow-hidden rounded-[16px] border-[#E2EAF2] p-0">
                {filteredTrips.length === 0 ? (
                  <div className="py-12 text-center">
                    <p className="text-[14px] font-bold text-[#182B43]">
                      Không có lượt đi chung nào khớp bộ lọc
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#EEF2F6]">
                    {filteredTrips.map((trip) => {
                      const badge = MATCH_STATUS_META[trip.match_status];
                      return (
                        <div
                          key={trip.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-[#F2F6FA]/50"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[14px] font-bold text-[#182B43]">
                              {trip.origin_name} → {trip.dest_name}
                            </p>
                            <p className="mt-0.5 text-[12.5px] text-[#60758A]">
                              Chủ xe:{" "}
                              <strong className="text-[#182B43]">
                                {trip.driver_name}
                              </strong>{" "}
                              · Người đi nhờ:{" "}
                              <strong className="text-[#182B43]">
                                {trip.passenger_name}
                              </strong>
                            </p>
                            {trip.cancel_reason && (
                              <p className="mt-1 text-[12px] italic text-[#E76F75]">
                                Lý do hủy: {trip.cancel_reason}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <span
                              className={`rounded-[8px] px-2.5 py-1 text-[11.5px] font-bold ${badge.badgeClass}`}
                            >
                              {badge.label}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11.5px] text-[#60758A]">
                              <Clock className="h-3.5 w-3.5" />
                              {new Date(trip.created_at).toLocaleString("vi-VN")}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            </section>
          )}

          {/* ==================== VIEW 4: INCIDENT REPORTS ==================== */}
          {section === "REPORTS" && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: "ALL", label: `Tất cả (${stats?.totalReports ?? 0})` },
                      { id: "PENDING", label: `Chờ duyệt (${stats?.pendingReports ?? 0})` },
                      { id: "RESOLVED", label: `Đã xử lý (${stats?.resolvedReports ?? 0})` },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setReportStatusFilter(pill.id)}
                      className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                        reportStatusFilter === pill.id
                          ? "bg-[#008F78] text-white"
                          : "border border-[#DCE5EE] bg-white text-[#60758A] hover:bg-[#DDF5EF]/60"
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
              </div>

              <Card className="grid grid-cols-1 gap-3 rounded-[16px] border-[#E2EAF2] p-4 sm:grid-cols-12">
                <div className="relative sm:col-span-8">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#60758A]" />
                  <Input
                    value={reportQuery}
                    onChange={(e) => setReportQuery(e.target.value)}
                    placeholder="Tìm theo tên sinh viên, email, mã báo cáo hoặc kết luận..."
                    className="h-10 rounded-[10px] pl-10 text-[13px]"
                  />
                </div>
                <div className="sm:col-span-4">
                  <Select
                    aria-label="Lọc theo loại sự cố"
                    value={reportReasonFilter}
                    onChange={(e) =>
                      setReportReasonFilter(e.target.value as ReportReasonFilter)
                    }
                    className="h-10 rounded-[10px] text-[13px]"
                  >
                    <option value="ALL">Tất cả loại sự cố</option>
                    <option value="NO_SHOW">Bùng kèo (NO_SHOW)</option>
                    <option value="UNSAFE">Mất an toàn (UNSAFE)</option>
                    <option value="APPEAL">Khiếu nại gỡ phạt (APPEAL)</option>
                    <option value="OTHER">Sự cố khác (OTHER)</option>
                  </Select>
                </div>
              </Card>

              {filteredReports.length === 0 ? (
                <Card className="flex flex-col items-center justify-center rounded-[16px] border-[#E2EAF2] py-12 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#DDF5EF] text-[#008F78]">
                    <ShieldCheck className="h-6 w-6" />
                  </div>
                  <p className="mt-3 text-[15px] font-bold text-[#182B43]">
                    Không có báo cáo sự cố nào trong mục này
                  </p>
                  <p className="mt-1 max-w-md text-[13px] text-[#60758A]">
                    Danh sách sẽ tự động cập nhật khi sinh viên gửi báo cáo sự cố hoặc đơn khiếu nại từ Box Chat.
                  </p>
                </Card>
              ) : (
                <div className="space-y-4">
                  {filteredReports.map((r) => {
                    const reasonMeta = REASON_META[r.reason] || REASON_META.OTHER;
                    const resBadge = getResolutionBadge(r.admin_resolution);
                    return (
                      <Card
                        key={r.id}
                        className="rounded-[16px] border-[#E2EAF2] p-5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded-[8px] px-2.5 py-1 text-[12px] font-bold ${reasonMeta.badgeClass}`}
                              >
                                {reasonMeta.label}
                              </span>
                              <span
                                className={`rounded-[8px] px-2.5 py-1 text-[12px] font-bold ${resBadge.cls}`}
                              >
                                {resBadge.label}
                              </span>
                            </div>
                            <p className="text-[14px] font-bold text-[#182B43]">
                              Người gửi: {r.reporter_name}
                              {r.reporter_university ? (
                                <span className="font-normal text-[#60758A]">
                                  {" "}
                                  · {r.reporter_university}
                                </span>
                              ) : null}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#60758A]">
                              {r.reporter_email && <span>Email: {r.reporter_email}</span>}
                              {r.accused_user_name && (
                                <span>
                                  Đối tượng liên quan:{" "}
                                  <strong className="text-[#182B43]">
                                    {r.accused_user_name}
                                  </strong>
                                </span>
                              )}
                              <span>Mã hội thoại: {r.conversation_id.slice(0, 8)}...</span>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1.5">
                            <span className="inline-flex items-center gap-1 text-[12px] text-[#60758A]">
                              <Clock className="h-3.5 w-3.5" />
                              {new Date(r.created_at).toLocaleString("vi-VN")}
                            </span>
                            {r.evidence_image_url && (
                              <a
                                href={r.evidence_image_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-[8px] bg-[#DDF5EF] px-2.5 py-1 text-[12px] font-semibold text-[#008F78] hover:bg-[#CBECE3]"
                              >
                                Xem ảnh minh chứng
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        </div>

                        <AdminReportActions
                          reportId={r.id}
                          reporterId={r.reporter_id}
                          accusedUserId={r.accused_user_id}
                          reason={r.reason}
                          currentResolution={r.admin_resolution}
                          onUpdated={loadDashboard}
                        />
                      </Card>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ==================== VIEW 5: LOCKED / BANNED ACCOUNTS ==================== */}
          {section === "USERS" && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setUserFilter("LOCKED_OR_BANNED")}
                    className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                      userFilter === "LOCKED_OR_BANNED"
                        ? "bg-[#E76F75] text-white"
                        : "border border-[#DCE5EE] bg-white text-[#60758A] hover:bg-[#F2F6FA]"
                    }`}
                  >
                    Đang bị khóa / Ban ({stats?.lockedOrBannedUsers ?? 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setUserFilter("ALL")}
                    className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                      userFilter === "ALL"
                        ? "bg-[#008F78] text-white"
                        : "border border-[#DCE5EE] bg-white text-[#60758A] hover:bg-[#DDF5EF]/60"
                    }`}
                  >
                    Tất cả sinh viên ({stats?.totalUsers ?? 0})
                  </button>
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#60758A]" />
                  <Input
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="Tìm tên, email hoặc trường..."
                    className="h-10 rounded-[10px] pl-9 text-[13px]"
                  />
                </div>
              </div>

              {userActionMsg && (
                <div className="rounded-[12px] border border-[#C3EAE0] bg-[#DDF5EF] px-4 py-3 text-[13px] font-semibold text-[#087F72]">
                  {userActionMsg}
                </div>
              )}

              {filteredUsers.length === 0 ? (
                <Card className="flex flex-col items-center justify-center rounded-[16px] border-[#E2EAF2] py-12 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#DDF5EF] text-[#008F78]">
                    <Users className="h-6 w-6" />
                  </div>
                  <p className="mt-3 text-[15px] font-bold text-[#182B43]">
                    {userFilter === "LOCKED_OR_BANNED"
                      ? "Hiện không có tài khoản sinh viên nào bị khóa / ban"
                      : "Không tìm thấy sinh viên phù hợp"}
                  </p>
                </Card>
              ) : (
                <div className="space-y-3">
                  {filteredUsers.map((u) => {
                    const isTempLocked = Boolean(
                      u.locked_until &&
                        new Date(u.locked_until).getTime() > Date.now()
                    );
                    const isRestricted = u.is_permanently_banned || isTempLocked;

                    return (
                      <Card
                        key={u.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border-[#E2EAF2] p-4 sm:p-5"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[15px] font-bold text-[#182B43]">
                              {u.full_name}
                            </p>
                            {u.is_permanently_banned ? (
                              <span className="rounded-[8px] bg-[#E76F75]/20 px-2 py-0.5 text-[11px] font-bold text-[#B8323A]">
                                Khóa vĩnh viễn (Ban)
                              </span>
                            ) : isTempLocked ? (
                              <span className="rounded-[8px] bg-[#F4B942]/20 px-2 py-0.5 text-[11px] font-bold text-[#9A6B06]">
                                Khóa tạm thời đến{" "}
                                {new Date(u.locked_until!).toLocaleString("vi-VN")}
                              </span>
                            ) : !u.is_verified_student ? (
                              <span className="rounded-[8px] bg-[#F4B942]/20 px-2 py-0.5 text-[11px] font-bold text-[#9A6B06]">
                                Chờ duyệt đăng ký
                              </span>
                            ) : (
                              <span className="rounded-[8px] bg-[#DDF5EF] px-2 py-0.5 text-[11px] font-bold text-[#008F78]">
                                Đang hoạt động
                              </span>
                            )}
                          </div>
                          <p className="text-[12.5px] text-[#60758A]">
                            {u.student_email} · {u.university} ·{" "}
                            {u.dorm_zone === "KHU_B" ? "KTX Khu B" : "KTX Khu A"}
                          </p>
                          <p className="text-[12px] text-[#60758A]">
                            Uy tín:{" "}
                            <strong className="text-[#182B43]">
                              {u.trust_score.toFixed(1)}
                            </strong>{" "}
                            · Hủy cận giờ (tháng):{" "}
                            <strong className="text-[#182B43]">
                              {u.yellow_cancel_count_month}
                            </strong>{" "}
                            · Bùng kèo (No-show):{" "}
                            <strong className="text-[#E76F75]">
                              {u.no_show_count}
                            </strong>
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {isRestricted ? (
                            <Button
                              type="button"
                              variant="primary"
                              disabled={busyUserId === u.id}
                              onClick={async () => {
                                setBusyUserId(u.id);
                                setUserActionMsg(null);
                                const res = await unlockOrUnbanUser(u.id);
                                setUserActionMsg(res.message);
                                setBusyUserId(null);
                                if (res.ok) await loadDashboard();
                              }}
                              className="h-9 px-3.5 text-[13px]"
                            >
                              <Unlock className="h-4 w-4" />
                              Gỡ khóa / Mở lại
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="danger"
                              disabled={busyUserId === u.id}
                              onClick={async () => {
                                if (
                                  !window.confirm(
                                    `Khóa vĩnh viễn tài khoản ${u.full_name} (${u.student_email})?`
                                  )
                                ) {
                                  return;
                                }
                                setBusyUserId(u.id);
                                setUserActionMsg(null);
                                const res = await banUserDirectly(u.id);
                                setUserActionMsg(res.message);
                                setBusyUserId(null);
                                if (res.ok) await loadDashboard();
                              }}
                              className="h-9 px-3.5 text-[13px]"
                            >
                              <Ban className="h-4 w-4" />
                              Khóa tài khoản
                            </Button>
                          )}
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ==================== VIEW 6: ADMIN PERSONAL PROFILE ==================== */}
          {section === "PROFILE" && (
            <section className="mx-auto max-w-2xl space-y-5">
              {/* Summary Header Card */}
              <Card className="rounded-[16px] border-[#E2EAF2] p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <label className="relative cursor-pointer">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={fullName}
                          className="h-16 w-16 rounded-full border-2 border-[#008F78]/30 object-cover"
                        />
                      ) : (
                        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#DDF5EF] text-2xl font-bold text-[#008F78]">
                          {(fullName || profile.full_name)
                            .trim()
                            .charAt(0)
                            .toUpperCase()}
                        </div>
                      )}
                      <span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-[#008F78] text-white shadow-sm">
                        <Camera className="h-3.5 w-3.5" />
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
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[18px] font-bold text-[#182B43]">
                          {fullName || profile.full_name}
                        </h2>
                        <span className="inline-flex items-center gap-1 rounded-[8px] bg-[#DDF5EF] px-2.5 py-0.5 text-[11px] font-bold text-[#008F78]">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Cán bộ quản lý (ADMIN)
                        </span>
                      </div>
                      <p className="mt-1 text-[13px] text-[#60758A]">
                        {profile.student_email}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[#60758A]">
                        {university} ·{" "}
                        {dormZone === "KHU_B" ? "KTX Khu B" : "KTX Khu A"}
                      </p>
                    </div>
                  </div>

                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl(null)}
                      className="inline-flex items-center gap-1 rounded-[10px] border border-[#E76F75]/30 px-3 py-1.5 text-xs font-semibold text-[#C8434A] hover:bg-[#E76F75]/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xóa ảnh đại diện
                    </button>
                  )}
                </div>
              </Card>

              {/* Personal Info Form */}
              <Card className="rounded-[16px] border-[#E2EAF2] p-5">
                <form
                  className="space-y-4"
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
                  <h3 className="inline-flex items-center gap-2 text-[15px] font-bold text-[#182B43]">
                    <UserCog className="h-4 w-4 text-[#008F78]" />
                    Chỉnh sửa thông tin Cán bộ quản lý
                  </h3>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-fullname">Họ và tên</Label>
                      <Input
                        id="admin-fullname"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-role">Vai trò hệ thống</Label>
                      <Input
                        id="admin-role"
                        disabled
                        value="Cán bộ quản lý (ADMIN)"
                        className="bg-[#F2F6FA] font-semibold text-[#008F78]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-email">Email công vụ / tài khoản</Label>
                      <Input
                        id="admin-email"
                        disabled
                        value={profile.student_email}
                        className="bg-[#F2F6FA] text-[#60758A]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-gender">Giới tính</Label>
                      <Select
                        id="admin-gender"
                        value={gender}
                        onChange={(e) => setGender(e.target.value as Gender)}
                      >
                        <option value="NAM">Nam</option>
                        <option value="NU">Nữ</option>
                        <option value="KHAC">Khác</option>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-uni">Đơn vị / Trường công tác</Label>
                      <Select
                        id="admin-uni"
                        value={university}
                        onChange={(e) => setUniversity(e.target.value)}
                      >
                        {UNIVERSITIES.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-dorm">Khu vực KTX phụ trách</Label>
                      <Select
                        id="admin-dorm"
                        value={dormZone}
                        onChange={(e) => setDormZone(e.target.value as DormZone)}
                      >
                        <option value="KHU_B">KTX Khu B</option>
                        <option value="KHU_A">KTX Khu A</option>
                      </Select>
                    </div>
                  </div>

                  {profileNotice && (
                    <p className="rounded-[10px] bg-[#DDF5EF] p-3 text-xs font-bold text-[#087F72]">
                      {profileNotice}
                    </p>
                  )}

                  <Button
                    type="submit"
                    disabled={savingProfile}
                    className="w-full"
                  >
                    {savingProfile
                      ? "Đang lưu..."
                      : "Lưu thông tin hồ sơ & ảnh đại diện"}
                  </Button>
                </form>
              </Card>

              {/* Change Admin Password Card */}
              <Card className="rounded-[16px] border-[#E2EAF2] p-5">
                <form
                  className="space-y-4"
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
                  <h3 className="inline-flex items-center gap-2 text-[15px] font-bold text-[#182B43]">
                    <KeyRound className="h-4 w-4 text-[#008F78]" />
                    Đổi mật khẩu tài khoản Cán bộ quản lý
                  </h3>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-newpass">Mật khẩu mới</Label>
                      <Input
                        id="admin-newpass"
                        type="password"
                        required
                        minLength={6}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Tối thiểu 6 ký tự"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-confirmpass">
                        Xác nhận mật khẩu mới
                      </Label>
                      <Input
                        id="admin-confirmpass"
                        type="password"
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Nhập lại mật khẩu mới"
                      />
                    </div>
                  </div>

                  {passNotice && (
                    <p className="rounded-[10px] bg-[#DDF5EF] p-3 text-xs font-bold text-[#087F72]">
                      {passNotice}
                    </p>
                  )}

                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={savingPass}
                    className="w-full"
                  >
                    {savingPass ? "Đang cập nhật..." : "Cập nhật mật khẩu mới"}
                  </Button>
                </form>
              </Card>
            </section>
          )}
        </main>
      </div>

      {/* MOBILE BOTTOM NAV FOR ADMIN */}
      <nav
        aria-label="Điều hướng quản trị di động"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-6 border-t border-[#E2EAF2] bg-[#FFFFFF] px-1 py-1.5 lg:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-[10px] py-1.5 text-[10px] font-semibold ${
                active ? "bg-[#DDF5EF] text-[#008F78]" : "text-[#60758A]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="max-w-full truncate px-0.5">
                {item.mobileLabel}
              </span>
              {item.badge ? (
                <span className="absolute right-1 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E76F75] px-1 text-[9px] font-bold text-white">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Modal nhập lý do từ chối hồ sơ (bắt buộc) */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#182B43]/65 p-4 backdrop-blur-[2px]"
          onClick={() => {
            if (!busyUserId) setRejectTarget(null);
          }}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-[16px] border border-[#E76F75]/40 bg-white p-5 shadow-[0_12px_32px_rgba(24,43,67,0.22)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="flex items-center gap-2 text-[16px] font-bold text-[#182B43]">
                <XCircle className="h-5 w-5 text-[#E76F75]" />
                {rejectTarget.type === "VEHICLE"
                  ? "Từ chối hồ sơ xe máy"
                  : "Từ chối hồ sơ đăng ký tài khoản"}
              </h3>
              <p className="text-[12.5px] text-[#60758A]">
                Sinh viên:{" "}
                <strong className="text-[#182B43]">
                  {rejectTarget.user.full_name}
                </strong>{" "}
                ({rejectTarget.user.student_email})
                {rejectTarget.type === "VEHICLE" &&
                  rejectTarget.user.license_plate && (
                    <>
                      {" · "}Biển số:{" "}
                      <strong className="text-[#182B43]">
                        {rejectTarget.user.license_plate}
                      </strong>
                    </>
                  )}
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-[12.5px] font-bold text-[#182B43]">
                Lý do từ chối *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(rejectTarget.type === "VEHICLE"
                  ? [
                      "Ảnh GPLX bị mờ, không rõ thông tin",
                      "Ảnh Cà vẹt xe không khớp biển số",
                      "Ảnh CCCD bị chói / thiếu góc",
                      "Giấy tờ không hợp lệ, vui lòng chụp lại bản gốc",
                    ]
                  : [
                      "Ảnh CCCD / Thẻ SV bị mờ, không đọc được",
                      "Thông tin cá nhân không khớp giấy tờ",
                      "Email hoặc thông tin KTX chưa hợp lệ",
                    ]
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setRejectReason(preset);
                      setRejectFormError(null);
                    }}
                    className="rounded-[8px] border border-[#DCE5EE] bg-[#F2F6FA] px-2.5 py-1 text-[11px] font-semibold text-[#182B43] transition hover:border-[#E76F75] hover:bg-[#FFF5F5] hover:text-[#C8434A]"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  setRejectFormError(null);
                }}
                placeholder="Nhập lý do từ chối cụ thể để sinh viên biết và bổ sung lại..."
                className="w-full rounded-[12px] border border-[#DCE5EE] bg-[#F8FAFC] px-3 py-2 text-[13px] text-[#182B43] focus:border-[#E76F75] focus:bg-white focus:outline-none"
              />
              {rejectFormError && (
                <p className="text-[12px] font-semibold text-[#C8434A]">
                  {rejectFormError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={busyUserId !== null}
                onClick={() => setRejectTarget(null)}
                className="h-9 px-3.5 text-[13px]"
              >
                Hủy bỏ
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={busyUserId !== null}
                onClick={async () => {
                  if (!rejectReason.trim()) {
                    setRejectFormError("Vui lòng nhập lý do từ chối trước khi xác nhận.");
                    return;
                  }
                  const target = rejectTarget;
                  setBusyUserId(target.user.id);
                  setUserActionMsg(null);
                  const res =
                    target.type === "VEHICLE"
                      ? await rejectDriverVehicle(target.user.id, rejectReason)
                      : await rejectStudentRegistration(
                          target.user.id,
                          rejectReason
                        );
                  setUserActionMsg(res.message);
                  setBusyUserId(null);
                  if (res.ok) {
                    setRejectTarget(null);
                    setRejectReason("");
                    await loadDashboard();
                  } else {
                    setRejectFormError(res.message);
                  }
                }}
                className="h-9 px-4 text-[13px]"
              >
                <XCircle className="h-4 w-4" />
                {busyUserId ? "Đang xử lý..." : "Xác nhận từ chối"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox phóng to ảnh Thẻ sinh viên / Giấy tờ xe */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#182B43]/75 p-4 backdrop-blur-xs"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-[20px] border border-[#DCE5EE] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2EAF2] px-5 py-3.5">
              <p className="truncate pr-4 text-[14px] font-bold text-[#182B43]">
                {previewDoc.title}
              </p>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded-[8px] border border-[#DCE5EE] px-2.5 py-1 text-[12px] font-semibold text-[#60758A] hover:bg-[#F2F6FA] hover:text-[#182B43]"
              >
                Đóng
              </button>
            </div>
            <div className="flex max-h-[75vh] items-center justify-center bg-[#F7FAFC] p-4">
              <img
                src={previewDoc.url}
                alt={previewDoc.title}
                className="max-h-[68vh] w-auto rounded-[10px] border border-[#DCE5EE] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
