"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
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
    <main className="mx-auto min-h-screen max-w-5xl space-y-5 px-4 py-5 pb-24 md:pb-8">
      {!profile ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-stretch">
          <header className="flex flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br from-teal-700 via-teal-700 to-emerald-600 text-white shadow-lg md:col-span-5">
            <div className="space-y-3 p-6">
              <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold backdrop-blur-sm">
                KTX Khu A &amp; Khu B ĐHQG-HCM
              </span>
              <h1 className="text-2xl font-extrabold tracking-tight">KTXGo</h1>
              <p className="text-sm leading-relaxed text-teal-50/90">
                Cổng kết nối đi chung xe máy nội khu Làng Đại học dành cho sinh viên 24 trường hợp tác.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 bg-white/10 p-3 backdrop-blur-sm">
              <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
                <img
                  src={`${BASE_PATH}/images/ktx-dhqg.jpg`}
                  alt="Trung tâm Quản lý Ký túc xá ĐHQG-HCM"
                  className="h-32 w-full object-cover"
                />
                <p className="px-2.5 py-2 text-[11px] font-bold text-slate-900">
                  Ký túc xá ĐHQG-HCM
                </p>
              </div>
              <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
                <img
                  src={`${BASE_PATH}/images/lang-dai-hoc.jpg`}
                  alt="Khu đô thị Đại học Quốc gia TP.HCM"
                  className="h-32 w-full object-cover"
                />
                <p className="px-2.5 py-2 text-[11px] font-bold text-slate-900">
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
          <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-gradient-to-r from-teal-700 via-teal-600 to-emerald-600 px-5 py-4 text-white shadow-md">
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
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition hover:bg-white/25 active:scale-95"
                title="Quay lại"
                aria-label="Quay lại"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="space-y-0.5">
                <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">KTXGo</h1>
                <p className="text-xs font-medium text-teal-50/90">
                  Cổng kết nối đi chung xe máy nội khu Làng Đại học ĐHQG-HCM
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-white/15 px-3.5 py-2 backdrop-blur-sm">
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  className="h-9 w-9 rounded-full border border-white/60 object-cover"
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/25 text-sm font-extrabold">
                  {profile.full_name.trim().charAt(0).toUpperCase()}
                </div>
              )}
              <div className="text-left">
                <p className="text-xs font-bold text-white">{profile.full_name}</p>
                <p className="text-[11px] text-teal-50">
                  Uy tín {profile.trust_score.toFixed(1)}★ • {profile.rating_avg.toFixed(1)} sao
                </p>
              </div>
            </div>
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
