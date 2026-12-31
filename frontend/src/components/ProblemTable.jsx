import { useEffect, useState } from "react";
import api from "../services/api";
import { useAppSettings } from "../settings/useAppSettings";
import { translateProblem, formatClock } from "../utils/translateProblem";

import {
  ShieldAlert,
  RefreshCw,
  AlertTriangle,
  Clock,
  CheckCircle2,
  AlertCircle,
  Flame,
} from "lucide-react";

export default function ProblemTable({ problems: propProblems, onRefresh, limit = 0 }) {
  const { monitorMs } = useAppSettings();
  const [internalProblems, setInternalProblems] = useState([]);
  const [loading, setLoading] = useState(!propProblems);

  const problems =
    propProblems !== undefined ? propProblems : internalProblems;

  const displayProblems = problems;
  const visibleProblems = limit > 0 ? displayProblems.slice(0, limit) : displayProblems;

  async function loadProblems() {
    try {
      setLoading(true);
      const response = await api.get("/problems");
      const list = response.data?.success
        ? response.data.data
        : Array.isArray(response.data)
        ? response.data
        : [];
      setInternalProblems(list);
      if (onRefresh) onRefresh();
    } catch (err) {
      console.error("Gagal memuat daftar masalah:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (propProblems === undefined) {
      loadProblems();
      const interval = setInterval(() => {
        if (!document.hidden) loadProblems();
      }, monitorMs);
      return () => clearInterval(interval);
    }
  }, [propProblems, monitorMs]);

  const getSeverityBadge = (sev) => {
    const s = Number(sev);
    if (s >= 5) {
      return {
        label: "Bencana (Disaster)",
        style: "bg-danger/20 border-danger/40 text-danger animate-pulse",
        icon: Flame,
      };
    }
    if (s >= 4) {
      return {
        label: "Kritis (High)",
        style: "bg-danger/20 border-danger/40 text-danger",
        icon: AlertTriangle,
      };
    }
    if (s >= 3) {
      return {
        label: "Sedang (Average)",
        style: "bg-warning/20 border-warning/40 text-warning",
        icon: AlertCircle,
      };
    }
    if (s >= 2) {
      return {
        label: "Peringatan (Warning)",
        style: "bg-warning/20 border-warning/40 text-warning",
        icon: AlertCircle,
      };
    }
    return {
      label: "Informasi (Info)",
      style: "bg-brand-2/20 border-brand-2/40 text-brand-2",
      icon: AlertCircle,
    };
  };

  return (
    <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert size={20} className="text-warning" />
            <h2 className="text-base font-semibold text-fg tracking-tight">
              Gangguan & Peringatan Aktif (Problems)
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-mono font-bold border ${
                displayProblems.length > 0
                  ? "bg-warning/10 border-warning/30 text-warning"
                  : "bg-success/10 border-success/30 text-success"
              }`}
            >
              {displayProblems.length} Isu Terdeteksi
            </span>
          </div>
          <p className="text-xs text-fg-muted mt-1">
            Umpan peringatan real-time dari pemicu (triggers) Zabbix Server
          </p>
        </div>

        <button
          type="button"
          onClick={loadProblems}
          title="Perbarui Masalah"
          className="self-start sm:self-center rounded-xl border border-warning/40 bg-warning/10 p-2.5 text-warning transition hover:bg-warning/20 shadow-sm"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-2 text-xs uppercase tracking-wider text-fg-muted">
            <tr>
              <th className="px-5 py-3.5">Tingkat Keparahan</th>
              <th className="px-5 py-3.5">Deskripsi Gangguan</th>
              <th className="px-5 py-3.5">Host Terkait</th>
              <th className="px-5 py-3.5">Waktu Kejadian</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-line">
            {loading && problems.length === 0 && (
              <tr>
                <td colSpan={4} className="py-10 text-center text-fg-subtle">
                  <div className="flex items-center justify-center gap-2">
                    <RefreshCw size={16} className="animate-spin text-warning" />
                    <span>Memeriksa status gangguan jaringan...</span>
                  </div>
                </td>
              </tr>
            )}

            {!loading && displayProblems.length === 0 && (
              <tr>
                <td colSpan={4} className="py-12 text-center">
                  <div className="flex flex-col items-center justify-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-success/10 border border-success/30 text-success mb-2">
                      <CheckCircle2 size={24} />
                    </div>
                    <p className="font-semibold text-fg">
                      Seluruh Sistem & Perangkat Berjalan Normal
                    </p>
                    <p className="text-xs text-fg-subtle mt-0.5">
                      Tidak ada trigger atau anomali jaringan aktif saat ini.
                    </p>
                  </div>
                </td>
              </tr>
            )}

            {visibleProblems.map((problem, index) => {
              const sevBadge = getSeverityBadge(problem.severity);
              const SevIcon = sevBadge.icon;
              const translated = translateProblem(problem.name);

              return (
                <tr
                  key={problem.eventid || index}
                  className="transition hover:bg-surface-2/50"
                >
                  <td className="px-5 py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${sevBadge.style}`}
                    >
                      <SevIcon size={13} />
                      {sevBadge.label}
                    </span>
                  </td>

                  <td className="px-5 py-4">
                    <p className="font-medium text-fg">{translated}</p>
                    {problem.name !== translated && (
                      <p className="text-xs text-fg-subtle italic mt-0.5">
                        {problem.name}
                      </p>
                    )}
                  </td>

                  <td className="px-5 py-4 font-mono text-xs text-accent">
                    {problem.host || "-"}
                  </td>

                  <td className="px-5 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5 font-mono text-xs text-fg-muted">
                      <Clock size={13} className="text-fg-subtle" />
                      <span>{formatClock(problem.clock)}</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {limit > 0 && displayProblems.length > visibleProblems.length && (
        <p className="mt-3 text-xs text-fg-subtle">
          Menampilkan {visibleProblems.length} dari {displayProblems.length} gangguan aktif.
        </p>
      )}
    </div>
  );
}
