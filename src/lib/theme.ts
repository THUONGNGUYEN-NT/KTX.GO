export type KtxThemeId = "campus-teal" | "trust-blue" | "eco-green" | "warm-coral" | "dark-night";

export interface KtxThemeOption {
  id: KtxThemeId;
  name: string;
  description: string;
  primary: string;
  secondary: string;
  mint: string;
  bg: string;
  surface: string;
  surface2?: string;
  text: string;
  mutedText?: string;
  border: string;
  isDark?: boolean;
}

export const KTX_THEME_STORAGE_KEY = "ktxgo_theme";

export const KTX_THEMES: KtxThemeOption[] = [
  {
    id: "campus-teal",
    name: "Campus Teal – Xanh ngọc sinh viên",
    description: "Thân thiện, trẻ trung, tạo cảm giác an toàn",
    primary: "#2F8F7B",
    secondary: "#65B9A5",
    mint: "#DFF2EE",
    bg: "#F2F8F7",
    surface: "#FFFFFF",
    text: "#20343B",
    border: "#DCEAE6",
  },
  {
    id: "trust-blue",
    name: "Trust Blue – Xanh dương tin cậy",
    description: "Chuyên nghiệp, hiện đại, đáng tin cậy",
    primary: "#2467B2",
    secondary: "#61A9DF",
    mint: "#DCEBFA",
    bg: "#F2F7FC",
    surface: "#FFFFFF",
    text: "#1D3045",
    border: "#DCE7F2",
  },
  {
    id: "eco-green",
    name: "Eco Green – Xanh lá bền vững",
    description: "Thân thiện môi trường, đi chung tiết kiệm",
    primary: "#397C53",
    secondary: "#83B78C",
    mint: "#E1EFE3",
    bg: "#F3F7F0",
    surface: "#FFFFFF",
    text: "#26392D",
    border: "#DCE8D8",
  },
  {
    id: "warm-coral",
    name: "Warm Coral – Cam san hô",
    description: "Năng động, trẻ trung, gần gũi sinh viên",
    primary: "#D96B56",
    secondary: "#F1A58E",
    mint: "#FCE7E1",
    bg: "#FFF7F2",
    surface: "#FFFFFF",
    text: "#40312D",
    border: "#F0DED5",
  },
  {
    id: "dark-night",
    name: "Dark Night – Xanh đêm hiện đại",
    description: "Chế độ tối, giảm chói vào buổi tối",
    primary: "#27DCC0",
    secondary: "#58B9AA",
    mint: "#1D3E44",
    bg: "#101C2C",
    surface: "#1B2B3D",
    surface2: "#24384C",
    text: "#EAF3F7",
    mutedText: "#A8BAC8",
    border: "#30475C",
    isDark: true,
  },
];

const LEGACY_THEME_MAP: Record<string, KtxThemeId> = {
  emerald: "campus-teal",
  ocean: "trust-blue",
  violet: "eco-green",
  sunset: "warm-coral",
  midnight: "dark-night",
};

export function getSavedTheme(): KtxThemeId {
  if (typeof window === "undefined") return "campus-teal";
  const saved = window.localStorage.getItem(KTX_THEME_STORAGE_KEY);
  if (saved && KTX_THEMES.some((t) => t.id === saved)) {
    return saved as KtxThemeId;
  }
  if (saved && LEGACY_THEME_MAP[saved]) {
    return LEGACY_THEME_MAP[saved];
  }
  return "campus-teal";
}

export function applyTheme(themeId: KtxThemeId) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", themeId);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(KTX_THEME_STORAGE_KEY, themeId);
    window.dispatchEvent(new CustomEvent("ktxgo-theme-change", { detail: themeId }));
  }
}
