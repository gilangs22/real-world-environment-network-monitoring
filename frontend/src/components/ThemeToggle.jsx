import { Moon, Sun } from "lucide-react";

import { useTheme } from "../theme/useTheme";

const OPTIONS = [
  { mode: "light", label: "Terang", icon: Sun },
  { mode: "dark", label: "Gelap", icon: Moon },
];

/**
 * Pemilih tema 2 mode: Terang / Gelap.
 * `compact` = ikon saja (Navbar / layar TV),
 * `full` = ikon + label (halaman Settings).
 */
export default function ThemeToggle({ variant = "compact", className = "" }) {
  const { mode, setMode } = useTheme();

  if (variant === "full") {
    return (
      <div
        role="group"
        aria-label="Pilih tema tampilan"
        className={`flex items-center gap-2 ${className}`}
      >
        <div className="flex rounded-lg border border-line bg-surface-2 p-1">
          {OPTIONS.map(({ mode: value, label, icon: Icon }) => {
            const active = mode === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => setMode(value)}
                aria-pressed={active}
                className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition ${
                  active
                    ? "bg-accent/10 text-accent"
                    : "text-fg-muted hover:text-fg"
                }`}
              >
                <Icon size={16} />
                {label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label="Pilih tema tampilan"
      className={`flex items-center rounded-lg border border-line bg-surface p-0.5 ${className}`}
    >
      {OPTIONS.map(({ mode: value, label, icon: Icon }) => {
        const active = mode === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => setMode(value)}
            aria-pressed={active}
            title={`Tema ${label}`}
            aria-label={`Tema ${label}`}
            className={`flex h-8 w-8 items-center justify-center rounded-md transition ${
              active
                ? "bg-accent/10 text-accent"
                : "text-fg-subtle hover:text-fg"
            }`}
          >
            <Icon size={16} />
          </button>
        );
      })}
    </div>
  );
}
