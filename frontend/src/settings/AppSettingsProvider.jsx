import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";

import api from "../services/api";
import { SettingsContext } from "./context";
import { DEFAULT_PRESETS, DEFAULT_SETTINGS } from "./defaults";

export function AppSettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [presets, setPresets] = useState(DEFAULT_PRESETS);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const location = useLocation();

  const applyData = useCallback((data) => {
    if (!data) return;
    const interv = data.intervals || {};
    setSettings({
      preset: data.preset || DEFAULT_SETTINGS.preset,
      monitorMs: Number(interv.monitorMs) || DEFAULT_SETTINGS.monitorMs,
      snmpMs: Number(interv.snmpMs) || DEFAULT_SETTINGS.snmpMs,
      ipSyncMs: Number(interv.ipSyncMs) || DEFAULT_SETTINGS.ipSyncMs,
    });
    if (Array.isArray(data.presets) && data.presets.length > 0) {
      setPresets(data.presets);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await api.get("/settings");
      if (res.data?.success) applyData(res.data.data);
    } catch {
      /* belum login / server sibuk — pakai default */
    }
  }, [applyData]);

  // Ambil saat pindah halaman (mis. setelah login) + berkala.
  useEffect(() => {
    refresh();
  }, [location.pathname, refresh]);

  useEffect(() => {
    const timer = setInterval(refresh, 60000);
    return () => clearInterval(timer);
  }, [refresh]);

  const savePreset = useCallback(
    async (id) => {
      setSaving(true);
      setError("");
      try {
        const res = await api.put("/settings", { preset: id });
        if (!res.data?.success) {
          throw new Error(res.data?.message || "Gagal menyimpan pengaturan.");
        }
        applyData(res.data.data);
        return true;
      } catch (err) {
        setError(
          err.response?.data?.message || err.message || "Gagal menyimpan pengaturan.",
        );
        return false;
      } finally {
        setSaving(false);
      }
    },
    [applyData],
  );

  const value = useMemo(
    () => ({ ...settings, presets, saving, error, refresh, savePreset }),
    [settings, presets, saving, error, refresh, savePreset],
  );

  return (
    <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
  );
}
