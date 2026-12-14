export type KtxThemeId = "deep-blue" | "campus-teal" | "dark-night";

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
    id: "deep-blue",
    name: "Deep Blue",
    primary: "#1264A3",
    secondary: "#2D82C4",
    mint: "#E0EEF9",
    bg: "#F2F7FB",
    surface: "#FFFFFF",
    surface2: "#F7FAFD",
    text: "#0F2537",
    mutedText: "#4A657C",
    border: "#C7DCEE",
  },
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
    name: "Deep Ocean",
    primary: "#1264A3",
    secondary: "#2D82C4",
    mint: "#16324F",
    bg: "#101D2B",
    surface: "#1B2B3B",
    surface2: "#24384D",
    text: "#F4F8FA",
    mutedText: "#B6C5D1",
    border: "#2A435B",
    isDark: true,
  },
];

export function getSavedTheme(): KtxThemeId {
  if (typeof window === "undefined") return "deep-blue";
  const saved = window.localStorage.getItem(KTX_THEME_STORAGE_KEY);
  if (saved === "dark-night" || saved === "midnight") {
    return "dark-night";
  }
  if (saved === "campus-teal") {
    return "campus-teal";
  }
  return "deep-blue";
}

export function applyTheme(themeId: KtxThemeId) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", themeId);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(KTX_THEME_STORAGE_KEY, themeId);
    window.dispatchEvent(new CustomEvent("ktxgo-theme-change", { detail: themeId }));
  }
}
