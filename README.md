# NOC Campus Network Monitoring

Real-time network operations dashboard for a university campus — combining **Zabbix**, **MikroTik ARP/SNMP**, and a custom **React + Express** stack into one operator-friendly NOC.

![Monitoring Display](docs/screenshots/monitoring-dark.svg)

> Internal campus project. Demo data and screenshots are sanitized — no real credentials or student data.

## Highlights

- **Live device health** — ICMP probing with 3-packet sampling, hysteresis, and a 15-second offline grace period to prevent status flapping.
- **ARP inventory** — read MikroTik ARP tables over SNMP, classify devices by building/floor/VLAN, and promote an entry to a Zabbix host.
- **IP synchronization by MAC** — access points use DHCP; hosts are bound by MAC so IP changes are followed automatically.
- **Faculty topology** — Router → Switch → Access Point per faculty, with automatic rotation for wall displays.
- **NOC TV mode** — large-format display with availability, service status, live issues, CPU/bandwidth charts, and ICMP latency.
- **Two themes** — dark and light, with a token-based design system.
- **Monitoring presets** — Hemat / Normal / Cepat presets for ICMP, SNMP/ARP, and IP sync intervals.
- **Admin authentication** — scrypt password hashing, HttpOnly session cookies, login rate limiting, and protected APIs.

## Architecture

```mermaid
flowchart LR
    U[Browser / NOC TV] --> N[Nginx]
    N -->|static| F[React SPA]
    N -->|/api| A[Express API]
    A --> Z[Zabbix API]
    A --> R[MikroTik Core Router]
    R -->|SNMP| ARP[(ARP table)]
    A --> DB[(MariaDB / Zabbix)]
```

The Express API aggregates Zabbix hosts/problems and MikroTik ARP data into a single cached overview endpoint, then the SPA polls it at a configurable interval.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS 4, Recharts, Lucide |
| Backend | Node.js, Express 5, Axios |
| Monitoring | Zabbix API, SNMP (MikroTik ARP) |
| Infrastructure | Nginx, PM2, MariaDB |
| Tooling | oxlint, npm audit |

## Screenshots

| Dashboard | Hosts & ARP |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.svg) | ![Hosts](docs/screenshots/hosts.svg) |

| Topology | Monitoring (Light) |
|---|---|
| ![Topology](docs/screenshots/topology.svg) | ![Monitoring Light](docs/screenshots/monitoring-light.svg) |

| Login | Settings |
|---|---|
| ![Login](docs/screenshots/login.svg) | ![Settings](docs/screenshots/settings.svg) |

> These are placeholders. Replace them with real screenshots in `docs/screenshots/` (see the guide there).

## Getting Started

### Prerequisites

- Node.js 20+
- Zabbix server with API access
- MikroTik router with SNMP read access
- Nginx + PM2 (for production)

### Backend

```bash
cd backend
cp .env.example .env
cp config/devices.example.json config/devices.json
cp config/network-map.example.json config/network-map.json
npm install
npm run set-admin-password -- "strong-password-min-14-chars"
# copy ADMIN_PASSWORD_SALT/HASH into .env
npm start
```

`devices.json` and `network-map.json` are environment-specific and intentionally ignored by git.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

For production:

```bash
npm run build
```

Serve `frontend/dist` with Nginx and proxy `/api` to the Express server.

## Security Notes

- All `/api` routes require an authenticated session.
- Passwords are stored as scrypt hashes; session cookies are `HttpOnly` and `SameSite=Lax`.
- Login attempts are rate-limited.
- Input validation for host creation/update and numeric host IDs.
- Production dependencies passed `npm audit` with zero known vulnerabilities at the time of writing.
- Never commit `.env`, device inventories, or ARP logs. Use the provided example files.

## Project Structure

```
backend/
  config/            example device & network-map configs
  controllers/       REST controllers
  routes/            Express routes
  services/          Zabbix, SNMP/ARP, IP sync, settings, overview
frontend/
  src/components/    reusable UI (HostTable, topology, theme toggle, …)
  src/pages/         Dashboard, Hosts, Monitoring Display, Login
  src/settings/      monitoring presets context
  src/theme/         dark/light theme provider
deploy/              Nginx + PM2 examples
docs/screenshots/    portfolio screenshots
```

## Role

Built during an internship with the campus IT team (TIM IT) — from requirements and UI design to Zabbix/SNMP integration, deployment, and operational hardening.

## License

Academic / portfolio project. Add an explicit license (e.g., MIT) before redistributing.
