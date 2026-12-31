module.exports = {
  apps: [
    {
      name: "noc-api",
      cwd: "/var/www/network-monitoring/backend",
      script: "server.js",
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "400M",
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
