import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../services/api";
import { useAppSettings } from "../settings/useAppSettings";
import { checkHostOnline } from "../utils/translateProblem";
import {
  ArrowLeft,
  Server,
  Activity,
  Cpu,
  ArrowDown,
  ArrowUp,
  XCircle,
} from "lucide-react";

function HostDetail() {
  const { hostid } = useParams();
  const { monitorMs } = useAppSettings();

  const [host, setHost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [performance, setPerformance] = useState(null);

  useEffect(() => {
    async function loadHost() {
      try {
        const [hostRes, perfRes] = await Promise.allSettled([
          api.get(`/hosts/${hostid}`),
          api.get(`/hosts/${hostid}/performance`),
        ]);

        if (hostRes.status === "fulfilled" && hostRes.value.data?.success) {
          setHost(hostRes.value.data.data);
        }

        if (perfRes.status === "fulfilled" && perfRes.value.data?.success) {
          setPerformance(perfRes.value.data.data);
        }
      } catch (err) {
        console.error("Gagal memuat detail host:", err);
      } finally {
        setLoading(false);
      }
    }

    loadHost();
    const interval = setInterval(() => {
      if (!document.hidden) loadHost();
    }, monitorMs);
    return () => clearInterval(interval);
  }, [hostid, monitorMs]);

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center text-fg">
        <div className="flex flex-col items-center gap-3">
          <Activity size={32} className="animate-spin text-accent" />
          <span className="text-sm font-mono text-fg-muted">
            Mengambil data host dari Zabbix...
          </span>
        </div>
      </div>
    );
  }

  if (!host) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center text-fg p-6">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-danger/10 border border-danger/30 text-danger mb-4">
          <XCircle size={32} />
        </div>
        <h2 className="text-base font-semibold text-fg">
          Host Tidak Ditemukan
        </h2>
        <p className="text-xs text-fg-muted mt-1 mb-6">
          Host dengan ID {hostid} tidak ditemukan pada Zabbix Server.
        </p>
        <Link
          to="/"
          className="flex items-center gap-2 rounded-xl bg-surface-3 hover:bg-surface-3 px-4 py-2 text-sm text-fg transition"
        >
          <ArrowLeft size={16} />
          Kembali ke Dashboard
        </Link>
      </div>
    );
  }

  const isOnline = checkHostOnline(host, []);

  const cpuValue = Number(performance?.cpu?.value || 0);

  const methodLabel = (() => {
    const ifaces = Array.isArray(host.interfaces) ? host.interfaces : [];
    if (ifaces.some((i) => String(i.type) === "2")) return "SNMP (port 161)";
    const n = `${host.name || ""} ${host.host || ""}`.toLowerCase();
    if (n.includes("server") || n.includes("zabbix")) return "Zabbix Agent";
    return "ICMP Ping";
  })();

  return (
    <div className="min-h-screen bg-canvas text-fg p-6 md:p-10 font-sans selection:bg-accent/30">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* TOP BAR / BACK NAVIGATION */}
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface-2 hover:bg-surface-3 px-4 py-2 text-xs font-medium text-fg-muted transition"
          >
            <ArrowLeft size={16} />
            <span>Kembali ke Dashboard</span>
          </Link>

          <Link
            to="/monitoring"
            className="inline-flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 hover:bg-accent/20 px-4 py-2 text-xs font-medium text-accent transition"
          >
            <Activity size={16} />
            <span>Buka NOC TV Display</span>
          </Link>
        </div>

        {/* HOST OVERVIEW CARD */}
        <div className="rounded-2xl border border-line bg-surface p-8 shadow-sm relative overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-line pb-6">
            <div className="flex items-center gap-4">
              <div
                className={`flex h-14 w-14 items-center justify-center rounded-2xl border ${
                  isOnline
                    ? "border-success/30 bg-success/10 text-success"
                    : "border-danger/30 bg-danger/10 text-danger"
                }`}
              >
                <Server size={28} />
              </div>
              <div>
                <h1 className="text-2xl sm:text-2xl font-semibold tracking-tight text-fg tracking-wide">
                  {host.name || host.host}
                </h1>
                <p className="text-xs text-fg-muted font-mono mt-1">
                  Host ID: <span className="text-accent font-bold">{host.hostid}</span> | Zabbix Technical Name: {host.host}
                </p>
              </div>
            </div>

            <div>
              {isOnline ? (
                <span className="inline-flex items-center gap-2 rounded-full border border-success/30 bg-success/15 px-4 py-1.5 text-xs font-bold text-success shadow-sm">
                  <span className="h-2 w-2 rounded-full bg-success animate-ping" />
                  ONLINE / AKTIF
                </span>
              ) : (
                <span className="inline-flex items-center gap-2 rounded-full border border-danger/30 bg-danger/15 px-4 py-1.5 text-xs font-bold text-danger animate-pulse shadow-sm">
                  <XCircle size={14} />
                  OFFLINE / TERPUTUS
                </span>
              )}
            </div>
          </div>

          {/* GRID SPESIFIKASI HOST */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-xs text-fg-muted mb-1">Alamat IP Host</p>
              <h3 className="text-lg font-mono font-bold text-accent">
                {host.interfaces?.[0]?.ip || "-"}
              </h3>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-xs text-fg-muted mb-1">Port Komunikasi</p>
              <h3 className="text-lg font-mono font-bold text-fg">
                {host.interfaces?.[0]?.port || "10050"}
              </h3>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-xs text-fg-muted mb-1">Sistem Operasi / Firmware</p>
              <h3 className="text-sm font-semibold text-fg truncate">
                {host.inventory?.os || "Linux / Network OS"}
              </h3>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-xs text-fg-muted mb-1">Metode Pemantauan</p>
              <h3 className="text-sm font-semibold text-success">
                {methodLabel}
              </h3>
            </div>
          </div>
        </div>

        {/* METRIK PERFORMA REALTIME */}
        <div className="rounded-2xl border border-line bg-surface p-8 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <Activity size={20} className="text-accent" />
            <h2 className="text-base font-semibold text-fg tracking-tight">
              Metrik Performa & Utilisasi Host
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* CPU USAGE */}
            <div className="rounded-2xl border border-line bg-surface p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-fg-muted mb-3">
                  <span className="text-xs uppercase font-medium">Beban CPU</span>
                  <Cpu size={16} className="text-accent" />
                </div>
                <h3 className="text-2xl font-semibold tracking-tight font-mono text-accent">
                  {performance?.cpu?.value ? `${performance.cpu.value}%` : "0.00%"}
                </h3>
              </div>

              <div className="mt-4">
                <div className="h-2 rounded-full bg-surface-3 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-brand to-brand-2 transition-all duration-500"
                    style={{
                      width: `${Math.min(Math.max(cpuValue, 0), 100)}%`,
                    }}
                  />
                </div>
                <span className="text-[10px] text-fg-subtle mt-1.5 block font-mono">
                  Maksimum batas normal: 80%
                </span>
              </div>
            </div>

            {/* NETWORK IN */}
            <div className="rounded-2xl border border-line bg-surface p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-fg-muted mb-3">
                  <span className="text-xs uppercase font-medium">Throughput Masuk (In)</span>
                  <ArrowDown size={16} className="text-success" />
                </div>
                <h3 className="text-2xl font-semibold tracking-tight font-mono text-success">
                  {performance?.networkIn?.value
                    ? `${(Number(performance.networkIn.value) / 1000).toFixed(1)} Kbps`
                    : "0.0 Kbps"}
                </h3>
              </div>
              <span className="text-[10px] text-fg-subtle font-mono mt-4">
                Antarmuka jaringan utama
              </span>
            </div>

            {/* NETWORK OUT */}
            <div className="rounded-2xl border border-line bg-surface p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-fg-muted mb-3">
                  <span className="text-xs uppercase font-medium">Throughput Keluar (Out)</span>
                  <ArrowUp size={16} className="text-warning" />
                </div>
                <h3 className="text-2xl font-semibold tracking-tight font-mono text-warning">
                  {performance?.networkOut?.value
                    ? `${(Number(performance.networkOut.value) / 1000).toFixed(1)} Kbps`
                    : "0.0 Kbps"}
                </h3>
              </div>
              <span className="text-[10px] text-fg-subtle font-mono mt-4">
                Antarmuka jaringan utama
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default HostDetail;
