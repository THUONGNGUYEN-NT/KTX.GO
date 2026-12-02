import { createAdminClient } from "@/lib/supabase/admin";
import { Card } from "@/components/ui/card";

export default async function ShareTripPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = createAdminClient();

  const { data: conv } = await admin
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

  const isExpired =
    !conv ||
    !conv.share_token_expires_at ||
    new Date(conv.share_token_expires_at).getTime() < Date.now();

  if (isExpired || !conv) {
    return (
      <main className="mx-auto min-h-screen max-w-md px-4 py-6 space-y-4">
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

  const driver = conv.driver as unknown as {
    full_name: string;
    university: string;
    vehicle_desc: string | null;
    license_plate: string | null;
  };
  const pickup = conv.pickup as unknown as { name: string };
  const dropoff = conv.dropoff as unknown as { name: string };
  const ride = conv.ride as unknown as { departure_time: string };

  return (
    <main className="mx-auto min-h-screen max-w-md px-4 py-6 space-y-4">
      <header className="rounded-xl bg-[#0f766e] p-5 text-white space-y-1">
        <p className="text-xs font-bold text-[#ccf1eb]">
          CHIA SẺ HÀNH TRÌNH AN TOÀN
        </p>
        <h1 className="text-2xl font-bold">KTXGo</h1>
        <p className="text-xs font-normal text-[#f0fdfa]">
          Thông tin chuyến đi nội khu Làng Đại học ĐHQG-HCM.
        </p>
      </header>

      <Card className="space-y-4">
        <div className="space-y-1">
          <p className="text-lg font-bold text-[#0f172a]">
            Chủ xe: {driver.full_name}
          </p>
          <p className="text-xs font-normal text-[#475569]">
            {driver.university}
          </p>
        </div>

        <div className="rounded-lg bg-[#f0fdfa] p-3 space-y-1">
          <p className="text-sm font-bold text-[#0f766e]">
            Phương tiện: {driver.vehicle_desc || "Xe máy"} ({driver.license_plate || "Chưa rõ"})
          </p>
          <p className="text-xs font-normal text-[#475569]">
            Đối chiếu biển số xe trước khi lên xe để đảm bảo an toàn.
          </p>
        </div>

        <div className="rounded-lg bg-[#f1f5f9] p-3 space-y-1">
          <p className="text-sm font-bold text-[#0f172a]">
            {pickup.name} -&gt; {dropoff.name}
          </p>
          <p className="text-xs font-normal text-[#475569]">
            Giờ khởi hành: {new Date(ride.departure_time).toLocaleString("vi-VN")} • Trạng thái: {conv.match_status}
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-normal text-[#475569]">
            Đường dây nóng An ninh Trật tự ĐHQG-HCM: 028 3724 2160 • Cảnh sát: 113.
          </p>
        </div>
      </Card>
    </main>
  );
}
