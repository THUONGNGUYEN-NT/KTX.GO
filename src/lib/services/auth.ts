import { createClient } from "@/lib/supabase/client";
import { isAllowedStudentEmail } from "@/lib/constants/domains";
import { hashStudentId } from "@/lib/utils/crypto";
import type { DormZone, Gender } from "@/types/database";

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
        "Vui lòng sử dụng Email sinh viên thuộc hệ thống ĐHQG-HCM (VD: @hcmut.edu.vn, @gm.uit.edu.vn, @st.uel.edu.vn, @hcmus.edu.vn, @hcmiu.edu.vn, @hcmussh.edu.vn...).",
    };
  }

  const supabase = createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: cleanEmail,
    options: { shouldCreateUser: true },
  });

  if (error) return { ok: false, message: error.message };
  return {
    ok: true,
    message: "Đã gửi mã OTP 6 số tới Email sinh viên của bạn.",
  };
}

export async function verifyStudentOtp(
  email: string,
  token: string
): Promise<ActionResult<{ needsOnboarding: boolean }>> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanToken = token.trim();

  if (!isAllowedStudentEmail(cleanEmail)) {
    return { ok: false, message: "Email không thuộc danh sách tên miền ĐHQG-HCM." };
  }
  if (!cleanToken) {
    return { ok: false, message: "Vui lòng nhập mã OTP." };
  }

  const supabase = createClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: cleanEmail,
    token: cleanToken,
    type: "email",
  });

  if (error || !data.user) {
    return {
      ok: false,
      message: error?.message || "Mã OTP không hợp lệ hoặc đã hết hạn.",
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", data.user.id)
    .maybeSingle();

  return {
    ok: true,
    message: "Xác thực thành công!",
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
      message: "Vui lòng dùng Email thuộc hệ thống ĐHQG-HCM (.edu.vn).",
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
      message: error?.message || "Email hoặc mật khẩu không đúng.",
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", data.user.id)
    .maybeSingle();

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

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return { ok: false, message: "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại." };
  }

  if (input.isDriver) {
    if (!input.licensePlate?.trim() || !input.vehicleDesc?.trim()) {
      return {
        ok: false,
        message: "Chủ xe bắt buộc khai báo biển số xe thật và dòng xe/màu xe.",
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

  const { error } = await supabase.from("profiles").upsert(
    {
      id: user.id,
      full_name: input.fullName.trim(),
      student_email: user.email.toLowerCase(),
      student_id_hash: studentIdHash,
      university: input.university.trim(),
      dorm_zone: input.dormZone,
      gender: input.gender,
      is_verified_student: true,
      license_plate: input.isDriver ? input.licensePlate!.trim().toUpperCase() : null,
      vehicle_desc: input.isDriver ? input.vehicleDesc!.trim() : null,
      driver_safety_pledged: input.isDriver ? Boolean(input.driverSafetyPledged) : false,
      tos_accepted_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Tạo hồ sơ sinh viên thành công!" };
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
}): Promise<ActionResult> {
  if (!input.licensePlate.trim() || !input.vehicleDesc.trim()) {
    return { ok: false, message: "Vui lòng nhập đầy đủ biển số xe và dòng xe/màu xe." };
  }
  if (!input.driverSafetyPledged) {
    return {
      ok: false,
      message: "Bạn bắt buộc tích cam kết có GPLX hợp lệ và Bảo hiểm TNDS còn hiệu lực.",
    };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Vui lòng đăng nhập lại." };

  const { error } = await supabase
    .from("profiles")
    .update({
      license_plate: input.licensePlate.trim().toUpperCase(),
      vehicle_desc: input.vehicleDesc.trim(),
      driver_safety_pledged: true,
    })
    .eq("id", user.id);

  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Đã cập nhật thông tin xe & cam kết an toàn!" };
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

  const supabase = createClient();
  const { error } = await supabase.auth.updateUser({ password: newPass });
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Đã cập nhật mật khẩu mới thành công!" };
}

export async function signOut() {
  const supabase = createClient();
  await supabase.auth.signOut();
}
