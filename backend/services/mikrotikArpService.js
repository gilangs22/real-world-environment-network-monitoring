const { execFile } = require("child_process");
const { promisify } = require("util");
const oui = require("./ouiService");
const networkMap = require("./networkMapService");
const settingsService = require("./settingsService");

const execFileAsync = promisify(execFile);

/**
 * Ambil tabel ARP core router lewat SNMP (read-only, tanpa kredensial API).
 *
 * OID (IP-MIB / SNMPv2-MIB):
 *   1.3.6.1.2.1.4.22.1.2  ipNetToMediaPhysAddress (MAC)
 *   1.3.6.1.2.1.4.22.1.4  ipNetToMediaType        (1=other,2=invalid,3=dynamic,4=static)
 *   1.3.6.1.2.1.2.2.1.2   ifDescr
 *
 * Catatan penting: RouterOS mengembalikan OID tabel ARP TIDAK berurutan.
 * Wajib pakai -Cc (jangan cek OID naik), kalau tidak walk berhenti di tengah
 * dan jumlah perangkat jadi berubah-ubah (63 / 950 / 1200).
 *
 * Hasil di-cache di memori dan di-refresh di background.
 */

const SNMP_HOST = process.env.SNMP_HOST || process.env.MIKROTIK_HOST || "192.168.16.1";
const SNMP_PORT = String(process.env.SNMP_PORT || "161");
const SNMP_COMMUNITY = process.env.SNMP_COMMUNITY || "public";
const SNMP_VERSION = process.env.SNMP_VERSION || "2c";
const WALK_TIMEOUT_MS = Math.max(30000, Number(process.env.ARP_WALK_TIMEOUT_MS || 150000));

const INTERFACE_FILTER = String(process.env.ARP_INTERFACE_FILTER || "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

const OID_MAC = "1.3.6.1.2.1.4.22.1.2";
const OID_TYPE = "1.3.6.1.2.1.4.22.1.4";
const OID_IFDESCR = "1.3.6.1.2.1.2.2.1.2";

const cache = {
  data: [],
  checkedAt: null,
  lastError: null,
  ready: false,
  refreshing: false,
  lastDurationMs: null,
  summary: null,
};

let inFlight = null;
// ifDescr jarang berubah: cache 1 jam agar tidak walk tiap refresh.
let ifDescrCache = { at: 0, raw: "" };

function snmpWalk(oid) {
  const args = [
    "-v", SNMP_VERSION,
    "-c", SNMP_COMMUNITY,
    "-Cc",
    "-Cr50",
    "-On",
    "-t", "5",
    "-r", "2",
    `${SNMP_HOST}:${SNMP_PORT}`,
    oid,
  ];

  return execFileAsync("snmpbulkwalk", args, {
    timeout: WALK_TIMEOUT_MS,
    maxBuffer: 32 * 1024 * 1024,
  }).then(({ stdout }) => stdout || "");
}

function parseLines(raw) {
  const out = [];
  for (const line of String(raw).split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf(" = ");
    if (eq === -1) continue;
    out.push({
      oid: trimmed.slice(0, eq).replace(/^\./, ""),
      value: trimmed.slice(eq + 3).trim(),
    });
  }
  return out;
}

function suffixAfter(oid, prefix) {
  if (!oid.startsWith(prefix + ".")) return null;
  return oid.slice(prefix.length + 1);
}

function parseMac(value) {
  if (!value) return null;

  if (value.startsWith("Hex-STRING:")) {
    const hex = value.slice("Hex-STRING:".length).trim();
    const bytes = hex.split(/\s+/).filter(Boolean);
    if (bytes.length !== 6) return null;
    return bytes.map((b) => b.padStart(2, "0").toUpperCase()).join(":");
  }

  if (value.startsWith("STRING:")) {
    const str = value.slice("STRING:".length).trim().replace(/^"|"$/g, "");
    if (!str) return null;
    const bytes = [];
    for (let i = 0; i < str.length && bytes.length < 6; i++) {
      bytes.push(str.charCodeAt(i).toString(16).padStart(2, "0").toUpperCase());
    }
    if (bytes.length !== 6) return null;
    return bytes.join(":");
  }

  return null;
}

function parseType(value) {
  const m = /INTEGER:\s*(\d+)/.exec(value || "");
  return m ? Number(m[1]) : null;
}

function parseIfDescr(value) {
  if (!value) return null;
  const m = /STRING:\s*"(.*)"/.exec(value);
  if (m) return m[1];
  return value.replace(/^STRING:\s*/, "").replace(/^"|"$/g, "") || null;
}

function ipToNumber(ip) {
  return ip.split(".").reduce((acc, part) => acc * 256 + Number(part || 0), 0);
}

async function doRefresh() {
  const startedAt = Date.now();

  // ifDescr di-cache 1 jam (hanya ~55 entri, jarang berubah).
  const needIfDescr = !ifDescrCache.raw || Date.now() - ifDescrCache.at > 3600000;

  const [macRaw, typeRaw] = await Promise.all([
    snmpWalk(OID_MAC),
    snmpWalk(OID_TYPE),
  ]);

  let ifRaw = ifDescrCache.raw;
  if (needIfDescr) {
    ifRaw = await snmpWalk(OID_IFDESCR);
    ifDescrCache = { at: Date.now(), raw: ifRaw };
  }

  const ifNames = new Map();
  for (const { oid, value } of parseLines(ifRaw)) {
    const suffix = suffixAfter(oid, OID_IFDESCR);
    if (!suffix) continue;
    const ifIndex = Number(suffix.split(".")[0]);
    const name = parseIfDescr(value);
    if (ifIndex && name) ifNames.set(ifIndex, name);
  }

  const types = new Map();
  for (const { oid, value } of parseLines(typeRaw)) {
    const suffix = suffixAfter(oid, OID_TYPE);
    if (!suffix) continue;
    types.set(suffix, parseType(value));
  }

  const entries = [];
  const rawMacCount = parseLines(macRaw).length;

  for (const { oid, value } of parseLines(macRaw)) {
    const suffix = suffixAfter(oid, OID_MAC);
    if (!suffix) continue;

    const parts = suffix.split(".");
    if (parts.length < 5) continue;

    const ifIndex = Number(parts[0]);
    const ip = parts.slice(1, 5).join(".");
    if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) continue;
    if (ip === "0.0.0.0") continue;

    const type = types.has(suffix) ? types.get(suffix) : null;
    if (type === 2) continue; // invalid

    const macAddress = parseMac(value);
    if (!macAddress) continue;

    const iface = ifNames.get(ifIndex) || `if${ifIndex}`;

    if (INTERFACE_FILTER.length > 0) {
      const lower = iface.toLowerCase();
      if (!INTERFACE_FILTER.some((token) => lower.includes(token))) continue;
    }

    const info = oui.enrich(macAddress, iface);
    const tax = networkMap.classify(iface, ip, info.category);

    // Jika OUI tidak dikenal tetapi segmen VLAN jelas infrastruktur/CCTV,
    // tampilkan tipe yang masuk akal agar UI tidak menulis "Client / PC".
    let deviceType = info.deviceType;
    let suggestedTemplate = info.suggestedTemplate;
    let suggestedMethod = info.suggestedMethod;
    let category = info.category;

    if (tax.forcedCategory === "cctv") {
      deviceType = "CCTV";
      suggestedTemplate = "ICMP Ping";
      suggestedMethod = "ICMP Ping";
      category = "cctv";
    } else if (tax.forcedCategory === "infra-unknown") {
      const floorText = String(tax.floor || "").toLowerCase();
      deviceType = floorText.includes("switch") ? "Switch" : "Access Point";
      suggestedTemplate = "ICMP Ping";
      suggestedMethod = "ICMP Ping";
      category = floorText.includes("switch") ? "switch" : "ap";
    }

    entries.push({
      id: `${ifIndex}-${ip}`,
      address: ip,
      macAddress,
      interface: iface,
      published: false,
      dynamic: type === 3,
      complete: true,
      disabled: false,
      invalid: false,
      vendor: info.vendor,
      deviceType,
      suggestedMethod,
      suggestedTemplate,
      category,
      mode: tax.mode,
      buildingId: tax.buildingId,
      building: tax.buildingLabel,
      buildingShort: tax.buildingShort,
      floor: tax.floor || null,
      segmentKind: tax.segmentKind,
      uncertain: tax.uncertain,
    });
  }

  entries.sort((a, b) => ipToNumber(a.address) - ipToNumber(b.address));

  // Proteksi terhadap walk parsial: jangan timpa cache sehat dengan hasil
  // yang jauh lebih kecil (mis. timeout / koneksi SNMP terganggu).
  const prevCount = cache.data.length;
  if (prevCount > 500 && entries.length < prevCount * 0.5) {
    throw new Error(
      `Hasil walk mencurigakan (${entries.length} dari sebelumnya ${prevCount}). Cache lama dipertahankan.`
    );
  }
  if (rawMacCount > 0 && entries.length === 0) {
    throw new Error("Walk ARP tidak menghasilkan entri valid.");
  }

  cache.data = entries;
  cache.summary = networkMap.buildSummary(entries);
  cache.checkedAt = new Date().toISOString();
  cache.lastError = null;
  cache.ready = true;
  cache.lastDurationMs = Date.now() - startedAt;

  console.log(
    `[ARP] ${entries.length} perangkat (${rawMacCount} entri ARP mentah) dalam ${cache.lastDurationMs} ms`
  );

  return entries;
}

function refresh() {
  if (inFlight) return inFlight;

  cache.refreshing = true;
  inFlight = doRefresh()
    .catch((err) => {
      cache.lastError = err && err.message ? err.message : String(err);
      console.error("[ARP] Gagal refresh:", cache.lastError);
      return cache.data;
    })
    .finally(() => {
      cache.refreshing = false;
      inFlight = null;
    });

  return inFlight;
}

async function getArpEntries() {
  // Tidak pernah menahan request lama: langsung kembalikan cache.
  // Refresh berjalan di background saat startup dan berkala.
  return cache.data;
}

function getTaxonomy() {
  return cache.summary || networkMap.buildSummary(cache.data);
}

function getArpMeta() {
  return {
    ready: cache.ready,
    refreshing: cache.refreshing,
    count: cache.data.length,
    checkedAt: cache.checkedAt,
    lastError: cache.lastError,
    lastDurationMs: cache.lastDurationMs,
  };
}

// Interval SNMP/ARP mengikuti preset (minimal 60 detik).
function refreshIntervalMs() {
  return Math.max(60000, Number(settingsService.getActive().snmpMs) || 300000);
}

function scheduleRefresh() {
  const timer = setTimeout(async () => {
    try {
      await refresh();
    } catch (e) {
      // diamkan
    } finally {
      scheduleRefresh();
    }
  }, refreshIntervalMs());
  if (timer.unref) timer.unref();
}

// Mulai refresh di background.
setTimeout(() => {
  refresh()
    .catch(() => {})
    .finally(() => scheduleRefresh());
}, 300);

module.exports = { getArpEntries, getArpMeta, getTaxonomy, refresh };
