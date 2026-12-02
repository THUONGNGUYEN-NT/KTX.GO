"use client";

import { useState } from "react";
import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushSubscribeButton() {
  const [status, setStatus] = useState<string | null>(null);

  const handleEnablePush = async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setStatus("Trình duyệt không hỗ trợ Web Push.");
      return;
    }

    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidKey) {
      setStatus("Chưa cấu hình NEXT_PUBLIC_VAPID_PUBLIC_KEY trong biến môi trường.");
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("Bạn đã từ chối quyền nhận thông báo.");
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });

      const json = subscription.toJSON();
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user || !json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        setStatus("Không thể lưu đăng ký thông báo.");
        return;
      }

      const { error } = await supabase.from("push_subscriptions").upsert(
        {
          user_id: user.id,
          endpoint: json.endpoint,
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
        },
        { onConflict: "endpoint" }
      );

      if (error) {
        setStatus(error.message);
        return;
      }

      setStatus("Đã bật Web Push báo tin nhắn mới!");
    } catch {
      setStatus("Lỗi khi đăng ký Web Push.");
    }
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        variant="secondary"
        onClick={handleEnablePush}
        className="px-3 py-1.5"
      >
        <Bell className="h-3.5 w-3.5" />
        Bật thông báo Web Push
      </Button>
      {status && <p className="text-xs font-normal text-[#475569]">{status}</p>}
    </div>
  );
}
