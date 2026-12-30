"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Ban,
  Bike,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileWarning,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Route,
  Search,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Unlock,
  UserCog,
  Users,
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
  banUserDirectly,
  createAdvertisement,
  createManagedUser,
  deleteAdvertisement,
  deleteManagedUser,
  fetchAdminDashboardData,
  lockUserForDays,
  toggleAdvertisement,
  unlockOrUnbanUser,
  updateManagedUser,
  type AdminDashboardData,
  type AdminManagedUser,
} from "@/lib/services/admin";
import { UNIVERSITIES } from "@/lib/constants/domains";
import { AdminReportActions } from "@/components/AdminReportActions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import type {
  DormZone,
  Gender,
  MatchStatus,
  Profile,
  UserRole,
} from "@/types/database";

type AdminSection =
  | "OVERVIEW"
  | "TRIPS"
  | "REPORTS"
  | "ADS"
  | "USERS"
  | "PROFILE";

type ReportStatusFilter = "ALL" | "PENDING" | "RESOLVED";
type ReportReasonFilter = "ALL" | "NO_SHOW" | "UNSAFE" | "APPEAL" | "OTHER";
type TripStatusFilter = "ALL" | "SUCCESS" | "ACTIVE" | "FAILED";
type UserStatusFilter = "ALL" | "ACTIVE" | "TEMP_LOCKED" | "BANNED";
type UserRoleFilter = "ALL" | UserRole;
type DormFilter = "ALL" | DormZone;

interface AdminDashboardProps {
  profile: Profile;
  onRefresh?: () => void;
  onSignedOut?: () => void;
}

const ROLE_META: Record<UserRole, { label: string; badgeClass: string }> = {
  USER: {
    label: "Người dùng",
    badgeClass: "bg-[#F2F6FA] text-[#4A657C]",
  },
  MANAGER: {
    label: "Quản lý",
    badgeClass: "bg-[#F4B942]/20 text-[#9A6B06]",
  },
  ADMIN: {
    label: "Quản trị viên",
    badgeClass: "bg-[#DDF5EF] text-[#008F78]",
  },
};

const REASON_META: Record<string, { label: string; badgeClass: string }> = {
  NO_SHOW: {
    label: "Không đến điểm hẹn",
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
    label: "Không đến",
    badgeClass: "bg-[#E76F75]/20 text-[#B8323A]",
  },
  EXPIRED: {
    label: "Hết hạn",
    badgeClass: "bg-[#E76F75]/10 text-[#9A4A4F]",
  },
};

const ADMIN_RLS_SQL = `-- Cấp quyền 3 cấp (Người dùng / Quản lý / Quản trị viên) và bảng quảng cáo
-- Vui lòng chạy nội dung tệp supabase/migrations/0006_manager_role_and_ads.sql trong trình soạn thảo SQL của Supabase.`;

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
  const isAdmin = profile.role === "ADMIN";
  const roleLabel = isAdmin ? "Quản trị viên" : "Quản lý";

  const [section, setSection] = useState<AdminSection>("OVERVIEW");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [userActionMsg, setUserActionMsg] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  // Số ngày thống kê linh hoạt (0 = Tất cả)
  const [statsDays, setStatsDays] = useState<number>(7);
  const [customDaysInput, setCustomDaysInput] = useState<string>("7");

  // Hồ sơ cá nhân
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

  // Bộ lọc các bảng
  const [tripFilter, setTripFilter] = useState<TripStatusFilter>("ALL");
  const [tripQuery, setTripQuery] = useState("");
  const [reportStatusFilter, setReportStatusFilter] =
    useState<ReportStatusFilter>("ALL");
  const [reportReasonFilter, setReportReasonFilter] =
    useState<ReportReasonFilter>("ALL");
  const [reportQuery, setReportQuery] = useState("");
  const [userStatusFilter, setUserStatusFilter] =
    useState<UserStatusFilter>("ALL");
  const [userRoleFilter, setUserRoleFilter] = useState<UserRoleFilter>("ALL");
  const [userDormFilter, setUserDormFilter] = useState<DormFilter>("ALL");
  const [userQuery, setUserQuery] = useState("");

  // Hộp thoại tạm khóa theo số ngày
  const [lockTarget, setLockTarget] = useState<AdminManagedUser | null>(null);
  const [lockDays, setLockDays] = useState<string>("7");
  const [lockError, setLockError] = useState<string | null>(null);

  // Hộp thoại thêm / sửa tài khoản (chỉ Quản trị viên)
  const [userFormOpen, setUserFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminManagedUser | null>(null);
  const [formName, setFormName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formUni, setFormUni] = useState<string>(UNIVERSITIES[0]);
  const [formDorm, setFormDorm] = useState<DormZone>("KHU_A");
  const [formGender, setFormGender] = useState<Gender>("NAM");
  const [formRole, setFormRole] = useState<UserRole>("USER");
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Quản lý quảng cáo
  const [adTitle, setAdTitle] = useState("");
  const [adContent, setAdContent] = useState("");
  const [adLink, setAdLink] = useState("");
  const [adBusy, setAdBusy] = useState(false);
  const [adNotice, setAdNotice] = useState<string | null>(null);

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

  useEffect(() => {
    const supabase = createClient();
    const ch = supabase
      .channel("ktxgo-admin-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "incident_reports" },
        () => void loadDashboard()
      )
      .subscribe();
    const poll = setInterval(() => {
      void loadDashboard();
    }, 15000);
    return () => {
      clearInterval(poll);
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

  // Mốc thời gian thống kê động theo số ngày
  const cutoffMs = useMemo(
    () => (statsDays > 0 ? Date.now() - statsDays * 86_400_000 : 0),
    [statsDays]
  );

  const rangeTrips = useMemo(() => {
    if (!data) return [];
    if (!cutoffMs) return data.trips;
    return data.trips.filter((t) => new Date(t.created_at).getTime() >= cutoffMs);
  }, [data, cutoffMs]);

  const rangeReports = useMemo(() => {
    if (!data) return [];
    if (!cutoffMs) return data.reports;
    return data.reports.filter(
      (r) => new Date(r.created_at).getTime() >= cutoffMs
    );
  }, [data, cutoffMs]);

  const dynamicStats = useMemo(() => {
    const completedTrips = rangeTrips.filter(
      (t) => t.match_status === "COMPLETED"
    ).length;
    const cancelledTrips = rangeTrips.filter(
      (t) => t.match_status === "CANCELLED"
    ).length;
    const noShowTrips = rangeTrips.filter(
      (t) => t.match_status === "NO_SHOW"
    ).length;
    const expiredTrips = rangeTrips.filter(
      (t) => t.match_status === "EXPIRED"
    ).length;
    const inProgressTrips = rangeTrips.filter(
      (t) => t.match_status === "CHATTING" || t.match_status === "CONFIRMED"
    ).length;
    const failedTrips = cancelledTrips + noShowTrips + expiredTrips;
    const finishedTrips = completedTrips + failedTrips;
    const successRate =
      finishedTrips > 0
        ? Math.round((completedTrips / finishedTrips) * 100)
        : 0;
    const pendingReports = rangeReports.filter((r) => !r.admin_resolution).length;
    const nowMs = Date.now();
    const allUsers = data?.users || [];
    const lockedCount = allUsers.filter(
      (u) =>
        u.is_permanently_banned ||
        (u.locked_until && new Date(u.locked_until).getTime() > nowMs)
    ).length;

    return {
      totalTrips: rangeTrips.length,
      completedTrips,
      inProgressTrips,
      failedTrips,
      cancelledTrips,
      noShowTrips,
      expiredTrips,
      finishedTrips,
      successRate,
      failedRate: finishedTrips > 0 ? 100 - successRate : 0,
      pendingReports,
      totalReports: rangeReports.length,
      resolvedReports: rangeReports.length - pendingReports,
      totalUsers: allUsers.length,
      lockedCount,
      khuAUsers: allUsers.filter(
        (u) => u.dorm_zone === "KHU_A" && u.role === "USER"
      ).length,
      khuBUsers: allUsers.filter(
        (u) => u.dorm_zone === "KHU_B" && u.role === "USER"
      ).length,
    };
  }, [rangeTrips, rangeReports, data]);

  // Top 5 địa điểm yêu thích trong khoảng ngày đã chọn
  const top5Locations = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of rangeTrips) {
      if (t.dest_name) {
        counts.set(t.dest_name, (counts.get(t.dest_name) || 0) + 1);
      }
      if (t.origin_name) {
        counts.set(t.origin_name, (counts.get(t.origin_name) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [rangeTrips]);

  const filteredTrips = useMemo(() => {
    const q = tripQuery.trim().toLowerCase();
    return rangeTrips.filter((t) => {
      if (tripFilter === "SUCCESS" && t.match_status !== "COMPLETED")
        return false;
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
        const hay = `${t.driver_name} ${t.passenger_name} ${t.origin_name} ${t.dest_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rangeTrips, tripFilter, tripQuery]);

  const filteredReports = useMemo(() => {
    const q = reportQuery.trim().toLowerCase();
    return rangeReports.filter((r) => {
      if (reportStatusFilter === "PENDING" && r.admin_resolution) return false;
      if (reportStatusFilter === "RESOLVED" && !r.admin_resolution)
        return false;
      if (reportReasonFilter !== "ALL" && r.reason !== reportReasonFilter)
        return false;
      if (q) {
        const hay = `${r.reporter_name} ${r.reporter_email} ${r.accused_user_name || ""} ${r.reason} ${r.admin_resolution || ""} ${r.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rangeReports, reportStatusFilter, reportReasonFilter, reportQuery]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const nowMs = Date.now();
    const q = userQuery.trim().toLowerCase();
    return data.users.filter((u) => {
      const isTempLocked = Boolean(
        u.locked_until && new Date(u.locked_until).getTime() > nowMs
      );
      if (userStatusFilter === "BANNED" && !u.is_permanently_banned)
        return false;
      if (
        userStatusFilter === "TEMP_LOCKED" &&
        (u.is_permanently_banned || !isTempLocked)
      ) {
        return false;
      }
      if (
        userStatusFilter === "ACTIVE" &&
        (u.is_permanently_banned || isTempLocked)
      ) {
        return false;
      }
      if (userRoleFilter !== "ALL" && u.role !== userRoleFilter) return false;
      if (userDormFilter !== "ALL" && u.dorm_zone !== userDormFilter)
        return false;
      if (q) {
        const hay = `${u.full_name} ${u.student_email} ${u.university}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, userStatusFilter, userRoleFilter, userDormFilter, userQuery]);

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
      id: "TRIPS",
      label: "Quản lý chuyến đi",
      mobileLabel: "Chuyến đi",
      icon: Route,
    },
    {
      id: "REPORTS",
      label: "Báo cáo sự cố",
      mobileLabel: "Sự cố",
      icon: FileWarning,
      badge: dynamicStats.pendingReports || undefined,
    },
    {
      id: "ADS",
      label: "Đăng quảng cáo",
      mobileLabel: "Quảng cáo",
      icon: Megaphone,
    },
    {
      id: "USERS",
      label: isAdmin ? "Quản lý người dùng" : "Quản lý tài khoản",
      mobileLabel: "Tài khoản",
      icon: Users,
      badge: dynamicStats.lockedCount || undefined,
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
      title: `Tổng quan hệ thống (${roleLabel})`,
      desc: "Thống kê chuyến đi theo số ngày tùy chọn và danh sách 5 địa điểm yêu thích nhất",
    },
    TRIPS: {
      title: "Quản lý toàn bộ chuyến đi",
      desc: "Theo dõi, lọc và giám sát trạng thái ghép chuyến giữa sinh viên KTX Khu A và Khu B",
    },
    REPORTS: {
      title: "Xử lý báo cáo sự cố",
      desc: "Xem ảnh minh chứng, xét duyệt khiếu nại và xử lý vi phạm",
    },
    ADS: {
      title: "Quản lý quảng cáo & Thông báo",
      desc: "Đăng tải, tạm ẩn hoặc xóa các nội dung quảng cáo và thông báo hiển thị cho sinh viên",
    },
    USERS: {
      title: isAdmin ? "Quản lý người dùng (3 cấp)" : "Quản lý tài khoản người dùng",
      desc: isAdmin
        ? "Thêm, sửa, xóa tài khoản và tạm khóa người dùng theo số ngày tùy chọn"
        : "Tạm khóa người dùng theo số ngày tùy chọn — hệ thống tự động mở lại khi hết hạn",
    },
    PROFILE: {
      title: `Hồ sơ ${roleLabel}`,
      desc: "Cập nhật thông tin cá nhân, ảnh đại diện và đổi mật khẩu tài khoản",
    },
  };

  const openCreateUserModal = () => {
    setEditingUser(null);
    setFormName("");
    setFormEmail("");
    setFormUni(UNIVERSITIES[0]);
    setFormDorm("KHU_A");
    setFormGender("NAM");
    setFormRole("USER");
    setFormError(null);
    setUserFormOpen(true);
  };

  const openEditUserModal = (u: AdminManagedUser) => {
    setEditingUser(u);
    setFormName(u.full_name);
    setFormEmail(u.student_email);
    setFormUni(
      UNIVERSITIES.includes(u.university as (typeof UNIVERSITIES)[number])
        ? u.university
        : UNIVERSITIES[0]
    );
    setFormDorm(u.dorm_zone === "KHU_B" ? "KHU_B" : "KHU_A");
    setFormGender(u.gender);
    setFormRole(u.role);
    setFormError(null);
    setUserFormOpen(true);
  };

  const applyCustomDays = () => {
    const parsed = parseInt(customDaysInput, 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      setStatsDays(Math.min(3650, parsed));
    } else {
      setStatsDays(0);
      setCustomDaysInput("0");
    }
  };

  const periodLabel = statsDays > 0 ? `${statsDays} ngày gần đây` : "Tất cả thời gian";

  return (
    <div className="flex min-h-screen bg-[#F2F6FA] text-[#182B43]">
      {/* Thanh điều hướng bên trái (máy tính) */}
      <aside className="hidden w-[256px] shrink-0 flex-col justify-between border-r border-[#E2EAF2] bg-[#FFFFFF] lg:flex lg:sticky lg:top-0 lg:h-screen">
        <div>
          <div className="flex items-center gap-3 border-b border-[#EEF2F6] px-5 py-5">
            <img
              src={`${process.env.NODE_ENV === "production" ? "/KTX.GO" : ""}/images/ktxgo-logo.jpg`}
              alt="Biểu trưng KTXGo"
              className="h-10 w-10 shrink-0 rounded-[12px] border border-[#E2EAF2] bg-white object-cover p-0.5"
            />
            <div className="min-w-0">
              <p className="text-[18px] font-bold leading-none tracking-tight text-[#182B43]">
                {isAdmin ? "Quản trị KTXGo" : "Quản lý KTXGo"}
              </p>
              <p className="mt-1 text-[11px] font-medium text-[#60758A]">
                Cổng {roleLabel} KTX
              </p>
            </div>
          </div>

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
                  <span className="flex min-w-0 items-center gap-3">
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
              <span
                className={`mt-1 inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[10px] font-bold ${ROLE_META[profile.role].badgeClass}`}
              >
                {roleLabel}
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

      {/* Nội dung chính */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-10">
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
                    Đã sao chép
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#008F78]" />
                    Sao chép hướng dẫn cấu hình
                  </>
                )}
              </Button>
            </div>
          )}

          {/* ==================== 1. TỔNG QUAN & THỐNG KÊ ==================== */}
          {section === "OVERVIEW" && (
            <>
              {/* Bộ chọn số ngày thống kê linh hoạt + xuất báo cáo */}
              <Card className="space-y-3 rounded-[16px] border-[#E2EAF2] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#182B43]">
                      <Calendar className="h-4 w-4 text-[#008F78]" />
                      Khoảng ngày thống kê:
                    </span>
                    <div className="inline-flex flex-wrap rounded-[10px] border border-[#DCE5EE] bg-[#F2F6FA] p-0.5 text-xs">
                      {[
                        { days: 7, label: "7 ngày" },
                        { days: 10, label: "10 ngày" },
                        { days: 20, label: "20 ngày" },
                        { days: 30, label: "30 ngày" },
                        { days: 0, label: "Tất cả" },
                      ].map((opt) => (
                        <button
                          key={opt.days}
                          type="button"
                          onClick={() => {
                            setStatsDays(opt.days);
                            setCustomDaysInput(String(opt.days));
                          }}
                          className={`rounded-[8px] px-2.5 py-1 font-semibold transition-colors ${
                            statsDays === opt.days
                              ? "bg-white text-[#008F78] shadow-xs"
                              : "text-[#60758A] hover:text-[#182B43]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Input
                        type="number"
                        min={1}
                        max={3650}
                        value={customDaysInput}
                        onChange={(e) => setCustomDaysInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") applyCustomDays();
                        }}
                        placeholder="Số ngày"
                        className="h-9 w-20 rounded-[8px] px-2 text-center text-xs"
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={applyCustomDays}
                        className="h-9 shrink-0 whitespace-nowrap rounded-[8px] px-3.5 text-xs"
                      >
                        Áp dụng
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-8 px-3 text-xs"
                      onClick={() => {
                        const rows = rangeTrips.map((t, i) => [
                          i + 1,
                          t.id,
                          t.driver_name,
                          t.passenger_name,
                          t.origin_name,
                          t.dest_name,
                          MATCH_STATUS_META[t.match_status].label,
                          new Date(t.created_at).toLocaleString("vi-VN"),
                        ]);
                        downloadCsvReport(
                          `ktxgo_chuyen_di_${statsDays || "tat_ca"}_ngay.csv`,
                          [
                            "STT",
                            "Mã chuyến",
                            "Người đăng",
                            "Người đi cùng",
                            "Điểm đón",
                            "Điểm trả",
                            "Trạng thái",
                            "Thời gian tạo",
                          ],
                          rows
                        );
                      }}
                    >
                      <Download className="h-3.5 w-3.5 text-[#008F78]" />
                      Xuất bảng chuyến đi
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      className="h-8 px-3 text-xs"
                      onClick={() => {
                        const rows = rangeReports.map((r, i) => [
                          i + 1,
                          r.reporter_name,
                          r.reporter_email,
                          r.accused_user_name || "",
                          REASON_META[r.reason]?.label || r.reason,
                          r.admin_resolution || "Chờ xử lý",
                          new Date(r.created_at).toLocaleString("vi-VN"),
                        ]);
                        downloadCsvReport(
                          `ktxgo_su_co_${statsDays || "tat_ca"}_ngay.csv`,
                          [
                            "STT",
                            "Người báo cáo",
                            "Gmail",
                            "Người bị báo cáo",
                            "Lý do",
                            "Kết quả xử lý",
                            "Thời gian",
                          ],
                          rows
                        );
                      }}
                    >
                      <Download className="h-3.5 w-3.5 text-[#C8434A]" />
                      Xuất bảng sự cố
                    </Button>
                  </div>
                </div>
                <p className="text-[12px] text-[#60758A]">
                  Đang hiển thị số liệu trong{" "}
                  <strong className="text-[#008F78]">{periodLabel}</strong>.
                </p>
              </Card>

              {/* 4 thẻ chỉ số chính */}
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
                    {dynamicStats.totalTrips}
                  </p>
                  <p className="mt-1 text-[12px] text-[#60758A]">
                    Trong {periodLabel}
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
                      {dynamicStats.completedTrips}
                    </p>
                    <span className="rounded-[8px] bg-[#DDF5EF] px-2 py-0.5 text-[12px] font-bold text-[#087F72]">
                      {dynamicStats.successRate}%
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] text-[#60758A]">
                    {dynamicStats.inProgressTrips} lượt đang diễn ra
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
                    {dynamicStats.failedTrips}
                  </p>
                  <p className="mt-1 text-[12px] text-[#60758A]">
                    Hủy: {dynamicStats.cancelledTrips} · Không đến:{" "}
                    {dynamicStats.noShowTrips} · Quá hạn: {dynamicStats.expiredTrips}
                  </p>
                </Card>

                <Card
                  onClick={() => setSection("REPORTS")}
                  className="cursor-pointer rounded-[16px] border-[#E2EAF2] p-5 transition-colors hover:border-[#008F78]/40"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[#60758A]">
                      Báo cáo chờ xử lý
                    </span>
                    <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#F4B942]/20 text-[#9A6B06]">
                      <FileWarning className="h-5 w-5" />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <p className="text-[28px] font-bold text-[#182B43]">
                      {dynamicStats.pendingReports}
                    </p>
                    <span className="text-[12px] font-semibold text-[#60758A]">
                      sự cố cần xem
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] font-semibold text-[#008F78]">
                    {dynamicStats.totalUsers} tài khoản trên hệ thống →
                  </p>
                </Card>
              </section>

              {/* Biểu đồ tỷ lệ & Top 5 địa điểm yêu thích */}
              <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <Card className="space-y-4 rounded-[16px] border-[#E2EAF2] p-5 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="h-5 w-5 text-[#008F78]" />
                      <h2 className="text-[16px] font-bold text-[#182B43]">
                        Biểu đồ tỉ lệ thành công và thất bại
                      </h2>
                    </div>
                    <span className="text-[12px] font-semibold text-[#60758A]">
                      {dynamicStats.finishedTrips} lượt đã kết thúc
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex h-4 w-full overflow-hidden rounded-full bg-[#F2F6FA]">
                      {dynamicStats.finishedTrips > 0 ? (
                        <>
                          <div
                            style={{ width: `${dynamicStats.successRate}%` }}
                            className="h-full bg-[#008F78] transition-all"
                          />
                          <div
                            style={{ width: `${dynamicStats.failedRate}%` }}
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
                        Thành công ({dynamicStats.successRate}%)
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#E76F75]">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#E76F75]" />
                        Thất bại ({dynamicStats.failedRate}%)
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-[#EEF2F6] rounded-[12px] border border-[#E2EAF2] bg-[#F2F6FA]/50 px-4">
                    {[
                      {
                        label: "Hoàn thành thành công",
                        count: dynamicStats.completedTrips,
                        color: "text-[#008F78]",
                      },
                      {
                        label: "Đang trao đổi / Đã chốt chuyến",
                        count: dynamicStats.inProgressTrips,
                        color: "text-[#9A6B06]",
                      },
                      {
                        label: "Hủy chuyến",
                        count: dynamicStats.cancelledTrips,
                        color: "text-[#E76F75]",
                      },
                      {
                        label: "Không đến điểm hẹn",
                        count: dynamicStats.noShowTrips,
                        color: "text-[#C8434A]",
                      },
                      {
                        label: "Quá hạn chưa xác nhận",
                        count: dynamicStats.expiredTrips,
                        color: "text-[#60758A]",
                      },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between py-2.5 text-[13px]"
                      >
                        <span className="text-[#60758A]">{row.label}</span>
                        <span className={`font-bold ${row.color}`}>
                          {row.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </Card>

                {/* Top 5 địa điểm yêu thích */}
                <Card className="flex flex-col justify-between space-y-4 rounded-[16px] border-[#E2EAF2] p-5 lg:col-span-5">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <MapPin className="h-5 w-5 text-[#008F78]" />
                        <h2 className="text-[16px] font-bold text-[#182B43]">
                          5 địa điểm yêu thích nhất
                        </h2>
                      </div>
                    </div>

                    {top5Locations.length === 0 ? (
                      <div className="rounded-[12px] border border-[#E2EAF2] bg-[#F2F6FA] p-6 text-center text-[13px] text-[#60758A]">
                        Chưa có dữ liệu chuyến đi trong khoảng thời gian này.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {top5Locations.map((loc, idx) => {
                          const maxCount = top5Locations[0]?.count || 1;
                          const pct = Math.max(
                            8,
                            Math.round((loc.count / maxCount) * 100)
                          );
                          return (
                            <div key={loc.name} className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[13px]">
                                <span className="flex min-w-0 items-center gap-2 font-semibold text-[#182B43]">
                                  <span
                                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                                      idx === 0
                                        ? "bg-[#008F78] text-white"
                                        : "bg-[#DDF5EF] text-[#008F78]"
                                    }`}
                                  >
                                    {idx + 1}
                                  </span>
                                  <span className="truncate">{loc.name}</span>
                                </span>
                                <span className="shrink-0 text-[12px] font-bold text-[#008F78]">
                                  {loc.count} lượt
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF2F6]">
                                <div
                                  style={{ width: `${pct}%` }}
                                  className="h-full rounded-full bg-[#008F78] transition-all"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 border-t border-[#EEF2F6] pt-3">
                    <div className="rounded-[12px] border border-[#E2EAF2] bg-[#F2F6FA] p-3">
                      <p className="text-[11px] font-semibold text-[#60758A]">
                        KTX Khu A
                      </p>
                      <p className="mt-0.5 text-[20px] font-bold text-[#182B43]">
                        {dynamicStats.khuAUsers}
                      </p>
                    </div>
                    <div className="rounded-[12px] border border-[#E2EAF2] bg-[#DDF5EF]/60 p-3">
                      <p className="text-[11px] font-semibold text-[#087F72]">
                        KTX Khu B
                      </p>
                      <p className="mt-0.5 text-[20px] font-bold text-[#008F78]">
                        {dynamicStats.khuBUsers}
                      </p>
                    </div>
                  </div>
                </Card>
              </section>
            </>
          )}

          {/* ==================== 2. QUẢN LÝ CHUYẾN ĐI ==================== */}
          {section === "TRIPS" && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: "ALL", label: `Tất cả (${dynamicStats.totalTrips})` },
                      {
                        id: "SUCCESS",
                        label: `Thành công (${dynamicStats.completedTrips})`,
                      },
                      {
                        id: "ACTIVE",
                        label: `Đang diễn ra (${dynamicStats.inProgressTrips})`,
                      },
                      {
                        id: "FAILED",
                        label: `Thất bại / Hủy (${dynamicStats.failedTrips})`,
                      },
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
                    placeholder="Tìm theo tên người dùng, tuyến đường..."
                    className="h-10 rounded-[10px] pl-9 text-[13px]"
                  />
                </div>
              </div>

              <Card className="overflow-hidden rounded-[16px] border-[#E2EAF2] p-0">
                {filteredTrips.length === 0 ? (
                  <div className="py-12 text-center">
                    <p className="text-[14px] font-bold text-[#182B43]">
                      Không có chuyến đi nào khớp bộ lọc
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
                              <strong className="text-[#182B43]">
                                {trip.driver_name}
                              </strong>{" "}
                              ↔{" "}
                              <strong className="text-[#182B43]">
                                {trip.passenger_name}
                              </strong>
                            </p>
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

          {/* ==================== 3. BÁO CÁO SỰ CỐ ==================== */}
          {section === "REPORTS" && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: "ALL", label: `Tất cả (${dynamicStats.totalReports})` },
                    {
                      id: "PENDING",
                      label: `Chờ duyệt (${dynamicStats.pendingReports})`,
                    },
                    {
                      id: "RESOLVED",
                      label: `Đã xử lý (${dynamicStats.resolvedReports})`,
                    },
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

              <Card className="grid grid-cols-1 gap-3 rounded-[16px] border-[#E2EAF2] p-4 sm:grid-cols-12">
                <div className="relative sm:col-span-8">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#60758A]" />
                  <Input
                    value={reportQuery}
                    onChange={(e) => setReportQuery(e.target.value)}
                    placeholder="Tìm theo tên sinh viên, Gmail, mã báo cáo hoặc kết luận..."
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
                    <option value="NO_SHOW">Không đến điểm hẹn</option>
                    <option value="UNSAFE">Mất an toàn</option>
                    <option value="APPEAL">Khiếu nại gỡ phạt</option>
                    <option value="OTHER">Sự cố khác</option>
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
                              {r.reporter_email && (
                                <span>Gmail: {r.reporter_email}</span>
                              )}
                              {r.accused_user_name && (
                                <span>
                                  Đối tượng liên quan:{" "}
                                  <strong className="text-[#182B43]">
                                    {r.accused_user_name}
                                  </strong>
                                </span>
                              )}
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

          {/* ==================== 4. QUẢN LÝ QUẢNG CÁO ==================== */}
          {section === "ADS" && (
            <section className="space-y-5">
              <Card className="rounded-[16px] border-[#E2EAF2] p-5">
                <form
                  className="space-y-3.5"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setAdBusy(true);
                    setAdNotice(null);
                    const res = await createAdvertisement({
                      title: adTitle,
                      content: adContent,
                      linkUrl: adLink,
                      createdBy: profile.id,
                    });
                    setAdBusy(false);
                    setAdNotice(res.message);
                    if (res.ok) {
                      setAdTitle("");
                      setAdContent("");
                      setAdLink("");
                      await loadDashboard();
                    }
                  }}
                >
                  <h2 className="flex items-center gap-2 text-[15px] font-bold text-[#182B43]">
                    <Megaphone className="h-4 w-4 text-[#008F78]" />
                    Đăng quảng cáo / thông báo mới
                  </h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="ad-title">Tiêu đề *</Label>
                      <Input
                        id="ad-title"
                        required
                        value={adTitle}
                        onChange={(e) => setAdTitle(e.target.value)}
                        placeholder="Ví dụ: Chương trình đồng hành an toàn học kỳ mới"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ad-link">Liên kết đính kèm (tùy chọn)</Label>
                      <Input
                        id="ad-link"
                        value={adLink}
                        onChange={(e) => setAdLink(e.target.value)}
                        placeholder="https://..."
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ad-content">Nội dung quảng cáo *</Label>
                    <textarea
                      id="ad-content"
                      required
                      rows={3}
                      value={adContent}
                      onChange={(e) => setAdContent(e.target.value)}
                      placeholder="Nhập nội dung thông báo hoặc quảng cáo..."
                      className="w-full rounded-[12px] border border-[#DCE5EE] bg-[#F8FAFC] px-3 py-2 text-[13px] text-[#182B43] focus:border-[#008F78] focus:bg-white focus:outline-none"
                    />
                  </div>
                  {adNotice && (
                    <p className="rounded-[10px] bg-[#DDF5EF] px-3 py-2 text-[12.5px] font-semibold text-[#087F72]">
                      {adNotice}
                    </p>
                  )}
                  <Button type="submit" disabled={adBusy} className="h-10 px-5">
                    <Plus className="h-4 w-4" />
                    {adBusy ? "Đang đăng..." : "Đăng quảng cáo"}
                  </Button>
                </form>
              </Card>

              <div className="space-y-3">
                <h3 className="text-[14px] font-bold text-[#182B43]">
                  Danh sách quảng cáo đã đăng ({data?.advertisements.length ?? 0})
                </h3>
                {(data?.advertisements.length ?? 0) === 0 ? (
                  <Card className="rounded-[16px] border-[#E2EAF2] p-8 text-center text-[13px] text-[#60758A]">
                    Chưa có quảng cáo nào được đăng tải.
                  </Card>
                ) : (
                  data?.advertisements.map((ad) => (
                    <Card
                      key={ad.id}
                      className="flex flex-wrap items-start justify-between gap-4 rounded-[16px] border-[#E2EAF2] p-4"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[15px] font-bold text-[#182B43]">
                            {ad.title}
                          </p>
                          <span
                            className={`rounded-[8px] px-2 py-0.5 text-[11px] font-bold ${
                              ad.is_active
                                ? "bg-[#DDF5EF] text-[#008F78]"
                                : "bg-[#F2F6FA] text-[#60758A]"
                            }`}
                          >
                            {ad.is_active ? "Đang hiển thị" : "Đang ẩn"}
                          </span>
                        </div>
                        <p className="text-[13px] text-[#60758A]">{ad.content}</p>
                        <p className="text-[11.5px] text-[#60758A]">
                          Đăng lúc: {new Date(ad.created_at).toLocaleString("vi-VN")}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-8 px-3 text-xs"
                          onClick={async () => {
                            const res = await toggleAdvertisement(
                              ad.id,
                              !ad.is_active
                            );
                            setAdNotice(res.message);
                            await loadDashboard();
                          }}
                        >
                          {ad.is_active ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              Tạm ẩn
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              Hiển thị
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          className="h-8 px-3 text-xs"
                          onClick={async () => {
                            const res = await deleteAdvertisement(ad.id);
                            setAdNotice(res.message);
                            await loadDashboard();
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Xóa
                        </Button>
                      </div>
                    </Card>
                  ))
                )}
              </div>
            </section>
          )}

          {/* ==================== 5. QUẢN LÝ NGƯỜI DÙNG (3 CẤP) ==================== */}
          {section === "USERS" && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[13px] font-semibold text-[#60758A]">
                  Hiển thị{" "}
                  <strong className="text-[#182B43]">
                    {filteredUsers.length}
                  </strong>{" "}
                  / {data?.users.length ?? 0} tài khoản
                </p>

                {isAdmin && (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={openCreateUserModal}
                    className="h-9 px-4 text-[13px]"
                  >
                    <Plus className="h-4 w-4" />
                    Thêm người dùng mới
                  </Button>
                )}
              </div>

              {/* Bộ lọc đa tiêu chí */}
              <Card className="grid grid-cols-1 gap-3 rounded-[16px] border-[#E2EAF2] p-4 sm:grid-cols-12">
                <div className="relative sm:col-span-4">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#60758A]" />
                  <Input
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="Tìm theo tên, Gmail, trường..."
                    className="h-10 rounded-[10px] pl-9 text-[13px]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <Select
                    aria-label="Lọc theo trạng thái"
                    value={userStatusFilter}
                    onChange={(e) =>
                      setUserStatusFilter(e.target.value as UserStatusFilter)
                    }
                    className="h-10 rounded-[10px] text-[13px]"
                  >
                    <option value="ALL">Tất cả trạng thái</option>
                    <option value="ACTIVE">Đang hoạt động</option>
                    <option value="TEMP_LOCKED">Đang tạm khóa</option>
                    <option value="BANNED">Khóa vĩnh viễn</option>
                  </Select>
                </div>
                <div className="sm:col-span-3">
                  <Select
                    aria-label="Lọc theo vai trò"
                    value={userRoleFilter}
                    onChange={(e) =>
                      setUserRoleFilter(e.target.value as UserRoleFilter)
                    }
                    className="h-10 rounded-[10px] text-[13px]"
                  >
                    <option value="ALL">Tất cả vai trò</option>
                    <option value="USER">Người dùng</option>
                    <option value="MANAGER">Quản lý</option>
                    <option value="ADMIN">Quản trị viên</option>
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Select
                    aria-label="Lọc theo khu ký túc xá"
                    value={userDormFilter}
                    onChange={(e) =>
                      setUserDormFilter(e.target.value as DormFilter)
                    }
                    className="h-10 rounded-[10px] text-[13px]"
                  >
                    <option value="ALL">Tất cả khu</option>
                    <option value="KHU_A">KTX Khu A</option>
                    <option value="KHU_B">KTX Khu B</option>
                  </Select>
                </div>
              </Card>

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
                    Không tìm thấy tài khoản phù hợp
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
                    const roleMeta = ROLE_META[u.role] || ROLE_META.USER;
                    const isSelf = u.id === profile.id;
                    const canLockThisUser =
                      !isSelf &&
                      u.role !== "ADMIN" &&
                      (isAdmin || u.role === "USER");
                    const canDeleteThisUser =
                      isAdmin && !isSelf && u.role !== "ADMIN";

                    return (
                      <Card
                        key={u.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border-[#E2EAF2] p-4 sm:p-5"
                      >
                        {/* Chỉ hiển thị tên người dùng (không hiện Chủ xe / Đi nhờ) */}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[15px] font-bold text-[#182B43]">
                              {u.full_name}
                            </p>
                            <span
                              className={`rounded-[8px] px-2 py-0.5 text-[11px] font-bold ${roleMeta.badgeClass}`}
                            >
                              {roleMeta.label}
                            </span>
                            {u.is_permanently_banned ? (
                              <span className="rounded-[8px] bg-[#E76F75]/20 px-2 py-0.5 text-[11px] font-bold text-[#B8323A]">
                                Khóa vĩnh viễn
                              </span>
                            ) : isTempLocked ? (
                              <span className="rounded-[8px] bg-[#F4B942]/20 px-2 py-0.5 text-[11px] font-bold text-[#9A6B06]">
                                Tạm khóa đến{" "}
                                {new Date(u.locked_until!).toLocaleString("vi-VN")}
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
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {canLockThisUser &&
                            (isRestricted ? (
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
                                className="h-9 px-3 text-[12.5px]"
                              >
                                <Unlock className="h-3.5 w-3.5" />
                                Mở khóa
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                disabled={busyUserId === u.id}
                                onClick={() => {
                                  setLockTarget(u);
                                  setLockDays("7");
                                  setLockError(null);
                                }}
                                className="h-9 px-3 text-[12.5px] text-[#9A6B06] hover:border-[#F4B942]"
                              >
                                <Lock className="h-3.5 w-3.5" />
                                Tạm khóa
                              </Button>
                            ))}

                          {isAdmin && (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => openEditUserModal(u)}
                                className="h-9 px-3 text-[12.5px]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Sửa
                              </Button>
                              {canDeleteThisUser && (
                                <Button
                                  type="button"
                                  variant="danger"
                                  disabled={busyUserId === u.id}
                                  onClick={async () => {
                                    if (
                                      !window.confirm(
                                        `Xác nhận xóa tài khoản ${u.full_name}?`
                                      )
                                    ) {
                                      return;
                                    }
                                    setBusyUserId(u.id);
                                    const res = await deleteManagedUser(u.id);
                                    setUserActionMsg(res.message);
                                    setBusyUserId(null);
                                    if (res.ok) await loadDashboard();
                                  }}
                                  className="h-9 px-3 text-[12.5px]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Xóa
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ==================== 6. HỒ SƠ CÁ NHÂN ==================== */}
          {section === "PROFILE" && (
            <section className="mx-auto max-w-2xl space-y-5">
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
                        <span
                          className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-0.5 text-[11px] font-bold ${ROLE_META[profile.role].badgeClass}`}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {roleLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-[13px] text-[#60758A]">
                        {profile.student_email}
                      </p>
                    </div>
                  </div>
                </div>
              </Card>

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
                    Chỉnh sửa thông tin cá nhân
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
                        value={roleLabel}
                        className="bg-[#F2F6FA] font-semibold text-[#008F78]"
                      />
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

                  <Button type="submit" disabled={savingProfile} className="w-full">
                    {savingProfile ? "Đang lưu..." : "Lưu thông tin hồ sơ"}
                  </Button>
                </form>
              </Card>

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
                    Đổi mật khẩu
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
                    {savingPass ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
                  </Button>
                </form>
              </Card>
            </section>
          )}
        </main>
      </div>

      {/* Thanh điều hướng dưới cùng trên điện thoại */}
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

      {/* Hộp thoại tạm khóa tài khoản theo số ngày */}
      {lockTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#182B43]/65 p-4 backdrop-blur-[2px]"
          onClick={() => setLockTarget(null)}
        >
          <div
            className="w-full max-w-lg space-y-4 rounded-[16px] border border-[#F4B942]/60 bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="flex items-center gap-2 text-[16px] font-bold text-[#182B43]">
                <Lock className="h-5 w-5 text-[#9A6B06]" />
                Tạm khóa tài khoản người dùng
              </h3>
              <p className="text-[13px] text-[#60758A]">
                Tài khoản:{" "}
                <strong className="text-[#182B43]">
                  {lockTarget.full_name}
                </strong>
                . Trong thời gian bị tạm khóa, người dùng sẽ không thể đăng nhập
                và hệ thống sẽ tự động mở lại khi hết hạn.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="lock-days-input">Số ngày tạm khóa</Label>
              <div className="flex flex-wrap gap-1.5">
                {[1, 3, 7, 14, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setLockDays(String(d));
                      setLockError(null);
                    }}
                    className={`rounded-[8px] border px-3 py-1 text-xs font-semibold ${
                      lockDays === String(d)
                        ? "border-[#008F78] bg-[#DDF5EF] text-[#008F78]"
                        : "border-[#DCE5EE] bg-[#F2F6FA] text-[#182B43]"
                    }`}
                  >
                    {d} ngày
                  </button>
                ))}
              </div>
              <Input
                id="lock-days-input"
                type="number"
                min={1}
                max={365}
                value={lockDays}
                onChange={(e) => {
                  setLockDays(e.target.value);
                  setLockError(null);
                }}
              />
              {lockError && (
                <p className="text-xs font-semibold text-[#C8434A]">
                  {lockError}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setLockTarget(null)}
                className="h-10 shrink-0 whitespace-nowrap px-4 text-[13px]"
              >
                Hủy bỏ
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busyUserId !== null}
                onClick={async () => {
                  if (
                    !window.confirm(
                      `Khóa vĩnh viễn tài khoản ${lockTarget.full_name}?`
                    )
                  ) {
                    return;
                  }
                  setBusyUserId(lockTarget.id);
                  const res = await banUserDirectly(lockTarget.id);
                  setUserActionMsg(res.message);
                  setBusyUserId(null);
                  if (res.ok) {
                    setLockTarget(null);
                    await loadDashboard();
                  }
                }}
                className="h-10 shrink-0 whitespace-nowrap px-4 text-[13px] text-[#C8434A] hover:border-[#E76F75]/40 hover:bg-[#FFF5F5]"
              >
                <Ban className="h-4 w-4 shrink-0" />
                Khóa vĩnh viễn
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={busyUserId !== null}
                onClick={async () => {
                  const daysNum = parseInt(lockDays, 10);
                  if (Number.isNaN(daysNum) || daysNum < 1) {
                    setLockError("Vui lòng nhập số ngày hợp lệ (tối thiểu 1 ngày).");
                    return;
                  }
                  setBusyUserId(lockTarget.id);
                  const res = await lockUserForDays(lockTarget.id, daysNum);
                  setUserActionMsg(res.message);
                  setBusyUserId(null);
                  if (res.ok) {
                    setLockTarget(null);
                    await loadDashboard();
                  } else {
                    setLockError(res.message);
                  }
                }}
                className="h-10 shrink-0 whitespace-nowrap px-4 text-[13px]"
              >
                <Lock className="h-4 w-4 shrink-0" />
                Xác nhận tạm khóa
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Hộp thoại thêm / sửa người dùng (chỉ Quản trị viên) */}
      {userFormOpen && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#182B43]/65 p-4 backdrop-blur-[2px]"
          onClick={() => setUserFormOpen(false)}
        >
          <div
            className="w-full max-w-lg space-y-4 rounded-[16px] border border-[#E2EAF2] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[16px] font-bold text-[#182B43]">
              {editingUser
                ? `Chỉnh sửa tài khoản: ${editingUser.full_name}`
                : "Thêm tài khoản người dùng mới"}
            </h3>

            <form
              className="space-y-3.5"
              onSubmit={async (e) => {
                e.preventDefault();
                setFormSaving(true);
                setFormError(null);
                const res = editingUser
                  ? await updateManagedUser(editingUser.id, {
                      fullName: formName,
                      university: formUni,
                      dormZone: formDorm,
                      gender: formGender,
                      role: formRole,
                    })
                  : await createManagedUser({
                      fullName: formName,
                      studentEmail: formEmail,
                      university: formUni,
                      dormZone: formDorm,
                      gender: formGender,
                      role: formRole,
                    });
                setFormSaving(false);
                if (!res.ok) {
                  setFormError(res.message);
                  return;
                }
                setUserActionMsg(res.message);
                setUserFormOpen(false);
                await loadDashboard();
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="u-name">Họ và tên *</Label>
                <Input
                  id="u-name"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                />
              </div>

              {!editingUser && (
                <div className="space-y-1.5">
                  <Label htmlFor="u-email">Gmail *</Label>
                  <Input
                    id="u-email"
                    type="email"
                    required
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="ten@gm.uit.edu.vn"
                  />
                  <p className="text-[11.5px] text-[#60758A]">
                    Mật khẩu đăng nhập mặc định cho tài khoản mới: <strong className="text-[#182B43]">123456</strong>
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="u-uni">Trường / Đơn vị</Label>
                  <Select
                    id="u-uni"
                    value={formUni}
                    onChange={(e) => setFormUni(e.target.value)}
                  >
                    {UNIVERSITIES.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="u-role">Vai trò</Label>
                  <Select
                    id="u-role"
                    value={formRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      setFormRole(nextRole);
                      if (
                        !editingUser &&
                        (nextRole === "MANAGER" || nextRole === "ADMIN")
                      ) {
                        setFormUni("Trung tâm Quản lý Ký túc xá và Khu đô thị ĐHQG-HCM");
                      }
                    }}
                  >
                    <option value="USER">Người dùng</option>
                    <option value="MANAGER">Quản lý</option>
                    <option value="ADMIN">Quản trị viên</option>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="u-dorm">Khu ký túc xá</Label>
                  <Select
                    id="u-dorm"
                    value={formDorm}
                    onChange={(e) => setFormDorm(e.target.value as DormZone)}
                  >
                    <option value="KHU_A">KTX Khu A</option>
                    <option value="KHU_B">KTX Khu B</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="u-gender">Giới tính</Label>
                  <Select
                    id="u-gender"
                    value={formGender}
                    onChange={(e) => setFormGender(e.target.value as Gender)}
                  >
                    <option value="NAM">Nam</option>
                    <option value="NU">Nữ</option>
                    <option value="KHAC">Khác</option>
                  </Select>
                </div>
              </div>

              {formError && (
                <p className="text-xs font-semibold text-[#C8434A]">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setUserFormOpen(false)}
                  className="h-9 px-3.5 text-[13px]"
                >
                  Hủy bỏ
                </Button>
                <Button
                  type="submit"
                  disabled={formSaving}
                  className="h-9 px-4 text-[13px]"
                >
                  {formSaving
                    ? "Đang lưu..."
                    : editingUser
                      ? "Lưu thay đổi"
                      : "Thêm tài khoản"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
