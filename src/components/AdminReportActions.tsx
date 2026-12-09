"use client";

import { useState } from "react";
import {
  Ban,
  Bot,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import {
  banUserPermanently,
  resolveIncidentReport,
} from "@/lib/services/admin";
import { moderateContentWithAi } from "@/lib/services/ai";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Props {
  reportId: string;
  reporterId: string;
  accusedUserId: string | null;
  reason: string;
  currentResolution: string | null;
  onUpdated?: () => void;
}

export function AdminReportActions({
  reportId,
  reporterId,
  accusedUserId,
  reason,
  currentResolution,
  onUpdated,
}: Props) {
  void reporterId;
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const handleAction = async (
    fn: () => Promise<{ ok: boolean; message: string }>,
    refreshAfter = true
  ) => {
    setLoading(true);
    setFeedback(null);
    const res = await fn();
    setFeedback({ ok: res.ok, text: res.message });
    setLoading(false);
    if (res.ok && refreshAfter) {
      setNote("");
      onUpdated?.();
    }
  };

  return (
    <div className="mt-3 space-y-3 border-t border-[#E2EAF2] pt-3">
      <div className="space-y-1.5">
        <label className="text-[12px] font-semibold text-[#60758A]">
          Ghi chú / Kết luận xử lý của Cán bộ quản lý
        </label>
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="VD: Đã xác minh ảnh minh chứng, gỡ phạt / nhắc nhở sinh viên..."
          className="h-10 rounded-[10px] border-[#DCE5EE] bg-[#F2F6FA]/70 text-[13px] focus:bg-[#FFFFFF]"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {reason === "APPEAL" ? (
          <Button
            type="button"
            variant="primary"
            disabled={loading}
            onClick={() =>
              handleAction(() => resolveIncidentReport(reportId, "APPROVED", note))
            }
            className="h-9 px-3 text-[13px]"
          >
            <CheckCircle2 className="h-4 w-4" />
            Duyệt khiếu nại (Gỡ phạt)
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            disabled={loading}
            onClick={() =>
              handleAction(() => resolveIncidentReport(reportId, "RESOLVED", note))
            }
            className="h-9 px-3 text-[13px]"
          >
            <CheckCircle2 className="h-4 w-4" />
            Duyệt đã xử lý
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          disabled={loading}
          onClick={() =>
            handleAction(() => resolveIncidentReport(reportId, "REJECTED", note))
          }
          className="h-9 px-3 text-[13px]"
        >
          <XCircle className="h-4 w-4 text-[#60758A]" />
          Từ chối
        </Button>

        <Button
          type="button"
          variant="secondary"
          disabled={loading}
          onClick={() =>
            handleAction(async () => {
              const mod = await moderateContentWithAi(
                `Báo cáo loại ${reason}. Ghi chú xử lý: ${note || "chưa có"}`
              );
              return {
                ok: true,
                message: `Kiểm duyệt AI (${mod.source}): ${mod.safe ? "Hợp lệ" : "Cần lưu ý"} — ${mod.reason}`,
              };
            }, false)
          }
          className="h-9 px-3 text-[13px]"
        >
          <Bot className="h-4 w-4" />
          Gợi ý AI
        </Button>

        <Button
          type="button"
          variant="danger"
          disabled={loading}
          onClick={() => {
            if (
              !window.confirm(
                "Xác nhận khóa vĩnh viễn tài khoản vi phạm liên quan tới báo cáo này?"
              )
            ) {
              return;
            }
            void handleAction(() =>
              banUserPermanently(reportId, note, accusedUserId)
            );
          }}
          className="h-9 px-3 text-[13px]"
        >
          <Ban className="h-4 w-4" />
          Khóa vĩnh viễn
        </Button>
      </div>

      {currentResolution && (
        <div className="rounded-[10px] bg-[#DDF5EF] px-3 py-2 text-[12px] font-semibold text-[#087F72]">
          Kết luận hiện tại: {currentResolution}
        </div>
      )}

      {feedback && (
        <p
          className={`rounded-[10px] px-3 py-2 text-[12px] font-medium ${
            feedback.ok
              ? "bg-[#F2F6FA] text-[#182B43]"
              : "bg-[#E76F75]/10 text-[#E76F75]"
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}
