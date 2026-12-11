"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Phone, PhoneOff, User, Video } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getBrowserSessionUid } from "@/lib/local-browser-db";
import { sendMessage } from "@/lib/services/chat";
import {
  acceptCallAtomic,
  getOrCreateDeviceId,
  registerCurrentDevice,
  syncActiveCallState,
  transitionCallState,
  unregisterCurrentDevice,
  type CallType,
} from "@/lib/services/calls";
import { startRingtone, stopRingtone } from "@/lib/utils/sound";

interface IncomingCallPayload {
  callId?: string;
  conversationId: string;
  from: string;
  callerName?: string;
  callerAvatar?: string | null;
  callType?: CallType;
}

export function GlobalCallListener() {
  const router = useRouter();
  const pathname = usePathname();
  const [userId, setUserId] = useState<string | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallPayload | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const incomingRef = useRef<IncomingCallPayload | null>(null);

  useEffect(() => {
    incomingRef.current = incomingCall;
  }, [incomingCall]);

  // Tự ẩn popup nếu user đã điều hướng vào đúng phòng chat đó
  useEffect(() => {
    if (!incomingCall || !pathname?.includes("/chat")) return;
    if (
      typeof window !== "undefined" &&
      window.location.search.includes(incomingCall.conversationId)
    ) {
      stopRingtone();
      setIncomingCall(null);
    }
  }, [pathname, incomingCall]);

  // Theo dõi user hiện tại và đăng ký thiết bị trên mọi trang
  useEffect(() => {
    const localUid = getBrowserSessionUid();
    if (localUid) {
      setUserId(localUid);
      return;
    }

    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data.user?.id) {
        setUserId(data.user.id);
        void registerCurrentDevice();
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const uid = session?.user?.id ?? null;
      setUserId(uid);
      if (uid) {
        void registerCurrentDevice();
      } else if (event === "SIGNED_OUT") {
        void unregisterCurrentDevice();
      }
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [pathname]);

  // Lắng nghe cuộc gọi đến toàn cục (Realtime bảng calls + Broadcast đa thiết bị)
  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    const myDeviceId = getOrCreateDeviceId();

    const showIncomingPopup = (payload: IncomingCallPayload) => {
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

      const isSameCall =
        incomingRef.current &&
        ((payload.callId && incomingRef.current.callId === payload.callId) ||
          incomingRef.current.conversationId === payload.conversationId);

      setIncomingCall((prev) => ({
        callId: payload.callId || prev?.callId,
        conversationId: payload.conversationId,
        from: payload.from,
        callerName: payload.callerName || prev?.callerName,
        callerAvatar: payload.callerAvatar ?? prev?.callerAvatar,
        callType: payload.callType || prev?.callType || "audio",
      }));

      if (!isSameCall) {
        startRingtone();
        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          try {
            const label =
              payload.callType === "video" ? "Cuộc gọi video đến" : "Cuộc gọi thoại đến";
            const notif = new Notification(`📞 ${label} — KTXGo`, {
              body: `${payload.callerName || "Bạn đồng hành"} đang gọi cho bạn. Nhấn để nghe máy.`,
              tag: `ktxgo-call-${payload.callId || payload.conversationId}`,
              requireInteraction: true,
            });
            notif.onclick = () => {
              window.focus();
              notif.close();
              void handleAccept();
            };
          } catch {
            // Ignore restricted mobile notification errors
          }
        }
      }
    };

    // Đồng bộ lại trạng thái nếu user mới mở thiết bị thứ 2 hoặc vừa có mạng lại
    const syncNow = async () => {
      const active = await syncActiveCallState();
      if (active && active.receiver_id === userId && active.call_status === "ringing") {
        showIncomingPopup({
          callId: active.id,
          conversationId: active.conversation_id,
          from: active.caller_id,
          callerName: active.caller_name,
          callerAvatar: active.caller_avatar,
          callType: active.call_type,
        });
      }
    };
    void syncNow();

    const onVisibilityOrOnline = () => {
      if (document.visibilityState === "visible") {
        void registerCurrentDevice();
        void syncNow();
      }
    };
    window.addEventListener("online", onVisibilityOrOnline);
    document.addEventListener("visibilitychange", onVisibilityOrOnline);

    const broadcastChannel = supabase
      .channel(`user-call-${userId}`)
      .on("broadcast", { event: "incoming-call" }, ({ payload }) => {
        if (!payload?.conversationId || payload.from === userId) return;
        showIncomingPopup({
          callId: payload.callId,
          conversationId: payload.conversationId,
          from: payload.from,
          callerName: payload.callerName,
          callerAvatar: payload.callerAvatar,
          callType: payload.callType === "video" ? "video" : "audio",
        });
      })
      .on("broadcast", { event: "call-cancel" }, ({ payload }) => {
        if (
          incomingRef.current &&
          (payload?.callId === incomingRef.current.callId ||
            payload?.conversationId === incomingRef.current.conversationId)
        ) {
          stopRingtone();
          setIncomingCall(null);
        }
      })
      .subscribe();

    const dbCallChannel = supabase
      .channel(`db-calls-receiver-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "calls",
          filter: `receiver_id=eq.${userId}`,
        },
        async (payload) => {
          const row = payload.new as {
            id?: string;
            conversation_id?: string;
            caller_id?: string;
            call_type?: CallType;
            call_status?: string;
            accepted_device_id?: string | null;
          };
          if (!row?.id || !row?.conversation_id) return;

          if (row.call_status === "ringing" && row.caller_id) {
            const { data: callerProf } = await supabase
              .from("profiles")
              .select("full_name, avatar_url")
              .eq("id", row.caller_id)
              .maybeSingle();

            showIncomingPopup({
              callId: row.id,
              conversationId: row.conversation_id,
              from: row.caller_id,
              callerName: callerProf?.full_name || undefined,
              callerAvatar: callerProf?.avatar_url ?? null,
              callType: row.call_type === "video" ? "video" : "audio",
            });
            return;
          }

          if (
            row.call_status === "accepted" &&
            row.accepted_device_id &&
            row.accepted_device_id !== myDeviceId
          ) {
            stopRingtone();
            setIncomingCall(null);
            setSyncNotice("Cuộc gọi đã được tiếp nhận trên thiết bị khác.");
            setTimeout(() => setSyncNotice(null), 4000);
            return;
          }

          if (
            row.call_status &&
            ["rejected", "cancelled", "missed", "ended", "failed", "busy"].includes(
              row.call_status
            )
          ) {
            if (
              incomingRef.current &&
              (incomingRef.current.callId === row.id ||
                incomingRef.current.conversationId === row.conversation_id)
            ) {
              stopRingtone();
              setIncomingCall(null);
            }
          }
        }
      )
      .subscribe();

    const deviceSessionChannel = supabase
      .channel(`device-online-guard-${myDeviceId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "user_devices",
          filter: `device_id=eq.${myDeviceId}`,
        },
        async (payload) => {
          const row = payload.new as { is_online?: boolean; user_id?: string };
          if (row?.user_id === userId && row?.is_online === false) {
            stopRingtone();
            setIncomingCall(null);
            await supabase.auth.signOut();
            window.alert(
              "Tài khoản đang online trên thiết bị khác. Phiên trên thiết bị này đã tự động đăng xuất (chỉ cho phép online 1 thiết bị tại một thời điểm)."
            );
            window.location.href =
              process.env.NODE_ENV === "production" ? "/KTX.GO/" : "/";
          }
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener("online", onVisibilityOrOnline);
      document.removeEventListener("visibilitychange", onVisibilityOrOnline);
      stopRingtone();
      supabase.removeChannel(broadcastChannel);
      supabase.removeChannel(dbCallChannel);
      supabase.removeChannel(deviceSessionChannel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, router]);

  const handleAccept = async () => {
    const current = incomingRef.current;
    if (!current) return;
    stopRingtone();

    if (current.callId) {
      const res = await acceptCallAtomic(current.callId);
      if (!res.ok) {
        setIncomingCall(null);
        setSyncNotice(res.message);
        setTimeout(() => setSyncNotice(null), 4000);
        return;
      }
    }

    const id = current.conversationId;
    const callIdParam = current.callId ? `&callId=${current.callId}` : "";
    const typeParam = `&callType=${current.callType || "audio"}`;
    setIncomingCall(null);
    router.push(`/chat?id=${id}&acceptCall=1${callIdParam}${typeParam}`);
  };

  const handleReject = async () => {
    const current = incomingRef.current;
    if (!current) return;
    stopRingtone();
    const id = current.conversationId;
    const callId = current.callId;
    setIncomingCall(null);

    if (callId) {
      await transitionCallState(callId, "rejected", "receiver_rejected");
    }

    if (userId) {
      const supabase = createClient();
      const ch = supabase.channel(`webrtc-call-${id}`);
      ch.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          ch.send({
            type: "broadcast",
            event: "webrtc-signal",
            payload: { type: "call-end", callId, from: userId },
          });
          setTimeout(() => supabase.removeChannel(ch), 1200);
        }
      });
    }
    await sendMessage(id, "📞 Đã từ chối cuộc gọi");
  };

  return (
    <>
      {syncNotice && (
        <div className="pointer-events-none fixed inset-x-0 top-3 z-[95] flex justify-center px-4">
          <div className="rounded-full bg-[#182B43] px-4 py-2 text-xs font-semibold text-white shadow-lg">
            {syncNotice}
          </div>
        </div>
      )}

      {incomingCall && (
        <div className="pointer-events-none fixed inset-x-0 top-3 z-[90] flex justify-center px-3 sm:top-4 sm:justify-end sm:px-6">
          <div
            role="alert"
            className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-[18px] border-2 border-[#008F78] bg-[#0b2522] p-3.5 text-white shadow-2xl ring-4 ring-[#008F78]/25"
          >
            <div
              onClick={() => void handleAccept()}
              className="relative flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-[#008F78] text-white"
            >
              <span className="absolute h-12 w-12 animate-ping rounded-full bg-[#2dd4bf]/40" />
              {incomingCall.callerAvatar ? (
                <img
                  src={incomingCall.callerAvatar}
                  alt={incomingCall.callerName || "Người gọi"}
                  className="relative h-12 w-12 rounded-full object-cover"
                />
              ) : (
                <User className="relative h-6 w-6" />
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleAccept()}
              className="min-w-0 flex-1 text-left"
            >
              <p className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#5eead4]">
                {incomingCall.callType === "video" ? (
                  <>
                    <Video className="h-3 w-3" />
                    Cuộc gọi video đến
                  </>
                ) : (
                  <>
                    <Phone className="h-3 w-3" />
                    Cuộc gọi thoại đến
                  </>
                )}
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
                onClick={() => void handleReject()}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-600 text-white shadow-md transition hover:bg-rose-500 active:scale-95"
                title="Từ chối"
                aria-label="Từ chối cuộc gọi"
              >
                <PhoneOff className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void handleAccept()}
                className="flex h-10 w-10 animate-bounce items-center justify-center rounded-full bg-emerald-500 text-white shadow-md transition hover:bg-emerald-400 active:scale-95"
                title="Nghe máy"
                aria-label="Nghe máy"
              >
                {incomingCall.callType === "video" ? (
                  <Video className="h-4 w-4" />
                ) : (
                  <Phone className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
