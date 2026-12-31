import { useEffect, useState } from "react";

const FALLBACK = {
  accent: "#22d3ee",
  success: "#34d399",
  warning: "#f5b544",
  danger: "#fb7185",
  lineStrong: "#313a48",
  fg: "#e6eaf0",
  fgMuted: "#98a2b3",
  surface: "#11151c",
};

function readTokens() {
  if (typeof window === "undefined") return FALLBACK;
  const css = getComputedStyle(document.documentElement);
  const read = (name) => css.getPropertyValue(name).trim();
  return {
    accent: read("--accent") || FALLBACK.accent,
    success: read("--success") || FALLBACK.success,
    warning: read("--warning") || FALLBACK.warning,
    danger: read("--danger") || FALLBACK.danger,
    lineStrong: read("--line-strong") || FALLBACK.lineStrong,
    fg: read("--fg") || FALLBACK.fg,
    fgMuted: read("--fg-muted") || FALLBACK.fgMuted,
    surface: read("--surface") || FALLBACK.surface,
  };
}

/**
 * Warna chart (Recharts) dibaca dari design token CSS,
 * dan dibaca ulang setiap atribut data-theme di <html> berubah.
 */
export function useChartColors() {
  const [colors, setColors] = useState(readTokens);

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setColors(readTokens()));
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["data-theme", "style"],
    });
    return () => observer.disconnect();
  }, []);

  return colors;
}
