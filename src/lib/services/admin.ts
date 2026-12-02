import { createClient } from "@/lib/supabase/client";
import type { ActionResult } from "@/lib/services/auth";

export async function resolveAppeal(
  reportId: string,
  approved: boolean,
  note = ""
): Promise<ActionResult> {
  const supabase = createClient();
  const resolution = `${approved ? "APPROVED" : "REJECTED"}${note.trim() ? `: ${note.trim()}` : ""}`;
  const { error } = await supabase
    .from("incident_reports")
    .update({ admin_resolution: resolution })
    .eq("id", reportId);

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: approved ? "Đã duyệt khiếu nại." : "Đã từ chối đơn khiếu nại.",
  };
}

export async function banUserPermanently(
  reportId: string,
  reason = ""
): Promise<ActionResult> {
  const supabase = createClient();
  const { error } = await supabase
    .from("incident_reports")
    .update({
      admin_resolution: `BANNED${reason.trim() ? `: ${reason.trim()}` : ""}`,
    })
    .eq("id", reportId);

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Đã ghi nhận quyết định khóa vĩnh viễn." };
}
