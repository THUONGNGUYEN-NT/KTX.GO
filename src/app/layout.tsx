import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";
import { PwaRegister } from "@/components/PwaRegister";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const BASE_PATH = process.env.NODE_ENV === "production" ? "/KTX.GO" : "";

export const metadata: Metadata = {
  title: "KTXGo - Kết nối Bạn đồng hành Sinh viên KTX ĐHQG-HCM",
  description:
    "Nền tảng Web App / PWA kết nối đi chung xe máy nội khu Làng Đại học ĐHQG-HCM.",
  manifest: `${BASE_PATH}/manifest.json`,
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "KTXGo",
  },
};

export const viewport: Viewport = {
  themeColor: "#008F78",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={beVietnamPro.className}>
      <body className="min-h-screen bg-[#F0F5F9] text-[#182B43] font-normal antialiased">
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
