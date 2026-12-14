"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Clock, ShieldCheck } from "lucide-react";
import {
  completeOnboarding,
  getKtxSyncedUserInfo,
  sendStudentOtp,
  signInWithPassword,
  signOut,
  verifyStudentOtp,
} from "@/lib/services/auth";
import { extractInfoFromImage } from "@/lib/services/ai";
import { uploadVerificationImage } from "@/lib/utils/image-upload";
import { isAllowedStudentEmail, UNIVERSITIES } from "@/lib/constants/domains";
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
  const [step, setStep] = useState<"LOGIN" | "OTP" | "ONBOARDING" | "PENDING_APPROVAL">(
    initialStep
  );
  const [authMode, setAuthMode] = useState<"PASSWORD" | "OTP">("PASSWORD");
  const [email, setEmail] = useState(userEmail);
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);

  // Onboarding / First-login personal details (pulled from KTX system)
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [syncedFromKtx, setSyncedFromKtx] = useState<{
    fullName: boolean;
    phone: boolean;
  }>({ fullName: false, phone: false });
  const [studentId, setStudentId] = useState("");
  const [university, setUniversity] = useState<string>(UNIVERSITIES[0]);
  const [dormZone, setDormZone] = useState<DormZone>("KHU_B");
  const [gender, setGender] = useState<Gender>("NAM");
  const [tosAccepted, setTosAccepted] = useState(false);
  const [isDriver, setIsDriver] = useState(false);
  const [vehicleType, setVehicleType] = useState("");
  const [vehicleColor, setVehicleColor] = useState("");
  const [licensePlate, setLicensePlate] = useState("");
  const [vehicleRegNumber, setVehicleRegNumber] = useState("");
  const [driverLicenseNumber, setDriverLicenseNumber] = useState("");
  const [driverSafetyPledged, setDriverSafetyPledged] = useState(false);
  const [studentCardUrl, setStudentCardUrl] = useState<string | null>(null);
  const [cccdUrl, setCccdUrl] = useState<string | null>(null);
  const [driverLicenseUrl, setDriverLicenseUrl] = useState<string | null>(null);
  const [vehicleRegUrl, setVehicleRegUrl] = useState<string | null>(null);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [otpCooldown]);

  useEffect(() => {
    if (step !== "ONBOARDING") return;
    let active = true;
    void getKtxSyncedUserInfo().then((info) => {
      if (!active) return;
      if (info.email) setEmail(info.email);
      if (info.fullName) {
        setFullName((prev) => prev || info.fullName);
      }
      if (info.phone) {
        setPhone((prev) => prev || info.phone);
      }
      setSyncedFromKtx({
        fullName: Boolean(info.fullName),
        phone: Boolean(info.phone),
      });
      if (info.studentId) setStudentId((prev) => prev || info.studentId);
      if (info.university) setUniversity(info.university);
      if (info.dormZone) setDormZone(info.dormZone);
    });
    return () => {
      active = false;
    };
  }, [step]);

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setNotice(null);
    setIsError(false);

    if (authMode === "PASSWORD") {
      const res = await signInWithPassword(email, password);
      setIsError(!res.ok);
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
    setIsError(!res.ok);
    setNotice(res.message);
    if (res.ok) {
      setOtpCooldown(60);
      setStep("OTP");
    }
    setLoading(false);
  };

  const handleResendOtp = async () => {
    if (otpCooldown > 0 || loading) return;
    setLoading(true);
    setNotice(null);
    setIsError(false);
    const res = await sendStudentOtp(email);
    setIsError(!res.ok);
    setNotice(res.message);
    if (res.ok) setOtpCooldown(60);
    setLoading(false);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setNotice(null);
    setIsError(false);
    const res = await verifyStudentOtp(email, otp);
    setIsError(!res.ok);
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
    setIsError(false);
    const combinedDesc = [vehicleType.trim(), vehicleColor.trim()].filter(Boolean).join(" ");
    const res = await completeOnboarding({
      fullName,
      phone,
      studentId,
      university,
      dormZone,
      gender,
      tosAccepted,
      isDriver,
      licensePlate,
      vehicleDesc: combinedDesc,
      vehicleType,
      vehicleColor,
      vehicleRegNumber,
      driverLicenseNumber,
      driverSafetyPledged,
      studentCardUrl,
      cccdUrl,
      driverLicenseUrl,
      vehicleRegUrl,
    });
    setIsError(!res.ok);
    setNotice(res.message);
    if (res.ok) {
      setStep("PENDING_APPROVAL");
    }
    setLoading(false);
  };

  const handleBackNavigation = async () => {
    setNotice(null);
    setIsError(false);
    if (step === "OTP") {
      setStep("LOGIN");
      return;
    }
    if (step === "ONBOARDING" || step === "PENDING_APPROVAL") {
      setLoading(true);
      await signOut();
      setLoading(false);
      setStep("LOGIN");
      if (onSuccess) onSuccess();
    }
  };

  return (
    <Card className="space-y-4">
      {/* Nút Back góc trên bên trái */}
      {step !== "LOGIN" && (
        <div className="flex items-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleBackNavigation()}
            aria-label="Quay lại"
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#DCE5EE] bg-[#FFFFFF] px-2.5 py-1.5 text-[13px] font-semibold text-[#182B43] shadow-xs transition hover:border-[#008F78] hover:bg-[#DDF5EF]/60 hover:text-[#008F78] disabled:opacity-50"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại</span>
          </button>
        </div>
      )}

      {/* ==================== ĐĂNG NHẬP ==================== */}
      {step === "LOGIN" && (
        <form onSubmit={handleSignInSubmit} className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#182B43]">
              Đăng nhập bằng Email sinh viên
            </h2>
            <p className="mt-1 text-xs font-normal text-[#60758A]">
              Chỉ chấp nhận email có đuôi <strong>.edu</strong> sau @ (VD: @gm.uit.edu.vn, @hcmut.edu.vn, @...edu) để đảm bảo an toàn nội bộ.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={authMode === "PASSWORD" ? "primary" : "subtle"}
                onClick={() => setAuthMode("PASSWORD")}
              >
                Mật khẩu
              </Button>
              <Button
                type="button"
                variant={authMode === "OTP" ? "primary" : "subtle"}
                onClick={() => setAuthMode("OTP")}
              >
                Mã OTP Email
              </Button>
            </div>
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
                      setPassword("123456");
                    }}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                      email === acc.email
                        ? "bg-[#008F78] text-white"
                        : "border border-[#DCE5EE] bg-[#F2F6FA] text-[#182B43] hover:bg-[#DDF5EF]"
                    }`}
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            )}
            <Label htmlFor="student-email">Email sinh viên (.edu)</Label>
            <Input
              id="student-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="minhanh@st.uel.edu.vn"
            />
            {authMode === "OTP" && (
              <p className="text-xs font-normal text-[#60758A]">
                Hệ thống sẽ gửi mã OTP 6 số tới hộp thư sinh viên của bạn.
              </p>
            )}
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
                placeholder="Nhập mật khẩu của bạn"
              />
            </div>
          )}

          <Button type="submit" disabled={loading} className="w-full">
            {loading
              ? "Đang xử lý..."
              : authMode === "PASSWORD"
                ? "Đăng nhập ngay"
                : "Nhận mã OTP qua Email"}
          </Button>
        </form>
      )}

      {/* ==================== BƯỚC NHẬP OTP ==================== */}
      {step === "OTP" && (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#182B43]">
              Nhập mã xác thực OTP
            </h2>
            <p className="mt-1 text-xs font-normal text-[#60758A]">
              Mã xác thực đã được tự động gửi tới <strong>{email}</strong>. Kiểm tra cả hộp thư Quảng cáo / Spam nếu chưa thấy.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="otp-code">Mã OTP (6 chữ số)</Label>
            <Input
              id="otp-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              required
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
              placeholder="000000"
              className="text-center font-mono text-lg tracking-[0.35em]"
            />
          </div>

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Đang xác thực..." : "Xác nhận mã OTP & Tiếp tục"}
          </Button>

          <Button
            type="button"
            variant="secondary"
            disabled={otpCooldown > 0 || loading}
            onClick={handleResendOtp}
            className="w-full"
          >
            {otpCooldown > 0
              ? `Gửi lại mã OTP sau ${otpCooldown}s`
              : "Gửi lại mã OTP mới"}
          </Button>

          <Button
            type="button"
            variant="subtle"
            className="w-full"
            onClick={() => setStep("LOGIN")}
          >
            Quay lại đổi địa chỉ Email khác
          </Button>
        </form>
      )}

      {/* ==================== BƯỚC ĐIỀN HỒ SƠ ĐĂNG KÝ ==================== */}
      {step === "ONBOARDING" && (
        <form onSubmit={handleCompleteOnboarding} className="space-y-4">
          <div>
            <span className="inline-flex items-center gap-1 rounded-[8px] bg-[#DDF5EF] px-2.5 py-1 text-[11px] font-bold text-[#008F78]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Đã xác thực OTP Email {email}
            </span>
            <h2 className="mt-2 text-lg font-bold text-[#182B43]">
              Hoàn tất hồ sơ lần đăng nhập đầu tiên
            </h2>
            <p className="mt-1 text-xs font-normal text-[#60758A]">
              Họ và tên, Email và Số điện thoại được kéo tự động từ hệ thống KTX. Email sinh viên sẽ được khóa cố định và không thể sửa sau này.
            </p>
          </div>

          {/* Thông tin kéo tự động từ hệ thống KTX */}
          <div className="space-y-3 rounded-[12px] border border-[#DCE5EE] bg-[#F2F6FA] p-3.5">
            <p className="text-xs font-bold text-[#182B43]">
              Thông tin đồng bộ từ hệ thống KTX
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="synced-email">Email sinh viên (.edu) * (Không thể sửa)</Label>
              <Input
                id="synced-email"
                type="email"
                readOnly
                disabled
                value={email}
                className="cursor-not-allowed bg-[#E9EFF5] font-semibold text-[#475569]"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="full-name">
                  Họ và tên * {syncedFromKtx.fullName ? "(Đồng bộ KTX)" : ""}
                </Label>
                <Input
                  id="full-name"
                  required
                  readOnly={syncedFromKtx.fullName}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className={syncedFromKtx.fullName ? "bg-[#E9EFF5]" : "bg-white"}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="synced-phone">
                  Số điện thoại {syncedFromKtx.phone ? "(Đồng bộ KTX)" : "*"}
                </Label>
                <Input
                  id="synced-phone"
                  type="tel"
                  required={!syncedFromKtx.phone}
                  readOnly={syncedFromKtx.phone}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="09xxxxxxxx"
                  className={syncedFromKtx.phone ? "bg-[#E9EFF5]" : "bg-white"}
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="scan-student-card">
              Ảnh Thẻ sinh viên để Cán bộ đối chiếu &amp; quét AI (khuyên dùng)
            </Label>
            <Input
              id="scan-student-card"
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setLoading(true);
                const [uploadedUrl, res] = await Promise.all([
                  uploadVerificationImage("student-cards", file),
                  extractInfoFromImage(file, "STUDENT_CARD"),
                ]);
                setStudentCardUrl(uploadedUrl);
                if (res.ok && res.data) {
                  if (res.data.fullName) setFullName(res.data.fullName);
                  if (res.data.studentId) setStudentId(res.data.studentId);
                }
                setNotice(
                  `${res.message} Ảnh Thẻ sinh viên đã được đính kèm để Cán bộ KTX đối chiếu.`
                );
                setLoading(false);
              }}
            />
            {studentCardUrl && (
              <div className="mt-2 flex items-center gap-3 rounded-[10px] border border-[#C3EAE0] bg-[#F7FBFA] p-2">
                <img
                  src={studentCardUrl}
                  alt="Ảnh Thẻ sinh viên đã tải lên"
                  className="h-14 w-20 rounded-[6px] border border-[#DCE5EE] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-semibold text-[#008F78]">
                    Đã đính kèm ảnh Thẻ sinh viên
                  </p>
                  <p className="text-[11px] text-[#60758A]">
                    Cán bộ KTX sẽ xem ảnh này khi phê duyệt hồ sơ.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStudentCardUrl(null)}
                  className="text-[11.5px] font-semibold text-[#C8434A] hover:underline"
                >
                  Xóa
                </button>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="upload-cccd">
              Ảnh Căn cước công dân (CCCD) * (Bắt buộc để Cán bộ duyệt)
            </Label>
            <Input
              id="upload-cccd"
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setLoading(true);
                const uploadedUrl = await uploadVerificationImage("cccd", file);
                setCccdUrl(uploadedUrl);
                setNotice("Đã đính kèm ảnh Căn cước công dân (CCCD) cho Cán bộ duyệt.");
                setLoading(false);
              }}
            />
            {cccdUrl && (
              <div className="mt-2 flex items-center gap-3 rounded-[10px] border border-[#C3EAE0] bg-[#F7FBFA] p-2">
                <img
                  src={cccdUrl}
                  alt="Ảnh CCCD đã tải lên"
                  className="h-14 w-20 rounded-[6px] border border-[#DCE5EE] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-semibold text-[#008F78]">
                    Đã đính kèm ảnh CCCD
                  </p>
                  <p className="text-[11px] text-[#60758A]">
                    Dùng để Cán bộ quản lý xác minh danh tính &amp; hồ sơ xe.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCccdUrl(null)}
                  className="text-[11.5px] font-semibold text-[#C8434A] hover:underline"
                >
                  Xóa
                </button>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="student-id">Mã số sinh viên (MSSV) *</Label>
            <Input
              id="student-id"
              required
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="22520001"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="university">Trường đang theo học *</Label>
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
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="dorm-zone">Khu KTX lưu trú *</Label>
              <Select
                id="dorm-zone"
                value={dormZone}
                onChange={(e) => setDormZone(e.target.value as DormZone)}
              >
                <option value="KHU_B">KTX Khu B</option>
                <option value="KHU_A">KTX Khu A</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gender">Giới tính *</Label>
              <Select
                id="gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender)}
              >
                <option value="NAM">Nam</option>
                <option value="NU">Nữ</option>
                <option value="KHAC">Khác</option>
              </Select>
            </div>
          </div>

          {/* Khai báo Chủ xe */}
          <div className="space-y-3 rounded-[12px] border border-[#C3EAE0] bg-[#DDF5EF]/50 p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5 text-sm font-bold text-[#182B43]">
              <Checkbox
                checked={isDriver}
                onChange={(e) => setIsDriver(e.target.checked)}
              />
              <span>Tôi có xe máy và muốn đăng ký thêm vai trò Chủ xe</span>
            </label>

            {isDriver && (
              <div className="space-y-3 pt-1">
                <p className="text-[11.5px] italic text-[#087F72]">
                  *Chủ xe bắt buộc nộp đủ 3 ảnh: Giấy phép lái xe (GPLX), Cà vẹt xe và CCCD (đã nộp ở trên) để Cán bộ quản lý phê duyệt trước khi đăng chuyến.
                </p>

                <div className="space-y-1.5">
                  <Label htmlFor="upload-gplx">
                    Ảnh Giấy phép lái xe (GPLX hạng A1/A) *
                  </Label>
                  <Input
                    id="upload-gplx"
                    type="file"
                    accept="image/*"
                    className="bg-white"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setLoading(true);
                      const uploadedUrl = await uploadVerificationImage("gplx", file);
                      setDriverLicenseUrl(uploadedUrl);
                      setNotice("Đã đính kèm ảnh Giấy phép lái xe (GPLX).");
                      setLoading(false);
                    }}
                  />
                  {driverLicenseUrl && (
                    <div className="mt-2 flex items-center gap-3 rounded-[10px] border border-[#C3EAE0] bg-white p-2">
                      <img
                        src={driverLicenseUrl}
                        alt="Ảnh GPLX đã tải lên"
                        className="h-14 w-20 rounded-[6px] border border-[#DCE5EE] object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-semibold text-[#008F78]">
                          Đã đính kèm ảnh Giấy phép lái xe (GPLX)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDriverLicenseUrl(null)}
                        className="text-[11.5px] font-semibold text-[#C8434A] hover:underline"
                      >
                        Xóa
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="scan-plate">
                    Ảnh Cà vẹt xe (Giấy đăng ký xe) * (tự động quét AI biển số)
                  </Label>
                  <Input
                    id="scan-plate"
                    type="file"
                    accept="image/*"
                    className="bg-white"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setLoading(true);
                      const [uploadedUrl, res] = await Promise.all([
                        uploadVerificationImage("vehicle-reg", file),
                        extractInfoFromImage(file, "VEHICLE_PLATE"),
                      ]);
                      setVehicleRegUrl(uploadedUrl);
                      if (res.ok && res.data) {
                        if (res.data.licensePlate) setLicensePlate(res.data.licensePlate);
                        if (res.data.vehicleDesc) {
                          const parts = res.data.vehicleDesc.trim().split(/\s+/);
                          if (parts.length >= 2) {
                            setVehicleColor(parts.pop() || "");
                            setVehicleType(parts.join(" "));
                          } else {
                            setVehicleType(res.data.vehicleDesc.trim());
                          }
                        }
                      }
                      setNotice(
                        `${res.message} Ảnh Cà vẹt xe đã được đính kèm cho Cán bộ duyệt.`
                      );
                      setLoading(false);
                    }}
                  />
                  {vehicleRegUrl && (
                    <div className="mt-2 flex items-center gap-3 rounded-[10px] border border-[#C3EAE0] bg-white p-2">
                      <img
                        src={vehicleRegUrl}
                        alt="Ảnh Cà vẹt xe đã tải lên"
                        className="h-14 w-20 rounded-[6px] border border-[#DCE5EE] object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-semibold text-[#008F78]">
                          Đã đính kèm ảnh Cà vẹt xe
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setVehicleRegUrl(null)}
                        className="text-[11.5px] font-semibold text-[#C8434A] hover:underline"
                      >
                        Xóa
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="vehicle-type">Loại xe *</Label>
                    <Input
                      id="vehicle-type"
                      required={isDriver}
                      value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value)}
                      placeholder="Honda Vision / Wave Alpha"
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vehicle-color">Màu sắc *</Label>
                    <Input
                      id="vehicle-color"
                      required={isDriver}
                      value={vehicleColor}
                      onChange={(e) => setVehicleColor(e.target.value)}
                      placeholder="Trắng / Đen nhám"
                      className="bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="license-plate">Biển số xe *</Label>
                    <Input
                      id="license-plate"
                      required={isDriver}
                      value={licensePlate}
                      onChange={(e) => setLicensePlate(e.target.value)}
                      placeholder="59X1-123.45"
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vehicle-reg-number">Số GCN đăng ký xe *</Label>
                    <Input
                      id="vehicle-reg-number"
                      required={isDriver}
                      value={vehicleRegNumber}
                      onChange={(e) => setVehicleRegNumber(e.target.value)}
                      placeholder="01234567"
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="driver-license-number">Số giấy phép lái xe *</Label>
                    <Input
                      id="driver-license-number"
                      required={isDriver}
                      value={driverLicenseNumber}
                      onChange={(e) => setDriverLicenseNumber(e.target.value)}
                      placeholder="790210012345"
                      className="bg-white"
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs font-medium text-[#182B43]">
                  <Checkbox
                    checked={driverSafetyPledged}
                    onChange={(e) => setDriverSafetyPledged(e.target.checked)}
                  />
                  <span>
                    Tôi cam kết có Giấy phép lái xe (A/A1), Giấy đăng ký xe và Bảo hiểm TNDS bắt buộc còn hiệu lực.
                  </span>
                </label>
              </div>
            )}
          </div>

          {/* Tuyên bố miễn trừ trách nhiệm */}
          <div className="space-y-2 rounded-[12px] bg-[#F2F6FA] p-3.5">
            <p className="text-xs font-bold text-[#182B43]">
              Quy chế hoạt động &amp; Tuyên bố miễn trừ trách nhiệm (Trung tâm Quản lý KTX)
            </p>
            <p className="text-xs leading-relaxed text-[#60758A]">
              Trung tâm Quản lý KTX chỉ cung cấp nền tảng kết nối thông tin nội bộ giữa sinh viên, không kinh doanh vận tải và không thu phí. Hai sinh viên tự nguyện thỏa thuận và chịu trách nhiệm về an toàn chuyến đi theo Luật Giao thông đường bộ.
            </p>
            <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-xs font-bold text-[#008F78]">
              <Checkbox
                checked={tosAccepted}
                onChange={(e) => setTosAccepted(e.target.checked)}
              />
              <span>
                Tôi đã đọc và đồng ý với Quy chế hoạt động của Trung tâm Quản lý KTX
              </span>
            </label>
          </div>

          <Button type="submit" disabled={loading} className="w-full">
            <Clock className="h-4 w-4" />
            {loading ? "Đang gửi hồ sơ..." : "Gửi hồ sơ & Chờ Cán bộ duyệt đăng ký"}
          </Button>
        </form>
      )}

      {/* ==================== BƯỚC CHỜ CÁN BỘ DUYỆT ==================== */}
      {step === "PENDING_APPROVAL" && (
        <div className="space-y-4 py-3 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#F4B942]/20 text-[#9A6B06]">
            <Clock className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-[#182B43]">
              Đã gửi hồ sơ đăng ký thành công!
            </h2>
            <p className="text-xs leading-relaxed text-[#60758A]">
              Tài khoản <strong>{email}</strong> của bạn đang ở trạng thái chờ <strong>Cán bộ quản lý KTX</strong> kiểm tra và phê duyệt. Ngay khi được duyệt, bạn có thể sử dụng đầy đủ tính năng đi chung xe.
            </p>
          </div>

          <Button
            type="button"
            disabled
            className="w-full cursor-default bg-[#F4B942]/25 text-[#9A6B06] hover:bg-[#F4B942]/25 disabled:opacity-100"
          >
            <Clock className="h-4 w-4" />
            Đang chờ Cán bộ duyệt đăng ký...
          </Button>

          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              if (onSuccess) onSuccess();
              else router.refresh();
            }}
            className="w-full"
          >
            Xem trạng thái phê duyệt tài khoản
          </Button>
        </div>
      )}

      {notice && (
        <div
          className={`rounded-[12px] p-3 text-xs font-semibold ${
            isError
              ? "border border-[#E76F75]/40 bg-[#E76F75]/10 text-[#C8434A]"
              : "bg-[#DDF5EF] text-[#087F72]"
          }`}
        >
          {notice}
        </div>
      )}
    </Card>
  );
}
