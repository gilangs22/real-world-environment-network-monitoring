import { useCallback, useEffect, useMemo, useState } from "react";

import { STORAGE_KEY, ThemeContext } from "./context";

/** @typedef {"light" | "dark"} ThemeMode */

function readStoredMode() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === "light" || value === "dark") return value;
  } catch {
    /* localStorage bisa diblokir (mode privat) */
  }
  return "dark";
}

function applyTheme(theme) {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", theme === "dark" ? "#0a0d12" : "#f5f7fa");
  }
}

export function ThemeProvider({ children }) {
  const [mode, setModeState] = useState(readStoredMode);

  useEffect(() => {
    applyTheme(mode);
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      /* abaikan */
    }
  }, [mode]);

  const setMode = useCallback((next) => {
    if (next === "light" || next === "dark") setModeState(next);
  }, []);

  const toggle = useCallback(() => {
    setModeState((current) => (current === "dark" ? "light" : "dark"));
  }, []);

  const value = useMemo(
    () => ({ mode, resolved: mode, setMode, toggle }),
    [mode, setMode, toggle],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
