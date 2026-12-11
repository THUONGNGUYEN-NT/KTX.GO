export type KtxThemeId = "emerald" | "ocean" | "violet" | "sunset" | "midnight";

export interface KtxThemeOption {
  id: KtxThemeId;
  name: string;
  description: string;
  primary: string;
  mint: string;
  bg: string;
  surface: string;
  isDark?: boolean;
}

export const KTX_THEME_STORAGE_KEY = "ktxgo_theme";

export const KTX_THEMES: KtxThemeOption[] = [
  {
    id: "emerald",
    name: "Ngọc Bích KTX",
    description: "Tươi mát, chuẩn KTXGo",
    primary: "#008F78",
    mint: "#DDF5EF",
    bg: "#F2F6FA",
    surface: "#FFFFFF",
  },
  {
    id: "ocean",
    name: "Xanh Đại Học",
    description: "Hiện đại, năng động",
    primary: "#2563EB",
    mint: "#DBEAFE",
    bg: "#EFF6FF",
    surface: "#FFFFFF",
  },
  {
    id: "violet",
    name: "Tím Hoàng Hôn",
    description: "Trẻ trung, cá tính",
    primary: "#7C3AED",
    mint: "#EDE9FE",
    bg: "#F5F3FF",
    surface: "#FFFFFF",
  },
  {
    id: "sunset",
    name: "Cam Năng Lượng",
    description: "Ấm áp, nhiệt huyết",
    primary: "#EA580C",
    mint: "#FFEDD5",
    bg: "#FFF7ED",
    surface: "#FFFFFF",
  },
  {
    id: "midnight",
    name: "Tối Thanh Lịch",
    description: "Nền tối dịu mắt ban đêm",
    primary: "#14B8A6",
    mint: "#134E4A",
    bg: "#0B1120",
    surface: "#131C31",
    isDark: true,
  },
];

export function getSavedTheme(): KtxThemeId {
  if (typeof window === "undefined") return "emerald";
  const saved = window.localStorage.getItem(KTX_THEME_STORAGE_KEY);
  if (KTX_THEMES.some((t) => t.id === saved)) {
    return saved as KtxThemeId;
  }
  return "emerald";
}

export function applyTheme(themeId: KtxThemeId) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", themeId);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(KTX_THEME_STORAGE_KEY, themeId);
    window.dispatchEvent(new CustomEvent("ktxgo-theme-change", { detail: themeId }));
  }
}
