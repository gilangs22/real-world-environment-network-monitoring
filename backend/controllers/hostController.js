const zabbix = require("../services/zabbixService");

const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const MAC_RE = /^([0-9A-Fa-f]{2}([:-][0-9A-Fa-f]{2}){5}|[0-9A-Fa-f]{12})$/;

function isValidHostId(id) {
    return /^\d{1,12}$/.test(String(id || "").trim());
}

function tooLong(value, max) {
    return value !== undefined && value !== null && String(value).length > max;
}

function validateHostPayload(body, { requireIp = false } = {}) {
    const b = body || {};
    if (requireIp) {
        if (!b.ip || !IPV4_RE.test(String(b.ip).trim())) {
            return "Alamat IP wajib diisi dengan format IPv4 yang valid.";
        }
    } else if (b.ip !== undefined && b.ip !== null && String(b.ip).trim() !== "" && !IPV4_RE.test(String(b.ip).trim())) {
        return "Format alamat IP tidak valid.";
    }
    if (b.port !== undefined && b.port !== null && String(b.port).trim() !== "") {
        const portNum = Number(b.port);
        if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
            return "Port harus angka 1-65535.";
        }
    }
    if (tooLong(b.name, 120)) return "Nama perangkat maksimal 120 karakter.";
    if (tooLong(b.host, 120)) return "Host teknis / SN maksimal 120 karakter.";
    if (tooLong(b.location, 160)) return "Lokasi maksimal 160 karakter.";
    if (tooLong(b.type, 60)) return "Tipe perangkat maksimal 60 karakter.";
    if (tooLong(b.template, 120)) return "Template maksimal 120 karakter.";
    if (tooLong(b.group, 120)) return "Group maksimal 120 karakter.";
    if (tooLong(b.building, 60)) return "Gedung maksimal 60 karakter.";
    if (b.mac !== undefined && b.mac !== null && String(b.mac).trim() !== "" && !MAC_RE.test(String(b.mac).trim())) {
        return "Format MAC tidak valid (contoh AA:BB:CC:DD:EE:FF).";
    }
    return "";
}

async function getHosts(req, res) {
    try {
        const hosts = await zabbix.getHosts();
        res.status(200).json({
            success: true,
            data: hosts
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
}

async function getHost(req, res) {
    try {
        if (!isValidHostId(req.params.hostid)) {
            return res.status(400).json({ success: false, message: "Host ID tidak valid." });
        }
        const host = await zabbix.getHostDetail(req.params.hostid);

        if (!host) {
            return res.status(404).json({
                success: false,
                message: "Host tidak ditemukan"
            });
        }

        res.status(200).json({
            success: true,
            data: host
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
}

async function getPerformance(req, res) {
    try {
        if (!isValidHostId(req.params.hostid)) {
            return res.status(400).json({ success: false, message: "Host ID tidak valid." });
        }
        const performance = await zabbix.getHostPerformance(req.params.hostid);

        res.status(200).json({
            success: true,
            data: performance
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
}


async function getPerformanceHistory(req, res) {
    try {
        if (!isValidHostId(req.params.hostid)) {
            return res.status(400).json({ success: false, message: "Host ID tidak valid." });
        }
        const data = await zabbix.getHostPerformanceHistory(
            req.params.hostid,
            req.query.minutes
        );
        res.status(200).json({ success: true, data });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
}

async function getLatency(req, res) {
    try {
        const ip = String(req.query.ip || "").trim();
        if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
            return res.status(400).json({
                success: false,
                message: "Parameter ip tidak valid."
            });
        }
        const data = zabbix.getLatencyHistory(ip, req.query.seconds);
        res.status(200).json({ success: true, data });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
}

async function createHost(req, res) {
    try {
        const { name, host, ip, port, floor, location, type, template, group, building, mac } = req.body;

        const validationError = validateHostPayload(req.body, { requireIp: true });
        if (validationError) {
            return res.status(400).json({
                success: false,
                message: validationError
            });
        }

        const result = await zabbix.createHost({
            name,
            host,
            ip,
            port,
            floor,
            location,
            type,
            template,
            group,
            building,
            mac
        });

        res.status(201).json({
            success: true,
            message: `Host "${result.name}" berhasil didaftarkan ke Zabbix!`,
            data: result
        });
    } catch (err) {
        console.error("Gagal mendaftarkan host ke Zabbix:", err.message);
        res.status(500).json({
            success: false,
            message: `Gagal mendaftarkan host: ${err.message}`
        });
    }
}

async function updateHost(req, res) {
    try {
        if (!isValidHostId(req.params.hostid)) {
            return res.status(400).json({ success: false, message: "Host ID tidak valid." });
        }
        const validationError = validateHostPayload(req.body, { requireIp: false });
        if (validationError) {
            return res.status(400).json({ success: false, message: validationError });
        }
        const { name, host, location, type, floor, building, mac } = req.body || {};
        if (name !== undefined && !String(name).trim()) {
            return res.status(400).json({
                success: false,
                message: "Nama perangkat tidak boleh kosong."
            });
        }
        if (host !== undefined && !String(host).trim()) {
            return res.status(400).json({
                success: false,
                message: "Host teknis / SN tidak boleh kosong."
            });
        }

        const result = await zabbix.updateHost(req.params.hostid, {
            name,
            host,
            location,
            type,
            floor,
            building,
            mac
        });

        res.json({
            success: true,
            message: `Host "${result.name}" berhasil diperbarui.`,
            data: result
        });
    } catch (err) {
        console.error("Gagal memperbarui host:", err.message);
        res.status(400).json({
            success: false,
            message: err.message || "Gagal memperbarui host."
        });
    }
}

async function deleteHost(req, res) {
    try {
        if (!isValidHostId(req.params.hostid)) {
            return res.status(400).json({ success: false, message: "Host ID tidak valid." });
        }
        const { hostid } = req.params;
        const result = await zabbix.deleteHost(hostid);

        res.status(200).json({
            success: true,
            message: "Perangkat berhasil dihapus dari pemantauan Zabbix!",
            data: result
        });
    } catch (err) {
        console.error("Gagal menghapus host dari Zabbix:", err.message);
        res.status(500).json({
            success: false,
            message: `Gagal menghapus host: ${err.message}`
        });
    }
}

module.exports = {
    getPerformanceHistory,
    getLatency,
    getHosts,
    getHost,
    getPerformance,
    createHost,
    updateHost,
    deleteHost
};
