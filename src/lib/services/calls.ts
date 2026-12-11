import { createClient } from "@/lib/supabase/client";
import { getBrowserSessionUid } from "@/lib/local-browser-db";
import type { ActionResult } from "@/lib/services/auth";

export type CallType = "audio" | "video";

export type CallStatus =
  | "initiating"
  | "ringing"
  | "accepted"
  | "connecting"
  | "connected"
  | "rejected"
  | "busy"
  | "missed"
  | "cancelled"
  | "failed"
  | "ended";

export interface CallRecord {
  id: string;
  conversation_id: string;
  caller_id: string;
  receiver_id: string;
  call_type: CallType;
  call_status: CallStatus;
  caller_device_id?: string | null;
  accepted_device_id?: string | null;
  ended_by?: string | null;
  ended_reason?: string | null;
  created_at: string;
  ringing_at?: string | null;
  accepted_at?: string | null;
  connected_at?: string | null;
  ended_at?: string | null;
  duration_seconds: number;
  caller_name?: string;
  caller_avatar?: string | null;
  receiver_name?: string;
  receiver_avatar?: string | null;
}

export const TERMINAL_CALL_STATUSES: ReadonlySet<CallStatus> = new Set([
  "rejected",
  "busy",
  "missed",
  "cancelled",
  "failed",
  "ended",
]);

const VALID_TRANSITIONS: Record<CallStatus, CallStatus[]> = {
  initiating: ["ringing", "busy", "cancelled", "missed", "failed"],
  ringing: ["accepted", "rejected", "cancelled", "missed", "busy", "failed"],
  accepted: ["connecting", "connected", "ended", "failed"],
  connecting: ["connected", "ended", "failed"],
  connected: ["ended", "failed"],
  rejected: [],
  busy: [],
  missed: [],
  cancelled: [],
  failed: [],
  ended: [],
};

export function canTransitionCallStatus(from: CallStatus, to: CallStatus): boolean {
  if (from === to) return true;
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

const DEVICE_ID_KEY = "ktxgo_device_id";

export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "server-device";
  let id = window.localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export async function registerCurrentDevice(): Promise<void> {
  if (typeof window === "undefined" || getBrowserSessionUid()) return;
  try {
    const supabase = createClient();
    const deviceId = getOrCreateDeviceId();
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    await supabase.rpc("register_user_device", {
      p_device_id: deviceId,
      p_platform: isMobile ? "mobile-web" : "desktop-web",
      p_user_agent: navigator.userAgent.slice(0, 180),
    });
  } catch {
    // Non-blocking if migration 0002 is not yet applied
  }
}

export async function unregisterCurrentDevice(): Promise<void> {
  if (typeof window === "undefined" || getBrowserSessionUid()) return;
  try {
    const supabase = createClient();
    await supabase.rpc("unregister_user_device", {
      p_device_id: getOrCreateDeviceId(),
    });
  } catch {
    // Non-blocking
  }
}

export async function initiateCall(
  conversationId: string,
  callType: CallType
): Promise<ActionResult<{ callId: string; status: CallStatus }>> {
  const deviceId = getOrCreateDeviceId();
  if (getBrowserSessionUid()) {
    const fakeId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `local-call-${Date.now()}`;
    return {
      ok: true,
      message: "Đang đổ chuông...",
      data: { callId: fakeId, status: "ringing" },
    };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc("initiate_call", {
    p_conversation_id: conversationId,
    p_call_type: callType,
    p_device_id: deviceId,
  });

  if (error) {
    // Fallback nhẹ nếu DB chưa chạy migration 0002_call_system.sql
    if (/function .*initiate_call.* does not exist/i.test(error.message)) {
      const fallbackId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `fallback-${Date.now()}`;
      return {
        ok: true,
        message: "Đang đổ chuông...",
        data: { callId: fallbackId, status: "ringing" },
      };
    }
    return { ok: false, message: error.message };
  }

  const res = data as {
    ok?: boolean;
    status?: CallStatus | string;
    call_id?: string;
    message?: string;
  } | null;

  if (!res?.ok || !res.call_id) {
    return {
      ok: false,
      message: res?.message || "Không thể khởi tạo cuộc gọi.",
      data: res?.call_id
        ? { callId: res.call_id, status: (res.status as CallStatus) || "failed" }
        : undefined,
    };
  }

  return {
    ok: true,
    message: "Đang đổ chuông...",
    data: { callId: res.call_id, status: "ringing" },
  };
}

export async function acceptCallAtomic(
  callId: string
): Promise<ActionResult<{ status: string }>> {
  if (!callId || getBrowserSessionUid() || callId.startsWith("fallback-")) {
    return { ok: true, message: "OK", data: { status: "accepted" } };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc("accept_call", {
    p_call_id: callId,
    p_device_id: getOrCreateDeviceId(),
  });

  if (error) {
    if (/function .*accept_call.* does not exist/i.test(error.message)) {
      return { ok: true, message: "OK", data: { status: "accepted" } };
    }
    return { ok: false, message: error.message };
  }

  const res = data as { ok?: boolean; status?: string; message?: string } | null;
  if (!res?.ok) {
    return {
      ok: false,
      message: res?.message || "Không thể nhận cuộc gọi.",
      data: { status: res?.status || "failed" },
    };
  }
  return { ok: true, message: "Đã nhận cuộc gọi.", data: { status: res.status || "accepted" } };
}

export async function transitionCallState(
  callId: string,
  nextStatus: CallStatus,
  reason?: string
): Promise<ActionResult<{ status: CallStatus; durationSeconds: number }>> {
  if (!callId || getBrowserSessionUid() || callId.startsWith("fallback-")) {
    return {
      ok: true,
      message: "OK",
      data: { status: nextStatus, durationSeconds: 0 },
    };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc("transition_call_state", {
    p_call_id: callId,
    p_next_status: nextStatus,
    p_reason: reason || null,
  });

  if (error) {
    return { ok: false, message: error.message };
  }

  const res = data as {
    ok?: boolean;
    status?: CallStatus;
    duration_seconds?: number;
    message?: string;
  } | null;

  if (!res?.ok) {
    return { ok: false, message: res?.message || "Không thể cập nhật trạng thái cuộc gọi." };
  }

  return {
    ok: true,
    message: "OK",
    data: {
      status: res.status || nextStatus,
      durationSeconds: Number(res.duration_seconds || 0),
    },
  };
}

export async function syncActiveCallState(): Promise<CallRecord | null> {
  if (getBrowserSessionUid()) return null;
  try {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("sync_active_call_state");
    if (error) return null;
    const res = data as { ok?: boolean; call?: CallRecord | null } | null;
    return res?.call ?? null;
  } catch {
    return null;
  }
}

export async function fetchCallHistory(limit = 50): Promise<{
  currentUserId: string | null;
  calls: CallRecord[];
}> {
  if (getBrowserSessionUid()) {
    return { currentUserId: getBrowserSessionUid(), calls: [] };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { currentUserId: null, calls: [] };

  const { data, error } = await supabase
    .from("calls")
    .select(
      `
      id, conversation_id, caller_id, receiver_id, call_type, call_status,
      created_at, accepted_at, connected_at, ended_at, ended_reason, duration_seconds,
      caller:profiles!calls_caller_id_fkey(full_name, avatar_url),
      receiver:profiles!calls_receiver_id_fkey(full_name, avatar_url)
    `
    )
    .or(`caller_id.eq.${user.id},receiver_id.eq.${user.id}`)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error || !data) {
    return { currentUserId: user.id, calls: [] };
  }

  const calls: CallRecord[] = data.map((row) => {
    const caller = row.caller as unknown as { full_name?: string; avatar_url?: string | null } | null;
    const receiver = row.receiver as unknown as { full_name?: string; avatar_url?: string | null } | null;
    return {
      id: row.id,
      conversation_id: row.conversation_id,
      caller_id: row.caller_id,
      receiver_id: row.receiver_id,
      call_type: row.call_type as CallType,
      call_status: row.call_status as CallStatus,
      created_at: row.created_at,
      accepted_at: row.accepted_at,
      connected_at: row.connected_at,
      ended_at: row.ended_at,
      ended_reason: row.ended_reason,
      duration_seconds: row.duration_seconds,
      caller_name: caller?.full_name || "Người gọi",
      caller_avatar: caller?.avatar_url ?? null,
      receiver_name: receiver?.full_name || "Người nhận",
      receiver_avatar: receiver?.avatar_url ?? null,
    };
  });

  return { currentUserId: user.id, calls };
}

export async function fetchIceServers(): Promise<{
  iceServers: RTCIceServer[];
  hasTurn: boolean;
}> {
  const defaultStun: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];
  try {
    const supabase = createClient();
    const { data, error } = await supabase.functions.invoke("ice-servers");
    if (!error && Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
      return {
        iceServers: data.iceServers as RTCIceServer[],
        hasTurn: Boolean(data.hasTurn),
      };
    }
  } catch {
    // Fallback to STUN
  }
  return { iceServers: defaultStun, hasTurn: false };
}
