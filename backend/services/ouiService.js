const fs = require("fs");
const path = require("path");

/**
 * Service lookup vendor MAC (OUI) + heuristik tipe perangkat & template monitoring.
 *
 * Sumber data: IEEE OUI CSV (Registry,Assignment,Organization Name,Organization Address)
 * Di-load sekali saat start, disimpan di Map<prefix6hex, vendorName>.
 */

let ouiMap = new Map();
let loaded = false;
let loadedAt = null;

function parseCsvLine(line) {
  const fields = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

function loadOui() {
  if (loaded) return;

  const csvPath =
    process.env.OUI_CSV ||
    path.resolve(__dirname, "../data/oui.csv");

  try {
    if (!fs.existsSync(csvPath)) {
      console.warn(`[OUI] File tidak ditemukan: ${csvPath}. Lookup vendor dinonaktifkan.`);
      loaded = true;
      return;
    }

    const raw = fs.readFileSync(csvPath, "utf-8");
    const lines = raw.split(/\r?\n/);
    const map = new Map();

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const fields = parseCsvLine(line);
      if (fields.length < 3) continue;
      const assignment = (fields[1] || "").trim().toUpperCase();
      const org = (fields[2] || "").trim();
      if (!/^[0-9A-F]{6}$/.test(assignment) || !org) continue;
      // Simpan entri pertama (MA-L) agar tidak tertimpa.
      if (!map.has(assignment)) map.set(assignment, org);
    }

    ouiMap = map;
    loadedAt = new Date().toISOString();
    console.log(`[OUI] ${map.size} prefix vendor dimuat dari ${csvPath}`);
  } catch (err) {
    console.warn("[OUI] Gagal memuat database OUI:", err.message);
  } finally {
    loaded = true;
  }
}

function normalizeMac(mac) {
  return String(mac || "").replace(/[^0-9A-Fa-f]/g, "").toUpperCase();
}

function lookupVendor(mac) {
  loadOui();
  const hex = normalizeMac(mac);
  if (hex.length < 6) return null;
  return ouiMap.get(hex.slice(0, 6)) || null;
}

/**
 * Heuristik: tentukan tipe perangkat, metode, template, dan kategori
 * berdasarkan vendor + nama interface ARP.
 */
function classifyDevice(vendor, mac, ifaceName) {
  const v = String(vendor || "").toLowerCase();
  const iface = String(ifaceName || "").toLowerCase();

  const isApInterface = /remote-ap|wifi|wireless|unifi|ap-|-ap\b/.test(iface);
  const isCctvInterface = /cctv|camera/.test(iface);
  const isServerInterface = /server|pusat|akademik|osce|lab/.test(iface);

  // CCTV
  if (/hikvision|dahua|axis|hanwha|uniview|tiandy/.test(v)) {
    return {
      deviceType: "CCTV",
      method: "ICMP Ping",
      template: "ICMP Ping",
      category: "cctv",
    };
  }

  // MikroTik
  if (/mikrotik|routeros/.test(v)) {
    return {
      deviceType: "Router",
      method: "SNMP",
      template: "Mikrotik by SNMP",
      category: "router",
    };
  }

  // Ruijie
  if (/ruijie|ruijie networks/.test(v)) {
    if (isApInterface) {
      return {
        deviceType: "Access Point",
        method: "ICMP Ping",
        template: "ICMP Ping",
        category: "ap",
      };
    }
    return {
      deviceType: "Switch Managed",
      method: "SNMP",
      template: "Network Generic Device by SNMP",
      category: "switch",
    };
  }

  // Ubiquiti / Aruba / Ruckus (mayoritas AP)
  if (/ubiquiti|aruba|ruckus|meraki|extreme networks/.test(v)) {
    return {
      deviceType: "Access Point",
      method: "ICMP Ping",
      template: "ICMP Ping",
      category: "ap",
    };
  }

  // Switch managed enterprise
  if (/cisco|juniper|huawei|h3c|hp |hewlett|arista|netgear|d-link|dlink|tp-link|tplink|zyxel|brocade|dell|allied telesis|alcatel|nokia/.test(v)) {
    return {
      deviceType: "Switch Managed",
      method: "SNMP",
      template: "Network Generic Device by SNMP",
      category: "switch",
    };
  }

  // Server / virtualisasi (hanya vendor yang memang server/hypervisor).
  // Catatan: Intel/Dell/HPE umumnya PC/laptop kampus, jadi TIDAK dianggap server.
  if (/proxmox|vmware|nutanix|supermicro|super micro/.test(v)) {
    return {
      deviceType: "Server",
      method: "Zabbix Agent",
      template: "Linux by Zabbix agent",
      category: "server",
    };
  }

  // Interface hint CCTV walau vendor tidak dikenal
  if (isCctvInterface) {
    return {
      deviceType: "CCTV",
      method: "ICMP Ping",
      template: "ICMP Ping",
      category: "cctv",
    };
  }

  // Default: client / PC
  return {
    deviceType: isServerInterface ? "Server" : "Client / PC",
    method: "ICMP Ping",
    template: "ICMP Ping",
    category: isServerInterface ? "server" : "client",
  };
}

/**
 * Enrich satu entri ARP dengan info vendor + rekomendasi.
 */
function enrich(mac, ifaceName) {
  const vendor = lookupVendor(mac);
  const cls = classifyDevice(vendor, mac, ifaceName);
  return {
    vendor: vendor || "Tidak dikenal",
    deviceType: cls.deviceType,
    suggestedMethod: cls.method,
    suggestedTemplate: cls.template,
    category: cls.category,
  };
}

function getOuiMeta() {
  loadOui();
  return { loaded, loadedAt, count: ouiMap.size };
}

module.exports = { lookupVendor, enrich, getOuiMeta, loadOui };
