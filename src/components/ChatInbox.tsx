"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { getUserInbox, type InboxConversation } from "@/lib/services/inbox";
import { formatShortDateTime, getMatchStatusMeta } from "@/lib/utils/format";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface ChatInboxProps {
  onUnreadChange?: (count: number) => void;
}

export function ChatInbox({ onUnreadChange }: ChatInboxProps) {
  const [items, setItems] = useState<InboxConversation[]>([]);
  const [loading, setLoading] = useState(true);

  const loadInbox = useCallback(async () => {
    const res = await getUserInbox();
    if (res) {
      setItems(res.items);
      onUnreadChange?.(res.totalUnread);
    }
    setLoading(false);
  }, [onUnreadChange]);

  useEffect(() => {
    loadInbox();
    const supabase = createClient();

    const channel = supabase
      .channel("ktxgo-inbox-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversations" },
        () => {
          loadInbox();
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        () => {
          loadInbox();
        }
      )
      .subscribe();

    const poll = setInterval(loadInbox, 5000);

    return () => {
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [loadInbox]);

  return (
    <div className="space-y-4">
      <Card className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-[#0f172a]">
            Hộp thư &amp; Box Chat 1-1
          </h2>
          <Button variant="subtle" onClick={loadInbox} className="px-3 py-1.5">
            Làm mới
          </Button>
        </div>
        <p className="text-xs font-normal text-[#475569]">
          Khi có bạn đi nhờ nhắn tin hoặc Chủ xe phản hồi, cuộc hội thoại sẽ tự động xuất hiện tại đây theo thời gian thực.
        </p>
      </Card>

      {loading ? (
        <Card className="space-y-1">
          <p className="text-sm font-bold text-[#0f172a]">
            Đang tải hộp thư...
          </p>
          <p className="text-xs font-normal text-[#475569]">
            Kiểm tra các tin nhắn mới từ bạn đồng hành.
          </p>
        </Card>
      ) : items.length === 0 ? (
        <Card className="space-y-1">
          <p className="text-sm font-bold text-[#0f172a]">
            Chưa có cuộc trò chuyện nào
          </p>
          <p className="text-xs font-normal text-[#475569]">
            Hãy vào tab Tìm chuyến và bấm Nhắn tin trao đổi, hoặc chờ bạn đi nhờ nhắn tin cho chuyến bạn đã đăng.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((item) => {
            const statusMeta = getMatchStatusMeta(item.match_status);
            return (
            <Card key={item.id} className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-[#0f172a]">
                    {item.otherPersonName}
                  </p>
                  <p className="text-xs font-normal text-[#475569]">
                    {item.otherPersonUniversity} • {item.roleLabel}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {item.unreadCount > 0 && (
                    <span className="rounded-md bg-[#0f766e] px-2 py-0.5 text-xs font-bold text-white">
                      {item.unreadCount} mới
                    </span>
                  )}
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-bold ${statusMeta.badgeClass}`}
                  >
                    {statusMeta.label}
                  </span>
                </div>
              </div>

              <div className="rounded-lg bg-[#f1f5f9] p-3 space-y-1">
                <p className="text-xs font-bold text-[#0f172a]">
                  {item.pickupName} → {item.dropoffName}
                </p>
                <p className="text-xs font-normal text-[#475569]">
                  {item.lastMessage
                    ? `Tin nhắn cuối: ${item.lastMessage}`
                    : "Chưa có tin nhắn nào. Bấm để mở Box Chat."}
                </p>
              </div>

              <Link
                href={`/chat?id=${item.id}`}
                className="inline-flex w-full items-center justify-center rounded-lg bg-[#0f766e] px-4 py-2.5 text-sm font-bold text-white"
              >
                Mở Box Chat 1-1
              </Link>
              <p className="text-xs font-normal text-[#475569]">
                Khởi hành: {formatShortDateTime(item.departureTime)}
              </p>
            </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
