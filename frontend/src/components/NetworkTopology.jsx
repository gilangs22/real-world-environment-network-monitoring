import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  Globe,
  Network,
  Pause,
  Play,
  Router as RouterIcon,
  SearchX,
  Wifi,
} from "lucide-react";

import { FACULTY_BUILDINGS } from "../utils/buildings";
import {
  checkHostOnline,
  detectHostLocation,
  detectHostFloor,
  getBaseDeviceName,
  getHostLocation,
} from "../utils/translateProblem";
import {
  getSerial,
  isAccessPoint,
  isRouter,
  isSwitch,
} from "../utils/deviceType";

const ROTATE_MS = 15000;

const STATUS = {
  online: {
    label: "Online",
    dot: "bg-success",
    text: "text-success",
    ring: "border-success/30",
  },
  warning: {
    label: "Warning",
    dot: "bg-warning",
    text: "text-warning",
    ring: "border-warning/30",
  },
  offline: {
    label: "Offline",
    dot: "bg-danger",
    text: "text-danger",
    ring: "border-danger/30",
  },
  unknown: {
    label: "Belum terdaftar",
    dot: "bg-fg-subtle",
    text: "text-fg-subtle",
    ring: "border-line",
  },
};

function hostStatus(host, problems = []) {
  if (!host) return "offline";
  if (!checkHostOnline(host, problems)) return "offline";

  const hostName = String(host.name || host.host || "").toLowerCase();
  const hasProblem = problems.some(
    (p) =>
      String(p.hostid) === String(host.hostid) ||
      String(p.host || "").toLowerCase() === hostName,
  );
  return hasProblem ? "warning" : "online";
}

function StatusPill({ status }) {
  const s = STATUS[status] || STATUS.unknown;
  return (
    <span className={`inline-flex items-center gap-1.5 text-[10px] font-medium ${s.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

function Connector({ active = true }) {
  return (
    <div className="relative h-7 w-px bg-line-strong">
      <span
        className={`absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${
          active ? "bg-accent" : "bg-fg-subtle"
        }`}
      />
    </div>
  );
}

function NodeCard({
  icon: Icon,
  title,
  subtitle,
  meta,
  status = "online",
  to,
  placeholder = false,
  size = "normal",
}) {
  const s = STATUS[status] || STATUS.unknown;
  const width = size === "lg" ? "w-64" : size === "sm" ? "w-40" : "w-48";

  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent">
          <Icon size={16} />
        </div>
        <StatusPill status={status} />
      </div>

      <p className="mt-2 truncate text-left text-xs font-semibold text-fg" title={title}>
        {title}
      </p>
      {subtitle && (
        <p className="truncate text-left text-[10px] text-fg-subtle" title={subtitle}>
          {subtitle}
        </p>
      )}
      {meta && (
        <p className="mt-1.5 truncate rounded border border-line bg-surface-2 px-1.5 py-0.5 text-left font-mono text-[10px] text-fg-muted tabular">
          {meta}
        </p>
      )}
    </>
  );

  const base = `relative block ${width} rounded-xl border bg-surface p-2.5 transition ${
    placeholder
      ? "border-dashed border-line bg-surface-2/40"
      : `${s.ring} hover:border-line-strong`
  }`;

  if (to) {
    return (
      <Link to={to} className={`${base} hover:-translate-y-0.5 hover:shadow-sm`} title={`Buka detail ${title}`}>
        {body}
      </Link>
    );
  }
  return <div className={base}>{body}</div>;
}

export default function NetworkTopology({
  hosts = [],
  problems = [],
  arpData = [],
}) {
  const list = useMemo(() => (Array.isArray(hosts) ? hosts : []), [hosts]);
  const problemList = useMemo(
    () => (Array.isArray(problems) ? problems : []),
    [problems],
  );
  const arpList = useMemo(() => (Array.isArray(arpData) ? arpData : []), [arpData]);

  const [selected, setSelected] = useState("ft");
  const [rotate, setRotate] = useState(true);

  // Kelompokkan perangkat infra per gedung/fakultas.
  const grouped = useMemo(() => {
    const map = new Map();
    for (const b of FACULTY_BUILDINGS) {
      map.set(b.id, { switches: [], aps: [], others: [] });
    }

    for (const h of list) {
      const id = h.buildingId;
      if (!id || !map.has(id)) continue;
      if (isRouter(h)) continue; // router core ditampilkan terpisah

      if (isSwitch(h)) map.get(id).switches.push(h);
      else if (isAccessPoint(h)) map.get(id).aps.push(h);
      else map.get(id).others.push(h);
    }
    return map;
  }, [list]);

  const coreRouter = useMemo(
    () =>
      list.find((h) => isRouter(h)) ||
      list.find((h) => /mikrotik/i.test(String(h.name || h.host || ""))) ||
      null,
    [list],
  );

  // Gedung yang berisi perangkat (untuk rotasi).
  const activeIds = useMemo(
    () =>
      FACULTY_BUILDINGS.filter((b) => {
        const g = grouped.get(b.id);
        return g && (g.aps.length > 0 || g.switches.length > 0);
      }).map((b) => b.id),
    [grouped],
  );

  useEffect(() => {
    if (!rotate || activeIds.length < 2) return undefined;
    const timer = setInterval(() => {
      if (document.hidden) return;
      setSelected((cur) => {
        const idx = activeIds.indexOf(cur);
        return activeIds[(idx + 1) % activeIds.length];
      });
    }, ROTATE_MS);
    return () => clearInterval(timer);
  }, [rotate, activeIds]);

  const current = grouped.get(selected) || { switches: [], aps: [], others: [] };
  const building = FACULTY_BUILDINGS.find((b) => b.id === selected) || FACULTY_BUILDINGS[0];
  const currentArp = arpList.filter((a) => a.buildingId === selected);

  const apOnline = current.aps.filter((h) => hostStatus(h, problemList) === "online").length;
  const apWarning = current.aps.filter((h) => hostStatus(h, problemList) === "warning").length;
  const apOffline = current.aps.length - apOnline - apWarning;
  const routerStatus = hostStatus(coreRouter, problemList);

  return (
    <div className="rounded-2xl border border-line bg-surface shadow-sm">
      {/* HEADER */}
      <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Network size={18} className="text-accent" />
            <h2 className="text-base font-semibold tracking-tight text-fg">
              Topologi Jaringan per Fakultas
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-fg-muted">
            Alur Router Core → Switch Gedung → Access Point, dikelompokkan per fakultas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2.5 py-1 text-[10px] font-medium text-success sm:flex">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" />
            REALTIME
          </span>
          <button
            type="button"
            onClick={() => setRotate((v) => !v)}
            className="flex items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs font-medium text-fg-muted transition hover:text-fg"
          >
            {rotate ? <Pause size={13} /> : <Play size={13} />}
            {rotate ? "Jeda rotasi" : "Mulai rotasi"}
          </button>
        </div>
      </div>

      {/* TAB FAKULTAS */}
      <div className="border-b border-line px-3 py-2.5">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {FACULTY_BUILDINGS.map((b) => {
            const active = selected === b.id;
            const g = grouped.get(b.id);
            const count = g ? g.aps.length + g.switches.length : 0;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelected(b.id)}
                aria-pressed={active}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-accent/10 text-accent"
                    : "text-fg-muted hover:bg-surface-3 hover:text-fg"
                }`}
                title={b.label}
              >
                {b.short}
                <span
                  className={`rounded px-1 py-0.5 text-[9px] tabular ${
                    active ? "bg-accent/15" : "bg-surface-3 text-fg-subtle"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* DIAGRAM */}
      <div className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-fg">{building.label}</p>
            <p className="text-xs text-fg-muted">
              {current.aps.length} AP · {current.switches.length} switch
              {currentArp.length > 0 ? ` · ${currentArp.length} klien ARP` : ""}
            </p>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-fg-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-success" /> {apOnline} online
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-warning" /> {apWarning} warning
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-danger" /> {apOffline} offline
            </span>
          </div>
        </div>

        <div className="flex flex-col items-center">
          {/* INTERNET */}
          <NodeCard
            icon={Globe}
            title="Internet Gateway"
            subtitle="Uplink ISP UWKS"
            meta="Public WAN"
            status="online"
            size="sm"
          />

          <Connector active={routerStatus !== "offline"} />

          {/* CORE ROUTER */}
          <NodeCard
            icon={RouterIcon}
            title={
              coreRouter
                ? coreRouter.name || coreRouter.host
                : "MikroTik Core Router"
            }
            subtitle={coreRouter ? getHostLocation(coreRouter) : "Ruang Server TIK"}
            meta={
              coreRouter?.interfaces?.find((i) => i.ip && i.ip !== "127.0.0.1")?.ip ||
              "192.168.16.1"
            }
            status={routerStatus}
            to={coreRouter ? `/hosts/${coreRouter.hostid}` : undefined}
            size="lg"
          />

          <Connector active={routerStatus === "online"} />

          {/* SWITCH GEDUNG */}
          <div className="flex flex-wrap items-stretch justify-center gap-3">
            {current.switches.length > 0 ? (
              current.switches.map((sw) => {
                const meta = detectHostFloor(sw);
                const status = hostStatus(sw, problemList);
                return (
                  <NodeCard
                    key={sw.hostid}
                    icon={Network}
                    title={sw.name || sw.host}
                    subtitle={meta.location}
                    meta={getSerial(sw) || sw.interfaces?.[0]?.ip || "-"}
                    status={status}
                    to={`/hosts/${sw.hostid}`}
                  />
                );
              })
            ) : (
              <NodeCard
                icon={Network}
                title={`Switch ${building.short}`}
                subtitle={`Belum terdaftar di Zabbix`}
                meta="tambahkan host bertipe Switch"
                status="unknown"
                placeholder
              />
            )}
          </div>

          <Connector active={current.aps.length > 0} />

          {/* ACCESS POINT */}
          {current.aps.length > 0 ? (
            <div className="w-full">
              <div className="mx-auto h-px w-full max-w-5xl bg-line-strong" />
              <div className="mt-0 grid grid-cols-2 gap-3 pt-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {[...current.aps]
                  .sort((a, b) =>
                    getHostLocation(a).localeCompare(getHostLocation(b)),
                  )
                  .map((ap) => {
                    const meta = detectHostLocation(ap);
                    const status = hostStatus(ap, problemList);
                    return (
                      <div key={ap.hostid} className="flex flex-col items-center">
                        <NodeCard
                          icon={Wifi}
                          title={meta.location || ap.name || ap.host}
                          subtitle={getBaseDeviceName(ap)}
                          meta={getSerial(ap) || ap.interfaces?.[0]?.ip || "-"}
                          status={status}
                          to={`/hosts/${ap.hostid}`}
                          size="sm"
                        />
                      </div>
                    );
                  })}
              </div>
            </div>
          ) : (
            <div className="flex w-full max-w-md flex-col items-center gap-2 rounded-xl border border-dashed border-line bg-surface-2/40 p-6 text-center">
              <SearchX size={20} className="text-fg-subtle" />
              <p className="text-sm font-medium text-fg">
                Belum ada AP terdaftar di {building.short}
              </p>
              <p className="text-xs text-fg-muted">
                Perangkat yang sudah dijadikan host di Zabbix akan muncul di sini
                secara otomatis.
              </p>
            </div>
          )}

          {/* RINGKASAN KLIEN */}
          {current.aps.length > 0 && (
            <div className="mt-5 flex items-center gap-2 rounded-full border border-line bg-surface-2 px-3 py-1 text-[11px] text-fg-muted">
              <Activity size={12} className="text-accent" />
              {currentArp.length > 0
                ? `${currentArp.length} perangkat klien terdeteksi via ARP di ${building.short}`
                : `Belum ada klien ARP terdeteksi di ${building.short}`}
            </div>
          )}
        </div>

        {/* LEGENDA */}
        <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-line pt-4 text-[11px] text-fg-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-success" /> Online
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-warning" /> Ada gangguan
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-danger" /> Offline
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full border border-dashed border-fg-subtle" />{" "}
            Belum terdaftar
          </span>
          <span className="ml-auto text-fg-subtle">
            Rotasi otomatis tiap {ROTATE_MS / 1000} detik
          </span>
        </div>
      </div>
    </div>
  );
}
