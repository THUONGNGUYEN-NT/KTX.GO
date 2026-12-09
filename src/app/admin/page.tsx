"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Bike,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileWarning,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Users,
  XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  fetchAdminDashboardData,
  type AdminDashboardData,
  type AdminIncidentReport,
} from "@/lib/services/admin";
import { AdminReportActions } from "@/components/AdminReportActions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { MatchStatus } from "@/types/database";

type ReportStatusFilter = "ALL" | "PENDING" | "RESOLVED";
type ReportReasonFilter = "ALL" | "NO_SHOW" | "UNSAFE" | "APPEAL" | "OTHER";

const REASON_META: Record<
  string,
  { label: string; badgeClass: string }
> = {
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
    return {
      label: "Chờ duyệt",
      cls: "bg-[#F4B942]/20 text-[#9A6B06]",
    };
  }
  if (resolution.startsWith("BANNED")) {
    return {
      label: "Đã khóa vĩnh viễn",
      cls: "bg-[#E76F75]/20 text-[#B8323A]",
    };
  }
  if (resolution.startsWith("REJECTED")) {
    return {
      label: "Đã từ chối",
      cls: "bg-[#F2F6FA] text-[#60758A]",
    };
  }
  return {
    label: "Đã duyệt xử lý",
    cls: "bg-[#DDF5EF] text-[#008F78]",
  };
}

export default function AdminPage() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [adminName, setAdminName] = useState<string>("Cán bộ quản lý");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>("ALL");
  const [reasonFilter, setReasonFilter] = useState<ReportReasonFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoadingData(true);
    const res = await fetchAdminDashboardData();
    if (res.ok && res.data) {
      setData(res.data);
    }
    setLoadingData(false);
  }, []);

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setAuthorized(false);
        return;
      }

      const { data: me } = await supabase
        .from("profiles")
        .select("role, full_name")
        .eq("id", user.id)
        .single();

      if (!me || me.role !== "ADMIN") {
        setAuthorized(false);
        return;
      }

      setAdminName(me.full_name || "Cán bộ quản lý");
      setAuthorized(true);
      await loadDashboard();
    })();
  }, [loadDashboard]);

  const filteredReports = useMemo<AdminIncidentReport[]>(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.reports.filter((r) => {
      if (statusFilter === "PENDING" && r.admin_resolution) return false;
      if (statusFilter === "RESOLVED" && !r.admin_resolution) return false;
      if (reasonFilter !== "ALL" && r.reason !== reasonFilter) return false;
      if (q) {
        const hay = `${r.reporter_name} ${r.reporter_email} ${r.accused_user_name || ""} ${r.reason} ${r.admin_resolution || ""} ${r.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, statusFilter, reasonFilter, searchQuery]);

  if (authorized === null) {
    return (
      <main className="mx-auto max-w-md px-4 py-12">
        <Card className="flex items-center gap-3 p-6">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#008F78] border-t-transparent" />
          <p className="text-[14px] font-semibold text-[#182B43]">
            Đang kiểm tra quyền Cán bộ quản lý...
          </p>
        </Card>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="mx-auto max-w-md px-4 py-12">
        <Card className="space-y-4 p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#E76F75]/15 text-[#E76F75]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-[18px] font-bold text-[#182B43]">
              Không có quyền truy cập
            </h1>
            <p className="text-[13px] text-[#60758A]">
              Khu vực này chỉ dành cho Cán bộ quản lý (tài khoản có vai trò ADMIN).
            </p>
          </div>
          <Link href="/" className="inline-block">
            <Button variant="primary">
              <ArrowLeft className="h-4 w-4" />
              Quay lại trang chủ KTXGo
            </Button>
          </Link>
        </Card>
      </main>
    );
  }

  const stats = data?.stats;
  const totalFinished = (stats?.completedTrips ?? 0) + (stats?.failedTrips ?? 0);
  const completedPct =
    totalFinished > 0
      ? Math.round(((stats?.completedTrips ?? 0) / totalFinished) * 100)
      : 0;
  const failedPct = totalFinished > 0 ? 100 - completedPct : 0;

  return (
    <div className="min-h-screen bg-[#F2F6FA] pb-12">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-[#E2EAF2] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              aria-label="Quay lại KTXGo"
              className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-[#DCE5EE] bg-[#F2F6FA] text-[#182B43] transition-colors hover:bg-[#DDF5EF] hover:text-[#008F78]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[20px] font-bold tracking-tight text-[#182B43] sm:text-[24px]">
                  Cổng Quản trị KTXGo
                </h1>
                <span className="inline-flex items-center gap-1 rounded-[8px] bg-[#DDF5EF] px-2.5 py-0.5 text-[11px] font-semibold text-[#008F78]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Cán bộ quản lý
                </span>
              </div>
              <p className="text-[12px] text-[#60758A]">
                Theo dõi tổng quan lượt đi chung &amp; duyệt xử lý báo cáo sự cố nội khu ĐHQG-HCM
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={loadingData}
              onClick={loadDashboard}
              className="h-10 rounded-[12px] px-3.5 text-[13px]"
            >
              <RefreshCw
                className={`h-4 w-4 text-[#008F78] ${loadingData ? "animate-spin" : ""}`}
              />
              Làm mới
            </Button>
            <div className="hidden items-center gap-2 rounded-full border border-[#E2EAF2] bg-[#F2F6FA] px-3.5 py-1.5 sm:flex">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#008F78] text-xs font-bold text-white">
                {adminName.trim().charAt(0).toUpperCase()}
              </div>
              <span className="text-[13px] font-semibold text-[#182B43]">
                {adminName}
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-6 sm:px-6">
        {/* RLS Setup Warning (only if Supabase hasn't applied Admin RLS yet) */}
        {data?.rlsWarning && (
          <div className="flex items-start gap-3 rounded-[16px] border border-[#F4B942]/50 bg-[#F4B942]/10 p-4">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#9A6B06]" />
            <p className="text-[13px] text-[#182B43]">{data.rlsWarning}</p>
          </div>
        )}

        {/* SECTION 1: 4 KPI Overview Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* KPI 1: Total Carpool Trips */}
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

          {/* KPI 2: Completed (Success) */}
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
                {stats?.successRate ?? 0}% thành công
              </span>
            </div>
            <p className="mt-1 text-[12px] text-[#60758A]">
              {stats?.inProgressTrips ?? 0} lượt đang trao đổi / đã chốt
            </p>
          </Card>

          {/* KPI 3: Failed / Cancelled / No-show */}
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

          {/* KPI 4: Pending Incident Reports */}
          <Card className="rounded-[16px] border-[#E2EAF2] p-5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#60758A]">
                Báo cáo chờ duyệt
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
                / {stats?.totalReports ?? 0} tổng báo cáo
              </span>
            </div>
            <p className="mt-1 text-[12px] text-[#60758A]">
              {stats?.totalUsers ?? 0} sinh viên · {stats?.lockedOrBannedUsers ?? 0} bị khóa
            </p>
          </Card>
        </section>

        {/* SECTION 2: Breakdown Chart & Recent Trips */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Success vs Failure Breakdown */}
          <Card className="space-y-4 rounded-[16px] border-[#E2EAF2] p-5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-[#008F78]" />
                <h2 className="text-[16px] font-bold text-[#182B43]">
                  Tỉ lệ Thành công &amp; Thất bại
                </h2>
              </div>
              <span className="text-[12px] font-semibold text-[#60758A]">
                {totalFinished} lượt đã kết thúc
              </span>
            </div>

            {/* Stacked Progress Bar */}
            <div className="space-y-2">
              <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-[#F2F6FA]">
                {totalFinished > 0 ? (
                  <>
                    <div
                      style={{ width: `${completedPct}%` }}
                      className="h-full bg-[#008F78] transition-all"
                      title={`Thành công: ${completedPct}%`}
                    />
                    <div
                      style={{ width: `${failedPct}%` }}
                      className="h-full bg-[#E76F75] transition-all"
                      title={`Thất bại: ${failedPct}%`}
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

            {/* Detailed Status Breakdown */}
            <div className="divide-y divide-[#EEF2F6] rounded-[12px] border border-[#E2EAF2] bg-[#F2F6FA]/50 px-3.5">
              {[
                {
                  label: "Hoàn thành thành công (COMPLETED)",
                  count: stats?.completedTrips ?? 0,
                  color: "text-[#008F78]",
                },
                {
                  label: "Đang trao đổi / Đã chốt",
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
                  label: "Quá giờ chưa xác nhận (EXPIRED)",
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

          {/* Right: Recent Carpool Activity */}
          <Card className="space-y-4 rounded-[16px] border-[#E2EAF2] p-5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-[#008F78]" />
                <h2 className="text-[16px] font-bold text-[#182B43]">
                  Lượt đi chung gần đây
                </h2>
              </div>
              <span className="text-[12px] text-[#60758A]">
                {data?.recentTrips.length ?? 0} lượt mới nhất
              </span>
            </div>

            {!data || data.recentTrips.length === 0 ? (
              <div className="rounded-[12px] bg-[#F2F6FA] px-4 py-8 text-center">
                <p className="text-[14px] font-semibold text-[#182B43]">
                  Chưa có lượt ghép chuyến nào được ghi nhận
                </p>
                <p className="mt-1 text-[12px] text-[#60758A]">
                  Dữ liệu sẽ tự động hiển thị khi sinh viên bắt đầu trao đổi và chốt chuyến.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EEF2F6]">
                {data.recentTrips.map((trip) => {
                  const badge = MATCH_STATUS_META[trip.match_status];
                  return (
                    <div
                      key={trip.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-bold text-[#182B43]">
                          {trip.origin_name} → {trip.dest_name}
                        </p>
                        <p className="mt-0.5 text-[12px] text-[#60758A]">
                          Chủ xe: <span className="font-semibold text-[#182B43]">{trip.driver_name}</span>{" "}
                          · Đi cùng: <span className="font-semibold text-[#182B43]">{trip.passenger_name}</span>
                        </p>
                        {trip.cancel_reason && (
                          <p className="mt-0.5 text-[11.5px] italic text-[#E76F75]">
                            Lý do hủy: {trip.cancel_reason}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span
                          className={`rounded-[8px] px-2.5 py-1 text-[11px] font-bold ${badge.badgeClass}`}
                        >
                          {badge.label}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#60758A]">
                          <Clock className="h-3 w-3" />
                          {new Date(trip.created_at).toLocaleString("vi-VN", {
                            hour: "2-digit",
                            minute: "2-digit",
                            day: "2-digit",
                            month: "2-digit",
                          })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </section>

        {/* SECTION 3: Incident Reports Queue & Resolution */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[20px] font-bold text-[#182B43]">
                Duyệt &amp; Xử lý Báo cáo sự cố
              </h2>
              <p className="text-[13px] text-[#60758A]">
                Xem minh chứng, đánh giá khiếu nại (APPEAL) và xử lý vi phạm (NO_SHOW, UNSAFE).
              </p>
            </div>

            {/* Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "ALL", label: `Tất cả (${stats?.totalReports ?? 0})` },
                  { id: "PENDING", label: `Chờ duyệt (${stats?.pendingReports ?? 0})` },
                  { id: "RESOLVED", label: `Đã xử lý (${stats?.resolvedReports ?? 0})` },
                ] as const
              ).map((pill) => {
                const active = statusFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
                      active
                        ? "bg-[#008F78] text-[#FFFFFF]"
                        : "border border-[#DCE5EE] bg-[#FFFFFF] text-[#60758A] hover:bg-[#DDF5EF]/60 hover:text-[#182B43]"
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search & Type Filter Bar */}
          <Card className="grid grid-cols-1 gap-3 rounded-[16px] border-[#E2EAF2] p-4 sm:grid-cols-12">
            <div className="relative sm:col-span-8">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#60758A]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm theo tên sinh viên, email, mã báo cáo hoặc kết luận..."
                className="h-10 rounded-[10px] pl-10 text-[13px]"
              />
            </div>
            <div className="sm:col-span-4">
              <Select
                aria-label="Lọc theo loại sự cố"
                value={reasonFilter}
                onChange={(e) => setReasonFilter(e.target.value as ReportReasonFilter)}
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

          {/* Reports List */}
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
                    className="rounded-[16px] border-[#E2EAF2] p-5 shadow-[0_2px_8px_rgba(24,43,67,0.04)]"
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
      </main>
    </div>
  );
}
