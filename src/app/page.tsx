"use client";

import { useCallback, useEffect, useState } from "react";
import { Bike, Clock, LogOut, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { checkAccountLock } from "@/lib/utils/lock";
import { isDeletedProfile } from "@/lib/utils/driver-docs";
import { filterRides, getHotspots } from "@/lib/services/rides";
import {
  fetchMyFullProfile,
  getLocalSessionToken,
  issueSessionTokenForUser,
  signOut,
} from "@/lib/services/auth";
import { getBrowserSessionUid, readBrowserDb } from "@/lib/local-browser-db";
import { HOTSPOTS_SEED } from "@/lib/constants/hotspots";
import { AuthOnboarding } from "@/components/AuthOnboarding";
import { KtxGoDashboard, type DashboardTab } from "@/components/KtxGoDashboard";
import { AdminDashboard } from "@/components/AdminDashboard";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { Hotspot, Profile, RideWithDriver } from "@/types/database";

const BASE_PATH = process.env.NODE_ENV === "production" ? "/KTX.GO" : "";

export default function HomePage() {
  const [loading, setLoading] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);
  const [rides, setRides] = useState<RideWithDriver[]>([]);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DashboardTab>("FEED");

  const loadState = useCallback(async () => {
    setLoading(true);

    const localUid = getBrowserSessionUid();
    if (localUid) {
      const db = readBrowserDb();
      const localProf = db.profiles.find((p) => p.id === localUid) ?? null;
      if (localProf) {
        setUserEmail(localProf.student_email);
        setProfile(localProf);
        const ridesRes = await filterRides();
        setHotspots(HOTSPOTS_SEED);
        setRides(ridesRes.data ?? []);
        setLoading(false);
        return;
      }
    }

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setUserEmail(null);
      setProfile(null);
      setHotspots([]);
      setRides([]);
      setLoading(false);
      return;
    }

    setUserEmail(user.email ?? "");
    const typedProf = await fetchMyFullProfile();

    if (typedProf && isDeletedProfile(typedProf)) {
      await signOut();
      setSessionNotice("Tài khoản này đã bị xóa vĩnh viễn khỏi hệ thống KTXGo.");
      setUserEmail(null);
      setProfile(null);
      setLoading(false);
      return;
    }

    if (typedProf) {
      const localToken = getLocalSessionToken();
      if (
        typedProf.active_session_token &&
        localToken &&
        typedProf.active_session_token !== localToken
      ) {
        await signOut();
        setSessionNotice(
          "Tài khoản đã được đăng nhập trên thiết bị khác. Phiên hiện tại đã tự động đăng xuất."
        );
        setUserEmail(null);
        setProfile(null);
        setLoading(false);
        return;
      }
      if (!localToken) {
        await issueSessionTokenForUser(user.id);
      }
    }

    setProfile(typedProf);

    if (typedProf && typedProf.role !== "ADMIN") {
      const [hs, ridesRes] = await Promise.all([getHotspots(), filterRides()]);
      setHotspots(hs);
      setRides(ridesRes.data ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  // S5: Bỏ lắng nghe Realtime trên bảng profiles; dùng hỏi định kỳ qua RPC get_my_profile()
  useEffect(() => {
    if (!profile || profile.role === "ADMIN" || profile.is_verified_student) return;
    const timer = setInterval(() => {
      void loadState();
    }, 8000);
    return () => clearInterval(timer);
  }, [profile, loadState]);

  useEffect(() => {
    if (!profile) return;
    const timer = setInterval(async () => {
      const latest = await fetchMyFullProfile();
      const localToken = getLocalSessionToken();
      if (
        latest?.active_session_token &&
        localToken &&
        latest.active_session_token !== localToken
      ) {
        await signOut();
        setSessionNotice(
          "Tài khoản đã được đăng nhập trên thiết bị khác. Phiên hiện tại đã tự động đăng xuất."
        );
        setUserEmail(null);
        setProfile(null);
      }
    }, 20000);
    return () => clearInterval(timer);
  }, [profile]);

  const lockStatus = profile ? checkAccountLock(profile) : { isLocked: false };

  if (profile) {
    if (profile.role === "ADMIN") {
      return (
        <AdminDashboard
          profile={profile}
          onRefresh={loadState}
          onSignedOut={loadState}
        />
      );
    }

    if (!profile.is_verified_student) {
      return (
        <main className="mx-auto flex min-h-screen max-w-lg items-center px-4 py-10">
          <Card className="w-full space-y-5 rounded-[16px] border-[#E2EAF2] p-6 text-center shadow-[0_4px_16px_rgba(24,43,67,0.06)]">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#F4B942]/20 text-[#9A6B06]">
              <Clock className="h-7 w-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-[20px] font-bold text-[#182B43]">
                Đang chờ Cán bộ quản lý duyệt đăng ký
              </h1>
              <p className="text-[13px] leading-relaxed text-[#60758A]">
                Hồ sơ của bạn đã được ghi nhận trên hệ thống KTXGo. Vui lòng chờ Cán bộ quản lý KTX kiểm tra và phê duyệt kích hoạt tài khoản.
              </p>
            </div>

            <div className="space-y-1.5 rounded-[12px] border border-[#E2EAF2] bg-[#F2F6FA] p-4 text-left text-[13px]">
              <p>
                <span className="text-[#60758A]">Họ và tên:</span>{" "}
                <strong className="text-[#182B43]">{profile.full_name}</strong>
              </p>
              <p>
                <span className="text-[#60758A]">Email sinh viên:</span>{" "}
                <strong className="text-[#182B43]">{profile.student_email}</strong>
              </p>
              <p>
                <span className="text-[#60758A]">Đơn vị &amp; KTX:</span>{" "}
                <strong className="text-[#182B43]">
                  {profile.university} ·{" "}
                  {profile.dorm_zone === "KHU_B" ? "KTX Khu B" : "KTX Khu A"}
                </strong>
              </p>
            </div>

            <div className="space-y-2.5">
              <Button
                type="button"
                disabled
                className="w-full cursor-default bg-[#F4B942]/25 text-[#9A6B06] hover:bg-[#F4B942]/25 disabled:opacity-100"
              >
                <Clock className="h-4 w-4" />
                Chờ Cán bộ duyệt đăng ký
              </Button>
              <div className="grid grid-cols-2 gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={loading}
                  onClick={loadState}
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                  Kiểm tra lại
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    await signOut();
                    await loadState();
                  }}
                  className="text-[#C8434A] hover:bg-[#E76F75]/10"
                >
                  <LogOut className="h-4 w-4" />
                  Đăng xuất
                </Button>
              </div>
            </div>
          </Card>
        </main>
      );
    }
    return (
      <KtxGoDashboard
        profile={profile}
        hotspots={hotspots}
        initialRides={rides}
        isLocked={lockStatus.isLocked}
        lockReason={lockStatus.reason}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onRefresh={loadState}
        onSignedOut={loadState}
      />
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl items-center px-4 py-8 sm:px-6">
      <div className="grid w-full grid-cols-1 gap-6 md:grid-cols-12 md:items-stretch">
        <header className="flex flex-col justify-between overflow-hidden rounded-[16px] border border-[#087F72] bg-[#008F78] text-[#FFFFFF] shadow-[0_1px_3px_rgba(24,43,67,0.08)] md:col-span-5">
          <div className="space-y-3 p-6">
            <span className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#087F72] px-2.5 py-1 text-xs font-semibold text-[#DDF5EF]">
              <Bike className="h-3.5 w-3.5" />
              KTX Khu A &amp; Khu B ĐHQG-HCM
            </span>
            <div className="flex items-center gap-3">
              <img
                src={`${BASE_PATH}/images/ktxgo-logo.jpg`}
                alt="KTXGo Logo"
                className="h-12 w-12 shrink-0 rounded-[12px] border border-white/40 bg-white object-cover p-0.5 shadow-sm"
              />
              <h1 className="text-[28px] font-bold leading-tight tracking-tight">
                KTXGo
              </h1>
            </div>
            <p className="text-[15px] leading-relaxed text-[#DDF5EF]">
              Cùng đi xa hơn trong Làng Đại học — kết nối đi chung xe máy an toàn cho sinh viên 24 trường hợp tác.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 bg-[#087F72] p-3">
            <div className="overflow-hidden rounded-[12px] bg-[#FFFFFF]">
              <img
                src={`${BASE_PATH}/images/ktx-dhqg.jpg?v=3`}
                alt="Trung tâm Quản lý Ký túc xá ĐHQG-HCM"
                className="h-32 w-full object-cover"
              />
              <p className="px-2.5 py-2 text-xs font-semibold text-[#182B43]">
                Ký túc xá ĐHQG-HCM
              </p>
            </div>
            <div className="overflow-hidden rounded-[12px] bg-[#FFFFFF]">
              <img
                src={`${BASE_PATH}/images/lang-dai-hoc.jpg?v=3`}
                alt="Khu đô thị Đại học Quốc gia TP.HCM"
                className="h-32 w-full object-cover"
              />
              <p className="px-2.5 py-2 text-xs font-semibold text-[#182B43]">
                Khu đô thị ĐHQG-HCM
              </p>
            </div>
          </div>
        </header>

        <div className="md:col-span-7">
          {loading ? (
            <Card className="space-y-1">
              <p className="text-sm font-bold text-[#182B43]">
                Đang tải dữ liệu KTXGo...
              </p>
              <p className="text-xs text-[#60758A]">
                Kiểm tra phiên đăng nhập sinh viên ĐHQG-HCM.
              </p>
            </Card>
          ) : userEmail === null ? (
            <div className="space-y-3">
              {sessionNotice && (
                <div className="rounded-[12px] border border-[#E76F75]/40 bg-[#E76F75]/10 px-4 py-3 text-[13px] font-semibold text-[#182B43]">
                  {sessionNotice}
                </div>
              )}
              <AuthOnboarding
                initialStep="LOGIN"
                onSuccess={() => {
                  setSessionNotice(null);
                  loadState();
                }}
              />
            </div>
          ) : (
            <AuthOnboarding
              initialStep="ONBOARDING"
              userEmail={userEmail}
              onSuccess={loadState}
            />
          )}
        </div>
      </div>
    </main>
  );
}
