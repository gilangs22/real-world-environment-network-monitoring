/**
 * Helper tipe perangkat.
 * Sumber utama: tag Zabbix "Tipe" (dibuat backend saat host didaftarkan).
 * Fallback: tebakan dari nama host.
 */

export function readTag(host, patterns) {
  const tags = Array.isArray(host?.tags) ? host.tags : [];
  const found = tags.find((t) =>
    patterns.some((re) => re.test(String(t?.tag || ""))),
  );
  return found?.value ? String(found.value).trim() : "";
}

/** @returns {"Router"|"Switch"|"Access Point"|"CCTV"|"Server"|"Perangkat"} */
export function getDeviceType(host) {
  const tag = readTag(host, [/^tipe$/i, /^type$/i, /^kategori$/i]);
  if (tag) {
    const t = tag.toLowerCase();
    if (t.includes("router")) return "Router";
    if (t.includes("switch")) return "Switch";
    if (t.includes("access point") || t === "ap" || t.includes("wifi"))
      return "Access Point";
    if (t.includes("cctv") || t.includes("kamera")) return "CCTV";
    if (t.includes("server")) return "Server";
    return "Perangkat";
  }

  const n = String(host?.name || host?.host || "").toLowerCase();
  if (n.includes("mikrotik") || n.includes("router")) return "Router";
  if (n.includes("switch")) return "Switch";
  if (n.includes("cctv") || n.includes("camera")) return "CCTV";
  if (
    n.includes("access point") ||
    n.includes("ap-") ||
    n.includes(" ap") ||
    n.includes("wifi") ||
    n.includes("ruijie") ||
    n.includes("rap")
  )
    return "Access Point";
  if (n.includes("server") || n.includes("zabbix")) return "Server";
  return "Perangkat";
}

export function isRouter(host) {
  return getDeviceType(host) === "Router";
}

export function isSwitch(host) {
  return getDeviceType(host) === "Switch";
}

export function isAccessPoint(host) {
  return getDeviceType(host) === "Access Point";
}

/** SN perangkat (field host Zabbix) — untuk membedakan AP yang namanya sama. */
export function getSerial(host) {
  const inv = host?.inventory?.serialno;
  if (inv && String(inv).trim()) return String(inv).trim();

  const sn = readTag(host, [/^sn$/i, /serial/i]);
  if (sn) return sn;

  const id = String(host?.host || "").trim();
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(id) ? "" : id;
}
