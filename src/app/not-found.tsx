import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center justify-center px-4 py-12">
      <div className="w-full space-y-5 rounded-[20px] border border-[#E2EAF2] bg-[#FFFFFF] p-7 text-center shadow-[0_6px_24px_rgba(24,43,67,0.08)]">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#DDF5EF] text-[#008F78]">
          <Compass className="h-7 w-7" />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#008F78]">
            Lỗi 404
          </p>
          <h1 className="text-xl font-bold text-[#182B43]">
            Không tìm thấy trang này
          </h1>
          <p className="text-sm text-[#60758A]">
            Đường dẫn bạn truy cập không tồn tại hoặc đã bị thay đổi trên hệ thống KTXGo.
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex w-full items-center justify-center gap-2 rounded-[12px] bg-[#008F78] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#087F72]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Về trang chủ KTXGo</span>
        </Link>
      </div>
    </main>
  );
}
