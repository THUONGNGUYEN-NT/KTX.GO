"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { checkAccountLock } from "@/lib/utils/lock";
import { filterRides, getHotspots } from "@/lib/services/rides";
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

  const loadState = useCallback(async () => {
    setLoading(true);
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
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-6 space-y-6">
      {!profile ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-start">
          <header className="overflow-hidden rounded-xl bg-[#0f766e] text-white md:col-span-6">
            <div className="p-6 space-y-2">
              <p className="text-xs font-bold text-[#ccf1eb]">
                TRUNG TÂM QUẢN LÝ KÝ TÚC XÁ ĐHQG-HCM
              </p>
              <h1 className="text-2xl font-bold">KTXGo Web</h1>
              <p className="text-sm font-normal text-[#f0fdfa]">
                Cổng thông tin kết nối đi chung xe máy nội khu Làng Đại học dành cho sinh viên Khu A và Khu B.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-[#f0fdfa] p-2">
              <div className="overflow-hidden rounded-lg bg-white">
                <img
                  src={`${BASE_PATH}/images/ktx-dhqg.jpg`}
                  alt="Trung tâm Quản lý Ký túc xá ĐHQG-HCM"
                  className="h-36 w-full object-cover"
                />
                <p className="px-2.5 py-2 text-xs font-bold text-[#0f172a]">
                  Ký túc xá ĐHQG-HCM
                </p>
              </div>
              <div className="overflow-hidden rounded-lg bg-white">
                <img
                  src={`${BASE_PATH}/images/lang-dai-hoc.jpg`}
                  alt="Khu đô thị Đại học Quốc gia TP.HCM"
                  className="h-36 w-full object-cover"
                />
                <p className="px-2.5 py-2 text-xs font-bold text-[#0f172a]">
                  Khu đô thị ĐHQG-HCM
                </p>
              </div>
            </div>
          </header>

          <div className="md:col-span-6">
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
          <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#0f766e] px-6 py-4 text-white">
            <div className="space-y-0.5">
              <h1 className="text-2xl font-bold">KTXGo</h1>
              <p className="text-xs font-normal text-[#ccf1eb]">
                Cổng kết nối đi chung xe máy nội khu Làng Đại học ĐHQG-HCM
              </p>
            </div>
            <div className="text-right space-y-0.5">
              <p className="text-sm font-bold text-white">{profile.full_name}</p>
              <p className="text-xs font-normal text-[#f0fdfa]">
                Điểm Uy Tín: {profile.trust_score.toFixed(1)} • Đánh giá: {profile.rating_avg.toFixed(1)} sao
              </p>
            </div>
          </header>

          <KtxGoDashboard
            profile={profile}
            hotspots={hotspots}
            initialRides={rides}
            isLocked={lockStatus.isLocked}
            lockReason={lockStatus.reason}
            onRefresh={loadState}
            onSignedOut={loadState}
          />
        </>
      )}
    </main>
  );
}
