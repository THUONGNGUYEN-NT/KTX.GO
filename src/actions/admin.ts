"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { clampTrustScore } from "@/lib/utils/penalties";
import type { ActionResult } from "@/actions/auth";

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, role")
    .eq("id", user.id)
    .single();

  if (!profile || profile.role !== "ADMIN") return null;
  return user;
}

/**
 * FR-07.2: Duyệt đơn khiếu nại sự cố bất khả kháng (APPEAL) -> gỡ án phạt & hoàn điểm uy tín.
 */
export async function resolveAppeal(
  reportId: string,
  targetUserId: string,
  approved: boolean,
  note = ""
): Promise<ActionResult> {
  const adminUser = await requireAdmin();
  if (!adminUser) {
    return { ok: false, message: "Bạn không có quyền Admin." };
  }

  const admin = createAdminClient();

  if (approved) {
    const { data: targetProfile } = await admin
      .from("profiles")
      .select("trust_score, no_show_count")
      .eq("id", targetUserId)
      .single();

    if (targetProfile) {
      await admin
        .from("profiles")
        .update({
          locked_until: null,
          is_permanently_banned: false,
          no_show_count: Math.max(0, targetProfile.no_show_count - 1),
          trust_score: clampTrustScore(targetProfile.trust_score + 1.5),
        })
        .eq("id", targetUserId);
    }
  }

  const resolution = `${approved ? "APPROVED" : "REJECTED"}${note.trim() ? `: ${note.trim()}` : ""}`;
  const { error } = await admin
    .from("incident_reports")
    .update({ admin_resolution: resolution })
    .eq("id", reportId);

  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin");
  return {
    ok: true,
    message: approved
      ? "Đã duyệt khiếu nại, gỡ án phạt và hoàn 1.5 Điểm Uy Tín."
      : "Đã từ chối đơn khiếu nại.",
  };
}

/**
 * FR-07.2: Khóa vĩnh viễn tài khoản vi phạm nghiêm trọng.
 */
export async function banUserPermanently(
  reportId: string,
  targetUserId: string,
  reason = ""
): Promise<ActionResult> {
  const adminUser = await requireAdmin();
  if (!adminUser) {
    return { ok: false, message: "Bạn không có quyền Admin." };
  }

  const admin = createAdminClient();
  await admin
    .from("profiles")
    .update({ is_permanently_banned: true, locked_until: null })
    .eq("id", targetUserId);

  await admin
    .from("incident_reports")
    .update({
      admin_resolution: `BANNED${reason.trim() ? `: ${reason.trim()}` : ""}`,
    })
    .eq("id", reportId);

  revalidatePath("/admin");
  return { ok: true, message: "Đã khóa vĩnh viễn tài khoản vi phạm." };
}
