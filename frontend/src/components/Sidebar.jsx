import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Tv,
  Server,
  ShieldAlert,
  Network,
  BarChart3,
  Settings,
  ChevronRight,
  Activity,
  UserCircle2,
  X,
  Radio,
} from "lucide-react";
import api from "../services/api";

const menus = [
  { title: "Admin Dashboard", icon: LayoutDashboard, path: "/" },
  { title: "Monitoring Display", icon: Tv, path: "/monitoring", highlight: true },
  { title: "Hosts", icon: Server, path: "/hosts" },
  { title: "Problems", icon: ShieldAlert, path: "/problems" },
  { title: "Topology", icon: Network, path: "/topology" },
  { title: "Analytics", icon: BarChart3, path: "/analytics" },
  { title: "Settings", icon: Settings, path: "/settings" },
];

function NavContent({ onNavigate, user }) {
  const location = useLocation();

  return (
    <>
      <div className="border-b border-line p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-2">
            <Activity size={22} className="text-white" />
          </div>
          <div>
            <h2 className="text-base font-semibold tracking-tight text-fg">
              UWKS NOC
            </h2>
            <p className="text-[11px] text-fg-subtle">Enterprise Monitoring</p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-fg-subtle">
          Navigation
        </p>

        <nav className="space-y-1">
          {menus.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;

            return (
              <Link
                key={item.title}
                to={item.path}
                onClick={onNavigate}
                className={`group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                  isActive
                    ? "bg-accent/10 font-medium text-fg"
                    : "text-fg-muted hover:bg-surface-3 hover:text-fg"
                }`}
              >
                {isActive && (
                  <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-accent" />
                )}

                <Icon
                  size={18}
                  className={
                    isActive
                      ? "text-accent"
                      : item.highlight
                        ? "text-accent"
                        : "text-fg-subtle group-hover:text-fg"
                  }
                />
                <span className="flex-1">{item.title}</span>

                {item.highlight && !isActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                )}
                <ChevronRight
                  size={14}
                  className={`text-fg-subtle transition-transform ${
                    isActive ? "translate-x-0 text-accent" : "group-hover:translate-x-0.5"
                  }`}
                />
              </Link>
            );
          })}
        </nav>

        <div className="mt-6 rounded-xl border border-line bg-canvas/40 p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-fg">Sumber Data</p>
            <span className="flex items-center gap-1.5 rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" />
              AKTIF
            </span>
          </div>

          <div className="mt-3 space-y-2 text-xs text-fg-muted">
            <div className="flex items-center gap-2">
              <Radio size={13} className="text-accent" />
              <span>SNMP core router</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldAlert size={13} className="text-warning" />
              <span>Zabbix triggers</span>
            </div>
            <div className="flex items-center gap-2">
              <Activity size={13} className="text-success" />
              <span>ICMP live check</span>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2.5">
          <UserCircle2 size={32} className="text-accent" />
          <div className="min-w-0">
            <h3 className="truncate text-sm font-medium text-fg">
              {user?.username || "—"}
            </h3>
            <p className="truncate text-[11px] text-fg-subtle">
              Network Administrator
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

export default function Sidebar() {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState(null);
  const location = useLocation();

  useEffect(() => {
    const toggle = () => setOpen((v) => !v);
    window.addEventListener("noc:toggle-sidebar", toggle);
    return () => window.removeEventListener("noc:toggle-sidebar", toggle);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    api
      .get("/auth/me")
      .then((res) => {
        if (res.data?.success) setUser(res.data.user);
      })
      .catch(() => {});
  }, []);

  return (
    <>
      {/* DESKTOP */}
      <aside className="hidden h-full w-64 shrink-0 flex-col border-r border-line bg-surface lg:flex">
        <NavContent user={user} />
      </aside>

      {/* MOBILE OVERLAY */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      {/* MOBILE DRAWER */}
      <aside
        className={`fixed left-0 top-0 z-50 flex h-full w-64 flex-col border-r border-line bg-surface transition-transform duration-300 lg:hidden ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-3 hover:text-fg"
          aria-label="Tutup menu"
        >
          <X size={18} />
        </button>
        <NavContent onNavigate={() => setOpen(false)} user={user} />
      </aside>
    </>
  );
}
