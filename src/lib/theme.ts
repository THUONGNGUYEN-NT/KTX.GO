export type KtxThemeId = "campus-teal" | "dark-night";

export interface KtxThemeOption {
  id: KtxThemeId;
  name: string;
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
    name: "Campus Teal",
    primary: "#2F8F7B",
    secondary: "#65B9A5",
    mint: "#DFF2EE",
    bg: "#F2F8F7",
    surface: "#FFFFFF",
    text: "#20343B",
    border: "#DCEAE6",
  },
  {
    id: "dark-night",
    name: "Dark Night",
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

export function getSavedTheme(): KtxThemeId {
  if (typeof window === "undefined") return "campus-teal";
  const saved = window.localStorage.getItem(KTX_THEME_STORAGE_KEY);
  if (saved === "dark-night" || saved === "midnight") {
    return "dark-night";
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
