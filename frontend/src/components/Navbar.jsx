import { Link, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  Search,
  UserCircle2,
  CalendarDays,
  Clock3,
  Tv,
  LogOut,
  Menu,
} from "lucide-react";

import api from "../services/api";
import ThemeToggle from "./ThemeToggle";

export default function Navbar() {
  const navigate = useNavigate();
  const [time, setTime] = useState(new Date());
  const [user, setUser] = useState(null);
  const [term, setTerm] = useState("");

  useEffect(() => {
    const interval = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    api
      .get("/auth/me")
      .then((res) => {
        if (res.data?.success) setUser(res.data.user);
      })
      .catch(() => {});
  }, []);

  const currentDate = time.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const currentTime = time.toLocaleTimeString("id-ID");

  async function logout() {
    try {
      await api.post("/auth/logout");
    } catch (error) {
      console.error("Logout error:", error);
    }
    navigate("/login", { replace: true });
  }

  function submitSearch(e) {
    e.preventDefault();
    const q = term.trim();
    navigate(q ? `/hosts?q=${encodeURIComponent(q)}` : "/hosts");
  }

  function toggleSidebar() {
    window.dispatchEvent(new CustomEvent("noc:toggle-sidebar"));
  }

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-md">
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* LEFT */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={toggleSidebar}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-fg-muted transition hover:border-line-strong hover:text-fg lg:hidden"
            aria-label="Buka menu navigasi"
          >
            <Menu size={18} />
          </button>

          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-accent">
              UWKS NOC
            </p>
            <h1 className="truncate text-base font-semibold tracking-tight text-fg sm:text-lg">
              Network Operations Center
            </h1>
            <div className="mt-0.5 hidden items-center gap-3 text-xs text-fg-subtle sm:flex">
              <span className="flex items-center gap-1.5">
                <CalendarDays size={12} />
                {currentDate}
              </span>
              <span className="flex items-center gap-1.5 tabular">
                <Clock3 size={12} />
                {currentTime}
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT */}
        <div className="flex items-center gap-2">
          <form
            onSubmit={submitSearch}
            className="hidden items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 transition focus-within:border-accent/60 lg:flex"
          >
            <Search size={15} className="text-fg-subtle" />
            <input
              type="text"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Cari host / IP..."
              className="w-44 bg-transparent text-sm text-fg outline-none placeholder:text-fg-subtle xl:w-56"
            />
          </form>

          <Link
            to="/monitoring"
            className="hidden items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-fg-muted transition hover:border-line-strong hover:text-fg md:flex"
            title="Buka tampilan TV"
          >
            <Tv size={16} />
            <span>TV Mode</span>
          </Link>

          <ThemeToggle />

          <div className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2 py-1.5">
            <UserCircle2 size={26} className="text-accent" />
            <div className="hidden pr-1 min-w-0 md:block">
              <p className="truncate text-sm font-medium leading-tight text-fg">
                {user?.username || "—"}
              </p>
              <p className="truncate text-[11px] leading-tight text-fg-subtle">
                Network Administrator
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={logout}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-fg-muted transition hover:border-danger/40 hover:bg-danger/10 hover:text-danger"
            title="Keluar"
            aria-label="Keluar"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </header>
  );
}
