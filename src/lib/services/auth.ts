import { createClient } from "@/lib/supabase/client";
import { isAllowedStudentEmail } from "@/lib/constants/domains";
import { hashStudentId } from "@/lib/utils/crypto";
import {
  DELETED_ACCOUNT_MARKER,
  isDeletedProfile,
  serializeIdentityDocs,
  serializeVehicleDocs,
} from "@/lib/utils/driver-docs";
import {
  getBrowserSessionUid,
  newBrowserUuid,
  readBrowserDb,
  setBrowserSessionUid,
  writeBrowserDb,
} from "@/lib/local-browser-db";
import type { DormZone, Gender, Profile } from "@/types/database";

export interface ActionResult<T = null> {
  ok: boolean;
  message: string;
  data?: T;
}

export async function sendStudentOtp(email: string): Promise<ActionResult> {
  const cleanEmail = email.trim().toLowerCase();
  if (!isAllowedStudentEmail(cleanEmail)) {
    return {
      ok: false,
      message:
        "Chỉ chấp nhận email có đuôi .edu sau @ (VD: @gm.uit.edu.vn, @hcmut.edu.vn, @...edu).",
    };
  }

  const supabase = createClient();
  const { data, error } = await supabase.functions.invoke("email-otp", {
    body: { action: "send", email: cleanEmail },
  });

  if (error) {
    return {
      ok: false,
      message: error.message || "Không thể kết nối dịch vụ gửi OTP.",
    };
  }
  if (!data?.ok) {
    return {
      ok: false,
      message: data?.message || "Không thể gửi mã OTP.",
    };
  }
  return {
    ok: true,
    message:
      data.message ||
      "Đã gửi mã OTP 6 số tới Email .edu của bạn (hiệu lực 5 phút).",
  };
}

const SESSION_TOKEN_KEY = "ktxgo_active_session_token";

export function getLocalSessionToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(SESSION_TOKEN_KEY);
}

export function clearLocalSessionToken() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_TOKEN_KEY);
}

export async function fetchMyFullProfile(): Promise<Profile | null> {
  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    return db.profiles.find((p) => p.id === localUid) ?? null;
  }
  const supabase = createClient();
  const rpcRes = await supabase.rpc("get_my_profile");
  if (!rpcRes.error && Array.isArray(rpcRes.data)) {
    return (rpcRes.data[0] as Profile | undefined) ?? null;
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  return (data as Profile | null) ?? null;
}

export async function issueSessionTokenForUser(userId: string): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const token =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  window.localStorage.setItem(SESSION_TOKEN_KEY, token);
  const supabase = createClient();
  await supabase
    .from("profiles")
    .update({ active_session_token: token })
    .eq("id", userId);
  return token;
}

export async function verifyStudentOtp(
  email: string,
  token: string
): Promise<ActionResult<{ needsOnboarding: boolean }>> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanToken = token.replace(/\s+/g, "").trim();

  if (!isAllowedStudentEmail(cleanEmail)) {
    return { ok: false, message: "Chỉ chấp nhận email có đuôi .edu sau @." };
  }
  if (!/^\d{6,8}$/.test(cleanToken)) {
    return { ok: false, message: "Vui lòng nhập đúng mã OTP gồm 6 chữ số trong Email." };
  }

  const supabase = createClient();
  const { data: fnData, error: fnErr } = await supabase.functions.invoke(
    "email-otp",
    {
      body: { action: "verify", email: cleanEmail, otp: cleanToken },
    }
  );

  if (fnErr || !fnData?.ok || !fnData?.tokenHash) {
    return {
      ok: false,
      message:
        fnErr?.message ||
        fnData?.message ||
        "Mã OTP không hợp lệ hoặc đã hết hạn.",
    };
  }

  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: fnData.tokenHash,
    type: "magiclink",
  });

  if (error || !data.user) {
    return {
      ok: false,
      message: error?.message || "Mã OTP không hợp lệ hoặc đã hết hạn.",
    };
  }

  const verifiedUser = data.user;

  setBrowserSessionUid(null);

  const profile = await fetchMyFullProfile();

  if (profile) {
    await issueSessionTokenForUser(verifiedUser.id);
  }

  const isPrivileged =
    profile?.role === "MANAGER" ||
    profile?.role === "ADMIN" ||
    verifiedUser.user_metadata?.role === "MANAGER" ||
    verifiedUser.user_metadata?.role === "ADMIN";

  return {
    ok: true,
    message: "",
    data: { needsOnboarding: isPrivileged ? false : !profile },
  };
}

export async function signInWithPassword(
  email: string,
  password: string
): Promise<ActionResult<{ needsOnboarding: boolean }>> {
  const cleanEmail = email.trim().toLowerCase();
  if (!isAllowedStudentEmail(cleanEmail)) {
    return {
      ok: false,
      message: "Chỉ chấp nhận email có đuôi .edu sau @.",
    };
  }

  const supabase = createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error || !data.user) {
    return {
      ok: false,
      message:
        error?.message ||
        "Email hoặc mật khẩu không đúng (tài khoản mẫu dùng mật khẩu 123456). Vui lòng kiểm tra lại để đồng bộ dữ liệu trên Supabase Cloud.",
    };
  }

  setBrowserSessionUid(null);

  const profile = await fetchMyFullProfile();

  if (isDeletedProfile(profile)) {
    await supabase.auth.signOut();
    return {
      ok: false,
      message: "Tài khoản này đã bị xóa vĩnh viễn khỏi hệ thống KTXGo.",
    };
  }

  if (profile?.is_permanently_banned) {
    await supabase.auth.signOut();
    return {
      ok: false,
      message:
        "Tài khoản của bạn đã bị khóa vĩnh viễn. Vui lòng liên hệ bộ phận quản lý KTX.",
    };
  }

  if (profile?.locked_until) {
    const unlockAt = new Date(profile.locked_until);
    if (!Number.isNaN(unlockAt.getTime()) && unlockAt.getTime() > Date.now()) {
      await supabase.auth.signOut();
      return {
        ok: false,
        message: `Tài khoản đang bị tạm khóa đến ${unlockAt.toLocaleString("vi-VN")}. Hệ thống sẽ tự động mở lại sau thời gian này.`,
      };
    }
    // Hết thời gian tạm khóa -> tự động mở lại tài khoản
    await supabase
      .from("profiles")
      .update({ locked_until: null })
      .eq("id", data.user.id);
  }

  if (profile) {
    await issueSessionTokenForUser(data.user.id);
  }

  const isPrivileged =
    profile?.role === "MANAGER" ||
    profile?.role === "ADMIN" ||
    data.user.user_metadata?.role === "MANAGER" ||
    data.user.user_metadata?.role === "ADMIN";

  return {
    ok: true,
    message: "",
    data: { needsOnboarding: isPrivileged ? false : !profile },
  };
}

export async function resetPasswordWithOtp(
  email: string,
  otp: string,
  newPassword: string
): Promise<ActionResult> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanPass = newPassword.trim();
  if (!isAllowedStudentEmail(cleanEmail)) {
    return { ok: false, message: "Chỉ chấp nhận email có đuôi .edu sau @." };
  }
  if (cleanPass.length < 6) {
    return { ok: false, message: "Mật khẩu mới phải có ít nhất 6 ký tự." };
  }

  const verifyRes = await verifyStudentOtp(cleanEmail, otp);
  if (!verifyRes.ok) {
    return { ok: false, message: verifyRes.message };
  }

  const supabase = createClient();
  const { error } = await supabase.auth.updateUser({ password: cleanPass });
  if (error) {
    return { ok: false, message: error.message };
  }

  await supabase.auth.signOut();
  clearLocalSessionToken();

  return {
    ok: true,
    message: "Đã đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới.",
  };
}

export interface KtxSyncedUserInfo {
  email: string;
  fullName: string;
  phone: string;
  studentId: string;
  university: string;
  dormZone: DormZone;
}

export async function getKtxSyncedUserInfo(): Promise<KtxSyncedUserInfo> {
  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const prof = db.profiles.find((p) => p.id === localUid);
    if (prof) {
      return {
        email: prof.student_email || "",
        fullName: prof.full_name || "",
        phone: prof.phone || "",
        studentId: "",
        university: prof.university || "",
        dormZone: prof.dorm_zone || "KHU_B",
      };
    }
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      email: "",
      fullName: "",
      phone: "",
      studentId: "",
      university: "",
      dormZone: "KHU_B",
    };
  }

  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const prof = await fetchMyFullProfile();

  const p = prof as Partial<Profile> | null;
  const email = (p?.student_email || user.email || "").trim().toLowerCase();
  const fullName = String(p?.full_name || meta.full_name || meta.name || "").trim();
  const phone = String(
    p?.phone || meta.phone || meta.phone_number || user.phone || ""
  ).trim();
  const studentId = String(meta.student_id || meta.mssv || "").trim();
  const university = String(p?.university || meta.university || "").trim();
  const dormRaw = String(p?.dorm_zone || meta.dorm_zone || "KHU_B").toUpperCase();
  const dormZone: DormZone = dormRaw === "KHU_A" ? "KHU_A" : "KHU_B";

  return { email, fullName, phone, studentId, university, dormZone };
}

export interface OnboardingInput {
  fullName: string;
  phone?: string;
  studentId: string;
  university: string;
  dormZone: DormZone;
  gender: Gender;
  tosAccepted: boolean;
  isDriver: boolean;
  licensePlate?: string;
  vehicleDesc?: string;
  vehicleType?: string;
  vehicleColor?: string;
  vehicleRegNumber?: string;
  driverLicenseNumber?: string;
  driverSafetyPledged?: boolean;
  password?: string;
  studentCardUrl?: string | null;
  cccdUrl?: string | null;
  driverLicenseUrl?: string | null;
  vehicleRegUrl?: string | null;
  vehicleDocUrl?: string | null;
}

export async function completeOnboarding(
  input: OnboardingInput
): Promise<ActionResult> {
  if (!input.tosAccepted) {
    return {
      ok: false,
      message:
        "Bạn phải đọc và đồng ý với Quy chế hoạt động & Tuyên bố miễn trừ trách nhiệm của Trung tâm Quản lý KTX.",
    };
  }

  const cleanPhone = input.phone?.trim() || "";
  const vType = input.vehicleType?.trim() || "";
  const vColor = input.vehicleColor?.trim() || "";
  const effectiveVehicleDesc =
    input.vehicleDesc?.trim() || [vType, vColor].filter(Boolean).join(" ").trim();
  const vRegNo = input.vehicleRegNumber?.trim().toUpperCase() || "";
  const gplxNo = input.driverLicenseNumber?.trim().toUpperCase() || "";

  const localUid = getBrowserSessionUid();
  if (localUid) {
    if (
      input.isDriver &&
      (!input.licensePlate?.trim() ||
        !effectiveVehicleDesc ||
        !vRegNo ||
        !gplxNo ||
        !input.driverSafetyPledged)
    ) {
      return {
        ok: false,
        message:
          "Chủ xe bắt buộc khai báo loại xe, màu sắc, biển số xe, số giấy chứng nhận đăng ký xe, số giấy phép lái xe và cam kết an toàn.",
      };
    }
    const db = readBrowserDb();
    const email =
      Object.keys(db.passwords).find(
        (e) => !db.profiles.some((p) => p.student_email.toLowerCase() === e)
      ) || `${input.studentId.trim().toLowerCase()}@vnuhcm.edu.vn`;

    const newProf: Profile = {
      id: localUid,
      full_name: input.fullName.trim(),
      phone: cleanPhone || null,
      student_email: email,
      student_id_hash: await hashStudentId(input.studentId),
      university: input.university.trim(),
      dorm_zone: input.dormZone,
      gender: input.gender,
      role: "USER",
      is_verified_student: true,
      avatar_url: null,
      student_card_url: input.studentCardUrl || null,
      vehicle_doc_url: input.isDriver ? input.vehicleDocUrl || null : null,
      license_plate: input.isDriver ? input.licensePlate!.trim().toUpperCase() : null,
      vehicle_desc: input.isDriver ? effectiveVehicleDesc : null,
      vehicle_type: input.isDriver ? vType || null : null,
      vehicle_color: input.isDriver ? vColor || null : null,
      vehicle_reg_number: input.isDriver ? vRegNo || null : null,
      driver_license_number: input.isDriver ? gplxNo || null : null,
      driver_safety_pledged: input.isDriver ? Boolean(input.driverSafetyPledged) : false,
      tos_accepted_at: new Date().toISOString(),
      trust_score: 5.0,
      rating_avg: 5.0,
      rating_count: 0,
      yellow_cancel_count_month: 0,
      no_show_count: 0,
      locked_until: null,
      is_permanently_banned: false,
      created_at: new Date().toISOString(),
    };
    db.profiles.push(newProf);
    writeBrowserDb(db);
    return { ok: true, message: "Tạo hồ sơ sinh viên thành công!" };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return { ok: false, message: "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại." };
  }

  if (input.isDriver) {
    if (!input.licensePlate?.trim() || !vType || !vColor || !vRegNo || !gplxNo) {
      return {
        ok: false,
        message:
          "Chủ xe bắt buộc khai báo đầy đủ: Loại xe, Màu sắc, Biển số xe, Số giấy chứng nhận đăng ký xe và Số giấy phép lái xe.",
      };
    }
    if (!input.driverSafetyPledged) {
      return {
        ok: false,
        message:
          "Chủ xe bắt buộc tích cam kết có GPLX (A/A1), Giấy đăng ký xe và Bảo hiểm TNDS còn hiệu lực.",
      };
    }
  }

  let clientSha: string;
  try {
    clientSha = await hashStudentId(input.studentId);
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }

  // S5: Ưu tiên băm HMAC với khóa bí mật ở server qua RPC prepare_student_id_hmac
  let studentIdHash = clientSha;
  const hmacRes = await supabase.rpc("prepare_student_id_hmac", {
    p_client_sha256: clientSha,
  });

  if (!hmacRes.error && hmacRes.data) {
    const payload = hmacRes.data as { status?: string; hash?: string };
    if (payload.status === "BANNED") {
      return { ok: false, message: "MSSV này đã bị khóa vĩnh viễn trên hệ thống KTXGo." };
    }
    if (payload.status === "TAKEN") {
      return { ok: false, message: "MSSV này đã được liên kết với một tài khoản khác." };
    }
    if (payload.hash) {
      studentIdHash = payload.hash;
    }
  } else {
    const rpcMissing =
      hmacRes.error &&
      (/42883|Could not find the function|does not exist/i.test(hmacRes.error.message) ||
        hmacRes.error.code === "PGRST202");
    if (hmacRes.error && !rpcMissing) {
      return { ok: false, message: hmacRes.error.message };
    }
    const { data: bannedByStudentId } = await supabase
      .from("profiles")
      .select("id, is_permanently_banned")
      .eq("student_id_hash", clientSha)
      .neq("id", user.id)
      .maybeSingle();

    if (bannedByStudentId?.is_permanently_banned) {
      return { ok: false, message: "MSSV này đã bị khóa vĩnh viễn trên hệ thống KTXGo." };
    }
    if (bannedByStudentId) {
      return { ok: false, message: "MSSV này đã được liên kết với một tài khoản khác." };
    }
  }

  if (input.password && input.password.trim().length > 0) {
    if (input.password.trim().length < 6) {
      return {
        ok: false,
        message: "Mật khẩu đăng ký phải có ít nhất 6 ký tự.",
      };
    }
    const { error: passErr } = await supabase.auth.updateUser({
      password: input.password.trim(),
    });
    if (passErr) {
      return { ok: false, message: passErr.message };
    }
  }

  const nowIso = new Date().toISOString();
  const identityBundle = serializeIdentityDocs({
    studentCardUrl: input.studentCardUrl || null,
    cccdUrl: input.cccdUrl || null,
  });
  const vehicleBundle = input.isDriver
    ? serializeVehicleDocs({
        driverLicenseUrl: input.driverLicenseUrl || input.vehicleDocUrl || null,
        vehicleRegUrl: input.vehicleRegUrl || null,
        cccdUrl: input.cccdUrl || null,
        vehicleType: vType || null,
        vehicleColor: vColor || null,
        vehicleRegNumber: vRegNo || null,
        driverLicenseNumber: gplxNo || null,
        approvalStatus: "APPROVED",
        submittedAt: nowIso,
      })
    : null;

  const basePayload = {
    id: user.id,
    full_name: input.fullName.trim(),
    student_email: user.email.toLowerCase(),
    student_id_hash: studentIdHash,
    university: input.university.trim(),
    dorm_zone: input.dormZone,
    gender: input.gender,
    is_verified_student: true,
    license_plate: input.isDriver ? input.licensePlate!.trim().toUpperCase() : null,
    vehicle_desc: input.isDriver ? effectiveVehicleDesc : null,
    driver_safety_pledged: input.isDriver ? Boolean(input.driverSafetyPledged) : false,
    tos_accepted_at: nowIso,
  };

  const existingProfile = await fetchMyFullProfile();

  const writeProfileRow = async (payload: Record<string, unknown>) => {
    if (existingProfile) {
      const updatePayload = { ...payload };
      delete updatePayload.id;
      delete updatePayload.student_email;
      delete updatePayload.student_id_hash;
      return supabase.from("profiles").update(updatePayload).eq("id", user.id);
    }
    return supabase.from("profiles").insert(payload);
  };

  let { error } = await writeProfileRow({
    ...basePayload,
    phone: cleanPhone || null,
    vehicle_type: input.isDriver ? vType || null : null,
    vehicle_color: input.isDriver ? vColor || null : null,
    vehicle_reg_number: input.isDriver ? vRegNo || null : null,
    driver_license_number: input.isDriver ? gplxNo || null : null,
    student_card_url: identityBundle,
    vehicle_doc_url: vehicleBundle,
  });

  // Fallback nếu DB Supabase chưa chạy ALTER TABLE thêm các cột mới
  if (
    error &&
    /student_card_url|vehicle_doc_url|phone|vehicle_type|vehicle_color|vehicle_reg_number|driver_license_number/i.test(
      error.message
    )
  ) {
    const retry = await writeProfileRow({
      ...basePayload,
      student_card_url: identityBundle,
      vehicle_doc_url: vehicleBundle,
    });
    error = retry.error;
    if (error && /student_card_url|vehicle_doc_url/i.test(error.message)) {
      const retryBase = await writeProfileRow(basePayload);
      error = retryBase.error;
    }
  }

  if (error) return { ok: false, message: error.message };
  await issueSessionTokenForUser(user.id);
  return {
    ok: true,
    message: "Đã lưu hồ sơ sinh viên thành công!",
  };
}

export async function updatePersonalProfile(input: {
  fullName: string;
  phone?: string;
  university: string;
  dormZone: DormZone;
  gender: Gender;
  avatarUrl?: string | null;
}): Promise<ActionResult> {
  const cleanName = input.fullName.trim();
  if (!cleanName) {
    return { ok: false, message: "Họ và tên không được để trống." };
  }

  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const idx = db.profiles.findIndex((p) => p.id === localUid);
    if (idx < 0) return { ok: false, message: "Không tìm thấy hồ sơ." };
    db.profiles[idx].full_name = cleanName;
    if (input.phone !== undefined) {
      db.profiles[idx].phone = input.phone.trim() || null;
    }
    db.profiles[idx].university = input.university.trim();
    db.profiles[idx].dorm_zone = input.dormZone;
    db.profiles[idx].gender = input.gender;
    if (input.avatarUrl !== undefined) {
      db.profiles[idx].avatar_url = input.avatarUrl;
    }
    writeBrowserDb(db);
    return { ok: true, message: "Đã cập nhật thông tin cá nhân & ảnh đại diện!" };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Vui lòng đăng nhập lại." };

  const basePayload: Record<string, unknown> = {
    full_name: cleanName,
    university: input.university.trim(),
    dorm_zone: input.dormZone,
    gender: input.gender,
  };
  if (input.avatarUrl !== undefined) {
    basePayload.avatar_url = input.avatarUrl;
  }
  const fullPayload = {
    ...basePayload,
    ...(input.phone !== undefined ? { phone: input.phone.trim() || null } : {}),
  };

  let { error } = await supabase
    .from("profiles")
    .update(fullPayload)
    .eq("id", user.id);

  if (error && /phone/i.test(error.message)) {
    const retry = await supabase
      .from("profiles")
      .update(basePayload)
      .eq("id", user.id);
    error = retry.error;
  }

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Đã cập nhật thông tin cá nhân & ảnh đại diện!" };
}

export async function updateDriverVehicle(input: {
  licensePlate: string;
  vehicleDesc: string;
  vehicleType?: string;
  vehicleColor?: string;
  vehicleRegNumber?: string;
  driverLicenseNumber?: string;
  driverSafetyPledged: boolean;
  driverLicenseUrl?: string | null;
  vehicleRegUrl?: string | null;
  cccdUrl?: string | null;
}): Promise<ActionResult> {
  const vType = input.vehicleType?.trim() || "";
  const vColor = input.vehicleColor?.trim() || "";
  const effectiveDesc =
    input.vehicleDesc.trim() || [vType, vColor].filter(Boolean).join(" ").trim();
  const vRegNo = input.vehicleRegNumber?.trim().toUpperCase() || "";
  const gplxNo = input.driverLicenseNumber?.trim().toUpperCase() || "";

  if (!input.licensePlate.trim() || !effectiveDesc) {
    return { ok: false, message: "Vui lòng nhập đầy đủ biển số xe và loại xe/màu sắc." };
  }
  if (!input.driverSafetyPledged) {
    return {
      ok: false,
      message: "Bạn bắt buộc tích cam kết có GPLX hợp lệ và Bảo hiểm TNDS còn hiệu lực.",
    };
  }

  const vehicleBundle = serializeVehicleDocs({
    driverLicenseUrl: input.driverLicenseUrl || null,
    vehicleRegUrl: input.vehicleRegUrl || null,
    cccdUrl: input.cccdUrl || null,
    vehicleType: vType || null,
    vehicleColor: vColor || null,
    vehicleRegNumber: vRegNo || null,
    driverLicenseNumber: gplxNo || null,
    approvalStatus: "APPROVED",
    submittedAt: new Date().toISOString(),
  });

  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const idx = db.profiles.findIndex((p) => p.id === localUid);
    if (idx < 0) return { ok: false, message: "Không tìm thấy hồ sơ." };
    db.profiles[idx].license_plate = input.licensePlate.trim().toUpperCase();
    db.profiles[idx].vehicle_desc = effectiveDesc;
    db.profiles[idx].vehicle_type = vType || null;
    db.profiles[idx].vehicle_color = vColor || null;
    db.profiles[idx].vehicle_reg_number = vRegNo || null;
    db.profiles[idx].driver_license_number = gplxNo || null;
    db.profiles[idx].vehicle_doc_url = vehicleBundle;
    db.profiles[idx].driver_safety_pledged = true;
    writeBrowserDb(db);
    return {
      ok: true,
      message: "Đã lưu thông tin xe máy thành công!",
    };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Vui lòng đăng nhập lại." };

  const baseVehicleUpdate = {
    license_plate: input.licensePlate.trim().toUpperCase(),
    vehicle_desc: effectiveDesc,
    driver_safety_pledged: true,
  };

  let { error } = await supabase
    .from("profiles")
    .update({
      ...baseVehicleUpdate,
      vehicle_type: vType || null,
      vehicle_color: vColor || null,
      vehicle_reg_number: vRegNo || null,
      driver_license_number: gplxNo || null,
      vehicle_doc_url: vehicleBundle,
    })
    .eq("id", user.id);

  if (
    error &&
    /vehicle_doc_url|vehicle_type|vehicle_color|vehicle_reg_number|driver_license_number/i.test(
      error.message
    )
  ) {
    const retry = await supabase
      .from("profiles")
      .update({
        ...baseVehicleUpdate,
        vehicle_doc_url: vehicleBundle,
      })
      .eq("id", user.id);
    error = retry.error;
    if (error && /vehicle_doc_url/i.test(error.message)) {
      const retryBase = await supabase
        .from("profiles")
        .update(baseVehicleUpdate)
        .eq("id", user.id);
      error = retryBase.error;
    }
  }

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: "Đã lưu thông tin xe máy thành công!",
  };
}

export async function changePersonalPassword(input: {
  newPassword: string;
  confirmPassword: string;
}): Promise<ActionResult> {
  const newPass = input.newPassword.trim();
  if (newPass.length < 6) {
    return { ok: false, message: "Mật khẩu mới phải có ít nhất 6 ký tự." };
  }
  if (newPass !== input.confirmPassword.trim()) {
    return { ok: false, message: "Xác nhận mật khẩu mới không khớp." };
  }

  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const prof = db.profiles.find((p) => p.id === localUid);
    if (!prof) return { ok: false, message: "Không tìm thấy hồ sơ." };
    db.passwords[prof.student_email.toLowerCase()] = newPass;
    writeBrowserDb(db);
    return { ok: true, message: "Đã cập nhật mật khẩu mới thành công!" };
  }

  const supabase = createClient();
  const { error } = await supabase.auth.updateUser({ password: newPass });
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Đã cập nhật mật khẩu mới thành công!" };
}

export async function deleteMyAccount(): Promise<ActionResult> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, message: "Phiên đăng nhập không hợp lệ." };
  }

  // 1. Hủy toàn bộ tin đăng chuyến đang mở của tài khoản
  await supabase
    .from("rides")
    .update({ status: "CANCELLED" })
    .eq("driver_id", user.id)
    .eq("status", "OPEN");

  // 2. Thử gọi RPC xóa hoàn toàn tài khoản khỏi auth.users (nếu đã cài hàm SQL)
  const rpcRes = await supabase.rpc("delete_own_account");

  if (rpcRes.error) {
    // 3. Thử xóa trực tiếp dòng hồ sơ trên public.profiles
    const delRes = await supabase.from("profiles").delete().eq("id", user.id);

    // 4. Kiểm tra lại nếu RLS chưa bật quyền DELETE thì xóa trắng thông tin & vô hiệu hóa vĩnh viễn
    const { data: stillExists } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();

    if (delRes.error || stillExists) {
      const baseWipe = {
        full_name: DELETED_ACCOUNT_MARKER,
        avatar_url: null,
        license_plate: null,
        vehicle_desc: null,
        driver_safety_pledged: false,
        is_verified_student: false,
        is_permanently_banned: true,
      };
      const wipeRes = await supabase
        .from("profiles")
        .update({
          ...baseWipe,
          student_card_url: null,
          vehicle_doc_url: null,
        })
        .eq("id", user.id);

      if (wipeRes.error && /student_card_url|vehicle_doc_url/i.test(wipeRes.error.message)) {
        const retryWipe = await supabase
          .from("profiles")
          .update(baseWipe)
          .eq("id", user.id);
        if (retryWipe.error) {
          return { ok: false, message: retryWipe.error.message };
        }
      } else if (wipeRes.error) {
        return { ok: false, message: wipeRes.error.message };
      }
    }
  }

  setBrowserSessionUid(null);
  clearLocalSessionToken();
  await supabase.auth.signOut();

  return {
    ok: true,
    message: "Tài khoản và toàn bộ dữ liệu hồ sơ của bạn đã được xóa vĩnh viễn.",
  };
}

export async function signOut() {
  setBrowserSessionUid(null);
  clearLocalSessionToken();
  const supabase = createClient();
  await supabase.auth.signOut();
}
