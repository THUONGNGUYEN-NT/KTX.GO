"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Palette } from "lucide-react";
import {
  applyTheme,
  getSavedTheme,
  KTX_THEMES,
  type KtxThemeId,
} from "@/lib/theme";

export function useKtxTheme() {
  const [theme, setTheme] = useState<KtxThemeId>("campus-teal");

  useEffect(() => {
    const initial = getSavedTheme();
    setTheme(initial);
    applyTheme(initial);

    const onCustomChange = (e: Event) => {
      const next = (e as CustomEvent<KtxThemeId>).detail;
      if (next) setTheme(next);
    };
    window.addEventListener("ktxgo-theme-change", onCustomChange);
    return () => window.removeEventListener("ktxgo-theme-change", onCustomChange);
  }, []);

  const selectTheme = (next: KtxThemeId) => {
    setTheme(next);
    applyTheme(next);
  };

  return { theme, selectTheme };
}

export function ThemeInitializer() {
  useEffect(() => {
    applyTheme(getSavedTheme());
  }, []);
  return null;
}

export function ThemeSwitcherButton() {
  const { theme, selectTheme } = useKtxTheme();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const current = KTX_THEMES.find((t) => t.id === theme) ?? KTX_THEMES[0];

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E2EAF2] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#182B43] shadow-[0_1px_3px_rgba(24,43,67,0.05)] transition-colors hover:border-[#008F78]/50"
        title="Đổi phong cách màu sắc"
        aria-label="Đổi phong cách màu sắc"
      >
        <span
          className="h-3.5 w-3.5 rounded-full border border-black/10"
          style={{ backgroundColor: current.primary }}
        />
        <Palette className="h-3.5 w-3.5 text-[#008F78]" />
        <span className="hidden sm:inline">Giao diện</span>
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-72 rounded-[16px] border border-[#E2EAF2] bg-[#FFFFFF] p-2.5 shadow-xl">
          <p className="px-2 pb-2 text-[11px] font-bold uppercase tracking-wider text-[#60758A]">
            Chọn phong cách màu sắc (5)
          </p>
          <div className="space-y-1">
            {KTX_THEMES.map((item) => {
              const active = item.id === theme;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    selectTheme(item.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition-colors ${
                    active
                      ? "bg-[#DDF5EF] text-[#008F78]"
                      : "hover:bg-[#F2F6FA] text-[#182B43]"
                  }`}
                >
                  <div className="flex shrink-0 items-center -space-x-1">
                    <span
                      className="h-4 w-4 rounded-full border border-white shadow-xs"
                      style={{ backgroundColor: item.primary }}
                    />
                    <span
                      className="h-4 w-4 rounded-full border border-white shadow-xs"
                      style={{ backgroundColor: item.bg }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-bold">{item.name}</p>
                    <p className="truncate text-[11px] text-[#60758A]">
                      {item.description}
                    </p>
                  </div>
                  {active && <Check className="h-4 w-4 shrink-0 text-[#008F78]" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function ThemePickerGrid() {
  const { theme, selectTheme } = useKtxTheme();
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
      {KTX_THEMES.map((item) => {
        const active = item.id === theme;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => selectTheme(item.id)}
            className={`flex items-center gap-3 rounded-[14px] border p-3 text-left transition-all ${
              active
                ? "border-[#008F78] bg-[#DDF5EF]/70 ring-2 ring-[#008F78]/20"
                : "border-[#E2EAF2] bg-[#FFFFFF] hover:border-[#008F78]/40"
            }`}
          >
            <div className="flex shrink-0 flex-col gap-1 rounded-[8px] border border-black/10 p-1.5" style={{ backgroundColor: item.bg }}>
              <div className="h-2.5 w-8 rounded-sm" style={{ backgroundColor: item.primary }} />
              <div className="h-2 w-8 rounded-sm" style={{ backgroundColor: item.mint }} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold text-[#182B43]">
                {item.name}
              </p>
              <p className="truncate text-[11.5px] text-[#60758A]">
                {item.description}
              </p>
            </div>
            {active && <Check className="h-4 w-4 shrink-0 text-[#008F78]" />}
          </button>
        );
      })}
    </div>
  );
}
