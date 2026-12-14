import type { Metadata, Viewport } from "next";
import "./globals.css";
import { PwaRegister } from "@/components/PwaRegister";
import { ThemeInitializer } from "@/components/ThemeSwitcher";
import { GlobalCallListener } from "@/components/GlobalCallListener";

const BASE_PATH = process.env.NODE_ENV === "production" ? "/KTX.GO" : "";

export const metadata: Metadata = {
  title: "KTXGo - Cùng đi xa hơn trong Làng Đại học",
  description:
    "Nền tảng Web App / PWA kết nối đi chung xe máy nội khu Làng Đại học ĐHQG-HCM.",
  manifest: `${BASE_PATH}/manifest.json`,
  icons: {
    icon: `${BASE_PATH}/images/ktxgo-logo.jpg`,
    apple: `${BASE_PATH}/images/ktxgo-logo.jpg`,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "KTXGo",
  },
};

export const viewport: Viewport = {
  themeColor: "#1264A3",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-[#F2F6FA] text-[#182B43] font-normal antialiased">
        <ThemeInitializer />
        <PwaRegister />
        <GlobalCallListener />
        {children}
      </body>
    </html>
  );
}
