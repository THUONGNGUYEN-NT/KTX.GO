import type { Profile } from "@/types/database";

export interface LockCheckResult {
  isLocked: boolean;
  reason?: string;
  lockedUntil?: string | null;
}

/**
 * Kiểm tra trạng thái khóa tài khoản (khóa vĩnh viễn hoặc tạm khóa theo số ngày).
 * Trong thời gian bị tạm khóa, tài khoản không thể đăng nhập; khi hết hạn sẽ tự động mở lại.
 */
export function checkAccountLock(
  profile: Pick<Profile, "is_permanently_banned" | "locked_until">
): LockCheckResult {
  if (profile.is_permanently_banned) {
    return {
      isLocked: true,
      reason:
        "Tài khoản này đã bị khóa vĩnh viễn do vi phạm quy chế sử dụng KTXGo.",
      lockedUntil: null,
    };
  }

  if (profile.locked_until) {
    const unlockAt = new Date(profile.locked_until);
    if (!Number.isNaN(unlockAt.getTime()) && unlockAt.getTime() > Date.now()) {
      return {
        isLocked: true,
        reason: `Tài khoản đang bị tạm khóa đến ${unlockAt.toLocaleString("vi-VN")}. Hệ thống sẽ tự động mở lại sau thời gian này.`,
        lockedUntil: profile.locked_until,
      };
    }
  }

  return { isLocked: false };
}
