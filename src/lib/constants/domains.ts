export const ALLOWED_VNUHCM_DOMAINS = [
  "hcmut.edu.vn",
  "gm.uit.edu.vn",
  "uit.edu.vn",
  "st.uel.edu.vn",
  "uel.edu.vn",
  "hcmus.edu.vn",
  "student.hcmus.edu.vn",
  "hcmiu.edu.vn",
  "student.hcmiu.edu.vn",
  "hcmussh.edu.vn",
  "uhsvnu.edu.vn",
  "medvnu.edu.vn",
  "vnuhcm.edu.vn",
] as const;

export function isAllowedStudentEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const parts = normalized.split("@");
  if (parts.length !== 2 || !parts[0]) return false;
  const domain = parts[1];
  return ALLOWED_VNUHCM_DOMAINS.some(
    (allowed) => domain === allowed || domain.endsWith(`.${allowed}`)
  );
}

export const UNIVERSITIES = [
  "ĐH Bách Khoa (HCMUT)",
  "ĐH Khoa học Tự nhiên (HCMUS)",
  "ĐH Công nghệ Thông tin (UIT)",
  "ĐH KHXH & Nhân văn (USSH)",
  "ĐH Quốc tế (IU)",
  "ĐH Kinh tế - Luật (UEL)",
  "ĐH Khoa học Sức khỏe (UHS)",
  "Đơn vị khác thuộc ĐHQG-HCM",
] as const;

export const QUICK_SHIFT_TIMES = [
  "06:45",
  "09:00",
  "11:30",
  "12:30",
  "14:45",
  "17:00",
] as const;
