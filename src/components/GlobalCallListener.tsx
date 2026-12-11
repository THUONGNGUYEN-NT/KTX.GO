"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Phone, PhoneOff, User } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getBrowserSessionUid } from "@/lib/local-browser-db";
import { sendMessage } from "@/lib/services/chat";
import { startRingtone, stopRingtone } from "@/lib/utils/sound";

interface IncomingCallPayload {
  conversationId: string;
  from: string;
  callerName?: string;
}

export function GlobalCallListener() {
  const router = useRouter();
  const pathname = usePathname();
  const [userId, setUserId] = useState<string | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallPayload | null>(null);
  const incomingRef = useRef<IncomingCallPayload | null>(null);

  useEffect(() => {
    incomingRef.current = incomingCall;
  }, [incomingCall]);

  // Theo dõi user hiện tại trên mọi trang
  useEffect(() => {
    const localUid = getBrowserSessionUid();
    if (localUid) {
      setUserId(localUid);
      return;
    }

    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data.user?.id) setUserId(data.user.id);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [pathname]);

  // Lắng nghe cuộc gọi đến toàn cục (nhảy popup + thông báo trình duyệt ở mọi màn hình)
  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`user-call-${userId}`)
      .on("broadcast", { event: "incoming-call" }, ({ payload }) => {
        if (!payload?.conversationId || payload.from === userId) return;

        // Nếu đang ở đúng phòng chat đó rồi thì ChatRoom tự xử lý
        const currentUrl =
          typeof window !== "undefined"
            ? `${window.location.pathname}${window.location.search}`
            : "";
        if (
          currentUrl.includes("/chat") &&
          currentUrl.includes(payload.conversationId)
        ) {
          return;
        }

        const isNewCall =
          !incomingRef.current ||
          incomingRef.current.conversationId !== payload.conversationId;

        setIncomingCall({
          conversationId: payload.conversationId,
          from: payload.from,
          callerName: payload.callerName,
        });

        if (isNewCall) {
          startRingtone();

          // Bắn thông báo trình duyệt nếu đã cấp quyền để không bị miss khi đang ở tab khác
          if (
            typeof window !== "undefined" &&
            "Notification" in window &&
            Notification.permission === "granted"
          ) {
            try {
              const notif = new Notification("📞 Cuộc gọi thoại đến — KTXGo", {
                body: `${payload.callerName || "Bạn đồng hành"} đang gọi cho bạn. Nhấn để nghe máy ngay.`,
                tag: `ktxgo-call-${payload.conversationId}`,
                requireInteraction: true,
              });
              notif.onclick = () => {
                window.focus();
                notif.close();
                stopRingtone();
                const id = payload.conversationId;
                setIncomingCall(null);
                router.push(`/chat?id=${id}&acceptCall=1`);
              };
            } catch {
              // Ignore notification error on restricted mobile browsers
            }
          }
        }
      })
      .on("broadcast", { event: "call-cancel" }, ({ payload }) => {
        if (
          incomingRef.current &&
          payload?.conversationId === incomingRef.current.conversationId
        ) {
          stopRingtone();
          setIncomingCall(null);
        }
      })
      .subscribe();

    return () => {
      stopRingtone();
      supabase.removeChannel(channel);
    };
  }, [userId, router]);

  if (!incomingCall) return null;

  const handleAccept = () => {
    stopRingtone();
    const id = incomingCall.conversationId;
    setIncomingCall(null);
    router.push(`/chat?id=${id}&acceptCall=1`);
  };

  const handleReject = async () => {
    stopRingtone();
    const id = incomingCall.conversationId;
    setIncomingCall(null);
    if (userId) {
      const supabase = createClient();
      const ch = supabase.channel(`webrtc-call-${id}`);
      ch.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          ch.send({
            type: "broadcast",
            event: "webrtc-signal",
            payload: { type: "call-end", from: userId },
          });
          setTimeout(() => supabase.removeChannel(ch), 1200);
        }
      });
    }
    await sendMessage(id, "📞 Đã từ chối cuộc gọi thoại");
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[90] flex justify-center px-3 sm:top-4 sm:justify-end sm:px-6">
      <div
        role="alert"
        className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-[18px] border-2 border-[#008F78] bg-[#0b2522] p-3.5 text-white shadow-2xl ring-4 ring-[#008F78]/25"
      >
        <div
          onClick={handleAccept}
          className="relative flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#008F78] text-white"
        >
          <span className="absolute h-12 w-12 animate-ping rounded-full bg-[#2dd4bf]/40" />
          <User className="relative h-6 w-6" />
        </div>

        <button
          type="button"
          onClick={handleAccept}
          className="min-w-0 flex-1 text-left"
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#5eead4]">
            Cuộc gọi thoại đến
          </p>
          <p className="truncate text-[14px] font-bold text-white">
            {incomingCall.callerName || "Bạn đồng hành KTXGo"}
          </p>
          <p className="truncate text-[11.5px] text-slate-300">
            Nhấn để mở phòng chat &amp; nghe máy
          </p>
        </button>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleReject}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-600 text-white shadow-md transition hover:bg-rose-500 active:scale-95"
            title="Từ chối"
            aria-label="Từ chối cuộc gọi"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleAccept}
            className="flex h-10 w-10 animate-bounce items-center justify-center rounded-full bg-emerald-500 text-white shadow-md transition hover:bg-emerald-400 active:scale-95"
            title="Nghe máy"
            aria-label="Nghe máy"
          >
            <Phone className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
