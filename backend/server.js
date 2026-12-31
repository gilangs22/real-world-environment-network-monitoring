require("dotenv").config();

const express = require("express");
const cors = require("cors");
const crypto = require("crypto");

const hostRoutes = require("./routes/hostRoutes");
const problemRoutes = require("./routes/problemRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const arpRoutes = require("./routes/arpRoutes");
const overviewRoutes = require("./routes/overviewRoutes");
const ipSyncRoutes = require("./routes/ipSyncRoutes");
const settingsRoutes = require("./routes/settingsRoutes");

const app = express();

// Jangan bocorkan teknologi server.
app.disable("x-powered-by");

// Percayai reverse proxy lokal (Nginx) agar req.ip & X-Forwarded-Proto terbaca benar.
app.set("trust proxy", "loopback");

app.use(cors({ origin: process.env.FRONTEND_ORIGIN || "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "100kb" }));

// Header keamanan dasar untuk semua respons API.
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
});

const sessions = new Map();
const loginAttempts = new Map();
const sessionCookie = "noc_session";
const secureCookies = process.env.COOKIE_SECURE === "true";

app.post("/api/auth/login", (req, res) => {
    const username = String(req.body?.username || "");
    const password = String(req.body?.password || "");
    if (username.length > 80 || password.length > 256) {
        return res.status(400).json({ success: false, message: "Input login tidak valid." });
    }
    const key = req.ip || "unknown";
    const attempt = loginAttempts.get(key) || { count: 0, resetAt: Date.now() + 60 * 1000, lockedUntil: 0 };
    if (attempt.lockedUntil > Date.now()) return res.status(429).json({ success: false, message: "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi." });
    if (Date.now() > attempt.resetAt) { attempt.count = 0; attempt.resetAt = Date.now() + 60 * 1000; }
    attempt.count += 1;
    if (attempt.count >= 10) attempt.lockedUntil = Date.now() + 60 * 1000;
    loginAttempts.set(key, attempt);

    const expectedUser = process.env.ADMIN_USERNAME || "";
    const expectedHash = process.env.ADMIN_PASSWORD_HASH || "";
    const salt = process.env.ADMIN_PASSWORD_SALT || "";
    if (!expectedUser || !expectedHash || !salt) return res.status(503).json({ success: false, message: "Login belum dikonfigurasi. Isi ADMIN_USERNAME, ADMIN_PASSWORD_SALT, dan ADMIN_PASSWORD_HASH di backend/.env." });
    let candidate;
    try {
        candidate = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 }).toString("hex");
    } catch (error) {
        console.error("Password verification failed:", error.message);
        return res.status(500).json({ success: false, message: "Verifikasi login gagal di server." });
    }
    const provided = Buffer.from(candidate, "hex");
    const expected = Buffer.from(expectedHash, "hex");
    const valid = username === expectedUser && provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
    if (!valid) return res.status(401).json({ success: false, message: "Username atau password salah." });

    loginAttempts.delete(key);
    const token = crypto.randomBytes(32).toString("hex");
    sessions.set(token, { username, expiresAt: Date.now() + 8 * 60 * 60 * 1000 });
    res.cookie(sessionCookie, token, { httpOnly: true, secure: secureCookies, sameSite: "lax", path: "/", maxAge: 8 * 60 * 60 * 1000 });
    res.json({ success: true, user: { username } });
});

// Bersihkan sesi kedaluwarsa & catatan login lama secara berkala.
setInterval(() => {
    const now = Date.now();
    for (const [token, session] of sessions) {
        if (!session || session.expiresAt < now) sessions.delete(token);
    }
    for (const [key, attempt] of loginAttempts) {
        if (!attempt) continue;
        const lockedUntil = attempt.lockedUntil || 0;
        const resetAt = attempt.resetAt || 0;
        if (lockedUntil < now && resetAt < now) loginAttempts.delete(key);
    }
}, 15 * 60 * 1000).unref?.();

function requireAuth(req, res, next) {
    const token = req.headers.cookie?.split(";").map(v => v.trim()).find(v => v.startsWith(`${sessionCookie}=`))?.slice(sessionCookie.length + 1);
    const session = token && sessions.get(token);
    if (!session || session.expiresAt < Date.now()) {
        if (token) sessions.delete(token);
        return res.status(401).json({ success: false, message: "Silakan login kembali." });
    }
    req.user = { username: session.username };
    next();
}

app.get("/api/auth/me", requireAuth, (req, res) => res.json({ success: true, user: req.user }));

app.post("/api/auth/logout", (req, res) => {
    const token = req.headers.cookie?.split(";").map(v => v.trim()).find(v => v.startsWith(`${sessionCookie}=`))?.slice(sessionCookie.length + 1);
    if (token) sessions.delete(token);
    res.clearCookie(sessionCookie, { httpOnly: true, secure: secureCookies, sameSite: "lax", path: "/" });
    res.json({ success: true });
});

// Health check publik untuk smoke test / monitoring (tanpa auth)
app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        status: "ok",
        uptime: Math.round(process.uptime()),
        timestamp: new Date().toISOString()
    });
});

app.use("/api", requireAuth, hostRoutes);
app.use("/api/problems", requireAuth, problemRoutes);
app.use("/api/dashboard", requireAuth, dashboardRoutes);
app.use("/api/arp", requireAuth, arpRoutes);
app.use("/api/overview", requireAuth, overviewRoutes);
app.use("/api/ip-sync", requireAuth, ipSyncRoutes);
app.use("/api/settings", requireAuth, settingsRoutes);

app.get("/", (req, res) => {
    res.json({
        message: "UWKS Network Monitoring API",
        status: "Running"
    });
});

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";

app.listen(PORT, HOST, () => {
    console.log(`Server running on http://${HOST}:${PORT}`);
});
