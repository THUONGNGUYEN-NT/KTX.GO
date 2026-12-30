"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  getUserInbox,
  type GroupedInboxThread,
} from "@/lib/services/inbox";
import { markConversationRead, sendMessage } from "@/lib/services/chat";
import { getBrowserSessionUid, readBrowserDb } from "@/lib/local-browser-db";
import { getMatchStatusMeta } from "@/lib/utils/format";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface ChatInboxProps {
  onUnreadChange?: (count: number) => void;
}

interface ThreadMessage {
  id: string;
  sender_id: string;
  content: string | null;
  image_url: string | null;
  created_at: string;
}

function formatRelativeShort(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60_000);
  if (diffMin < 1) return "Vừa xong";
  if (diffMin < 60) return `${diffMin} phút`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH} giờ`;
  const dd = String(d.getDate()).padStart(2, "0");
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mo}`;
}

export function ChatInbox({ onUnreadChange }: ChatInboxProps) {
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [threads, setThreads] = useState<GroupedInboxThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTab, setFilterTab] = useState<"ALL" | "UNREAD">("ALL");

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadInbox = useCallback(async () => {
    const res = await getUserInbox();
    if (res) {
      setCurrentUserId(res.currentUserId);
      setThreads(res.threads);
      onUnreadChange?.(res.totalUnread);
    }
    setLoading(false);
  }, [onUnreadChange]);

  useEffect(() => {
    void loadInbox();
    const supabase = createClient();

    const channel = supabase
      .channel("ktxgo-inbox-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversations" },
        () => {
          void loadInbox();
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        () => {
          void loadInbox();
        }
      )
      .subscribe();

    const poll = setInterval(() => void loadInbox(), 6000);

    return () => {
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [loadInbox]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((t) => {
      if (filterTab === "UNREAD" && t.totalUnread <= 0) return false;
      if (q) {
        const hay = `${t.otherPersonName} ${t.otherPersonUniversity} ${t.lastMessage || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [threads, searchQuery, filterTab]);

  const selectedThread = useMemo(
    () => threads.find((t) => t.otherUserId === selectedUserId) ?? null,
    [threads, selectedUserId]
  );

  // Tự chọn người dùng đầu tiên trên màn hình lớn nếu chưa chọn
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.innerWidth >= 768 &&
      !selectedUserId &&
      filteredThreads.length > 0
    ) {
      setSelectedUserId(filteredThreads[0].otherUserId);
    }
  }, [filteredThreads, selectedUserId]);

  const loadMessagesForThread = useCallback(
    async (thread: GroupedInboxThread) => {
      setLoadingMsgs(true);
      const convIds = thread.conversations.map((c) => c.id);
      const localUid = getBrowserSessionUid();

      if (localUid) {
        const db = readBrowserDb();
        const msgs = db.messages
          .filter((m) => convIds.includes(m.conversation_id))
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        setMessages(msgs);
        setLoadingMsgs(false);
        return;
      }

      const supabase = createClient();
      const { data } = await supabase
        .from("messages")
        .select("id, sender_id, content, image_url, created_at")
        .in("conversation_id", convIds)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .limit(100);

      setMessages((data as ThreadMessage[]) || []);
      setLoadingMsgs(false);

      if (currentUserId) {
        for (const cid of convIds) {
          void markConversationRead(cid);
        }
      }
    },
    [currentUserId]
  );

  useEffect(() => {
    if (!selectedThread) {
      setMessages([]);
      return;
    }
    void loadMessagesForThread(selectedThread);
  }, [selectedThread, loadMessagesForThread]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, selectedUserId]);

  // Đồng bộ tin nhắn mới của cuộc trò chuyện đang mở
  useEffect(() => {
    if (!selectedThread) return;
    const convIds = new Set(selectedThread.conversations.map((c) => c.id));
    const supabase = createClient();
    const ch = supabase
      .channel(`ktxgo-split-chat-${selectedThread.otherUserId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        (payload) => {
          const row = payload.new as {
            id: string;
            conversation_id: string;
            sender_id: string;
            content: string | null;
            image_url: string | null;
            created_at: string;
          };
          if (!convIds.has(row.conversation_id)) return;
          setMessages((prev) =>
            prev.some((m) => m.id === row.id) ? prev : [...prev, row]
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [selectedThread]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedThread || !currentUserId || selectedThread.isExpired) return;
    const text = draft.trim();
    if (!text) return;

    setSending(true);
    setSendError(null);
    const convId = selectedThread.primaryConversation.id;
    const res = await sendMessage(convId, currentUserId, text);
    setSending(false);

    if (!res.ok) {
      setSendError(res.message);
      return;
    }
    setDraft("");
    await loadMessagesForThread(selectedThread);
    void loadInbox();
  };

  if (loading) {
    return (
      <Card className="p-6">
        <p className="text-sm font-bold text-[#182B43]">
          Đang tải danh sách trò chuyện...
        </p>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden rounded-[16px] border-[#E2EAF2] p-0">
      <div className="grid h-[calc(100vh-190px)] min-h-[520px] grid-cols-1 md:grid-cols-12">
        {/* CỘT TRÁI: DANH SÁCH NGƯỜI DÙNG (KIỂU ZALO) */}
        <aside
          className={`flex flex-col border-r border-[#E2EAF2] bg-white md:col-span-4 lg:col-span-4 ${
            selectedThread ? "hidden md:flex" : "flex"
          }`}
        >
          {/* Ô tìm kiếm & nút làm mới */}
          <div className="space-y-2.5 border-b border-[#EEF2F6] p-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#60758A]" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm kiếm"
                  className="h-9 rounded-full border-[#E2EAF2] bg-[#F2F6FA] pl-9 text-[13px] focus:bg-white"
                />
              </div>
              <button
                type="button"
                onClick={() => void loadInbox()}
                title="Làm mới"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#60758A] hover:bg-[#F2F6FA] hover:text-[#008F78]"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-4 px-1 text-[13px] font-semibold">
              <button
                type="button"
                onClick={() => setFilterTab("ALL")}
                className={`border-b-2 pb-1 transition-colors ${
                  filterTab === "ALL"
                    ? "border-[#008F78] text-[#008F78]"
                    : "border-transparent text-[#60758A] hover:text-[#182B43]"
                }`}
              >
                Tất cả
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("UNREAD")}
                className={`border-b-2 pb-1 transition-colors ${
                  filterTab === "UNREAD"
                    ? "border-[#008F78] text-[#008F78]"
                    : "border-transparent text-[#60758A] hover:text-[#182B43]"
                }`}
              >
                Chưa đọc
              </button>
            </div>
          </div>

          {/* Danh sách cuộc trò chuyện theo từng người dùng */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#F2F6FA]">
            {filteredThreads.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-[#60758A]">
                Chưa có cuộc trò chuyện nào.
              </div>
            ) : (
              filteredThreads.map((thread) => {
                const active = thread.otherUserId === selectedUserId;
                return (
                  <button
                    key={thread.otherUserId}
                    type="button"
                    onClick={() => {
                      setSelectedUserId(thread.otherUserId);
                      setSendError(null);
                    }}
                    className={`flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors ${
                      active ? "bg-[#DDF5EF]/75" : "hover:bg-[#F2F6FA]"
                    }`}
                  >
                    {thread.otherPersonAvatar ? (
                      <img
                        src={thread.otherPersonAvatar}
                        alt={thread.otherPersonName}
                        className="h-11 w-11 shrink-0 rounded-full border border-[#E2EAF2] object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#008F78] text-[15px] font-bold text-white">
                        {thread.otherPersonName.trim().charAt(0).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[14px] font-bold text-[#182B43]">
                          {thread.otherPersonName}
                        </p>
                        <span className="shrink-0 text-[11px] text-[#60758A]">
                          {formatRelativeShort(thread.lastMessageAt)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[12.5px] text-[#60758A]">
                          {thread.lastMessage || "Chưa có tin nhắn nào"}
                        </p>
                        {thread.totalUnread > 0 ? (
                          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#E76F75] px-1.5 text-[10px] font-bold text-white">
                            {thread.totalUnread}
                          </span>
                        ) : thread.isExpired ? (
                          <span className="shrink-0 rounded bg-[#F2F6FA] px-1.5 py-0.5 text-[10px] font-semibold text-[#60758A]">
                            Hết hạn
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* CỘT PHẢI: KHUNG NỘI DUNG TRÒ CHUYỆN */}
        <section
          className={`flex flex-col bg-[#F2F6FA]/70 md:col-span-8 lg:col-span-8 ${
            selectedThread ? "flex" : "hidden md:flex"
          }`}
        >
          {!selectedThread ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#DDF5EF] text-[#008F78]">
                <MessageSquare className="h-7 w-7" />
              </div>
              <p className="text-[15px] font-bold text-[#182B43]">
                Chọn một cuộc trò chuyện để bắt đầu
              </p>
              <p className="max-w-xs text-[13px] text-[#60758A]">
                Các cuộc trò chuyện được gom theo từng người dùng để bạn theo dõi liền mạch và gọn gàng hơn.
              </p>
            </div>
          ) : (
            <>
              {/* Tiêu đề khung chat */}
              <div className="flex items-center justify-between gap-3 border-b border-[#E2EAF2] bg-white px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedUserId(null)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#60758A] hover:bg-[#F2F6FA] md:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  {selectedThread.otherPersonAvatar ? (
                    <img
                      src={selectedThread.otherPersonAvatar}
                      alt={selectedThread.otherPersonName}
                      className="h-10 w-10 shrink-0 rounded-full border border-[#E2EAF2] object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#008F78] text-[14px] font-bold text-white">
                      {selectedThread.otherPersonName
                        .trim()
                        .charAt(0)
                        .toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-[15px] font-bold text-[#182B43]">
                        {selectedThread.otherPersonName}
                      </p>
                      <span
                        className={`rounded-[6px] px-2 py-0.5 text-[10.5px] font-bold ${
                          getMatchStatusMeta(
                            selectedThread.primaryConversation.match_status
                          ).badgeClass
                        }`}
                      >
                        {
                          getMatchStatusMeta(
                            selectedThread.primaryConversation.match_status
                          ).label
                        }
                      </span>
                    </div>
                    <p className="truncate text-[12px] text-[#60758A]">
                      {selectedThread.primaryConversation.pickupName} →{" "}
                      {selectedThread.primaryConversation.dropoffName}
                    </p>
                  </div>
                </div>

                <Link
                  href={`/chat?id=${selectedThread.primaryConversation.id}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-[10px] border border-[#DCE5EE] bg-[#F2F6FA] px-3 py-1.5 text-[12px] font-semibold text-[#008F78] hover:bg-[#DDF5EF]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Chi tiết chuyến</span>
                </Link>
              </div>

              {/* Vùng hiển thị tin nhắn */}
              <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-4">
                {loadingMsgs ? (
                  <p className="text-center text-[13px] text-[#60758A]">
                    Đang tải tin nhắn...
                  </p>
                ) : messages.length === 0 ? (
                  <p className="text-center text-[13px] text-[#60758A]">
                    Chưa có tin nhắn nào. Hãy gửi lời chào đầu tiên.
                  </p>
                ) : (
                  messages.map((m) => {
                    const isMine = m.sender_id === currentUserId;
                    return (
                      <div
                        key={m.id}
                        className={`flex ${
                          isMine ? "justify-end" : "justify-start"
                        }`}
                      >
                        <div
                          className={`max-w-[75%] rounded-[14px] px-3.5 py-2 text-[13.5px] shadow-xs ${
                            isMine
                              ? "bg-[#DDF5EF] text-[#182B43]"
                              : "border border-[#E2EAF2] bg-white text-[#182B43]"
                          }`}
                        >
                          {m.image_url && (
                            <img
                              src={m.image_url}
                              alt="Hình ảnh đính kèm"
                              className="mb-1.5 max-h-56 rounded-[10px] object-cover"
                            />
                          )}
                          {m.content && <p className="break-words">{m.content}</p>}
                          <p className="mt-1 text-right text-[10px] text-[#60758A]">
                            {new Date(m.created_at).toLocaleTimeString("vi-VN", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Khung nhập tin nhắn hoặc thông báo đã hết hạn */}
              <div className="border-t border-[#E2EAF2] bg-white p-3">
                {selectedThread.isExpired ? (
                  <div className="rounded-[10px] bg-[#F2F6FA] px-4 py-2.5 text-center text-[12.5px] font-medium text-[#60758A]">
                    Cuộc trò chuyện này đã hết hạn hoặc đã kết thúc — không thể gửi thêm tin nhắn mới.
                  </div>
                ) : (
                  <form onSubmit={handleSend} className="space-y-1.5">
                    {sendError && (
                      <p className="text-[12px] font-semibold text-[#C8434A]">
                        {sendError}
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <Input
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        placeholder={`Nhập tin nhắn gửi tới ${selectedThread.otherPersonName}...`}
                        className="h-10 rounded-full border-[#DCE5EE] bg-[#F2F6FA] px-4 text-[13.5px] focus:bg-white"
                      />
                      <Button
                        type="submit"
                        disabled={sending || !draft.trim()}
                        className="h-10 rounded-full px-4"
                      >
                        <Send className="h-4 w-4" />
                        <span className="hidden sm:inline">Gửi</span>
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </Card>
  );
}
