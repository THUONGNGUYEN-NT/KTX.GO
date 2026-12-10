import type { Profile } from "@/types/database";

export type DriverApprovalStatus = "NONE" | "PENDING" | "APPROVED" | "REJECTED";

export interface IdentityDocsBundle {
  v: 2;
  studentCardUrl: string | null;
  cccdUrl: string | null;
}

export interface VehicleDocsBundle {
  v: 2;
  driverLicenseUrl: string | null;
  vehicleRegUrl: string | null;
  cccdUrl: string | null;
  approvalStatus: "PENDING" | "APPROVED" | "REJECTED";
  submittedAt?: string;
  reviewedAt?: string;
}

export const DELETED_ACCOUNT_MARKER = "[Tài khoản đã xóa]";

export function isDeletedProfile(
  profile: Pick<Profile, "full_name"> | null | undefined
): boolean {
  return Boolean(profile && profile.full_name === DELETED_ACCOUNT_MARKER);
}

export function serializeIdentityDocs(input: {
  studentCardUrl?: string | null;
  cccdUrl?: string | null;
}): string | null {
  const s = input.studentCardUrl || null;
  const c = input.cccdUrl || null;
  if (!s && !c) return null;
  const payload: IdentityDocsBundle = {
    v: 2,
    studentCardUrl: s,
    cccdUrl: c,
  };
  return JSON.stringify(payload);
}

export function parseIdentityDocs(raw?: string | null): {
  studentCardUrl: string | null;
  cccdUrl: string | null;
} {
  if (!raw) return { studentCardUrl: null, cccdUrl: null };
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<IdentityDocsBundle>;
      return {
        studentCardUrl: parsed.studentCardUrl || null,
        cccdUrl: parsed.cccdUrl || null,
      };
    } catch {
      return { studentCardUrl: null, cccdUrl: null };
    }
  }
  return { studentCardUrl: trimmed, cccdUrl: null };
}

export function serializeVehicleDocs(input: {
  driverLicenseUrl: string | null;
  vehicleRegUrl: string | null;
  cccdUrl: string | null;
  approvalStatus: "PENDING" | "APPROVED" | "REJECTED";
  submittedAt?: string;
  reviewedAt?: string;
}): string {
  const payload: VehicleDocsBundle = {
    v: 2,
    driverLicenseUrl: input.driverLicenseUrl,
    vehicleRegUrl: input.vehicleRegUrl,
    cccdUrl: input.cccdUrl,
    approvalStatus: input.approvalStatus,
    submittedAt: input.submittedAt,
    reviewedAt: input.reviewedAt,
  };
  return JSON.stringify(payload);
}

export function parseVehicleDocs(
  profile: Pick<
    Profile,
    | "license_plate"
    | "vehicle_desc"
    | "driver_safety_pledged"
    | "vehicle_doc_url"
    | "student_card_url"
  >
): {
  driverLicenseUrl: string | null;
  vehicleRegUrl: string | null;
  cccdUrl: string | null;
  approvalStatus: DriverApprovalStatus;
  submittedAt?: string;
} {
  const identity = parseIdentityDocs(profile.student_card_url);
  const raw = profile.vehicle_doc_url?.trim() || "";

  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as Partial<VehicleDocsBundle>;
      const status: DriverApprovalStatus =
        parsed.approvalStatus === "APPROVED" && profile.driver_safety_pledged
          ? "APPROVED"
          : parsed.approvalStatus === "REJECTED"
            ? "REJECTED"
            : "PENDING";
      return {
        driverLicenseUrl: parsed.driverLicenseUrl || null,
        vehicleRegUrl: parsed.vehicleRegUrl || null,
        cccdUrl: parsed.cccdUrl || identity.cccdUrl || null,
        approvalStatus: status,
        submittedAt: parsed.submittedAt,
      };
    } catch {
      // fall through
    }
  }

  if (profile.license_plate && profile.vehicle_desc) {
    return {
      driverLicenseUrl: raw || null,
      vehicleRegUrl: null,
      cccdUrl: identity.cccdUrl,
      approvalStatus: profile.driver_safety_pledged ? "APPROVED" : "PENDING",
    };
  }

  return {
    driverLicenseUrl: null,
    vehicleRegUrl: null,
    cccdUrl: identity.cccdUrl,
    approvalStatus: "NONE",
  };
}

export function getDriverPostingGate(
  profile: Pick<
    Profile,
    | "license_plate"
    | "vehicle_desc"
    | "driver_safety_pledged"
    | "vehicle_doc_url"
    | "student_card_url"
  >
): { allowed: boolean; status: DriverApprovalStatus; reason?: string } {
  const docs = parseVehicleDocs(profile);

  if (
    docs.approvalStatus === "APPROVED" &&
    profile.license_plate &&
    profile.vehicle_desc &&
    profile.driver_safety_pledged
  ) {
    return { allowed: true, status: "APPROVED" };
  }

  if (docs.approvalStatus === "PENDING") {
    return {
      allowed: false,
      status: "PENDING",
      reason:
        "Hồ sơ đăng ký xe máy (Giấy phép lái xe, Cà vẹt xe, CCCD) của bạn đang chờ Cán bộ quản lý (Admin) phê duyệt. Sau khi được duyệt bạn sẽ được mở quyền đăng chuyến.",
    };
  }

  if (docs.approvalStatus === "REJECTED") {
    return {
      allowed: false,
      status: "REJECTED",
      reason:
        "Hồ sơ đăng ký xe máy chưa được phê duyệt. Vui lòng vào mục Cá nhân kiểm tra và nộp lại ảnh Giấy phép lái xe, Cà vẹt xe và CCCD rõ nét để gửi duyệt lại.",
    };
  }

  return {
    allowed: false,
    status: "NONE",
    reason:
      "Bạn cần khai báo Biển số xe, Mô tả xe và nộp đủ ảnh Giấy phép lái xe, Cà vẹt xe, CCCD trong mục Cá nhân (được Admin phê duyệt) để đăng chuyến.",
  };
}
