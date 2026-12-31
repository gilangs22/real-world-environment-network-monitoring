/**
 * Utility helper to translate Zabbix English problem messages to Indonesian
 */
const dictionary = [
  { pattern: /host is unavailable/i, translation: "Perangkat tidak dapat dihubungi" },
  { pattern: /icmp ping is unavailable/i, translation: "Koneksi ping (ICMP) terputus" },
  { pattern: /zabbix agent is not available/i, translation: "Agent Zabbix tidak merespon" },
  { pattern: /interface (.*) is down/i, translation: "Antarmuka $1 tidak aktif" },
  { pattern: /network interface is down/i, translation: "Antarmuka jaringan tidak aktif" },
  { pattern: /link down/i, translation: "Koneksi jaringan terputus" },
  { pattern: /cpu utilization is high/i, translation: "Penggunaan CPU tinggi" },
  { pattern: /high cpu utilization/i, translation: "Penggunaan CPU tinggi" },
  { pattern: /high memory utilization/i, translation: "Penggunaan memori tinggi" },
  { pattern: /memory utilization is high/i, translation: "Penggunaan memori tinggi" },
  { pattern: /disk space is low/i, translation: "Ruang penyimpanan hampir habis" },
  { pattern: /low disk space/i, translation: "Ruang penyimpanan hampir habis" },
  { pattern: /high swap space utilization/i, translation: "Penggunaan swap memori tinggi" },
  { pattern: /system time is out of sync/i, translation: "Waktu sistem tidak sinkron" },
  { pattern: /has been restarted/i, translation: "Perangkat baru saja dinyalakan ulang (reboot)" },
  { pattern: /service is down/i, translation: "Layanan sistem tidak aktif" },
  { pattern: /is unreachable/i, translation: "Perangkat tidak dapat dijangkau" },
  { pattern: /device offline/i, translation: "Perangkat Offline" },
  { pattern: /no snmp data collection/i, translation: "Data pemantauan SNMP tidak tersedia" },
  { pattern: /unavailable by icmp/i, translation: "Perangkat tidak dapat dihubungi melalui ICMP" },
  { pattern: /utilization of icmp pinger processes over 75%/i, translation: "Proses pemeriksaan koneksi jaringan sedang tinggi (> 75%)" },
];

export function translateProblem(problemName) {
  if (!problemName || typeof problemName !== "string") return "Gangguan tidak terdefinisi";

  for (const item of dictionary) {
    if (item.pattern.test(problemName)) {
      return problemName.replace(item.pattern, item.translation);
    }
  }

  return problemName;
}

export function formatClock(clock) {
  if (!clock) return "-";
  const num = Number(clock);
  if (!isNaN(num) && num > 1000000000) {
    const d = new Date(num * 1000);
    return (
      d.toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }) + " WIB"
    );
  }
  return String(clock);
}

/**
 * Lokasi kini GENERIK (skala universitas), bukan lagi peta 5 lantai FT.
 * Daftar preset kosong = user mengisi lokasi bebas saat mendaftarkan host.
 * Diekspor agar import lama tidak pecah.
 */
export const FT_FLOORS = [];
export const LOCATION_PRESETS = [];

const DEFAULT_LOCATION = "Umum";

function hashString(str) {
  let h = 0;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h) || 1;
}

function readTag(host, patterns) {
  const tags = Array.isArray(host?.tags) ? host.tags : [];
  const found = tags.find((t) => patterns.some((p) => p.test(String(t?.tag || ""))));
  return found && found.value ? String(found.value).trim() : "";
}

/**
 * Ambil lokasi perangkat dari inventory Zabbix / tag / nama grup.
 * Prioritas: inventory.location -> tag "Lokasi" -> tag "Location" -> "Umum".
 */
/**
 * Nama dasar perangkat (tanpa embel-embel lokasi).
 * Zabbix menyimpan visible name "NamaDasar — Lokasi"; UI hanya menampilkan NamaDasar.
 */
export function getBaseDeviceName(host) {
  if (!host) return "";
  const tags = Array.isArray(host.tags) ? host.tags : [];
  const tag = tags.find((t) => /^namadasar$/i.test(String(t?.tag || "")));
  if (tag && tag.value) return String(tag.value).trim();

  const name = String(host.name || host.host || "");
  const idx = name.indexOf(" \u2014 ");
  return idx >= 0 ? name.slice(0, idx).trim() : name;
}

export function getHostLocation(host) {
  if (!host) return DEFAULT_LOCATION;

  const inv = host.inventory?.location;
  if (inv && String(inv).trim()) return String(inv).trim();

  const tagLoc = readTag(host, [/lokasi/i, /location/i]);
  if (tagLoc) return tagLoc;

  const groupName = host.groups?.[0]?.name;
  if (groupName && String(groupName).trim()) return String(groupName).trim();

  return DEFAULT_LOCATION;
}

function detectHostType(host) {
  const tag = readTag(host, [/tipe/i, /type/i, /kategori/i]);
  if (tag) return tag;

  const n = (host?.name || host?.host || "").toLowerCase();
  if (n.includes("mikrotik") || n.includes("router")) return "Router";
  if (n.includes("switch")) return "Switch";
  if (n.includes("cctv") || n.includes("camera")) return "CCTV";
  if (n.includes("ap") || n.includes("wifi") || n.includes("ruijie") || n.includes("unifi")) return "Access Point";
  if (n.includes("server") || n.includes("zabbix")) return "Server";
  return "Perangkat";
}

/**
 * Deteksi lokasi & tipe perangkat secara generik (skala universitas).
 * Mengembalikan bentuk yang kompatibel dengan pemakaian lama:
 *   floorId   -> id unik dari string lokasi (untuk grouping)
 *   floorName -> nama lokasi apa adanya
 *   zoneName  -> dikosongkan (lokasi sudah lengkap)
 */
export function detectHostLocation(host) {
  if (!host) {
    return {
      location: DEFAULT_LOCATION,
      floorId: hashString(DEFAULT_LOCATION),
      floorName: DEFAULT_LOCATION,
      zoneName: "",
      friendlyName: "Perangkat Jaringan",
      type: "Lainnya",
    };
  }

  const location = getHostLocation(host);

  return {
    location,
    floorId: hashString(location),
    floorName: location,
    zoneName: "",
    friendlyName: host.name || host.host || "Node Jaringan",
    type: detectHostType(host),
  };
}

// Alias kompatibilitas untuk komponen lama yang masih memanggil detectHostFloor.
export const detectHostFloor = detectHostLocation;

/**
 * Menghasilkan petunjuk teknis / rekomendasi tindakan cepat berdasarkan gangguan Zabbix
 */
export function getTroubleshootHint(problemName) {
  const p = (problemName || "").toLowerCase();

  if (p.includes("icmp") || p.includes("ping is unavailable") || p.includes("unavailable by icmp") || p.includes("koneksi fisik ping terputus") || p.includes("kabel lan/poe terlepas")) {
    return "Koneksi fisik/ping terputus. Periksa adaptor PoE, switch port, atau kabel LAN.";
  }
  if (p.includes("agent is not available") || p.includes("agent")) {
    return "Agent Zabbix tidak merespon. Periksa service zabbix-agent di host atau port firewall 10050.";
  }
  if (p.includes("cpu utilization") || p.includes("cpu")) {
    return "Beban prosesor melonjak tinggi. Periksa trafik routing atau loop paket pada antarmuka.";
  }
  if (p.includes("interface") || p.includes("link down")) {
    return "Port antarmuka mati. Periksa kabel patch cord yang terhubung ke switch/router.";
  }
  if (p.includes("memory") || p.includes("swap")) {
    return "Penggunaan memori kritis. Lakukan pengecekan konsumsi memori layanan di host.";
  }

  return "Periksa konektivitas jaringan dan log sistem pada perangkat terkait.";
}

/**
 * Pemeriksa status ketersediaan host secara akurat & universal
 * Mendukung ICMP Ping (Access Point, CCTV, Switch) dan Agent (Linux/Windows Server)
 */
export function checkHostOnline(host, problems = []) {
  if (!host) return false;

  const hostName = (host.name || host.host || "").toLowerCase();

  // Khusus Zabbix Server NMS: SELALU ONLINE karena core server monitoring aktif
  if (hostName.includes("zabbix") && !hostName.includes("mikrotik") && !hostName.includes("router")) {
    return true;
  }

  // Jika backend menyediakan liveOnline (hasil verifikasi ping ICMP nyata), gunakan langsung!
  if (typeof host.liveOnline === "boolean") {
    return host.liveOnline;
  }

  // 1. Cek apakah ada masalah aktif (triggers) pada host ini yang menandakan down/unreachable
  const hasDownProblem = problems.some((p) => {
    const pName = (p.name || "").toLowerCase();

    const matchesHost =
      String(p.hostid) === String(host.hostid) ||
      (p.host || "").toLowerCase() === (host.host || "").toLowerCase() ||
      (p.name || "").toLowerCase().includes((host.name || host.host || "").toLowerCase());

    const isDownMessage =
      pName.includes("unavailable") ||
      pName.includes("icmp") ||
      pName.includes("down") ||
      pName.includes("unreachable") ||
      pName.includes("offline") ||
      pName.includes("terputus") ||
      Number(p.severity) >= 4;

    return matchesHost && isDownMessage;
  });

  if (hasDownProblem) return false;

  // 2. Fallback: ketersediaan interface Zabbix (1 = up, 2 = down)
  const interfaces = Array.isArray(host.interfaces) ? host.interfaces : [];
  if (interfaces.some((i) => String(i.available) === "1")) return true;
  if (interfaces.some((i) => String(i.available) === "2")) return false;

  // 3. Host dinonaktifkan di Zabbix
  if (String(host.status) === "1") return false;

  // Tidak ada informasi -> anggap belum terverifikasi (offline)
  return false;
}
