"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { askKtxGoAssistant } from "@/lib/services/ai";
import { startOrGetConversation } from "@/lib/services/chat";
import type { RideWithDriver } from "@/types/database";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Bot, ExternalLink, MessageSquare, Send, Star, Trash2 } from "lucide-react";

type DashboardTab = "FEED" | "CREATE" | "INBOX" | "HISTORY" | "AI" | "PROFILE";

interface QaMessage {
  role: "user" | "assistant";
  text: string;
  matchedRides?: RideWithDriver[];
  actionTab?: {
    label: string;
    tab: "FEED" | "CREATE" | "INBOX" | "HISTORY" | "PROFILE";
  };
}

interface KtxAiAssistantProps {
  userId?: string;
  onNavigateTab?: (tab: DashboardTab) => void;
}

const DEFAULT_WELCOME_MESSAGE: QaMessage = {
  role: "assistant",
  text: "Xin chào! Mình là Trợ lý AI KTXGo.",
};

const AI_HISTORY_STORAGE_PREFIX = "ktxgo_ai_chat_history_v1";

function getHistoryStorageKey(userId?: string): string {
  return `${AI_HISTORY_STORAGE_PREFIX}:${userId || "default"}`;
}

const SAMPLE_QUESTIONS = [
  "Có chuyến nào từ KTX Khu B đi UIT hôm nay không?",
  "Hủy chuyến sát giờ bị trừ bao nhiêu điểm?",
  "Check-in GPS 200m hoạt động thế nào?",
  "Xe bị xẹp lốp có khiếu nại No-Show được không?",
  "Tôi muốn đăng chuyến đi nhờ",
];

export function KtxAiAssistant({ userId, onNavigateTab }: KtxAiAssistantProps) {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<QaMessage[]>(() => {
    if (typeof window === "undefined") return [DEFAULT_WELCOME_MESSAGE];
    try {
      const raw = window.localStorage.getItem(getHistoryStorageKey(userId));
      if (raw) {
        const parsed = JSON.parse(raw) as QaMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Ignore malformed cache
    }
    return [DEFAULT_WELCOME_MESSAGE];
  });
  const [loading, setLoading] = useState(false);
  const [openingRideId, setOpeningRideId] = useState<string | null>(null);
  const messagesBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const trimmed = messages.slice(-50);
      window.localStorage.setItem(
        getHistoryStorageKey(userId),
        JSON.stringify(trimmed)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [messages, userId]);

  const handleClearHistory = () => {
    setMessages([DEFAULT_WELCOME_MESSAGE]);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(getHistoryStorageKey(userId));
      } catch {
        // Ignore
      }
    }
  };

  useEffect(() => {
    const box = messagesBoxRef.current;
    if (box) {
      box.scrollTop = box.scrollHeight;
    }
  }, [messages, loading]);

  const hasStartedChat = messages.length > 1;

  const handleAsk = async (textToAsk?: string) => {
    const q = (textToAsk ?? question).trim();
    if (!q || loading) return;
    if (!textToAsk) setQuestion("");

    setMessages((prev) => [...prev, { role: "user", text: q }]);
    setLoading(true);

    const res = await askKtxGoAssistant(q);
    setMessages((prev) => [
      ...prev,
      {
        role: "assistant",
        text: res.answer,
        matchedRides: res.matchedRides,
        actionTab: res.actionTab,
      },
    ]);
    setLoading(false);
  };

  const handleOpenRideChat = async (ride: RideWithDriver) => {
    setOpeningRideId(ride.id);
    const res = await startOrGetConversation(
      ride.id,
      ride.origin_hotspot_id,
      ride.dest_hotspot_id
    );
    setOpeningRideId(null);
    if (res.ok && res.data?.conversationId) {
      router.push(`/chat?id=${res.data.conversationId}`);
      return;
    }
    setMessages((prev) => [
      ...prev,
      {
        role: "assistant",
        text: res.message || "Không thể mở chi tiết chuyến đi này.",
      },
    ]);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-lg font-bold text-[#0f172a]">
              Trợ lý AI Hỏi đáp &amp; Tìm chuyến KTXGo
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {hasStartedChat && (
              <button
                type="button"
                onClick={handleClearHistory}
                title="Xóa lịch sử trò chuyện AI"
                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 text-xs font-semibold text-[#60758A] transition hover:border-[#E76F75]/40 hover:bg-[#E76F75]/10 hover:text-[#C8434A]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa lịch sử</span>
              </button>
            )}
            <Bot className="h-5 w-5 shrink-0 text-[#0f766e]" />
          </div>
        </div>

        <div
          ref={messagesBoxRef}
          className="h-96 space-y-3 overflow-y-auto rounded-lg bg-[#f1f5f9] p-3"
        >
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[88%] space-y-2 rounded-xl px-3.5 py-2.5 text-sm font-normal whitespace-pre-line ${
                  m.role === "user"
                    ? "bg-[#0f766e] text-white"
                    : "bg-white text-[#0f172a] shadow-xs"
                }`}
              >
                <p>{m.text}</p>

                {m.matchedRides && m.matchedRides.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {m.matchedRides.map((ride) => (
                      <div
                        key={ride.id}
                        className="rounded-lg border border-[#DCE5EE] bg-[#F7FBFA] p-2.5 text-xs space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-[#182B43]">
                            {ride.origin_hotspot.name} → {ride.dest_hotspot.name}
                          </p>
                          <span className="shrink-0 rounded-md bg-[#DDF5EF] px-2 py-0.5 font-bold text-[#008F78]">
                            {ride.proposed_fee === 0
                              ? "0đ Miễn phí"
                              : `${ride.proposed_fee.toLocaleString("vi-VN")}đ`}
                          </span>
                        </div>
                        <p className="text-[#475569]">
                          Giờ đi:{" "}
                          <strong className="text-[#182B43]">
                            {new Date(ride.departure_time).toLocaleTimeString("vi-VN", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}{" "}
                            ·{" "}
                            {new Date(ride.departure_time).toLocaleDateString("vi-VN", {
                              day: "2-digit",
                              month: "2-digit",
                            })}
                          </strong>{" "}
                          · Chủ xe: <strong className="text-[#182B43]">{ride.driver.full_name}</strong>{" "}
                          <span className="inline-flex items-center gap-0.5 text-[#9A6B06]">
                            <Star className="h-3 w-3 fill-[#F4B942] text-[#F4B942]" />
                            {ride.driver.rating_avg.toFixed(1)}
                          </span>
                          {ride.has_extra_helmet ? " · Có mũ phụ" : ""}
                        </p>
                        <div className="flex flex-wrap gap-2 pt-0.5">
                          <button
                            type="button"
                            disabled={openingRideId === ride.id}
                            onClick={() => void handleOpenRideChat(ride)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#008F78] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#087F72] disabled:opacity-50"
                          >
                            <MessageSquare className="h-3 w-3" />
                            {openingRideId === ride.id
                              ? "Đang mở..."
                              : "Xem chi tiết & Nhắn tin"}
                          </button>
                          {onNavigateTab && (
                            <button
                              type="button"
                              onClick={() => onNavigateTab("FEED")}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#182B43] hover:bg-[#DDF5EF]/60"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Xem trên Bảng tin
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {m.actionTab && onNavigateTab && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigateTab(m.actionTab!.tab)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#008F78]/30 bg-[#DDF5EF] px-3 py-1.5 text-xs font-bold text-[#008F78] hover:bg-[#008F78] hover:text-white transition-colors"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {m.actionTab.label}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <div
          className={
            hasStartedChat
              ? "no-scrollbar flex gap-1.5 overflow-x-auto pb-1"
              : "flex flex-wrap gap-1.5"
          }
        >
          {SAMPLE_QUESTIONS.map((q) => (
            <Button
              key={q}
              variant="subtle"
              onClick={() => handleAsk(q)}
              className={`px-2.5 py-1.5 text-xs font-normal ${
                hasStartedChat ? "shrink-0 whitespace-nowrap" : ""
              }`}
            >
              {q}
            </Button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk();
          }}
          className="space-y-1.5"
        >
          <Label htmlFor="ai-question">Câu hỏi hoặc yêu cầu tìm chuyến</Label>
          <div className="flex items-center gap-2">
            <Input
              id="ai-question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="VD: Có chuyến từ khu B đi UIT chiều nay không? hoặc Hủy chuyến bị trừ mấy điểm?"
            />
            <Button type="submit" disabled={loading} className="shrink-0">
              <Send className="h-4 w-4" />
            </Button>
          </div>
          {loading && (
            <p className="text-xs font-normal text-[#475569]">
              Trợ lý AI đang quét dữ liệu...
            </p>
          )}
        </form>
      </Card>
    </div>
  );
}
