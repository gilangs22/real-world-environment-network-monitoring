# Deployment — Network Monitoring Dashboard

Target: LXC Ubuntu 24.04 (`100.100.100.2`), user `gilang`, Nginx + PM2.

## 1. Prasyarat (sekali saja)

```bash
# cek akses internet keluar
curl -I https://registry.npmjs.org

# siapkan folder aplikasi
sudo mkdir -p /var/www/network-monitoring
sudo chown gilang:gilang /var/www/network-monitoring
```

## 2. Ambil source code

```bash
git clone <URL_REPO> /var/www/network-monitoring
cd /var/www/network-monitoring
```

## 3. Konfigurasi environment (JANGAN commit)

```bash
cd /var/www/network-monitoring/backend
cp .env.example .env
nano .env
```

Isi minimal untuk tahap deployment:

```env
PORT=3000
HOST=127.0.0.1
FRONTEND_ORIGIN=http://100.100.100.2
COOKIE_SECURE=false
ADMIN_USERNAME=noc-admin
ADMIN_PASSWORD_SALT=<hasil generate>
ADMIN_PASSWORD_HASH=<hasil generate>
```

Generate hash admin:

```bash
npm run set-admin-password -- "password-kuat-minimal-14-karakter"
```

## 4. Install dependency & build

```bash
cd /var/www/network-monitoring/backend
npm ci --omit=dev

cd /var/www/network-monitoring/frontend
npm ci
npm run build
```

Jika `vite build` kehabisan RAM (server 2 GB), build di laptop lalu kirim:

```bash
# dari laptop (PowerShell)
scp -r frontend/dist gilang@100.100.100.2:/var/www/network-monitoring/frontend/
```

## 5. Jalankan backend dengan PM2

```bash
cd /var/www/network-monitoring
pm2 start deploy/ecosystem.config.js
pm2 save
pm2 startup
# jalankan perintah sudo yang dicetak PM2, lalu:
pm2 save
```

Verifikasi:

```bash
pm2 status
curl -s http://127.0.0.1:3000/api/health
```

## 6. Konfigurasi Nginx

```bash
sudo cp /var/www/network-monitoring/deploy/nginx-network-monitoring.conf \
        /etc/nginx/sites-available/network-monitoring
sudo ln -sf /etc/nginx/sites-available/network-monitoring \
            /etc/nginx/sites-enabled/network-monitoring
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

## 7. Smoke test

```bash
curl -I http://127.0.0.1/
curl -s http://127.0.0.1/api/health
curl -i http://127.0.0.1/api/auth/me   # harus 401, bukan 502
```

Dari browser: `http://100.100.100.2`

## 8. Rollback

```bash
sudo rm -f /etc/nginx/sites-enabled/network-monitoring
sudo systemctl reload nginx
pm2 delete noc-api
pm2 save
sudo rm -rf /var/www/network-monitoring
```

## Catatan

- Port `3000` hanya listen di `127.0.0.1` (tidak diekspos ke jaringan).
- `COOKIE_SECURE=true` hanya setelah HTTPS aktif.
- Zabbix/MikroTik belum dikonfigurasi di tahap ini; dashboard akan menampilkan error data sampai Tahap 5.
- Jangan jalankan `apt upgrade`, jangan ubah `sshd_config`, jangan ubah firewall tanpa izin IT.
