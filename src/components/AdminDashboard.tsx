"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Ban,
  Bike,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileWarning,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Route,
  Search,
  ShieldCheck,
  TrendingUp,
  Unlock,
  Users,
  UserX,
  XCircle,
} from "lucide-react";
import { signOut } from "@/lib/services/auth";
import {
  banUserDirectly,
  fetchAdminDashboardData,
  unlockOrUnbanUser,
  type AdminDashboardData,
} from "@/lib/services/admin";
import { AdminReportActions } from "@/components/AdminReportActions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { MatchStatus, Profile } from "@/types/database";

type AdminSection = "OVERVIEW" | "TRIPS" | "REPORTS" | "USERS";
type ReportStatusFilter = "ALL" | "PENDING" | "RESOLVED";
type ReportReasonFilter = "ALL" | "NO_SHOW" | "UNSAFE" | "APPEAL" | "OTHER";
type TripStatusFilter = "ALL" | "SUCCESS" | "ACTIVE" | "FAILED";
type UserStatusFilter = "LOCKED_OR_BANNED" | "ALL";

interface AdminDashboardProps {
  profile: Profile;
  onSignedOut?: () => void;
}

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

export function AdminDashboard({ profile, onSignedOut }: AdminDashboardProps) {
  const router = useRouter();
  const [section, setSection] = useState<AdminSection>("OVERVIEW");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [userActionMsg, setUserActionMsg] = useState<string | null>(null);

  // Filters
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

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    const res = await fetchAdminDashboardData();
    if (res.ok && res.data) {
      setData(res.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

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
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: "OVERVIEW", label: "Tổng quan & Thống kê", icon: LayoutDashboard },
    { id: "TRIPS", label: "Theo dõi chuyến đi", icon: Route },
    {
      id: "REPORTS",
      label: "Báo cáo sự cố",
      icon: FileWarning,
      badge: stats?.pendingReports || undefined,
    },
    {
      id: "USERS",
      label: "Tài khoản bị khóa / Ban",
      icon: UserX,
      badge: stats?.lockedOrBannedUsers || undefined,
    },
  ];

  const sectionTitle: Record<AdminSection, { title: string; desc: string }> = {
    OVERVIEW: {
      title: "Tổng quan quản lý đi chung KTX",
      desc: "Báo cáo số lượt đi chung thành công, thất bại và cảnh báo sự cố nội khu ĐHQG-HCM",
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
  };

  return (
    <div className="flex min-h-screen bg-[#F2F6FA] text-[#182B43]">
      {/* LEFT DEDICATED ADMIN SIDEBAR */}
      <aside className="hidden w-[252px] shrink-0 flex-col justify-between border-r border-[#E2EAF2] bg-[#FFFFFF] lg:flex lg:sticky lg:top-0 lg:h-screen">
        <div>
          {/* Admin Brand Header */}
          <div className="flex items-center gap-3 border-b border-[#EEF2F6] px-5 py-5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#008F78] text-[#FFFFFF]">
              <ShieldCheck className="h-5 w-5" />
            </div>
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
                  <span className="flex items-center gap-3">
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

        {/* Bottom Manager Card & Sign Out */}
        <div className="space-y-3 border-t border-[#EEF2F6] p-4">
          <div className="rounded-[12px] bg-[#F2F6FA] p-3">
            <p className="truncate text-[13px] font-bold text-[#182B43]">
              {profile.full_name}
            </p>
            <p className="truncate text-[11px] text-[#60758A]">
              {profile.student_email}
            </p>
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-[6px] bg-[#DDF5EF] px-2 py-0.5 text-[10.5px] font-bold text-[#008F78]">
              Vai trò: Cán bộ quản lý
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={handleSignOut}
            className="h-10 w-full rounded-[12px] text-[13px] text-[#E76F75] hover:border-[#E76F75]/40 hover:bg-[#E76F75]/10"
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
              <Button
                type="button"
                variant="outline"
                onClick={handleSignOut}
                className="h-9 rounded-[10px] px-3 text-[13px] text-[#E76F75] lg:hidden"
              >
                <LogOut className="h-4 w-4" />
                Thoát
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl space-y-6 px-4 pt-6 sm:px-6">
          {/* RLS Setup Warning */}
          {data?.rlsWarning && (
            <div className="flex items-start gap-3 rounded-[16px] border border-[#F4B942]/50 bg-[#F4B942]/10 p-4">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#9A6B06]" />
              <p className="text-[13px] text-[#182B43]">{data.rlsWarning}</p>
            </div>
          )}

          {/* ==================== VIEW 1: OVERVIEW & ANALYTICS ==================== */}
          {section === "OVERVIEW" && (
            <>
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
                  onClick={() => setSection("REPORTS")}
                  className="cursor-pointer rounded-[16px] border-[#E2EAF2] p-5 transition-colors hover:border-[#008F78]/40"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[#60758A]">
                      Sự cố / Khiếu nại chờ duyệt
                    </span>
                    <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#F4B942]/20 text-[#9A6B06]">
                      <FileWarning className="h-5 w-5" />
                    </div>
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <p className="text-[28px] font-bold text-[#182B43]">
                      {stats?.pendingReports ?? 0}
                    </p>
                    <span className="text-[12px] font-semibold text-[#60758A]">
                      / {stats?.totalReports ?? 0} báo cáo
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] text-[#008F78] font-semibold">
                    {stats?.lockedOrBannedUsers ?? 0} tài khoản đang bị khóa →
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
                        <p className="text-[11px] text-[#60758A]">sinh viên xác thực</p>
                      </div>
                      <div className="rounded-[12px] border border-[#E2EAF2] bg-[#DDF5EF]/60 p-4">
                        <p className="text-[12px] font-semibold text-[#087F72]">
                          KTX Khu B
                        </p>
                        <p className="mt-1 text-[24px] font-bold text-[#008F78]">
                          {stats?.khuBUsers ?? 0}
                        </p>
                        <p className="text-[11px] text-[#60758A]">sinh viên xác thực</p>
                      </div>
                    </div>

                    <div className="rounded-[12px] border border-[#E2EAF2] bg-[#FFFFFF] p-4 space-y-2">
                      <p className="text-[13px] font-bold text-[#182B43]">
                        Tình trạng kỷ luật &amp; an toàn
                      </p>
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="text-[#60758A]">Tổng sinh viên nội khu</span>
                        <span className="font-bold text-[#182B43]">
                          {stats?.totalUsers ?? 0}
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
                      onClick={() => setSection("REPORTS")}
                      className="h-10 text-[13px]"
                    >
                      Duyệt sự cố ({stats?.pendingReports ?? 0})
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setSection("USERS")}
                      className="h-10 text-[13px]"
                    >
                      Xử lý Ban ({stats?.lockedOrBannedUsers ?? 0})
                    </Button>
                  </div>
                </Card>
              </section>
            </>
          )}

          {/* ==================== VIEW 2: ALL TRIPS MONITORING ==================== */}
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

          {/* ==================== VIEW 3: INCIDENT REPORTS ==================== */}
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

          {/* ==================== VIEW 4: LOCKED / BANNED ACCOUNTS ==================== */}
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
                            Uy tín: <strong className="text-[#182B43]">{u.trust_score.toFixed(1)}</strong>{" "}
                            · Hủy cận giờ (tháng):{" "}
                            <strong className="text-[#182B43]">{u.yellow_cancel_count_month}</strong>{" "}
                            · Bùng kèo (No-show):{" "}
                            <strong className="text-[#E76F75]">{u.no_show_count}</strong>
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
        </main>
      </div>

      {/* MOBILE BOTTOM NAV FOR ADMIN */}
      <nav
        aria-label="Điều hướng quản trị di động"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-[#E2EAF2] bg-[#FFFFFF] px-1 py-1.5 lg:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 rounded-[10px] py-1.5 text-[11px] font-semibold ${
                active ? "bg-[#DDF5EF] text-[#008F78]" : "text-[#60758A]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-full px-1">
                {item.id === "OVERVIEW"
                  ? "Tổng quan"
                  : item.id === "TRIPS"
                    ? "Chuyến đi"
                    : item.id === "REPORTS"
                      ? "Sự cố"
                      : "Bị khóa"}
              </span>
              {item.badge ? (
                <span className="absolute right-2 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E76F75] px-1 text-[10px] font-bold text-white">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
