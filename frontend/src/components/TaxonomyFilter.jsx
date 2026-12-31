import { Search, Building2, Layers, Boxes } from "lucide-react";

/**
 * Filter bertingkat: Mode (Infra/CCTV/Client/Semua) -> Gedung -> Lantai -> cari.
 * Data taxonomy berasal dari backend (/api/arp -> taxonomy).
 */
export default function TaxonomyFilter({
  taxonomy,
  mode,
  onModeChange,
  building,
  onBuildingChange,
  floor,
  onFloorChange,
  search,
  onSearchChange,
}) {
  const modes = Array.isArray(taxonomy?.modes) ? taxonomy.modes : [];
  const buildings = (Array.isArray(taxonomy?.buildings) ? taxonomy.buildings : []).filter(
    (b) => b.count > 0
  );

  const activeBuilding = buildings.find((b) => b.id === building);
  const floors = activeBuilding?.floors || [];

  return (
    <div className="space-y-4">
      {/* MODE TABS */}
      <div className="flex flex-wrap gap-2">
        {modes.map((m) => {
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                onModeChange(m.id);
                onBuildingChange("ALL");
                onFloorChange("ALL");
              }}
              className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                active
                  ? "border-accent/40 bg-accent/15 text-accent"
                  : "border-line-strong bg-surface-2/80 text-fg-muted hover:bg-surface-3"
              }`}
            >
              <Boxes size={14} />
              {m.label}
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono ${
                  active ? "bg-accent/20 text-accent" : "bg-surface-3 text-fg-muted"
                }`}
              >
                {m.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* BUILDING + FLOOR + SEARCH */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-fg-subtle">
            <Building2 size={13} /> Gedung
          </span>
          <button
            type="button"
            onClick={() => {
              onBuildingChange("ALL");
              onFloorChange("ALL");
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              building === "ALL"
                ? "border-accent/40 bg-accent/10 text-accent"
                : "border-line-strong bg-surface-2/80 text-fg-muted hover:bg-surface-3"
            }`}
          >
            Semua
          </button>
          <div className="flex max-w-full flex-wrap gap-2">
            {buildings.map((b) => {
              const active = building === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    onBuildingChange(b.id);
                    onFloorChange("ALL");
                  }}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border-accent/40 bg-accent/10 text-accent"
                      : "border-line-strong bg-surface-2/80 text-fg-muted hover:bg-surface-3"
                  }`}
                  title={b.label}
                >
                  {b.short}
                  <span className="ml-1.5 font-mono text-[10px] text-fg-muted">{b.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-3.5 py-2">
          <Search size={15} className="text-fg-subtle" />
          <input
            type="text"
            placeholder="Cari IP / MAC / vendor..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-44 bg-transparent text-sm text-fg outline-none placeholder:text-fg-subtle sm:w-56"
          />
        </div>
      </div>

      {/* FLOOR CHIPS (muncul jika gedung dipilih & punya beberapa lantai) */}
      {activeBuilding && floors.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-fg-subtle">
            <Layers size={13} /> Lantai
          </span>
          <button
            type="button"
            onClick={() => onFloorChange("ALL")}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              floor === "ALL"
                ? "border-accent/40 bg-accent/10 text-accent"
                : "border-line-strong bg-surface-2/80 text-fg-muted hover:bg-surface-3"
            }`}
          >
            Semua Lantai
          </button>
          {floors.map((f) => {
            const active = floor === f.name;
            return (
              <button
                key={f.name}
                type="button"
                onClick={() => onFloorChange(f.name)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-accent/40 bg-accent/10 text-accent"
                    : "border-line-strong bg-surface-2/80 text-fg-muted hover:bg-surface-3"
                }`}
              >
                {f.name}
                <span className="ml-1.5 font-mono text-[10px] text-fg-muted">{f.count}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
