import { createClient } from "@/lib/supabase/client";
import type { ActionResult } from "@/lib/services/auth";
import {
  DELETED_ACCOUNT_MARKER,
  isDeletedProfile,
  parseIdentityDocs,
  parseVehicleDocs,
  serializeIdentityDocs,
  serializeVehicleDocs,
} from "@/lib/utils/driver-docs";
import { hashStudentId } from "@/lib/utils/crypto";
import type {
  Advertisement,
  DormZone,
  Gender,
  MatchStatus,
  UserRole,
} from "@/types/database";

export interface AdminOverviewStats {
  totalRidesPosted: number;
  openRides: number;
  totalTrips: number;
  completedTrips: number;
  inProgressTrips: number;
  failedTrips: number;
  cancelledTrips: number;
  noShowTrips: number;
  expiredTrips: number;
  successRate: number;
  totalReports: number;
  pendingReports: number;
  resolvedReports: number;
  totalUsers: number;
  pendingRegistrations: number;
  pendingVehicleApprovals: number;
  khuAUsers: number;
  khuBUsers: number;
  lockedOrBannedUsers: number;
}

export interface AdminTripItem {
  id: string;
  match_status: MatchStatus;
  created_at: string;
  cancel_reason: string | null;
  driver_name: string;
  passenger_name: string;
  origin_name: string;
  dest_name: string;
}

export interface AdminManagedUser {
  id: string;
  full_name: string;
  student_email: string;
  phone?: string | null;
  university: string;
  dorm_zone: DormZone;
  gender: Gender;
  is_verified_student: boolean;
  license_plate: string | null;
  vehicle_desc: string | null;
  driver_safety_pledged: boolean;
  trust_score: number;
  yellow_cancel_count_month: number;
  no_show_count: number;
  locked_until: string | null;
  is_permanently_banned: boolean;
  student_card_url?: string | null;
  vehicle_doc_url?: string | null;
  role: UserRole;
  created_at: string;
}

export interface AdminIncidentReport {
  id: string;
  conversation_id: string;
  reporter_id: string;
  reporter_name: string;
  reporter_email: string;
  reporter_university: string;
  accused_user_id: string | null;
  accused_user_name: string | null;
  reason: "NO_SHOW" | "UNSAFE" | "APPEAL" | "OTHER" | string;
  evidence_image_url: string | null;
  admin_resolution: string | null;
  created_at: string;
}

export interface AdminDashboardData {
  stats: AdminOverviewStats;
  trips: AdminTripItem[];
  reports: AdminIncidentReport[];
  users: AdminManagedUser[];
  advertisements: Advertisement[];
  rlsWarning?: string;
}

const LOCAL_ADS_KEY = "ktxgo_local_advertisements";

export const SAMPLE_ADVERTISEMENT: Advertisement = {
  id: "sample-ad-ktxgo-safety",
  title: "Đồng hành an toàn cùng KTXGo học kỳ mới",
  content:
    "Sinh viên KTX Khu A & Khu B nhớ mang theo mũ bảo hiểm cài quai đúng quy cách, kiểm tra điểm đón rõ ràng và xác nhận chuyến trước khi khởi hành nhé!",
  link_url: null,
  is_active: true,
  created_at: new Date().toISOString(),
};

function readLocalAds(): Advertisement[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Advertisement[]) : [];
  } catch {
    return [];
  }
}

export async function fetchActiveAdvertisements(): Promise<Advertisement[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("advertisements")
    .select("id, title, content, image_url, link_url, is_active, created_by, created_at")
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(10);

  if (!error && Array.isArray(data) && data.length > 0) {
    return data as Advertisement[];
  }

  const localActive = readLocalAds().filter((ad) => ad.is_active);
  if (localActive.length > 0) {
    return localActive;
  }

  return [SAMPLE_ADVERTISEMENT];
}

function writeLocalAds(ads: Advertisement[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LOCAL_ADS_KEY, JSON.stringify(ads));
}

export function stripRoleSuffix(name?: string | null): string {
  if (!name) return "";
  return name
    .replace(/\s*\((Chủ xe|Đi nhờ|Người đi cùng|Tài xế|Hành khách)\)\s*$/i, "")
    .trim();
}

export async function fetchAdminDashboardData(): Promise<
  ActionResult<AdminDashboardData>
> {
  const supabase = createClient();

  // Tự động mở lại các tài khoản đã hết hạn tạm khóa
  void supabase.rpc("auto_unlock_expired_accounts");

  const [ridesRes, convsRes, reportsRes, profilesRes, hotspotsRes, adsRes] =
    await Promise.all([
      supabase
        .from("rides")
        .select("id, status, created_at")
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("conversations")
        .select(
          "id, driver_id, passenger_id, pickup_hotspot_id, dropoff_hotspot_id, match_status, cancel_tier, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("incident_reports")
        .select(
          "id, conversation_id, reporter_id, reason, evidence_image_url, admin_resolution, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(100),
      supabase.rpc("admin_list_profiles"),
      supabase.from("hotspots").select("id, name"),
      supabase
        .from("advertisements")
        .select("id, title, content, image_url, link_url, is_active, created_by, created_at")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

  let missingDocColumns = false;
  let profilesData = (
    Array.isArray(profilesRes.data) ? profilesRes.data : null
  ) as AdminManagedUser[] | null;

  // Fallback nếu chưa chạy migration 0004 (RPC admin_list_profiles chưa tồn tại)
  if (!profilesData && profilesRes.error) {
    const directRes = await supabase
      .from("profiles")
      .select(
        "id, full_name, student_email, university, dorm_zone, gender, is_verified_student, license_plate, vehicle_desc, driver_safety_pledged, student_card_url, vehicle_doc_url, trust_score, yellow_cancel_count_month, no_show_count, is_permanently_banned, locked_until, role, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(500);

    if (
      directRes.error &&
      /student_card_url|vehicle_doc_url/i.test(directRes.error.message)
    ) {
      missingDocColumns = true;
      const fallbackProfiles = await supabase
        .from("profiles")
        .select(
          "id, full_name, student_email, university, dorm_zone, gender, is_verified_student, license_plate, vehicle_desc, driver_safety_pledged, trust_score, yellow_cancel_count_month, no_show_count, is_permanently_banned, locked_until, role, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(500);
      profilesData = (fallbackProfiles.data || null) as AdminManagedUser[] | null;
    } else {
      profilesData = (directRes.data || null) as AdminManagedUser[] | null;
    }
  }

  const rides = (ridesRes.data || []) as Array<{
    id: string;
    status: string;
    created_at: string;
  }>;
  const convs = (convsRes.data || []) as Array<{
    id: string;
    driver_id: string;
    passenger_id: string;
    pickup_hotspot_id: number;
    dropoff_hotspot_id: number;
    match_status: MatchStatus;
    cancel_tier: string | null;
    created_at: string;
  }>;
  const rawReports = (reportsRes.data || []) as Array<{
    id: string;
    conversation_id: string;
    reporter_id: string;
    reason: string;
    evidence_image_url: string | null;
    admin_resolution: string | null;
    created_at: string;
  }>;
  const profiles = (profilesData || []).map((p) => ({
    ...p,
    full_name: stripRoleSuffix(p.full_name),
  })) as AdminManagedUser[];
  const hotspots = (hotspotsRes.data || []) as Array<{
    id: number;
    name: string;
  }>;

  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const hotspotMap = new Map(hotspots.map((h) => [h.id, h.name]));
  const convMap = new Map(convs.map((c) => [c.id, c]));

  const completedTrips = convs.filter((c) => c.match_status === "COMPLETED").length;
  const cancelledTrips = convs.filter((c) => c.match_status === "CANCELLED").length;
  const noShowTrips = convs.filter((c) => c.match_status === "NO_SHOW").length;
  const expiredTrips = convs.filter((c) => c.match_status === "EXPIRED").length;
  const inProgressTrips = convs.filter(
    (c) => c.match_status === "CHATTING" || c.match_status === "CONFIRMED"
  ).length;
  const failedTrips = cancelledTrips + noShowTrips + expiredTrips;
  const finishedTrips = completedTrips + failedTrips;
  const successRate =
    finishedTrips > 0 ? Math.round((completedTrips / finishedTrips) * 100) : 0;

  const pendingReports = rawReports.filter((r) => !r.admin_resolution).length;
  const resolvedReports = rawReports.length - pendingReports;

  const activeProfiles = profiles.filter((p) => !isDeletedProfile(p));
  const studentProfiles = activeProfiles.filter((p) => p.role === "USER");
  const pendingRegistrations = studentProfiles.filter(
    (p) => !p.is_verified_student && !p.is_permanently_banned
  ).length;
  const pendingVehicleApprovals = studentProfiles.filter(
    (p) =>
      p.is_verified_student &&
      !p.is_permanently_banned &&
      parseVehicleDocs(p).approvalStatus === "PENDING"
  ).length;

  const nowMs = Date.now();
  const lockedOrBannedUsers = studentProfiles.filter(
    (p) =>
      p.is_permanently_banned ||
      (p.locked_until && new Date(p.locked_until).getTime() > nowMs)
  ).length;

  const trips: AdminTripItem[] = convs.map((c) => ({
    id: c.id,
    match_status: c.match_status,
    created_at: c.created_at,
    cancel_reason: c.cancel_tier ? `Mức hủy: ${c.cancel_tier}` : null,
    driver_name: profileMap.get(c.driver_id)?.full_name || "Chủ xe",
    passenger_name: profileMap.get(c.passenger_id)?.full_name || "Người đi cùng",
    origin_name: hotspotMap.get(c.pickup_hotspot_id) || `Điểm #${c.pickup_hotspot_id}`,
    dest_name: hotspotMap.get(c.dropoff_hotspot_id) || `Điểm #${c.dropoff_hotspot_id}`,
  }));

  const reports: AdminIncidentReport[] = rawReports.map((r) => {
    const reporter = profileMap.get(r.reporter_id);
    const conv = convMap.get(r.conversation_id);
    let accusedId: string | null = null;
    if (conv) {
      accusedId =
        conv.driver_id === r.reporter_id ? conv.passenger_id : conv.driver_id;
    }
    const accused = accusedId ? profileMap.get(accusedId) : null;

    return {
      id: r.id,
      conversation_id: r.conversation_id,
      reporter_id: r.reporter_id,
      reporter_name: reporter?.full_name || `Sinh viên (${r.reporter_id.slice(0, 8)})`,
      reporter_email: reporter?.student_email || "",
      reporter_university: reporter?.university || "",
      accused_user_id: accusedId,
      accused_user_name: accused?.full_name || null,
      reason: r.reason,
      evidence_image_url: r.evidence_image_url,
      admin_resolution: r.admin_resolution,
      created_at: r.created_at,
    };
  });

  const stats: AdminOverviewStats = {
    totalRidesPosted: rides.length,
    openRides: rides.filter((r) => r.status === "OPEN").length,
    totalTrips: convs.length,
    completedTrips,
    inProgressTrips,
    failedTrips,
    cancelledTrips,
    noShowTrips,
    expiredTrips,
    successRate,
    totalReports: rawReports.length,
    pendingReports,
    resolvedReports,
    totalUsers: studentProfiles.length,
    pendingRegistrations,
    pendingVehicleApprovals,
    khuAUsers: studentProfiles.filter(
      (p) => p.dorm_zone === "KHU_A" && p.is_verified_student
    ).length,
    khuBUsers: studentProfiles.filter(
      (p) => p.dorm_zone === "KHU_B" && p.is_verified_student
    ).length,
    lockedOrBannedUsers,
  };

  let rlsWarning: string | undefined;
  if (convsRes.error || reportsRes.error || missingDocColumns) {
    const errDetail =
      convsRes.error?.message ||
      reportsRes.error?.message ||
      (missingDocColumns
        ? "Thiếu cột lưu ảnh Thẻ sinh viên / GPLX trên bảng profiles"
        : "");
    rlsWarning =
      `Một số bảng/cột trên Supabase chưa được cập nhật (${errDetail}). Bấm nút 'Sao chép SQL cấp quyền' bên phải và chạy trong Supabase SQL Editor.`;
  }

  const fetchedAds: Advertisement[] =
    !adsRes.error && Array.isArray(adsRes.data)
      ? (adsRes.data as Advertisement[])
      : readLocalAds();
  const advertisements: Advertisement[] =
    fetchedAds.length > 0 ? fetchedAds : [SAMPLE_ADVERTISEMENT];

  return {
    ok: true,
    message: "OK",
    data: {
      stats,
      trips,
      reports,
      users: activeProfiles,
      advertisements,
      rlsWarning,
    },
  };
}

async function fetchAdminTargetProfile(userId: string) {
  const supabase = createClient();
  const rpcRes = await supabase.rpc("admin_get_profile", { p_user_id: userId });
  if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data[0]) {
    return rpcRes.data[0] as {
      license_plate: string | null;
      vehicle_desc: string | null;
      driver_safety_pledged: boolean;
      vehicle_doc_url?: string | null;
      student_card_url?: string | null;
    };
  }
  const { data } = await supabase
    .from("profiles")
    .select(
      "license_plate, vehicle_desc, driver_safety_pledged, vehicle_doc_url, student_card_url"
    )
    .eq("id", userId)
    .maybeSingle();
  return data;
}

export async function approveStudentRegistration(
  userId: string,
  alsoApproveVehicle = true
): Promise<ActionResult> {
  const supabase = createClient();
  const existing = await fetchAdminTargetProfile(userId);

  const updatePayload: Record<string, unknown> = {
    is_verified_student: true,
    is_permanently_banned: false,
    locked_until: null,
  };

  if (existing && existing.license_plate && existing.vehicle_desc) {
    const docs = parseVehicleDocs(existing);
    if (alsoApproveVehicle) {
      updatePayload.driver_safety_pledged = true;
      updatePayload.vehicle_doc_url = serializeVehicleDocs({
        driverLicenseUrl: docs.driverLicenseUrl,
        vehicleRegUrl: docs.vehicleRegUrl,
        cccdUrl: docs.cccdUrl,
        approvalStatus: "APPROVED",
        submittedAt: docs.submittedAt,
        reviewedAt: new Date().toISOString(),
      });
    } else {
      updatePayload.driver_safety_pledged = false;
      updatePayload.vehicle_doc_url = serializeVehicleDocs({
        driverLicenseUrl: docs.driverLicenseUrl,
        vehicleRegUrl: docs.vehicleRegUrl,
        cccdUrl: docs.cccdUrl,
        approvalStatus: "PENDING",
        submittedAt: docs.submittedAt,
      });
    }
  }

  let { error } = await supabase
    .from("profiles")
    .update(updatePayload)
    .eq("id", userId);

  if (error && /vehicle_doc_url/i.test(error.message)) {
    delete updatePayload.vehicle_doc_url;
    const retry = await supabase
      .from("profiles")
      .update(updatePayload)
      .eq("id", userId);
    error = retry.error;
  }

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: alsoApproveVehicle
      ? "Đã phê duyệt đăng ký! Tài khoản sinh viên (và hồ sơ xe nếu có) đã được kích hoạt."
      : "Đã phê duyệt tài khoản sinh viên (hồ sơ xe máy chưa được duyệt).",
  };
}

export async function approveDriverVehicle(
  userId: string
): Promise<ActionResult> {
  const supabase = createClient();
  const existing = await fetchAdminTargetProfile(userId);

  if (!existing) {
    return { ok: false, message: "Không tìm thấy hồ sơ sinh viên." };
  }

  const docs = parseVehicleDocs(existing);
  const updatedBundle = serializeVehicleDocs({
    driverLicenseUrl: docs.driverLicenseUrl,
    vehicleRegUrl: docs.vehicleRegUrl,
    cccdUrl: docs.cccdUrl,
    approvalStatus: "APPROVED",
    submittedAt: docs.submittedAt,
    reviewedAt: new Date().toISOString(),
  });

  let { error } = await supabase
    .from("profiles")
    .update({
      driver_safety_pledged: true,
      vehicle_doc_url: updatedBundle,
    })
    .eq("id", userId);

  if (error && /vehicle_doc_url/i.test(error.message)) {
    const retry = await supabase
      .from("profiles")
      .update({ driver_safety_pledged: true })
      .eq("id", userId);
    error = retry.error;
  }

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: "Đã phê duyệt hồ sơ xe máy! Sinh viên đã được mở quyền đăng chuyến.",
  };
}

export async function rejectDriverVehicle(
  userId: string,
  reason = ""
): Promise<ActionResult> {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    return { ok: false, message: "Vui lòng nhập lý do từ chối hồ sơ xe máy." };
  }

  const supabase = createClient();
  const existing = await fetchAdminTargetProfile(userId);

  if (!existing) {
    return { ok: false, message: "Không tìm thấy hồ sơ sinh viên." };
  }

  const docs = parseVehicleDocs(existing);
  const updatedBundle = serializeVehicleDocs({
    driverLicenseUrl: docs.driverLicenseUrl,
    vehicleRegUrl: docs.vehicleRegUrl,
    cccdUrl: docs.cccdUrl,
    approvalStatus: "REJECTED",
    submittedAt: docs.submittedAt,
    reviewedAt: new Date().toISOString(),
    rejectionReason: cleanReason,
  });

  let { error } = await supabase
    .from("profiles")
    .update({
      driver_safety_pledged: false,
      vehicle_doc_url: updatedBundle,
    })
    .eq("id", userId);

  if (error && /vehicle_doc_url/i.test(error.message)) {
    const retry = await supabase
      .from("profiles")
      .update({ driver_safety_pledged: false })
      .eq("id", userId);
    error = retry.error;
  }

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: `Đã từ chối hồ sơ xe máy. Lý do: ${cleanReason}`,
  };
}

export async function rejectStudentRegistration(
  userId: string,
  reason = ""
): Promise<ActionResult> {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    return { ok: false, message: "Vui lòng nhập lý do từ chối hồ sơ đăng ký." };
  }

  const supabase = createClient();
  const existing = await fetchAdminTargetProfile(userId);

  const idDocs = parseIdentityDocs(existing?.student_card_url);
  const updatedIdentity = serializeIdentityDocs({
    studentCardUrl: idDocs.studentCardUrl,
    cccdUrl: idDocs.cccdUrl,
    rejectionReason: cleanReason,
  });

  const payload: Record<string, unknown> = {
    is_verified_student: false,
    is_permanently_banned: true,
  };
  if (updatedIdentity) {
    payload.student_card_url = updatedIdentity;
  }

  let { error } = await supabase
    .from("profiles")
    .update(payload)
    .eq("id", userId);

  if (error && /student_card_url/i.test(error.message)) {
    const retry = await supabase
      .from("profiles")
      .update({
        is_verified_student: false,
        is_permanently_banned: true,
      })
      .eq("id", userId);
    error = retry.error;
  }

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: `Đã từ chối và khóa hồ sơ đăng ký. Lý do: ${cleanReason}`,
  };
}

export async function resolveIncidentReport(
  reportId: string,
  status: "APPROVED" | "RESOLVED" | "REJECTED",
  note = ""
): Promise<ActionResult> {
  const supabase = createClient();
  const resolution = `${status}${note.trim() ? `: ${note.trim()}` : ""}`;
  const { error } = await supabase
    .from("incident_reports")
    .update({ admin_resolution: resolution })
    .eq("id", reportId);

  if (error) return { ok: false, message: error.message };
  const labelMap = {
    APPROVED: "Đã duyệt đơn khiếu nại và gỡ phạt.",
    RESOLVED: "Đã xác nhận xử lý xong báo cáo sự cố.",
    REJECTED: "Đã từ chối báo cáo / khiếu nại.",
  };
  return { ok: true, message: labelMap[status] };
}

export async function resolveAppeal(
  reportId: string,
  approved: boolean,
  note = ""
): Promise<ActionResult> {
  return resolveIncidentReport(reportId, approved ? "APPROVED" : "REJECTED", note);
}

export async function banUserPermanently(
  reportId: string,
  reason = "",
  targetUserId?: string | null
): Promise<ActionResult> {
  const supabase = createClient();
  const { error } = await supabase
    .from("incident_reports")
    .update({
      admin_resolution: `BANNED${reason.trim() ? `: ${reason.trim()}` : ""}`,
    })
    .eq("id", reportId);

  if (error) return { ok: false, message: error.message };

  if (targetUserId) {
    await supabase
      .from("profiles")
      .update({ is_permanently_banned: true })
      .eq("id", targetUserId);
  }

  return {
    ok: true,
    message: "Đã ghi nhận quyết định khóa vĩnh viễn tài khoản vi phạm.",
  };
}

export async function unlockOrUnbanUser(userId: string): Promise<ActionResult> {
  const supabase = createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      is_permanently_banned: false,
      locked_until: null,
    })
    .eq("id", userId);

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: "Đã gỡ khóa và khôi phục quyền hoạt động cho tài khoản sinh viên.",
  };
}

async function validateLockPermission(userId: string): Promise<ActionResult | null> {
  const supabase = createClient();
  const [{ data: meRpc }, { data: targetRpc }] = await Promise.all([
    supabase.rpc("get_my_profile"),
    supabase.rpc("admin_get_profile", { p_user_id: userId }),
  ]);
  const me = Array.isArray(meRpc) ? (meRpc[0] as { id?: string; role?: UserRole } | undefined) : undefined;
  const target = Array.isArray(targetRpc) ? (targetRpc[0] as { role?: UserRole } | undefined) : undefined;
  if (me?.id === userId) {
    return { ok: false, message: "Bạn không thể tự khóa tài khoản của chính mình." };
  }
  if (target?.role === "ADMIN") {
    return { ok: false, message: "Không ai có quyền khóa tài khoản Quản trị viên." };
  }
  if (target?.role === "MANAGER" && me?.role !== "ADMIN") {
    return { ok: false, message: "Chỉ Quản trị viên mới có quyền khóa tài khoản Quản lý." };
  }
  return null;
}

export async function banUserDirectly(userId: string): Promise<ActionResult> {
  const denied = await validateLockPermission(userId);
  if (denied) return denied;

  const supabase = createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ is_permanently_banned: true })
    .eq("id", userId);

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: "Đã khóa vĩnh viễn tài khoản người dùng vi phạm.",
  };
}

export async function lockUserForDays(
  userId: string,
  days: number
): Promise<ActionResult> {
  const denied = await validateLockPermission(userId);
  if (denied) return denied;

  const cleanDays = Math.max(1, Math.min(365, Math.floor(days)));
  const unlockAt = new Date(Date.now() + cleanDays * 86_400_000);
  const supabase = createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      locked_until: unlockAt.toISOString(),
      is_permanently_banned: false,
    })
    .eq("id", userId);

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: `Đã tạm khóa tài khoản trong ${cleanDays} ngày (tự động mở lại lúc ${unlockAt.toLocaleString("vi-VN")}).`,
  };
}

export async function createManagedUser(input: {
  fullName: string;
  studentEmail: string;
  password?: string;
  university: string;
  dormZone: DormZone;
  gender: Gender;
  role: UserRole;
}): Promise<ActionResult> {
  const cleanEmail = input.studentEmail.trim().toLowerCase();
  const cleanName = input.fullName.trim();
  const cleanPassword = (input.password || "123456").trim();
  if (!cleanName || !cleanEmail) {
    return { ok: false, message: "Vui lòng nhập đầy đủ họ tên và Gmail." };
  }
  const supabase = createClient();
  const emailHash = await hashStudentId(cleanEmail);

  // Tạo tài khoản đầy đủ (auth.users + profiles) thông qua RPC SECURITY DEFINER
  const rpcRes = await supabase.rpc("admin_create_user", {
    p_email: cleanEmail,
    p_password: cleanPassword,
    p_full_name: cleanName,
    p_university: input.university,
    p_dorm_zone: input.dormZone,
    p_gender: input.gender,
    p_role: input.role,
    p_student_id_hash: emailHash,
  });

  if (!rpcRes.error && rpcRes.data) {
    const res = rpcRes.data as { ok?: boolean; message?: string };
    if (res.ok) {
      return {
        ok: true,
        message: `Đã thêm tài khoản ${cleanName} (${cleanEmail} / mật khẩu: ${cleanPassword}).`,
      };
    }
    return {
      ok: false,
      message: res.message || "Không thể tạo tài khoản mới.",
    };
  }

  return {
    ok: false,
    message:
      "Chưa cấu hình hàm tạo tài khoản trên Supabase. Vui lòng dán và chạy lại tệp supabase/migrations/0006_manager_role_and_ads.sql trong SQL Editor.",
  };
}

export async function updateManagedUser(
  userId: string,
  input: {
    fullName: string;
    university: string;
    dormZone: DormZone;
    gender: Gender;
    role: UserRole;
  }
): Promise<ActionResult> {
  const cleanName = input.fullName.trim();
  if (!cleanName) {
    return { ok: false, message: "Họ và tên không được để trống." };
  }
  const supabase = createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: cleanName,
      university: input.university,
      dorm_zone: input.dormZone,
      gender: input.gender,
      role: input.role,
    })
    .eq("id", userId);

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Đã cập nhật thông tin tài khoản." };
}

export async function deleteManagedUser(userId: string): Promise<ActionResult> {
  const supabase = createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: DELETED_ACCOUNT_MARKER,
      is_permanently_banned: true,
      is_verified_student: false,
      active_session_token: null,
    })
    .eq("id", userId);

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Đã xóa tài khoản người dùng khỏi hệ thống." };
}

export async function createAdvertisement(input: {
  title: string;
  content: string;
  linkUrl?: string;
  createdBy?: string;
}): Promise<ActionResult> {
  const title = input.title.trim();
  const content = input.content.trim();
  if (!title || !content) {
    return { ok: false, message: "Vui lòng nhập tiêu đề và nội dung quảng cáo." };
  }

  const supabase = createClient();
  const payload = {
    title,
    content,
    link_url: input.linkUrl?.trim() || null,
    is_active: true,
    created_by: input.createdBy || null,
  };
  const { error } = await supabase.from("advertisements").insert(payload);

  if (error) {
    // Fallback local khi chưa chạy migration 0006
    const localAds = readLocalAds();
    const newAd: Advertisement = {
      id: `ad-${Date.now()}`,
      ...payload,
      created_at: new Date().toISOString(),
    };
    writeLocalAds([newAd, ...localAds]);
    return {
      ok: true,
      message: "Đã đăng quảng cáo thành công (lưu cục bộ — chạy tệp SQL 0006 để đồng bộ lên máy chủ).",
    };
  }
  return { ok: true, message: "Đã đăng quảng cáo thành công." };
}

export async function toggleAdvertisement(
  adId: string,
  isActive: boolean
): Promise<ActionResult> {
  const supabase = createClient();
  const { error } = await supabase
    .from("advertisements")
    .update({ is_active: isActive })
    .eq("id", adId);

  if (error) {
    const updated = readLocalAds().map((ad) =>
      ad.id === adId ? { ...ad, is_active: isActive } : ad
    );
    writeLocalAds(updated);
    return {
      ok: true,
      message: isActive ? "Đã hiển thị lại quảng cáo." : "Đã tạm ẩn quảng cáo.",
    };
  }
  return {
    ok: true,
    message: isActive ? "Đã hiển thị lại quảng cáo." : "Đã tạm ẩn quảng cáo.",
  };
}

export async function deleteAdvertisement(adId: string): Promise<ActionResult> {
  const supabase = createClient();
  const { error } = await supabase.from("advertisements").delete().eq("id", adId);

  if (error) {
    writeLocalAds(readLocalAds().filter((ad) => ad.id !== adId));
    return { ok: true, message: "Đã xóa quảng cáo." };
  }
  return { ok: true, message: "Đã xóa quảng cáo." };
}
