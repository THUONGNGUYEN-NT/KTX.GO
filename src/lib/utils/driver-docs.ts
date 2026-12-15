import type { Profile } from "@/types/database";

export type DriverApprovalStatus = "NONE" | "PENDING" | "APPROVED" | "REJECTED";

export interface IdentityDocsBundle {
  v: 2;
  studentCardUrl: string | null;
  cccdUrl: string | null;
  rejectionReason?: string | null;
}

export interface VehicleDocsBundle {
  v: 2;
  driverLicenseUrl: string | null;
  vehicleRegUrl: string | null;
  cccdUrl: string | null;
  vehicleType?: string | null;
  vehicleColor?: string | null;
  vehicleRegNumber?: string | null;
  driverLicenseNumber?: string | null;
  approvalStatus: "PENDING" | "APPROVED" | "REJECTED";
  submittedAt?: string;
  reviewedAt?: string;
  rejectionReason?: string | null;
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
  rejectionReason?: string | null;
}): string | null {
  const s = input.studentCardUrl || null;
  const c = input.cccdUrl || null;
  const r = input.rejectionReason?.trim() || null;
  if (!s && !c && !r) return null;
  const payload: IdentityDocsBundle = {
    v: 2,
    studentCardUrl: s,
    cccdUrl: c,
    ...(r ? { rejectionReason: r } : {}),
  };
  return JSON.stringify(payload);
}

export function parseIdentityDocs(raw?: string | null): {
  studentCardUrl: string | null;
  cccdUrl: string | null;
  rejectionReason: string | null;
} {
  if (!raw) return { studentCardUrl: null, cccdUrl: null, rejectionReason: null };
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<IdentityDocsBundle>;
      return {
        studentCardUrl: parsed.studentCardUrl || null,
        cccdUrl: parsed.cccdUrl || null,
        rejectionReason: parsed.rejectionReason || null,
      };
    } catch {
      return { studentCardUrl: null, cccdUrl: null, rejectionReason: null };
    }
  }
  return { studentCardUrl: trimmed, cccdUrl: null, rejectionReason: null };
}

export function serializeVehicleDocs(input: {
  driverLicenseUrl: string | null;
  vehicleRegUrl: string | null;
  cccdUrl: string | null;
  vehicleType?: string | null;
  vehicleColor?: string | null;
  vehicleRegNumber?: string | null;
  driverLicenseNumber?: string | null;
  approvalStatus: "PENDING" | "APPROVED" | "REJECTED";
  submittedAt?: string;
  reviewedAt?: string;
  rejectionReason?: string | null;
}): string {
  const reason = input.rejectionReason?.trim() || null;
  const payload: VehicleDocsBundle = {
    v: 2,
    driverLicenseUrl: input.driverLicenseUrl,
    vehicleRegUrl: input.vehicleRegUrl,
    cccdUrl: input.cccdUrl,
    ...(input.vehicleType?.trim() ? { vehicleType: input.vehicleType.trim() } : {}),
    ...(input.vehicleColor?.trim() ? { vehicleColor: input.vehicleColor.trim() } : {}),
    ...(input.vehicleRegNumber?.trim()
      ? { vehicleRegNumber: input.vehicleRegNumber.trim().toUpperCase() }
      : {}),
    ...(input.driverLicenseNumber?.trim()
      ? { driverLicenseNumber: input.driverLicenseNumber.trim().toUpperCase() }
      : {}),
    approvalStatus: input.approvalStatus,
    submittedAt: input.submittedAt,
    reviewedAt: input.reviewedAt,
    ...(reason ? { rejectionReason: reason } : {}),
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
    | "vehicle_type"
    | "vehicle_color"
    | "vehicle_reg_number"
    | "driver_license_number"
  >
): {
  driverLicenseUrl: string | null;
  vehicleRegUrl: string | null;
  cccdUrl: string | null;
  vehicleType: string | null;
  vehicleColor: string | null;
  vehicleRegNumber: string | null;
  driverLicenseNumber: string | null;
  approvalStatus: DriverApprovalStatus;
  submittedAt?: string;
  rejectionReason: string | null;
} {
  const identity = parseIdentityDocs(profile.student_card_url);
  const raw = profile.vehicle_doc_url?.trim() || "";

  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as Partial<VehicleDocsBundle>;
      const hasVehicle = Boolean(
        profile.license_plate &&
          (profile.vehicle_desc || profile.vehicle_type || parsed.vehicleType)
      );
      return {
        driverLicenseUrl: parsed.driverLicenseUrl || null,
        vehicleRegUrl: parsed.vehicleRegUrl || null,
        cccdUrl: parsed.cccdUrl || identity.cccdUrl || null,
        vehicleType: profile.vehicle_type || parsed.vehicleType || null,
        vehicleColor: profile.vehicle_color || parsed.vehicleColor || null,
        vehicleRegNumber: profile.vehicle_reg_number || parsed.vehicleRegNumber || null,
        driverLicenseNumber: profile.driver_license_number || parsed.driverLicenseNumber || null,
        approvalStatus: hasVehicle ? "APPROVED" : "NONE",
        submittedAt: parsed.submittedAt,
        rejectionReason: null,
      };
    } catch {
      // fall through
    }
  }

  if (profile.license_plate && (profile.vehicle_desc || profile.vehicle_type)) {
    return {
      driverLicenseUrl: raw || null,
      vehicleRegUrl: null,
      cccdUrl: identity.cccdUrl,
      vehicleType: profile.vehicle_type || null,
      vehicleColor: profile.vehicle_color || null,
      vehicleRegNumber: profile.vehicle_reg_number || null,
      driverLicenseNumber: profile.driver_license_number || null,
      approvalStatus: "APPROVED",
      rejectionReason: null,
    };
  }

  return {
    driverLicenseUrl: null,
    vehicleRegUrl: null,
    cccdUrl: identity.cccdUrl,
    vehicleType: profile.vehicle_type || null,
    vehicleColor: profile.vehicle_color || null,
    vehicleRegNumber: profile.vehicle_reg_number || null,
    driverLicenseNumber: profile.driver_license_number || null,
    approvalStatus: "NONE",
    rejectionReason: null,
  };
}

export function getDriverPostingGate(
  profile: Pick<
    Profile,
    | "license_plate"
    | "vehicle_desc"
    | "vehicle_type"
    | "vehicle_color"
    | "vehicle_reg_number"
    | "driver_license_number"
    | "driver_safety_pledged"
    | "vehicle_doc_url"
    | "student_card_url"
  >
): {
  allowed: boolean;
  status: DriverApprovalStatus;
  reason?: string;
  rejectionReason?: string | null;
} {
  const hasVehicle = Boolean(
    profile.license_plate?.trim() &&
      (profile.vehicle_desc?.trim() || profile.vehicle_type?.trim()) &&
      (profile.driver_safety_pledged || Boolean(profile.vehicle_doc_url))
  );

  if (hasVehicle) {
    return { allowed: true, status: "APPROVED", rejectionReason: null };
  }

  return {
    allowed: false,
    status: "NONE",
    rejectionReason: null,
    reason:
      "Bạn cần khai báo và lưu thông tin xe máy (Loại xe, Màu sắc, Biển số xe, Số GCN đăng ký xe, Số GPLX) trong mục Cá nhân → Xe của tôi để đăng chuyến.",
  };
}
