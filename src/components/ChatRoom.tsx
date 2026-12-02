"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { authorizeVoiceCall, confirmTwoWayMatch, sendMessage } from "@/lib/services/chat";
import {
  cancelConfirmedTrip,
  checkInAtPickup,
  completeTrip,
  reportNoShow,
  submitAppealReport,
  submitReview,
} from "@/lib/services/trips";
import { evaluateCancelTier } from "@/lib/utils/penalties";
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
  isDriver: boolean;
  initialMessages: ChatMessage[];
  initialMatchStatus: MatchStatus;
  initialDriverConfirmedAt: string | null;
  initialPassengerConfirmedAt: string | null;
  initialDriverCheckinAt: string | null;
  initialPassengerCheckinAt: string | null;
  pickupName: string;
  dropoffName: string;
  departureTime: string;
  shareToken: string | null;
}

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

export function ChatRoom({
  conversationId,
  currentUserId,
  isDriver,
  initialMessages,
  initialMatchStatus,
  initialDriverConfirmedAt,
  initialPassengerConfirmedAt,
  initialDriverCheckinAt,
  initialPassengerCheckinAt,
  pickupName,
  dropoffName,
  departureTime,
  shareToken,
}: ChatRoomProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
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
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [inCall, setInCall] = useState(false);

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
  const [incidentNote, setIncidentNote] = useState("");

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const supabase = createClient();

    const markRead = async () => {
      await supabase
        .from("messages")
        .update({ is_read: true })
        .eq("conversation_id", conversationId)
        .neq("sender_id", currentUserId)
        .eq("is_read", false);
    };

    const syncLatest = async () => {
      const [{ data: latestMsgs }, { data: latestConv }] = await Promise.all([
        supabase
          .from("messages")
          .select("id, sender_id, content, image_url, created_at")
          .eq("conversation_id", conversationId)
          .order("created_at", { ascending: true }),
        supabase
          .from("conversations")
          .select(
            "match_status, driver_confirmed_at, passenger_confirmed_at, driver_checkin_at, passenger_checkin_at"
          )
          .eq("id", conversationId)
          .single(),
      ]);

      if (latestMsgs) {
        setMessages(latestMsgs as ChatMessage[]);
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
          setMessages((prev) =>
            prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]
          );
          if (newMsg.sender_id !== currentUserId) {
            markRead();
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
      .subscribe();

    const poll = setInterval(syncLatest, 3000);

    return () => {
      clearInterval(poll);
      supabase.removeChannel(msgChannel);
    };
  }, [conversationId, currentUserId]);

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend ?? inputText).trim();
    if (!text) return;
    if (!textToSend) setInputText("");
    const res = await sendMessage(conversationId, text);
    if (!res.ok) {
      setStatusNotice(res.message);
      return;
    }
    if (res.data) {
      const sent = res.data;
      setMessages((prev) =>
        prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
      );
    }
  };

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

  const cleanupCall = () => {
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    setInCall(false);
  };

  const handleToggleVoiceCall = async () => {
    if (inCall) {
      cleanupCall();
      setStatusNotice("Đã kết thúc cuộc gọi thoại.");
      return;
    }

    const auth = await authorizeVoiceCall(conversationId);
    if (!auth.ok || !auth.data) {
      setStatusNotice(auth.message);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localStreamRef.current = stream;
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.ontrack = (event) => {
        if (remoteAudioRef.current && event.streams[0]) {
          remoteAudioRef.current.srcObject = event.streams[0];
        }
      };

      const supabase = createClient();
      const callChannel = supabase.channel(auth.data.channelName);

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          callChannel.send({
            type: "broadcast",
            event: "webrtc-signal",
            payload: { from: currentUserId, candidate: event.candidate },
          });
        }
      };

      callChannel
        .on("broadcast", { event: "webrtc-signal" }, async ({ payload }) => {
          if (payload.from === currentUserId) return;
          if (payload.offer) {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            callChannel.send({
              type: "broadcast",
              event: "webrtc-signal",
              payload: { from: currentUserId, answer },
            });
          } else if (payload.answer) {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.answer));
          } else if (payload.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
          }
        })
        .subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            callChannel.send({
              type: "broadcast",
              event: "webrtc-signal",
              payload: { from: currentUserId, offer },
            });
          }
        });

      setInCall(true);
      setStatusNotice("Đang kết nối cuộc gọi thoại qua ID tài khoản...");
    } catch {
      cleanupCall();
      setStatusNotice("Không thể truy cập micro để thực hiện cuộc gọi.");
    }
  };

  const myConfirmed = isDriver ? Boolean(driverConfirmedAt) : Boolean(passengerConfirmedAt);
  const myCheckedIn = isDriver ? Boolean(driverCheckinAt) : Boolean(passengerCheckinAt);
  const bothCheckedIn = Boolean(driverCheckinAt && passengerCheckinAt);

  // Check-in GPS 10-minute window countdown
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
      <audio ref={remoteAudioRef} autoPlay className="hidden" />

      {/* Header */}
      <header className="rounded-xl bg-[#0f766e] p-4 text-white space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5">
            <Link href="/" className="text-xs font-bold text-[#ccf1eb]">
              Quay lại Bảng tin
            </Link>
            <h1 className="text-lg font-bold">
              {pickupName} -&gt; {dropoffName}
            </h1>
            <p className="text-xs font-normal text-[#f0fdfa]">
              Giờ đi: {new Date(departureTime).toLocaleString("vi-VN")} • Trạng thái: {matchStatus}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="secondary"
              onClick={handleToggleVoiceCall}
              className="px-3 py-1.5"
            >
              {inCall ? <PhoneOff className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
              {inCall ? "Tắt gọi" : "Gọi thoại"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => setShowSosPanel(!showSosPanel)}
              className="px-3 py-1.5"
            >
              <ShieldAlert className="h-4 w-4" />
              SOS
            </Button>
          </div>
        </div>

        <p className="text-xs font-normal text-[#ccf1eb]">
          Hỗ trợ Gọi thoại trực tiếp qua ID tài khoản bất kỳ lúc nào và nút SOS khẩn cấp Làng Đại học.
        </p>
      </header>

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
          <div className="space-y-2">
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
          <p className="text-xs font-normal text-[#475569]">
            Hoặc dùng nút Chia sẻ hành trình bên dưới để gửi thông tin xe cho bạn cùng phòng KTX.
          </p>
        </Card>
      )}

      {/* Action Panel: Chốt chuyến 2 chiều / Check-in GPS / Gọi / Chia sẻ / Hủy */}
      <Card className="space-y-3">
        {matchStatus === "CHATTING" && (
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
            {/* GPS Check-in + Countdown 10p */}
            <div className="rounded-lg bg-[#f0fdfa] p-3 space-y-2">
              <p className="text-sm font-bold text-[#0f766e]">{gpsCountdownText}</p>
              <Button
                disabled={myCheckedIn}
                onClick={handleGpsCheckin}
                className="w-full"
              >
                <MapPin className="h-4 w-4" />
                {myCheckedIn ? "Đã Check-in GPS thành công" : "Tôi đã có mặt (Check-in GPS)"}
              </Button>
              <p className="text-xs font-normal text-[#475569]">
                Hệ thống đo khoảng cách Haversine trong bán kính 200m quanh {pickupName}.
              </p>
            </div>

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

            {/* Gọi thoại nội bộ & Chia sẻ hành trình */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Button
                  variant="secondary"
                  onClick={handleToggleVoiceCall}
                  className="w-full"
                >
                  {inCall ? <PhoneOff className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
                  {inCall ? "Tắt gọi" : "Gọi thoại"}
                </Button>
                <p className="text-xs font-normal text-[#475569]">
                  Gọi qua ID tài khoản.
                </p>
              </div>

              <div className="space-y-1">
                <Button
                  variant="subtle"
                  onClick={handleCopyShareLink}
                  className="w-full"
                >
                  <Share2 className="h-4 w-4" />
                  Chia sẻ
                </Button>
                <p className="text-xs font-normal text-[#475569]">
                  Gửi lộ trình cho người thân.
                </p>
              </div>
            </div>

            {/* Hủy chuyến & Báo No-Show */}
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

            {/* Cảnh báo Hủy chuyến 3 mốc */}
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
                    disabled={!cancelEval.allowed}
                    onClick={handleConfirmCancel}
                  >
                    Xác nhận hủy
                  </Button>
                  <Button
                    variant="subtle"
                    onClick={() => setShowCancelConfirm(false)}
                  >
                    Giữ chuyến
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Màn hình Đánh giá 1-5 sao khi COMPLETED */}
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

        {/* Nút mở Báo cáo sự cố / Khiếu nại */}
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
              <Label htmlFor="evidence-url">Đường dẫn ảnh minh chứng (nếu có)</Label>
              <Input
                id="evidence-url"
                value={evidenceUrl}
                onChange={(e) => setEvidenceUrl(e.target.value)}
                placeholder="https://..."
                className="bg-white"
              />
              <p className="text-xs font-normal text-[#475569]">
                Ảnh chụp sự cố xe hoặc màn hình trao đổi làm bằng chứng cho Admin.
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

      {statusNotice && (
        <div className="rounded-lg bg-[#ccf1eb] p-3 text-xs font-bold text-[#0f766e]">
          {statusNotice}
        </div>
      )}

      {/* Box Chat 1-1 Realtime */}
      <Card className="space-y-3">
        <div className="space-y-0.5">
          <h2 className="text-lg font-bold text-[#0f172a]">Box Chat 1-1</h2>
          <p className="text-xs font-normal text-[#475569]">
            Tin nhắn đồng bộ Realtime, chỉ 2 người trong chuyến mới đọc được (RLS).
          </p>
        </div>

        <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg bg-[#f1f5f9] p-3">
          {messages.length === 0 ? (
            <p className="text-xs font-normal text-[#475569]">
              Chưa có tin nhắn nào. Hãy dùng Quick Replies bên dưới để bắt đầu trao đổi.
            </p>
          ) : (
            messages.map((m) => {
              const isMe = m.sender_id === currentUserId;
              return (
                <div
                  key={m.id}
                  className={`flex ${isMe ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[80%] rounded-lg px-3 py-2 text-sm font-normal ${
                      isMe
                        ? "bg-[#0f766e] text-white"
                        : "bg-white text-[#0f172a]"
                    }`}
                  >
                    {m.content}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Quick Replies */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REPLIES.map((q) => (
              <Button
                key={q}
                variant="subtle"
                onClick={() => handleSend(q)}
                className="px-2.5 py-1.5 text-xs font-normal"
              >
                {q}
              </Button>
            ))}
          </div>
          <p className="text-xs font-normal text-[#475569]">
            Chọn nhanh câu hỏi phổ biến để tiết kiệm thời gian giờ cao điểm.
          </p>
        </div>

        {/* Nhập tin nhắn */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="space-y-1.5"
        >
          <div className="flex items-center gap-2">
            <Input
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Nhập tin nhắn trao đổi..."
            />
            <Button type="submit" aria-label="Gửi tin nhắn" className="shrink-0">
              <Send className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-xs font-normal text-[#475569]">
            Thống nhất điểm đón và tiền xăng trước khi bấm Chốt chuyến.
          </p>
        </form>
      </Card>
    </main>
  );
}
