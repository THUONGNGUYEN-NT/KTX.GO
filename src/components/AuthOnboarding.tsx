"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Clock, ShieldCheck } from "lucide-react";
import {
  completeOnboarding,
  getKtxSyncedUserInfo,
  resetPasswordWithOtp,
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
  const [step, setStep] = useState<
    "LOGIN" | "OTP" | "FORGOT_PASSWORD" | "RESET_PASSWORD" | "ONBOARDING" | "PENDING_APPROVAL"
  >(initialStep);
  const [authMode, setAuthMode] = useState<"PASSWORD" | "OTP">("PASSWORD");
  const [email, setEmail] = useState(userEmail);
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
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
      if (onSuccess) {
        onSuccess();
      } else {
        router.refresh();
      }
    }
    setLoading(false);
  };

  const handleSendForgotOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setNotice(null);
    setIsError(false);
    const res = await sendStudentOtp(email);
    setIsError(!res.ok);
    setNotice(
      res.ok
        ? `Đã gửi mã OTP 6 số tới ${email.trim().toLowerCase()} để đặt lại mật khẩu (hiệu lực 5 phút).`
        : res.message
    );
    if (res.ok) {
      setOtp("");
      setNewPassword("");
      setConfirmNewPassword("");
      setOtpCooldown(60);
      setStep("RESET_PASSWORD");
    }
    setLoading(false);
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setIsError(false);
    if (newPassword.trim().length < 6) {
      setIsError(true);
      setNotice("Mật khẩu mới phải có ít nhất 6 ký tự.");
      return;
    }
    if (newPassword.trim() !== confirmNewPassword.trim()) {
      setIsError(true);
      setNotice("Xác nhận mật khẩu mới không khớp.");
      return;
    }
    setLoading(true);
    const res = await resetPasswordWithOtp(email, otp, newPassword);
    setIsError(!res.ok);
    setNotice(res.message);
    if (res.ok) {
      setPassword("");
      setOtp("");
      setNewPassword("");
      setConfirmNewPassword("");
      setAuthMode("PASSWORD");
      setStep("LOGIN");
    }
    setLoading(false);
  };

  const handleBackNavigation = async () => {
    setNotice(null);
    setIsError(false);
    if (step === "OTP" || step === "FORGOT_PASSWORD") {
      setStep("LOGIN");
      return;
    }
    if (step === "RESET_PASSWORD") {
      setStep("FORGOT_PASSWORD");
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
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="student-password">Mật khẩu</Label>
                <button
                  type="button"
                  onClick={() => {
                    setNotice(null);
                    setIsError(false);
                    setStep("FORGOT_PASSWORD");
                  }}
                  className="text-xs font-semibold text-[#008F78] hover:underline"
                >
                  Quên mật khẩu?
                </button>
              </div>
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

      {/* ==================== QUÊN MẬT KHẨU - GỬI OTP ==================== */}
      {step === "FORGOT_PASSWORD" && (
        <form onSubmit={handleSendForgotOtp} className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#182B43]">
              Quên mật khẩu
            </h2>
            <p className="mt-1 text-xs font-normal text-[#60758A]">
              Nhập Email sinh viên (<strong>.edu</strong>) của bạn. Hệ thống sẽ gửi mã OTP 6 chữ số để xác thực và đặt lại mật khẩu mới.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="forgot-email">Email sinh viên (.edu) *</Label>
            <Input
              id="forgot-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="mssv@gm.uit.edu.vn"
            />
          </div>

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Đang gửi mã OTP..." : "Gửi mã OTP đặt lại mật khẩu"}
          </Button>
        </form>
      )}

      {/* ==================== ĐẶT LẠI MẬT KHẨU BẰNG OTP ==================== */}
      {step === "RESET_PASSWORD" && (
        <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#182B43]">
              Đặt lại mật khẩu mới
            </h2>
            <p className="mt-1 text-xs font-normal text-[#60758A]">
              Nhập mã OTP 6 số đã gửi tới <strong>{email}</strong> và mật khẩu mới (tối thiểu 6 ký tự).
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reset-otp-code">Mã OTP (6 chữ số) *</Label>
            <Input
              id="reset-otp-code"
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="reset-new-pass">Mật khẩu mới *</Label>
              <Input
                id="reset-new-pass"
                type="password"
                minLength={6}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reset-confirm-pass">Nhập lại mật khẩu *</Label>
              <Input
                id="reset-confirm-pass"
                type="password"
                minLength={6}
                required
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Xác nhận mật khẩu"
              />
            </div>
          </div>

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Đang đặt lại mật khẩu..." : "Xác nhận OTP & Đặt lại mật khẩu"}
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
                  *Khai báo đầy đủ thông tin xe máy của bạn ngay tại đây để mở quyền đăng chuyến cho đi nhờ.
                </p>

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
            <ShieldCheck className="h-4 w-4" />
            {loading ? "Đang lưu thông tin..." : "Lưu thông tin & Vào hệ thống"}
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
