import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Activity, LockKeyhole, ShieldCheck, Wifi } from "lucide-react";
import api from "../services/api";
import ThemeToggle from "../components/ThemeToggle";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  if (loggedIn) return <Navigate to="/" replace />;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post("/auth/login", { username, password });
      setLoggedIn(true);
      navigate(location.state?.from || "/", { replace: true });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Tidak dapat terhubung ke server login.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-canvas p-5">
      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle />
      </div>

      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/2 h-80 w-[42rem] -translate-x-1/2 rounded-full bg-accent/10 blur-3xl" />
      </div>

      <div className="relative grid w-full max-w-4xl overflow-hidden rounded-2xl border border-line bg-surface shadow-xl md:grid-cols-2">
        {/* BRAND PANEL */}
        <div className="relative hidden flex-col justify-between bg-gradient-to-br from-brand to-brand-2 p-8 text-white md:flex">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15">
                <Activity size={22} />
              </div>
              <div>
                <p className="text-sm font-semibold tracking-wide">UWKS NOC</p>
                <p className="text-xs text-white/70">Enterprise Monitoring</p>
              </div>
            </div>

            <h2 className="mt-10 text-2xl font-semibold leading-snug">
              Pantau infrastruktur jaringan kampus dalam satu layar.
            </h2>
            <p className="mt-2 text-sm text-white/75">
              Zabbix, SNMP, dan inventaris ARP MikroTik — real-time.
            </p>
          </div>

          <ul className="space-y-3 text-sm text-white/85">
            <li className="flex items-center gap-2.5">
              <Wifi size={16} className="text-white/70" />
              Status perangkat & access point
            </li>
            <li className="flex items-center gap-2.5">
              <ShieldCheck size={16} className="text-white/70" />
              Trigger & gangguan aktif
            </li>
            <li className="flex items-center gap-2.5">
              <Activity size={16} className="text-white/70" />
              Tampilan TV untuk ruang NOC
            </li>
          </ul>
        </div>

        {/* FORM */}
        <form onSubmit={submit} className="p-7 sm:p-9">
          <div className="mb-7">
            <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent md:hidden">
              <Activity size={20} />
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-fg">
              Masuk ke dashboard
            </h1>
            <p className="mt-1 text-sm text-fg-muted">
              Gunakan akun administrator NOC.
            </p>
          </div>

          {error && (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger"
            >
              {error}
            </p>
          )}

          <label className="mb-4 block text-sm font-medium text-fg">
            Username
            <input
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-fg outline-none transition placeholder:text-fg-subtle focus:border-accent"
            />
          </label>

          <label className="mb-6 block text-sm font-medium text-fg">
            Password
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-fg outline-none transition placeholder:text-fg-subtle focus:border-accent"
            />
          </label>

          <button
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-2 disabled:opacity-50"
          >
            <LockKeyhole size={16} />
            {busy ? "Memverifikasi..." : "Login"}
          </button>

          <p className="mt-5 text-center text-xs text-fg-subtle">
            Akses terbatas untuk operator NOC.
          </p>
        </form>
      </div>
    </main>
  );
}
