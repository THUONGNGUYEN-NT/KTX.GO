"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isAllowedStudentEmail } from "@/lib/constants/domains";
import { hashStudentId } from "@/lib/utils/crypto";
import type { DormZone, Gender } from "@/types/database";

export interface ActionResult<T = null> {
  ok: boolean;
  message: string;
  data?: T;
}

/**
 * FR-01.1: Gửi mã OTP về Email sinh viên thuộc hệ thống ĐHQG-HCM (.edu.vn whitelist).
 */
export async function sendStudentOtp(email: string): Promise<ActionResult> {
  const cleanEmail = email.trim().toLowerCase();

  if (!isAllowedStudentEmail(cleanEmail)) {
    return {
      ok: false,
      message:
        "Vui lòng sử dụng Email sinh viên thuộc hệ thống ĐHQG-HCM (VD: @hcmut.edu.vn, @gm.uit.edu.vn, @st.uel.edu.vn, @hcmus.edu.vn, @hcmiu.edu.vn, @hcmussh.edu.vn...).",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: cleanEmail,
    options: {
      shouldCreateUser: true,
    },
  });

  if (error) {
    return { ok: false, message: error.message };
  }

  return {
    ok: true,
    message: "Đã gửi mã OTP 6 số tới Email sinh viên của bạn.",
  };
}

/**
 * FR-01.1: Xác thực mã OTP 6 số gửi qua Email .edu.vn.
 */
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

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: cleanEmail,
    token: cleanToken,
    type: "email",
  });

  if (error || !data.user) {
    return { ok: false, message: error?.message || "Mã OTP không hợp lệ hoặc đã hết hạn." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", data.user.id)
    .maybeSingle();

  revalidatePath("/");
  return {
    ok: true,
    message: "Xác thực thành công!",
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

/**
 * FR-01.2 & FR-01.3: Hoàn tất Onboarding, lưu tos_accepted_at và băm student_id_hash.
 */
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

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return { ok: false, message: "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại." };
  }

  if (!isAllowedStudentEmail(user.email)) {
    return { ok: false, message: "Email tài khoản không thuộc ĐHQG-HCM." };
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
        message: "Chủ xe bắt buộc tích cam kết có GPLX (A/A1), Giấy đăng ký xe và Bảo hiểm TNDS còn hiệu lực.",
      };
    }
  }

  let studentIdHash: string;
  try {
    studentIdHash = hashStudentId(input.studentId);
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }

  // Kiểm tra xem MSSV này có bị khóa vĩnh viễn ở tài khoản khác không
  const { data: bannedByStudentId } = await supabase
    .from("profiles")
    .select("id, is_permanently_banned")
    .eq("student_id_hash", studentIdHash)
    .neq("id", user.id)
    .maybeSingle();

  if (bannedByStudentId?.is_permanently_banned) {
    return {
      ok: false,
      message: "MSSV này đã bị khóa vĩnh viễn trên hệ thống KTXGo.",
    };
  }

  if (bannedByStudentId) {
    return {
      ok: false,
      message: "MSSV này đã được liên kết với một tài khoản khác.",
    };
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

  if (error) {
    return { ok: false, message: error.message };
  }

  revalidatePath("/");
  return { ok: true, message: "Tạo hồ sơ sinh viên thành công!" };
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

  const supabase = await createClient();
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

  revalidatePath("/");
  return {
    ok: true,
    message: "Đăng nhập thành công!",
    data: { needsOnboarding: !profile },
  };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/");
  redirect("/");
}
