import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Inter } from "next/font/google";
import "./globals.css";
import { PwaRegister } from "@/components/PwaRegister";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam-pro",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const BASE_PATH = process.env.NODE_ENV === "production" ? "/KTX.GO" : "";

export const metadata: Metadata = {
  title: "KTXGo - Cùng đi xa hơn trong Làng Đại học",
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
    <html lang="vi" className={`${beVietnamPro.variable} ${inter.variable}`}>
      <body className="min-h-screen bg-[#F2F6FA] text-[#182B43] font-normal antialiased">
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
