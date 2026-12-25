import { HOTSPOTS_SEED } from "@/lib/constants/hotspots";
import type { Hotspot } from "@/types/database";

const SLANG_AND_ABBR_MAP: Record<string, string> = {
  ko: "khong",
  k: "khong",
  kh: "khong",
  kg: "khong",
  khg: "khong",
  hk: "khong",
  hok: "khong",
  hem: "khong",
  khom: "khong",
  khum: "khong",
  k0: "khong",
  ko0: "khong",
  khon: "khong",
  dc: "duoc",
  dduoc: "duoc",
  duocc: "duoc",
  dck: "duoc khong",
  dk: "dang ky",
  dky: "dang ky",
  dki: "dang ky",
  bn: "bao nhieu",
  bnh: "bao nhieu",
  bnhiu: "bao nhieu",
  ntn: "nhu the nao",
  tnao: "the nao",
  sv: "sinh vien",
  ktx: "ky tuc xa",
  ktxa: "ky tuc xa khu a",
  ktxb: "ky tuc xa khu b",
  dh: "dai hoc",
  gplx: "giay phep lai xe",
  bh: "bao hiem",
  tnds: "trach nhiem dan su",
  sdt: "so dien thoai",
  msv: "ma so sinh vien",
  mssv: "ma so sinh vien",
  ad: "admin",
  kb: "khu b",
  khub: "khu b",
  ka: "khu a",
  khua: "khu a",
  bk: "bach khoa",
  hcmut: "bach khoa",
  uit: "cong nghe thong tin uit",
  cntt: "cong nghe thong tin uit",
  ussh: "nhan van ussh",
  nv: "nhan van",
  khxh: "nhan van ussh",
  khxhnv: "nhan van ussh",
  hcmus: "khoa hoc tu nhien",
  khtn: "khoa hoc tu nhien",
  iu: "quoc te iu",
  hcmiu: "quoc te iu",
  uel: "kinh te luat uel",
  ktl: "kinh te luat uel",
  uhs: "khoa hoc suc khoe uhs",
  khsk: "khoa hoc suc khoe uhs",
  gdqp: "giao duc quoc phong quan su",
  nvh: "nha van hoa",
  nvhsv: "nha van hoa",
  tvtt: "thu vien trung tam",
  iec: "khoi nghiep iec",
  gpss: "gps",
  chekc: "check",
  chueyn: "chuyen",
  chuyeen: "chuyen",
  xhuyen: "chuyen",
  chuyens: "chuyen",
  chuyenf: "chuyen",
  chyen: "chuyen",
  huyy: "huy",
  cos: "co",
  coh: "cho",
  dangs: "dang",
  ddang: "dang",
  ddi: "di",
  dif: "di",
  dis: "di",
  dii: "di",
  ddeen: "den",
  dens: "den",
  denf: "den",
  tuwf: "tu",
  tuf: "tu",
  tus: "tu",
  naof: "nao",
  nafo: "nao",
  naos: "nao",
  muoosn: "muon",
  muons: "muon",
  muonf: "muon",
  timf: "tim",
  tims: "tim",
  chieuf: "chieu",
  chieeuf: "chieu",
  chieus: "chieu",
  sangf: "sang",
  sangs: "sang",
  tois: "toi",
  toif: "toi",
  mays: "may",
  giowf: "gio",
  giof: "gio",
  veef: "ve",
  vef: "ve",
  ves: "ve",
  bjo: "bay gio",
  hnay: "hom nay",
  hqua: "hom qua",
  vs: "voi",
  cx: "cung",
  cg: "cung",
  chx: "chua",
  lun: "luon",
  mik: "minh",
  mk: "minh",
  j: "gi",
  z: "vay",
  zay: "vay",
  nhiu: "nhieu",
  trc: "truoc",
  nhma: "nhung",
  nhg: "nhung",
  nx: "nua",
  qc: "quy che",
  qd: "quy dinh",
  tt: "thong tin",
  rep: "tra loi",
  tl: "tra loi",
  trl: "tra loi",
  ib: "nhan tin",
  mn: "moi nguoi",
  mng: "moi nguoi",
  ng: "nguoi",
  ngta: "nguoi ta",
  tks: "cam on",
  thanks: "cam on",
  ty: "cam on",
  noshow: "no show",
  cunggioi: "cung gioi",
};

const PRESERVE_TOKENS = new Set([
  "gps",
  "sos",
  "uit",
  "ussh",
  "uhs",
  "hcmus",
  "hcmut",
  "hcmiu",
  "uel",
  "iec",
  "admin",
  "free",
  "pass",
  "ok",
  "hi",
  "hello",
  "hey",
  "bus",
  "km",
  "gplx",
  "tnds",
  "cccd",
  "mssv",
  "msv",
  "ktx",
  "kb",
  "ka",
  "bk",
  "iu",
  "nv",
  "0d",
]);

const CORE_VIET_WORDS = new Set([
  "co",
  "khong",
  "duoc",
  "di",
  "den",
  "toi",
  "qua",
  "ve",
  "tu",
  "o",
  "cho",
  "chuyen",
  "xe",
  "tim",
  "muon",
  "can",
  "dang",
  "nao",
  "may",
  "gio",
  "chieu",
  "sang",
  "trua",
  "hom",
  "nay",
  "mai",
  "gui",
  "huy",
  "phat",
  "diem",
  "tien",
  "xang",
  "truong",
  "khu",
  "cong",
  "nhan",
  "van",
  "bach",
  "khoa",
  "nghe",
  "thong",
  "tin",
  "kinh",
  "te",
  "luat",
  "quoc",
  "phong",
  "thu",
  "vien",
  "nha",
  "hoa",
  "sinh",
  "bao",
  "nhieu",
  "xa",
  "cay",
  "met",
  "phut",
  "ghep",
  "nguoi",
  "ban",
  "minh",
  "check",
  "xep",
  "lop",
  "hong",
  "khoa",
  "mat",
  "khau",
  "ngay",
  "tuan",
  "thang",
  "mien",
  "phi",
  "chi",
  "non",
  "mu",
  "gioi",
  "tinh",
]);

function normalizeTelexToken(tok: string): string {
  if (!tok || tok.length < 2 || PRESERVE_TOKENS.has(tok) || SLANG_AND_ABBR_MAP[tok]) {
    return tok;
  }

  // Collapse Telex doubled vowels / dd
  const deTelex = tok
    .replace(/^dd/, "d")
    .replace(/aa/g, "a")
    .replace(/ee/g, "e")
    .replace(/oo/g, "o")
    .replace(/uw/g, "u")
    .replace(/ow/g, "o")
    .replace(/aw/g, "a");

  if (SLANG_AND_ABBR_MAP[deTelex]) return SLANG_AND_ABBR_MAP[deTelex];
  if (CORE_VIET_WORDS.has(deTelex)) return deTelex;

  // Try stripping a stray Telex tone key (s, f, r, x, j) at end or before final consonant
  if (/^[a-z]+$/.test(deTelex) && deTelex.length >= 3) {
    const last = deTelex[deTelex.length - 1];
    if ("sfrxj".includes(last)) {
      const stem = deTelex.slice(0, -1);
      if (CORE_VIET_WORDS.has(stem)) return stem;
      if (SLANG_AND_ABBR_MAP[stem]) return SLANG_AND_ABBR_MAP[stem];
    }
    for (let i = 1; i < deTelex.length - 1; i += 1) {
      if ("sfrxj".includes(deTelex[i])) {
        const stem = deTelex.slice(0, i) + deTelex.slice(i + 1);
        if (CORE_VIET_WORDS.has(stem)) return stem;
      }
    }
  }

  return deTelex;
}

/**
 * Chuẩn hóa chuỗi tiếng Việt: bỏ dấu, chuyển chữ thường, mở rộng từ viết tắt/teencode/lỗi gõ Telex phổ biến.
 */
export function normalizeVietnamese(input: string): string {
  // Tiền xử lý các từ có dấu đặc trưng vùng miền/teencode trước khi bỏ dấu
  const preAccent = input
    .toLowerCase()
    .replace(/\bhơm\b/g, "khong")
    .replace(/\bhông\b/g, "khong")
    .replace(/\bhổng\b/g, "khong")
    .replace(/\bđc\b/g, "duoc")
    .replace(/\bđk\b/g, "dang ky");

  const noAccent = preAccent
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");

  const cleaned = noAccent
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\bna o\b/g, "nao")
    .replace(/\bkhon g\b/g, "khong")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";

  const tokens = cleaned.split(" ");
  return tokens
    .map((tok, idx) => {
      const collapsed = tok.replace(/(.)\1{2,}/g, "$1");
      if (collapsed === "0") {
        const nextTok = tokens[idx + 1] || "";
        // Giữ "0" khi mang nghĩa số tiền ("0 dong", "0 d", "0 vnd"), ngược lại hiểu là "không"
        if (!/^(dong|d|vnd)$/.test(nextTok)) {
          return "khong";
        }
        return collapsed;
      }
      if (SLANG_AND_ABBR_MAP[collapsed]) {
        return SLANG_AND_ABBR_MAP[collapsed];
      }
      const telexFixed = normalizeTelexToken(collapsed);
      return SLANG_AND_ABBR_MAP[telexFixed] || telexFixed;
    })
    .join(" ");
}

/**
 * Khoảng cách chỉnh sửa Levenshtein để chịu lỗi chính tả tiếng Việt.
 */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        curr[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

function fuzzyPhraseScore(normalizedQuery: string, phrase: string): number {
  const normPhrase = normalizeVietnamese(phrase);
  if (!normPhrase) return 0;
  if (normalizedQuery.includes(normPhrase)) return 1.0;

  const qTokens = normalizedQuery.split(" ").filter(Boolean);
  const pTokens = normPhrase.split(" ").filter(Boolean);
  if (pTokens.length === 0 || qTokens.length === 0) return 0;

  if (pTokens.length === 1) {
    const pt = pTokens[0];
    if (qTokens.some((qt) => qt === pt)) return 1.0;
    if (pt.length >= 4) {
      const maxEdits = pt.length >= 7 ? 2 : 1;
      if (qTokens.some((qt) => qt.length >= 3 && levenshtein(qt, pt) <= maxEdits)) {
        return 0.8;
      }
    }
    return 0;
  }

  // Khớp theo cửa sổ trượt giữ thứ tự từ để tránh ghép nhầm các từ đứng xa nhau (VD: "đến ... không" != "không đến")
  const windowSize = pTokens.length + 1;
  let bestScore = 0;
  for (let start = 0; start < qTokens.length; start += 1) {
    const window = qTokens.slice(start, start + windowSize);
    let cursor = 0;
    let matched = 0;
    for (const pt of pTokens) {
      let foundIdx = -1;
      let scoreGain = 0;
      for (let k = cursor; k < window.length; k += 1) {
        const qt = window[k];
        if (qt === pt) {
          foundIdx = k;
          scoreGain = 1;
          break;
        }
        if (pt.length >= 4) {
          const maxEdits = pt.length >= 7 ? 2 : 1;
          if (qt.length >= 3 && levenshtein(qt, pt) <= maxEdits) {
            foundIdx = k;
            scoreGain = 0.8;
            break;
          }
        }
      }
      if (foundIdx !== -1) {
        matched += scoreGain;
        cursor = foundIdx + 1;
      }
    }
    const score = matched / pTokens.length;
    if (score > bestScore) bestScore = score;
  }
  return bestScore;
}

export interface KnowledgeEntry {
  id: string;
  keywords: string[];
  answer: string;
}

export const KTXGO_KNOWLEDGE_BASE: KnowledgeEntry[] = [
  {
    id: "cancel_3_tiers",
    keywords: [
      "huy chuyen",
      "phat huy",
      "moc xanh",
      "moc vang",
      "moc do",
      "tru diem huy",
      "huy sat gio",
      "huy muon",
      "huy keo",
    ],
    answer:
      "Quy chế hủy chuyến 3 mốc của KTXGo:\n• Mốc Xanh (hủy trước >= 30 phút): Không bị trừ điểm.\n• Mốc Vàng (hủy trước 15 đến < 30 phút): Trừ 0.5 Điểm Uy Tín; tái phạm lần 2 trong tháng bị khóa tài khoản 3 ngày.\n• Mốc Đỏ (hủy dưới 15 phút trước giờ hẹn): Trừ 1.0 Điểm Uy Tín và khóa tài khoản 5 ngày.\n• Lưu ý: Đã quá giờ hẹn hệ thống sẽ tự khóa nút Hủy.",
  },
  {
    id: "gps_checkin",
    keywords: [
      "check in gps",
      "checkin",
      "200m",
      "ban kinh",
      "vi tri diem don",
      "toa do",
      "toi da co mat",
      "haversine",
      "khung gio check in",
    ],
    answer:
      "Quy định Check-in GPS 200m:\n• Hệ thống mở nút 'Tôi đã có mặt' trước giờ hẹn 10 phút và đóng sau giờ hẹn 10 phút.\n• Bạn cần đứng trong bán kính <= 200m quanh điểm đón (đo bằng GPS Haversine) để Check-in thành công.\n• Ngoài ra trong Box Chat có nút 'Bật chia sẻ vị trí' để hai bạn thấy khoảng cách tiến lại gần nhau theo thời gian thực.",
  },
  {
    id: "noshow_appeal",
    keywords: [
      "no show",
      "bo hen",
      "khong den",
      "khong toi",
      "bao cao su co",
      "khieu nai",
      "xep lop",
      "hong xe",
      "bat kha khang",
      "go phat",
    ],
    answer:
      "Quy chế No-Show (Bỏ hẹn) & Khiếu nại:\n• Sau giờ hẹn 10 phút, nếu bạn đã Check-in GPS mà đối phương không đến, bạn có quyền bấm 'Báo không đến'.\n• Người vi phạm No-Show bị trừ 1.5 Điểm Uy Tín và khóa 7 ngày ở lần 1; tái phạm lần 2 bị khóa vĩnh viễn.\n• Trường hợp bất khả kháng (hỏng xe, xẹp lốp, kẹt sự cố), người bị phạt vẫn được gửi ảnh minh chứng khiếu nại trong vòng 2 giờ để Cán bộ KTX xem xét gỡ phạt.",
  },
  {
    id: "pricing_noncommercial",
    keywords: [
      "tien xang",
      "gia cuoc",
      "bao nhieu tien",
      "phi dich vu",
      "hoa hong",
      "dat coc",
      "chuyen khoan truoc",
      "mien phi",
      "thu phi",
    ],
    answer:
      "Quy định chi phí & tính chất phi thương mại:\n• KTXGo là nền tảng kết nối nội khu ĐHQG-HCM hoàn toàn phi thương mại, không thu phí và không thu hoa hồng.\n• Chủ xe tự nhập tiền hỗ trợ xăng xe (hoặc chọn 0đ Miễn phí) dựa theo khoảng giá gợi ý và hai bạn tự thỏa thuận trong Box Chat.\n• Tuyệt đối không chuyển khoản đặt cọc trước khi gặp mặt.",
  },
  {
    id: "student_registration",
    keywords: [
      "dang ky tai khoan",
      "email edu",
      "ma otp",
      "the sinh vien",
      "duyet ho so",
      "cho duyet",
      "xac thuc sinh vien",
      "can bo duyet",
    ],
    answer:
      "Quy trình đăng ký & xác thực sinh viên KTXGo:\n• Bắt buộc dùng email sinh viên có đuôi .edu (VD: @gm.uit.edu.vn, @hcmussh.edu.vn...) và xác thực mã OTP 6 số gửi qua email.\n• Sinh viên điền thông tin cá nhân, tải ảnh Thẻ sinh viên để Cán bộ quản lý KTX đối chiếu và phê duyệt kích hoạt tài khoản.",
  },
  {
    id: "driver_requirements",
    keywords: [
      "chu xe",
      "giay phep lai xe",
      "bang lai",
      "bao hiem xe",
      "dang ky xe",
      "ca vet",
      "bien so",
      "mu bao hiem",
      "non bao hiem",
      "dieu kien dang chuyen",
    ],
    answer:
      "Điều kiện đăng ký làm Chủ xe & Đăng chuyến:\n• Chủ xe phải khai báo Biển số xe thật, Dòng xe/Màu xe, tải ảnh Giấy phép lái xe (A/A1), Giấy đăng ký xe (Cà vẹt) và Bảo hiểm TNDS còn hiệu lực.\n• Phải tích cam kết tuân thủ Luật Giao thông đường bộ và có Cán bộ quản lý KTX duyệt hồ sơ xe.\n• Khi đăng chuyến cần ghi rõ có mũ bảo hiểm phụ hay không.",
  },
  {
    id: "privacy_nd13",
    keywords: [
      "bao mat",
      "nghi dinh 13",
      "so dien thoai",
      "lo thong tin",
      "ma hoa mssv",
      "rieng tu",
    ],
    answer:
      "Quy định bảo mật & Nghị định 13/2023:\n• Hệ thống không lưu và không công khai số điện thoại cá nhân.\n• MSSV được băm bảo mật một chiều (student_id_hash).\n• Hai bên liên lạc qua Box Chat & Gọi thoại/Video nội bộ bằng ID tài khoản.\n• Link chia sẻ hành trình cho người thân tự động hết hạn sau 2 giờ kể từ khi chuyến kết thúc.",
  },
  {
    id: "chat_30days_and_2h_lock",
    keywords: [
      "thu hoi tin nhan",
      "xoa tin nhan",
      "luu tru 30 ngay",
      "xoa doan chat",
      "dong cuoc hoi thoai",
      "qua 2 gio",
      "khong nhan duoc",
      "khong goi duoc",
    ],
    answer:
      "Quy định Box Chat, thu hồi tin nhắn & đóng hội thoại sau 2 giờ:\n• Khi thu hồi tin nhắn hoặc xóa đoạn chat, nội dung ẩn ngay khỏi màn hình hai bên nhưng hệ thống tạm lưu bảo mật tối đa 30 ngày để Admin xác minh khi có báo cáo quấy rối/vi phạm, sau 30 ngày sẽ xóa vĩnh viễn.\n• Sau 2 giờ kể từ giờ khởi hành (hoặc khi chuyến bị hủy/hết hạn), cuộc hội thoại tự động đóng: không thể nhắn tin hay gọi điện thêm để bảo vệ riêng tư.",
  },
  {
    id: "voice_video_call",
    keywords: [
      "goi dien",
      "goi thoai",
      "goi video",
      "nhac chuong",
      "khong nghe may",
      "cuoc goi nho",
      "may ban",
      "micro",
      "camera",
    ],
    answer:
      "Quy định Gọi Thoại & Gọi Video 1:1:\n• Hai sinh viên có thể gọi thoại hoặc gọi video trực tiếp trong Box Chat (không lộ SĐT).\n• Nếu đối phương đang trong cuộc gọi khác, hệ thống báo 'Máy bận'; sau 45 giây không nghe máy sẽ ghi nhận 'Cuộc gọi nhỡ'.\n• Bạn có thể chọn 4 kiểu nhạc chuông trong mục Hồ sơ và xem lại lịch sử cuộc gọi tại mục Lịch sử.",
  },
  {
    id: "route_and_gender",
    keywords: [
      "ghep doc tuyen",
      "lo trinh",
      "diem don",
      "diem tra",
      "cung gioi tinh",
      "chi hien nu",
      "chi hien nam",
      "gioi tinh",
    ],
    answer:
      "Quy định ghép dọc lộ trình & bộ lọc giới tính:\n• Cho phép sinh viên đi nhờ đón/xuống tại các điểm nằm dọc tuyến đường Chủ xe đã chọn (điểm xuống không vượt quá điểm cuối của Chủ xe).\n• Cả Chủ xe và Người đi nhờ đều có thể bật chế độ 'Chỉ ghép cùng giới tính' để tăng sự thoải mái và an toàn.",
  },
  {
    id: "sos_and_disclaimer",
    keywords: [
      "sos",
      "khan cap",
      "bao ve",
      "cong an",
      "tai nan",
      "mien tru trach nhiem",
      "trach nhiem trung tam",
      "an ninh",
    ],
    answer:
      "An toàn, Nút SOS & Miễn trừ trách nhiệm:\n• Trong Box Chat luôn có nút SOS gọi nhanh tới An ninh Trật tự ĐHQG-HCM (02837242160), Bảo vệ KTX Khu A (02837244200), Bảo vệ KTX Khu B (02837244300) và Cảnh sát 113.\n• Trung tâm Quản lý KTX chỉ đóng vai trò cầu nối thông tin phi thương mại, miễn trừ trách nhiệm pháp lý với các sự cố giao thông hoặc tranh chấp dân sự giữa hai bên.",
  },
  {
    id: "account_devices_trust",
    keywords: [
      "diem uy tin",
      "bi khoa",
      "ban vinh vien",
      "thiet bi",
      "dang nhap 2 may",
      "doi mat khau",
      "quen mat khau",
    ],
    answer:
      "Quy định tài khoản, Điểm Uy Tín & Thiết bị:\n• Điểm Uy Tín khởi điểm là 5.0đ; bị trừ khi hủy sát giờ (Mốc Vàng/Đỏ) hoặc No-Show.\n• Mỗi tài khoản được lưu đăng nhập tối đa 2 thiết bị và chỉ được phép online trên 1 thiết bị tại một thời điểm (máy mới online sẽ tự động đăng xuất máy cũ).\n• Bạn có thể đổi mật khẩu trực tiếp trong trang Cá nhân → Cài đặt & bảo mật, hoặc bấm Quên mật khẩu để nhận mã OTP Email .edu.",
  },
  {
    id: "ride_review_rating",
    keywords: [
      "danh gia",
      "danh gia chuyen",
      "lam sao danh gia",
      "cham sao",
      "1-5 sao",
      "5 sao",
      "nhan xet",
      "review",
    ],
    answer:
      "Cách đánh giá chuyến đi (1–5 sao):\n• Sau khi hai bên đã Check-in GPS và kết thúc chuyến đi, vào lại Box Chat của chuyến đó và bấm nút \"Hoàn thành chuyến đi\" (hoặc hệ thống tự chuyển sang Hoàn thành sau giờ hẹn 15 phút nếu cả hai đã Check-in).\n• Khi trạng thái chuyến chuyển sang Đã hoàn thành, khung \"Đánh giá chuyến đi 1–5 sao\" sẽ tự động mở ngay trong Box Chat để bạn chọn số sao và gửi nhận xét cho bạn đồng hành.",
  },
  {
    id: "share_trip_and_match",
    keywords: [
      "chot chuyen",
      "xac nhan dong hanh",
      "chia se hanh trinh",
      "chia se vi tri",
      "live map",
      "ban do truc tiep",
    ],
    answer:
      "Chốt chuyến 2 chiều & Chia sẻ hành trình trực tiếp:\n• Sau khi trao đổi trong Box Chat, Chủ xe bấm \"Chốt đi cùng bạn này\" và Bạn đi nhờ bấm \"Xác nhận đồng hành\" để khóa chuyến 2 chiều.\n• Hai bên có thể bật \"Bật chia sẻ vị trí\" ngay trong phòng chat để xem vị trí di chuyển trực tiếp trên bản đồ kiểu Grab/Be.\n• Bấm \"Chia sẻ hành trình\" để gửi link cho người thân theo dõi bản đồ GPS, biển số xe và lộ trình (không cần đăng nhập; link tự hết hạn sau 2 giờ).",
  },
  {
    id: "edit_delete_ride",
    keywords: [
      "sua chuyen",
      "xoa chuyen",
      "sua tin",
      "xoa tin",
      "chinh sua tin dang",
    ],
    answer:
      "Cách Sửa / Xóa chuyến xe đã đăng:\n• Vào tab \"Đăng chuyến\" (hoặc tab \"Lịch sử\" → mục Chuyến xe bạn đã đăng).\n• Với các tin đang ở trạng thái \"Đang mở (Còn hạn)\" (chưa chốt người đi và chưa quá giờ khởi hành), Chủ xe có thể bấm nút \"Sửa\" để đổi lộ trình/giờ đi/chi phí hoặc bấm \"Xóa\" để gỡ tin.",
  },
  {
    id: "pwa_install_and_push",
    keywords: [
      "cai dat app",
      "cai ung dung",
      "pwa",
      "man hinh chinh",
      "thong bao day",
      "web push",
    ],
    answer:
      "Cài đặt KTXGo ra màn hình chính (PWA) & Bật thông báo:\n• Trên iPhone (Safari): bấm biểu tượng Chia sẻ (mũi tên lên) ở thanh dưới cùng → chọn \"Thêm vào MH chính\" → Thêm (cần bước này để iOS nhận Web Push).\n• Trên Android (Chrome): bấm menu 3 chấm góc trên bên phải → chọn \"Cài đặt ứng dụng / Thêm vào màn hình chính\".\n• Vào Cá nhân → Cài đặt & bảo mật để bật Thông báo Web Push khi có tin nhắn hoặc cuộc gọi mới.",
  },
];

export function matchKtxGoKnowledgeBase(query: string): KnowledgeEntry | null {
  const norm = normalizeVietnamese(query);
  if (!norm) return null;

  let bestEntry: KnowledgeEntry | null = null;
  let bestScore = 0;

  for (const entry of KTXGO_KNOWLEDGE_BASE) {
    let entryScore = 0;
    for (const kw of entry.keywords) {
      const s = fuzzyPhraseScore(norm, kw);
      if (s > entryScore) entryScore = s;
    }
    if (entryScore > bestScore) {
      bestScore = entryScore;
      bestEntry = entry;
    }
  }

  return bestScore >= 0.55 ? bestEntry : null;
}

const HOTSPOT_ALIASES: Record<number, string[]> = {
  1: ["cong chinh ktx khu b", "ktx khu b", "khu b", "tram xe buyt khu b"],
  2: ["cum toa c d", "toa c", "toa d", "cong sau khu b", "ql1k"],
  3: ["cong chinh ktx khu a", "ktx khu a", "khu a", "ta quang buu"],
  4: ["khu a mo rong", "ah ag", "ktx mo rong"],
  5: ["bach khoa", "dh bach khoa", "bk", "nha xe bach khoa"],
  6: ["khoa hoc tu nhien", "tu nhien", "hcmus", "khtn", "giang duong e f"],
  7: ["cong nghe thong tin", "uit", "cntt"],
  8: ["nhan van", "khxh nv", "ussh", "xa hoi nhan van"],
  9: ["quoc te", "dh quoc te", "iu"],
  10: ["kinh te luat", "uel", "ktl", "quoc lo 1a"],
  11: ["khoa hoc suc khoe", "uhs", "khoa y"],
  12: ["giao duc quoc phong", "gdqp", "khu quan su", "quan su"],
  13: ["nha van hoa", "nvh", "nha van hoa sinh vien"],
  14: ["thu vien trung tam", "thu vien"],
  15: ["trung tam khoi nghiep", "iec", "nha dieu hanh"],
  16: ["cho dem", "quang truong sang tao"],
  17: ["cong vien dhqg", "nga tu ho da", "ho da"],
  18: ["tram xe buyt noi khu", "truc chinh"],
};

export interface ParsedRideIntent {
  intent:
    | "GREETING"
    | "DISTANCE"
    | "FIND_RIDE"
    | "ROUTE_COMPATIBILITY"
    | "POST_RIDE"
    | "LIVE_STATS"
    | "MY_STATUS"
    | "FEE_SUGGESTION"
    | "HOTSPOTS_LIST"
    | "QA";
  originHotspotId?: number;
  destHotspotId?: number;
  timeOfDay?: "morning" | "afternoon" | "evening";
  dayOffset?: 0 | 1;
  hourStart?: number;
  hourEnd?: number;
  freeOnly?: boolean;
  requireHelmet?: boolean;
  sameGenderOnly?: boolean;
}

function findHotspotsInText(normText: string, hotspots: Hotspot[]): Array<{ id: number; index: number }> {
  const hits: Array<{ id: number; index: number }> = [];
  for (const h of hotspots) {
    const aliases = [h.name, ...(HOTSPOT_ALIASES[h.id] || [])];
    let earliestIdx = -1;
    for (const alias of aliases) {
      const na = normalizeVietnamese(alias);
      if (!na || na.length < 2) continue;
      let idx = -1;
      if (na.length <= 3) {
        const m = normText.match(new RegExp(`\\b${na}\\b`));
        if (m && m.index !== undefined) idx = m.index;
      } else {
        idx = normText.indexOf(na);
      }
      if (idx !== -1 && (earliestIdx === -1 || idx < earliestIdx)) {
        earliestIdx = idx;
      }
    }
    if (earliestIdx !== -1) {
      hits.push({ id: h.id, index: earliestIdx });
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}

function extractHourRange(norm: string): {
  hourStart?: number;
  hourEnd?: number;
} {
  // Khớp khoảng giờ: "tu 7h den 9h", "7h - 10h", "7 gio den 9 gio"
  const rangeMatch = norm.match(
    /(?:tu\s+)?(\d{1,2})\s*(?:h|gio|:)\s*(\d{1,2})?\s*(?:den|toi|-)\s*(\d{1,2})\s*(?:h|gio|:)?\s*(\d{1,2})?/
  );
  if (rangeMatch) {
    const h1 = Number(rangeMatch[1]) + (rangeMatch[2] ? Number(rangeMatch[2]) / 60 : 0);
    const h2 = Number(rangeMatch[3]) + (rangeMatch[4] ? Number(rangeMatch[4]) / 60 : 0);
    if (h1 >= 0 && h1 <= 24 && h2 >= 0 && h2 <= 24) {
      return { hourStart: Math.min(h1, h2), hourEnd: Math.max(h1, h2) };
    }
  }

  // Khớp 1 mốc giờ: "7h", "7h30", "14 gio", "8:15"
  const singleMatch = norm.match(/(\d{1,2})\s*(?:h|gio|:)\s*(\d{1,2})?/);
  if (singleMatch) {
    let h = Number(singleMatch[1]) + (singleMatch[2] ? Number(singleMatch[2]) / 60 : 0);
    if (/(chieu|toi)/.test(norm) && h >= 1 && h <= 11) {
      h += 12;
    }
    if (h >= 0 && h <= 24) {
      return {
        hourStart: Math.max(0, h - 1.5),
        hourEnd: Math.min(24, h + 1.5),
      };
    }
  }
  return {};
}

export function parseRideIntent(
  query: string,
  hotspots: Hotspot[] = HOTSPOTS_SEED
): ParsedRideIntent {
  const norm = normalizeVietnamese(query);
  if (!norm) return { intent: "QA" };

  if (
    /^(hi|hello|hey|alo|chao|xin chao|chao ban|chao ad|chao bot|chao tro ly|chao ktxgo|hello ban|hi ban|hi tro ly|good morning|good afternoon|good evening|cam on|cam on ban|ok|oke|okela)$/.test(
      norm
    )
  ) {
    return { intent: "GREETING" };
  }

  const hits = findHotspotsInText(norm, hotspots);
  let originHotspotId: number | undefined;
  let destHotspotId: number | undefined;
  if (hits.length >= 2) {
    originHotspotId = hits[0].id;
    destHotspotId = hits[1].id;
  } else if (hits.length === 1) {
    const before = norm.slice(0, hits[0].index);
    if (/\btu\s*$/.test(before) || /\bo\s*$/.test(before)) {
      originHotspotId = hits[0].id;
    } else {
      destHotspotId = hits[0].id;
    }
  }

  // 1. Hỏi về khả năng ghép tuyến ("đi từ A đến B thì ghép được với ai / từ đâu đến đâu")
  if (
    /(ghep.*(tu dau|voi ai|duoc khong|tuyen nao)|di tu .* (den|toi|qua) .* (ghep|voi nguoi))/.test(
      norm
    )
  ) {
    return {
      intent: "ROUTE_COMPATIBILITY",
      originHotspotId,
      destHotspotId,
    };
  }

  // 2. Hỏi về điểm uy tín / trạng thái tài khoản của bản thân
  if (/(diem uy tin cua toi|tai khoan cua toi|toi co bi khoa|trang thai cua toi|ho so cua toi)/.test(norm)) {
    return { intent: "MY_STATUS" };
  }

  // 3. Hỏi về danh sách các điểm đón/trả trong hệ thống
  if (/(nhung diem don|cac diem don|diem nao|danh sach diem|hotspot)/.test(norm)) {
    return { intent: "HOTSPOTS_LIST" };
  }

  // 3b. Hỏi khoảng cách / thời gian di chuyển giữa 2 điểm
  if (
    /\b(bao nhieu km|may km|bao nhieu cay so|bao nhieu cay|may cay so|may cay|bao xa|khoang cach|cach nhau|bao nhieu met|bao nhieu m|mat bao lau|may phut)\b/.test(
      norm
    )
  ) {
    return {
      intent: "DISTANCE",
      originHotspotId,
      destHotspotId,
    };
  }

  // 4. Hỏi giá xăng gợi ý cho tuyến
  if (
    (originHotspotId || destHotspotId) &&
    /(gia xang|goi y gia|bao nhieu tien|gia cuoc)/.test(norm)
  ) {
    return {
      intent: "FEE_SUGGESTION",
      originHotspotId,
      destHotspotId,
    };
  }

  // 5. Hỏi thống kê chuyến đang mở theo thời gian thực
  if (/(bao nhieu chuyen|co may chuyen|thong ke chuyen|chuyen dang mo)/.test(norm)) {
    return { intent: "LIVE_STATS" };
  }

  // 6. Ý định ĐĂNG CHUYẾN (tránh nhầm câu hỏi "có ai cho đi ké được hong" thành đăng chuyến)
  const isAskingSomeoneElse =
    /(co ai|ai cho|cho em|cho minh|cho toi|duoc khong|duoc hong|duoc ko)/.test(norm);
  const wantsPost =
    /(dang chuyen|dang tin|tao chuyen|dang bai|muon cho di nho|muon cho di ke|dang ky chu xe)/.test(
      norm
    ) &&
    !isAskingSomeoneElse &&
    !/(dieu kien|quy dinh|quy che|phai lam sao)/.test(norm);
  if (wantsPost) {
    return { intent: "POST_RIDE" };
  }

  // 7. Ý định TÌM CHUYẾN theo tuyến / khung giờ
  const hasRideVerb =
    /(tim chuyen|tim xe|co chuyen|co xe|ai di|co ai|chuyen nao|di nho|di ke|cho di ke|cho di nho|cho em di|muon di|muon den|muon toi|muon qua|can di|can den|can qua|can tim|goi y chuyen|khung gio|luc \d|tu \d+h|tu .* (di|den|qua|toi))/.test(
      norm
    );
  const isRegQuestion =
    /\b(quy che|quy dinh|phat|tru diem|bao nhieu diem|no show|check in|gps|huy|luu tru|30 ngay|bao mat|nghi dinh|sos|mien tru|tai sao)\b/.test(
      norm
    );

  const { hourStart, hourEnd } = extractHourRange(norm);
  let timeOfDay: "morning" | "afternoon" | "evening" | undefined;
  if (/(sang|trua)/.test(norm)) timeOfDay = "morning";
  else if (/chieu/.test(norm)) timeOfDay = "afternoon";
  else if (/(toi|dem)/.test(norm)) timeOfDay = "evening";

  let dayOffset: 0 | 1 | undefined;
  if (/(hom nay|chieu nay|sang nay|toi nay|bay gio)/.test(norm)) dayOffset = 0;
  else if (/(ngay mai|mai)/.test(norm)) dayOffset = 1;

  if (
    !isRegQuestion &&
    (hasRideVerb ||
      hits.length >= 2 ||
      hourStart !== undefined ||
      (hits.length >= 1 && (timeOfDay !== undefined || dayOffset !== undefined)))
  ) {
    return {
      intent: "FIND_RIDE",
      originHotspotId,
      destHotspotId,
      timeOfDay,
      dayOffset,
      hourStart,
      hourEnd,
      freeOnly: /(mien phi|0d|0 dong|free)/.test(norm),
      requireHelmet: /(mu|non)/.test(norm),
      sameGenderOnly: /(cung gioi|chi nu|chi nam)/.test(norm),
    };
  }

  return { intent: "QA" };
}
