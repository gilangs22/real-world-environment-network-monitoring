import {
  Server,
  Wifi,
  WifiOff,
  ShieldAlert,
  Activity,
} from "lucide-react";

export default function SystemOverview({
  total = 0,
  online = 0,
  offline = 0,
  problem = 0,
}) {
  const safeTotal = Number(total) || 0;
  const safeOnline = Number(online) || 0;
  const safeOffline = Number(offline) || 0;
  const safeProblem = Number(problem) || 0;

  const availability = safeTotal > 0
    ? ((safeOnline / safeTotal) * 100).toFixed(1)
    : "—";

  return (
    <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Activity size={20} className="text-accent" />
            <h2 className="text-base font-semibold text-fg tracking-tight">
              Status Sistem
            </h2>
          </div>
          <span className="rounded-full bg-accent/10 border border-accent/30 px-2.5 py-0.5 text-xs font-mono font-bold text-accent">
            Realtime
          </span>
        </div>

        <div className="space-y-4">
          <Item
            icon={<Server size={18} />}
            title="Total Perangkat"
            value={safeTotal}
            badgeColor="bg-brand-2/10 border-brand-2/30 text-brand-2"
          />

          <Item
            icon={<Wifi size={18} />}
            title="Perangkat Aktif"
            value={safeOnline}
            badgeColor="bg-success/10 border-success/30 text-success"
          />

          <Item
            icon={<WifiOff size={18} />}
            title="Perangkat Mati"
            value={safeOffline}
            badgeColor="bg-danger/10 border-danger/30 text-danger"
            highlight={safeOffline > 0}
          />

          <Item
            icon={<ShieldAlert size={18} />}
            title="Isu / Masalah Aktif"
            value={safeProblem}
            badgeColor="bg-warning/10 border-warning/30 text-warning"
            highlight={safeProblem > 0}
          />
        </div>
      </div>

      <div className="mt-6 pt-5 border-t border-line">
        <div className="flex justify-between items-center mb-2">
          <span className="text-xs font-medium text-fg-muted uppercase tracking-wider">
            Rasio Ketersediaan (Availability)
          </span>
          <span className="font-mono text-base font-bold text-success">
            {availability}%
          </span>
        </div>

        <div className="h-2.5 w-full rounded-full bg-surface-3 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-success to-accent transition-all duration-700"
            style={{ width: safeTotal > 0 ? `${Math.min(Math.max(Number(availability), 0), 100)}%` : "0%" }}
          />
        </div>
      </div>
    </div>
  );
}

function Item({ icon, title, value, badgeColor, highlight = false }) {
  return (
    <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-2/50 border border-line transition hover:bg-surface-2/80">
      <div className="flex items-center gap-3">
        <div
          className={`h-9 w-9 rounded-lg flex items-center justify-center border ${badgeColor}`}
        >
          {icon}
        </div>
        <span className="text-sm text-fg">{title}</span>
      </div>

      <span
        className={`font-mono font-bold text-lg ${
          highlight ? "text-danger animate-pulse" : "text-fg"
        }`}
      >
        {value}
      </span>
    </div>
  );
}
