"use client";

import { useState } from "react";
import { banUserPermanently, resolveAppeal } from "@/lib/services/admin";
import { moderateContentWithAi } from "@/lib/services/ai";

interface Props {
  reportId: string;
  reporterId: string;
  accusedUserId: string;
  reason: string;
  currentResolution: string | null;
}

export function AdminReportActions({
  reportId,
  reporterId,
  accusedUserId,
  reason,
  currentResolution,
}: Props) {
  void reporterId;
  void accusedUserId;
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleAction = async (fn: () => Promise<{ ok: boolean; message: string }>) => {
    setLoading(true);
    const res = await fn();
    setFeedback(res.message);
    setLoading(false);
  };

  return (
    <div className="mt-3 space-y-2 pt-3">
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Ghi chú xử lý của Admin..."
        className="w-full rounded-lg bg-[#f1f5f9] px-3 py-1.5 text-xs outline-none"
      />
      <div className="flex flex-wrap gap-2">
        {reason === "APPEAL" && (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleAction(() => resolveAppeal(reportId, true, note))}
              className="rounded-lg bg-[#0f766e] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
            >
              Duyệt khiếu nại (Gỡ phạt)
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleAction(() => resolveAppeal(reportId, false, note))}
              className="rounded-lg bg-[#f1f5f9] px-3 py-1.5 text-xs font-bold text-[#0f172a] disabled:opacity-50"
            >
              Từ chối
            </button>
          </>
        )}
        <button
          type="button"
          disabled={loading}
          onClick={() =>
            handleAction(async () => {
              const mod = await moderateContentWithAi(
                `Báo cáo loại ${reason}. Ghi chú: ${note || "không có"}`
              );
              return {
                ok: true,
                message: `Kiểm duyệt AI (${mod.source}): ${mod.safe ? "Hợp lệ" : "Cảnh báo"} - ${mod.reason}`,
              };
            })
          }
          className="rounded-lg bg-[#ccf1eb] px-3 py-1.5 text-xs font-bold text-[#0f766e] disabled:opacity-50"
        >
          Kiểm duyệt AI
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => handleAction(() => banUserPermanently(reportId, note))}
          className="rounded-lg bg-[#0f172a] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
        >
          Khóa vĩnh viễn
        </button>
      </div>
      {currentResolution && (
        <p className="text-xs font-medium text-teal-800">Trạng thái: {currentResolution}</p>
      )}
      {feedback && <p className="text-xs text-slate-600">{feedback}</p>}
    </div>
  );
}
