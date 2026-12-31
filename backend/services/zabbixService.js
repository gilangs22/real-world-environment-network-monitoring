const axios = require("axios");
const fs = require("fs");
const path = require("path");
const net = require("net");
const networkMap = require("./networkMapService");
const settingsService = require("./settingsService");
const { exec, execFile } = require("child_process");

const ZABBIX_URL = process.env.ZABBIX_URL;
const API_TOKEN = process.env.ZABBIX_API_TOKEN;

const headers = {
    "Content-Type": "application/json-rpc",
    "Authorization": `Bearer ${API_TOKEN}`
};

// In-memory cache status ping & socket real-time
// Struktur: ip → { online: boolean, lastChecked: number }
const livePingCache = new Map();

// Riwayat latency ICMP nyata (in-memory): ip → [{ clock, ms }]
const latencyHistory = new Map();
const LATENCY_WINDOW_MS = 15 * 60 * 1000;

// Hysteresis anti-flapping: satu-dua paket hilang tidak langsung mengubah status.
const PING_UP_STREAK = 2;          // 2 siklus sukses berturut-turut → online
const PING_DOWN_MS = 15000;        // tidak ada balasan ≥ 15 detik → offline
const pingState = new Map();       // ip → { online, okStreak, lastReplyAt, lossPct }

/**
 * Pemeriksaan ping cepat (sub-detik) lintas sistem operasi
 * Hanya bernilai TRUE jika terdapat nilai 'ttl=' pada respons ICMP nyata.
 * Pesan kesalahan (unreachable, timeout, 100% loss) tidak pernah memiliki ttl=.
 */
function fastPing(ip) {
    return new Promise((resolve) => {
        if (!ip || ip === "127.0.0.1" || ip === "localhost") {
            return resolve(true);
        }

        if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
            return resolve(false);
        }

        const isWin = process.platform === "win32";
        const cmd = isWin
            ? `ping -n 1 -w 400 ${ip}`
            : `ping -c 1 -W 1 ${ip}`;

        exec(cmd, { timeout: 1000 }, (error, stdout) => {
            if (error) {
                return resolve(false);
            }
            const out = (stdout || "").toLowerCase();
            // SYARAT MUTLAK: Respons ICMP nyata dari perangkat fisik SELALU mengandung 'ttl='
            if (out.includes("ttl=")) {
                return resolve(true);
            }
            return resolve(false);
        });
    });
}

/**
 * Pemeriksaan TCP Socket cepat (RouterOS API 8728, Winbox 8291, WebFig 80)
 */
function tcpCheck(ip, port, timeout = 400) {
    return new Promise((resolve) => {
        if (!ip || ip === "127.0.0.1") return resolve(true);
        const socket = new net.Socket();
        socket.setTimeout(timeout);
        socket.once("connect", () => {
            socket.destroy();
            resolve(true);
        });
        socket.once("timeout", () => {
            socket.destroy();
            resolve(false);
        });
        socket.once("error", () => {
            socket.destroy();
            resolve(false);
        });
        try {
            socket.connect(port, ip);
        } catch (e) {
            resolve(false);
        }
    });
}

/**
 * Validasi status hidup perangkat nyata secara akurat dan real-time
 */
async function checkDeviceAlive(ip, hostName = "") {
    if (!ip || ip === "127.0.0.1" || ip === "localhost") return true;

    const lower = hostName.toLowerCase();
    const isMikroTik = lower.includes("mikrotik") || lower.includes("router");

    if (isMikroTik) {
        // Router MikroTik: cukup ICMP. Port API/Winbox/Web bisa sengaja ditutup
        // oleh kebijakan firewall (mis. core router kampus), jadi tidak diwajibkan.
        return await fastPing(ip);
    }

    // Untuk Access Point / Switch / Host lainnya: ICMP Ping cepat
    return await fastPing(ip);
}

// Background poller berkala setiap 1.5 detik
let pingInFlight = null;
let hostIpCache = { at: 0, ips: [] };

function fpingStats(ips) {
    return new Promise((resolve) => {
        if (!ips || ips.length === 0) return resolve(new Map());
        // -c 3: tiga paket per target (tahan loss sesaat), -p 200: jeda 200ms.
        const args = ["-c", "3", "-p", "200", "-q", "-t", "1500", "-r", "0", ...ips];
        execFile(
            "fping",
            args,
            { timeout: 20000, maxBuffer: 2 * 1024 * 1024 },
            (error, stdout, stderr) => {
                // exit code 1 = sebagian unreachable (normal). Error lain = gagal total.
                if (error && error.code !== 1 && error.code !== 0 && !stdout && !stderr) {
                    return resolve(null);
                }
                const stats = new Map();
                // fping -c -q menulis ringkasan ke stderr; -a menulis ke stdout.
                // Gabungkan keduanya agar parsing tetap benar.
                const output = `${stdout || ""}\n${stderr || ""}`;
                output.split("\n").forEach((line) => {
                    // Format: "IP : xmt/rcv/%loss = 1/1/0%, min/avg/max = 0.35/0.35/0.35"
                    const m = line.match(
                        /^(\S+)\s*:\s*xmt\/rcv\/%loss = (\d+)\/(\d+)\/\d+%(?:, min\/avg\/max = ([\d.]+)\/([\d.]+)\/([\d.]+))?/
                    );
                    if (!m) return;
                    const ip = m[1];
                    const sent = Number(m[2]);
                    const received = Number(m[3]);
                    const avg = m[5] != null ? Number(m[5]) : null;
                    stats.set(ip, {
                        alive: received > 0,
                        sent,
                        received,
                        lossPct: sent > 0 ? Math.round(((sent - received) / sent) * 100) : 100,
                        rtt: received > 0 && Number.isFinite(avg) ? avg : null
                    });
                });
                // Tidak ada baris yang ter-parse = gagal baca, jangan anggap semua offline.
                if (stats.size === 0) return resolve(null);
                resolve(stats);
            }
        );
    });
}

async function refreshHostIpCache() {
    const zHosts = await callZabbix("host.get", {
        output: ["hostid"],
        selectInterfaces: ["ip"]
    });
    const ips = new Set();
    for (const h of (Array.isArray(zHosts) ? zHosts : [])) {
        for (const iface of (h.interfaces || [])) {
            const ip = String(iface.ip || "").trim();
            if (ip && ip !== "127.0.0.1" && ip !== "0.0.0.0") ips.add(ip);
        }
    }
    hostIpCache = { at: Date.now(), ips: Array.from(ips) };
}

async function updateAllLivePings() {
    if (pingInFlight) return pingInFlight;

    pingInFlight = (async () => {
        try {
            // Cache daftar IP 30 dtk: tidak perlu host.get tiap siklus.
            if (hostIpCache.ips.length === 0 || Date.now() - hostIpCache.at > 30000) {
                try {
                    await refreshHostIpCache();
                } catch (e) {
                    // Zabbix sementara tak terjangkau: pakai cache lama.
                }
            }

            const ips = hostIpCache.ips.slice();
            if (ips.length === 0) return;

            // Buang IP yang sudah bukan host (mis. setelah IP sync berubah).
            const ipSet = new Set(ips);
            for (const ip of livePingCache.keys()) {
                if (!ipSet.has(ip)) livePingCache.delete(ip);
            }
            for (const ip of latencyHistory.keys()) {
                if (!ipSet.has(ip)) latencyHistory.delete(ip);
            }
            for (const ip of pingState.keys()) {
                if (!ipSet.has(ip)) pingState.delete(ip);
            }

            // SATU proses fping untuk semua IP (bukan spawn ping per host).
            const stats = await fpingStats(ips);
            if (!stats) return; // gagal total: pertahankan cache lama

            const now = Date.now();
            for (const ip of ips) {
                const st = stats.get(ip) || { alive: false, rtt: null, lossPct: 100 };
                const hasPrev = pingState.has(ip);
                const prev = pingState.get(ip) || {
                    online: false,
                    okStreak: 0,
                    lastReplyAt: 0,
                    lossPct: 100
                };

                let online = prev.online;
                let okStreak = prev.okStreak;
                let lastReplyAt = prev.lastReplyAt;

                if (!hasPrev) {
                    // Pengamatan pertama: langsung ikuti hasil nyata (hindari flicker saat start).
                    online = st.alive;
                    okStreak = st.alive ? 1 : 0;
                    lastReplyAt = st.alive ? now : 0;
                } else if (st.alive) {
                    okStreak = prev.online ? 1 : prev.okStreak + 1;
                    lastReplyAt = now;
                    if (okStreak >= PING_UP_STREAK) online = true;
                } else {
                    okStreak = 0;
                    // Turun ke offline hanya bila sudah lama tidak ada balasan.
                    if (prev.online && now - (prev.lastReplyAt || 0) >= PING_DOWN_MS) {
                        online = false;
                    }
                    if (!prev.online) online = false;
                }

                const next = {
                    online,
                    okStreak,
                    lastReplyAt,
                    lossPct: Number.isFinite(st.lossPct) ? st.lossPct : 100
                };
                pingState.set(ip, next);
                livePingCache.set(ip, {
                    online,
                    lastChecked: now,
                    lastReplyAt,
                    lossPct: next.lossPct
                });

                if (st.alive && st.rtt != null) {
                    let arr = latencyHistory.get(ip);
                    if (!arr) {
                        arr = [];
                        latencyHistory.set(ip, arr);
                    }
                    arr.push({ clock: now, ms: st.rtt });
                    while (arr.length && arr[0].clock < now - LATENCY_WINDOW_MS) {
                        arr.shift();
                    }
                }
            }
        } catch (e) {
            // diamkan
        } finally {
            pingInFlight = null;
        }
    })();

    return pingInFlight;
}

function scheduleLivePings() {
    const delay = Math.max(1000, Number(settingsService.getActive().monitorMs) || 5000);
    const timer = setTimeout(async () => {
        try {
            await updateAllLivePings();
        } catch (e) {
            // diamkan
        } finally {
            scheduleLivePings();
        }
    }, delay);
    if (timer.unref) timer.unref();
}

setTimeout(() => {
    updateAllLivePings()
        .catch(() => {})
        .finally(() => scheduleLivePings());
}, 500);

async function callZabbix(method, params, id = 1) {
    try {
        const body = {
            jsonrpc: "2.0",
            method,
            params,
            id
        };

        const response = await axios.post(
            ZABBIX_URL,
            body,
            {
                headers,
                validateStatus: () => true
            }
        );

        if (response.data.error) {
            console.error(`[Zabbix API Error - ${method}]:`, response.data.error);
            throw new Error(response.data.error.data || response.data.error.message || "Zabbix API Error");
        }

        return response.data.result;

    } catch (err) {
        console.error(`Error ${method}:`, err.message);
        throw err;
    }
}

async function getHosts() {
    const rawHosts = await callZabbix(
        "host.get",
        {
            output: [
                "hostid",
                "host",
                "name",
                "status"
            ],

            selectInterfaces: [
                "interfaceid",
                "type",
                "ip",
                "dns",
                "port",
                "available"
            ],

            selectGroups: [
                "groupid",
                "name"
            ],

            selectTags: "extend",

            selectInventory: [
                "os",
                "hardware",
                "location"
            ],

            selectParentTemplates: [
                "templateid",
                "host",
                "name"
            ]
        },
        1
    );

    const hosts = Array.isArray(rawHosts) ? rawHosts : [];

    // Baca fallback config jika interface di Zabbix belum lengkap
    const configPath = path.resolve(__dirname, "../config/devices.json");
    let devicesConfig = [];
    try {
        if (fs.existsSync(configPath)) {
            devicesConfig = JSON.parse(fs.readFileSync(configPath, "utf-8"));
        }
    } catch (e) {}

    // Evaluasi status online secara instan & akurat dari livePingCache in-memory
    const enrichedHosts = hosts.map((host) => {
        const hostName = (host.name || host.host || "").toLowerCase();

        // Zabbix Server NMS SELALU ONLINE (karena koneksi API backend aktif)
        if (hostName.includes("zabbix") && !hostName.includes("mikrotik") && !hostName.includes("router")) {
            return {
                ...host,
                liveOnline: true
            };
        }

        // Cari IP: dari interface Zabbix yang bukan 127.0.0.1
        let ip = host.interfaces?.find(i => i.ip && i.ip !== "127.0.0.1")?.ip || host.interfaces?.[0]?.ip;

        // Jika IP tidak ada atau 127.0.0.1, cocokan dengan devices.json
        if (!ip || ip === "127.0.0.1") {
            const devMatch = devicesConfig.find(d => 
                (d.host && d.host.toLowerCase() === (host.host || "").toLowerCase()) ||
                (d.name && d.name.toLowerCase() === (host.name || "").toLowerCase()) ||
                (hostName.includes("mikrotik") && d.type === "Router")
            );
            if (devMatch && devMatch.ip) {
                ip = devMatch.ip;
            }
        }

        if (ip && ip !== "127.0.0.1") {
            const cached = livePingCache.get(ip);
            let isOnline;
            if (cached) {
                // Sudah ada hasil ping nyata → pakai itu.
                isOnline = cached.online === true;
            } else {
                // Cache belum terisi (mis. baru restart): jangan langsung anggap offline.
                // Fallback ke status interface Zabbix: available "1" = up, "2" = down.
                const iface = host.interfaces?.find(i => i.ip === ip);
                isOnline = iface ? String(iface.available) !== "2" : true;
            }
            return {
                ...host,
                liveOnline: isOnline
            };
        }

        // Host tanpa IP valid atau tidak terjangkau -> OFFLINE
        return {
            ...host,
            liveOnline: false
        };
    });

    return enrichedHosts.map((host) => ({
        ...host,
        ...networkMap.classifyHostLocation(host)
    }));
}

// 4 Pola gangguan yang mengotori dashboard/tidak relevan untuk demo NOC kampus
const IGNORED_PROBLEM_PATTERNS = [
    /installed packages/i,
    /packages has been changed/i,
    /icmp pinger processes over/i,
    /pemeriksaan koneksi jaringan sedang tinggi/i,
    /interface ether3/i,
    /ether3.*link down/i,
    /agent zabbix tidak merespon/i,
    /zabbix agent is not available/i
];

async function getProblems(cachedHosts) {
    let list = [];
    try {
        list = await callZabbix(
            "problem.get",
            {
                output: "extend",
                sortfield: "eventid",
                sortorder: "DESC"
            },
            2
        );
    } catch (err) {
        console.error("Error getProblems:", err.message);
    }

    // Zabbix 7.4: problem.get tidak mendukung selectHosts.
    // Ambil host lewat trigger.get berdasarkan objectid (triggerid).
    const triggerHosts = new Map();
    try {
        const triggerIds = [...new Set(
            (Array.isArray(list) ? list : [])
                .map(p => p.objectid)
                .filter(Boolean)
        )];
        if (triggerIds.length > 0) {
            const triggers = await callZabbix(
                "trigger.get",
                {
                    triggerids: triggerIds,
                    output: ["triggerid"],
                    selectHosts: ["hostid", "host", "name"]
                },
                2
            );
            for (const t of (Array.isArray(triggers) ? triggers : [])) {
                triggerHosts.set(String(t.triggerid), t.hosts?.[0] || null);
            }
        }
    } catch (err) {
        console.error("Error map trigger hosts:", err.message);
    }

    const mapped = (Array.isArray(list) ? list : []).map(p => {
        const h = triggerHosts.get(String(p.objectid));
        return {
            ...p,
            hostid: h?.hostid || p.hostid || null,
            host: h?.name || h?.host || p.host || "Node Jaringan"
        };
    });

    // Filter out 4 isu noise/tidak relevan untuk demo & operasional NOC
    const filtered = mapped.filter(p => {
        const pName = (p.name || "").toLowerCase();
        return !IGNORED_PROBLEM_PATTERNS.some(regex => regex.test(pName));
    });

    // Periksa status offline real-time dari live ICMP cache
    const hosts = cachedHosts || (await getHosts());
    const liveChecks = hosts
        .filter(host => host.liveOnline === false)
        .filter(host => !filtered.some(problem => String(problem.hostid) === String(host.hostid)))
        .map(host => {
            const ip = host.interfaces?.[0]?.ip;
            const pingState = ip ? livePingCache.get(ip) : null;
            return {
                eventid: `live-icmp-${host.hostid}`,
                hostid: host.hostid,
                host: host.name || host.host,
                name: `Koneksi fisik ping terputus (Kabel LAN/PoE terlepas)`,
                severity: "4",
                clock: Math.floor((pingState?.lastChecked || Date.now()) / 1000),
                source: "Live ICMP check"
            };
        });

    return [...liveChecks, ...filtered];
}

function computeDashboard(hosts, problems) {
    const isHostDown = (host) => {
        const hostName = (host.name || host.host || "").toLowerCase();

        // Zabbix server selalu ONLINE
        if (hostName.includes("zabbix")) return false;

        // Jika ada status liveOnline dari fastPing, gunakan secara langsung!
        if (typeof host.liveOnline === "boolean") {
            return !host.liveOnline;
        }

        const hasDownProblem = problems.some(p => {
            const matchesHost = String(p.hostid) === String(host.hostid) ||
                                (p.host || "").toLowerCase() === (host.host || "").toLowerCase();
            const pName = (p.name || "").toLowerCase();
            return matchesHost && (
                pName.includes("unavailable") ||
                pName.includes("icmp") ||
                pName.includes("down") ||
                pName.includes("unreachable") ||
                pName.includes("terputus") ||
                Number(p.severity) >= 4
            );
        });

        if (hasDownProblem) return true;

        if (host.interfaces?.[0]?.available === "2") {
            const isIcmpDevice = hostName.includes("ap") ||
                                 hostName.includes("ruijie") ||
                                 hostName.includes("switch") ||
                                 hostName.includes("cctv") ||
                                 hostName.includes("icmp");
            if (!isIcmpDevice) return true;
        }

        return false;
    };

    const totalHost = hosts.length;
    const offlineHost = hosts.filter(isHostDown).length;
    const onlineHost = Math.max(0, totalHost - offlineHost);

    return {
        totalHost,
        onlineHost,
        offlineHost,
        activeProblems: problems.length
    };
}

async function getDashboard() {
    const hosts = await getHosts();
    const problems = await getProblems(hosts);
    return computeDashboard(hosts, problems);
}

/**
 * Ambil data dashboard + host + problem dalam SATU kali fetch
 * agar tidak memanggil Zabbix berulang-ulang.
 */
async function getOverviewData() {
    const hosts = await getHosts();
    const problems = await getProblems(hosts);
    const dashboard = computeDashboard(hosts, problems);
    return { dashboard, hosts, problems };
}

async function getHostDetail(hostid) {
    const result = await callZabbix(
        "host.get",
        {
            output: "extend",

            hostids: hostid,

            selectInterfaces: "extend",

            selectGroups: "extend",

            selectInventory: "extend",

            selectTags: "extend"
        },
        1
    );

    if (!result || result.length === 0) return null;
    const h = result[0];
    const hostName = (h.name || h.host || "").toLowerCase();
    const building = networkMap.classifyHostLocation(h);
    if (hostName.includes("zabbix") && !hostName.includes("mikrotik") && !hostName.includes("router")) {
        return { ...h, ...building, liveOnline: true };
    }
    const ip = h.interfaces?.find(i => i.ip && i.ip !== "127.0.0.1")?.ip || h.interfaces?.[0]?.ip;
    const cached = ip ? livePingCache.get(ip) : null;
    let liveOnline;
    if (cached) {
        liveOnline = cached.online === true;
    } else {
        const iface = h.interfaces?.find(i => i.ip === ip);
        liveOnline = iface ? String(iface.available) !== "2" : true;
    }
    return {
        ...h,
        ...building,
        liveOnline
    };
}

function isCpuItem(item) {
    const key = String(item?.key_ || "");
    return key === "system.cpu.util" || key.startsWith("system.cpu.util[");
}

function isBpsUnit(units) {
    return ["bps", "b/s"].includes(String(units || "").toLowerCase());
}

async function getHostPerformance(hostid) {
    const result = await callZabbix(
        "item.get",
        {
            output: ["itemid", "name", "key_", "lastvalue", "units", "lastclock"],
            hostids: hostid,
            monitored: true
        },
        3
    );

    const items = Array.isArray(result) ? result : [];

    // CPU: rata-rata semua core (bukan hanya core pertama).
    const cpuItems = items.filter(isCpuItem);
    const cpuValues = cpuItems
        .map((i) => Number(i.lastvalue))
        .filter((n) => Number.isFinite(n));
    const cpuAvg = cpuValues.length
        ? cpuValues.reduce((a, b) => a + b, 0) / cpuValues.length
        : null;

    // Bandwidth: jumlahkan semua interface (in / out) yang bersatuan bps.
    const inItems = items.filter(
        (i) => String(i.key_ || "").startsWith("net.if.in[") && isBpsUnit(i.units)
    );
    const outItems = items.filter(
        (i) => String(i.key_ || "").startsWith("net.if.out[") && isBpsUnit(i.units)
    );
    const sumBps = (list) =>
        list.reduce((acc, i) => {
            const v = Number(i.lastvalue);
            return acc + (Number.isFinite(v) && v > 0 ? v : 0);
        }, 0);

    const inBps = sumBps(inItems);
    const outBps = sumBps(outItems);
    const bandwidthMbps = Number(((inBps + outBps) / 1e6).toFixed(2));

    const clocks = [...cpuItems, ...inItems, ...outItems]
        .map((i) => Number(i.lastclock))
        .filter((n) => Number.isFinite(n) && n > 0);
    const clock = clocks.length ? Math.max(...clocks) * 1000 : Date.now();

    return {
        cpu: cpuAvg != null
            ? {
                  name: "CPU rata-rata",
                  value: cpuAvg.toFixed(2),
                  unit: "%"
              }
            : null,
        networkIn: inBps > 0
            ? { name: "Total inbound", value: String(inBps), unit: "bps" }
            : null,
        networkOut: outBps > 0
            ? { name: "Total outbound", value: String(outBps), unit: "bps" }
            : null,
        bandwidthMbps,
        clock
    };
}

async function getHostPerformanceHistory(hostid, minutes = 15) {
    const mins = Math.max(1, Math.min(240, Number(minutes) || 15));
    const result = await callZabbix(
        "item.get",
        {
            output: ["itemid", "key_"],
            hostids: hostid,
            monitored: true
        },
        4
    );
    const cpuItems = (Array.isArray(result) ? result : []).filter(isCpuItem);
    if (cpuItems.length === 0) return [];

    const now = Math.floor(Date.now() / 1000);
    const hist = await callZabbix(
        "history.get",
        {
            output: "extend",
            history: 0,
            itemids: cpuItems.map((i) => i.itemid),
            time_from: now - mins * 60,
            time_till: now,
            sortfield: "clock",
            sortorder: "ASC",
            limit: 2000
        },
        5
    );

    const buckets = new Map();
    for (const row of Array.isArray(hist) ? hist : []) {
        const clock = Number(row.clock);
        const value = Number(row.value);
        if (!Number.isFinite(clock) || !Number.isFinite(value)) continue;
        const b = buckets.get(clock) || { sum: 0, count: 0 };
        b.sum += value;
        b.count += 1;
        buckets.set(clock, b);
    }

    return Array.from(buckets.entries())
        .map(([clock, b]) => ({
            clock: clock * 1000,
            value: Number((b.sum / b.count).toFixed(2))
        }))
        .sort((a, b) => a.clock - b.clock);
}

function getLatencyHistory(ip, seconds = 900) {
    const target = String(ip || "").trim();
    if (!target) return [];
    const windowSec = Math.max(30, Math.min(3600, Number(seconds) || 900));
    const cutoff = Date.now() - windowSec * 1000;
    const arr = latencyHistory.get(target) || [];
    return arr
        .filter((p) => p.clock >= cutoff)
        .map((p) => ({ clock: p.clock, ms: Number(p.ms.toFixed(2)) }));
}

async function getOrCreateHostGroup(groupName = "Fakultas Teknik") {
    const groups = await callZabbix("hostgroup.get", {
        filter: { name: [groupName] }
    });

    if (groups && groups.length > 0) {
        return groups[0].groupid;
    }

    const createResult = await callZabbix("hostgroup.create", {
        name: groupName
    });
    return createResult.groupids[0];
}

async function findTemplateId(templateName = "ICMP Ping") {
    const templates = await callZabbix("template.get", {
        filter: { host: [templateName] }
    });

    if (templates && templates.length > 0) {
        return templates[0].templateid;
    }

    const allTemplates = await callZabbix("template.get", {
        output: ["templateid", "host", "name"]
    });

    const matched = allTemplates.find(t =>
        (t.name || t.host || "").toLowerCase().includes(templateName.toLowerCase())
    );

    return matched ? matched.templateid : null;
}

/**
 * Mendaftarkan host baru ke Zabbix Server dari antarmuka Web / Tabel ARP
 */
function normalizeMac(value) {
    const hex = String(value || "").replace(/[^0-9A-Fa-f]/g, "").toUpperCase();
    if (hex.length !== 12) return "";
    return hex.match(/.{2}/g).join(":");
}

function splitBaseName(name) {
    const s = String(name || "").trim();
    const idx = s.indexOf(" \u2014 ");
    return idx >= 0 ? s.slice(0, idx).trim() : s;
}

/**
 * Zabbix 7.4 mewajibkan visible name unik. Kita bentuk "NamaDasar — Lokasi"
 * agar banyak perangkat boleh punya nama dasar sama (pembeda = lokasi/SN/IP).
 */
function composeDisplayName(base, location, ip, fallback) {
    const b = splitBaseName(base) || "Perangkat";
    const suffix =
        String(location || "").trim() ||
        String(ip || "").trim() ||
        String(fallback || "").trim();
    return suffix ? `${b} \u2014 ${suffix}` : b;
}

async function createHost(device) {
    if (!device.ip) {
        throw new Error("Alamat IP wajib diisi.");
    }

    const groupName = device.group || "Fakultas Teknik";
    const groupId = await getOrCreateHostGroup(groupName);

    const technicalHost =
        device.host || `NODE-${String(device.ip).replace(/\./g, "-")}`;
    const baseName = splitBaseName(device.name || device.host || technicalHost);
    const displayName = composeDisplayName(
        baseName,
        device.location,
        device.ip,
        technicalHost
    );

    let templateId = null;
    if (device.template) {
        templateId = await findTemplateId(device.template);
    }
    if (!templateId) {
        templateId = await findTemplateId("ICMP Ping");
    }

    const tags = [
        { tag: "NamaDasar", value: baseName },
        { tag: "Lantai", value: String(device.floor || 1) },
        { tag: "Lokasi", value: device.location || `Lantai ${device.floor || 1}` },
        { tag: "Tipe", value: device.type || "Access Point" }
    ];
    if (device.building) {
        tags.push({ tag: "Gedung", value: String(device.building) });
    }
    if (device.mac && normalizeMac(device.mac)) {
        tags.push({ tag: "MAC", value: normalizeMac(device.mac) });
    }

    // Cek apakah host sudah ada di Zabbix
    const existing = await callZabbix("host.get", {
        output: ["hostid", "host", "name"],
        selectInterfaces: ["ip"]
    });

    const byHost = existing.find(
        (h) => h.host.toLowerCase() === technicalHost.toLowerCase()
    );
    const byIp = existing.find(
        (h) => h.interfaces?.some((iface) => iface.ip === device.ip)
    );

    // Cegah menimpa host lain hanya karena SN/host teknis sama.
    if (byHost && byHost.hostid !== (byIp && byIp.hostid)) {
        const hostIp = byHost.interfaces?.[0]?.ip;
        throw new Error(
            `Host teknis / SN "${technicalHost}" sudah dipakai perangkat lain` +
                (hostIp ? ` (IP ${hostIp})` : "") +
                `. Gunakan SN yang berbeda.`
        );
    }

    const found = byIp || byHost;

    let hostid;
    if (found) {
        // Update host jika sudah ada
        await callZabbix("host.update", {
            hostid: found.hostid,
            name: displayName,
            inventory_mode: 0,
            inventory: {
                location: device.location || `Lantai ${device.floor || 1}`,
                notes: `Didaftarkan dari Tabel ARP MikroTik`
            },
            tags
        });
        hostid = found.hostid;
    } else {
        // Buat host baru. Interface mengikuti metode monitoring:
        // SNMP -> type 2 port 161, selain itu -> type 1 (Agent/ICMP) port 10050.
        const isSnmp = /snmp/i.test(String(device.template || ""));
        const iface = isSnmp
            ? {
                type: 2,
                main: 1,
                useip: 1,
                ip: device.ip,
                dns: "",
                port: "161",
                details: {
                    version: 2,
                    bulk: 1,
                    community: process.env.SNMP_COMMUNITY || "public"
                }
            }
            : {
                type: 1, // ICMP / Agent
                main: 1,
                useip: 1,
                ip: device.ip,
                dns: "",
                port: String(device.port || "10050")
            };

        const params = {
            host: technicalHost,
            name: displayName,
            interfaces: [iface],
            groups: [{ groupid: groupId }],
            inventory_mode: 0,
            inventory: {
                location: device.location || `Lantai ${device.floor || 1}`,
                notes: `Didaftarkan otomatis dari Tabel ARP MikroTik`
            },
            tags
        };

        if (templateId) {
            params.templates = [{ templateid: templateId }];
        }

        let res;
        try {
            res = await callZabbix("host.create", params);
        } catch (err) {
            const msg = String(err && err.message ? err.message : err);
            if (/same visible name|same name/i.test(msg)) {
                throw new Error(
                    `Nama "${baseName}" dengan lokasi "${device.location || "-"}" sudah dipakai perangkat lain. ` +
                    `Ubah lokasi atau nama dasar agar unik.`
                );
            }
            throw err;
        }
        hostid = res.hostids[0];
    }

    // Sinkronkan juga ke backend/config/devices.json agar konfigurasi VS Code selalu selaras
    try {
        const configPath = path.resolve(__dirname, "../config/devices.json");
        let list = [];
        if (fs.existsSync(configPath)) {
            list = JSON.parse(fs.readFileSync(configPath, "utf-8"));
        }
        const idx = list.findIndex(
            item => item.ip === device.ip || item.host === technicalHost
        );
        const entry = {
            host: technicalHost,
            name: baseName,
            ip: device.ip,
            port: String(device.port || "10050"),
            floor: Number(device.floor) || 1,
            location: device.location || `Lantai ${device.floor || 1}`,
            type: device.type || "Access Point",
            method: device.template || "ICMP Ping",
            template: device.template || "ICMP Ping",
            group: groupName
        };

        if (idx >= 0) {
            list[idx] = entry;
        } else {
            list.push(entry);
        }
        fs.writeFileSync(configPath, JSON.stringify(list, null, 2), "utf-8");
    } catch (fsErr) {
        console.warn("Peringatan: Gagal memperbarui devices.json:", fsErr.message);
    }

    return {
        hostid,
        name: baseName,
        visibleName: displayName,
        host: technicalHost,
        ip: device.ip,
        floor: device.floor || 1,
        location: device.location || `Lantai ${device.floor || 1}`
    };
}

/**
 * Perbarui data host (nama tampilan, SN/host teknis, lokasi, tipe).
 * Nama tampilan boleh sama; host teknis (SN) tetap divalidasi unik.
 */
async function updateHost(hostid, payload = {}) {
    if (!hostid) throw new Error("Host ID wajib diisi.");

    const hosts = await callZabbix("host.get", {
        hostids: [hostid],
        output: ["hostid", "host", "name"],
        selectInterfaces: ["ip"],
        selectTags: "extend",
        selectInventory: ["location"]
    });

    if (!hosts || hosts.length === 0) {
        throw new Error("Host tidak ditemukan di Zabbix.");
    }
    const current = hosts[0];

    const currentTags = Array.isArray(current.tags) ? current.tags : [];
    const tagMap = new Map(currentTags.map((t) => [t.tag, t.value]));

    // Nama dasar = nama yang diisi user (boleh sama antar perangkat).
    const baseName =
        payload.name != null
            ? splitBaseName(payload.name)
            : tagMap.get("NamaDasar") || splitBaseName(current.name);

    const location =
        payload.location != null
            ? String(payload.location).trim()
            : current.inventory?.location || "";

    const ip = current.interfaces?.[0]?.ip || "";
    const visibleName = composeDisplayName(baseName, location, ip, current.host);

    const params = { hostid, inventory_mode: 0, name: visibleName };

    // Host teknis / SN tetap divalidasi unik.
    const newHost = payload.host != null ? String(payload.host).trim() : current.host;
    if (newHost && newHost !== current.host) {
        const dup = await callZabbix("host.get", {
            output: ["hostid", "host"],
            filter: { host: [newHost] }
        });
        if (Array.isArray(dup) && dup.some((h) => String(h.hostid) !== String(hostid))) {
            throw new Error(`Host teknis / SN "${newHost}" sudah dipakai perangkat lain.`);
        }
        params.host = newHost;
    }

    params.inventory = { location };

    tagMap.set("NamaDasar", baseName);
    tagMap.set("Lokasi", location);
    if (payload.type != null) tagMap.set("Tipe", String(payload.type));
    if (payload.floor != null) tagMap.set("Lantai", String(payload.floor));
    if (payload.building != null) {
        if (String(payload.building).trim()) tagMap.set("Gedung", String(payload.building).trim());
        else tagMap.delete("Gedung");
    }
    if (payload.mac != null) {
        const mac = normalizeMac(payload.mac);
        if (mac) tagMap.set("MAC", mac);
        else tagMap.delete("MAC");
    }
    params.tags = Array.from(tagMap.entries()).map(([tag, value]) => ({ tag, value }));

    try {
        await callZabbix("host.update", params);
    } catch (err) {
        const msg = String(err && err.message ? err.message : err);
        if (/same visible name|same name/i.test(msg)) {
            throw new Error(
                `Nama "${baseName}" dengan lokasi "${location || "-"}" sudah dipakai perangkat lain. ` +
                `Ubah lokasi atau nama dasar agar unik.`
            );
        }
        throw err;
    }

    return {
        hostid: String(hostid),
        name: baseName,
        visibleName,
        host: params.host || current.host,
        ip: ip || null,
        location,
        type: payload.type || tagMap.get("Tipe") || null
    };
}

/**
 * Ubah IP satu interface host (dipakai auto-sync IP berbasis MAC).
 */
async function updateHostInterfaceIp(hostid, interfaceid, ip) {
    if (!hostid || !interfaceid || !ip) {
        throw new Error("hostid, interfaceid, dan ip wajib diisi.");
    }
    const params = {
        interfaceid,
        ip: String(ip),
        useip: 1,
        dns: ""
    };
    try {
        // Zabbix 7.x: objek interface bernama "hostinterface".
        await callZabbix("hostinterface.update", params);
    } catch (err) {
        // Fallback untuk versi lama.
        if (/Incorrect API/i.test(String(err.message || err))) {
            await callZabbix("interface.update", params);
        } else {
            throw err;
        }
    }
    return { hostid: String(hostid), interfaceid: String(interfaceid), ip: String(ip) };
}

/**
 * Menghapus host dari Zabbix Server & menyinkronkan devices.json
 */
async function deleteHost(hostid) {
    if (!hostid) {
        throw new Error("Host ID wajib diisi untuk menghapus perangkat.");
    }

    // Ambil info host dulu sebelum dihapus
    let targetHost = null;
    try {
        const hosts = await callZabbix("host.get", {
            hostids: [hostid],
            output: ["hostid", "host", "name"],
            selectInterfaces: ["ip"]
        });
        if (hosts && hosts.length > 0) {
            targetHost = hosts[0];
        }
    } catch (e) {}

    // Panggil Zabbix API host.delete
    const result = await callZabbix("host.delete", [hostid]);

    // Hapus juga dari devices.json jika ada
    if (targetHost) {
        try {
            const configPath = path.resolve(__dirname, "../config/devices.json");
            if (fs.existsSync(configPath)) {
                let list = JSON.parse(fs.readFileSync(configPath, "utf-8"));
                const targetIp = targetHost.interfaces?.[0]?.ip;
                const filtered = list.filter(
                    item =>
                        item.host !== targetHost.host &&
                        (!targetIp || item.ip !== targetIp)
                );
                fs.writeFileSync(configPath, JSON.stringify(filtered, null, 2), "utf-8");
            }
        } catch (fsErr) {
            console.warn("Peringatan: Gagal memperbarui devices.json saat delete:", fsErr.message);
        }
    }

    return result;
}

module.exports = {
    getHosts,
    getProblems,
    getDashboard,
    getOverviewData,
    getHostDetail,
    getHostPerformance,
    getHostPerformanceHistory,
    getLatencyHistory,
    createHost,
    updateHost,
    updateHostInterfaceIp,
    deleteHost
};
