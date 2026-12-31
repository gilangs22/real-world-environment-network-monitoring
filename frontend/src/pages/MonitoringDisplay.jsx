import { useEffect, useState, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import {
  Server,
  Wifi,
  WifiOff,
  ShieldAlert,
  AlertTriangle,
  AlertCircle,
  Activity,
  Maximize2,
  Minimize2,
  ArrowLeft,
  RefreshCw,
  Clock,
  Calendar,
  Radio,
  CheckCircle2,
  Cpu,
  Code2,
  Building,
  Network,
  Router as RouterIcon,
  Camera,
  Boxes,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import api from "../services/api";
import { useAppSettings } from "../settings/useAppSettings";
import ServiceStatus from "../components/monitor/ServiceStatus";
import ThemeToggle from "../components/ThemeToggle";
import { useChartColors } from "../theme/useChartColors";
import { FACULTY_BUILDINGS } from "../utils/buildings";
import { getDeviceType } from "../utils/deviceType";
import {
  translateProblem,
  formatClock,
  detectHostFloor,
  checkHostOnline,
} from "../utils/translateProblem";



const DEVICE_ICON = {
  "Access Point": { Icon: Wifi, className: "text-accent" },
  Switch: { Icon: Network, className: "text-brand-2" },
  Router: { Icon: RouterIcon, className: "text-success" },
  CCTV: { Icon: Camera, className: "text-warning" },
  Server: { Icon: Server, className: "text-brand-2" },
};

function DeviceTypeIcon({ host, size = 14 }) {
  const type = host ? getDeviceType(host) : "";
  const entry = DEVICE_ICON[type] || { Icon: Boxes, className: "text-fg-subtle" };
  const Icon = entry.Icon;
  return <Icon size={size} className={`shrink-0 ${entry.className}`} aria-label={type || "Perangkat"} />;
}

export default function MonitoringDisplay() {
  const { monitorMs } = useAppSettings();
  const [time, setTime] = useState(new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(new Date());
  const [zabbixOnline, setZabbixOnline] = useState(false);
  const [selectedBuilding, setSelectedBuilding] = useState("ft");
  const [rotate, setRotate] = useState(true);

  // Data State dari Zabbix Backend
  const [dashboard, setDashboard] = useState({
    totalHost: 0,
    onlineHost: 0,
    offlineHost: 0,
    activeProblems: 0,
  });
  const [hosts, setHosts] = useState([]);
  const [problems, setProblems] = useState([]);
  const [perfData, setPerfData] = useState([]);
  const [latencyData, setLatencyData] = useState([]);

  // Live clock ticker (setiap 1 detik lokal di client)
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Custom availability check universal (ICMP Ping untuk AP/CCTV/Switch, Agent untuk Server)
  const isHostOnline = (host) => checkHostOnline(host, problems);
  const chart = useChartColors();

  const perfTargetRef = useRef(null);
  const lastPerfAtRef = useRef(0);
  const lastPerfClockRef = useRef(0);

  function pickPerfTarget(list) {
    return (
      list.find((h) => getDeviceType(h) === "Router") ||
      list.find((h) => /mikrotik|router/i.test(String(h.name || h.host || ""))) ||
      list.find((h) => getDeviceType(h) === "Server") ||
      list[0]
    );
  }

  function targetIp(host) {
    return (
      host?.interfaces?.find((i) => i.ip && i.ip !== "127.0.0.1")?.ip ||
      host?.interfaces?.[0]?.ip ||
      ""
    );
  }

  function clockLabel(ms, withSeconds = false) {
    const opts = withSeconds
      ? { hour: "2-digit", minute: "2-digit", second: "2-digit" }
      : { hour: "2-digit", minute: "2-digit" };
    return new Date(ms).toLocaleTimeString("id-ID", opts);
  }

  async function fetchAllData() {
    try {
      setLoading(true);

      // SATU endpoint terpadu (hemat beban Zabbix vs 3 request lama).
      let hostList = [];
      let ok = false;
      try {
        const ov = await api.get("/overview");
        if (ov.data?.success) {
          if (ov.data.dashboard) setDashboard(ov.data.dashboard);
          hostList = Array.isArray(ov.data.hosts) ? ov.data.hosts : [];
          setHosts(hostList);
          setProblems(Array.isArray(ov.data.problems) ? ov.data.problems : []);
          ok = true;
        }
      } catch (e) {
        ok = false;
      }

      setZabbixOnline(ok);
      setLastUpdate(new Date());

      if (hostList.length > 0) {
        await updatePerformance(hostList);
      }
    } catch (err) {
      console.error("Kesalahan Fetch Data Monitoring:", err);
      setZabbixOnline(false);
    } finally {
      setLoading(false);
    }
  }

  // Metrik performa nyata dari Zabbix + latency ICMP dari backend.
  async function updatePerformance(hostList) {
    const target = pickPerfTarget(hostList);
    if (!target?.hostid) return;

    // Ganti target (mis. router) → muat history 15 menit sekali.
    if (perfTargetRef.current !== target.hostid) {
      perfTargetRef.current = target.hostid;
      lastPerfClockRef.current = 0;
      setPerfData([]);
      setLatencyData([]);
      try {
        const res = await api.get(
          `/hosts/${target.hostid}/performance/history`,
          { params: { minutes: 15 } },
        );
        if (res.data?.success && Array.isArray(res.data.data)) {
          const points = res.data.data.map((p) => ({
            time: clockLabel(p.clock),
            cpu: p.value,
            mbps: null,
            clock: p.clock,
          }));
          setPerfData(points.slice(-30));
          lastPerfClockRef.current = points.at(-1)?.clock || 0;
        }
      } catch {
        /* history opsional */
      }
    }

    // Ambil nilai terbaru paling cepat tiap 5 detik.
    const now = Date.now();
    if (now - lastPerfAtRef.current >= Math.max(10000, monitorMs)) {
      lastPerfAtRef.current = now;
      try {
        const res = await api.get(`/hosts/${target.hostid}/performance`);
        const perf = res.data?.success ? res.data.data : null;
        const clock = Number(perf?.clock) || now;
        const cpu = Number(perf?.cpu?.value);
        const mbps = Number(perf?.bandwidthMbps);
        if (clock > lastPerfClockRef.current) {
          lastPerfClockRef.current = clock;
          const point = {
            time: clockLabel(clock),
            cpu: Number.isFinite(cpu) ? cpu : null,
            mbps: Number.isFinite(mbps) ? mbps : null,
            clock,
          };
          setPerfData((prev) => [...prev, point].slice(-30));
        }
      } catch {
        /* diamkan */
      }
    }

    // Latency ICMP real-time untuk target yang sama.
    const ip = targetIp(target);
    if (ip) {
      try {
        const res = await api.get("/live/latency", {
          params: { ip, seconds: 900 },
        });
        if (res.data?.success && Array.isArray(res.data.data)) {
          setLatencyData(
            res.data.data.slice(-120).map((p) => ({
              time: clockLabel(p.clock, true),
              ms: p.ms,
              clock: p.clock,
            })),
          );
        }
      } catch {
        /* diamkan */
      }
    }
  }

  // Polling data berkala (setiap 1.5 detik untuk respons instan TV display saat demo)
  useEffect(() => {
    fetchAllData();
    const interval = setInterval(() => {
      if (!document.hidden) fetchAllData();
    }, monitorMs);
    return () => clearInterval(interval);
  }, [monitorMs]);

  // Metrik ringkasan
  const totalDev = dashboard.totalHost || hosts.length || 0;
  const onlineDev = hosts.filter((h) => isHostOnline(h)).length;
  const offlineDev = Math.max(totalDev - onlineDev, 0);

  // Masalah operasional jaringan (abaikan notifikasi sepele / noise Zabbix)
  const actionableProblems = problems.filter((p) => Number(p.severity) >= 2);

  const buildingProblems = selectedBuilding === "ALL"
    ? actionableProblems
    : actionableProblems.filter((prob) => {
        const matchedHost = hosts.find(
          (h) =>
            String(h.hostid) === String(prob.hostid) ||
            (h.host || "").toLowerCase() === (prob.host || "").toLowerCase()
        );
        return matchedHost && (matchedHost.buildingId || "lainnya") === selectedBuilding;
      });

  const totalProb = actionableProblems.length;
  const criticalProb = actionableProblems.filter((p) => Number(p.severity) >= 4).length;
  const warningProb = actionableProblems.filter(
    (p) => Number(p.severity) >= 2 && Number(p.severity) < 4
  ).length;

  const availabilityPct =
    totalDev > 0 ? ((onlineDev / totalDev) * 100).toFixed(1) : "—";

  // Data Donut Chart untuk Ketersediaan
  const pieData = [
    { name: "Aktif", value: onlineDev, color: "#10B981" },
    { name: "Tidak Aktif", value: offlineDev, color: "#EF4444" },
    { name: "Peringatan", value: totalProb, color: "#F59E0B" },
  ].filter((d) => d.value > 0);

  // Penentuan Status Jaringan Utama
  let networkStatus = "NORMAL";
  let statusMessage = "Seluruh infrastruktur jaringan universitas berjalan normal.";
  let StatusIcon = CheckCircle2;

  if (!zabbixOnline) {
    networkStatus = "DATA TIDAK TERSEDIA";
    statusMessage = "Belum dapat membaca status lengkap dari backend/Zabbix.";
    StatusIcon = AlertCircle;
  }

  if (zabbixOnline && (criticalProb > 0 || offlineDev > 0)) {
    networkStatus = offlineDev > 0 ? "PERLU PERHATIAN" : "PERINGATAN";
    statusMessage = `Infrastruktur aktif • ${offlineDev > 0 ? `${offlineDev} perangkat tidak merespons` : ""}${
      offlineDev > 0 && criticalProb > 0 ? " • " : ""
    }${criticalProb > 0 ? `${criticalProb} alert terdeteksi` : ""} (lihat rincian di panel Live Feed)`;
    StatusIcon = AlertTriangle;
  } else if (zabbixOnline && (warningProb > 0 || totalProb > 0)) {
    networkStatus = "PERINGATAN";
    statusMessage = `Terdapat ${totalProb} peringatan telemetri. Seluruh layanan jaringan beroperasi.`;
    StatusIcon = AlertCircle;
  }

  // Fullscreen Handler
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => console.error(err));
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
        setIsFullscreen(false);
      }
    }
  }

  const formattedDate = time.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const formattedTime = time.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  // Pengelompokan perangkat berdasarkan GEDUNG/FAKULTAS
  const buildingData = useMemo(() => {
    const groups = new Map();

    // Selalu tampilkan SEMUA fakultas (walau kosong) agar tombolnya ada.
    for (const f of FACULTY_BUILDINGS) {
      groups.set(f.id, {
        id: f.id,
        short: f.short,
        label: f.label,
        group: "faculty",
        hosts: [],
      });
    }

    for (const h of hosts) {
      const id = h.buildingId || "lainnya";
      if (!groups.has(id)) {
        groups.set(id, {
          id,
          short: h.buildingShort || "Lainnya",
          label: h.buildingLabel || "Belum Terklasifikasi",
          group: h.buildingGroup || "other",
          hosts: [],
        });
      }
      groups.get(id).hosts.push(h);
    }

    const rank = (g) =>
      g.group === "faculty" ? 0 : g.group === "building" ? 1 : g.group === "unit" ? 2 : 3;

    return Array.from(groups.values())
      .map((g) => {
        const offline = g.hosts.filter((h) => !isHostOnline(h));
        return {
          ...g,
          total: g.hosts.length,
          offlineCount: offline.length,
          hasProblem: offline.length > 0,
        };
      })
      .filter((g) => g.group === "faculty" || g.total > 0)
      .sort((a, b) => rank(a) - rank(b) || String(a.short).localeCompare(String(b.short)));
  }, [hosts, problems]);

  // Rotasi otomatis antar fakultas setiap 15 detik.
  useEffect(() => {
    if (!rotate) return;
    const ids = FACULTY_BUILDINGS.map((b) => b.id);
    const timer = setInterval(() => {
      setSelectedBuilding((cur) => {
        const idx = ids.indexOf(cur);
        return ids[(idx + 1) % ids.length];
      });
    }, 15000);
    return () => clearInterval(timer);
  }, [rotate]);

  // Pengelompokan perangkat berdasarkan LOKASI/RUANGAN (difilter gedung aktif)
  const floorData = useMemo(() => {
    const groups = new Map();

    for (const h of hosts) {
      if (selectedBuilding !== "ALL" && (h.buildingId || "lainnya") !== selectedBuilding) {
        continue;
      }
      const meta = detectHostFloor(h);
      const key = meta.floorId;
      if (!groups.has(key)) {
        groups.set(key, {
          id: key,
          name: meta.floorName || "Umum",
          zone: "",
          hosts: [],
        });
      }
      groups.get(key).hosts.push(h);
    }

    const arr = Array.from(groups.values()).map((g) => {
      const offline = g.hosts.filter((h) => !isHostOnline(h));
      return {
        ...g,
        total: g.hosts.length,
        offlineCount: offline.length,
        hasProblem: offline.length > 0,
        troubledDevice: offline[0] || null,
      };
    });

    arr.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    return arr;
  }, [hosts, problems, selectedBuilding]);


  const heroTone = !zabbixOnline
    ? { box: "border-line bg-surface-2", bar: "bg-line-strong", badge: "bg-surface-3 text-fg-muted", text: "text-fg-muted" }
    : criticalProb > 0 || offlineDev > 0
      ? { box: "border-line bg-gradient-to-b from-warning/[0.07] to-warning/[0.02] shadow-[0_0_18px_-12px_rgba(245,181,68,0.9)]", bar: "bg-warning", badge: "bg-warning/10 text-warning", text: "text-warning" }
      : totalProb > 0
        ? { box: "border-line bg-warning/[0.03]", bar: "bg-warning", badge: "bg-warning/10 text-warning", text: "text-warning" }
        : { box: "border-line bg-success/[0.04]", bar: "bg-success", badge: "bg-success/10 text-success", text: "text-success" };

  return (
    <div className="relative flex h-screen w-screen flex-col gap-2.5 overflow-hidden bg-canvas p-3 font-sans text-fg selection:bg-accent/30 md:p-3.5">
      {/* Latar: grid halus + glow */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute inset-0 opacity-15"
          style={{
            backgroundImage:
              "linear-gradient(to right, var(--line) 1px, transparent 1px), linear-gradient(to bottom, var(--line) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
            maskImage: "radial-gradient(ellipse at center, black 10%, transparent 78%)",
            WebkitMaskImage: "radial-gradient(ellipse at center, black 10%, transparent 78%)",
          }}
        />
        <div className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-accent/[0.05] to-transparent" />
        <div className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-accent/[0.06] blur-3xl" />
        <div className="absolute -bottom-40 -right-40 h-96 w-96 rounded-full bg-brand/[0.04] blur-3xl" />
      </div>

      {/* HEADER */}
      <header className="relative flex min-h-[62px] shrink-0 items-center justify-between gap-4 rounded-2xl border border-line bg-gradient-to-b from-surface/90 to-surface/70 px-4 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-md">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-2 shadow-sm">
            <Activity size={19} className="text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-semibold tracking-tight text-fg md:text-base">
              UWKS{" "}
              <span className="bg-gradient-to-r from-accent to-brand-2 bg-clip-text text-transparent">
                Network Operations Center
              </span>
            </h1>
            <p className="truncate text-[11px] text-fg-subtle">
              Pemantauan infrastruktur jaringan universitas
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <div className="hidden items-center gap-3 rounded-xl border border-line bg-surface-2 px-3 py-1.5 sm:flex">
            <div className="flex items-center gap-1.5 text-[11px] text-fg-muted">
              <Calendar size={13} className="text-accent" />
              <span className="hidden md:inline">{formattedDate}</span>
            </div>
            <span className="h-4 w-px bg-line" />
            <div className="flex items-center gap-1.5 font-mono text-base font-semibold tracking-wide text-fg">
              <Clock size={13} className="text-accent" />
              {formattedTime}
            </div>
          </div>

          <div
            className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold sm:flex ${
              zabbixOnline
                ? "border-success/30 bg-success/10 text-success"
                : "border-danger/30 bg-danger/10 text-danger"
            }`}
          >
            <Radio size={11} />
            {zabbixOnline ? "SISTEM ONLINE" : "TERPUTUS"}
          </div>

          <ThemeToggle />

          <button
            type="button"
            onClick={fetchAllData}
            title="Perbarui data"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-fg-muted transition hover:text-fg"
          >
            <RefreshCw size={15} className={loading ? "animate-spin text-accent" : ""} />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title="Layar penuh"
            className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-fg-muted transition hover:text-fg"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span className="hidden lg:inline">
              {isFullscreen ? "Kecilkan" : "Layar Penuh"}
            </span>
          </button>

          <Link
            to="/"
            className="flex h-9 items-center gap-1.5 rounded-lg border border-accent/30 bg-accent/10 px-2.5 text-xs font-medium text-accent transition hover:bg-accent/15"
          >
            <ArrowLeft size={14} />
            <span className="hidden lg:inline">Dashboard</span>
          </Link>
        </div>
      </header>

      {/* HERO STATUS (ringkas) */}
      <section
        className={`relative flex shrink-0 items-center gap-3 overflow-hidden rounded-xl border px-4 py-2.5 ${heroTone.box}`}
      >
        <span className={`absolute inset-y-0 left-0 w-[3px] ${heroTone.bar}`} />
        <span className={`pointer-events-none absolute -left-2 top-1/2 h-14 w-14 -translate-y-1/2 rounded-full opacity-40 blur-2xl ${heroTone.bar}`} />
        <div className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg shadow-[0_0_18px_-6px_currentColor] ${heroTone.badge}`}>
          <StatusIcon size={17} />
        </div>
        <div className="flex min-w-0 flex-1 items-baseline gap-2.5">
          <h2 className={`shrink-0 text-base font-bold uppercase tracking-wide ${heroTone.text}`}>
            {networkStatus}
          </h2>
          <span className="h-3.5 w-px shrink-0 bg-line" />
          <p className="truncate text-xs text-fg-muted">{statusMessage}</p>
        </div>
      </section>

      {/* KPI — satu strip dengan sekat halus */}
      <section className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7 lg:gap-0 lg:overflow-hidden lg:rounded-2xl lg:border lg:border-line lg:bg-gradient-to-b lg:from-surface lg:to-surface-2/40 lg:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
        {[
          { label: "Total Host", value: totalDev, icon: Server, tone: "bg-brand-2/10 text-brand-2" },
          { label: "Online", value: onlineDev, icon: Wifi, tone: "bg-success/10 text-success" },
          { label: "Offline", value: offlineDev, icon: WifiOff, tone: "bg-danger/10 text-danger" },
          { label: "Total Isu", value: totalProb, icon: ShieldAlert, tone: "bg-warning/10 text-warning" },
          { label: "Kritis", value: criticalProb, icon: AlertTriangle, tone: "bg-danger/10 text-danger" },
          { label: "Peringatan", value: warningProb, icon: AlertCircle, tone: "bg-warning/10 text-warning" },
          { label: "Lokasi Bermasalah", value: buildingData.filter((b) => b.hasProblem).length, icon: Building, tone: "bg-warning/10 text-warning" },
        ].map(({ label, value, icon: Icon, tone }) => (
          <div
            key={label}
            className="relative rounded-xl border border-line bg-surface px-3 py-2.5 lg:rounded-none lg:border-0 lg:bg-transparent lg:px-5 lg:py-3 lg:before:absolute lg:before:inset-y-3 lg:before:left-0 lg:before:w-[3px] lg:before:bg-gradient-to-b lg:before:from-transparent lg:before:via-line-strong lg:before:to-transparent lg:before:content-[''] lg:first:before:hidden"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">
                  {label}
                </p>
                <p className="font-mono text-2xl font-semibold leading-tight text-fg tabular">
                  {value}
                </p>
              </div>
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${tone}`}
              >
                <Icon size={15} />
              </span>
            </div>
          </div>
        ))}
      </section>

      {/* MAIN GRID */}
      <div className="relative grid min-h-0 flex-1 grid-cols-12 gap-2.5 overflow-hidden">
        {/* LEFT */}
        <div className="col-span-12 flex min-h-0 flex-col gap-2.5 overflow-hidden lg:col-span-7">
          <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-line bg-gradient-to-b from-surface to-surface-2/40 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building size={15} className="text-accent" />
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-muted">
                  Status per Lokasi
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBuilding("ALL")}
                className={`rounded-md px-2.5 py-1 text-[10px] font-medium transition ${
                  selectedBuilding === "ALL"
                    ? "bg-accent/10 text-accent"
                    : "text-fg-muted hover:bg-surface-2 hover:text-fg"
                }`}
              >
                Semua Lokasi
              </button>
            </div>

            <div className="mb-2.5 flex shrink-0 flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRotate((v) => !v)}
                className={`rounded-md px-2.5 py-1 text-[10px] font-medium transition ${
                  rotate
                    ? "bg-accent/10 text-accent"
                    : "text-fg-muted hover:bg-surface-2 hover:text-fg"
                }`}
              >
                {rotate ? "❚❚ Rotasi" : "▶ Rotasi"}
              </button>
              {buildingData.map((b) => {
                const active = selectedBuilding === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    title={b.label}
                    onClick={() => {
                      setRotate(false);
                      setSelectedBuilding(active ? "ALL" : b.id);
                    }}
                    className={`rounded-md px-2.5 py-1 text-[10px] font-medium transition ${
                      b.hasProblem
                        ? "bg-warning/10 text-warning"
                        : active
                          ? "bg-accent/10 text-accent"
                          : "text-fg-muted hover:bg-surface-2 hover:text-fg"
                    }`}
                  >
                    {b.short}
                  </button>
                );
              })}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {floorData.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line bg-surface-2/40 p-8 text-center text-xs text-fg-subtle">
                  Belum ada perangkat terdaftar pada fakultas ini.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                  {floorData.map((floor) => {
                    const tone = floor.hasProblem
                      ? {
                          box: "border-line bg-warning/[0.04]",
                          bar: "bg-warning",
                          pill: "bg-warning/10 text-warning",
                          dot: "bg-warning",
                          label: `${floor.offlineCount} gangguan`,
                        }
                      : {
                          box: "border-line bg-gradient-to-b from-surface to-surface-2/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]",
                          bar: null,
                          pill: "bg-success/10 text-success",
                          dot: "bg-success",
                          label: "Normal",
                        };
                    return (
                      <div
                        key={floor.id}
                        className={`relative flex min-h-[62px] flex-col justify-between overflow-hidden rounded-lg border p-2.5 ${tone.box}`}
                      >
                        {tone.bar && (
                          <span className={`absolute inset-y-0 left-0 w-[3px] ${tone.bar}`} />
                        )}
                        <div className="flex items-start justify-between gap-2">
                          <p
                            className="line-clamp-2 text-[13px] font-medium leading-snug text-fg"
                            title={floor.name}
                          >
                            {floor.name}
                          </p>
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface">
                            <DeviceTypeIcon host={floor.hosts?.[0]} size={13} />
                          </span>
                        </div>
                        <div className="mt-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${tone.pill}`}
                          >
                            <span className={`h-1 w-1 rounded-full ${tone.dot}`} />
                            {tone.label}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <ServiceStatus hosts={hosts} problems={problems} zabbixOnline={zabbixOnline} />
        </div>

        {/* RIGHT */}
        <div className="col-span-12 flex min-h-0 flex-col gap-2.5 overflow-hidden lg:col-span-5">
          <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-line bg-gradient-to-b from-surface to-surface-2/40 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert size={15} className="text-warning" />
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-muted">
                  Gangguan Saat Ini
                </h2>
              </div>
              <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[10px] font-semibold text-warning">
                {buildingProblems.length} isu
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {buildingProblems.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                  <CheckCircle2 size={30} className="text-success" />
                  <p className="text-sm font-semibold text-success">Semua normal</p>
                  <p className="max-w-[240px] text-[11px] text-fg-subtle">
                    Tidak ada gangguan aktif pada lokasi ini.
                  </p>
                </div>
              ) : (
                <div className="divide-y-2 divide-line-strong">
                  {buildingProblems.slice(0, 5).map((prob, idx) => {
                    const isHigh = Number(prob.severity) >= 4;
                    const matchedHost = hosts.find(
                      (h) =>
                        String(h.hostid) === String(prob.hostid) ||
                        (h.host || "").toLowerCase() === (prob.host || "").toLowerCase(),
                    );
                    const hostMeta = detectHostFloor(
                      matchedHost || { name: prob.host, host: prob.host },
                    );
                    return (
                      <div key={prob.eventid || idx} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                isHigh ? "bg-danger" : "bg-warning"
                              }`}
                            />
                            <span className="truncate text-[10px] text-fg-subtle">
                              {hostMeta.floorName}
                            </span>
                            <span className="truncate text-xs font-medium text-fg">
                              {hostMeta.friendlyName}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                                isHigh
                                  ? "bg-danger/10 text-danger"
                                  : "bg-warning/10 text-warning"
                              }`}
                            >
                              {isHigh ? "KRITIS" : "PERINGATAN"}
                            </span>
                            <span className="font-mono text-[10px] text-fg-subtle">
                              {formatClock(prob.clock)}
                            </span>
                          </div>
                        </div>
                        <p className="mt-1 line-clamp-2 pl-3.5 text-[11px] leading-snug text-fg-muted">
                          {translateProblem(prob.name)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="grid h-48 shrink-0 grid-cols-12 gap-2.5">
            <div className="col-span-7 flex flex-col rounded-2xl border border-line bg-gradient-to-b from-surface to-surface-2/40 p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
              <div className="mb-1 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-muted">
                  <Cpu size={12} className="text-accent" /> Beban sistem
                </span>
                <div className="flex items-center gap-2 text-[8px] font-medium">
                  <span className="flex items-center gap-1 text-accent">
                    <span className="h-1 w-1 rounded-full bg-accent" />
                    CPU
                  </span>
                  <span className="flex items-center gap-1 text-success">
                    <span className="h-1 w-1 rounded-full bg-success" />
                    Mbps
                  </span>
                </div>
              </div>

              {perfData.length === 0 ? (
                <div className="flex min-h-0 flex-1 items-center justify-center text-[10px] text-fg-subtle">
                  Menunggu data metrik dari Zabbix…
                </div>
              ) : (
                <div className="min-h-0 w-full flex-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={perfData}
                      margin={{ top: 2, right: -8, left: -25, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="colorCpuTV" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={chart.accent} stopOpacity={0.45} />
                          <stop offset="95%" stopColor={chart.accent} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        vertical={false}
                        stroke={chart.line}
                        strokeOpacity={0.6}
                        strokeDasharray="3 3"
                      />
                      <XAxis
                        dataKey="time"
                        stroke={chart.fgMuted}
                        fontSize={8}
                        tickLine={false}
                        minTickGap={18}
                      />
                      <YAxis
                        yAxisId="cpu"
                        domain={[0, 100]}
                        stroke={chart.fgMuted}
                        fontSize={8}
                        tickLine={false}
                        width={26}
                      />
                      <YAxis
                        yAxisId="net"
                        orientation="right"
                        stroke={chart.fgMuted}
                        fontSize={8}
                        tickLine={false}
                        width={30}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: chart.surface,
                          borderColor: chart.lineStrong,
                          borderRadius: "8px",
                          fontSize: "10px",
                          color: chart.fg,
                        }}
                      />
                      <Area
                        yAxisId="cpu"
                        type="monotone"
                        dataKey="cpu"
                        name="CPU (%)"
                        stroke={chart.accent}
                        fill="url(#colorCpuTV)"
                        strokeWidth={1.5}
                        connectNulls
                      />
                      <Line
                        yAxisId="net"
                        type="monotone"
                        dataKey="mbps"
                        name="Bandwidth (Mbps)"
                        stroke={chart.success}
                        strokeWidth={1.5}
                        dot={false}
                        connectNulls
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="mt-1 border-t border-line pt-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="uppercase tracking-[0.12em] text-fg-subtle">
                    Latensi ICMP
                  </span>
                  <span className="font-mono text-fg-muted">
                    {latencyData.length > 0
                      ? `${latencyData.at(-1).ms.toFixed(1)} ms`
                      : "—"}
                    <span className="ml-1 text-fg-subtle">
                      · {Math.max(1, Math.round(monitorMs / 1000))} dtk
                    </span>
                  </span>
                </div>
                <div className="h-9 w-full">
                  {latencyData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={latencyData}
                        margin={{ top: 1, right: 0, left: 0, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="colorLatencyTV" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={chart.warning} stopOpacity={0.35} />
                            <stop offset="95%" stopColor={chart.warning} stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <Area
                          type="monotone"
                          dataKey="ms"
                          stroke={chart.warning}
                          fill="url(#colorLatencyTV)"
                          strokeWidth={1.2}
                          dot={false}
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-[8px] text-fg-subtle">
                      menunggu latency…
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="col-span-5 flex flex-col rounded-2xl border border-line bg-gradient-to-b from-surface to-surface-2/40 p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
              <div className="mb-0.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-muted">
                  Ketersediaan
                </span>
              </div>
              <div className="relative flex min-h-0 flex-1 items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData.length > 0 ? pieData : [{ name: "Normal", value: 1 }]}
                      cx="50%"
                      cy="50%"
                      innerRadius={28}
                      outerRadius={42}
                      paddingAngle={3}
                      cornerRadius={4}
                      dataKey="value"
                    >
                      {(pieData.length > 0 ? pieData : [{ name: "Normal", value: 1 }]).map(
                        (entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={[chart.success, chart.danger, chart.warning][index] || chart.success}
                            stroke={chart.surface}
                            strokeWidth={2}
                          />
                        ),
                      )}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-sm font-bold leading-none text-accent">
                    {availabilityPct}%
                  </span>
                  <span className="text-[9px] uppercase tracking-wide text-fg-subtle">Aktif</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <footer className="relative flex h-6 shrink-0 items-center justify-between px-2 text-[10px] text-fg-subtle">
        <div className="flex items-center gap-1.5">
          <Code2 size={12} className="text-accent" />
          <span>Universitas UWKS — Network Operations Center</span>
        </div>
        <div>
          <span>Developed by </span>
          <span className="font-semibold text-accent">Gilang Saputra</span>
          <span className="text-fg-subtle"> · TIF2023</span>
        </div>
      </footer>
    </div>
  );
}