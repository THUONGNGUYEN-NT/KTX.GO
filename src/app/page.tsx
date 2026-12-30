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
      if (typedProf.is_permanently_banned) {
        await signOut();
        setSessionNotice(
          "Tài khoản của bạn đã bị khóa vĩnh viễn. Vui lòng liên hệ bộ phận quản lý KTX."
        );
        setUserEmail(null);
        setProfile(null);
        setLoading(false);
        return;
      }
      if (typedProf.locked_until) {
        const unlockAt = new Date(typedProf.locked_until);
        if (!Number.isNaN(unlockAt.getTime()) && unlockAt.getTime() > Date.now()) {
          await signOut();
          setSessionNotice(
            `Tài khoản đang bị tạm khóa đến ${unlockAt.toLocaleString("vi-VN")}. Hệ thống sẽ tự động mở lại sau thời gian này.`
          );
          setUserEmail(null);
          setProfile(null);
          setLoading(false);
          return;
        }
        // Tự động mở lại khi hết hạn tạm khóa
        await supabase
          .from("profiles")
          .update({ locked_until: null })
          .eq("id", typedProf.id);
        typedProf.locked_until = null;
      }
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

    if (typedProf && typedProf.role !== "ADMIN" && typedProf.role !== "MANAGER") {
      const [hs, ridesRes] = await Promise.all([getHotspots(), filterRides()]);
      setHotspots(hs);
      setRides(ridesRes.data ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  useEffect(() => {
    if (!profile) return;
    const timer = setInterval(async () => {
      const latest = await fetchMyFullProfile();
      if (latest?.is_permanently_banned) {
        await signOut();
        setSessionNotice(
          "Tài khoản của bạn đã bị khóa vĩnh viễn. Vui lòng liên hệ bộ phận quản lý KTX."
        );
        setUserEmail(null);
        setProfile(null);
        return;
      }
      if (latest?.locked_until) {
        const unlockAt = new Date(latest.locked_until);
        if (!Number.isNaN(unlockAt.getTime()) && unlockAt.getTime() > Date.now()) {
          await signOut();
          setSessionNotice(
            `Tài khoản đang bị tạm khóa đến ${unlockAt.toLocaleString("vi-VN")}. Hệ thống sẽ tự động mở lại sau thời gian này.`
          );
          setUserEmail(null);
          setProfile(null);
          return;
        }
      }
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
    if (profile.role === "ADMIN" || profile.role === "MANAGER") {
      return (
        <AdminDashboard
          profile={profile}
          onRefresh={loadState}
          onSignedOut={loadState}
        />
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
