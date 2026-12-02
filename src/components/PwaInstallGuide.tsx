"use client";

import { useEffect, useState } from "react";
import { Download, Smartphone } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function PwaInstallGuide() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (window.matchMedia("(display-mode: standalone)").matches) {
      setIsStandalone(true);
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) {
      setShowSteps(true);
      return;
    }

    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setNotice("Đã thêm KTXGo ra màn hình chính!");
      setDeferredPrompt(null);
    } else {
      setShowSteps(true);
    }
  };

  if (isStandalone) {
    return null;
  }

  return (
    <Card className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-sm font-bold text-[#0f172a]">
            Cài đặt KTXGo ra màn hình chính
          </p>
          <p className="text-xs font-normal text-[#475569]">
            Mở nhanh như ứng dụng di động và nhận thông báo Web Push giờ cao điểm.
          </p>
        </div>
        <Smartphone className="h-5 w-5 shrink-0 text-[#0f766e]" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Button onClick={handleInstallClick} className="w-full">
            <Download className="h-4 w-4" />
            {deferredPrompt ? "Cài đặt ngay" : "Cài trên máy"}
          </Button>
          <p className="text-xs font-normal text-[#475569]">
            Hỗ trợ Android Chrome và iOS Safari.
          </p>
        </div>

        <div className="space-y-1">
          <Button
            variant="subtle"
            onClick={() => setShowSteps(!showSteps)}
            className="w-full"
          >
            {showSteps ? "Ẩn hướng dẫn" : "Xem hướng dẫn"}
          </Button>
          <p className="text-xs font-normal text-[#475569]">
            Các bước thêm icon thủ công.
          </p>
        </div>
      </div>

      {showSteps && (
        <div className="space-y-2 rounded-lg bg-[#f1f5f9] p-3">
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#0f172a]">
              Trên iPhone / iPad (Safari):
            </p>
            <p className="text-xs font-normal text-[#475569]">
              1. Bấm biểu tượng Chia sẻ (hình vuông mũi tên lên) ở thanh dưới cùng.
            </p>
            <p className="text-xs font-normal text-[#475569]">
              2. Chọn Thêm vào MH chính (Add to Home Screen) rồi bấm Thêm.
            </p>
          </div>

          <div className="space-y-1 pt-1">
            <p className="text-xs font-bold text-[#0f172a]">
              Trên Android (Chrome):
            </p>
            <p className="text-xs font-normal text-[#475569]">
              1. Bấm biểu tượng menu 3 chấm ở góc phải trên trình duyệt.
            </p>
            <p className="text-xs font-normal text-[#475569]">
              2. Chọn Cài đặt ứng dụng (hoặc Thêm vào màn hình chính).
            </p>
          </div>
        </div>
      )}

      {notice && (
        <div className="rounded-lg bg-[#ccf1eb] p-2.5 text-xs font-bold text-[#0f766e]">
          {notice}
        </div>
      )}
    </Card>
  );
}
