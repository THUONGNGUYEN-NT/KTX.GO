/**
 * Băm MSSV bằng Web Crypto SHA-256 phía trình duyệt
 * để chống tạo tài khoản ảo mà không lưu MSSV thô.
 */
export async function hashStudentId(studentId: string): Promise<string> {
  const normalized = studentId.trim().toUpperCase();
  if (!normalized) {
    throw new Error("MSSV không được để trống");
  }
  const data = new TextEncoder().encode(`ktxgo-vnu:${normalized}`);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
