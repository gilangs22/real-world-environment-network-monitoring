import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  Server as ServerIcon,
  ShieldCheck,
  Wifi,
  XCircle,
} from "lucide-react";

import { checkHostOnline } from "../../utils/translateProblem";

const TONE = {
  normal: {
    bar: "bg-success",
    icon: "bg-success/10 text-success",
    pill: "bg-success/10 text-success",
    text: "text-success",
    Icon: CheckCircle2,
    label: "Normal",
  },
  warning: {
    bar: "bg-warning",
    icon: "bg-warning/10 text-warning",
    pill: "bg-warning/10 text-warning",
    text: "text-warning",
    Icon: AlertTriangle,
    label: "Terganggu",
  },
  down: {
    bar: "bg-danger",
    icon: "bg-danger/10 text-danger",
    pill: "bg-danger/10 text-danger",
    text: "text-danger",
    Icon: XCircle,
    label: "Offline",
  },
};

function typeOf(host) {
  const tags = Array.isArray(host?.tags) ? host.tags : [];
  const tag = tags.find((t) => /^(tipe|type)$/i.test(String(t?.tag || "")));
  return String(tag?.value || host?.name || host?.host || "").toLowerCase();
}

function buildServices(hosts, problems, zabbixOnline) {
  const online = (h) => checkHostOnline(h, problems);

  const routers = hosts.filter((h) => {
    const t = typeOf(h);
    return t.includes("router") || t.includes("mikrotik");
  });
  const aps = hosts.filter((h) => {
    const t = typeOf(h);
    return (
      t.includes("access point") ||
      t.includes("wifi") ||
      t.includes("ruijie") ||
      t.includes("rap")
    );
  });
  const servers = hosts.filter((h) => {
    const t = typeOf(h);
    return t.includes("server") || t.includes("zabbix") || t.includes("linux");
  });

  const routerOnline = routers.filter(online).length;
  const apOnline = aps.filter(online).length;
  const serverOnline = servers.filter(online).length;

  const internet = (() => {
    if (!zabbixOnline) return { status: "down", detail: "Monitoring terputus" };
    if (routers.length === 0) return { status: "normal", detail: "Gateway terhubung" };
    if (routerOnline === routers.length)
      return { status: "normal", detail: `${routerOnline}/${routers.length} router aktif` };
    if (routerOnline > 0)
      return { status: "warning", detail: `${routerOnline}/${routers.length} router aktif` };
    return { status: "down", detail: "Router tidak merespons" };
  })();

  const wifi = (() => {
    if (aps.length === 0) return { status: "warning", detail: "Belum ada AP terdaftar" };
    if (apOnline === aps.length)
      return { status: "normal", detail: `${apOnline}/${aps.length} AP aktif` };
    if (apOnline > 0)
      return { status: "warning", detail: `${apOnline}/${aps.length} AP aktif` };
    return { status: "down", detail: "Semua AP offline" };
  })();

  const server = (() => {
    if (!zabbixOnline) return { status: "down", detail: "Backend tidak terhubung" };
    if (servers.length === 0) return { status: "normal", detail: "Sistem monitoring aktif" };
    if (serverOnline === servers.length)
      return { status: "normal", detail: `${serverOnline}/${servers.length} server aktif` };
    if (serverOnline > 0)
      return { status: "warning", detail: `${serverOnline}/${servers.length} server aktif` };
    return { status: "down", detail: "Server tidak merespons" };
  })();

  return [
    { key: "internet", name: "Internet Kampus", icon: Globe, ...internet },
    { key: "wifi", name: "WiFi Kampus", icon: Wifi, ...wifi },
    { key: "server", name: "Server Layanan", icon: ServerIcon, ...server },
  ];
}

export default function ServiceStatus({ hosts = [], problems = [], zabbixOnline = false }) {
  const services = buildServices(hosts, problems, zabbixOnline);

  return (
    <div className="shrink-0 rounded-2xl border border-line bg-gradient-to-b from-surface to-surface-2/40 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck size={15} className="text-accent" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-muted">
            Layanan Utama
          </h2>
        </div>
        <span className="text-[9px] font-medium uppercase tracking-[0.14em] text-fg-subtle">
          Ringkasan
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {services.map(({ key, name, icon: Icon, status, detail }) => {
          const tone = TONE[status] || TONE.warning;
          const StatusIcon = tone.Icon;
          return (
            <div
              key={key}
              className="relative overflow-hidden rounded-lg border border-line bg-gradient-to-b from-surface to-surface-2/40 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
            >
              <span className={`absolute inset-y-0 left-0 w-[3px] ${tone.bar}`} />
              <div className="flex items-center justify-between gap-2">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-md ${tone.icon}`}
                >
                  <Icon size={15} />
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${tone.pill}`}
                >
                  <StatusIcon size={11} />
                  {tone.label}
                </span>
              </div>
              <p className="mt-2 text-[12px] font-medium leading-tight text-fg">{name}</p>
              <p className={`mt-0.5 text-[10px] font-medium ${tone.text}`}>{detail}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
