import type { Profile } from "@/types/database";

export interface LockCheckResult {
  isLocked: boolean;
  reason?: string;
  lockedUntil?: string | null;
}

/**
 * Kiểm tra trạng thái khóa tài khoản (khóa vĩnh viễn hoặc tạm khóa ghép/đăng chuyến).
 * Lưu ý: Người bị khóa vẫn được đăng nhập để gửi khiếu nại bất khả kháng trong 2h,
 * nhưng bị chặn tạo chuyến mới hoặc ghép chuyến mới.
 */
export function checkAccountLock(
  profile: Pick<Profile, "is_permanently_banned" | "locked_until">
): LockCheckResult {
  if (profile.is_permanently_banned) {
    return {
      isLocked: true,
      reason:
        "Tài khoản Email .edu.vn & MSSV này đã bị khóa vĩnh viễn do tái phạm quy chế No-Show hoặc vi phạm nghiêm trọng.",
      lockedUntil: null,
    };
  }

  if (profile.locked_until) {
    const unlockAt = new Date(profile.locked_until);
    if (!Number.isNaN(unlockAt.getTime()) && unlockAt.getTime() > Date.now()) {
      return {
        isLocked: true,
        reason: `Tài khoản đang bị tạm khóa quyền đăng/ghép chuyến đến ${unlockAt.toLocaleString("vi-VN")}.`,
        lockedUntil: profile.locked_until,
      };
    }
  }

  return { isLocked: false };
}
