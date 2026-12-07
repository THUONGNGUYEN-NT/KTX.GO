"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { getBrowserSessionUid, readBrowserDb } from "@/lib/local-browser-db";
import { AdminReportActions } from "@/components/AdminReportActions";
import { Card } from "@/components/ui/card";

interface ReportItem {
  id: string;
  conversation_id: string;
  reporter_id: string;
  reason: string;
  evidence_image_url: string | null;
  admin_resolution: string | null;
  created_at: string;
}

export default function AdminPage() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [reports, setReports] = useState<ReportItem[]>([]);

  useEffect(() => {
    (async () => {
      const localUid = getBrowserSessionUid();
      if (localUid) {
        const db = readBrowserDb();
        const me = db.profiles.find((p) => p.id === localUid);
        setAuthorized(me?.role === "ADMIN");
        setReports([]);
        return;
      }

      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setAuthorized(false);
        return;
      }

      const { data: me } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (!me || me.role !== "ADMIN") {
        setAuthorized(false);
        return;
      }

      setAuthorized(true);
      const { data } = await supabase
        .from("incident_reports")
        .select(
          "id, conversation_id, reporter_id, reason, evidence_image_url, admin_resolution, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(50);

      setReports((data || []) as ReportItem[]);
    })();
  }, []);

  if (authorized === null) {
    return (
      <main className="mx-auto max-w-md p-6">
        <Card>
          <p className="text-sm font-bold text-[#0f172a]">
            Đang kiểm tra quyền Admin...
          </p>
        </Card>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="mx-auto max-w-md p-6 space-y-4">
        <Card className="space-y-2">
          <p className="text-sm font-bold text-[#0f172a]">
            Bạn không có quyền truy cập trang Admin.
          </p>
          <Link href="/" className="text-xs font-bold text-[#0f766e]">
            Quay lại trang chủ
          </Link>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 space-y-4">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
      >
        ← Quay lại
      </Link>
      <header className="rounded-2xl bg-gradient-to-r from-teal-700 to-emerald-600 p-5 text-white space-y-1 shadow-sm">
        <h1 className="text-2xl font-bold">Admin KTXGo</h1>
        <p className="text-xs font-normal text-[#f0fdfa]">
          Duyệt đơn khiếu nại bất khả kháng (APPEAL) và báo cáo vi phạm (NO_SHOW).
        </p>
      </header>

      <div className="space-y-3">
        {reports.length === 0 && (
          <Card>
            <p className="text-sm font-bold text-[#0f172a]">
              Chưa có báo cáo vi phạm hoặc khiếu nại nào.
            </p>
            <p className="text-xs font-normal text-[#475569]">
              Danh sách sẽ tự cập nhật khi có sinh viên gửi đơn từ Box Chat.
            </p>
          </Card>
        )}

        {reports.map((r) => (
          <Card key={r.id} className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="rounded-md bg-[#ccf1eb] px-2.5 py-1 text-xs font-bold text-[#0f766e]">
                {r.reason}
              </span>
              <span className="text-xs font-normal text-[#475569]">
                {new Date(r.created_at).toLocaleString("vi-VN")}
              </span>
            </div>
            <p className="text-xs font-normal text-[#475569]">
              Mã người gửi: {r.reporter_id}
            </p>
            {r.evidence_image_url && (
              <a
                href={r.evidence_image_url}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-xs font-bold text-[#0f766e]"
              >
                Xem ảnh minh chứng
              </a>
            )}
            <AdminReportActions
              reportId={r.id}
              reporterId={r.reporter_id}
              accusedUserId={r.reporter_id}
              reason={r.reason}
              currentResolution={r.admin_resolution}
            />
          </Card>
        ))}
      </div>
    </main>
  );
}
