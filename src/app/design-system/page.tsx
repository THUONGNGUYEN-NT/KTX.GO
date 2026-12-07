"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Bike,
  Bot,
  Clock,
  HardHat,
  History,
  MapPin,
  MessageSquare,
  PlusCircle,
  Search,
  Star,
  User,
  Users,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";

const COLOR_TOKENS = [
  { name: "Primary – Xanh chủ đạo", hex: "#008F78", role: "Nút chính, thanh điều hướng, trạng thái đang chọn" },
  { name: "Primary Dark", hex: "#087F72", role: "Hover / Active button, chữ trên nền Mint" },
  { name: "Mint – Xanh nhạt", hex: "#DDF5EF", role: "Nền badge, vùng thông tin an toàn" },
  { name: "Background – Nền tổng thể", hex: "#F2F6FA", role: "Nền trang, khu vực nội dung" },
  { name: "Surface", hex: "#FFFFFF", role: "Thẻ nội dung (Card), thanh điều hướng, modal" },
  { name: "Navy – Màu chữ", hex: "#182B43", role: "Tiêu đề, nội dung quan trọng" },
  { name: "Text Secondary", hex: "#60758A", role: "Mô tả phụ, metadata, placeholder" },
  { name: "Accent – Vàng", hex: "#F4B942", role: "Đánh giá sao, điểm nhấn nhỏ" },
  { name: "Danger – Đỏ san hô", hex: "#E76F75", role: "Cảnh báo, hủy chuyến, lỗi" },
];

const SPACING_TOKENS = [
  { token: "4px", tw: "1", usage: "Khoảng cách icon – nhãn nhỏ" },
  { token: "8px", tw: "2", usage: "Khoảng cách giữa các badge / chip" },
  { token: "12px", tw: "3", usage: "Padding nội bộ khối route, khoảng cách trường form" },
  { token: "16px", tw: "4", usage: "Padding card trên mobile, khoảng cách giữa các card" },
  { token: "20px", tw: "5", usage: "Padding card trên desktop" },
  { token: "24px", tw: "6", usage: "Khoảng cách giữa các section chính" },
  { token: "32px", tw: "8", usage: "Khoảng thở lớn giữa các nhóm tài liệu" },
];

export default function DesignSystemPage() {
  const [sampleTab, setSampleTab] = useState("FEED");
  const [sampleChecked, setSampleChecked] = useState(true);

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-[#DCE5EE] bg-[#FFFFFF] p-5 shadow-[0_1px_3px_rgba(24,43,67,0.06)]">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#DCE5EE] bg-[#F0F5F9] text-[#182B43] transition-colors hover:bg-[#DDF5EF] hover:text-[#087F72]"
            aria-label="Quay lại KTXGo"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-[#182B43] sm:text-2xl">
                KTXGo Design System
              </h1>
              <Badge variant="mint">Modern Campus Mobility</Badge>
            </div>
            <p className="mt-0.5 text-xs text-[#60758A]">
              Hệ thống thiết kế phẳng, rõ ràng, dễ quét mắt • Be Vietnam Pro • Lucide Icons • Lưới 4px
            </p>
          </div>
        </div>
        <Link href="/">
          <Button variant="primary">Mở ứng dụng KTXGo</Button>
        </Link>
      </header>

      {/* 1. Color Tokens */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#182B43]">1. Bảng màu (Color Tokens)</h2>
          <p className="text-xs text-[#60758A]">
            Tập trung vào độ tương phản cao, không dùng glassmorphism hay gradient trang trí.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {COLOR_TOKENS.map((c) => (
            <Card key={c.hex} className="space-y-3 p-4">
              <div
                className="h-14 w-full rounded-[10px] border border-[#DCE5EE]"
                style={{ backgroundColor: c.hex }}
              />
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-[#182B43]">{c.name}</p>
                  <code className="rounded bg-[#F0F5F9] px-1.5 py-0.5 text-[11px] font-semibold text-[#60758A]">
                    {c.hex}
                  </code>
                </div>
                <p className="mt-1 text-xs text-[#60758A]">{c.role}</p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* 2. Typography Scale */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[#182B43]">
          2. Thang chữ (Typography Scale — Be Vietnam Pro)
        </h2>
        <Card className="divide-y divide-[#E2E8F0]">
          <div className="flex flex-wrap items-baseline justify-between gap-2 py-3 first:pt-0">
            <p className="text-2xl font-bold tracking-tight text-[#182B43]">
              Display / Tiêu đề trang (24px • Bold)
            </p>
            <span className="text-xs text-[#60758A]">24px / 32px • 700</span>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 py-3">
            <p className="text-lg font-bold text-[#182B43]">
              Section Title / Tiêu đề khối (18px • Bold)
            </p>
            <span className="text-xs text-[#60758A]">18px / 28px • 700</span>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 py-3">
            <p className="text-base font-semibold text-[#182B43]">
              Card Title / Điểm đón → Điểm đến (16px • SemiBold)
            </p>
            <span className="text-xs text-[#60758A]">16px / 24px • 600</span>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 py-3">
            <p className="text-sm font-normal text-[#182B43]">
              Body / Nội dung chính, thông tin nhập liệu, ghi chú chuyến đi (14px • Regular)
            </p>
            <span className="text-xs text-[#60758A]">14px / 20px • 400</span>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 py-3 last:pb-0">
            <p className="text-xs font-medium text-[#60758A]">
              Caption &amp; Meta / Trường học, đánh giá, thông tin phụ (12px • Medium)
            </p>
            <span className="text-xs text-[#60758A]">12px / 16px • 500</span>
          </div>
        </Card>
      </section>

      {/* 3. Spacing & Grid */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-[#182B43]">
            3. Spacing Scale (Bội số 4px)
          </h2>
          <div className="space-y-2.5">
            {SPACING_TOKENS.map((s) => (
              <div key={s.token} className="flex items-center gap-3 text-xs">
                <code className="w-10 shrink-0 font-bold text-[#008F78]">{s.token}</code>
                <div
                  className="h-3 rounded bg-[#008F78]"
                  style={{ width: s.token }}
                />
                <span className="text-[#60758A]">{s.usage}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-base font-bold text-[#182B43]">
            4. Lưới &amp; Bo góc (Grid &amp; Radii)
          </h2>
          <ul className="space-y-2 text-xs text-[#60758A]">
            <li>
              <strong className="text-[#182B43]">Container tối đa:</strong>{" "}
              <code>1024px (max-w-5xl)</code>, padding ngang <code>16px</code> (mobile) / <code>24px</code> (desktop).
            </li>
            <li>
              <strong className="text-[#182B43]">Desktop Feed Grid:</strong>{" "}
              12 cột — Bộ lọc cố định <code>4 cột</code> bên trái, Danh sách thẻ chuyến <code>8 cột</code> bên phải.
            </li>
            <li>
              <strong className="text-[#182B43]">Bo góc chuẩn:</strong>{" "}
              Card <code>16px</code>, Button &amp; Input <code>10px–12px</code>, Badge <code>8px</code>.
            </li>
            <li>
              <strong className="text-[#182B43]">Shadow nhẹ:</strong>{" "}
              <code>0 1px 3px rgba(24,43,67,0.06)</code>, không đổ bóng đậm hay hiệu ứng 3D.
            </li>
          </ul>
          <div className="grid grid-cols-12 gap-1 pt-2">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="flex h-8 items-center justify-center rounded-[6px] bg-[#DDF5EF] text-[10px] font-bold text-[#087F72]"
              >
                {i + 1}
              </div>
            ))}
          </div>
        </Card>
      </section>

      {/* 5. Interactive Components */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[#182B43]">
          5. Thành phần UI &amp; Trạng thái tương tác
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className="space-y-4">
            <h3 className="text-sm font-bold text-[#182B43]">Buttons &amp; Badges</h3>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary">Primary (#008F78)</Button>
              <Button variant="secondary">Mint Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="subtle">Subtle</Button>
              <Button variant="danger">Danger</Button>
              <Button variant="primary" disabled>
                Disabled
              </Button>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-[#E2E8F0] pt-3">
              <Badge variant="mint">0đ • Miễn phí</Badge>
              <Badge variant="primary">Còn 1 chỗ</Badge>
              <Badge variant="neutral">Có mũ phụ</Badge>
              <Badge variant="warning">Sắp khởi hành</Badge>
              <Badge variant="danger">Hủy sát giờ</Badge>
            </div>
          </Card>

          <Card className="space-y-3">
            <h3 className="text-sm font-bold text-[#182B43]">Form Controls (Focus / Hover)</h3>
            <div className="space-y-1">
              <Label htmlFor="ds-input">Điểm đón tham khảo</Label>
              <Input id="ds-input" placeholder="Nhập hoặc chọn điểm đón..." />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ds-select">Khung giờ khởi hành</Label>
              <Select id="ds-select" defaultValue="MORNING">
                <option value="MORNING">Ca sáng (06:00 - 09:30)</option>
                <option value="NOON">Ca trưa (11:00 - 13:30)</option>
                <option value="AFTERNOON">Ca chiều (14:00 - 18:00)</option>
              </Select>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#182B43]">
              <Checkbox
                checked={sampleChecked}
                onChange={(e) => setSampleChecked(e.target.checked)}
              />
              <span>Chỉ hiện Chủ xe cùng giới tính</span>
            </label>
          </Card>
        </div>
      </section>

      {/* 6. Navigation & Ride Card Specimen */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[#182B43]">
          6. Mẫu Thanh điều hướng &amp; Thẻ Chuyến đi
        </h2>

        <Card className="p-2">
          <div className="grid grid-cols-3 gap-1 sm:grid-cols-6">
            {[
              { id: "FEED", label: "Tìm chuyến", icon: Search },
              { id: "CREATE", label: "Đăng chuyến", icon: PlusCircle },
              { id: "INBOX", label: "Chat", icon: MessageSquare },
              { id: "HISTORY", label: "Lịch sử", icon: History },
              { id: "AI", label: "Trợ lý AI", icon: Bot },
              { id: "PROFILE", label: "Cá nhân", icon: User },
            ].map((item) => {
              const Icon = item.icon;
              const active = sampleTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSampleTab(item.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] px-3 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[#008F78] text-[#FFFFFF]"
                      : "text-[#60758A] hover:bg-[#DDF5EF] hover:text-[#087F72]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Specimen Ride Card */}
          <Card className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#DDF5EF] text-sm font-bold text-[#087F72]">
                  M
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-[#182B43]">Minh Anh</span>
                    <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#182B43]">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      5.0
                    </span>
                  </div>
                  <p className="text-xs text-[#60758A]">ĐH Kinh tế - Luật (UEL)</p>
                </div>
              </div>
              <Badge variant="mint" className="px-3 py-1.5 text-xs font-bold">
                10.000đ
              </Badge>
            </div>

            <div className="rounded-[12px] border border-[#DCE5EE] bg-[#F0F5F9] p-3">
              <div className="mb-2 flex items-center justify-between text-xs font-bold text-[#087F72]">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" />
                  06:45 • Hôm nay
                </span>
                <span className="inline-flex items-center gap-1 text-[#182B43]">
                  <Users className="h-3.5 w-3.5 text-[#008F78]" />
                  Còn 1 chỗ
                </span>
              </div>
              <div className="relative space-y-2 pl-5 text-sm font-semibold text-[#182B43]">
                <span className="absolute left-1 top-1.5 h-2.5 w-2.5 rounded-full bg-[#008F78]" />
                <span className="absolute bottom-3 left-[8px] top-4 w-px border-l border-dashed border-[#94A3B8]" />
                <MapPin className="absolute bottom-0.5 left-0 h-4 w-4 text-[#087F72]" />
                <p>Cổng chính KTX Khu B (Trạm xe buýt)</p>
                <p>ĐH Kinh tế - Luật (UEL) - Cổng Quốc lộ 1A</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[#60758A]">
              <span className="inline-flex items-center gap-1">
                <Bike className="h-3.5 w-3.5" /> Vision Trắng • 59X1-888.12
              </span>
              <span>•</span>
              <span className="inline-flex items-center gap-1 text-[#087F72] font-medium">
                <HardHat className="h-3.5 w-3.5" /> Có mũ phụ
              </span>
            </div>

            <Button variant="primary" className="w-full">
              Nhắn tin / Trao đổi
            </Button>
          </Card>

          {/* Specimen States: Loading & Error */}
          <div className="space-y-4">
            <Card className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#60758A]">
                Trạng thái Đang tải (Skeleton)
              </p>
              <div className="animate-pulse space-y-2.5">
                <div className="h-4 w-1/3 rounded bg-[#E2E8F0]" />
                <div className="h-14 w-full rounded-[12px] bg-[#F0F5F9]" />
                <div className="h-9 w-full rounded-[10px] bg-[#E2E8F0]" />
              </div>
            </Card>

            <Card className="flex items-start gap-3 border-[#FECACA] bg-[#FEE2E2]/50">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" />
              <div>
                <p className="text-xs font-bold text-[#B91C1C]">
                  Trạng thái Lỗi kết nối
                </p>
                <p className="mt-0.5 text-xs text-[#60758A]">
                  Không thể tải danh sách chuyến đi. Vui lòng kiểm tra mạng và thử lại.
                </p>
              </div>
            </Card>
          </div>
        </div>
      </section>
    </main>
  );
}
