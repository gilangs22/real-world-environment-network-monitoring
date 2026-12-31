import axios from "axios";

const api = axios.create({
  // Production: "/api" (di-proxy oleh Nginx ke backend).
  // Bisa dioverride lewat VITE_API_BASE_URL saat build.
  baseURL: import.meta.env.VITE_API_BASE_URL || "/api",
  withCredentials: true,
});

export default api;
