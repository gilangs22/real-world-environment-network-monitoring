import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import HostTable from "../components/HostTable";
import ProblemTable from "../components/ProblemTable";
import NetworkTopology from "../components/NetworkTopology";
import PerformanceChart from "../components/PerformanceChart";
import SettingsPanel from "../components/SettingsPanel";
import { useAppSettings } from "../settings/useAppSettings";
import api from "../services/api";

const titles = {
  hosts: "Hosts",
  problems: "Problems",
  topology: "Topology",
  analytics: "Analytics",
  settings: "Settings",
};

export default function SectionPage({ section }) {
  const { monitorMs } = useAppSettings();
  const [hosts, setHosts] = useState([]);
  const [problems, setProblems] = useState([]);
  const [problemsAvailable, setProblemsAvailable] = useState(false);
  const [arpData, setArpData] = useState([]);
  const [performanceData, setPerformanceData] = useState([]);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [performanceNotice, setPerformanceNotice] = useState("");
  const navigate = useNavigate();

  const refresh = useCallback(async () => {
    setLoadError("");
    try {
      if (section === "analytics") {
        const hostRes = await api.get("/hosts");
        const hostList = Array.isArray(hostRes.data?.data) ? hostRes.data.data : Array.isArray(hostRes.data) ? hostRes.data : [];
        setHosts(hostList);
        const candidates = hostList.filter(host => host.hostid && !String(host.interfaces?.[0]?.ip || "").startsWith("127."));
        const samples = await Promise.all(candidates.map(async host => {
          try {
            const response = await api.get(`/hosts/${host.hostid}/performance`);
            return { host, metrics: response.data?.data };
          } catch {
            return null;
          }
        }));
        const sample = samples.find(item => item && (item.metrics?.cpu?.value != null || item.metrics?.networkIn?.value != null || item.metrics?.networkOut?.value != null));
        if (sample) {
          const cpu = Number(sample.metrics.cpu?.value);
          const inBps = Number(sample.metrics.networkIn?.value);
          const outBps = Number(sample.metrics.networkOut?.value);
          const point = {
            time: new Date().toLocaleTimeString("id-ID"),
            cpu: Number.isFinite(cpu) ? cpu : null,
            traffic: Number.isFinite(inBps + outBps) ? Number(((inBps + outBps) / 1_000_000).toFixed(3)) : null,
          };
          setPerformanceData(previous => [...previous.slice(-59), point]);
          setPerformanceNotice(`Sumber: ${sample.host.name || sample.host.host}`);
        } else {
          setPerformanceNotice("Zabbix belum mengembalikan item CPU atau bandwidth untuk host yang dipantau.");
        }
      } else {
        const [hostResult, problemResult] = await Promise.allSettled([
          api.get("/hosts"), api.get("/problems"),
        ]);
        if (hostResult.status === "fulfilled") {
          const payload = hostResult.value.data;
          setHosts(Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : []);
        } else {
          setLoadError("Data host gagal dimuat dari Zabbix.");
        }
        if (problemResult.status === "fulfilled") {
          const payload = problemResult.value.data;
          setProblems(Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : []);
          setProblemsAvailable(true);
        } else if (section === "problems" || section === "topology") {
          setProblemsAvailable(false);
          setLoadError("Data masalah gagal dimuat dari Zabbix.");
        }

        if (section === "topology") {
          try {
            const arpRes = await api.get("/arp");
            setArpData(Array.isArray(arpRes.data?.data) ? arpRes.data.data : []);
          } catch (error) {
            console.error("Gagal memuat ARP untuk topologi:", error);
            setArpData([]);
          }
        }
      }
      setLastUpdated(new Date());
    } catch (error) {
      if (error.response?.status === 401) navigate("/login");
      setLoadError(error.response?.data?.message || "Gagal mengambil data dari backend/Zabbix.");
      console.error("Gagal memuat data monitoring:", error);
    }
  }, [section, navigate]);

  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, monitorMs);
    return () => clearInterval(timer);
  }, [refresh, monitorMs]);

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas text-fg font-sans">
      <Sidebar />
      <main className="h-full flex-1 overflow-x-hidden overflow-y-auto">
        <Navbar />
        <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
          <header className="border-b border-line pb-5">
            <h1 className="text-2xl font-semibold tracking-tight">{titles[section]}</h1>
            <p className="mt-1 text-sm text-fg-muted">Pemantauan jaringan universitas (Zabbix & SNMP)</p>
            <p className="mt-2 flex items-center gap-2 text-xs text-fg-subtle">
              <span className="h-2 w-2 rounded-full bg-success animate-pulse" />
              Pembaruan berkala setiap 5 detik{lastUpdated ? ` · terakhir ${lastUpdated.toLocaleTimeString("id-ID")}` : " · mengambil data..."}
            </p>
          </header>
          {loadError && <div role="alert" className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{loadError}</div>}
          {section === "hosts" && <div className="rounded-2xl border border-line bg-surface p-6"><HostTable hosts={hosts} problems={problems} onRefresh={refresh} /></div>}
          {section === "problems" && (problemsAvailable
            ? <ProblemTable problems={problems} onRefresh={refresh} />
            : <div className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-fg-muted">{loadError || "Sedang mengambil daftar masalah dari Zabbix..."}</div>)}
          {section === "topology" && <NetworkTopology hosts={hosts} problems={problems} arpData={arpData} />}
          {section === "analytics" && <div className="space-y-3"><p className="text-xs text-fg-muted">{performanceNotice || "Mengambil item performa terbaru dari Zabbix..."}</p><PerformanceChart data={performanceData} /></div>}
          {section === "settings" && <SettingsPanel />}
        </div>
      </main>
    </div>
  );
}
