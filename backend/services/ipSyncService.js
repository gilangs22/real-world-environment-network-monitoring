const fs = require("fs");
const path = require("path");
const zabbix = require("./zabbixService");
const arp = require("./mikrotikArpService");
const settingsService = require("./settingsService");

/**
 * Auto-sync IP host Zabbix berdasarkan MAC.
 *
 * Kenapa: AP kampus memakai DHCP dan IP bisa berubah tiap hari.
 * SN tidak terlihat di jaringan, tetapi MAC terlihat (ARP core router).
 * Jadi MAC = identitas stabil, IP = alamat sementara.
 *
 * Alur:
 *   1. Bangun peta MAC -> IP dari cache ARP.
 *   2. Untuk tiap host Zabbix yang punya tag MAC, jika IP interface berbeda
 *      dengan IP di ARP, update interface host ke IP baru.
 */

const ENABLED = String(process.env.IP_SYNC_ENABLED || "true") !== "false";
const DRY_RUN = String(process.env.IP_SYNC_DRY_RUN || "false") === "true";
const MAX_LOG = 200;

const LOG_FILE = path.resolve(__dirname, "../data/ip-sync-log.json");

const state = {
  enabled: ENABLED,
  dryRun: DRY_RUN,
  lastRun: null,
  lastDurationMs: null,
  lastError: null,
  running: false,
  lastSummary: null,
  changes: loadLog(),
};

let inFlight = null;

function normalizeMac(value) {
  const hex = String(value || "").replace(/[^0-9A-Fa-f]/g, "").toUpperCase();
  if (hex.length !== 12) return "";
  return hex.match(/.{2}/g).join(":");
}

function loadLog() {
  try {
    if (fs.existsSync(LOG_FILE)) {
      const raw = JSON.parse(fs.readFileSync(LOG_FILE, "utf-8"));
      return Array.isArray(raw) ? raw.slice(-MAX_LOG) : [];
    }
  } catch (e) {
    console.warn("[IP-SYNC] Gagal baca log:", e.message);
  }
  return [];
}

function saveLog() {
  try {
    fs.writeFileSync(LOG_FILE, JSON.stringify(state.changes.slice(-MAX_LOG), null, 2));
  } catch (e) {
    console.warn("[IP-SYNC] Gagal simpan log:", e.message);
  }
}

function getTag(host, name) {
  const tags = Array.isArray(host?.tags) ? host.tags : [];
  const found = tags.find((t) => String(t?.tag || "").toLowerCase() === name.toLowerCase());
  return found ? String(found.value || "") : "";
}

/**
 * Bangun peta MAC -> IP. Jika satu MAC punya beberapa IP berbeda,
 * jangan dipakai (ambigu) demi keamanan.
 */
function buildMacToIp(entries) {
  const map = new Map();
  for (const e of entries || []) {
    const mac = normalizeMac(e.macAddress);
    const ip = String(e.address || "").trim();
    if (!mac || !ip || ip === "0.0.0.0") continue;
    if (!map.has(mac)) {
      map.set(mac, { ip, count: 1, entry: e });
    } else {
      const prev = map.get(mac);
      if (prev.ip === ip) prev.count += 1;
      else map.set(mac, { ip: null, count: prev.count + 1, ambiguous: true });
    }
  }
  return map;
}

async function doRun() {
  const started = Date.now();
  const arpMeta = arp.getArpMeta ? arp.getArpMeta() : { ready: false };
  if (!arpMeta.ready) {
    return { skipped: true, reason: "ARP belum siap" };
  }

  const [entries, hosts] = await Promise.all([
    arp.getArpEntries(),
    zabbix.getHosts(),
  ]);

  const macToIp = buildMacToIp(entries);
  const boundMacs = new Set();

  const changes = [];
  let checked = 0;
  let updated = 0;
  let skipped = 0;

  for (const host of hosts) {
    const mac = normalizeMac(getTag(host, "MAC"));
    if (!mac) continue;
    boundMacs.add(mac);
    checked += 1;

    const match = macToIp.get(mac);
    if (!match || !match.ip || match.ambiguous) {
      skipped += 1;
      continue;
    }

    const ifaces = Array.isArray(host.interfaces) ? host.interfaces : [];
    const iface =
      ifaces.find((i) => i.ip && i.ip !== "127.0.0.1") || ifaces[0];
    if (!iface || !iface.interfaceid) {
      skipped += 1;
      continue;
    }

    const currentIp = String(iface.ip || "");
    if (currentIp === match.ip) continue;

    const change = {
      at: new Date().toISOString(),
      hostid: String(host.hostid),
      host: host.host,
      name: host.name || host.host,
      mac,
      from: currentIp,
      to: match.ip,
      dryRun: state.dryRun,
      applied: false,
    };

    if (!state.dryRun) {
      try {
        await zabbix.updateHostInterfaceIp(host.hostid, iface.interfaceid, match.ip);
        change.applied = true;
        updated += 1;
      } catch (err) {
        change.error = err.message;
        skipped += 1;
      }
    } else {
      updated += 1;
    }

    changes.push(change);
  }

  // Kandidat AP yang belum punya MAC terikat.
  const candidates = (entries || [])
    .filter((e) => {
      const mac = normalizeMac(e.macAddress);
      if (!mac || boundMacs.has(mac)) return false;
      const vendor = String(e.vendor || "").toLowerCase();
      return /ruijie|ubiquiti|aruba|cisco|hikvision|dahua/.test(vendor);
    })
    .map((e) => ({
      mac: normalizeMac(e.macAddress),
      ip: e.address,
      vendor: e.vendor,
      deviceType: e.deviceType,
      interface: e.interface,
      buildingShort: e.buildingShort,
    }))
    .slice(0, 80);

  if (changes.length > 0) {
    state.changes = [...state.changes, ...changes].slice(-MAX_LOG);
    saveLog();
  }

  const summary = {
    checked,
    updated,
    skipped,
    changed: changes.length,
    candidates: candidates.length,
    at: new Date().toISOString(),
    durationMs: Date.now() - started,
  };

  state.lastRun = summary.at;
  state.lastDurationMs = summary.durationMs;
  state.lastError = null;
  state.lastSummary = summary;

  if (changes.length > 0) {
    for (const c of changes) {
      console.log(
        `[IP-SYNC] ${c.dryRun ? "(dry-run) " : ""}${c.name}: ${c.from} -> ${c.to}`
      );
    }
  }

  return summary;
}

function runSync({ force = false } = {}) {
  if (!force && !ENABLED) {
    return Promise.resolve({ skipped: true, reason: "IP sync dimatikan" });
  }
  if (inFlight) return inFlight;

  state.running = true;
  inFlight = doRun()
    .catch((err) => {
      state.lastError = err && err.message ? err.message : String(err);
      console.error("[IP-SYNC] Gagal:", state.lastError);
      return { skipped: true, reason: state.lastError };
    })
    .finally(() => {
      state.running = false;
      inFlight = null;
    });

  return inFlight;
}

function getStatus() {
  return {
    enabled: state.enabled,
    dryRun: state.dryRun,
    running: state.running,
    intervalMs: ipSyncIntervalMs(),
    lastRun: state.lastRun,
    lastDurationMs: state.lastDurationMs,
    lastError: state.lastError,
    lastSummary: state.lastSummary,
    recentChanges: state.changes.slice(-15).reverse(),
  };
}

async function getBindingOverview() {
  const [entries, hosts] = await Promise.all([
    arp.getArpEntries(),
    zabbix.getHosts(),
  ]);

  const boundMacs = new Set();
  const hostsWithMac = [];

  for (const h of hosts) {
    const mac = normalizeMac(getTag(h, "MAC"));
    if (mac) {
      boundMacs.add(mac);
      hostsWithMac.push({
        hostid: String(h.hostid),
        name: h.name,
        host: h.host,
        mac,
      });
    }
  }

  const candidates = (entries || [])
    .filter((e) => {
      const mac = normalizeMac(e.macAddress);
      if (!mac || boundMacs.has(mac)) return false;
      const vendor = String(e.vendor || "").toLowerCase();
      return /ruijie|ubiquiti|aruba|cisco|hikvision|dahua/.test(vendor);
    })
    .map((e) => ({
      mac: normalizeMac(e.macAddress),
      ip: e.address,
      vendor: e.vendor,
      deviceType: e.deviceType,
      interface: e.interface,
      buildingShort: e.buildingShort,
    }))
    .sort((a, b) => {
      const ar = /ruijie/i.test(a.vendor || "") ? 0 : 1;
      const br = /ruijie/i.test(b.vendor || "") ? 0 : 1;
      if (ar !== br) return ar - br;
      return a.ip.localeCompare(b.ip);
    })
    .slice(0, 100);

  return { hostsWithMac, candidates };
}

// Jalankan berkala (setelah ARP siap).
setTimeout(() => {
  runSync().catch(() => {});
}, 20000);

function ipSyncIntervalMs() {
  return Math.max(60000, Number(settingsService.getActive().ipSyncMs) || 180000);
}

function scheduleIpSync() {
  const timer = setTimeout(async () => {
    try {
      await runSync();
    } catch (e) {
      // diamkan
    } finally {
      scheduleIpSync();
    }
  }, ipSyncIntervalMs());
  if (timer.unref) timer.unref();
}

scheduleIpSync();

module.exports = { runSync, getStatus, getBindingOverview, normalizeMac };
