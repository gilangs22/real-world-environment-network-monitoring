const crypto = require("crypto");

const password = process.argv[2];
if (!password || password.length < 14) {
  console.error("Gunakan password minimal 14 karakter: node scripts/setAdminPassword.js <password-kuat>");
  process.exit(1);
}
const salt = crypto.randomBytes(32).toString("hex");
const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 }).toString("hex");
console.log(`ADMIN_PASSWORD_SALT=${salt}`);
console.log(`ADMIN_PASSWORD_HASH=${hash}`);
