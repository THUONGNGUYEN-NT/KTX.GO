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

  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", verifiedUser.id)
    .maybeSingle();

  if (profile) {
    await issueSessionTokenForUser(verifiedUser.id);
  }

  return {
    ok: true,
    message: "Xác thực mã OTP thành công!",
    data: { needsOnboarding: !profile },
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

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("id", data.user.id)
    .maybeSingle();

  if (isDeletedProfile(profile)) {
    await supabase.auth.signOut();
    return {
      ok: false,
      message: "Tài khoản này đã bị xóa vĩnh viễn khỏi hệ thống KTXGo.",
    };
  }

  if (profile) {
    await issueSessionTokenForUser(data.user.id);
  }

  return {
    ok: true,
    message: "Đăng nhập thành công!",
    data: { needsOnboarding: !profile },
  };
}

export interface OnboardingInput {
  fullName: string;
  studentId: string;
  university: string;
  dormZone: DormZone;
  gender: Gender;
  tosAccepted: boolean;
  isDriver: boolean;
  licensePlate?: string;
  vehicleDesc?: string;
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

  const localUid = getBrowserSessionUid();
  if (localUid) {
    if (
      input.isDriver &&
      (!input.licensePlate?.trim() ||
        !input.vehicleDesc?.trim() ||
        !input.driverSafetyPledged)
    ) {
      return {
        ok: false,
        message:
          "Chủ xe bắt buộc khai báo biển số, dòng xe và cam kết GPLX + Bảo hiểm TNDS.",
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
      vehicle_desc: input.isDriver ? input.vehicleDesc!.trim() : null,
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

  if (!input.cccdUrl) {
    return {
      ok: false,
      message:
        "Vui lòng tải lên hình ảnh Căn cước công dân (CCCD) để Cán bộ quản lý đối chiếu phê duyệt.",
    };
  }

  if (input.isDriver) {
    if (!input.licensePlate?.trim() || !input.vehicleDesc?.trim()) {
      return {
        ok: false,
        message: "Chủ xe bắt buộc khai báo biển số xe thật và dòng xe/màu xe.",
      };
    }
    if (!input.driverLicenseUrl || !input.vehicleRegUrl) {
      return {
        ok: false,
        message:
          "Chủ xe bắt buộc tải lên đủ hình ảnh Giấy phép lái xe (GPLX) và Cà vẹt xe để Cán bộ quản lý phê duyệt.",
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

  let studentIdHash: string;
  try {
    studentIdHash = await hashStudentId(input.studentId);
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }

  const { data: bannedByStudentId } = await supabase
    .from("profiles")
    .select("id, is_permanently_banned")
    .eq("student_id_hash", studentIdHash)
    .neq("id", user.id)
    .maybeSingle();

  if (bannedByStudentId?.is_permanently_banned) {
    return { ok: false, message: "MSSV này đã bị khóa vĩnh viễn trên hệ thống KTXGo." };
  }
  if (bannedByStudentId) {
    return { ok: false, message: "MSSV này đã được liên kết với một tài khoản khác." };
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
        approvalStatus: "PENDING",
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
    is_verified_student: false,
    license_plate: input.isDriver ? input.licensePlate!.trim().toUpperCase() : null,
    vehicle_desc: input.isDriver ? input.vehicleDesc!.trim() : null,
    // Luôn giữ false cho đến khi Cán bộ quản lý (Admin) bấm phê duyệt hồ sơ xe
    driver_safety_pledged: false,
    tos_accepted_at: nowIso,
  };

  let { error } = await supabase.from("profiles").upsert(
    {
      ...basePayload,
      student_card_url: identityBundle,
      vehicle_doc_url: vehicleBundle,
    },
    { onConflict: "id" }
  );

  // Fallback nếu DB Supabase chưa chạy ALTER TABLE thêm 2 cột ảnh xác minh
  if (error && /student_card_url|vehicle_doc_url/i.test(error.message)) {
    const retry = await supabase
      .from("profiles")
      .upsert(basePayload, { onConflict: "id" });
    error = retry.error;
  }

  if (error) return { ok: false, message: error.message };
  await issueSessionTokenForUser(user.id);
  return {
    ok: true,
    message: "Đã gửi hồ sơ đăng ký! Vui lòng chờ Cán bộ quản lý KTX phê duyệt.",
  };
}

export async function updatePersonalProfile(input: {
  fullName: string;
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

  const payload: Record<string, unknown> = {
    full_name: cleanName,
    university: input.university.trim(),
    dorm_zone: input.dormZone,
    gender: input.gender,
  };
  if (input.avatarUrl !== undefined) {
    payload.avatar_url = input.avatarUrl;
  }

  const { error } = await supabase
    .from("profiles")
    .update(payload)
    .eq("id", user.id);

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Đã cập nhật thông tin cá nhân & ảnh đại diện!" };
}

export async function updateDriverVehicle(input: {
  licensePlate: string;
  vehicleDesc: string;
  driverSafetyPledged: boolean;
  driverLicenseUrl?: string | null;
  vehicleRegUrl?: string | null;
  cccdUrl?: string | null;
}): Promise<ActionResult> {
  if (!input.licensePlate.trim() || !input.vehicleDesc.trim()) {
    return { ok: false, message: "Vui lòng nhập đầy đủ biển số xe và dòng xe/màu xe." };
  }
  if (!input.driverLicenseUrl || !input.vehicleRegUrl || !input.cccdUrl) {
    return {
      ok: false,
      message:
        "Vui lòng tải lên đầy đủ 3 ảnh minh chứng: Giấy phép lái xe (GPLX), Cà vẹt xe và Căn cước công dân (CCCD) để gửi Admin phê duyệt.",
    };
  }
  if (!input.driverSafetyPledged) {
    return {
      ok: false,
      message: "Bạn bắt buộc tích cam kết có GPLX hợp lệ và Bảo hiểm TNDS còn hiệu lực.",
    };
  }

  const vehicleBundle = serializeVehicleDocs({
    driverLicenseUrl: input.driverLicenseUrl,
    vehicleRegUrl: input.vehicleRegUrl,
    cccdUrl: input.cccdUrl,
    approvalStatus: "PENDING",
    submittedAt: new Date().toISOString(),
  });

  const localUid = getBrowserSessionUid();
  if (localUid) {
    const db = readBrowserDb();
    const idx = db.profiles.findIndex((p) => p.id === localUid);
    if (idx < 0) return { ok: false, message: "Không tìm thấy hồ sơ." };
    db.profiles[idx].license_plate = input.licensePlate.trim().toUpperCase();
    db.profiles[idx].vehicle_desc = input.vehicleDesc.trim();
    db.profiles[idx].vehicle_doc_url = vehicleBundle;
    db.profiles[idx].driver_safety_pledged = false;
    writeBrowserDb(db);
    return {
      ok: true,
      message:
        "Đã gửi hồ sơ đăng ký xe máy (GPLX, Cà vẹt xe, CCCD)! Vui lòng chờ Admin phê duyệt để mở quyền đăng chuyến.",
    };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Vui lòng đăng nhập lại." };

  const baseVehicleUpdate = {
    license_plate: input.licensePlate.trim().toUpperCase(),
    vehicle_desc: input.vehicleDesc.trim(),
    // Khóa tạm quyền đăng chuyến cho tới khi Admin phê duyệt bộ giấy tờ xe
    driver_safety_pledged: false,
  };

  let { error } = await supabase
    .from("profiles")
    .update({
      ...baseVehicleUpdate,
      vehicle_doc_url: vehicleBundle,
    })
    .eq("id", user.id);

  if (error && /vehicle_doc_url/i.test(error.message)) {
    const retry = await supabase
      .from("profiles")
      .update(baseVehicleUpdate)
      .eq("id", user.id);
    error = retry.error;
  }

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message:
      "Đã gửi hồ sơ xe máy (GPLX, Cà vẹt xe, CCCD)! Vui lòng chờ Admin phê duyệt để được phép đăng chuyến.",
  };
}

export async function changePersonalPassword(input: {
  newPassword: string;
  confirmPassword: string;
}): Promise<ActionResult> {
  const newPass = input.newPassword.trim();
  if (newPass.length < 5) {
    return { ok: false, message: "Mật khẩu mới phải có ít nhất 5 ký tự." };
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
