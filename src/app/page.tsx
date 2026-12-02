import { createClient } from "@/lib/supabase/server";
import { checkAccountLock } from "@/lib/utils/lock";
import { filterRides, getHotspots } from "@/actions/rides";
import { AuthOnboarding } from "@/components/AuthOnboarding";
import { KtxGoDashboard } from "@/components/KtxGoDashboard";
import { PwaInstallGuide } from "@/components/PwaInstallGuide";
import { Card } from "@/components/ui/card";
import type { Profile } from "@/types/database";

export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let profile: Profile | null = null;
  if (user) {
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    profile = (data as Profile | null) ?? null;
  }

  const hotspots = profile ? await getHotspots() : [];
  const ridesResult = profile ? await filterRides() : null;
  const lockStatus = profile ? checkAccountLock(profile) : { isLocked: false };

  return (
    <main className="mx-auto min-h-screen max-w-md px-4 py-5 space-y-4">
      <header className="overflow-hidden rounded-xl bg-[#0f766e] text-white">
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-bold text-[#ccf1eb]">
            TRUNG TÂM QUẢN LÝ KÝ TÚC XÁ ĐHQG-HCM
          </p>
          <h1 className="text-2xl font-bold">KTXGo</h1>
          <p className="text-sm font-normal text-[#f0fdfa]">
            Kết nối đi chung xe máy nội khu Làng Đại học dành cho sinh viên Khu A và Khu B.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 bg-[#f0fdfa] p-1.5">
          <div className="overflow-hidden rounded-lg bg-white">
            <img
              src="/images/ktx-dhqg.jpg"
              alt="Trung tâm Quản lý Ký túc xá ĐHQG-HCM"
              className="h-24 w-full object-cover"
            />
            <p className="px-2 py-1.5 text-xs font-bold text-[#0f172a]">
              Ký túc xá ĐHQG-HCM
            </p>
          </div>
          <div className="overflow-hidden rounded-lg bg-white">
            <img
              src="/images/lang-dai-hoc.jpg"
              alt="Khu đô thị Đại học Quốc gia TP.HCM"
              className="h-24 w-full object-cover"
            />
            <p className="px-2 py-1.5 text-xs font-bold text-[#0f172a]">
              Khu đô thị ĐHQG-HCM
            </p>
          </div>
        </div>
      </header>

      {!user ? (
        <>
          <AuthOnboarding initialStep="LOGIN" />
          <Card className="space-y-1">
            <p className="text-sm font-bold text-[#0f172a]">
              An toàn và Minh bạch nội bộ
            </p>
            <p className="text-xs font-normal text-[#475569]">
              100% sinh viên xác thực Email .edu.vn, Check-in GPS 200m tại điểm hẹn và hỗ trợ gọi thoại nội bộ.
            </p>
          </Card>
        </>
      ) : !profile ? (
        <AuthOnboarding
          initialStep="ONBOARDING"
          userEmail={user.email ?? ""}
        />
      ) : (
        <KtxGoDashboard
          profile={profile}
          hotspots={hotspots}
          initialRides={ridesResult?.data ?? []}
          isLocked={lockStatus.isLocked}
          lockReason={lockStatus.reason}
        />
      )}

      <PwaInstallGuide />
    </main>
  );
}
