const fs = require("fs");
const path = require("path");

/**
 * Service pemetaan infrastruktur kampus (taxonomy).
 *
 * Tujuan:
 *   - Mengubah nama VLAN / IP menjadi struktur: Gedung/Fakultas -> Lantai -> Jenis
 *   - Memisahkan Infrastruktur (router/switch/AP), CCTV, dan Client
 *
 * Konfigurasi sepenuhnya data-driven di backend/config/network-map.json
 * sehingga bisa diperbaiki tanpa mengubah kode.
 */

let config = null;
let loadedAt = null;

const DEFAULT_MAP_PATH = path.resolve(__dirname, "../config/network-map.json");

function loadConfig() {
  if (config) return config;

  const file = process.env.NETWORK_MAP_FILE || DEFAULT_MAP_PATH;
  try {
    const raw = fs.readFileSync(file, "utf-8");
    const parsed = JSON.parse(raw);
    config = normalizeConfig(parsed);
    loadedAt = new Date().toISOString();
    console.log(
      `[MAP] ${config.buildings.length} gedung, ${config.interfaces.size} interface dimuat`
    );
  } catch (err) {
    console.error("[MAP] Gagal memuat network-map.json:", err.message);
    config = normalizeConfig({});
  }
  return config;
}

function normalizeConfig(raw) {
  const buildings = Array.isArray(raw.buildings) ? raw.buildings : [];
  const byId = new Map();
  for (const b of buildings) {
    if (!b || !b.id) continue;
    byId.set(String(b.id), {
      id: String(b.id),
      label: b.label || b.id,
      short: b.short || b.label || b.id,
      order: Number.isFinite(b.order) ? b.order : 999,
      group: b.group || "other",
    });
  }
  if (!byId.has("lainnya")) {
    byId.set("lainnya", {
      id: "lainnya",
      label: "Belum Terklasifikasi",
      short: "Lainnya",
      order: 999,
      group: "other",
    });
  }

  const modes = Array.isArray(raw.modes) && raw.modes.length
    ? raw.modes
    : [
        { id: "infra", label: "Infrastruktur", short: "Infra", order: 1, categories: ["router", "switch", "ap", "server"] },
        { id: "cctv", label: "CCTV", short: "CCTV", order: 2, categories: ["cctv"] },
        { id: "client", label: "Client / Endpoint", short: "Client", order: 3, categories: ["client"] },
        { id: "all", label: "Semua Perangkat", short: "Semua", order: 9, categories: [] },
      ];

  const interfaces = new Map();
  for (const [name, value] of Object.entries(raw.interfaces || {})) {
    interfaces.set(normalizeIfaceName(name), value || {});
  }

  const keywordRules = (raw.keywordRules || [])
    .filter((r) => r && r.match)
    .map((r) => ({ ...r, match: String(r.match).toLowerCase() }));

  const subnetRules = (raw.subnetRules || [])
    .filter((r) => r && r.cidr)
    .map((r) => {
      const parsed = parseCidr(r.cidr);
      return parsed ? { ...r, ...parsed } : null;
    })
    .filter(Boolean)
    // Aturan paling spesifik (prefix terpanjang) dipakai lebih dulu.
    .sort((a, b) => b.prefix - a.prefix);

  const locationRules = (raw.locationRules || [])
    .filter((r) => r && r.match && r.building)
    .map((r) => {
      try {
        return { regex: new RegExp(r.match, "i"), building: String(r.building) };
      } catch (e) {
        return null;
      }
    })
    .filter(Boolean);

  const aliasToId = new Map();
  for (const b of byId.values()) {
    aliasToId.set(b.id.toLowerCase(), b.id);
    aliasToId.set(String(b.short).toLowerCase(), b.id);
    aliasToId.set(String(b.label).toLowerCase(), b.id);
  }

  return {
    buildings: Array.from(byId.values()),
    buildingById: byId,
    aliasToId,
    modes,
    interfaces,
    keywordRules,
    subnetRules,
    locationRules,
  };
}

function normalizeIfaceName(name) {
  return String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function ipToInt(ip) {
  const parts = String(ip || "").split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    const v = Number(p);
    if (!Number.isInteger(v) || v < 0 || v > 255) return null;
    n = n * 256 + v;
  }
  return n >>> 0;
}

function parseCidr(cidr) {
  const [ip, prefixStr] = String(cidr).split("/");
  const base = ipToInt(ip);
  const prefix = Number(prefixStr);
  if (base === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) return null;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return { base: (base & mask) >>> 0, mask, prefix };
}

function inCidr(ipInt, rule) {
  if (ipInt === null) return false;
  return ((ipInt & rule.mask) >>> 0) === rule.base;
}

/**
 * Petakan kategori perangkat (dari OUI) ke mode besar.
 */
function categoryToMode(category) {
  const c = String(category || "").toLowerCase();
  if (c === "cctv") return "cctv";
  if (c === "router" || c === "switch" || c === "ap" || c === "server") return "infra";
  if (c === "client") return "client";
  return "client";
}

function kindToMode(kind) {
  const k = String(kind || "").toLowerCase();
  if (k === "cctv") return "cctv";
  if (k === "infra") return "infra";
  if (k === "client") return "client";
  return null;
}

function applyRule(result, rule) {
  if (!rule) return result;
  if (rule.building) result.building = rule.building;
  if (rule.floor !== undefined && rule.floor !== null) result.floor = rule.floor;
  if (rule.kind) result.segmentKind = rule.kind;
  if (rule.uncertain) result.uncertain = true;
  return result;
}

/**
 * Klasifikasi satu entri ARP.
 * @param {string} ifaceName  nama interface (ifDescr)
 * @param {string} ip         alamat IP perangkat
 * @param {string} category   kategori perangkat dari OUI (ap/switch/cctv/server/client)
 */
function classify(ifaceName, ip, category) {
  const cfg = loadConfig();

  const result = {
    building: "lainnya",
    floor: null,
    segmentKind: null,
    mode: "client",
    uncertain: false,
    source: "default",
  };

  // 1. Exact match nama interface
  const ifaceKey = normalizeIfaceName(ifaceName);
  if (cfg.interfaces.has(ifaceKey)) {
    applyRule(result, cfg.interfaces.get(ifaceKey));
    result.source = "interface";
  } else {
    // 2. Keyword rules pada nama interface
    const matched = cfg.keywordRules.find((r) => ifaceKey.includes(r.match));
    if (matched) {
      applyRule(result, matched);
      result.source = "keyword";
    } else {
      // 3. Subnet rules berdasarkan IP
      const ipInt = ipToInt(ip);
      const bySubnet = cfg.subnetRules.find((r) => inCidr(ipInt, r));
      if (bySubnet) {
        applyRule(result, bySubnet);
        result.source = "subnet";
      }
    }
  }

  // Tentukan mode akhir:
  // - Segmen (VLAN) yang jelas CCTV/Infra menang, karena banyak OUI tidak dikenal.
  // - Selain itu gunakan kategori perangkat dari OUI.
  const segmentMode = kindToMode(result.segmentKind);
  const categoryMode = categoryToMode(category);

  if (segmentMode === "cctv" || segmentMode === "infra") {
    result.mode = segmentMode;
  } else {
    result.mode = categoryMode;
  }

  // Segmen CCTV/Infra memaksa kategori perangkat agar konsisten di UI.
  if (result.mode === "cctv" && segmentMode === "cctv") {
    result.forcedCategory = "cctv";
  }
  if (result.mode === "infra" && segmentMode === "infra" && categoryMode === "client") {
    // Perangkat di VLAN manajemen AP/switch tapi OUI tidak dikenal.
    result.forcedCategory = "infra-unknown";
  }

  const building = cfg.buildingById.get(result.building) || cfg.buildingById.get("lainnya");
  result.buildingId = building.id;
  result.buildingLabel = building.label;
  result.buildingShort = building.short;
  result.buildingOrder = building.order;

  return result;
}

/**
 * Resolusi nilai bebas (id / short / label) menjadi id gedung.
 */
function resolveBuilding(value) {
  if (!value) return null;
  const cfg = loadConfig();
  const key = String(value).trim().toLowerCase();
  if (!key) return null;
  return cfg.aliasToId.get(key) || null;
}

/**
 * Tebak gedung dari string lokasi (mis. "T.G3.Kelas302" -> ft).
 */
function classifyLocation(location) {
  const loc = String(location || "").trim();
  if (!loc) return null;
  const cfg = loadConfig();
  for (const rule of cfg.locationRules) {
    if (rule.regex.test(loc)) return rule.building;
  }
  return null;
}

/**
 * Tentukan gedung untuk satu host Zabbix.
 * Prioritas: tag "Gedung" -> tebakan dari inventory.location -> "lainnya".
 */
function classifyHostLocation(host) {
  const cfg = loadConfig();
  const tags = Array.isArray(host?.tags) ? host.tags : [];
  const tag = tags.find((t) => /^(gedung|building|fakultas)$/i.test(String(t?.tag || "")));

  let buildingId = tag && tag.value ? resolveBuilding(tag.value) : null;

  if (!buildingId) {
    const loc =
      host?.inventory?.location ||
      (tags.find((t) => /^lokasi$/i.test(String(t?.tag || ""))) || {}).value ||
      "";
    buildingId = classifyLocation(loc);
  }

  const building = (buildingId && cfg.buildingById.get(buildingId)) || cfg.buildingById.get("lainnya");
  return {
    buildingId: building.id,
    buildingLabel: building.label,
    buildingShort: building.short,
    buildingGroup: building.group || "other",
  };
}

function getModes() {
  const cfg = loadConfig();
  return [...cfg.modes].sort((a, b) => (a.order || 99) - (b.order || 99));
}

function getBuildings() {
  const cfg = loadConfig();
  return [...cfg.buildings].sort((a, b) => (a.order || 999) - (b.order || 999));
}

/**
 * Bangun ringkasan taxonomy dari daftar entri ARP yang sudah di-enrich.
 * Struktur:
 *   modes: [{ id, label, count }]
 *   buildings: [{ id, label, short, count, floors: [{ name, count }] }]
 *   total
 */
function buildSummary(entries) {
  const modes = new Map();
  for (const m of getModes()) {
    modes.set(m.id, { id: m.id, label: m.label, short: m.short, count: 0 });
  }
  // Pastikan mode dasar selalu ada walau config custom.
  for (const id of ["infra", "cctv", "client", "all"]) {
    if (!modes.has(id)) modes.set(id, { id, label: id, short: id, count: 0 });
  }

  const buildings = new Map();
  for (const b of getBuildings()) {
    buildings.set(b.id, { id: b.id, label: b.label, short: b.short, order: b.order, count: 0, floors: new Map() });
  }

  let total = 0;

  for (const entry of Array.isArray(entries) ? entries : []) {
    total += 1;

    const modeId = entry.mode || "client";
    if (modes.has(modeId)) modes.get(modeId).count += 1;
    modes.get("all").count += 1;

    const bId = entry.buildingId || "lainnya";
    if (!buildings.has(bId)) {
      buildings.set(bId, {
        id: bId,
        label: entry.buildingLabel || bId,
        short: entry.buildingShort || bId,
        order: 999,
        count: 0,
        floors: new Map(),
      });
    }
    const b = buildings.get(bId);
    b.count += 1;

    const floorName = entry.floor || "Tanpa Lantai";
    b.floors.set(floorName, (b.floors.get(floorName) || 0) + 1);
  }

  const buildingList = Array.from(buildings.values())
    .filter((b) => b.count > 0 || b.id !== "lainnya")
    .map((b) => ({
      id: b.id,
      label: b.label,
      short: b.short,
      order: b.order,
      count: b.count,
      floors: Array.from(b.floors.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((x, y) => sortFloor(x.name, y.name)),
    }))
    .sort((a, b) => (a.order || 999) - (b.order || 999));

  return {
    total,
    modes: Array.from(modes.values()),
    buildings: buildingList,
  };
}

function sortFloor(a, b) {
  const num = (s) => {
    const m = /(\d+)/.exec(String(s));
    return m ? Number(m[1]) : 999;
  };
  const na = num(a);
  const nb = num(b);
  if (na !== nb) return na - nb;
  return String(a).localeCompare(String(b));
}

function getMeta() {
  const cfg = loadConfig();
  return {
    loadedAt,
    buildings: cfg.buildings.length,
    interfaces: cfg.interfaces.size,
    modes: cfg.modes.length,
  };
}

module.exports = {
  classify,
  classifyLocation,
  classifyHostLocation,
  resolveBuilding,
  buildSummary,
  getModes,
  getBuildings,
  getMeta,
  loadConfig,
};
