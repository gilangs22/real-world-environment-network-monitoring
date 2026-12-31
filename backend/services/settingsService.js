const fs = require("fs");
const path = require("path");

const FILE = path.resolve(__dirname, "../config/runtime-settings.json");
const DEFAULT_PRESET = "normal";

/**
 * Sumber kebenaran preset interval pemantauan.
 * Semua nilai dalam milidetik.
 *
 * Catatan: SNMP/ARP sengaja tidak pernah < 60 detik karena ARP walk
 * saja butuh puluhan detik dan bisa membebani router.
 */
const PRESETS = {
  hemat: {
    id: "hemat",
    label: "Hemat",
    monitorMs: 10000,
    snmpMs: 600000,
    ipSyncMs: 300000,
    summary: "10 dtk · 10 mnt · 5 mnt",
    caption:
      "ICMP/status tiap 10 detik, SNMP/ARP tiap 10 menit, sinkron IP tiap 5 menit. Paling ringan untuk server dan router.",
  },
  normal: {
    id: "normal",
    label: "Normal",
    monitorMs: 5000,
    snmpMs: 300000,
    ipSyncMs: 180000,
    summary: "5 dtk · 5 mnt · 3 mnt",
    caption:
      "ICMP/status tiap 5 detik, SNMP/ARP tiap 5 menit, sinkron IP tiap 3 menit. Seimbang untuk operasional harian.",
  },
  cepat: {
    id: "cepat",
    label: "Cepat",
    monitorMs: 1000,
    snmpMs: 60000,
    ipSyncMs: 60000,
    summary: "1 dtk · 1 mnt · 1 mnt",
    caption:
      "ICMP/status tiap 1 detik, SNMP/ARP tiap 1 menit, sinkron IP tiap 1 menit. Paling responsif, beban server dan router lebih tinggi.",
  },
};

function clonePreset(preset) {
  return {
    id: preset.id,
    label: preset.label,
    monitorMs: preset.monitorMs,
    snmpMs: preset.snmpMs,
    ipSyncMs: preset.ipSyncMs,
    summary: preset.summary,
    caption: preset.caption,
  };
}

function loadPresetId() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, "utf8"));
    if (raw && PRESETS[raw.preset]) return raw.preset;
  } catch {
    /* pertama kali / file belum ada */
  }
  return DEFAULT_PRESET;
}

let currentId = loadPresetId();

function getPresets() {
  return Object.values(PRESETS).map(clonePreset);
}

function getActive() {
  const preset = PRESETS[currentId] || PRESETS[DEFAULT_PRESET];
  return {
    preset: preset.id,
    monitorMs: preset.monitorMs,
    snmpMs: preset.snmpMs,
    ipSyncMs: preset.ipSyncMs,
  };
}

function getPublic() {
  const active = getActive();
  return {
    preset: active.preset,
    intervals: {
      monitorMs: active.monitorMs,
      snmpMs: active.snmpMs,
      ipSyncMs: active.ipSyncMs,
    },
    presets: getPresets(),
  };
}

function persist() {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = `${FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ preset: currentId }, null, 2));
    fs.renameSync(tmp, FILE);
  } catch (err) {
    console.error("[SETTINGS] Gagal menyimpan:", err.message);
  }
}

function setPreset(id) {
  const next = String(id || "").trim().toLowerCase();
  if (!PRESETS[next]) {
    throw new Error("Preset tidak dikenal. Pilih: hemat, normal, atau cepat.");
  }
  currentId = next;
  persist();
  return getPublic();
}

module.exports = { getActive, getPresets, getPublic, setPreset, PRESETS };
