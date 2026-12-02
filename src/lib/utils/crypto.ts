import { createHmac } from "node:crypto";

/**
 * Băm MSSV bằng HMAC-SHA256 với salt bí mật phía server
 * để chống tạo tài khoản ảo mà không lưu MSSV thô (NĐ 13/2023).
 */
export function hashStudentId(studentId: string): string {
  const normalized = studentId.trim().toUpperCase();
  if (!normalized) {
    throw new Error("MSSV không được để trống");
  }
  const salt = process.env.STUDENT_ID_HASH_SALT || "ktxgo-dev-salt-change-me";
  return createHmac("sha256", salt).update(normalized).digest("hex");
}
