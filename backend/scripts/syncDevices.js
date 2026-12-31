require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const fs = require("fs");
const path = require("path");
const axios = require("axios");

const ZABBIX_URL = process.env.ZABBIX_URL;
const API_TOKEN = process.env.ZABBIX_API_TOKEN;

if (!ZABBIX_URL || !API_TOKEN) {
  console.error("❌ Konfigurasi ZABBIX_URL atau ZABBIX_API_TOKEN belum diatur di file .env!");
  process.exit(1);
}

const headers = {
  "Content-Type": "application/json-rpc",
  Authorization: `Bearer ${API_TOKEN}`,
};

async function callZabbix(method, params) {
  const body = {
    jsonrpc: "2.0",
    method,
    params,
    id: Date.now(),
  };

  const response = await axios.post(ZABBIX_URL, body, { headers });
  if (response.data.error) {
    throw new Error(response.data.error.data || response.data.error.message);
  }
  return response.data.result;
}

async function getOrCreateHostGroup(groupName = "Fakultas Teknik") {
  const groups = await callZabbix("hostgroup.get", {
    filter: { name: [groupName] },
  });

  if (groups.length > 0) {
    return groups[0].groupid;
  }

  // Buat group baru jika belum ada
  console.log(`ℹ️ Membuat Host Group baru di Zabbix: "${groupName}"...`);
  const createResult = await callZabbix("hostgroup.create", {
    name: groupName,
  });
  return createResult.groupids[0];
}

async function findTemplateId(templateName) {
  const templates = await callZabbix("template.get", {
    filter: { host: [templateName] },
  });

  if (templates.length > 0) {
    return templates[0].templateid;
  }

  // Cari template alternatif jika nama persis tidak ditemukan
  const allTemplates = await callZabbix("template.get", {
    output: ["templateid", "host", "name"],
  });

  const matched = allTemplates.find((t) =>
    (t.name || t.host || "").toLowerCase().includes(templateName.toLowerCase())
  );

  return matched ? matched.templateid : null;
}

async function syncAllDevices() {
  const configPath = path.resolve(__dirname, "../config/devices.json");
  if (!fs.existsSync(configPath)) {
    console.error(`❌ File konfigurasi ${configPath} tidak ditemukan!`);
    return;
  }

  const devices = JSON.parse(fs.readFileSync(configPath, "utf-8"));
  console.log(`\n============================================================`);
  console.log(`🚀 SINKRONISASI PERANGKAT GEDUNG FT KE ZABBIX SERVER`);
  console.log(`📡 Target URL: ${ZABBIX_URL}`);
  console.log(`📋 Total Perangkat di devices.json: ${devices.length}`);
  console.log(`============================================================\n`);

  // Dapatkan daftar seluruh host yang saat ini ada di Zabbix
  const existingHosts = await callZabbix("host.get", {
    output: ["hostid", "host", "name"],
    selectInterfaces: ["ip"],
  });

  for (const dev of devices) {
    try {
      const defaultGroupName = dev.group || "Fakultas Teknik";
      const groupId = await getOrCreateHostGroup(defaultGroupName);

      // Cari apakah host sudah ada berdasarkan technical name (host) atau IP
      const found = existingHosts.find((h) => {
        const nameMatch = h.host.toLowerCase() === dev.host.toLowerCase();
        const ipMatch = h.interfaces?.some((iface) => iface.ip === dev.ip);
        return nameMatch || ipMatch;
      });

      const tags = [
        { tag: "Lantai", value: String(dev.floor || 1) },
        { tag: "Lokasi", value: dev.location || "Fakultas Teknik" },
        { tag: "Tipe", value: dev.type || "Access Point" },
      ];

      if (found) {
        // UPDATE HOST
        await callZabbix("host.update", {
          hostid: found.hostid,
          name: dev.name || dev.host,
          inventory_mode: 0,
          inventory: {
            location: dev.location || `Lantai ${dev.floor || 1}`,
            notes: `Dikelola via VSCode devices.json - Tipe: ${dev.type}`,
          },
          tags,
        });

        console.log(
          `✅ [TERPERBARUI] ${dev.name} (IP: ${dev.ip}) -> Terdaftar di Zabbix ID: ${found.hostid}`
        );
      } else {
        // CREATE HOST BARU
        let templateId = null;
        if (dev.template) {
          templateId = await findTemplateId(dev.template);
        }

        // Jika template tidak ditemukan, fallback ke ICMP Ping
        if (!templateId) {
          templateId = await findTemplateId("ICMP Ping");
        }

        const createParams = {
          host: dev.host,
          name: dev.name || dev.host,
          interfaces: [
            {
              type: 1, // Agent / ICMP
              main: 1,
              useip: 1,
              ip: dev.ip,
              dns: "",
              port: dev.port || "10050",
            },
          ],
          groups: [{ groupid: groupId }],
          inventory_mode: 0,
          inventory: {
            location: dev.location || `Lantai ${dev.floor || 1}`,
            notes: `Didaftarkan otomatis via VSCode devices.json`,
          },
          tags,
        };

        if (templateId) {
          createParams.templates = [{ templateid: templateId }];
        }

        const result = await callZabbix("host.create", createParams);
        console.log(
          `🎉 [BERHASIL DITAMBAHKAN] ${dev.name} (IP: ${dev.ip}) -> Host ID Baru: ${result.hostids[0]}`
        );
      }
    } catch (err) {
      console.error(
        `⚠️ [GAGAL MEMPROSES] Perangkat "${dev.name || dev.host}" (IP: ${dev.ip}): ${err.message}`
      );
    }
  }

  console.log(`\n============================================================`);
  console.log(`✨ SINKRONISASI SELESAI! Buka kembali Dashboard atau NOC TV Display.`);
  console.log(`============================================================\n`);
}

syncAllDevices().catch((err) => {
  console.error("❌ Kesalahan fatal saat menjalankan sinkronisasi:", err.message);
});

