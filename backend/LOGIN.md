# Konfigurasi login admin

Dari folder `backend`, jalankan `npm run set-admin-password -- "password-kuat-minimal-14-karakter"`. Salin `ADMIN_PASSWORD_SALT` dan `ADMIN_PASSWORD_HASH` yang dicetak ke `backend/.env`, tambahkan `ADMIN_USERNAME=nama-admin`, lalu restart backend. Jangan commit `.env`. Untuk deployment HTTPS, atur `COOKIE_SECURE=true` dan set `FRONTEND_ORIGIN` ke alamat frontend yang digunakan.
