/**
 * Daftar gedung fakultas (untuk dropdown input/edit host).
 * id harus sama dengan "buildings[].id" di backend/config/network-map.json.
 */
export const FACULTY_BUILDINGS = [
  { id: "ft", short: "FT", label: "Fakultas Teknik" },
  { id: "fk", short: "FK", label: "Fakultas Kedokteran" },
  { id: "fkh", short: "FKH", label: "Fakultas Kedokteran Hewan" },
  { id: "feb", short: "FEB", label: "Fakultas Ekonomi & Bisnis" },
  { id: "fh", short: "FH", label: "Fakultas Hukum" },
  { id: "fisip", short: "FISIP", label: "Fakultas Ilmu Sosial & Ilmu Politik" },
  { id: "fkip", short: "FKIP", label: "Fakultas Keguruan & Ilmu Pendidikan" },
  { id: "faperta", short: "FAPERTA", label: "Fakultas Pertanian" },
];

export function findBuilding(idOrShort) {
  const key = String(idOrShort || "").trim().toLowerCase();
  if (!key) return null;
  return (
    FACULTY_BUILDINGS.find(
      (b) => b.id.toLowerCase() === key || b.short.toLowerCase() === key
    ) || null
  );
}
