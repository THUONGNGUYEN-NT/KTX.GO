"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Bike, Star } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { checkAccountLock } from "@/lib/utils/lock";
import { filterRides, getHotspots } from "@/lib/services/rides";
import { getBrowserSessionUid, readBrowserDb } from "@/lib/local-browser-db";
import { HOTSPOTS_SEED } from "@/lib/constants/hotspots";
import { AuthOnboarding } from "@/components/AuthOnboarding";
import { KtxGoDashboard } from "@/components/KtxGoDashboard";
import { Card } from "@/components/ui/card";
import type { Hotspot, Profile, RideWithDriver } from "@/types/database";

const BASE_PATH = process.env.NODE_ENV === "production" ? "/KTX.GO" : "";

export default function HomePage() {
  const [loading, setLoading] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);
  const [rides, setRides] = useState<RideWithDriver[]>([]);
  const [activeTab, setActiveTab] = useState<
    "FEED" | "CREATE" | "INBOX" | "HISTORY" | "AI" | "PROFILE"
  >("FEED");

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
    const { data: prof } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    const typedProf = (prof as Profile | null) ?? null;
    setProfile(typedProf);

    if (typedProf) {
      const [hs, ridesRes] = await Promise.all([getHotspots(), filterRides()]);
      setHotspots(hs);
      setRides(ridesRes.data ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const lockStatus = profile ? checkAccountLock(profile) : { isLocked: false };

  return (
    <main className="mx-auto min-h-screen max-w-5xl space-y-5 px-4 py-4 pb-24 sm:px-6 sm:py-6 md:pb-8">
      {!profile ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-stretch">
          <header className="flex flex-col justify-between overflow-hidden rounded-[16px] border border-[#087F72] bg-[#008F78] text-[#FFFFFF] shadow-[0_1px_3px_rgba(24,43,67,0.08)] md:col-span-5">
            <div className="space-y-3 p-6">
              <span className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#087F72] px-2.5 py-1 text-xs font-semibold text-[#DDF5EF]">
                <Bike className="h-3.5 w-3.5" />
                KTX Khu A &amp; Khu B ĐHQG-HCM
              </span>
              <h1 className="text-2xl font-bold tracking-tight">KTXGo</h1>
              <p className="text-sm leading-relaxed text-[#DDF5EF]">
                Cổng kết nối đi chung xe máy nội khu Làng Đại học dành cho sinh viên 24 trường hợp tác.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-[#087F72] p-3">
              <div className="overflow-hidden rounded-[12px] bg-[#FFFFFF]">
                <img
                  src={`${BASE_PATH}/images/ktx-dhqg.jpg`}
                  alt="Trung tâm Quản lý Ký túc xá ĐHQG-HCM"
                  className="h-32 w-full object-cover"
                />
                <p className="px-2.5 py-2 text-xs font-semibold text-[#182B43]">
                  Ký túc xá ĐHQG-HCM
                </p>
              </div>
              <div className="overflow-hidden rounded-[12px] bg-[#FFFFFF]">
                <img
                  src={`${BASE_PATH}/images/lang-dai-hoc.jpg`}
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
                <p className="text-sm font-bold text-[#0f172a]">
                  Đang tải dữ liệu KTXGo...
                </p>
                <p className="text-xs font-normal text-[#475569]">
                  Kiểm tra phiên đăng nhập sinh viên ĐHQG-HCM.
                </p>
              </Card>
            ) : userEmail === null ? (
              <AuthOnboarding initialStep="LOGIN" onSuccess={loadState} />
            ) : (
              <AuthOnboarding
                initialStep="ONBOARDING"
                userEmail={userEmail}
                onSuccess={loadState}
              />
            )}
          </div>
        </div>
      ) : (
        <>
          <header className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[#DCE5EE] bg-[#FFFFFF] px-4 py-3.5 shadow-[0_1px_3px_rgba(24,43,67,0.06)] sm:px-5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (activeTab !== "FEED") {
                    setActiveTab("FEED");
                  } else if (window.history.length > 1) {
                    window.history.back();
                  }
                }}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#DCE5EE] bg-[#F0F5F9] text-[#182B43] transition-colors hover:bg-[#DDF5EF] hover:text-[#087F72] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008F78]/30"
                title="Quay lại"
                aria-label="Quay lại"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>

              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#008F78] text-[#FFFFFF]">
                <Bike className="h-5 w-5" />
              </div>

              <div>
                <h1 className="text-lg font-bold leading-tight tracking-tight text-[#182B43]">
                  KTXGo
                </h1>
                <p className="text-xs text-[#60758A]">
                  Đi chung xe máy nội khu Làng Đại học ĐHQG-HCM
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab("PROFILE")}
              className="flex items-center gap-2.5 rounded-[12px] border border-[#DCE5EE] bg-[#F0F5F9] px-3 py-1.5 text-left transition-colors hover:border-[#008F78]/40 hover:bg-[#DDF5EF]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008F78]/30"
            >
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  className="h-8 w-8 rounded-full border border-[#DCE5EE] object-cover"
                />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#DDF5EF] text-xs font-bold text-[#087F72]">
                  {profile.full_name.trim().charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <p className="text-xs font-bold text-[#182B43]">{profile.full_name}</p>
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#60758A]">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                  <span>{profile.trust_score.toFixed(1)} • {profile.rating_avg.toFixed(1)} sao</span>
                </p>
              </div>
            </button>
          </header>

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
        </>
      )}
    </main>
  );
}
