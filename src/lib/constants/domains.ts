export const ALLOWED_VNUHCM_DOMAINS = [
  // 1. Khối ĐHQG-HCM
  "hcmut.edu.vn",
  "hcmus.edu.vn",
  "student.hcmus.edu.vn",
  "hcmussh.edu.vn",
  "uel.edu.vn",
  "st.uel.edu.vn",
  "hcmiu.edu.vn",
  "student.hcmiu.edu.vn",
  "uit.edu.vn",
  "gm.uit.edu.vn",
  "uhsvnu.edu.vn",
  "medvnu.edu.vn",
  "ptnk.edu.vn",
  "vnuhcm.edu.vn",

  // 2. Khối các trường Đại học & Phân hiệu liên kết
  "hcmuaf.edu.vn",
  "st.hcmuaf.edu.vn",
  "hutech.edu.vn",
  "st.hutech.edu.vn",
  "hcmute.edu.vn",
  "student.hcmute.edu.vn",
  "uah.edu.vn",
  "nttu.edu.vn",
  "hub.edu.vn",
  "st.hub.edu.vn",
  "buh.edu.vn",
  "st.buh.edu.vn",
  "ou.edu.vn",
  "uef.edu.vn",
  "hcmulaw.edu.vn",
  "email.hcmulaw.edu.vn",
  "ush.edu.vn",
  "fpt.edu.vn",

  // 3. Khối các trường Cao đẳng liên kết
  "ispace.edu.vn",
  "tdc.edu.vn",
  "mail.tdc.edu.vn",
  "caothang.edu.vn",
  "cofer.edu.vn",
  "hitu.edu.vn",
] as const;

export function isAllowedStudentEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const parts = normalized.split("@");
  if (parts.length !== 2 || !parts[0] || /\s/.test(normalized)) return false;
  const domain = parts[1];
  // Chỉ chấp nhận email có đuôi .edu sau @ (VD: .edu, .edu.vn, .edu.au...)
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.edu(\.[a-z]{2,})?$/.test(domain);
}

export const KTX_CENTER_UNIT = "Trung tâm Quản lý Ký túc xá và Khu đô thị ĐHQG-HCM";

export const UNIVERSITIES = [
  // 0. Đơn vị quản lý KTX
  KTX_CENTER_UNIT,

  // 1. Khối ĐHQG-HCM
  "ĐH Bách Khoa (HCMUT)",
  "ĐH Khoa học Tự nhiên (HCMUS)",
  "ĐH KHXH & Nhân văn (USSH)",
  "ĐH Kinh tế - Luật (UEL)",
  "ĐH Quốc tế (IU)",
  "ĐH Công nghệ Thông tin (UIT)",
  "ĐH Khoa học Sức khỏe (UHS)",
  "Trường Phổ thông Năng khiếu (PTNK)",

  // 2. Khối các trường Đại học & Phân hiệu liên kết
  "ĐH Nông Lâm TP.HCM (NLU)",
  "ĐH Công nghệ TP.HCM (HUTECH)",
  "ĐH Công nghệ Kỹ thuật TP.HCM (SPKT)",
  "ĐH Kiến trúc TP.HCM (UAH)",
  "ĐH Nguyễn Tất Thành (NTTU)",
  "ĐH Ngân hàng TP.HCM (HUB)",
  "ĐH Mở TP.HCM (OU)",
  "ĐH Kinh tế - Tài chính TP.HCM (UEF)",
  "ĐH Luật TP.HCM (HCMULAW)",
  "ĐH Thể dục thể thao TP.HCM (USH)",
  "Phân hiệu ĐH FPT tại TP.HCM (FPTU)",

  // 3. Khối các trường Cao đẳng liên kết
  "CĐ An ninh mạng iSPACE",
  "CĐ Công nghệ Thủ Đức (TDC)",
  "CĐ Kỹ thuật Cao Thắng",
  "CĐ Kinh tế Đối ngoại (COFER)",
  "CĐ Công thương TP.HCM (HITU)",
] as const;

export const QUICK_SHIFT_TIMES = [
  "06:45",
  "09:00",
  "11:30",
  "12:30",
  "14:45",
  "17:00",
] as const;
