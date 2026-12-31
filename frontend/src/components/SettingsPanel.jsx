import { useEffect, useState } from "react";
import { Activity, AlertTriangle, Check, Gauge, Save, Settings2 } from "lucide-react";

import ThemeToggle from "./ThemeToggle";
import { useAppSettings } from "../settings/useAppSettings";

export default function SettingsPanel() {
  const { preset, presets, saving, error, savePreset } = useAppSettings();
  const [selected, setSelected] = useState(preset);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setSelected(preset);
    setSaved(false);
  }, [preset]);

  const activePreset = presets.find((p) => p.id === selected) || presets[0];
  const currentPreset = presets.find((p) => p.id === preset) || presets[0];
  const dirty = selected !== preset;

  async function handleSave() {
    const ok = await savePreset(selected);
    if (ok) setSaved(true);
  }

  return (
    <div className="space-y-4">
      {/* TEMA */}
      <div className="rounded-2xl border border-line bg-surface p-6">
        <h2 className="text-base font-semibold text-fg">Tampilan</h2>
        <p className="mt-1 text-sm text-fg-muted">
          Pilih tema dashboard. Pilihan disimpan di browser ini.
        </p>
        <div className="mt-4">
          <ThemeToggle variant="full" />
        </div>
      </div>

      {/* INTERVAL */}
      <div className="rounded-2xl border border-line bg-surface p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Gauge size={18} className="text-accent" />
              <h2 className="text-base font-semibold text-fg">
                Pengaturan Pemantauan
              </h2>
            </div>
            <p className="mt-1 text-sm text-fg-muted">
              Seberapa sering sistem memeriksa jaringan. Berlaku untuk status/ICMP,
              SNMP/ARP, dan sinkronisasi IP.
            </p>
          </div>
          <span className="hidden shrink-0 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] text-fg-muted sm:inline">
            Aktif: <strong className="text-accent">{currentPreset?.label}</strong>{" "}
            <span className="font-mono text-[10px]">({currentPreset?.summary})</span>
          </span>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {presets.map((p) => {
            const active = selected === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelected(p.id);
                  setSaved(false);
                }}
                aria-pressed={active}
                className={`relative rounded-xl border p-4 text-left transition ${
                  active
                    ? "border-accent/50 bg-accent/10"
                    : "border-line bg-surface-2/50 hover:border-line-strong"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                        active
                          ? "border-accent bg-accent text-white"
                          : "border-line-strong"
                      }`}
                    >
                      {active && <Check size={11} strokeWidth={3} />}
                    </span>
                    <span className="text-sm font-semibold text-fg">{p.label}</span>
                  </div>
                  <span className="font-mono text-[10px] text-fg-subtle">
                    {p.summary}
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-snug text-fg-muted">
                  {p.caption}
                </p>
              </button>
            );
          })}
        </div>

        {selected === "cepat" && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <p>
              Preset Cepat memeriksa ICMP tiap 1 detik. Beban CPU server dan router
              lebih tinggi — gunakan saat presentasi/demo, lalu kembalikan ke Normal.
            </p>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <div className="text-xs text-fg-muted">
            {error ? (
              <span className="text-danger">{error}</span>
            ) : saved && !dirty ? (
              <span className="flex items-center gap-1.5 text-success">
                <Check size={13} /> Pengaturan tersimpan
              </span>
            ) : activePreset ? (
              <span>{activePreset.caption}</span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={!dirty || saving}
            className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-2 disabled:opacity-50"
          >
            <Save size={15} />
            {saving ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </div>

      {/* CATATAN */}
      <div className="flex items-start gap-2 rounded-2xl border border-line bg-surface p-5 text-sm text-fg-muted">
        <Settings2 size={16} className="mt-0.5 shrink-0 text-fg-subtle" />
        <p>
          Pengaturan koneksi dan akun dikelola melalui konfigurasi server.
          Kredensial tidak disimpan di frontend.
        </p>
      </div>

      <div className="flex items-center gap-2 px-1 text-[11px] text-fg-subtle">
        <Activity size={12} className="text-accent" />
        Rotasi tampilan TV tetap 15 detik dan tidak terpengaruh preset ini.
      </div>
    </div>
  );
}
