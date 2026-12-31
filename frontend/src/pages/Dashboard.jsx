import { useEffect, useState, useMemo, useRef } from "react";

import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import SummaryCard from "../components/SummaryCard";
import HostTable from "../components/HostTable";
import ProblemTable from "../components/ProblemTable";
import TaxonomyFilter from "../components/TaxonomyFilter";
import { FACULTY_BUILDINGS } from "../utils/buildings";
import LastUpdate from "../components/LastUpdate";

import {
  Server,
  Wifi,
  WifiOff,
  ShieldAlert,
  Network,
  RefreshCw,
  PlusCircle,
  CheckCircle2,
  X,
  Building,
  Save,
  Cpu,
} from "lucide-react";

import api from "../services/api";
import { useAppSettings } from "../settings/useAppSettings";
import { checkHostOnline, getHostLocation } from "../utils/translateProblem";

const ARP_PAGE_SIZE = 50;

const DEVICE_TEMPLATE_OPTIONS = [
  { label: "Access Point (ICMP Ping)", type: "Access Point", template: "ICMP Ping" },
  { label: "Switch Managed (SNMP)", type: "Switch Managed", template: "Network Generic Device by SNMP" },
  { label: "Switch Unmanaged (ICMP Ping)", type: "Switch", template: "ICMP Ping" },
  { label: "Router MikroTik (SNMP)", type: "Router", template: "Mikrotik by SNMP" },
  { label: "CCTV / Kamera (ICMP Ping)", type: "CCTV", template: "ICMP Ping" },
  { label: "Server (Zabbix Agent)", type: "Server", template: "Linux by Zabbix agent" },
  { label: "Client / PC (ICMP Ping)", type: "Client / PC", template: "ICMP Ping" },
];

function filterNoiseProblems(rawProblems) {
  const list = Array.isArray(rawProblems) ? rawProblems : [];
  return list.filter((p) => {
    const pName = (p.name || "").toLowerCase();
    return !(
      pName.includes("packages has been changed") ||
      pName.includes("installed packages") ||
      pName.includes("icmp pinger processes over") ||
      pName.includes("pemeriksaan koneksi jaringan sedang tinggi") ||
      pName.includes("interface ether3") ||
      pName.includes("agent zabbix tidak merespon") ||
      pName.includes("zabbix agent is not available")
    );
  });
}

function resolveTemplateSelection(entry) {
  const suggested = entry?.suggestedTemplate;
  const found = DEVICE_TEMPLATE_OPTIONS.find((o) => o.template === suggested);
  if (found) return found;
  return DEVICE_TEMPLATE_OPTIONS[0];
}

export default function Dashboard({ view = "overview" }) {
  const { monitorMs, ipSyncMs } = useAppSettings();
  const hostsView = view === "hosts";
  const [hostsTab, setHostsTab] = useState("devices");
  const [dashboard, setDashboard] = useState({
    totalHost: 0,
    onlineHost: 0,
    offlineHost: 0,
    activeProblems: 0,
  });

  const [loading, setLoading] = useState(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [onlineTrend, setOnlineTrend] = useState(0);
  const prevOnlineRef = useRef(null);
  const [hosts, setHosts] = useState([]);
  const [problems, setProblems] = useState([]);
  const [arpData, setArpData] = useState([]);
  const [arpCheckedAt, setArpCheckedAt] = useState(null);
  const [arpError, setArpError] = useState("");
  const [arpLoading, setArpLoading] = useState(true);
  const [arpKeyword, setArpKeyword] = useState("");
  const [arpMeta, setArpMeta] = useState(null);
  const [arpTaxonomy, setArpTaxonomy] = useState(null);
  const [arpMode, setArpMode] = useState("infra");
  const [arpBuilding, setArpBuilding] = useState("ALL");
  const [arpFloor, setArpFloor] = useState("ALL");
  const [arpPage, setArpPage] = useState(1);

  // State untuk Modal "Jadikan Host Monitoring"
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [selectedArpEntry, setSelectedArpEntry] = useState(null);
  const [submittingHost, setSubmittingHost] = useState(false);
  const [registerSuccessMsg, setRegisterSuccessMsg] = useState("");
  const [registerErrorMsg, setRegisterErrorMsg] = useState("");

  const [formData, setFormData] = useState({
    name: "",
    host: "",
    ip: "",
    location: "",
    building: "",
    mac: "",
    type: "Access Point",
    template: "ICMP Ping",
  });

  // Sinkronisasi IP berbasis MAC
  const [ipSync, setIpSync] = useState(null);
  const [ipBinding, setIpBinding] = useState(null);
  const [bindCandidate, setBindCandidate] = useState(null);
  const [bindHostid, setBindHostid] = useState("");
  const [binding, setBinding] = useState(false);
  const [ipSyncMsg, setIpSyncMsg] = useState("");

  function changeHostsTab(tab) {
    setHostsTab(tab);
    const main = document.querySelector("main");
    if (main) main.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function loadDashboard() {
    try {
      let hostList = [];
      let probList = [];
      let dashData = null;
      let loaded = false;

      // Jalur utama: satu endpoint terpadu (hemat beban Zabbix).
      try {
        const ov = await api.get("/overview");
        if (ov.data?.success) {
          hostList = Array.isArray(ov.data.hosts) ? ov.data.hosts : [];
          probList = filterNoiseProblems(ov.data.problems);
          dashData = ov.data.dashboard || null;
          setHosts(hostList);
          setProblems(probList);
          loaded = true;
        }
      } catch (e) {
        console.warn("Overview gagal, memakai endpoint lama:", e?.message);
      }

      // Fallback: endpoint lama bila /overview tidak tersedia.
      if (!loaded) {
        const [dashRes, hostsRes, probRes] = await Promise.allSettled([
          api.get("/dashboard"),
          api.get("/hosts"),
          api.get("/problems"),
        ]);

        if (hostsRes.status === "fulfilled") {
          hostList = Array.isArray(hostsRes.value.data?.data)
            ? hostsRes.value.data.data
            : Array.isArray(hostsRes.value.data)
            ? hostsRes.value.data
            : [];
          setHosts(hostList);
        }

        if (probRes.status === "fulfilled") {
          const rawProb = Array.isArray(probRes.value.data?.data)
            ? probRes.value.data.data
            : Array.isArray(probRes.value.data)
            ? probRes.value.data
            : [];
          probList = filterNoiseProblems(rawProb);
          setProblems(probList);
        }

        if (dashRes.status === "fulfilled" && dashRes.value.data?.success) {
          dashData = dashRes.value.data.data;
        }
      }

      const isHostOnline = (host) => checkHostOnline(host, probList);
      const totalHost = hostList.length;
      const onlineHost = hostList.filter(isHostOnline).length;
      const offlineHost = Math.max(0, totalHost - onlineHost);

      if (prevOnlineRef.current !== null) {
        setOnlineTrend(onlineHost - prevOnlineRef.current);
      }
      prevOnlineRef.current = onlineHost;

      setDashboard({
        totalHost: totalHost || dashData?.totalHost || 0,
        onlineHost: hostList.length > 0 ? onlineHost : (dashData?.onlineHost || 0),
        offlineHost: hostList.length > 0 ? offlineHost : (dashData?.offlineHost || 0),
        activeProblems: probList.length,
      });

      setLastUpdatedAt(Date.now());
    } catch (err) {
      console.error("Gagal memuat data dashboard:", err);
    } finally {
      setLoading(false);
    }
  }

  async function loadArpInventory(silent = false) {
    try {
      if (!silent) setArpLoading(true);
      const response = await api.get("/arp");

      if (!response.data?.success) {
        throw new Error("Respons ARP tidak berhasil");
      }

      setArpData(
        Array.isArray(response.data.data) ? response.data.data : []
      );

      setArpCheckedAt(
        response.data.checkedAt || new Date().toISOString()
      );

      setArpMeta(response.data.meta || null);
      setArpTaxonomy(response.data.taxonomy || null);
      setArpError("");
    } catch (err) {
      console.error("Gagal mengambil inventaris ARP:", err);
      setArpError("Data ARP tidak tersedia. Periksa koneksi SNMP ke router.");
    } finally {
      setArpLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
    const interval = setInterval(() => {
      if (!document.hidden) loadDashboard();
    }, monitorMs);
    return () => clearInterval(interval);
  }, [monitorMs]);

  useEffect(() => {
    loadArpInventory();
    const interval = setInterval(() => {
      if (!document.hidden) loadArpInventory(true);
    }, monitorMs);
    return () => clearInterval(interval);
  }, [monitorMs]);

  async function loadIpSync() {
    try {
      const [statusRes, bindRes] = await Promise.allSettled([
        api.get("/ip-sync"),
        api.get("/ip-sync/binding"),
      ]);
      if (statusRes.status === "fulfilled") {
        setIpSync(statusRes.value.data?.data || null);
      }
      if (bindRes.status === "fulfilled") {
        setIpBinding(bindRes.value.data?.data || null);
      }
    } catch (e) {
      // diamkan
    }
  }

  async function runIpSyncNow() {
    setIpSyncMsg("Menjalankan sinkronisasi...");
    try {
      const res = await api.post("/ip-sync/run");
      const d = res.data?.data || {};
      setIpSyncMsg(
        `Selesai: ${d.changed ?? 0} IP diubah, ${d.skipped ?? 0} dilewati.`
      );
      await loadDashboard();
      await loadIpSync();
    } catch (err) {
      setIpSyncMsg(err.response?.data?.message || err.message || "Gagal sinkronisasi.");
    }
  }

  async function submitBind(e) {
    e.preventDefault();
    if (!bindCandidate || !bindHostid) return;
    setBinding(true);
    try {
      const res = await api.put(`/hosts/${bindHostid}`, { mac: bindCandidate.mac });
      if (!res.data?.success) throw new Error(res.data?.message || "Gagal bind MAC.");
      // Langsung jalankan sinkronisasi agar IP host menyesuaikan saat itu juga.
      try {
        await api.post("/ip-sync/run");
      } catch (e) {
        // biarkan; background sync akan mengejar
      }
      setIpSyncMsg(`MAC ${bindCandidate.mac} diikat & IP disinkronkan.`);
      setBindCandidate(null);
      setBindHostid("");
      await loadDashboard();
      await loadIpSync();
    } catch (err) {
      setIpSyncMsg(err.response?.data?.message || err.message || "Gagal bind MAC.");
    } finally {
      setBinding(false);
    }
  }

  useEffect(() => {
    if (!hostsView) return;
    loadIpSync();
    const t = setInterval(() => {
      if (!document.hidden) loadIpSync();
    }, ipSyncMs);
    return () => clearInterval(t);
  }, [hostsView, ipSyncMs]);

  const getArpDeviceName = (entry) => {
    const ip = String(entry.address || "").trim();

    // Cocokkan IP ARP dengan interface host Zabbix
    const matchedHost = hosts.find((host) => {
      const interfaces = Array.isArray(host.interfaces)
        ? host.interfaces
        : [];

      return interfaces.some(
        (iface) => String(iface.ip || "").trim() === ip
      );
    });

    if (matchedHost) {
      return matchedHost.name || matchedHost.host || "Host Zabbix";
    }

    if (entry.deviceType && entry.deviceType !== "Client / PC") {
      return entry.deviceType;
    }

    return "Perangkat Terhubung";
  };

  const isIpMonitored = (ipAddress) => {
    const ip = String(ipAddress || "").trim();
    return hosts.some((h) => {
      const interfaces = Array.isArray(h.interfaces) ? h.interfaces : [];
      return interfaces.some((iface) => String(iface.ip || "").trim() === ip);
    });
  };

  const filteredArp = useMemo(() => {
    const term = arpKeyword.trim().toLowerCase();
    return arpData.filter((entry) => {
      if (arpMode !== "all" && (entry.mode || "client") !== arpMode) return false;
      if (arpBuilding !== "ALL" && entry.buildingId !== arpBuilding) return false;
      if (arpFloor !== "ALL" && (entry.floor || "Tanpa Lantai") !== arpFloor) return false;
      if (!term) return true;
      const ip = (entry.address || "").toLowerCase();
      const mac = (entry.macAddress || "").toLowerCase();
      const name = getArpDeviceName(entry).toLowerCase();
      const iface = (entry.interface || "").toLowerCase();
      const vendor = (entry.vendor || "").toLowerCase();
      const type = (entry.deviceType || "").toLowerCase();
      return (
        ip.includes(term) ||
        mac.includes(term) ||
        name.includes(term) ||
        iface.includes(term) ||
        vendor.includes(term) ||
        type.includes(term)
      );
    });
  }, [arpData, arpKeyword, arpMode, arpBuilding, arpFloor, hosts]);

  const arpTotalPages = Math.max(1, Math.ceil(filteredArp.length / ARP_PAGE_SIZE));
  const arpCurrentPage = Math.min(arpPage, arpTotalPages);
  const pagedArp = useMemo(() => {
    const start = (arpCurrentPage - 1) * ARP_PAGE_SIZE;
    return filteredArp.slice(start, start + ARP_PAGE_SIZE);
  }, [filteredArp, arpCurrentPage]);

  useEffect(() => {
    setArpPage(1);
  }, [arpKeyword, arpMode, arpBuilding, arpFloor]);

  const locationCount = useMemo(() => {
    const set = new Set();
    for (const h of hosts) set.add(getHostLocation(h));
    return set.size;
  }, [hosts]);

  const availability =
    dashboard.totalHost > 0
      ? (dashboard.onlineHost / dashboard.totalHost) * 100
      : 0;

  // Tipe dari host yang sudah terdaftar (tag Tipe) untuk override rekomendasi ARP.
  const monitoredMetaByIp = useMemo(() => {
    const map = new Map();
    for (const h of hosts) {
      const ifaces = Array.isArray(h.interfaces) ? h.interfaces : [];
      const ip =
        ifaces.find((i) => i.ip && i.ip !== "127.0.0.1")?.ip || ifaces[0]?.ip;
      if (!ip) continue;
      const tipe =
        (h.tags || []).find((t) => /^tipe$/i.test(String(t?.tag || "")))?.value || null;
      map.set(ip, {
        type: tipe,
        buildingShort: h.buildingShort || null,
        buildingLabel: h.buildingLabel || null,
      });
    }
    return map;
  }, [hosts]);

  // Handler Buka Modal "Jadikan Host Monitoring"
  const handleOpenRegisterModal = (entry) => {
    const defaultName = getArpDeviceName(entry);
    const cleanName =
      defaultName !== "Perangkat Terhubung" && defaultName !== entry.deviceType
        ? defaultName
        : `${entry.deviceType || "Perangkat"} ${entry.address}`;
    const technical = `NODE-${String(entry.address).replace(/\./g, "-")}`;
    const selection = resolveTemplateSelection(entry);

    setSelectedArpEntry(entry);
    setFormData({
      name: cleanName,
      host: technical,
      ip: entry.address,
      location: "",
      building: "",
      mac: entry.macAddress || "",
      type: selection.type,
      template: selection.template,
    });
    setRegisterErrorMsg("");
    setRegisterModalOpen(true);
  };

  // Handler Submit Pendaftaran Host ke Zabbix
  const handleSubmitRegisterHost = async (e) => {
    e.preventDefault();
    setSubmittingHost(true);
    setRegisterErrorMsg("");

    try {
      const payload = {
        name: formData.name,
        host: formData.host,
        ip: formData.ip,
        port: /snmp/i.test(formData.template) ? "161" : "10050",
        location: formData.location.trim() || "Umum",
        building: formData.building,
        mac: formData.mac.trim(),
        type: formData.type,
        template: formData.template,
        group: "Fakultas Teknik",
      };

      const res = await api.post("/hosts", payload);

      if (res.data?.success) {
        setRegisterSuccessMsg(
          `🎉 Perangkat "${formData.name}" (IP: ${formData.ip}) berhasil didaftarkan ke Zabbix & Layar TV NOC!`
        );
        setRegisterModalOpen(false);

        // Auto refresh
        await loadDashboard();
        await loadArpInventory();

        setTimeout(() => setRegisterSuccessMsg(""), 8000);
      } else {
        throw new Error(res.data?.message || "Gagal mendaftarkan host.");
      }
    } catch (err) {
      console.error("Gagal mendaftarkan host:", err);
      setRegisterErrorMsg(
        err.response?.data?.message || err.message || "Gagal mendaftarkan host ke Zabbix."
      );
    } finally {
      setSubmittingHost(false);
    }
  };

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas text-fg font-sans selection:bg-accent/30">
      <Sidebar />

      <main className="h-full flex-1 overflow-x-hidden overflow-y-auto">
        <Navbar />

        <div className="mx-auto max-w-[1440px] space-y-6 p-4 sm:p-6 lg:p-7">
          {/* TOAST SUCCESS NOTIFICATION */}
          {registerSuccessMsg && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-success shadow-sm">
              <div className="flex items-center gap-3">
                <CheckCircle2 size={22} className="text-success shrink-0" />
                <span className="text-sm font-semibold">{registerSuccessMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setRegisterSuccessMsg("")}
                className="text-success hover:text-fg"
              >
                <X size={18} />
              </button>
            </div>
          )}

          {/* HEADER */}
          <div className="flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">
                  {hostsView ? "Hosts & Inventaris Perangkat" : "Dashboard Overview"}
                </h1>
                <span className="hidden items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success sm:flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" />
                  LIVE
                </span>
              </div>
              <p className="mt-1 text-sm text-fg-muted">
                Pusat kontrol & pemantauan jaringan universitas — Zabbix & SNMP
              </p>
            </div>

            <LastUpdate timestamp={lastUpdatedAt} />
          </div>

          {/* SUB-NAVBAR KHUSUS HALAMAN HOSTS */}
          {hostsView && (
            <div className="sticky top-[68px] z-20 -mx-1 rounded-xl border border-line bg-canvas/95 p-1.5 shadow-sm backdrop-blur">
              <div className="flex gap-1.5 overflow-x-auto">
                {[
                  { id: "devices", label: "Perangkat Terdaftar", icon: Server, count: hosts.length },
                  { id: "ipSync", label: "Sinkronisasi IP (MAC)", icon: RefreshCw },
                  { id: "arp", label: "Inventaris IP–MAC (ARP)", icon: Network, count: arpData.length },
                ].map(({ id, label, icon: Icon, count }) => {
                  const active = hostsTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => changeHostsTab(id)}
                      aria-pressed={active}
                      className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition ${
                        active
                          ? "bg-accent/10 text-accent"
                          : "text-fg-muted hover:bg-surface-2 hover:text-fg"
                      }`}
                    >
                      <Icon size={15} />
                      <span>{label}</span>
                      {count !== undefined && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            active ? "bg-accent/15 text-accent" : "bg-surface-2 text-fg-subtle"
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* SUMMARY METRICS (data nyata) */}
          {!hostsView && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SummaryCard
                title="Total Host Terpantau"
                value={loading ? "..." : dashboard.totalHost}
                icon={<Server size={24} />}
                color="blue"
                subtitle={`${locationCount} lokasi terdaftar`}
              />

              <SummaryCard
                title="Perangkat Online"
                value={loading ? "..." : dashboard.onlineHost}
                icon={<Wifi size={24} />}
                color="green"
                subtitle={`Availability ${availability.toFixed(1)}%`}
                percent={availability}
                trend={loading ? 0 : onlineTrend}
              />

              <SummaryCard
                title="Perangkat Offline"
                value={loading ? "..." : dashboard.offlineHost}
                icon={<WifiOff size={24} />}
                color="red"
                subtitle={
                  dashboard.offlineHost > 0
                    ? "Perlu tindakan pemeriksaan"
                    : "Seluruh host merespons"
                }
              />

              <SummaryCard
                title="Gangguan Aktif"
                value={loading ? "..." : dashboard.activeProblems}
                icon={<ShieldAlert size={24} />}
                color="yellow"
                subtitle={
                  dashboard.activeProblems > 0
                    ? "Ada trigger Zabbix aktif"
                    : "Tidak ada trigger aktif"
                }
              />
            </div>
          )}

          {/* GANGGUAN AKTIF (RINGKAS) */}
          {!hostsView && problems.length > 0 && (
            <ProblemTable
              problems={problems}
              onRefresh={loadDashboard}
              limit={5}
            />
          )}

          {/* HOSTS TABLE - Overview selalu tampil, halaman Hosts hanya di tab Perangkat */}
          {(!hostsView || hostsTab === "devices") && (
            <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
              <HostTable
                hosts={hosts}
                problems={problems}
                onRefresh={loadDashboard}
              />
            </div>
          )}

          {/* PROBLEMS TABLE */}
          {/* SINKRONISASI IP (MAC) */}
          {hostsView && hostsTab === "ipSync" && (
            <div className="rounded-2xl border border-accent/20 bg-surface p-6 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <RefreshCw size={18} className="text-accent" />
                    <h2 className="text-base font-semibold text-fg">Sinkronisasi IP (MAC)</h2>
                    {ipSync && (
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-mono ${
                        ipSync.enabled && !ipSync.dryRun
                          ? "border-success/30 bg-success/10 text-success"
                          : "border-warning/30 bg-warning/10 text-warning"
                      }`}>
                        {ipSync.enabled ? (ipSync.dryRun ? "DRY-RUN" : "AKTIF") : "OFF"}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-fg-muted">
                    AP memakai DHCP dan IP berubah-ubah. Sistem mengikat perangkat lewat <strong>MAC</strong> lalu
                    memperbarui IP host otomatis.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={runIpSyncNow}
                  className="flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/10 px-3.5 py-2 text-xs font-semibold text-accent transition hover:bg-accent/20"
                >
                  <RefreshCw size={14} />
                  Jalankan Sinkronisasi
                </button>
              </div>

              {ipSyncMsg && (
                <div className="mt-3 rounded-xl border border-accent/20 bg-accent/5 p-2.5 text-xs text-accent">
                  {ipSyncMsg}
                </div>
              )}

              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                {/* Perubahan IP terakhir */}
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-fg-muted">
                    Perubahan IP Terakhir
                  </h3>
                  {ipSync?.recentChanges?.length ? (
                    <ul className="space-y-1.5">
                      {ipSync.recentChanges.slice(0, 6).map((c, i) => (
                        <li key={`${c.hostid}-${i}`} className="rounded-lg border border-line bg-surface-2/50 px-2.5 py-1.5 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium text-fg">{c.name}</span>
                            <span className="shrink-0 font-mono text-[10px] text-fg-subtle">{c.mac}</span>
                          </div>
                          <div className="font-mono text-[10px] text-fg-muted">
                            <span className="text-danger">{c.from || "-"}</span>
                            <span className="mx-1">→</span>
                            <span className="text-success">{c.to}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-[11px] text-fg-subtle">
                      Belum ada perubahan IP.
                    </p>
                  )}
                </div>

                {/* AP belum terikat MAC */}
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-fg-muted">
                    Perangkat Infra Belum Terikat MAC ({ipBinding?.candidates?.length || 0})
                  </h3>
                  {ipBinding?.candidates?.length ? (
                    <ul className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                      {ipBinding.candidates.slice(0, 12).map((c) => (
                        <li key={c.mac} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-2/50 px-2.5 py-1.5">
                          <div className="min-w-0">
                            <div className="truncate font-mono text-[11px] text-fg">
                              {c.ip} <span className="text-fg-subtle">·</span> {c.mac}
                            </div>
                            <div className="truncate text-[10px] text-fg-subtle">
                              {c.vendor || "?"} · {c.interface || "-"}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setBindCandidate(c);
                              setBindHostid("");
                              setIpSyncMsg("");
                            }}
                            className="shrink-0 rounded-lg border border-warning/40 bg-warning/10 px-2 py-1 text-[10px] font-semibold text-warning hover:bg-warning/20"
                          >
                            Bind
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-[11px] text-fg-subtle">
                      Semua perangkat infra sudah terikat MAC.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* INVENTARIS IP-MAC (ARP) + FITUR JADIKAN HOST MONITORING */}
          {hostsView && hostsTab === "arp" && <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Network size={20} className="text-accent" />
                  <h2 className="text-base font-semibold text-fg tracking-tight">
                    Inventaris IP–MAC (ARP MikroTik)
                  </h2>
                  <span className="rounded-full bg-accent/10 border border-accent/30 px-2.5 py-0.5 text-xs font-mono font-bold text-accent">
                    {filteredArp.length} / {arpData.length} Perangkat
                  </span>
                  {arpMeta?.refreshing && (
                    <span className="rounded-full bg-warning/10 border border-warning/30 px-2.5 py-0.5 text-[10px] font-mono text-warning">
                      sinkronisasi...
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-fg-muted">
                  Inventaris IP–MAC dari tabel ARP core router (SNMP). Default menampilkan <strong>Infrastruktur</strong> (router/switch/AP); CCTV &amp; Client ada di tab terpisah. Filter Gedung → Lantai untuk mempersempit.
                </p>
              </div>

              <button
                type="button"
                onClick={() => loadArpInventory()}
                disabled={arpLoading}
                className="flex items-center gap-1.5 rounded-xl border border-line-strong bg-surface-3 px-3.5 py-2 text-xs font-medium text-fg transition hover:bg-surface-3 disabled:opacity-50"
              >
                <RefreshCw
                  size={14}
                  className={arpLoading ? "animate-spin text-accent" : ""}
                />
                <span>{arpLoading ? "Memuat..." : "Perbarui"}</span>
              </button>
            </div>

            <div className="mt-5 rounded-2xl border border-line bg-surface-2/50 p-4">
              <TaxonomyFilter
                taxonomy={arpTaxonomy}
                mode={arpMode}
                onModeChange={setArpMode}
                building={arpBuilding}
                onBuildingChange={setArpBuilding}
                floor={arpFloor}
                onFloorChange={setArpFloor}
                search={arpKeyword}
                onSearchChange={setArpKeyword}
              />
            </div>

            {arpError ? (
              <div className="mt-5 rounded-2xl border border-danger/30 bg-danger/10 p-4 text-xs font-medium text-danger">
                {arpError}
              </div>
            ) : arpData.length === 0 ? (
              <p className="mt-5 text-center text-xs text-fg-muted py-6">
                {arpMeta && !arpMeta.ready
                  ? "Sinkronisasi awal tabel ARP dari router sedang berjalan (30–90 detik)..."
                  : "Belum ada entri ARP. Menunggu sinkronisasi berikutnya."}
              </p>
            ) : filteredArp.length === 0 ? (
              <p className="mt-5 text-center text-xs text-fg-muted py-6">
                Tidak ada entri ARP yang sesuai dengan filter saat ini.
              </p>
            ) : (
              <div className="mt-5 overflow-x-auto rounded-2xl border border-line">
                <table className="w-full min-w-[1050px] text-left text-sm">
                  <thead className="bg-surface-2 text-xs uppercase tracking-wider text-fg-muted">
                    <tr>
                      <th className="px-5 py-3.5">No.</th>
                      <th className="px-5 py-3.5">Alamat IP</th>
                      <th className="px-5 py-3.5">Nama / Identitas</th>
                      <th className="px-5 py-3.5">MAC Address</th>
                      <th className="px-5 py-3.5">Vendor</th>
                      <th className="px-5 py-3.5">Segmen / VLAN</th>
                      <th className="px-5 py-3.5">Gedung / Lantai</th>
                      <th className="px-5 py-3.5">Rekomendasi</th>
                      <th className="px-5 py-3.5">Status Zabbix / Aksi</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-line">
                    {pagedArp.map((entry, index) => {
                      const monitored = isIpMonitored(entry.address);

                      return (
                        <tr
                          key={
                            entry.id ||
                            `${entry.address}-${entry.macAddress}-${index}`
                          }
                          className="transition hover:bg-surface-2/50"
                        >
                          <td className="px-5 py-3.5 text-fg-subtle text-xs">
                            {(arpCurrentPage - 1) * ARP_PAGE_SIZE + index + 1}
                          </td>

                          <td className="px-5 py-3.5 font-mono text-xs font-medium text-fg">
                            {entry.address || "-"}
                          </td>

                          <td className="px-5 py-3.5 font-medium text-fg text-xs">
                            {getArpDeviceName(entry)}
                          </td>

                          <td className="px-5 py-3.5 font-mono text-xs text-accent">
                            {entry.macAddress || "-"}
                          </td>

                          <td className="px-5 py-3.5 text-xs text-fg-muted">
                            <span className="line-clamp-1" title={entry.vendor || "-"}>
                              {entry.vendor || "-"}
                            </span>
                          </td>

                          <td className="px-5 py-3.5 text-fg-muted text-xs font-mono">
                            {entry.interface || "-"}
                          </td>

                          <td className="px-5 py-3.5 text-xs">
                            <span className="rounded bg-surface-3 border border-line-strong px-1.5 py-0.5 font-medium text-fg">
                              {monitoredMetaByIp.get(entry.address)?.buildingShort || entry.buildingShort || "Lainnya"}
                            </span>
                            <span className="ml-1 text-[11px] text-fg-muted">
                              {entry.floor || "-"}
                            </span>
                          </td>

                          <td className="px-5 py-3.5">
                            <span className="rounded-md bg-accent/10 border border-accent/30 px-2 py-0.5 text-[11px] text-accent font-medium">
                              {monitoredMetaByIp.get(entry.address)?.type || entry.deviceType || "Perangkat"}
                            </span>
                            <span className="ml-1 text-[10px] text-fg-subtle">
                              {entry.suggestedMethod || ""}
                            </span>
                          </td>

                          <td className="px-5 py-3.5">
                            {monitored ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-success/10 border border-success/30 px-2.5 py-1 text-xs font-medium text-success">
                                <CheckCircle2 size={12} />
                                Terpantau di Zabbix
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenRegisterModal(entry)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand/20 hover:bg-brand/30 border border-accent/40 text-accent text-xs px-3 py-1.5 font-semibold transition shadow-sm hover:scale-105"
                                  title="Daftarkan perangkat ini sebagai host baru di Zabbix"
                                >
                                  <PlusCircle size={14} />
                                  <span>+ Jadikan Host</span>
                                </button>
                                {entry.macAddress && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBindCandidate({
                                        mac: entry.macAddress,
                                        ip: entry.address,
                                        vendor: entry.vendor,
                                        interface: entry.interface,
                                      });
                                      setBindHostid("");
                                      setIpSyncMsg("");
                                    }}
                                    className="inline-flex items-center gap-1 rounded-xl border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs font-semibold text-warning transition hover:bg-warning/20"
                                    title="Ikat MAC perangkat ini ke host yang sudah ada (auto-sync IP)"
                                  >
                                    <RefreshCw size={13} />
                                    <span>Bind</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {filteredArp.length > 0 && (
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs text-fg-muted">
                <span>
                  Menampilkan {(arpCurrentPage - 1) * ARP_PAGE_SIZE + 1}–
                  {Math.min(arpCurrentPage * ARP_PAGE_SIZE, filteredArp.length)} dari{" "}
                  {filteredArp.length} perangkat
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setArpPage((p) => Math.max(1, p - 1))}
                    disabled={arpCurrentPage <= 1}
                    className="rounded-lg border border-line-strong bg-surface-3 px-3 py-1.5 font-medium text-fg transition hover:bg-surface-3 disabled:opacity-40"
                  >
                    Sebelumnya
                  </button>
                  <span className="font-mono text-fg-muted">
                    {arpCurrentPage} / {arpTotalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setArpPage((p) => Math.min(arpTotalPages, p + 1))}
                    disabled={arpCurrentPage >= arpTotalPages}
                    className="rounded-lg border border-line-strong bg-surface-3 px-3 py-1.5 font-medium text-fg transition hover:bg-surface-3 disabled:opacity-40"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-col gap-1 border-t border-line pt-3 text-xs text-fg-subtle sm:flex-row sm:items-center sm:justify-between">
              <span>
                Data ARP disinkronkan berkala dari core router. Status online real-time tetap dipantau lewat ICMP.
              </span>

              <span>
                Terakhir disinkronkan:{" "}
                {arpCheckedAt
                  ? new Date(arpCheckedAt).toLocaleTimeString("id-ID")
                  : "-"}
              </span>
            </div>
          </div>}
        </div>
      </main>

      {/* MODAL / DIALOG: JADIKAN HOST MONITORING DARI TABEL ARP */}
      {registerModalOpen && selectedArpEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="relative max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-sm animate-in fade-in duration-200">
            {/* CLOSE BUTTON */}
            <button
              type="button"
              onClick={() => setRegisterModalOpen(false)}
              className="absolute top-5 right-5 text-fg-muted hover:text-fg p-1 rounded-lg hover:bg-surface-3"
            >
              <X size={20} />
            </button>

            {/* HEADER MODAL */}
            <div className="flex items-center gap-3 border-b border-line pb-4 mb-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/10 border border-accent/30 text-accent">
                <PlusCircle size={22} />
              </div>
              <div>
                <h3 className="text-base font-semibold text-fg tracking-tight">
                  Jadikan Host Monitoring (Zabbix)
                </h3>
                <p className="text-xs text-fg-muted">
                  Daftarkan perangkat terdeteksi di router langsung ke sistem NOC
                </p>
              </div>
            </div>

            {/* ERROR ALERT */}
            {registerErrorMsg && (
              <div className="mb-4 rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
                {registerErrorMsg}
              </div>
            )}

            {/* FORM INPUT */}
            <form onSubmit={handleSubmitRegisterHost} className="space-y-4 text-sm">
              {/* INFO BADGE IP & MAC */}
              <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-surface-2/50 border border-line font-mono text-xs">
                <div>
                  <span className="text-fg-subtle block">Alamat IP (Terdeteksi):</span>
                  <span className="font-bold text-accent text-sm">{formData.ip}</span>
                </div>
                <div>
                  <span className="text-fg-subtle block">MAC Address:</span>
                  <span className="font-bold text-fg">{selectedArpEntry.macAddress || "-"}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-fg-subtle block">Vendor / Rekomendasi:</span>
                  <span className="font-bold text-fg">
                    {selectedArpEntry.vendor || "Tidak dikenal"}
                  </span>
                  <span className="ml-2 rounded bg-accent/10 border border-accent/30 px-1.5 py-0.5 text-[10px] text-accent">
                    {selectedArpEntry.deviceType || "Perangkat"}
                  </span>
                  <span className="ml-1 text-[10px] text-fg-subtle">
                    {selectedArpEntry.suggestedMethod || ""}
                  </span>
                </div>
              </div>

              {/* NAMA PERANGKAT (TAMPILAN) */}
              <div>
                <label className="block text-xs font-semibold text-fg-muted mb-1.5">
                  Nama Perangkat (boleh sama) <span className="text-danger">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Contoh: Access Point AP720-L"
                  className="w-full rounded-xl border border-line-strong bg-surface-2 px-3.5 py-2.5 text-fg outline-none focus:border-accent transition font-sans text-sm"
                />
                <p className="mt-1 text-[11px] text-fg-subtle">
                  Nama tampilan <strong>boleh sama</strong> untuk banyak AP. Pembeda otomatis: SN (host teknis) + lokasi.
                </p>
              </div>

              {/* TECHNICAL HOSTNAME */}
              <div>
                <label className="block text-xs font-semibold text-fg-muted mb-1.5">
                  Host Teknis / Serial Number (SN) — wajib unik
                </label>
                <input
                  type="text"
                  required
                  value={formData.host}
                  onChange={(e) => setFormData({ ...formData, host: e.target.value })}
                  placeholder="Contoh: G1RP7D109495C"
                  className="w-full rounded-xl border border-line-strong bg-surface-2 px-3.5 py-2.5 text-fg outline-none focus:border-accent transition font-mono text-xs"
                />
                <p className="mt-1 text-[11px] text-fg-subtle">
                  Isi SN perangkat (unik). Bila belum tahu, boleh pakai NODE-IP otomatis.
                </p>
              </div>

              {/* GEDUNG / FAKULTAS */}
              <div>
                <label className="block text-xs font-semibold text-fg-muted mb-1.5 flex items-center gap-1.5">
                  <Building size={14} className="text-accent" />
                  <span>Gedung / Fakultas</span>
                </label>
                <select
                  value={formData.building}
                  onChange={(e) => setFormData({ ...formData, building: e.target.value })}
                  className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-fg outline-none focus:border-accent transition text-sm"
                >
                  <option value="" className="bg-surface">
                    — Pilih gedung/fakultas —
                  </option>
                  {FACULTY_BUILDINGS.map((b) => (
                    <option key={b.id} value={b.id} className="bg-surface">
                      {b.label} ({b.short})
                    </option>
                  ))}
                </select>
              </div>

              {/* MAC ADDRESS (untuk auto-sync IP) */}
              <div>
                <label className="block text-xs font-semibold text-fg-muted mb-1.5">
                  MAC Address (untuk auto-sync IP)
                </label>
                <input
                  type="text"
                  value={formData.mac}
                  onChange={(e) => setFormData({ ...formData, mac: e.target.value })}
                  placeholder="Otomatis terisi dari ARP, atau isi manual"
                  className="w-full rounded-xl border border-line-strong bg-surface-2 px-3.5 py-2.5 font-mono text-xs text-fg outline-none focus:border-accent transition"
                />
                <p className="mt-1 text-[11px] text-fg-subtle">
                  Dengan MAC, IP host otomatis mengikuti saat AP ganti IP (DHCP).
                </p>
              </div>

              {/* LOKASI BEBAS (GENERIK UNIVERSITAS) */}
              <div>
                <label className="block text-xs font-semibold text-fg-muted mb-1.5 flex items-center gap-1.5">
                  <Building size={14} className="text-accent" />
                  <span>Lokasi / Ruangan</span>
                </label>
                <input
                  type="text"
                  value={formData.location}
                  onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                  placeholder="Contoh: Gedung B Lt.2 - Lab Jaringan"
                  className="w-full rounded-xl border border-line-strong bg-surface-2 px-3.5 py-2.5 text-fg outline-none focus:border-accent transition font-sans text-sm"
                />
                <p className="mt-1 text-[11px] text-fg-subtle">
                  Bebas diisi sendiri (skala universitas), kosongkan jika belum tahu.
                </p>
              </div>

              {/* TIPE PERANGKAT & METODE MONITORING */}
              <div>
                <label className="block text-xs font-semibold text-fg-muted mb-1.5 flex items-center gap-1.5">
                  <Cpu size={14} className="text-accent" />
                  <span>Tipe Perangkat &amp; Metode Monitoring</span>
                </label>
                <select
                  value={formData.template}
                  onChange={(e) => {
                    const opt = DEVICE_TEMPLATE_OPTIONS.find(
                      (o) => o.template === e.target.value
                    );
                    setFormData({
                      ...formData,
                      template: e.target.value,
                      type: opt ? opt.type : formData.type,
                    });
                  }}
                  className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-fg outline-none focus:border-accent transition text-sm"
                >
                  {DEVICE_TEMPLATE_OPTIONS.map((opt) => (
                    <option key={opt.template} value={opt.template} className="bg-surface">
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-fg-subtle">
                  Managed switch memakai SNMP (port 161). AP/CCTV/unmanaged switch cukup ICMP.
                </p>
              </div>

              {/* ACTION BUTTONS */}
              <div className="sticky bottom-0 z-10 -mx-6 -mb-6 mt-4 flex items-center justify-end gap-3 border-t border-line bg-surface px-6 py-4">
                <button
                  type="button"
                  onClick={() => setRegisterModalOpen(false)}
                  disabled={submittingHost}
                  className="rounded-xl border border-line-strong bg-surface-3 px-4 py-2 text-xs font-semibold text-fg-muted transition hover:bg-surface-3"
                >
                  Batal
                </button>

                <button
                  type="submit"
                  disabled={submittingHost}
                  className="rounded-xl bg-gradient-to-r from-brand to-brand-2 hover:from-brand hover:to-brand-2 px-5 py-2 text-xs font-bold text-white transition shadow-lg shadow-accent/25 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {submittingHost ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Mendaftarkan ke Zabbix...</span>
                    </>
                  ) : (
                    <>
                      <Save size={14} />
                      <span>Simpan & Daftarkan Host</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL BIND MAC KE HOST */}
      {bindCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="relative max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-sm">
            <button
              type="button"
              onClick={() => setBindCandidate(null)}
              className="absolute right-5 top-5 rounded-lg p-1 text-fg-muted hover:bg-surface-3 hover:text-fg"
            >
              <X size={20} />
            </button>

            <div className="mb-4 flex items-center gap-3 border-b border-line pb-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-warning/30 bg-warning/10 text-warning">
                <RefreshCw size={22} />
              </div>
              <div>
                <h3 className="text-base font-semibold text-fg">Bind MAC ke Host</h3>
                <p className="text-xs text-fg-muted">
                  Ikat perangkat ke host agar IP-nya otomatis mengikuti saat berubah.
                </p>
              </div>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-2 rounded-2xl border border-line bg-surface-2/50 p-3 font-mono text-xs">
              <div>
                <span className="block text-fg-subtle">MAC</span>
                <span className="font-bold text-warning">{bindCandidate.mac}</span>
              </div>
              <div>
                <span className="block text-fg-subtle">IP saat ini</span>
                <span className="font-bold text-accent">{bindCandidate.ip}</span>
              </div>
              <div className="col-span-2">
                <span className="block text-fg-subtle">Vendor / Interface</span>
                <span className="text-fg">
                  {bindCandidate.vendor || "?"} · {bindCandidate.interface || "-"}
                </span>
              </div>
            </div>

            <form onSubmit={submitBind} className="space-y-4 text-sm">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-fg-muted">
                  Pilih Host (SN)
                </label>
                <select
                  required
                  value={bindHostid}
                  onChange={(e) => setBindHostid(e.target.value)}
                  className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-fg outline-none focus:border-accent"
                >
                  <option value="">— Pilih host —</option>
                  {[...hosts]
                    .sort((a, b) => {
                      const am = (a.tags || []).some((t) => /^mac$/i.test(t.tag)) ? 1 : 0;
                      const bm = (b.tags || []).some((t) => /^mac$/i.test(t.tag)) ? 1 : 0;
                      return am - bm;
                    })
                    .map((h) => {
                      const hasMac = (h.tags || []).some((t) => /^mac$/i.test(t.tag));
                      return (
                        <option key={h.hostid} value={h.hostid} className="bg-surface">
                          {h.name || h.host} · SN {h.host}
                          {hasMac ? " (sudah ada MAC)" : ""}
                        </option>
                      );
                    })}
                </select>
                <p className="mt-1 text-[11px] text-fg-subtle">
                  Disarankan pilih host yang belum punya MAC.
                </p>
              </div>

              <div className="sticky bottom-0 z-10 -mx-6 -mb-6 mt-4 flex items-center justify-end gap-3 border-t border-line bg-surface px-6 py-4">
                <button
                  type="button"
                  onClick={() => setBindCandidate(null)}
                  disabled={binding}
                  className="rounded-xl border border-line-strong bg-surface-3 px-4 py-2 text-xs font-semibold text-fg-muted hover:bg-surface-3"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={binding || !bindHostid}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-warning to-warning px-5 py-2 text-xs font-bold text-white shadow-lg disabled:opacity-50"
                >
                  {binding ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" /> Menyimpan...
                    </>
                  ) : (
                    <>
                      <Save size={14} /> Bind MAC
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
