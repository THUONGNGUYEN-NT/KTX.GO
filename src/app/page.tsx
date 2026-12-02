import { HOTSPOTS_SEED } from "@/lib/constants/hotspots";

export default function HomePage() {
  return (
    <main className="mx-auto max-w-md px-4 py-6">
      <header className="mb-6 rounded-2xl bg-teal-700 p-5 text-white shadow-sm">
        <h1 className="text-xl font-bold">KTXGo</h1>
        <p className="mt-1 text-sm text-teal-100">
          Kết nối đi chung xe máy sinh viên KTX Khu A &amp; Khu B (ĐHQG-HCM)
        </p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Điểm hẹn nội khu Làng Đại học ({HOTSPOTS_SEED.length} Hotspots)
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Nền tảng Next.js 15 PWA + Supabase Auth OTP (.edu.vn) + Server Actions đã sẵn sàng.
        </p>
        <ul className="mt-3 space-y-2 text-sm text-slate-700">
          {HOTSPOTS_SEED.slice(0, 6).map((h) => (
            <li
              key={h.id}
              className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
            >
              <span className="font-medium">{h.name}</span>
              <span className="text-xs text-slate-400">{h.zone_group}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
