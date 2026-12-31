import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { Activity, Cpu, ArrowDownUp } from "lucide-react";

import { useChartColors } from "../theme/useChartColors";

export default function PerformanceChart({ data: propData, notice = "" }) {
  const chartData = Array.isArray(propData) ? propData : [];
  const c = useChartColors();

  return (
    <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Activity size={20} className="text-accent" />
            <h2 className="text-base font-semibold text-fg tracking-tight">
              Metrik Lalu Lintas & Performa Jaringan
            </h2>
          </div>
          <p className="text-xs text-fg-muted mt-1">
            Monitoring utilisasi CPU dan throughput lalu lintas data real-time
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs font-medium">
          <div className="flex items-center gap-1.5 text-accent">
            <span className="h-2.5 w-2.5 rounded-full bg-accent" />
            <span className="flex items-center gap-1 font-mono">
              <Cpu size={12} /> Utilisasi CPU (%)
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-success">
            <span className="h-2.5 w-2.5 rounded-full bg-success" />
            <span className="flex items-center gap-1 font-mono">
              <ArrowDownUp size={12} /> Bandwidth (Mbps)
            </span>
          </div>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="flex h-72 items-center justify-center rounded-2xl border border-dashed border-line text-center text-sm text-fg-subtle">
          {notice || "Menunggu data metrik CPU dan bandwidth dari API monitoring..."}
        </div>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={chartData}
              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            >
              <defs>
                <linearGradient id="colorCpuDash" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={c.accent} stopOpacity={0.4} />
                  <stop offset="95%" stopColor={c.accent} stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="colorTrafficDash" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={c.success} stopOpacity={0.4} />
                  <stop offset="95%" stopColor={c.success} stopOpacity={0.0} />
                </linearGradient>
              </defs>

              <XAxis
                dataKey="time"
                stroke={c.fgMuted}
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: c.lineStrong }}
              />
              <YAxis
                stroke={c.fgMuted}
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: c.lineStrong }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: c.surface,
                  borderColor: c.lineStrong,
                  borderRadius: "12px",
                  color: c.fg,
                  fontSize: "12px",
                  boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.35)",
                }}
              />

              <Area
                type="monotone"
                dataKey="cpu"
                name="Utilisasi CPU (%)"
                stroke={c.accent}
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorCpuDash)"
              />

              <Area
                type="monotone"
                dataKey="traffic"
                name="Bandwidth (Mbps)"
                stroke={c.success}
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorTrafficDash)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
