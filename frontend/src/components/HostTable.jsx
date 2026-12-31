import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../services/api";
import { useAppSettings } from "../settings/useAppSettings";
import { detectHostFloor, checkHostOnline, getBaseDeviceName } from "../utils/translateProblem";
import { FACULTY_BUILDINGS, findBuilding } from "../utils/buildings";

import {
  Search,
  Server,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Wifi,
  Network,
  ExternalLink,
  Trash2,
  AlertTriangle,
  X,
  Pencil,
  Save,
} from "lucide-react";

export default function HostTable({
  hosts: propHosts,
  problems: propProblems,
  onRefresh,
}) {
  const { monitorMs } = useAppSettings();
  const [internalHosts, setInternalHosts] = useState([]);
  const [internalProblems, setInternalProblems] = useState([]);
  const [loading, setLoading] = useState(!propHosts);
  const [searchParams] = useSearchParams();
  const [keyword, setKeyword] = useState(searchParams.get("q") || "");

  // State untuk modal konfirmasi hapus perangkat
  const [hostToDelete, setHostToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteFeedback, setDeleteFeedback] = useState("");

  // State untuk modal edit host
  const [hostToEdit, setHostToEdit] = useState(null);
  const [editForm, setEditForm] = useState({ name: "", host: "", location: "", type: "", building: "", mac: "" });
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editFeedback, setEditFeedback] = useState("");

  useEffect(() => {
    setKeyword(searchParams.get("q") || "");
  }, [searchParams]);

  const hosts = propHosts !== undefined ? propHosts : internalHosts;
  const problems = propProblems !== undefined ? propProblems : internalProblems;

  async function loadHosts() {
    try {
      setLoading(true);
      const response = await api.get("/hosts");
      const hostList = response.data?.success
        ? response.data.data
        : Array.isArray(response.data)
        ? response.data
        : [];
      setInternalHosts(hostList);

      const problemsResponse = await api.get("/problems");
      const probList = problemsResponse.data?.success
        ? problemsResponse.data.data
        : Array.isArray(problemsResponse.data)
        ? problemsResponse.data
        : [];
      setInternalProblems(probList);

      if (onRefresh) onRefresh();
    } catch (err) {
      console.error("Gagal memuat data host:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (propHosts === undefined) {
      loadHosts();
      const interval = setInterval(() => {
        if (!document.hidden) loadHosts();
      }, monitorMs);
      return () => clearInterval(interval);
    }
  }, [propHosts, monitorMs]);

  async function handleConfirmDelete() {
    if (!hostToDelete) return;
    try {
      setDeleting(true);
      const res = await api.delete(`/hosts/${hostToDelete.hostid}`);
      if (res.data?.success) {
        setDeleteFeedback(
          `🗑️ Perangkat "${hostToDelete.name || hostToDelete.host}" berhasil dihapus dari pemantauan Zabbix!`
        );
        setHostToDelete(null);

        if (onRefresh) {
          await onRefresh();
        } else {
          await loadHosts();
        }

        setTimeout(() => setDeleteFeedback(""), 6000);
      }
    } catch (err) {
      alert(
        "Gagal menghapus perangkat: " +
          (err.response?.data?.message || err.message)
      );
    } finally {
      setDeleting(false);
    }
  }

  const filtered = (Array.isArray(hosts) ? hosts : []).filter((host) => {
    const term = keyword.toLowerCase();
    const name = (host.name || host.host || "").toLowerCase();
    const ip = (host.interfaces?.[0]?.ip || "").toLowerCase();
    const floorInfo = detectHostFloor(host);
    const floorStr = `${floorInfo.floorName} ${floorInfo.zoneName}`.toLowerCase();
    return name.includes(term) || ip.includes(term) || floorStr.includes(term);
  });

  const getDeviceIcon = (type) => {
    const t = String(type || "").toLowerCase();
    if (t.includes("access point") || t.includes("wifi") || t === "ap") return Wifi;
    if (t.includes("router") || t.includes("mikrotik")) return Network;
    if (t.includes("switch")) return Network;
    return Server;
  };

  const getMonitoringMethod = (host) => {
    const templates = (host.parentTemplates || []).map((t) =>
      String(t.host || t.name || "").toLowerCase()
    );
    if (templates.some((t) => t.includes("snmp"))) return "SNMP";
    if (templates.some((t) => t.includes("agent"))) return "Zabbix Agent";
    if (templates.some((t) => t.includes("icmp"))) return "ICMP Ping";
    const ifaces = Array.isArray(host.interfaces) ? host.interfaces : [];
    if (ifaces.some((i) => String(i.type) === "2")) return "SNMP";
    return "ICMP Ping";
  };

  const openEditModal = (host) => {
    const meta = detectHostFloor(host);
    setHostToEdit(host);
    const buildingTag = (host.tags || []).find((t) =>
      /^(gedung|building|fakultas)$/i.test(String(t?.tag || ""))
    );
    const building = findBuilding(buildingTag?.value)?.id || "";
    const macTag = (host.tags || []).find((t) => /^mac$/i.test(String(t?.tag || "")));
    setEditForm({
      name: getBaseDeviceName(host),
      host: host.host || "",
      location: meta.location || host.inventory?.location || "",
      type: meta.type || "Access Point",
      building,
      mac: macTag?.value || "",
    });
    setEditError("");
    setHostToDelete(null);
  };

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (!hostToEdit) return;
    setSavingEdit(true);
    setEditError("");
    try {
      const res = await api.put(`/hosts/${hostToEdit.hostid}`, {
        name: editForm.name.trim(),
        host: editForm.host.trim(),
        location: editForm.location.trim(),
        type: editForm.type,
        building: editForm.building,
        mac: editForm.mac,
      });
      if (!res.data?.success) {
        throw new Error(res.data?.message || "Gagal memperbarui host.");
      }
      setEditFeedback(
        `Host "${editForm.name}" berhasil diperbarui.`
      );
      setHostToEdit(null);
      if (onRefresh) await onRefresh();
      else await loadHosts();
      setTimeout(() => setEditFeedback(""), 6000);
    } catch (err) {
      setEditError(err.response?.data?.message || err.message || "Gagal memperbarui host.");
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div>
      {/* NOTIFIKASI SUKSES HAPUS */}
      {deleteFeedback && (
        <div className="mb-4 rounded-2xl border border-danger/40 bg-danger/15 p-3.5 text-xs text-danger flex items-center justify-between shadow-lg">
          <div className="flex items-center gap-2">
            <Trash2 size={16} className="text-danger" />
            <span className="font-semibold">{deleteFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setDeleteFeedback("")}
            className="text-danger hover:text-fg"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* NOTIFIKASI SUKSES EDIT */}
      {editFeedback && (
        <div className="mb-4 flex items-center justify-between rounded-2xl border border-success/40 bg-success/15 p-3.5 text-xs text-success shadow-lg">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-success" />
            <span className="font-semibold">{editFeedback}</span>
          </div>
          <button type="button" onClick={() => setEditFeedback("")} className="text-success hover:text-fg">
            <X size={16} />
          </button>
        </div>
      )}

      {/* HEADER */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Server size={20} className="text-accent" />
            <h2 className="text-base font-semibold text-fg tracking-tight">
              Daftar Perangkat Jaringan Terpantau
            </h2>
            <span className="rounded-full bg-accent/10 border border-accent/30 px-2.5 py-0.5 text-xs font-mono font-bold text-accent">
              {filtered.length} Host Terpantau
            </span>
          </div>
          <p className="text-xs text-fg-muted mt-1">
            Pemantauan perangkat terdaftar via Zabbix Server & core router (SNMP)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-3.5 py-2">
            <Search size={16} className="text-fg-subtle" />
            <input
              type="text"
              placeholder="Cari host, IP, atau lantai..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              className="bg-transparent text-sm text-fg outline-none placeholder:text-fg-subtle w-48 sm:w-64 font-sans"
            />
          </div>

          <button
            type="button"
            onClick={loadHosts}
            title="Perbarui Host"
            className="rounded-xl border border-brand-2/40 bg-brand-2/10 p-2.5 text-brand-2 transition hover:bg-brand-2/20 shadow-sm"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* TABLE */}
      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-2 text-xs uppercase tracking-wider text-fg-muted">
            <tr>
              <th className="min-w-[320px] px-6 py-3.5">Perangkat &amp; Lokasi</th>
              <th className="px-6 py-3.5">Alamat IP & Port</th>
              <th className="px-6 py-3.5">Status</th>
              <th className="px-6 py-3.5">Ketersediaan</th>
              <th className="px-6 py-3.5">Tipe Pemantauan</th>
              <th className="px-6 py-3.5 text-right">Aksi</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-line">
            {loading && hosts.length === 0 && (
              <tr>
                <td colSpan="6" className="py-12 text-center text-fg-subtle">
                  <div className="flex items-center justify-center gap-2">
                    <RefreshCw size={18} className="animate-spin text-accent" />
                    <span>Memuat data perangkat...</span>
                  </div>
                </td>
              </tr>
            )}

            {!loading && filtered.length === 0 && (
              <tr>
                <td colSpan="6" className="py-12 text-center text-fg-subtle">
                  {keyword
                    ? `Tidak ada perangkat yang sesuai dengan kata kunci "${keyword}".`
                    : "Belum ada host terdaftar di Zabbix atau sedang menyinkronkan data..."}
                </td>
              </tr>
            )}

            {filtered.map((host) => {
              const online = checkHostOnline(host, problems);
              const ip = host.interfaces?.[0]?.ip || "-";
              const port = host.interfaces?.[0]?.port || "10050";
              const meta = detectHostFloor(host);
              const DeviceIcon = getDeviceIcon(meta.type);

              return (
                <tr
                  key={host.hostid}
                  className="transition hover:bg-surface-2/50"
                >
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                          online
                            ? "border-success/30 bg-success/10 text-success"
                            : "border-danger/30 bg-danger/10 text-danger"
                        }`}
                      >
                        <DeviceIcon size={18} />
                      </div>

                      <div className="min-w-0">
                        <div className="flex min-w-0 flex-nowrap items-center gap-2">
                          <Link
                            to={`/hosts/${host.hostid}`}
                            className="min-w-0 truncate text-sm font-medium text-fg transition hover:text-accent"
                            title="Klik untuk melihat performa detail"
                          >
                            {getBaseDeviceName(host)}
                          </Link>
                          <span className="shrink-0 text-fg-subtle">·</span>
                          <span
                            className="min-w-0 truncate text-sm text-fg-muted"
                            title={meta.location || meta.floorName}
                          >
                            {meta.location || meta.floorName || "Lokasi belum diisi"}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10px] text-fg-subtle">
                          SN: {host.host}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="px-6 py-4">
                    <div className="font-mono text-xs text-fg">
                      <span>{ip}</span>
                      {port && (
                        <span className="text-fg-subtle">:{port}</span>
                      )}
                    </div>
                  </td>

                  <td className="px-6 py-4">
                    {online ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 border border-success/30 px-3 py-1 text-xs font-medium text-success">
                        <CheckCircle2 size={13} />
                        Online
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-danger/10 border border-danger/30 px-3 py-1 text-xs font-medium text-danger animate-pulse">
                        <XCircle size={13} />
                        Offline
                      </span>
                    )}
                  </td>

                  <td className="px-6 py-4">
                    <div className="w-32">
                      <div className="mb-1.5 flex justify-between text-xs">
                        <span className="text-fg-muted">Uptime</span>
                        <span className="font-mono font-bold text-fg">
                          {online ? "100%" : "0%"}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-surface-3 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-500 ${
                            online ? "w-full bg-success" : "w-0 bg-danger"
                          }`}
                        />
                      </div>
                    </div>
                  </td>

                  <td className="px-6 py-4">
                    <span className="inline-block rounded-md border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs font-mono text-accent">
                      {getMonitoringMethod(host)}
                    </span>
                  </td>

                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(host)}
                        title="Edit nama, SN, dan lokasi"
                        className="inline-flex items-center gap-1 rounded-lg border border-warning/30 bg-warning/10 px-2.5 py-1 text-xs font-medium text-warning transition hover:bg-warning/20"
                      >
                        <Pencil size={12} />
                        <span>Edit</span>
                      </button>

                      <Link
                        to={`/hosts/${host.hostid}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent transition bg-accent/10 hover:bg-accent/20 px-2.5 py-1 rounded-lg border border-accent/30"
                      >
                        <span>Detail</span>
                        <ExternalLink size={11} />
                      </Link>

                      <button
                        type="button"
                        onClick={() => setHostToDelete(host)}
                        title="Hapus perangkat dari pemantauan Zabbix"
                        className="inline-flex items-center gap-1 text-xs font-medium text-danger hover:text-danger transition bg-danger/10 hover:bg-danger/20 px-2.5 py-1 rounded-lg border border-danger/30"
                      >
                        <Trash2 size={12} />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* MODAL KONFIRMASI HAPUS PERANGKAT */}
      {hostToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-sm animate-in fade-in duration-200">
            <button
              type="button"
              onClick={() => setHostToDelete(null)}
              className="absolute top-5 right-5 text-fg-muted hover:text-fg p-1 rounded-lg hover:bg-surface-3"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-3 border-b border-line pb-4 mb-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-danger/10 border border-danger/30 text-danger">
                <AlertTriangle size={22} />
              </div>
              <div>
                <h3 className="text-base font-bold text-fg tracking-wide">
                  Hapus Perangkat dari Zabbix?
                </h3>
                <p className="text-xs text-fg-muted">
                  Konfirmasi penghapusan host dari sistem NOC
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs text-fg-muted mb-6">
              <p>
                Apakah Anda yakin ingin menghapus perangkat ini dari pemantauan Zabbix?
              </p>

              <div className="p-3 rounded-xl bg-surface-2/50 border border-line font-mono">
                <div className="flex justify-between text-fg font-bold mb-1">
                  <span>Nama:</span>
                  <span className="text-accent">{hostToDelete.name || hostToDelete.host}</span>
                </div>
                <div className="flex justify-between text-fg-muted">
                  <span>Alamat IP:</span>
                  <span className="text-fg">{hostToDelete.interfaces?.[0]?.ip || "-"}</span>
                </div>
                <div className="flex justify-between text-fg-muted">
                  <span>Host ID:</span>
                  <span className="text-fg-subtle">{hostToDelete.hostid}</span>
                </div>
              </div>

              <p className="text-[11px] text-fg-muted leading-relaxed italic">
                ℹ️ Catatan: Perangkat ini akan dihapus dari Zabbix dan Layar TV NOC. Jika perangkat masih terhubung di jaringan, ia akan kembali berstatus sebagai perangkat belum terdaftar di tabel ARP.
              </p>
            </div>

            <div className="sticky bottom-0 z-10 -mx-6 -mb-6 mt-4 flex items-center justify-end gap-3 border-t border-line bg-surface px-6 py-4">
              <button
                type="button"
                onClick={() => setHostToDelete(null)}
                disabled={deleting}
                className="rounded-xl border border-line-strong bg-surface-3 px-4 py-2 text-xs font-semibold text-fg-muted transition hover:bg-surface-3"
              >
                Batal
              </button>

              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="rounded-xl bg-gradient-to-r from-danger to-danger hover:from-danger hover:to-danger px-5 py-2 text-xs font-bold text-white transition shadow-lg shadow-danger/25 flex items-center gap-1.5 disabled:opacity-50"
              >
                {deleting ? (
                  <>
                    <RefreshCw size={13} className="animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <>
                    <Trash2 size={13} />
                    <span>Ya, Hapus Perangkat</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MODAL EDIT PERANGKAT */}
      {hostToEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="relative max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-sm">
            <button
              type="button"
              onClick={() => setHostToEdit(null)}
              className="absolute right-5 top-5 rounded-lg p-1 text-fg-muted hover:bg-surface-3 hover:text-fg"
            >
              <X size={20} />
            </button>

            <div className="mb-5 flex items-center gap-3 border-b border-line pb-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-warning/30 bg-warning/10 text-warning">
                <Pencil size={22} />
              </div>
              <div>
                <h3 className="text-lg font-bold tracking-wide text-fg">Edit Perangkat</h3>
                <p className="text-xs text-fg-muted">
                  Ubah nama tampilan, SN, dan lokasi perangkat.
                </p>
              </div>
            </div>

            {editError && (
              <div className="mb-4 rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4 text-sm">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-fg-muted">
                  Nama Perangkat (boleh sama antar AP)
                </label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full rounded-xl border border-line-strong bg-surface-2 px-3.5 py-2.5 text-fg outline-none transition focus:border-accent"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-fg-muted">
                  Host Teknis (Serial Number / SN) — wajib unik
                </label>
                <input
                  type="text"
                  required
                  value={editForm.host}
                  onChange={(e) => setEditForm({ ...editForm, host: e.target.value })}
                  className="w-full rounded-xl border border-line-strong bg-surface-2 px-3.5 py-2.5 font-mono text-xs text-fg outline-none transition focus:border-accent"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-fg-muted">
                  Gedung / Fakultas
                </label>
                <select
                  value={editForm.building}
                  onChange={(e) => setEditForm({ ...editForm, building: e.target.value })}
                  className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-fg outline-none transition focus:border-accent"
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

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-fg-muted">
                  MAC Address (untuk auto-sync IP)
                </label>
                <input
                  type="text"
                  value={editForm.mac}
                  onChange={(e) => setEditForm({ ...editForm, mac: e.target.value })}
                  placeholder="Contoh: E0:5D:54:9F:BE:4F"
                  className="w-full rounded-xl border border-line-strong bg-surface-2 px-3.5 py-2.5 font-mono text-xs text-fg outline-none transition focus:border-accent"
                />
                <p className="mt-1 text-[11px] text-fg-subtle">
                  Isi MAC agar IP otomatis mengikuti saat AP ganti IP (DHCP).
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-fg-muted">Lokasi / Ruangan</label>
                  <input
                    type="text"
                    value={editForm.location}
                    onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                    placeholder="Contoh: T.G3.Kelas302"
                    className="w-full rounded-xl border border-line-strong bg-surface-2 px-3.5 py-2.5 text-fg outline-none transition focus:border-accent"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-fg-muted">Tipe</label>
                  <select
                    value={editForm.type}
                    onChange={(e) => setEditForm({ ...editForm, type: e.target.value })}
                    className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-fg outline-none transition focus:border-accent"
                  >
                    {["Access Point", "Switch", "Router", "Server", "CCTV", "Client / PC", "Perangkat"].map((t) => (
                      <option key={t} value={t} className="bg-surface">
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="sticky bottom-0 z-10 -mx-6 -mb-6 mt-4 flex items-center justify-end gap-3 border-t border-line bg-surface px-6 py-4">
                <button
                  type="button"
                  onClick={() => setHostToEdit(null)}
                  disabled={savingEdit}
                  className="rounded-xl border border-line-strong bg-surface-3 px-4 py-2 text-xs font-semibold text-fg-muted transition hover:bg-surface-3"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-brand to-brand-2 px-5 py-2 text-xs font-bold text-white shadow-lg shadow-accent/25 transition hover:from-brand hover:to-brand-2 disabled:opacity-50"
                >
                  {savingEdit ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <Save size={14} />
                      <span>Simpan Perubahan</span>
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
