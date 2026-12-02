"use client";

import { useState } from "react";
import { banUserPermanently, resolveAppeal } from "@/actions/admin";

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
    <div className="mt-3 space-y-2 border-t pt-3">
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Ghi chú xử lý của Admin..."
        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-teal-600"
      />
      <div className="flex flex-wrap gap-2">
        {reason === "APPEAL" && (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleAction(() => resolveAppeal(reportId, reporterId, true, note))}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              Duyệt khiếu nại (Gỡ phạt)
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleAction(() => resolveAppeal(reportId, reporterId, false, note))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
            >
              Từ chối
            </button>
          </>
        )}
        <button
          type="button"
          disabled={loading}
          onClick={() =>
            handleAction(() =>
              banUserPermanently(
                reportId,
                reason === "APPEAL" ? reporterId : accusedUserId,
                note
              )
            )
          }
          className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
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
