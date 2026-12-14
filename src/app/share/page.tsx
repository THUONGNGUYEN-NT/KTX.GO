"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatShortDateTime, getMatchStatusMeta } from "@/lib/utils/format";
import { Card } from "@/components/ui/card";

interface SharedTripInfo {
  match_status: string;
  driverName: string;
  university: string;
  vehicleDesc: string | null;
  licensePlate: string | null;
  pickupName: string;
  dropoffName: string;
  departureTime: string;
}

function ShareContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [info, setInfo] = useState<SharedTripInfo | null>(null);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (!token) {
      setExpired(true);
      return;
    }

    (async () => {
      const supabase = createClient();

      // Ưu tiên gọi RPC công khai (hỗ trợ người thân không cần đăng nhập KTXGo)
      const { data: rpcRows, error: rpcErr } = await supabase.rpc(
        "get_shared_trip_by_token",
        { p_token: token }
      );

      if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
        const row = rpcRows[0] as {
          match_status: string;
          driver_name: string;
          university: string;
          vehicle_desc: string | null;
          license_plate: string | null;
          pickup_name: string;
          dropoff_name: string;
          departure_time: string;
        };
        setInfo({
          match_status: row.match_status,
          driverName: row.driver_name,
          university: row.university,
          vehicleDesc: row.vehicle_desc,
          licensePlate: row.license_plate,
          pickupName: row.pickup_name,
          dropoffName: row.dropoff_name,
          departureTime: row.departure_time,
        });
        return;
      }

      const { data: conv } = await supabase
        .from("conversations")
        .select(
          `
          id, match_status, share_token_expires_at,
          driver:profiles!conversations_driver_id_fkey(full_name, university, vehicle_desc, license_plate),
          pickup:hotspots!conversations_pickup_hotspot_id_fkey(name),
          dropoff:hotspots!conversations_dropoff_hotspot_id_fkey(name),
          ride:rides!inner(departure_time)
        `
        )
        .eq("share_token", token)
        .maybeSingle();

      if (
        !conv ||
        !conv.share_token_expires_at ||
        new Date(conv.share_token_expires_at).getTime() < Date.now()
      ) {
        setExpired(true);
        return;
      }

      const driver = conv.driver as unknown as {
        full_name: string;
        university: string;
        vehicle_desc: string | null;
        license_plate: string | null;
      };
      const pickup = conv.pickup as unknown as { name: string };
      const dropoff = conv.dropoff as unknown as { name: string };
      const ride = conv.ride as unknown as { departure_time: string };

      setInfo({
        match_status: conv.match_status,
        driverName: driver.full_name,
        university: driver.university,
        vehicleDesc: driver.vehicle_desc,
        licensePlate: driver.license_plate,
        pickupName: pickup.name,
        dropoffName: dropoff.name,
        departureTime: ride.departure_time,
      });
    })();
  }, [token]);

  if (expired) {
    return (
      <main className="mx-auto min-h-screen max-w-2xl px-4 py-6 space-y-4">
        <header className="rounded-xl bg-[#0f766e] p-5 text-white space-y-1">
          <h1 className="text-2xl font-bold">KTXGo Chia sẻ hành trình</h1>
          <p className="text-xs font-normal text-[#f0fdfa]">
            Liên kết theo dõi an toàn dành cho người thân và bạn cùng phòng KTX.
          </p>
        </header>
        <Card className="space-y-2">
          <p className="text-lg font-bold text-[#0f172a]">
            Liên kết không tồn tại hoặc đã hết hạn
          </p>
          <p className="text-xs font-normal text-[#475569]">
            Vì lý do bảo vệ dữ liệu cá nhân (NĐ 13/2023), link chia sẻ hành trình tự động hết hiệu lực sau khi chuyến đi kết thúc 2 giờ.
          </p>
        </Card>
      </main>
    );
  }

  if (!info) {
    return (
      <main className="mx-auto min-h-screen max-w-md px-4 py-6">
        <Card>
          <p className="text-sm font-bold text-[#0f172a]">
            Đang tải thông tin hành trình...
          </p>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-4 py-6 space-y-4">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Quay lại KTXGo
      </Link>
      <header className="rounded-2xl bg-[#008F78] p-5 text-white space-y-1 shadow-sm">
        <p className="text-xs font-bold text-white/85">
          CHIA SẺ HÀNH TRÌNH AN TOÀN
        </p>
        <h1 className="text-2xl font-bold">KTXGo</h1>
        <p className="text-xs font-normal text-white/90">
          Thông tin chuyến đi nội khu Làng Đại học ĐHQG-HCM.
        </p>
      </header>

      <Card className="space-y-4">
        <div className="space-y-1">
          <p className="text-lg font-bold text-[#0f172a]">
            Chủ xe: {info.driverName}
          </p>
          <p className="text-xs font-normal text-[#475569]">{info.university}</p>
        </div>

        <div className="rounded-lg bg-[#f0fdfa] p-3 space-y-1">
          <p className="text-sm font-bold text-[#0f766e]">
            Phương tiện: {info.vehicleDesc || "Xe máy"} ({info.licensePlate || "Chưa rõ"})
          </p>
          <p className="text-xs font-normal text-[#475569]">
            Đối chiếu biển số xe trước khi lên xe để đảm bảo an toàn.
          </p>
        </div>

        <div className="rounded-lg bg-[#f1f5f9] p-3 space-y-1">
          <p className="text-sm font-bold text-[#0f172a]">
            {info.pickupName} → {info.dropoffName}
          </p>
          <p className="text-xs font-normal text-[#475569]">
            Giờ khởi hành: {formatShortDateTime(info.departureTime)} • Trạng thái:{" "}
            <strong className="text-[#182B43]">
              {getMatchStatusMeta(info.match_status).label}
            </strong>
          </p>
        </div>

        <p className="text-xs font-normal text-[#475569]">
          Đường dây nóng An ninh Trật tự ĐHQG-HCM: 028 3724 2160 • Cảnh sát: 113.
        </p>
      </Card>
    </main>
  );
}

export default function ShareTripPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto min-h-screen max-w-md px-4 py-6">
          <Card>
            <p className="text-sm font-bold text-[#0f172a]">Đang tải...</p>
          </Card>
        </main>
      }
    >
      <ShareContent />
    </Suspense>
  );
}
