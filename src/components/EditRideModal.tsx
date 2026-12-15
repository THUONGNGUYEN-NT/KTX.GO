"use client";

import { useState } from "react";
import { AlertTriangle, Save, Trash2, X } from "lucide-react";
import { updateMyRide } from "@/lib/services/rides";
import { HOTSPOTS_SEED } from "@/lib/constants/hotspots";
import type { GenderFilter, Ride } from "@/types/database";

export type EditableRide = Pick<
  Ride,
  | "id"
  | "origin_hotspot_id"
  | "dest_hotspot_id"
  | "departure_time"
  | "proposed_fee"
  | "has_extra_helmet"
  | "gender_filter"
  | "note"
>;

export function isRideEditable(ride: {
  status: string;
  departure_time: string;
}): boolean {
  return (
    ride.status === "OPEN" &&
    new Date(ride.departure_time).getTime() > Date.now()
  );
}

export function getRideStatusMeta(ride: {
  status: string;
  departure_time: string;
}): { label: string; badgeClass: string } {
  const expiredOpen =
    ride.status === "OPEN" &&
    new Date(ride.departure_time).getTime() <= Date.now();
  if (expiredOpen || ride.status === "EXPIRED") {
    return {
      label: "Đã hết hạn",
      badgeClass: "bg-[#F2F6FA] text-[#60758A]",
    };
  }
  if (ride.status === "OPEN") {
    return {
      label: "Đang mở (Còn hạn)",
      badgeClass: "bg-[#DDF5EF] text-[#087F72]",
    };
  }
  if (ride.status === "MATCHED") {
    return {
      label: "Đã chốt người đi",
      badgeClass: "bg-[#DDF5EF] text-[#008F78]",
    };
  }
  if (ride.status === "COMPLETED") {
    return {
      label: "Hoàn thành",
      badgeClass: "bg-[#DDF5EF] text-[#087F72]",
    };
  }
  return {
    label: "Đã xóa / Hủy",
    badgeClass: "bg-[#E76F75]/15 text-[#C8434A]",
  };
}

const FEE_CHIPS = [0, 5000, 8000, 10000, 15000];

function toDateTimeLocal(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function EditRideModal({
  ride,
  onClose,
  onSaved,
}: {
  ride: EditableRide;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [originId, setOriginId] = useState<number>(ride.origin_hotspot_id);
  const [destId, setDestId] = useState<number>(ride.dest_hotspot_id);
  const [departureTime, setDepartureTime] = useState<string>(
    toDateTimeLocal(ride.departure_time)
  );
  const [proposedFee, setProposedFee] = useState<string>(
    String(ride.proposed_fee)
  );
  const [hasExtraHelmet, setHasExtraHelmet] = useState<boolean>(
    ride.has_extra_helmet
  );
  const [genderFilter, setGenderFilter] = useState<GenderFilter>(
    ride.gender_filter
  );
  const [note, setNote] = useState<string>(ride.note || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const parsedFee = Number(proposedFee || 0);
    const res = await updateMyRide(ride.id, {
      originHotspotId: originId,
      destHotspotId: destId,
      departureTime: new Date(departureTime).toISOString(),
      proposedFee: Number.isNaN(parsedFee) ? 0 : parsedFee,
      genderFilter,
      hasExtraHelmet,
      note,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-4 sm:items-center">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-slate-900">
            Chỉnh sửa tin đăng chuyến
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Điểm xuất phát
            </label>
            <select
              value={originId}
              onChange={(e) => setOriginId(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium focus:border-teal-600 focus:bg-white focus:outline-none"
            >
              {HOTSPOTS_SEED.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Điểm đến
            </label>
            <select
              value={destId}
              onChange={(e) => setDestId(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium focus:border-teal-600 focus:bg-white focus:outline-none"
            >
              {HOTSPOTS_SEED.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Giờ khởi hành
            </label>
            <input
              type="datetime-local"
              required
              value={departureTime}
              onChange={(e) => setDepartureTime(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Số tiền đề xuất (VNĐ)
            </label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {FEE_CHIPS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setProposedFee(String(amt))}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                    Number(proposedFee || 0) === amt
                      ? "bg-teal-700 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-700"
                  }`}
                >
                  {amt === 0 ? "0đ" : `${amt.toLocaleString("vi-VN")}đ`}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={0}
              step={1000}
              value={proposedFee}
              onChange={(e) => setProposedFee(e.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-bold focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs font-semibold">
              <span>Có mũ phụ</span>
              <input
                type="checkbox"
                checked={hasExtraHelmet}
                onChange={(e) => setHasExtraHelmet(e.target.checked)}
                className="h-4 w-4 accent-teal-700"
              />
            </label>
            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value as GenderFilter)}
              className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs font-semibold focus:outline-none"
            >
              <option value="ALL">Tất cả SV</option>
              <option value="SAME_GENDER">Chỉ cùng giới</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Ghi chú
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 p-2.5 text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#008F78] py-2.5 text-xs font-bold text-white hover:bg-[#087F72] disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Đang lưu..." : "Lưu thay đổi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DeleteRideConfirmModal({
  routeLabel,
  onClose,
  onConfirm,
}: {
  routeLabel: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#182B43]/60 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md space-y-4 rounded-[16px] border border-[#E76F75]/40 bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E76F75]/15 text-[#C8434A]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#182B43]">
                Xác nhận xóa tin đăng
              </h3>
              <p className="text-xs text-[#60758A]">
                Tin sẽ được gỡ khỏi Bảng tin tìm chuyến
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="rounded-lg p-1 text-[#60758A] hover:bg-[#F2F6FA]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="rounded-[12px] bg-[#F2F6FA] p-3 text-xs text-[#182B43]">
          Bạn có chắc chắn muốn xóa tin đăng tuyến{" "}
          <strong>{routeLabel}</strong> không?
        </p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="rounded-[12px] border border-[#DCE5EE] bg-white px-4 py-2 text-xs font-bold text-[#60758A] hover:bg-[#F2F6FA]"
          >
            Giữ lại
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={async () => {
              setDeleting(true);
              try {
                await onConfirm();
              } finally {
                setDeleting(false);
              }
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-[12px] bg-[#E76F75] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#D45B61] disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{deleting ? "Đang xóa..." : "Xác nhận xóa tin"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
