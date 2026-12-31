import { useContext } from "react";

import { SettingsContext } from "./context";

export function useAppSettings() {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error("useAppSettings harus dipakai di dalam <AppSettingsProvider>");
  }
  return context;
}
