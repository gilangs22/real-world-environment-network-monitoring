import { ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";

const styles = {
  blue: {
    icon: "bg-brand-2/10 text-brand-2",
    bar: "bg-brand-2",
  },
  green: {
    icon: "bg-success/10 text-success",
    bar: "bg-success",
  },
  red: {
    icon: "bg-danger/10 text-danger",
    bar: "bg-danger",
  },
  yellow: {
    icon: "bg-warning/10 text-warning",
    bar: "bg-warning",
  },
};

/**
 * Kartu ringkasan dengan data nyata.
 * - value    : angka utama
 * - subtitle : keterangan faktual (bukan label statis)
 * - percent  : (opsional) 0-100 untuk progress bar nyata
 * - trend    : (opsional) selisih dibanding pembaruan sebelumnya
 */
export default function SummaryCard({
  title,
  value,
  icon,
  color = "blue",
  subtitle,
  percent,
  trend,
  trendUnit = "",
}) {
  const style = styles[color] || styles.blue;
  const hasPercent = typeof percent === "number" && Number.isFinite(percent);
  const safePercent = hasPercent ? Math.min(100, Math.max(0, percent)) : 0;
  const hasTrend =
    typeof trend === "number" && Number.isFinite(trend) && trend !== 0;

  return (
    <div className="group relative rounded-2xl border border-line bg-surface p-5 transition-colors duration-200 hover:border-line-strong">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">
            {title}
          </p>
          <p className="mt-2 text-3xl font-semibold leading-none tracking-tight text-fg tabular">
            {value}
          </p>
        </div>

        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${style.icon}`}
        >
          {icon}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <span
          className="line-clamp-1 text-xs text-fg-muted"
          title={subtitle}
        >
          {subtitle || "\u00A0"}
        </span>

        {hasTrend ? (
          <span
            className={`flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular ${
              trend > 0
                ? "bg-success/10 text-success"
                : "bg-danger/10 text-danger"
            }`}
          >
            {trend > 0 ? (
              <ArrowUpRight size={12} />
            ) : (
              <ArrowDownRight size={12} />
            )}
            {trend > 0 ? "+" : ""}
            {trend}
            {trendUnit}
          </span>
        ) : (
          <span className="flex shrink-0 items-center gap-1 text-[11px] text-fg-subtle">
            <Minus size={12} />
            stabil
          </span>
        )}
      </div>

      {hasPercent && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3">
          <div
            className={`h-full rounded-full transition-[width] duration-700 ${style.bar}`}
            style={{ width: `${safePercent}%` }}
          />
        </div>
      )}
    </div>
  );
}
