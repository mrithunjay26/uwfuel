"use client";

import { useMemo, useState } from "react";
import { History, Plus, Search } from "lucide-react";
import { searchExercises, relDaysLabel, type ExStat } from "@/lib/workout/exerciseSearch";

export function ExerciseQuickPicker({
  directory, stats, today, onAdd, placeholder = "Search or add an exercise…",
}: {
  directory: string[];
  stats: Map<string, ExStat>;
  today: string;
  onAdd: (name: string) => void;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const results = useMemo(() => searchExercises(directory, stats, query), [directory, stats, query]);
  const trimmed = query.trim();
  const exactExists = results.some((r) => r.name.toLowerCase() === trimmed.toLowerCase());

  function pick(name: string) {
    onAdd(name);
    setQuery("");
    setOpen(false);
  }

  return (
    <div className="mt-2">
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-faint" />
        <input
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onKeyDown={(event) => { if (event.key === "Enter" && trimmed) pick(trimmed); }}
          placeholder={placeholder}
          className="w-full rounded-[10px] border border-dashed border-line-strong bg-surface py-2 pl-8 pr-3 text-[12px] text-ink outline-none focus:border-accent"
        />
      </div>
      {open && (
        <div className="thin-scrollbar mt-1.5 flex max-h-52 flex-col gap-1 overflow-y-auto rounded-[10px] border border-line bg-surface p-1">
          {trimmed && !exactExists && (
            <button onClick={() => pick(trimmed)} className="flex items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left hover:bg-surface-2">
              <Plus className="size-3.5 shrink-0 text-accent" />
              <span className="truncate text-[12px] font-semibold text-ink">Add “{trimmed}”</span>
            </button>
          )}
          {results.map((r) => (
            <button key={r.name} onClick={() => pick(r.name)} className="flex items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left hover:bg-surface-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-semibold text-ink">{r.name}</span>
                {r.lastDate && (
                  <span className="flex items-center gap-1 text-[10px] text-ink-faint">
                    <History className="size-2.5" /> {relDaysLabel(r.lastDate, today)} · {r.count}×
                  </span>
                )}
              </span>
              <Plus className="size-3.5 shrink-0 text-accent" />
            </button>
          ))}
          {results.length === 0 && !trimmed && (
            <p className="px-2.5 py-2 text-[11px] text-ink-faint">Start typing to find an exercise.</p>
          )}
        </div>
      )}
    </div>
  );
}
