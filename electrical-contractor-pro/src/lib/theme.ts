// Night (default) / Day appearance. Stored per device; applied before first paint by the script in layout.tsx.
export type Theme = "night" | "day";
const KEY = "ecp_theme";

export function getTheme(): Theme {
  if (typeof document === "undefined") return "night";
  return document.documentElement.dataset.theme === "day" ? "day" : "night";
}

export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* private mode */
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "day" ? "#f1ece5" : "#0d0b0a");
  window.dispatchEvent(new Event("ecp-theme"));
}

export const THEME_BOOT = `try{var t=localStorage.getItem("${KEY}");document.documentElement.dataset.theme=t==="day"?"day":"night"}catch(e){document.documentElement.dataset.theme="night"}`;
