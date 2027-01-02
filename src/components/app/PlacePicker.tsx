"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Building2, MapPin, Search, Star } from "lucide-react";
import { coordinatesLabel, findCoordinates } from "@/lib/schedule/locations";

export interface PlaceOption {
  label: string;
  lat: number | null;
  lng: number | null;
  origin: "saved" | "schedule" | "campus" | "coordinates";
  savedId?: string;
  search?: string;
}

const ORIGIN_LABEL: Record<Exclude<PlaceOption["origin"], "coordinates">, string> = {
  saved: "Saved",
  schedule: "In your week",
  campus: "UW buildings",
};

export function PlacePicker({
  options,
  onPick,
  onManual,
  autoFocus = true,
  compact = false,
}: {
  options: PlaceOption[];
  onPick: (p: PlaceOption) => void;
  onManual?: (text: string) => void;
  autoFocus?: boolean;
  compact?: boolean;
}) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (autoFocus) inputRef.current?.focus(); }, [autoFocus]);

  const q = query.trim().toLowerCase();
  const spot = findCoordinates(query);
  const matches = useMemo(() => {
    const list = q ? options.filter((o) => o.label.toLowerCase().includes(q) || o.search?.split(" ").some((word) => word.startsWith(q))) : options;
    return list.slice(0, 40);
  }, [options, q]);

  const groups: Exclude<PlaceOption["origin"], "coordinates">[] = ["saved", "schedule", "campus"];

  return (
    <div className="mt-2 rounded-[12px] border border-line bg-surface p-2">
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-faint" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Building, saved place, or coordinates"
          placeholder="Search, or paste coordinates"
          className="w-full rounded-[10px] border border-line bg-surface-2 py-2 pl-8 pr-3 text-[13px] text-ink outline-none focus:border-accent"
        />
      </div>

      <div className={`thin-scrollbar mt-2 overflow-y-auto ${compact ? "max-h-[120px]" : "max-h-[190px]"}`}>
        {spot.kind === "found" ? (
          <button
            onClick={() => onPick({ label: spot.name, lat: spot.lat, lng: spot.lng, origin: "coordinates" })}
            className="press flex w-full items-center gap-2 rounded-[10px] bg-accent-soft px-3 py-2 text-left text-[12.5px] font-bold text-accent-ink"
          >
            <MapPin className="size-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">Use {spot.name ? `${spot.name} · ` : ""}{coordinatesLabel(spot)}</span>
          </button>
        ) : spot.kind === "invalid" ? (
          <p role="alert" className="px-1 py-2 text-[12px] font-semibold text-danger">{spot.reason}</p>
        ) : matches.length === 0 && !onManual ? (
          <p className="px-1 py-2 text-[12px] text-ink-soft">No match. Tap the map, or paste coordinates.</p>
        ) : matches.length === 0 ? (
          <button
            onClick={() => onManual?.(query.trim())}
            disabled={!query.trim()}
            className="press w-full rounded-[10px] bg-surface-2 px-3 py-2 text-left text-[12px] font-semibold text-ink disabled:opacity-40"
          >
            Use “{query.trim() || "…"}” as a custom place
          </button>
        ) : (
          groups.map((origin) => {
            const rows = matches.filter((m) => m.origin === origin);
            if (rows.length === 0) return null;
            return (
              <div key={origin} className="mb-1.5">
                <p className="px-1 py-1 text-[9px] font-bold uppercase tracking-wide text-ink-faint">{ORIGIN_LABEL[origin]}</p>
                {rows.map((p, i) => (
                  <button
                    key={`${origin}-${i}`}
                    onClick={() => onPick(p)}
                    className="press flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left hover:bg-surface-2"
                  >
                    {origin === "saved"
                      ? <Star className="size-3.5 shrink-0 fill-current text-accent" />
                      : <Building2 className="size-3.5 shrink-0 text-ink-faint" />}
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink">{p.label}</span>
                    {p.lat != null && <MapPin className="size-3 shrink-0 text-success" />}
                  </button>
                ))}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
