export const DEFAULT_SETTINGS = {
  preset: "normal",
  monitorMs: 5000,
  snmpMs: 300000,
  ipSyncMs: 180000,
};

export const DEFAULT_PRESETS = [
  {
    id: "hemat",
    label: "Hemat",
    monitorMs: 10000,
    snmpMs: 600000,
    ipSyncMs: 300000,
    summary: "10 dtk · 10 mnt · 5 mnt",
    caption:
      "ICMP/status tiap 10 detik, SNMP/ARP tiap 10 menit, sinkron IP tiap 5 menit. Paling ringan untuk server dan router.",
  },
  {
    id: "normal",
    label: "Normal",
    monitorMs: 5000,
    snmpMs: 300000,
    ipSyncMs: 180000,
    summary: "5 dtk · 5 mnt · 3 mnt",
    caption:
      "ICMP/status tiap 5 detik, SNMP/ARP tiap 5 menit, sinkron IP tiap 3 menit. Seimbang untuk operasional harian.",
  },
  {
    id: "cepat",
    label: "Cepat",
    monitorMs: 1000,
    snmpMs: 60000,
    ipSyncMs: 60000,
    summary: "1 dtk · 1 mnt · 1 mnt",
    caption:
      "ICMP/status tiap 1 detik, SNMP/ARP tiap 1 menit, sinkron IP tiap 1 menit. Paling responsif, beban server dan router lebih tinggi.",
  },
];
