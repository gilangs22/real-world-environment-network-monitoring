import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

/**
 * Menampilkan waktu data TERAKHIR BERHASIL diambil dari server,
 * bukan sekadar jam berjalan di browser.
 */
export default function LastUpdate({ timestamp }) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const date = timestamp ? new Date(timestamp) : null;
  const valid = date && !Number.isNaN(date.getTime());

  const timeText = valid ? date.toLocaleTimeString("id-ID") : "belum ada data";

  let ageText = "";
  if (valid) {
    const ageSec = Math.max(0, Math.round((now - date.getTime()) / 1000));
    if (ageSec < 60) ageText = `${ageSec} detik lalu`;
    else ageText = `${Math.floor(ageSec / 60)} menit lalu`;
  }

  const stale = valid && now - date.getTime() > 15000;

  return (
    <div className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-4 py-2 text-sm text-fg-muted">
      <RefreshCw
        size={16}
        className={stale ? "text-warning" : "text-success"}
      />
      <span>
        Data diperbarui : <strong>{timeText}</strong>
        {ageText && <span className="text-fg-subtle"> ({ageText})</span>}
      </span>
    </div>
  );
}
