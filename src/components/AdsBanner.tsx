"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Megaphone, X } from "lucide-react";
import { fetchActiveAdvertisements } from "@/lib/services/admin";
import { createClient } from "@/lib/supabase/client";
import type { Advertisement } from "@/types/database";

export function AdsBanner() {
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const list = await fetchActiveAdvertisements();
      if (!active) return;
      setAds(list);
      setActiveIndex(0);
    };
    void load();

    const supabase = createClient();
    const channel = supabase
      .channel("ktxgo-ads-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "advertisements" },
        () => void load()
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  if (dismissed || ads.length === 0) return null;

  const current = ads[activeIndex % ads.length];

  return (
    <div className="mb-4 rounded-[16px] border border-[#BFE6DC] bg-gradient-to-r from-[#E9F9F5] via-[#F2FBF9] to-[#FFFFFF] p-4 shadow-[0_1px_3px_rgba(24,43,67,0.05)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[#008F78] text-white">
            <Megaphone className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-[6px] bg-[#DDF5EF] px-2 py-0.5 text-[10.5px] font-bold text-[#008F78]">
                Quảng cáo / Thông báo
              </span>
              {ads.length > 1 && (
                <span className="text-[11px] font-semibold text-[#60758A]">
                  {activeIndex + 1}/{ads.length}
                </span>
              )}
            </div>
            <p className="text-[14.5px] font-bold leading-snug text-[#182B43]">
              {current.title}
            </p>
            <p className="text-[13px] leading-relaxed text-[#4A657C]">
              {current.content}
            </p>
            {current.link_url && (
              <a
                href={current.link_url}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-[12.5px] font-bold text-[#008F78] hover:underline"
              >
                Xem chi tiết
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {ads.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Quảng cáo trước"
                onClick={() =>
                  setActiveIndex((prev) => (prev - 1 + ads.length) % ads.length)
                }
                className="flex h-7 w-7 items-center justify-center rounded-full border border-[#DCE5EE] bg-white text-[#60758A] hover:text-[#008F78]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Quảng cáo tiếp theo"
                onClick={() => setActiveIndex((prev) => (prev + 1) % ads.length)}
                className="flex h-7 w-7 items-center justify-center rounded-full border border-[#DCE5EE] bg-white text-[#60758A] hover:text-[#008F78]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          )}
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={() => setDismissed(true)}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#60758A] hover:bg-[#E2EAF2]/60 hover:text-[#182B43]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
