"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  clearConversationMessages,
  confirmTwoWayMatch,
  deleteMessage,
  loadOlderMessages,
  markConversationRead,
  sendMessage,
} from "@/lib/services/chat";
import {
  cancelConfirmedTrip,
  checkInAtPickup,
  completeTrip,
  reportNoShow,
  submitAppealReport,
  submitReview,
} from "@/lib/services/trips";
import { evaluateCancelTier, isWithinCheckinWindow } from "@/lib/utils/penalties";
import { LiveTripMap } from "@/components/LiveTripMap";
import { formatShortDateTime, getMatchStatusMeta } from "@/lib/utils/format";
import {
  playMessageSound,
  startRingbackTone,
  startRingtone,
  stopRingbackTone,
  stopRingtone,
} from "@/lib/utils/sound";
import { uploadChatImage } from "@/lib/utils/image-upload";
import { moderateContentWithAi } from "@/lib/services/ai";
import { triggerWebPush } from "@/lib/services/push";
import { calculateHaversineDistanceMeters } from "@/lib/utils/gps";
import {
  acceptCallAtomic,
  fetchIceServers,
  getOrCreateDeviceId,
  initiateCall,
  transitionCallState,
  type CallType,
} from "@/lib/services/calls";
import type { MatchStatus } from "@/types/database";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Phone,
  PhoneOff,
  Send,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Share2,
  ShieldAlert,
  Star,
  ImageIcon,
  Trash2,
  Mic,
  MicOff,
  Video,
  VideoOff,
  SwitchCamera,
  Minimize2,
  Maximize2,
  User,
  ThumbsUp,
  Copy,
  RotateCcw,
} from "lucide-react";

interface ChatMessage {
  id: string;
  sender_id: string;
  content: string | null;
  image_url: string | null;
  created_at: string;
}

interface ChatRoomProps {
  conversationId: string;
  currentUserId: string;
  currentUserName?: string;
  currentUserAvatar?: string | null;
  peerId: string;
  peerName?: string;
  peerAvatar?: string | null;
  isDriver: boolean;
  initialMessages: ChatMessage[];
  initialHasMoreOlder?: boolean;
  initialMatchStatus: MatchStatus;
  initialDriverConfirmedAt: string | null;
  initialPassengerConfirmedAt: string | null;
  initialDriverCheckinAt: string | null;
  initialPassengerCheckinAt: string | null;
  pickupName: string;
  pickupLat?: number;
  pickupLng?: number;
  dropoffName: string;
  dropoffLat?: number;
  dropoffLng?: number;
  departureTime: string;
  shareToken: string | null;
  autoAcceptCall?: boolean;
  initialCallId?: string | null;
  initialCallType?: CallType;
}

type CallState = "IDLE" | "CALLING" | "RINGING" | "CONNECTED";

const QUICK_REPLIES = [
  "Chuyến này còn chỗ không ạ?",
  "Có mũ bảo hiểm phụ không bạn?",
  "Mình gửi tiền xăng theo đề xuất nhé",
  "Mình đã tới điểm hẹn rồi ạ",
];

const SOS_CONTACTS = [
  { label: "An ninh Trật tự ĐHQG-HCM", phone: "02837242160" },
  { label: "Bảo vệ KTX Khu A", phone: "02837244200" },
  { label: "Bảo vệ KTX Khu B", phone: "02837244300" },
  { label: "Cảnh sát khu vực (113)", phone: "113" },
];

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function formatCallDurationText(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min} phút ${String(sec).padStart(2, "0")} giây`;
}

export function ChatRoom({
  conversationId,
  currentUserId,
  currentUserName = "Bạn",
  currentUserAvatar = null,
  peerId,
  peerName = "Bạn đồng hành",
  peerAvatar = null,
  isDriver,
  initialMessages,
  initialHasMoreOlder = false,
  initialMatchStatus,
  initialDriverConfirmedAt,
  initialPassengerConfirmedAt,
  initialDriverCheckinAt,
  initialPassengerCheckinAt,
  pickupName,
  pickupLat = 10.8781,
  pickupLng = 106.8065,
  dropoffName,
  dropoffLat = 10.8731,
  dropoffLng = 106.802,
  departureTime,
  shareToken,
  autoAcceptCall = false,
  initialCallId = null,
  initialCallType = "audio",
}: ChatRoomProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [hasMoreOlder, setHasMoreOlder] = useState(initialHasMoreOlder);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const skipNextAutoScrollRef = useRef(false);
  const [matchStatus, setMatchStatus] = useState<MatchStatus>(initialMatchStatus);
  const [driverConfirmedAt, setDriverConfirmedAt] = useState(initialDriverConfirmedAt);
  const [passengerConfirmedAt, setPassengerConfirmedAt] = useState(
    initialPassengerConfirmedAt
  );
  const [driverCheckinAt, setDriverCheckinAt] = useState(initialDriverCheckinAt);
  const [passengerCheckinAt, setPassengerCheckinAt] = useState(
    initialPassengerCheckinAt
  );
  const [inputText, setInputText] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [callState, setCallState] = useState<CallState>("IDLE");
  const [callPhaseLabel, setCallPhaseLabel] = useState<string>("");
  const [callType, setCallType] = useState<CallType>(initialCallType);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [callMinimized, setCallMinimized] = useState(false);
  const [callStartedAt, setCallStartedAt] = useState<number | null>(null);
  const [peerTyping, setPeerTyping] = useState(false);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peerTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callStateRef = useRef<CallState>("IDLE");
  const callTypeRef = useRef<CallType>(initialCallType);
  const activeCallIdRef = useRef<string | null>(initialCallId);
  const callStartedAtRef = useRef<number | null>(null);
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ]);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    callStartedAtRef.current = callStartedAt;
  }, [callStartedAt]);

  // Panels: Cancel Warning, SOS, Incident/Appeal, Review
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showSosPanel, setShowSosPanel] = useState(false);
  const [showIncidentPanel, setShowIncidentPanel] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Review state
  const [rating, setRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewDone, setReviewDone] = useState(false);

  // Incident/Appeal state
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [incidentNote, setIncidentNote] = useState("");

  // Live meeting-point distance sharing state
  const [sharingLiveLoc, setSharingLiveLoc] = useState(false);
  const [myLiveLoc, setMyLiveLoc] = useState<{
    lat: number;
    lng: number;
    distanceToPickup: number;
    updatedAt: number;
  } | null>(null);
  const [peerLiveLoc, setPeerLiveLoc] = useState<{
    lat: number;
    lng: number;
    distanceToPickup: number;
    updatedAt: number;
  } | null>(null);
  const [liveLocError, setLiveLocError] = useState<string | null>(null);
  const liveLocChannelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const shareLocChannelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const lastRpcLocSentRef = useRef<number>(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const callChannelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const msgChannelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(null);
  const callChannelSubscribedRef = useRef(false);
  const pendingAutoAcceptRef = useRef(autoAcceptCall);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set(initialMessages.map((m) => m.id)));

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (callState !== "CALLING") return;
    const ping = setInterval(() => {
      callChannelRef.current?.send({
        type: "broadcast",
        event: "webrtc-signal",
        payload: { type: "call-ring", from: currentUserId },
      });
    }, 2500);
    return () => clearInterval(ping);
  }, [callState, currentUserId]);

  useEffect(() => {
    if (skipNextAutoScrollRef.current) {
      skipNextAutoScrollRef.current = false;
      return;
    }
    // #5: Chỉ cuộn bên trong khung tin nhắn, không dùng scrollIntoView để tránh đẩy trang mobile xuống giữa
    const box = scrollContainerRef.current;
    if (box) {
      box.scrollTop = box.scrollHeight;
    }
  }, [messages.length]);

  const handleLoadOlder = async () => {
    if (!hasMoreOlder || loadingOlder || messages.length === 0) return;
    const el = scrollContainerRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    setLoadingOlder(true);
    const olderRes = await loadOlderMessages(
      conversationId,
      messages[0].created_at,
      40
    );
    setHasMoreOlder(olderRes.hasMore);
    if (olderRes.messages.length > 0) {
      skipNextAutoScrollRef.current = true;
      for (const m of olderRes.messages) {
        seenIdsRef.current.add(m.id);
      }
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const uniqueOlder = olderRes.messages.filter((m) => !existingIds.has(m.id));
        return [...uniqueOlder, ...prev];
      });
      requestAnimationFrame(() => {
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop =
            scrollContainerRef.current.scrollHeight - prevHeight;
        }
      });
    }
    setLoadingOlder(false);
  };

  const remoteGainCtxRef = useRef<AudioContext | null>(null);

  const cleanupCall = () => {
    stopRingtone();
    stopRingbackTone();
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (remoteGainCtxRef.current) {
      remoteGainCtxRef.current.close().catch(() => {});
      remoteGainCtxRef.current = null;
    }
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    setIsMuted(false);
    setIsCameraOff(false);
    setCallMinimized(false);
    setCallPhaseLabel("");
    activeCallIdRef.current = null;
    callStartedAtRef.current = null;
    setCallStartedAt(null);
    callStateRef.current = "IDLE";
    setCallState("IDLE");
  };

  const markWebRtcConnected = () => {
    if (callStateRef.current === "CONNECTED" && callStartedAtRef.current) return;
    stopRingtone();
    stopRingbackTone();
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    const startedNow = callStartedAtRef.current ?? Date.now();
    callStartedAtRef.current = startedNow;
    callStateRef.current = "CONNECTED";
    setCallStartedAt(startedNow);
    setCallState("CONNECTED");
    setCallPhaseLabel("Đã kết nối");
    setStatusNotice(
      callTypeRef.current === "video"
        ? "Cuộc gọi video đã kết nối."
        : "Cuộc gọi thoại đã kết nối."
    );
    if (activeCallIdRef.current) {
      void transitionCallState(activeCallIdRef.current, "connected");
    }
  };

  const createPeerConnection = () => {
    const pc = new RTCPeerConnection({
      iceServers: iceServersRef.current,
    });
    pcRef.current = pc;

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });
    }

    pc.ontrack = (event) => {
      const stream = event.streams[0];
      if (!stream) return;
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = stream;
        remoteVideoRef.current.play().catch(() => {});
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = stream;
        remoteAudioRef.current.volume = 1.0;
        remoteAudioRef.current.play().catch(() => {});
      }
      // Khuếch đại âm thanh đầu vào WebRTC (x2.2) qua DynamicsCompressor để nghe rõ ràng
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (Ctx && !remoteGainCtxRef.current) {
          const boostCtx = new Ctx();
          remoteGainCtxRef.current = boostCtx;
          const src = boostCtx.createMediaStreamSource(stream);
          const compressor = boostCtx.createDynamicsCompressor();
          const gainNode = boostCtx.createGain();
          gainNode.gain.value = 2.2;
          src.connect(compressor);
          compressor.connect(gainNode);
          gainNode.connect(boostCtx.destination);
          if (remoteAudioRef.current) {
            remoteAudioRef.current.muted = true;
          }
        }
      } catch {
        if (remoteAudioRef.current) {
          remoteAudioRef.current.muted = false;
        }
      }
    };

    const handleConnectionChange = () => {
      const cState = pc.connectionState;
      const iState = pc.iceConnectionState;
      if (cState === "connected" || iState === "connected" || iState === "completed") {
        markWebRtcConnected();
      } else if (cState === "failed" || iState === "failed") {
        const failedId = activeCallIdRef.current;
        if (failedId) {
          void transitionCallState(failedId, "failed", "ice_failed");
        }
        cleanupCall();
        setStatusNotice("Kết nối WebRTC thất bại (kiểm tra mạng hoặc cấu hình TURN server).");
      }
    };
    pc.onconnectionstatechange = handleConnectionChange;
    pc.oniceconnectionstatechange = handleConnectionChange;

    pc.onicecandidate = (event) => {
      if (event.candidate && callChannelRef.current) {
        callChannelRef.current.send({
          type: "broadcast",
          event: "webrtc-signal",
          payload: {
            type: "ice-candidate",
            from: currentUserId,
            candidate: event.candidate,
          },
        });
      }
    };

    return pc;
  };

  // Realtime Messages, Conversations, AND Always-On WebRTC Call Listener
  useEffect(() => {
    const supabase = createClient();

    const markRead = async () => {
      await markConversationRead(conversationId);
    };

    const syncLatest = async () => {
      const [{ data: latestMsgs }, { data: latestConv }] = await Promise.all([
        supabase
          .from("messages")
          .select("id, sender_id, content, image_url, created_at")
          .eq("conversation_id", conversationId)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(40),
        supabase
          .from("conversations")
          .select(
            "match_status, driver_confirmed_at, passenger_confirmed_at, driver_checkin_at, passenger_checkin_at"
          )
          .eq("id", conversationId)
          .single(),
      ]);

      if (latestMsgs) {
        const latestChrono = [...(latestMsgs as ChatMessage[])].reverse();
        let hasNewIncoming = false;
        for (const m of latestChrono) {
          if (!seenIdsRef.current.has(m.id)) {
            seenIdsRef.current.add(m.id);
            if (m.sender_id !== currentUserId) hasNewIncoming = true;
          }
        }
        if (hasNewIncoming) {
          playMessageSound();
        }
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const additions = latestChrono.filter((m) => !existingIds.has(m.id));
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
      }
      if (latestConv) {
        setMatchStatus(latestConv.match_status as MatchStatus);
        setDriverConfirmedAt(latestConv.driver_confirmed_at);
        setPassengerConfirmedAt(latestConv.passenger_confirmed_at);
        setDriverCheckinAt(latestConv.driver_checkin_at);
        setPassengerCheckinAt(latestConv.passenger_checkin_at);
      }
      await markRead();
    };

    markRead();

    const msgChannel = supabase
      .channel(`room-messages-${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const newMsg = payload.new as ChatMessage;
          if (!seenIdsRef.current.has(newMsg.id)) {
            seenIdsRef.current.add(newMsg.id);
            if (newMsg.sender_id !== currentUserId) {
              playMessageSound();
              markRead();
            }
          }
          setMessages((prev) =>
            prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const updatedMsg = payload.new as { id?: string; deleted_at?: string | null };
          if (updatedMsg.id && updatedMsg.deleted_at) {
            setMessages((prev) => prev.filter((m) => m.id !== updatedMsg.id));
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const deletedId = (payload.old as { id?: string })?.id;
          if (deletedId) {
            setMessages((prev) => prev.filter((m) => m.id !== deletedId));
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
          filter: `id=eq.${conversationId}`,
        },
        (payload) => {
          const updated = payload.new as {
            match_status: MatchStatus;
            driver_confirmed_at: string | null;
            passenger_confirmed_at: string | null;
            driver_checkin_at: string | null;
            passenger_checkin_at: string | null;
          };
          setMatchStatus(updated.match_status);
          setDriverConfirmedAt(updated.driver_confirmed_at);
          setPassengerConfirmedAt(updated.passenger_confirmed_at);
          setDriverCheckinAt(updated.driver_checkin_at);
          setPassengerCheckinAt(updated.passenger_checkin_at);
        }
      )
      .on(
        "broadcast",
        { event: "message-deleted" },
        ({ payload }) => {
          if (payload?.clearAll) {
            setMessages([]);
          } else if (payload?.messageId) {
            setMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
          }
        }
      )
      .on(
        "broadcast",
        { event: "typing" },
        ({ payload }) => {
          if (!payload || payload.from === currentUserId) return;
          setPeerTyping(Boolean(payload.isTyping));
          if (peerTypingTimeoutRef.current) {
            clearTimeout(peerTypingTimeoutRef.current);
          }
          if (payload.isTyping) {
            peerTypingTimeoutRef.current = setTimeout(() => {
              setPeerTyping(false);
            }, 3000);
          }
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          callChannelSubscribedRef.current = true;
          if (pendingAutoAcceptRef.current) {
            pendingAutoAcceptRef.current = false;
            void handleAcceptIncomingCall();
          }
        }
      });
    msgChannelRef.current = msgChannel;

    const callChannel = supabase.channel(`webrtc-call-${conversationId}`);
    callChannelRef.current = callChannel;

    callChannel
      .on("broadcast", { event: "webrtc-signal" }, async ({ payload }) => {
        if (!payload || payload.from === currentUserId) return;

        if (payload.type === "call-ring") {
          if (callStateRef.current !== "IDLE") return;
          if (payload.callId) activeCallIdRef.current = payload.callId;
          const incomingType: CallType = payload.callType === "video" ? "video" : "audio";
          callTypeRef.current = incomingType;
          setCallType(incomingType);
          callStateRef.current = "RINGING";
          setCallState("RINGING");
          setCallPhaseLabel(
            incomingType === "video" ? "Cuộc gọi video đến..." : "Cuộc gọi thoại đến..."
          );
          startRingtone();
          setStatusNotice(
            incomingType === "video"
              ? "Có cuộc gọi video đến! Bấm Nghe máy để trả lời."
              : "Có cuộc gọi thoại đến! Bấm Nghe máy để trả lời."
          );
          return;
        }

        if (payload.type === "call-accept") {
          stopRingtone();
          stopRingbackTone();
          if (ringTimeoutRef.current) {
            clearTimeout(ringTimeoutRef.current);
            ringTimeoutRef.current = null;
          }
          if (payload.callId) activeCallIdRef.current = payload.callId;
          callStateRef.current = "CONNECTED";
          setCallState("CONNECTED");
          setCallPhaseLabel("Đang thiết lập kết nối WebRTC...");
          setStatusNotice("Đối phương đã nhận máy, đang thiết lập kết nối WebRTC...");
          if (activeCallIdRef.current) {
            void transitionCallState(activeCallIdRef.current, "connecting");
          }
          try {
            const ice = await fetchIceServers();
            iceServersRef.current = ice.iceServers;
            const pc = pcRef.current || createPeerConnection();
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            callChannel.send({
              type: "broadcast",
              event: "webrtc-signal",
              payload: {
                type: "offer",
                callId: activeCallIdRef.current,
                from: currentUserId,
                offer,
              },
            });
          } catch {
            setCallPhaseLabel("Lỗi thiết lập WebRTC");
          }
          return;
        }

        if (payload.type === "offer") {
          if (payload.callId) activeCallIdRef.current = payload.callId;
          callStateRef.current = "CONNECTED";
          setCallState("CONNECTED");
          setCallPhaseLabel("Đang thiết lập kết nối WebRTC...");
          setStatusNotice("Đang thiết lập kết nối WebRTC...");
          try {
            const ice = await fetchIceServers();
            iceServersRef.current = ice.iceServers;
            const pc = pcRef.current || createPeerConnection();
            await pc.setRemoteDescription(new RTCSessionDescription(payload.offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            callChannel.send({
              type: "broadcast",
              event: "webrtc-signal",
              payload: {
                type: "answer",
                callId: activeCallIdRef.current,
                from: currentUserId,
                answer,
              },
            });
          } catch {
            setCallPhaseLabel("Lỗi thiết lập WebRTC");
          }
          return;
        }

        if (payload.type === "answer" && pcRef.current) {
          const startedNow = callStartedAtRef.current ?? Date.now();
          callStartedAtRef.current = startedNow;
          callStateRef.current = "CONNECTED";
          setCallStartedAt(startedNow);
          setCallState("CONNECTED");
          try {
            await pcRef.current.setRemoteDescription(
              new RTCSessionDescription(payload.answer)
            );
          } catch {
            // Ignore SDP state mismatch
          }
          return;
        }

        if (payload.type === "ice-candidate" && pcRef.current && payload.candidate) {
          try {
            await pcRef.current.addIceCandidate(
              new RTCIceCandidate(payload.candidate)
            );
          } catch {
            // Ignore late ICE candidate
          }
          return;
        }

        if (payload.type === "call-end") {
          cleanupCall();
          setStatusNotice("Cuộc gọi thoại đã kết thúc.");
          setTimeout(() => {
            syncLatest();
          }, 800);
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          callChannelSubscribedRef.current = true;
          if (pendingAutoAcceptRef.current) {
            pendingAutoAcceptRef.current = false;
            void handleAcceptIncomingCall();
          }
        }
      });

    const poll = setInterval(syncLatest, 3000);

    return () => {
      clearInterval(poll);
      cleanupCall();
      supabase.removeChannel(msgChannel);
      supabase.removeChannel(callChannel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, currentUserId]);

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend ?? inputText).trim();
    if (!text) return;

    const mod = await moderateContentWithAi(text);
    if (!mod.safe) {
      setStatusNotice(`Tin nhắn bị chặn bởi Kiểm duyệt AI: ${mod.reason}`);
      return;
    }

    if (!textToSend) setInputText("");
    const res = await sendMessage(conversationId, text);
    if (!res.ok) {
      setStatusNotice(res.message);
      return;
    }
    if (res.data) {
      const sent = res.data;
      seenIdsRef.current.add(sent.id);
      setMessages((prev) =>
        prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
      );
      void triggerWebPush({
        recipientUserId: peerId,
        title: `Tin nhắn mới (${pickupName} → ${dropoffName})`,
        body: text,
        url: `/chat?id=${conversationId}`,
        tag: `ktxgo-chat-${conversationId}`,
        type: "message",
      });
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setStatusNotice(null);
    try {
      const imageUrl = await uploadChatImage(conversationId, file);
      const res = await sendMessage(conversationId, "", imageUrl);
      if (!res.ok) {
        setStatusNotice(res.message);
      } else if (res.data) {
        const sent = res.data;
        seenIdsRef.current.add(sent.id);
        setMessages((prev) =>
          prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
        );
      }
    } catch {
      setStatusNotice("Không thể tải ảnh lên. Vui lòng thử ảnh khác.");
    }
    setUploadingImage(false);
    e.target.value = "";
  };

  const postCallLogMessage = async (text: string) => {
    const res = await sendMessage(conversationId, text);
    if (res.ok && res.data) {
      const sent = res.data;
      seenIdsRef.current.add(sent.id);
      setMessages((prev) =>
        prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
      );
    } else if (!res.ok) {
      setStatusNotice(res.message);
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
  };

  const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
  const isOverdueTwoHours = nowMs - new Date(departureTime).getTime() > TWO_HOURS_MS;
  const isConversationClosed =
    isOverdueTwoHours ||
    matchStatus === "CANCELLED" ||
    matchStatus === "NO_SHOW" ||
    matchStatus === "EXPIRED";

  const handleToggleCamera = () => {
    const nextOff = !isCameraOff;
    setIsCameraOff(nextOff);
    localStreamRef.current?.getVideoTracks().forEach((track) => {
      track.enabled = !nextOff;
    });
  };

  const handleSwitchCamera = async () => {
    const nextFacing = facingMode === "user" ? "environment" : "user";
    setFacingMode(nextFacing);
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) return;
      const oldTrack = localStreamRef.current?.getVideoTracks()[0];
      if (oldTrack && localStreamRef.current) {
        localStreamRef.current.removeTrack(oldTrack);
        oldTrack.stop();
      }
      localStreamRef.current?.addTrack(newTrack);
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      const sender = pcRef.current
        ?.getSenders()
        .find((s) => s.track?.kind === "video");
      if (sender) {
        await sender.replaceTrack(newTrack);
      }
    } catch {
      setStatusNotice("Thiết bị không hỗ trợ đổi camera hoặc chưa cấp quyền camera.");
    }
  };

  const handleStartCall = async (requestedType: CallType = "audio") => {
    if (callStateRef.current === "IDLE" && isConversationClosed) {
      setStatusNotice(
        "Cuộc hội thoại đã đóng (quá 2 giờ sau giờ khởi hành hoặc chuyến đã hủy/hết hạn), không thể gọi."
      );
      return;
    }
    if (callStateRef.current !== "IDLE") {
      const prevState = callStateRef.current;
      const started = callStartedAtRef.current;
      const callId = activeCallIdRef.current;
      const wasTypeLabel = callTypeRef.current === "video" ? "video" : "thoại";

      callChannelRef.current?.send({
        type: "broadcast",
        event: "webrtc-signal",
        payload: { type: "call-end", callId, from: currentUserId },
      });
      cleanupCall();
      setStatusNotice(`Đã kết thúc cuộc gọi ${wasTypeLabel}.`);

      if (prevState === "CONNECTED" && started) {
        if (callId) {
          await transitionCallState(callId, "ended", "hangup");
        }
        const durationMs = Date.now() - started;
        await postCallLogMessage(
          `📞 Cuộc gọi ${wasTypeLabel} đã kết thúc • Đã gọi ${formatCallDurationText(durationMs)}`
        );
      } else if (prevState === "CALLING") {
        if (callId) {
          await transitionCallState(callId, "cancelled", "caller_cancelled");
        }
        const supabase = createClient();
        const cancelCh = supabase.channel(`user-call-${peerId}`);
        cancelCh.subscribe((status) => {
          if (status === "SUBSCRIBED") {
            cancelCh.send({
              type: "broadcast",
              event: "call-cancel",
              payload: { callId, conversationId, from: currentUserId },
            });
            setTimeout(() => supabase.removeChannel(cancelCh), 1000);
          }
        });
        await postCallLogMessage(`📞 Cuộc gọi ${wasTypeLabel} đã hủy (không có phản hồi)`);
      } else if (callId) {
        await transitionCallState(callId, "ended", "hangup_connecting");
      }
      return;
    }

    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      Notification.requestPermission().catch(() => {});
    }

    callTypeRef.current = requestedType;
    setCallType(requestedType);
    setCallPhaseLabel("Đang khởi tạo cuộc gọi...");

    const initRes = await initiateCall(conversationId, requestedType);
    if (!initRes.ok || !initRes.data?.callId) {
      setStatusNotice(initRes.message);
      return;
    }
    const callId = initRes.data.callId;
    activeCallIdRef.current = callId;

    const ice = await fetchIceServers();
    iceServersRef.current = ice.iceServers;

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: requestedType === "video" ? { facingMode } : false,
      });
    } catch {
      if (requestedType === "video") {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          setIsCameraOff(true);
          setStatusNotice("Không có quyền Camera — chuyển sang chế độ gọi thoại.");
        } catch {
          await transitionCallState(callId, "failed", "no_mic_permission");
          cleanupCall();
          setStatusNotice("Không thể truy cập micro. Hãy cấp quyền Micro trên trình duyệt.");
          return;
        }
      } else {
        await transitionCallState(callId, "failed", "no_mic_permission");
        cleanupCall();
        setStatusNotice("Không thể truy cập micro. Hãy cấp quyền Micro trên trình duyệt.");
        return;
      }
    }

    localStreamRef.current = stream;
    if (localVideoRef.current && requestedType === "video") {
      localVideoRef.current.srcObject = stream;
    }
    createPeerConnection();
    callStateRef.current = "CALLING";
    setCallState("CALLING");
    setCallPhaseLabel("Đang đổ chuông...");
    startRingbackTone();
    setStatusNotice(
      requestedType === "video"
        ? "Đang gọi video... Chờ đối phương nghe máy."
        : "Đang gọi thoại... Chờ đối phương nghe máy."
    );

    ringTimeoutRef.current = setTimeout(async () => {
      if (callStateRef.current !== "CALLING") return;
      await transitionCallState(callId, "missed", "no_answer_timeout");
      const supabase = createClient();
      const cancelCh = supabase.channel(`user-call-${peerId}`);
      cancelCh.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          cancelCh.send({
            type: "broadcast",
            event: "call-cancel",
            payload: { callId, conversationId, from: currentUserId },
          });
          setTimeout(() => supabase.removeChannel(cancelCh), 1000);
        }
      });
      cleanupCall();
      setStatusNotice("Cuộc gọi nhỡ (đối phương không trả lời sau 45 giây).");
      await postCallLogMessage(
        `📞 Cuộc gọi ${requestedType === "video" ? "video" : "thoại"} nhỡ (không trả lời)`
      );
    }, 45_000);

    callChannelRef.current?.send({
      type: "broadcast",
      event: "webrtc-signal",
      payload: {
        type: "call-ring",
        callId,
        callType: requestedType,
        from: currentUserId,
      },
    });

    const supabase = createClient();
    const userChannel = supabase.channel(`user-call-${peerId}`);
    let attempts = 0;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    userChannel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        const sendRing = () => {
          if (callStateRef.current !== "CALLING" || attempts >= 12) {
            if (pingTimer) clearInterval(pingTimer);
            supabase.removeChannel(userChannel);
            return;
          }
          attempts += 1;
          userChannel.send({
            type: "broadcast",
            event: "incoming-call",
            payload: {
              callId,
              conversationId,
              from: currentUserId,
              callerName: currentUserName,
              callerAvatar: currentUserAvatar,
              callType: requestedType,
            },
          });
        };
        sendRing();
        pingTimer = setInterval(sendRing, 3000);
      }
    });

    void triggerWebPush({
      recipientUserId: peerId,
      title:
        requestedType === "video"
          ? "📹 Cuộc gọi video đến — KTXGo"
          : "📞 Cuộc gọi thoại đến — KTXGo",
      body: `${currentUserName} đang gọi cho bạn (${pickupName} → ${dropoffName}). Nhấn để nghe máy.`,
      url: `/chat?id=${conversationId}&acceptCall=1&callId=${callId}&callType=${requestedType}`,
      tag: `ktxgo-call-${callId}`,
      type: "call",
    });
  };

  const handleAcceptIncomingCall = async () => {
    stopRingtone();
    stopRingbackTone();
    const callId = activeCallIdRef.current;
    if (callId) {
      const atomicRes = await acceptCallAtomic(callId);
      if (!atomicRes.ok) {
        cleanupCall();
        setStatusNotice(atomicRes.message);
        return;
      }
    }

    const ice = await fetchIceServers();
    iceServersRef.current = ice.iceServers;
    const isVideo = callTypeRef.current === "video";

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: isVideo ? { facingMode } : false,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current && isVideo) {
        localVideoRef.current.srcObject = stream;
      }
      createPeerConnection();
      setStatusNotice("Đã nghe máy, đang thiết lập kết nối WebRTC...");
    } catch {
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        localStreamRef.current = audioOnly;
        setIsCameraOff(true);
        createPeerConnection();
        setStatusNotice("Đã nghe máy (không có quyền camera — chỉ dùng micro).");
      } catch {
        setStatusNotice("Đã nghe máy (không có micro — chế độ chỉ nghe).");
      }
    }

    callStateRef.current = "CONNECTED";
    setCallState("CONNECTED");
    setCallPhaseLabel("Đang thiết lập kết nối WebRTC...");
    if (callId) {
      void transitionCallState(callId, "connecting");
    }
    callChannelRef.current?.send({
      type: "broadcast",
      event: "webrtc-signal",
      payload: {
        type: "call-accept",
        callId,
        from: currentUserId,
        deviceId: getOrCreateDeviceId(),
      },
    });
  };

  const handleRejectIncomingCall = async () => {
    const callId = activeCallIdRef.current;
    if (callId) {
      await transitionCallState(callId, "rejected", "receiver_rejected");
    }
    callChannelRef.current?.send({
      type: "broadcast",
      event: "webrtc-signal",
      payload: { type: "call-end", callId, from: currentUserId },
    });
    cleanupCall();
    setStatusNotice("Đã từ chối cuộc gọi.");
    await postCallLogMessage("📞 Đã từ chối cuộc gọi");
  };

  useEffect(() => {
    if (!autoAcceptCall) return;
    if (callChannelSubscribedRef.current) {
      pendingAutoAcceptRef.current = false;
      if (callStateRef.current === "IDLE" || callStateRef.current === "RINGING") {
        void handleAcceptIncomingCall();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAcceptCall]);

  // Kênh chia sẻ vị trí trực tiếp tại điểm hẹn
  useEffect(() => {
    const supabase = createClient();
    const ch = supabase
      .channel(`live-loc-${conversationId}`)
      .on("broadcast", { event: "loc-update" }, ({ payload }) => {
        if (!payload || payload.from === currentUserId) return;
        setPeerLiveLoc({
          lat: Number(payload.lat),
          lng: Number(payload.lng),
          distanceToPickup: Number(payload.distanceToPickup),
          updatedAt: Date.now(),
        });
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          callChannelSubscribedRef.current = true;
          if (pendingAutoAcceptRef.current) {
            pendingAutoAcceptRef.current = false;
            void handleAcceptIncomingCall();
          }
        }
      });
    liveLocChannelRef.current = ch;
    const shareCh = shareToken
      ? supabase.channel(`share-trip-${shareToken}`).subscribe()
      : null;
    shareLocChannelRef.current = shareCh;

    return () => {
      supabase.removeChannel(ch);
      liveLocChannelRef.current = null;
      if (shareCh) {
        supabase.removeChannel(shareCh);
      }
      shareLocChannelRef.current = null;
    };
  }, [conversationId, currentUserId, shareToken]);

  useEffect(() => {
    if (!sharingLiveLoc) return;
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setLiveLocError("Trình duyệt không hỗ trợ GPS.");
      setSharingLiveLoc(false);
      return;
    }

    setLiveLocError(null);
    const supabase = createClient();
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const dist = Math.round(
          calculateHaversineDistanceMeters(lat, lng, pickupLat, pickupLng)
        );
        const now = Date.now();
        setMyLiveLoc({ lat, lng, distanceToPickup: dist, updatedAt: now });
        const locPayload = {
          from: currentUserId,
          role: isDriver ? "DRIVER" : "PASSENGER",
          lat,
          lng,
          distanceToPickup: dist,
          updatedAt: now,
        };
        liveLocChannelRef.current?.send({
          type: "broadcast",
          event: "loc-update",
          payload: locPayload,
        });
        shareLocChannelRef.current?.send({
          type: "broadcast",
          event: "loc-update",
          payload: locPayload,
        });
        if (now - lastRpcLocSentRef.current >= 6000) {
          lastRpcLocSentRef.current = now;
          void supabase
            .rpc("update_trip_live_location", {
              p_conversation_id: conversationId,
              p_lat: lat,
              p_lng: lng,
            })
            .then(() => undefined, () => undefined);
        }
      },
      (err) => {
        setLiveLocError(err.message || "Không thể lấy vị trí GPS.");
        setSharingLiveLoc(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [sharingLiveLoc, pickupLat, pickupLng, currentUserId, isDriver, conversationId]);

  const handleConfirmMatch = async () => {
    const res = await confirmTwoWayMatch(conversationId);
    setStatusNotice(res.message);
    if (res.ok) {
      const nowIso = new Date().toISOString();
      if (isDriver) setDriverConfirmedAt(nowIso);
      else setPassengerConfirmedAt(nowIso);
      if (res.data?.matched) setMatchStatus("CONFIRMED");
    }
  };

  const handleGpsCheckin = () => {
    if (!navigator.geolocation) {
      setStatusNotice("Trình duyệt không hỗ trợ định vị GPS.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const res = await checkInAtPickup(
          conversationId,
          pos.coords.latitude,
          pos.coords.longitude
        );
        setStatusNotice(res.message);
      },
      () => setStatusNotice("Không thể lấy tọa độ GPS. Vui lòng bật quyền vị trí."),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleConfirmCancel = async () => {
    const res = await cancelConfirmedTrip(conversationId);
    setStatusNotice(res.message);
    setShowCancelConfirm(false);
  };

  const handleNoShow = async () => {
    const res = await reportNoShow(conversationId);
    setStatusNotice(res.message);
  };

  const handleComplete = async () => {
    const res = await completeTrip(conversationId);
    setStatusNotice(res.message);
  };

  const handleCopyShareLink = async () => {
    if (!shareToken) return;
    const base = window.location.pathname.startsWith("/KTX.GO") ? "/KTX.GO" : "";
    const url = `${window.location.origin}${base}/share?token=${shareToken}`;
    try {
      await navigator.clipboard.writeText(url);
      setStatusNotice(`Đã sao chép Link Chia sẻ hành trình: ${url}`);
    } catch {
      setStatusNotice(`Link Chia sẻ hành trình: ${url}`);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    const res = await deleteMessage(messageId);
    if (res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      msgChannelRef.current?.send({
        type: "broadcast",
        event: "message-deleted",
        payload: { messageId },
      });
    } else {
      setStatusNotice(res.message);
    }
  };

  const handleClearChat = async () => {
    if (
      !window.confirm(
        "Bạn chắc chắn muốn xóa toàn bộ nội dung đoạn chat này? Tin nhắn sẽ ẩn khỏi cả hai bên, nhưng hệ thống vẫn lưu tạm 30 ngày để phục vụ xác minh báo cáo vi phạm."
      )
    ) {
      return;
    }
    const res = await clearConversationMessages(conversationId);
    if (res.ok) {
      setMessages([]);
      msgChannelRef.current?.send({
        type: "broadcast",
        event: "message-deleted",
        payload: { clearAll: true },
      });
      setStatusNotice(res.message);
    } else {
      setStatusNotice(res.message);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await submitReview(conversationId, rating, reviewComment);
    setStatusNotice(res.message);
    if (res.ok) setReviewDone(true);
  };

  const handleIncidentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await submitAppealReport(
      conversationId,
      evidenceUrl || "khong-co-anh",
      incidentNote
    );
    setStatusNotice(res.message);
    if (res.ok) {
      setShowIncidentPanel(false);
      setEvidenceUrl("");
      setIncidentNote("");
    }
  };

  const myConfirmed = isDriver ? Boolean(driverConfirmedAt) : Boolean(passengerConfirmedAt);
  const myCheckedIn = isDriver ? Boolean(driverCheckinAt) : Boolean(passengerCheckinAt);
  const bothCheckedIn = Boolean(driverCheckinAt && passengerCheckinAt);

  const departureMs = new Date(departureTime).getTime();
  const checkinOpenMs = departureMs - 10 * 60_000;
  const checkinCloseMs = departureMs + 10 * 60_000;

  let gpsCountdownText = "Cửa sổ Check-in GPS đang mở.";
  if (nowMs < checkinOpenMs) {
    gpsCountdownText = `Cửa sổ Check-in GPS mở sau ${formatCountdown(checkinOpenMs - nowMs)}`;
  } else if (nowMs <= checkinCloseMs) {
    gpsCountdownText = `Thời gian Check-in còn lại: ${formatCountdown(checkinCloseMs - nowMs)}`;
  } else {
    gpsCountdownText = "Đã đóng cửa sổ Check-in GPS (quá 10 phút sau giờ hẹn).";
  }

  const cancelEval = evaluateCancelTier(departureTime, nowMs);

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-6 space-y-4">
      <audio
        ref={remoteAudioRef}
        autoPlay
        playsInline
        controls={callState === "CONNECTED"}
        className={callState === "CONNECTED" ? "w-full rounded-lg" : "hidden"}
      />

      {/* Header */}
      <header className="rounded-xl bg-[#0f766e] p-4 text-white space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <Link href="/" className="text-xs font-bold text-[#ccf1eb]">
              Quay lại Bảng tin
            </Link>
            <h1 className="text-lg font-bold">
              {pickupName} → {dropoffName}
            </h1>
            <p className="text-xs font-normal text-[#f0fdfa]">
              Giờ đi: {formatShortDateTime(departureTime)} • Trạng thái:{" "}
              {getMatchStatusMeta(matchStatus).label}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              disabled={isConversationClosed && callState === "IDLE"}
              onClick={() => void handleStartCall("audio")}
              className="px-3 py-1.5 disabled:opacity-50"
            >
              {callState !== "IDLE" ? (
                <PhoneOff className="h-4 w-4" />
              ) : (
                <Phone className="h-4 w-4" />
              )}
              {callState === "IDLE"
                ? "Gọi thoại"
                : callState === "CALLING"
                ? "Hủy gọi"
                : "Tắt gọi"}
            </Button>
            {callState === "IDLE" && (
              <Button
                variant="secondary"
                disabled={isConversationClosed}
                onClick={() => void handleStartCall("video")}
                className="px-3 py-1.5 disabled:opacity-50"
              >
                <Video className="h-4 w-4" />
                Gọi video
              </Button>
            )}
            <button
              type="button"
              onClick={() => setShowSosPanel(!showSosPanel)}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#E76F75] px-3 py-1.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#D45B61]"
            >
              <ShieldAlert className="h-4 w-4" />
              SOS
            </button>
          </div>
        </div>

        <p className="text-xs font-normal text-[#ccf1eb]">
          Hỗ trợ Gọi thoại trực tiếp qua ID tài khoản bất kỳ lúc nào, gửi ảnh và âm thanh thông báo tin nhắn mới.
        </p>
      </header>

      {/* Messenger / Zalo-style Fullscreen Voice & Video Call Overlay */}
      {callState !== "IDLE" && !callMinimized && (
        <div className="fixed inset-0 z-50 flex h-[100dvh] flex-col items-center justify-between bg-gradient-to-b from-[#0b3b36] via-[#0f172a] to-[#020617] px-6 py-8 text-white backdrop-blur-md">
          {callType === "video" && (
            <>
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                muted
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-90"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/70" />
              {!isCameraOff && (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="absolute right-4 top-20 z-10 h-36 w-24 rounded-2xl border-2 border-white/40 bg-black object-cover shadow-2xl sm:h-44 sm:w-32"
                />
              )}
            </>
          )}

          <div className="relative z-10 flex w-full max-w-md items-center justify-between">
            <div className="space-y-0.5">
              <p className="text-xs font-bold uppercase tracking-wider text-[#5eead4]">
                {callType === "video" ? "KTXGo Video Call" : "KTXGo Voice Call"}
              </p>
              <p className="text-xs text-slate-300">
                {pickupName} -&gt; {dropoffName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCallMinimized(true)}
              className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              Thu nhỏ
            </button>
          </div>

          <div className="relative z-10 flex flex-col items-center space-y-5 text-center">
            {callType === "audio" && (
              <div className="relative flex items-center justify-center">
                {(callState === "CALLING" || callState === "RINGING") && (
                  <>
                    <span className="absolute h-36 w-36 animate-ping rounded-full bg-[#14b8a6]/25" />
                    <span className="absolute h-32 w-32 animate-pulse rounded-full bg-[#14b8a6]/30" />
                  </>
                )}
                <div className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-4 border-[#2dd4bf]/60 bg-[#0f766e] shadow-2xl">
                  {peerAvatar ? (
                    <img
                      src={peerAvatar}
                      alt={peerName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <User className="h-14 w-14 text-white" />
                  )}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <h2 className="text-2xl font-bold tracking-tight drop-shadow">
                {peerName}
              </h2>
              <p className="text-sm font-medium text-[#99f6e4] drop-shadow">
                {callState === "CALLING"
                  ? callPhaseLabel || "Đang đổ chuông..."
                  : callState === "RINGING"
                  ? callType === "video"
                    ? "Cuộc gọi video đến..."
                    : "Cuộc gọi thoại đến..."
                  : callStartedAt
                  ? `Đã kết nối • ${formatCountdown(nowMs - callStartedAt)}`
                  : callPhaseLabel || "Đang thiết lập kết nối WebRTC..."}
              </p>
              {isMuted && callState !== "RINGING" && (
                <p className="text-xs font-semibold text-amber-300">
                  Micro của bạn đang tắt
                </p>
              )}
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-center gap-6 pb-4">
            {callState === "RINGING" ? (
              <>
                <div className="flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRejectIncomingCall}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg transition hover:bg-rose-500 active:scale-95"
                    aria-label="Từ chối cuộc gọi"
                  >
                    <PhoneOff className="h-7 w-7" />
                  </button>
                  <span className="text-xs font-medium text-slate-200">Từ chối</span>
                </div>
                <div className="flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAcceptIncomingCall}
                    className="flex h-16 w-16 animate-bounce items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg transition hover:bg-emerald-400 active:scale-95"
                    aria-label="Nghe máy"
                  >
                    {callType === "video" ? (
                      <Video className="h-7 w-7" />
                    ) : (
                      <Phone className="h-7 w-7" />
                    )}
                  </button>
                  <span className="text-xs font-medium text-emerald-200">Nghe máy</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className={`flex h-14 w-14 items-center justify-center rounded-full transition active:scale-95 ${
                      isMuted
                        ? "bg-white text-slate-900"
                        : "bg-white/15 text-white hover:bg-white/25"
                    }`}
                    aria-label={isMuted ? "Bật mic" : "Tắt mic"}
                  >
                    {isMuted ? (
                      <MicOff className="h-6 w-6" />
                    ) : (
                      <Mic className="h-6 w-6" />
                    )}
                  </button>
                  <span className="text-xs font-medium text-slate-200">
                    {isMuted ? "Bật mic" : "Tắt mic"}
                  </span>
                </div>

                {callType === "video" && (
                  <>
                    <div className="flex flex-col items-center gap-2">
                      <button
                        type="button"
                        onClick={handleToggleCamera}
                        className={`flex h-14 w-14 items-center justify-center rounded-full transition active:scale-95 ${
                          isCameraOff
                            ? "bg-white text-slate-900"
                            : "bg-white/15 text-white hover:bg-white/25"
                        }`}
                        aria-label={isCameraOff ? "Bật camera" : "Tắt camera"}
                      >
                        {isCameraOff ? (
                          <VideoOff className="h-6 w-6" />
                        ) : (
                          <Video className="h-6 w-6" />
                        )}
                      </button>
                      <span className="text-xs font-medium text-slate-200">
                        {isCameraOff ? "Bật cam" : "Tắt cam"}
                      </span>
                    </div>
                    <div className="flex flex-col items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSwitchCamera()}
                        className="flex h-14 w-14 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 active:scale-95"
                        aria-label="Đổi camera"
                      >
                        <SwitchCamera className="h-6 w-6" />
                      </button>
                      <span className="text-xs font-medium text-slate-200">
                        Đổi cam
                      </span>
                    </div>
                  </>
                )}

                <div className="flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleStartCall(callType)}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg transition hover:bg-rose-500 active:scale-95"
                    aria-label="Kết thúc cuộc gọi"
                  >
                    <PhoneOff className="h-7 w-7" />
                  </button>
                  <span className="text-xs font-medium text-slate-200">
                    {callState === "CALLING" ? "Hủy gọi" : "Kết thúc"}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Minimized Floating Call Pill */}
      {callState !== "IDLE" && callMinimized && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-full bg-[#0f172a] px-4 py-2.5 text-white shadow-2xl ring-2 ring-[#2dd4bf]/60">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
          <span className="text-xs font-bold">
            {callState === "CONNECTED" && callStartedAt
              ? `Đang gọi • ${formatCountdown(nowMs - callStartedAt)}`
              : callState === "CALLING"
              ? "Đang gọi..."
              : "Cuộc gọi đến"}
          </span>
          {callState !== "RINGING" && (
            <button
              type="button"
              onClick={handleToggleMute}
              className="rounded-full bg-white/15 p-1.5 hover:bg-white/25"
              title={isMuted ? "Bật mic" : "Tắt mic"}
            >
              {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCallMinimized(false)}
            className="rounded-full bg-white/15 p-1.5 hover:bg-white/25"
            title="Mở rộng giao diện gọi"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={
              callState === "RINGING"
                ? handleRejectIncomingCall
                : () => void handleStartCall(callType)
            }
            className="rounded-full bg-rose-600 p-1.5 hover:bg-rose-500"
            title="Kết thúc"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* SOS Làng Đại học Panel */}
      {showSosPanel && (
        <Card className="space-y-3 bg-[#f0fdfa]">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#0f172a]">
              SOS Khẩn cấp Làng Đại học
            </h2>
            <p className="text-xs font-normal text-[#475569]">
              Bấm trực tiếp để gọi khẩn cấp tới lực lượng bảo vệ khu vực ĐHQG-HCM.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {SOS_CONTACTS.map((c) => (
              <a
                key={c.phone}
                href={`tel:${c.phone}`}
                className="flex items-center justify-between rounded-lg bg-white p-3 text-sm font-bold text-[#0f766e]"
              >
                <span>{c.label}</span>
                <span>{c.phone}</span>
              </a>
            ))}
          </div>
        </Card>
      )}

      {statusNotice && (
        <div className="rounded-lg bg-[#ccf1eb] p-3 text-xs font-bold text-[#0f766e]">
          {statusNotice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        {/* Box Chat 1-1 Realtime - Messenger Style (Left / Main on Web) */}
        <Card className="overflow-hidden p-0 lg:col-span-7">
          {/* Messenger-like Top Chat Bar */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="relative flex h-10 w-10 items-center justify-center rounded-full bg-[#0f766e] text-white">
                <User className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#0f172a]">
                  {peerName}
                </h2>
                <p className="text-[11px] font-medium text-[#60758A]">
                  {peerTyping
                    ? "Đang nhập tin nhắn..."
                    : getMatchStatusMeta(matchStatus).label}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isConversationClosed && callState === "IDLE"}
                onClick={() => void handleStartCall("audio")}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f0fdfa] text-[#0f766e] transition hover:bg-[#ccf1eb] disabled:cursor-not-allowed disabled:opacity-40"
                title={
                  isConversationClosed
                    ? "Cuộc hội thoại đã đóng (quá 2 giờ)"
                    : "Gọi thoại"
                }
                aria-label="Gọi thoại"
              >
                <Phone className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={isConversationClosed && callState === "IDLE"}
                onClick={() => void handleStartCall("video")}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f0fdfa] text-[#0f766e] transition hover:bg-[#ccf1eb] disabled:cursor-not-allowed disabled:opacity-40"
                title={
                  isConversationClosed
                    ? "Cuộc hội thoại đã đóng (quá 2 giờ)"
                    : "Gọi video"
                }
                aria-label="Gọi video"
              >
                <Video className="h-4 w-4" />
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearChat}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-rose-50 hover:text-rose-600"
                  title="Xóa đoạn chat"
                  aria-label="Xóa đoạn chat"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Message Stream (Cursor Pagination: tải 40 tin gần nhất, cuộn lên tải tiếp) */}
          <div
            ref={scrollContainerRef}
            onScroll={(e) => {
              if (e.currentTarget.scrollTop <= 40) {
                void handleLoadOlder();
              }
            }}
            className="h-96 space-y-2.5 overflow-y-auto bg-[#f8fafc] px-4 py-3"
          >
            {hasMoreOlder && (
              <div className="flex justify-center pb-1">
                <button
                  type="button"
                  disabled={loadingOlder}
                  onClick={() => void handleLoadOlder()}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-[#008F78] hover:bg-[#DDF5EF]/60 disabled:opacity-50"
                >
                  {loadingOlder ? "Đang tải tin nhắn cũ..." : "Tải thêm tin nhắn cũ"}
                </button>
              </div>
            )}
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[#475569]">
                <p className="font-semibold text-[#0f172a]">
                  Bắt đầu cuộc trò chuyện
                </p>
                <p className="mt-1 max-w-xs">
                  Chọn câu trả lời nhanh, gửi ảnh điểm đón hoặc bấm biểu tượng điện thoại để gọi miễn phí.
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const isMe = m.sender_id === currentUserId;
                const timeStr = new Date(m.created_at).toLocaleTimeString("vi-VN", {
                  hour: "2-digit",
                  minute: "2-digit",
                });

                if (m.content?.startsWith("📞 ")) {
                  const isEnded = m.content.includes("đã kết thúc");
                  return (
                    <div key={m.id} className="flex justify-center py-1">
                      <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 shadow-sm">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                            isEnded
                              ? "bg-[#ccf1eb] text-[#0f766e]"
                              : "bg-rose-100 text-rose-600"
                          }`}
                        >
                          {isEnded ? (
                            <Phone className="h-4 w-4" />
                          ) : (
                            <PhoneOff className="h-4 w-4" />
                          )}
                        </div>
                        <div className="text-left">
                          <p className="text-xs font-bold text-[#0f172a]">
                            {m.content.replace("📞 ", "")}
                          </p>
                          <p className="text-[11px] text-[#64748b]">{timeStr}</p>
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={m.id}
                    className={`group flex items-end gap-2 ${
                      isMe ? "justify-end" : "justify-start"
                    }`}
                  >
                    {!isMe && (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600">
                        <User className="h-3.5 w-3.5" />
                      </div>
                    )}
                    <div
                      className={`max-w-[75%] space-y-1 ${
                        isMe ? "items-end" : "items-start"
                      } flex flex-col`}
                    >
                      <div
                        className={`space-y-1.5 rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                          isMe
                            ? "rounded-br-sm bg-[#0f766e] text-white"
                            : "rounded-bl-sm bg-white text-[#0f172a] border border-slate-100"
                        }`}
                      >
                        {m.image_url && (
                          <a
                            href={m.image_url}
                            target="_blank"
                            rel="noreferrer"
                            className="block overflow-hidden rounded-xl"
                          >
                            <img
                              src={m.image_url}
                              alt="Ảnh gửi trong Box Chat"
                              className="max-h-56 w-auto rounded-xl object-cover"
                            />
                          </a>
                        )}
                        {m.content && (
                          <p className="whitespace-pre-wrap break-words leading-relaxed">
                            {m.content}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 px-1 text-[11px] text-[#64748b]">
                        <span>{timeStr}</span>
                        {m.content && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(m.content || "");
                              setStatusNotice("Đã sao chép tin nhắn.");
                            }}
                            className="inline-flex items-center gap-0.5 hover:text-[#0f766e]"
                            title="Sao chép"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        )}
                        {isMe && (
                          <button
                            type="button"
                            onClick={() => handleDeleteMessage(m.id)}
                            className="inline-flex items-center gap-0.5 text-rose-600 hover:underline"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Thu hồi
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            {peerTyping && (
              <div className="flex items-end gap-2">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600">
                  <User className="h-3.5 w-3.5" />
                </div>
                <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm border border-slate-100 bg-white px-3.5 py-2.5 shadow-sm">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:150ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:300ms]" />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Replies + Messenger Input Bar (đóng khi quá 2 giờ hoặc chuyến đã hủy/hết hạn) */}
          {isConversationClosed ? (
            <div className="border-t border-slate-200 bg-[#f8fafc] px-4 py-3 text-center text-xs font-medium text-[#60758A]">
              Cuộc hội thoại đã đóng (quá 2 giờ sau giờ khởi hành hoặc chuyến đã kết thúc/hủy). Không thể nhắn tin hoặc gọi thoại thêm.
            </div>
          ) : (
            <div className="space-y-2.5 border-t border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REPLIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSend(q)}
                  className="rounded-full bg-[#f1f5f9] px-3 py-1 text-xs font-medium text-[#0f172a] transition hover:bg-[#ccf1eb] hover:text-[#0f766e]"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (inputText.trim()) {
                  msgChannelRef.current?.send({
                    type: "broadcast",
                    event: "typing",
                    payload: { from: currentUserId, isTyping: false },
                  });
                  handleSend();
                } else {
                  handleSend("👍");
                }
              }}
              className="space-y-1.5"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImagePick}
                className="hidden"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Tải ảnh lên"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f1f5f9] text-[#0f766e] transition hover:bg-[#ccf1eb] disabled:opacity-50"
                >
                  <ImageIcon className="h-5 w-5" />
                </button>
                <Input
                  value={inputText}
                  onChange={(e) => {
                    const val = e.target.value;
                    setInputText(val);
                    msgChannelRef.current?.send({
                      type: "broadcast",
                      event: "typing",
                      payload: { from: currentUserId, isTyping: Boolean(val.trim()) },
                    });
                    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                    typingTimeoutRef.current = setTimeout(() => {
                      msgChannelRef.current?.send({
                        type: "broadcast",
                        event: "typing",
                        payload: { from: currentUserId, isTyping: false },
                      });
                    }, 2000);
                  }}
                  placeholder="Aa • Nhập tin nhắn..."
                  className="rounded-full bg-[#f1f5f9] px-4"
                />
                <button
                  type="submit"
                  aria-label={inputText.trim() ? "Gửi tin nhắn" : "Gửi lượt thích"}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0f766e] text-white transition hover:bg-[#0d5e58]"
                >
                  {inputText.trim() ? (
                    <Send className="h-4 w-4" />
                  ) : (
                    <ThumbsUp className="h-4 w-4" />
                  )}
                </button>
              </div>
              {uploadingImage && (
                <p className="text-xs font-normal text-[#475569]">
                  Đang nén và tải ảnh lên...
                </p>
              )}
            </form>
            </div>
          )}
        </Card>

        {/* Action Panel (Right on Web) */}
        <Card className="space-y-3 lg:col-span-5">
          {!isConversationClosed && (matchStatus === "CHATTING" || matchStatus === "CONFIRMED") && (
            <div className="space-y-2 rounded-xl border border-[#DCE5EE] bg-[#F7FBFA] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#182B43]">
                  <MapPin className="h-3.5 w-3.5 text-[#008F78]" />
                  Khoảng cách tiến tới điểm hẹn
                </p>
                <button
                  type="button"
                  onClick={() => setSharingLiveLoc((v) => !v)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    sharingLiveLoc
                      ? "bg-[#008F78] text-white"
                      : "border border-[#DCE5EE] bg-white text-[#182B43] hover:border-[#008F78]"
                  }`}
                >
                  {sharingLiveLoc ? "Đang bật GPS trực tiếp" : "Bật chia sẻ vị trí"}
                </button>
              </div>

              {liveLocError && (
                <p className="text-[11px] font-medium text-rose-600">{liveLocError}</p>
              )}

              <LiveTripMap
                pickup={{ name: pickupName, lat: pickupLat, lng: pickupLng }}
                dropoff={{ name: dropoffName, lat: dropoffLat, lng: dropoffLng }}
                driverLoc={isDriver ? myLiveLoc : peerLiveLoc}
                passengerLoc={isDriver ? peerLiveLoc : myLiveLoc}
                isOnTrip={Boolean(driverCheckinAt && passengerCheckinAt)}
                heightClass="h-48 sm:h-52"
              />

              <div className="grid grid-cols-1 gap-1.5 text-xs text-[#475569]">
                <div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 border border-[#E2EAF2]">
                  <span>Bạn → {pickupName}:</span>
                  <strong className={myLiveLoc && myLiveLoc.distanceToPickup <= 200 ? "text-[#008F78]" : "text-[#182B43]"}>
                    {myLiveLoc
                      ? `${myLiveLoc.distanceToPickup} m ${myLiveLoc.distanceToPickup <= 200 ? "(≤ 200m ✓)" : ""}`
                      : "Chưa bật"}
                  </strong>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 border border-[#E2EAF2]">
                  <span>Bạn đồng hành → {pickupName}:</span>
                  <strong className={peerLiveLoc && peerLiveLoc.distanceToPickup <= 200 ? "text-[#008F78]" : "text-[#182B43]"}>
                    {peerLiveLoc
                      ? `${peerLiveLoc.distanceToPickup} m ${peerLiveLoc.distanceToPickup <= 200 ? "(≤ 200m ✓)" : ""}`
                      : "Đang chờ đối phương bật"}
                  </strong>
                </div>
                {myLiveLoc && peerLiveLoc && (
                  <div className="flex items-center justify-between rounded-lg bg-[#DDF5EF] px-2.5 py-1.5 font-semibold text-[#008F78]">
                    <span>Khoảng cách giữa 2 bạn:</span>
                    <strong>
                      {Math.round(
                        calculateHaversineDistanceMeters(
                          myLiveLoc.lat,
                          myLiveLoc.lng,
                          peerLiveLoc.lat,
                          peerLiveLoc.lng
                        )
                      )}{" "}
                      m
                    </strong>
                  </div>
                )}
              </div>
            </div>
          )}

          {!isConversationClosed && matchStatus === "CHATTING" && (
            <div className="space-y-1.5">
              <Button
                disabled={myConfirmed}
                onClick={handleConfirmMatch}
                className="w-full"
              >
                <CheckCircle2 className="h-4 w-4" />
                {myConfirmed
                  ? "Đã bấm chốt (chờ đối phương xác nhận)"
                  : isDriver
                  ? "Chốt đi cùng bạn này"
                  : "Xác nhận đồng hành"}
              </Button>
              <p className="text-xs font-normal text-[#475569]">
                Chốt chuyến 2 chiều: cả Chủ xe và Bạn đi nhờ cùng bấm xác nhận sau khi thống nhất.
              </p>
            </div>
          )}

          {matchStatus === "CONFIRMED" && (
            <div className="space-y-3">
              {(() => {
                const checkinWin = isWithinCheckinWindow(departureTime);
                const openAtStr = new Date(
                  new Date(departureTime).getTime() - 10 * 60_000
                ).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
                return (
                  <div className="rounded-lg bg-[#f0fdfa] p-3 space-y-2">
                    <p className="text-sm font-bold text-[#0f766e]">{gpsCountdownText}</p>
                    <Button
                      disabled={myCheckedIn || !checkinWin.open}
                      onClick={handleGpsCheckin}
                      className="w-full disabled:opacity-55"
                    >
                      <MapPin className="h-4 w-4" />
                      {myCheckedIn
                        ? "Đã Check-in GPS thành công"
                        : !checkinWin.open
                          ? `Mở Check-in lúc ${openAtStr}`
                          : "Tôi đã có mặt (Check-in GPS)"}
                    </Button>
                    <p className="text-xs font-normal text-[#475569]">
                      Bạn cần đứng cách điểm đón không quá 200m quanh {pickupName}.
                    </p>
                  </div>
                );
              })()}

              {bothCheckedIn && (
                <div className="space-y-1">
                  <Button onClick={handleComplete} className="w-full">
                    Hoàn thành chuyến đi
                  </Button>
                  <p className="text-xs font-normal text-[#475569]">
                    Cả 2 bạn đã Check-in GPS. Bấm hoàn thành để mở màn hình đánh giá sao.
                  </p>
                </div>
              )}

              <div className="space-y-1">
                <Button
                  variant="secondary"
                  onClick={handleCopyShareLink}
                  className="w-full"
                >
                  <Share2 className="h-4 w-4" />
                  Chia sẻ hành trình
                </Button>
                <p className="text-xs font-normal text-[#475569]">
                  Sao chép link thông tin xe &amp; lộ trình gửi cho người thân.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Button
                    variant="subtle"
                    onClick={() => setShowCancelConfirm(!showCancelConfirm)}
                    className="w-full"
                  >
                    Hủy chuyến
                  </Button>
                  <p className="text-xs font-normal text-[#475569]">
                    Xem mốc phạt trước khi hủy.
                  </p>
                </div>

                <div className="space-y-1">
                  <Button
                    variant="subtle"
                    onClick={handleNoShow}
                    className="w-full"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    Báo không đến
                  </Button>
                  <p className="text-xs font-normal text-[#475569]">
                    Mở sau giờ hẹn 10 phút.
                  </p>
                </div>
              </div>

              {showCancelConfirm && (
                <div className="rounded-lg bg-[#f1f5f9] p-3 space-y-2">
                  <p className="text-sm font-bold text-[#0f172a]">
                    Cảnh báo quy chế Hủy chuyến
                  </p>
                  <p className="text-xs font-normal text-[#475569]">
                    {!cancelEval.allowed
                      ? cancelEval.reason
                      : cancelEval.tier === "GREEN"
                      ? "Mốc Xanh (trước từ 30 phút trở lên): Hợp lệ, KHÔNG trừ Điểm Uy Tín."
                      : cancelEval.tier === "YELLOW"
                      ? "Mốc Vàng (15 đến dưới 30 phút): Trừ 0.5 Điểm Uy Tín. Tái phạm lần 2 trong tháng sẽ khóa 3 ngày."
                      : "Mốc Đỏ (dưới 15 phút): Trừ 1.0 Điểm Uy Tín và tạm khóa quyền đăng/ghép chuyến 5 ngày."}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="danger"
                      disabled={!cancelEval.allowed}
                      onClick={handleConfirmCancel}
                    >
                      Xác nhận hủy
                    </Button>
                    <Button
                      variant="primary"
                      onClick={() => setShowCancelConfirm(false)}
                    >
                      Giữ chuyến
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {matchStatus === "COMPLETED" && (
            <form onSubmit={handleReviewSubmit} className="space-y-3">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#0f172a]">
                  Đánh giá bạn đồng hành
                </h2>
                <p className="text-xs font-normal text-[#475569]">
                  Chuyến đi đã hoàn thành. Hãy chấm 1 đến 5 sao cho trải nghiệm của bạn.
                </p>
              </div>

              {reviewDone ? (
                <p className="rounded-lg bg-[#ccf1eb] p-3 text-xs font-bold text-[#0f766e]">
                  Bạn đã gửi đánh giá cho chuyến đi này.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-5 gap-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Button
                        key={star}
                        variant={rating === star ? "primary" : "subtle"}
                        onClick={() => setRating(star)}
                        className="px-2 py-2"
                      >
                        <Star className="h-3.5 w-3.5" />
                        {star}
                      </Button>
                    ))}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="review-comment">Nhận xét nhanh</Label>
                    <Input
                      id="review-comment"
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Chủ xe đúng giờ, chạy xe an toàn..."
                    />
                    <p className="text-xs font-normal text-[#475569]">
                      Nhận xét trung thực giúp cộng đồng KTXGo tin cậy hơn.
                    </p>
                  </div>
                  <Button type="submit" className="w-full">
                    Gửi đánh giá {rating} sao
                  </Button>
                </>
              )}
            </form>
          )}

          <div className="space-y-1">
            <Button
              variant="subtle"
              onClick={() => setShowIncidentPanel(!showIncidentPanel)}
              className="w-full"
            >
              Báo cáo sự cố hoặc Khiếu nại bất khả kháng
            </Button>
            <p className="text-xs font-normal text-[#475569]">
              Hỗ trợ gửi ảnh minh chứng xẹp lốp/hỏng xe trong 2 giờ để Admin xem xét gỡ án phạt.
            </p>
          </div>

          {showIncidentPanel && (
            <form onSubmit={handleIncidentSubmit} className="space-y-3 rounded-lg bg-[#f1f5f9] p-3">
              <div className="space-y-1.5">
                <Label htmlFor="evidence-file">Tải ảnh minh chứng sự cố / tai nạn lên Cloud</Label>
                <Input
                  id="evidence-file"
                  type="file"
                  accept="image/*"
                  disabled={uploadingEvidence}
                  className="bg-white"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setUploadingEvidence(true);
                    try {
                      const url = await uploadChatImage(`appeals-${conversationId}`, file);
                      setEvidenceUrl(url);
                      setStatusNotice("Đã tải ảnh minh chứng lên Cloud Storage.");
                    } catch {
                      setStatusNotice("Không thể tải ảnh minh chứng lên.");
                    }
                    setUploadingEvidence(false);
                  }}
                />
                <p className="text-xs font-normal text-[#475569]">
                  {uploadingEvidence
                    ? "Đang tải ảnh lên Supabase Cloud Storage..."
                    : "Chọn ảnh chụp sự cố hỏng xe, xẹp lốp hoặc tai nạn; hệ thống tự tạo link lưu trữ."}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="evidence-url">Link ảnh minh chứng (tự điền sau khi tải hoặc dán link)</Label>
                <Input
                  id="evidence-url"
                  value={evidenceUrl}
                  onChange={(e) => setEvidenceUrl(e.target.value)}
                  placeholder="https://jpbghbnstzogrgojgqqi.supabase.co/storage/v1/object/public/chat-images/..."
                  className="bg-white"
                />
                {evidenceUrl && (
                  <a
                    href={evidenceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-xs font-bold text-[#0f766e]"
                  >
                    Mở xem ảnh đã tải lên
                  </a>
                )}
                <p className="text-xs font-normal text-[#475569]">
                  Link ảnh lưu trên Supabase Cloud Storage để Admin đối chiếu.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="incident-note">Mô tả sự cố / Lý do khiếu nại</Label>
                <Input
                  id="incident-note"
                  required
                  value={incidentNote}
                  onChange={(e) => setIncidentNote(e.target.value)}
                  placeholder="Xe bị xẹp lốp giữa đường, đã báo trong chat..."
                  className="bg-white"
                />
                <p className="text-xs font-normal text-[#475569]">
                  Đội ngũ Admin KTXGo sẽ đối chiếu và phản hồi trực tiếp trên hệ thống.
                </p>
              </div>
              <Button type="submit" className="w-full">
                Gửi báo cáo cho Admin
              </Button>
            </form>
          )}
        </Card>
      </div>
    </main>
  );
}
