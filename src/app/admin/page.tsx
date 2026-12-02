import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminReportActions } from "@/components/AdminReportActions";

export default async function AdminPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/");

  const { data: me } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (!me || me.role !== "ADMIN") {
    return (
      <main className="mx-auto max-w-md p-6">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          Bạn không có quyền truy cập trang Admin.
        </div>
      </main>
    );
  }

  const admin = createAdminClient();
  const { data: reports } = await admin
    .from("incident_reports")
    .select(
      `
      id, conversation_id, reporter_id, reason, evidence_image_url, admin_resolution, created_at,
      reporter:profiles!incident_reports_reporter_id_fkey(full_name, student_email),
      conversation:conversations!incident_reports_conversation_id_fkey(driver_id, passenger_id)
    `
    )
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="text-xl font-bold text-slate-900">
        Admin KTXGo — Duyệt Báo cáo &amp; Khiếu nại
      </h1>
      <p className="mt-1 text-sm text-slate-500">
        Xử lý đơn khiếu nại bất khả kháng (APPEAL), báo cáo bỏ hẹn (NO_SHOW) và vi phạm an toàn.
      </p>

      <div className="mt-5 space-y-4">
        {(!reports || reports.length === 0) && (
          <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
            Chưa có báo cáo vi phạm hoặc khiếu nại nào.
          </p>
        )}

        {reports?.map((r) => {
          const reporter = r.reporter as unknown as {
            full_name: string;
            student_email: string;
          } | null;
          const conv = r.conversation as unknown as {
            driver_id: string;
            passenger_id: string;
          } | null;
          const accusedUserId =
            conv && conv.driver_id === r.reporter_id
              ? conv.passenger_id
              : conv?.driver_id ?? r.reporter_id;

          return (
            <article
              key={r.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                  {r.reason}
                </span>
                <span className="text-xs text-slate-400">
                  {new Date(r.created_at).toLocaleString("vi-VN")}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-700">
                Người gửi: <strong>{reporter?.full_name || r.reporter_id}</strong> (
                {reporter?.student_email})
              </p>
              {r.evidence_image_url && (
                <a
                  href={r.evidence_image_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-block text-xs font-medium text-teal-700 underline"
                >
                  Xem ảnh minh chứng
                </a>
              )}

              <AdminReportActions
                reportId={r.id}
                reporterId={r.reporter_id}
                accusedUserId={accusedUserId}
                reason={r.reason}
                currentResolution={r.admin_resolution}
              />
            </article>
          );
        })}
      </div>
    </main>
  );
}
