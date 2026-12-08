"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  completeOnboarding,
  sendStudentOtp,
  signInWithPassword,
  verifyStudentOtp,
} from "@/lib/services/auth";
import { extractInfoFromImage } from "@/lib/services/ai";
import { UNIVERSITIES } from "@/lib/constants/domains";
import type { DormZone, Gender } from "@/types/database";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";

interface AuthOnboardingProps {
  initialStep: "LOGIN" | "ONBOARDING";
  userEmail?: string;
  onSuccess?: () => void;
}

const SAMPLE_ACCOUNTS = [
  { email: "minhanh@st.uel.edu.vn", label: "Minh Anh (UEL)" },
  { email: "hoangnam@hcmut.edu.vn", label: "Hoàng Nam (BK)" },
  { email: "23520001@gm.uit.edu.vn", label: "Thảo Vy (UIT)" },
  { email: "2356210065@hcmussh.edu.vn", label: "Mộng Thương (USSH)" },
  { email: "admin@vnuhcm.edu.vn", label: "Admin KTXGo" },
];

export function AuthOnboarding({
  initialStep,
  userEmail = "",
  onSuccess,
}: AuthOnboardingProps) {
  const router = useRouter();
  const [step, setStep] = useState<"LOGIN" | "OTP" | "ONBOARDING">(initialStep);
  const [authMode, setAuthMode] = useState<"PASSWORD" | "OTP">("PASSWORD");
  const [email, setEmail] = useState(userEmail);
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Onboarding state
  const [fullName, setFullName] = useState("");
  const [studentId, setStudentId] = useState("");
  const [university, setUniversity] = useState<string>(UNIVERSITIES[0]);
  const [dormZone, setDormZone] = useState<DormZone>("KHU_B");
  const [gender, setGender] = useState<Gender>("NAM");
  const [tosAccepted, setTosAccepted] = useState(false);
  const [isDriver, setIsDriver] = useState(false);
  const [licensePlate, setLicensePlate] = useState("");
  const [vehicleDesc, setVehicleDesc] = useState("");
  const [driverSafetyPledged, setDriverSafetyPledged] = useState(false);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setNotice(null);
    if (authMode === "PASSWORD") {
      const res = await signInWithPassword(email, password);
      setNotice(res.message);
      if (res.ok) {
        if (res.data?.needsOnboarding) {
          setStep("ONBOARDING");
        } else if (onSuccess) {
          onSuccess();
        } else {
          router.refresh();
        }
      }
      setLoading(false);
      return;
    }

    const res = await sendStudentOtp(email);
    setNotice(res.message);
    if (res.ok) setStep("OTP");
    setLoading(false);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setNotice(null);
    const res = await verifyStudentOtp(email, otp);
    setNotice(res.message);
    if (res.ok) {
      if (res.data?.needsOnboarding) {
        setStep("ONBOARDING");
      } else if (onSuccess) {
        onSuccess();
      } else {
        router.refresh();
      }
    }
    setLoading(false);
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setNotice(null);
    const res = await completeOnboarding({
      fullName,
      studentId,
      university,
      dormZone,
      gender,
      tosAccepted,
      isDriver,
      licensePlate,
      vehicleDesc,
      driverSafetyPledged,
    });
    setNotice(res.message);
    if (res.ok) {
      if (onSuccess) {
        onSuccess();
      } else {
        router.refresh();
      }
    }
    setLoading(false);
  };

  return (
    <Card className="space-y-4">
      {step === "LOGIN" && (
        <form onSubmit={handleSendOtp} className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#0f172a]">
              Đăng nhập bằng Email sinh viên
            </h2>
            <p className="mt-1 text-xs font-normal text-[#475569]">
              Chỉ chấp nhận email .edu.vn thuộc danh sách 24 trường hợp tác với KTX ĐHQG-HCM để đảm bảo an toàn nội bộ.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant={authMode === "PASSWORD" ? "primary" : "subtle"}
                onClick={() => setAuthMode("PASSWORD")}
              >
                Mật khẩu (Test)
              </Button>
              <Button
                variant={authMode === "OTP" ? "primary" : "subtle"}
                onClick={() => setAuthMode("OTP")}
              >
                Mã OTP Email
              </Button>
            </div>
            <p className="text-xs font-normal text-[#475569]">
              Chọn Mật khẩu (Test) để thử nhanh bằng tài khoản mẫu, hoặc Mã OTP Email để xác thực thật.
            </p>
          </div>

          <div className="space-y-1.5">
            {authMode === "PASSWORD" && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {SAMPLE_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword("12345");
                    }}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                      email === acc.email
                        ? "bg-[#0f766e] text-white"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            )}
            <Label htmlFor="student-email">Email sinh viên (.edu.vn)</Label>
            <Input
              id="student-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="minhanh@st.uel.edu.vn"
            />
            <p className="text-xs font-normal text-[#475569]">
              {authMode === "PASSWORD"
                ? "Chọn nhanh 1 trong 5 tài khoản mẫu ở trên (mật khẩu: 12345)."
                : "Hệ thống sẽ gửi mã OTP 6 số tới hộp thư sinh viên của bạn."}
            </p>
          </div>

          {authMode === "PASSWORD" && (
            <div className="space-y-1.5">
              <Label htmlFor="student-password">Mật khẩu</Label>
              <Input
                id="student-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="12345"
              />
              <p className="text-xs font-normal text-[#475569]">
                Mật khẩu mặc định cho toàn bộ 5 tài khoản mẫu là 12345.
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Button type="submit" disabled={loading} className="w-full">
              {loading
                ? "Đang xử lý..."
                : authMode === "PASSWORD"
                ? "Đăng nhập ngay"
                : "Nhận mã OTP qua Email"}
            </Button>
            <p className="text-xs font-normal text-[#475569]">
              Miễn phí 100% cho sinh viên KTX Khu A và Khu B.
            </p>
          </div>
        </form>
      )}

      {step === "OTP" && (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#0f172a]">
              Nhập mã xác thực OTP
            </h2>
            <p className="mt-1 text-xs font-normal text-[#475569]">
              Mã 6 số đã được gửi tới {email}. Kiểm tra cả mục Spam nếu chưa thấy.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="otp-code">Mã OTP (6 chữ số)</Label>
            <Input
              id="otp-code"
              type="text"
              inputMode="numeric"
              required
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="123456"
            />
            <p className="text-xs font-normal text-[#475569]">
              Mã OTP có hiệu lực trong vòng 60 phút kể từ lúc nhận.
            </p>
          </div>

          <div className="space-y-1.5">
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? "Đang xác thực..." : "Xác nhận mã OTP"}
            </Button>
            <p className="text-xs font-normal text-[#475569]">
              Sau khi xác thực, tài khoản mới sẽ chuyển sang bước khai báo hồ sơ KTX.
            </p>
          </div>

          <div className="space-y-1">
            <Button
              variant="subtle"
              className="w-full"
              onClick={() => setStep("LOGIN")}
            >
              Đổi địa chỉ Email khác
            </Button>
            <p className="text-xs font-normal text-[#475569]">
              Quay lại bước nhập email nếu bạn gõ nhầm địa chỉ.
            </p>
          </div>
        </form>
      )}

      {step === "ONBOARDING" && (
        <form onSubmit={handleCompleteOnboarding} className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#0f172a]">
              Hoàn tất hồ sơ Sinh viên KTX
            </h2>
            <p className="mt-1 text-xs font-normal text-[#475569]">
              Thông tin giúp bạn đồng hành nhận diện chính xác khi gặp nhau tại điểm hẹn.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="scan-student-card">Quét ảnh Thẻ sinh viên bằng AI (tùy chọn)</Label>
            <Input
              id="scan-student-card"
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setLoading(true);
                const res = await extractInfoFromImage(file, "STUDENT_CARD");
                if (res.ok && res.data) {
                  if (res.data.fullName) setFullName(res.data.fullName);
                  if (res.data.studentId) setStudentId(res.data.studentId);
                }
                setNotice(res.message);
                setLoading(false);
              }}
            />
            <p className="text-xs font-normal text-[#475569]">
              AI tự điền Họ tên và MSSV từ ảnh thẻ; ảnh gốc không lưu trữ lâu dài theo NĐ 13/2023.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="full-name">Họ và tên</Label>
            <Input
              id="full-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nguyễn Văn A"
            />
            <p className="text-xs font-normal text-[#475569]">
              Dùng tên thật trên thẻ sinh viên để dễ đối chiếu khi đón xe.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="student-id">Mã số sinh viên (MSSV)</Label>
            <Input
              id="student-id"
              required
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="22520001"
            />
            <p className="text-xs font-normal text-[#475569]">
              MSSV được băm một chiều (student_id_hash) để chống tài khoản ảo theo NĐ 13/2023.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="university">Trường đang theo học</Label>
            <Select
              id="university"
              value={university}
              onChange={(e) => setUniversity(e.target.value)}
            >
              {UNIVERSITIES.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </Select>
            <p className="text-xs font-normal text-[#475569]">
              Hiển thị tên trường trên thẻ chuyến đi để tăng độ tin cậy nội bộ.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="dorm-zone">Khu KTX</Label>
              <Select
                id="dorm-zone"
                value={dormZone}
                onChange={(e) => setDormZone(e.target.value as DormZone)}
              >
                <option value="KHU_B">KTX Khu B</option>
                <option value="KHU_A">KTX Khu A</option>
              </Select>
              <p className="text-xs font-normal text-[#475569]">
                Nơi bạn đang lưu trú.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gender">Giới tính</Label>
              <Select
                id="gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender)}
              >
                <option value="NAM">Nam</option>
                <option value="NU">Nữ</option>
                <option value="KHAC">Khác</option>
              </Select>
              <p className="text-xs font-normal text-[#475569]">
                Dùng cho bộ lọc cùng giới.
              </p>
            </div>
          </div>

          {/* Khai báo Chủ xe */}
          <div className="space-y-3 rounded-xl bg-[#f0fdfa] p-3">
            <label className="flex items-start gap-2.5 text-sm font-bold text-[#0f172a]">
              <Checkbox
                checked={isDriver}
                onChange={(e) => setIsDriver(e.target.checked)}
              />
              <span>Tôi có xe máy và muốn đăng ký làm Chủ xe</span>
            </label>
            <p className="text-xs font-normal text-[#475569]">
              Bạn vẫn có thể đi nhờ xe của người khác bất kỳ lúc nào.
            </p>

            {isDriver && (
              <div className="space-y-3 pt-1">
                <div className="space-y-1.5">
                  <Label htmlFor="scan-plate">Quét ảnh biển số xe bằng AI (tùy chọn)</Label>
                  <Input
                    id="scan-plate"
                    type="file"
                    accept="image/*"
                    className="bg-white"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setLoading(true);
                      const res = await extractInfoFromImage(file, "VEHICLE_PLATE");
                      if (res.ok && res.data) {
                        if (res.data.licensePlate) setLicensePlate(res.data.licensePlate);
                        if (res.data.vehicleDesc) setVehicleDesc(res.data.vehicleDesc);
                      }
                      setNotice(res.message);
                      setLoading(false);
                    }}
                  />
                  <p className="text-xs font-normal text-[#475569]">
                    Tự động nhận diện biển số và dòng xe từ ảnh chụp.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="license-plate">Biển số xe thật</Label>
                  <Input
                    id="license-plate"
                    required={isDriver}
                    value={licensePlate}
                    onChange={(e) => setLicensePlate(e.target.value)}
                    placeholder="59X1-123.45"
                    className="bg-white"
                  />
                  <p className="text-xs font-normal text-[#475569]">
                    Hiển thị công khai trên bảng tin và link chia sẻ hành trình.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="vehicle-desc">Dòng xe &amp; Màu xe</Label>
                  <Input
                    id="vehicle-desc"
                    required={isDriver}
                    value={vehicleDesc}
                    onChange={(e) => setVehicleDesc(e.target.value)}
                    placeholder="Vision Trắng"
                    className="bg-white"
                  />
                  <p className="text-xs font-normal text-[#475569]">
                    Giúp bạn đi nhờ nhận ra xe nhanh hơn tại cổng KTX.
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="flex items-start gap-2.5 text-sm font-normal text-[#0f172a]">
                    <Checkbox
                      checked={driverSafetyPledged}
                      onChange={(e) => setDriverSafetyPledged(e.target.checked)}
                    />
                    <span>
                      Tôi cam kết có Giấy phép lái xe (A/A1), Giấy đăng ký xe và Bảo hiểm TNDS bắt buộc còn hiệu lực.
                    </span>
                  </label>
                  <p className="text-xs font-normal text-[#475569]">
                    Điều kiện bắt buộc để mở quyền đăng chuyến trên KTXGo.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Tuyên bố miễn trừ trách nhiệm Trung tâm Quản lý KTX */}
          <div className="space-y-2 rounded-xl bg-[#f1f5f9] p-3">
            <p className="text-sm font-bold text-[#0f172a]">
              Tuyên bố miễn trừ trách nhiệm (Trung tâm Quản lý KTX)
            </p>
            <p className="text-xs font-normal text-[#475569]">
              Trung tâm Quản lý KTX chỉ cung cấp nền tảng cầu nối thông tin giữa sinh viên, không kinh doanh vận tải và không thu phí. Hai sinh viên tự nguyện thỏa thuận và chịu trách nhiệm hoàn toàn về an toàn chuyến đi cũng như Luật Giao thông đường bộ.
            </p>
            <p className="text-xs font-normal text-[#475569]">
              Quy định lưu trữ dữ liệu tin nhắn (NĐ 13/2023): Khi bạn thu hồi tin nhắn hoặc xóa đoạn chat, nội dung sẽ ẩn ngay khỏi giao diện của cả hai bên; tuy nhiên hệ thống tạm lưu trữ tối đa 30 ngày trong vùng bảo mật chỉ dành cho Quản trị viên xác minh khi có báo cáo quấy rối, lừa đảo hoặc vi phạm, sau đó tự động xóa vĩnh viễn.
            </p>
            <label className="flex items-start gap-2.5 pt-1 text-sm font-bold text-[#0f766e]">
              <Checkbox
                checked={tosAccepted}
                onChange={(e) => setTosAccepted(e.target.checked)}
              />
              <span>
                Tôi đã đọc và đồng ý với Quy chế hoạt động &amp; Tuyên bố miễn trừ trách nhiệm của Trung tâm Quản lý KTX
              </span>
            </label>
            <p className="text-xs font-normal text-[#475569]">
              Hệ thống sẽ lưu dấu thời gian xác nhận đồng ý (tos_accepted_at).
            </p>
          </div>

          <div className="space-y-1.5">
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? "Đang tạo hồ sơ..." : "Hoàn tất & Vào Bảng tin"}
            </Button>
            <p className="text-xs font-normal text-[#475569]">
              Điểm Uy Tín khởi tạo mặc định của bạn là 5.0.
            </p>
          </div>
        </form>
      )}

      {notice && (
        <div className="rounded-lg bg-[#ccf1eb] p-3 text-xs font-bold text-[#0f766e]">
          {notice}
        </div>
      )}
    </Card>
  );
}
