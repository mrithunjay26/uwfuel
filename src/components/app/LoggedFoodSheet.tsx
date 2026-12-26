"use client";

import { useEffect, useState } from "react";
import { Check, Clock, MapPin, Pencil, Trash2, X } from "lucide-react";
import { formatMoney } from "@/lib/utils/nutrition";
import { foodGlyph } from "@/lib/menu/glyph";
import { BottomSheet } from "@/components/ui/BottomSheet";
import type { FoodLogItem } from "@/lib/hooks/useFoodLog";
import type { FoodLogEntry } from "@/lib/db/types";

interface LoggedFoodSheetProps {
  entry: FoodLogItem | null;
  onClose: () => void;
  onDelete?: (id: string) => void;
  onSave?: (id: string, patch: Partial<Omit<FoodLogEntry, "logged_at">>) => void;
}

export function LoggedFoodSheet({ entry, onClose, onDelete, onSave }: LoggedFoodSheetProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: "", calories: "", protein: "", carbs: "", fat: "", price: "", funding: "unknown" });

  useEffect(() => {
    if (entry) {
      setEditing(false);
      setDraft({
        name: entry.name,
        calories: String(Math.round(entry.calories)),
        protein: String(Math.round(entry.protein_grams)),
        carbs: String(Math.round(entry.carbs_grams ?? 0)),
        fat: String(Math.round(entry.fat_grams ?? 0)),
        price: String(entry.price ?? 0),
        funding: entry.funding_source ?? "unknown",
      });
    }
  }, [entry]);

  function saveEdit() {
    if (!entry) return;
    const calories = Math.max(0, Math.round(Number(draft.calories) || 0));
    onSave?.(entry.id, {
      ...(entry.calories_incomplete && calories !== Math.round(entry.calories) ? { calories_incomplete: false } : {}),
      name: draft.name.trim() || entry.name,
      calories,
      protein_grams: Math.max(0, Math.round(Number(draft.protein) || 0)),
      carbs_grams: Math.max(0, Math.round(Number(draft.carbs) || 0)),
      fat_grams: Math.max(0, Math.round(Number(draft.fat) || 0)),
      price: Math.max(0, Number(draft.price) || 0),
      funding_source: draft.funding as FoodLogEntry["funding_source"],
    });
    setEditing(false);
    onClose();
  }

  const carbs = entry?.carbs_grams ?? 0;
  const fat = entry?.fat_grams ?? 0;
  const cells = entry
    ? [
        { label: "Calories", value: `${entry.calories_incomplete ? "≥ " : ""}${Math.round(entry.calories)}`, unit: "", color: "text-flame" },
        { label: "Protein", value: Math.round(entry.protein_grams).toString(), unit: "g", color: "text-protein" },
        { label: "Carbs", value: Math.round(carbs).toString(), unit: "g", color: "text-carbs" },
        { label: "Fat", value: Math.round(fat).toString(), unit: "g", color: "text-fat" },
      ]
    : [];

  const footer = entry ? (
    <div className="flex gap-2">
      {editing ? (
        <>
          <button
            onClick={saveEdit}
            className="press flex flex-1 items-center justify-center gap-1.5 rounded-[14px] bg-accent py-3 text-[14px] font-bold text-accent-contrast"
          >
            <Check className="size-4" /> Save changes
          </button>
          <button
            onClick={() => setEditing(false)}
            className="press rounded-[14px] bg-surface-2 px-4 py-3 text-[14px] font-bold text-ink-soft"
          >
            Cancel
          </button>
        </>
      ) : (
        <>
          {onSave && (
            <button
              onClick={() => setEditing(true)}
              className="press flex flex-1 items-center justify-center gap-1.5 rounded-[14px] bg-surface-2 py-3 text-[14px] font-bold text-ink"
            >
              <Pencil className="size-4" /> Edit
            </button>
          )}
          {onDelete && (
            <button
              onClick={() => { onDelete(entry.id); onClose(); }}
              className="press flex flex-1 items-center justify-center gap-1.5 rounded-[14px] bg-danger/10 py-3 text-[14px] font-bold text-danger"
            >
              <Trash2 className="size-4" /> Delete
            </button>
          )}
        </>
      )}
    </div>
  ) : null;

  return (
    <BottomSheet open={entry != null} onClose={onClose} label={entry?.name} snapPoints={[0.58, 0.9]} footer={footer}>
      {entry ? (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-semibold text-ink-soft">
                {editing ? "Editing" : entry.is_custom ? "Custom food" : "Logged"}
              </span>
              {editing ? (
                <input
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  className="mt-1.5 w-full rounded-[10px] border border-line bg-surface-2 px-2.5 py-1.5 font-display text-[18px] font-extrabold text-ink outline-none focus:border-accent"
                />
              ) : (
                <h2 className="mt-1.5 flex items-center gap-2 font-display text-[20px] font-extrabold leading-tight text-ink">
                  <span aria-hidden className="text-[22px] leading-none">{foodGlyph(entry.name, entry.description)}</span>
                  {entry.name}
                </h2>
              )}
            </div>
            <button onClick={onClose} aria-label="Close" className="tap-target grid shrink-0 place-items-center rounded-full bg-surface-3 text-ink-soft">
              <X className="size-4" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
            {entry.location_name && (
              <span className="flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 font-semibold text-ink-soft">
                <MapPin className="size-3 text-accent" /> {entry.location_name}
              </span>
            )}
            <span className="flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 font-semibold text-ink-soft">
              <Clock className="size-3 text-accent" /> {formatLogTime(entry.logged_at)}
            </span>
            {entry.price > 0 && (
              <span className="ml-auto font-display text-[18px] font-extrabold text-ink">{formatMoney(entry.price)}</span>
            )}
          </div>

          {editing ? (
            <><div className="mt-4 grid grid-cols-4 gap-2">
              {([["calories", "Calories", "text-flame"], ["protein", "Protein", "text-protein"], ["carbs", "Carbs", "text-carbs"], ["fat", "Fat", "text-fat"]] as const).map(
                ([key, label, color]) => (
                  <label key={key} className="glass-panel rounded-[14px] px-2 py-2.5 text-center">
                    <input
                      type="number"
                      inputMode="numeric"
                      value={draft[key]}
                      onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                      className={`w-full bg-transparent text-center font-display text-[18px] font-extrabold outline-none ${color}`}
                    />
                    <span className="mt-0.5 block text-[10px] font-semibold text-ink-soft">{label}</span>
                  </label>
                ),
              )}
            </div><div className="mt-3 grid grid-cols-2 gap-2"><label className="text-[11px] font-bold text-ink-soft">Price<input type="number" min={0} step={0.01} value={draft.price} onChange={(e) => setDraft((d) => ({ ...d, price: e.target.value }))} className="mt-1 w-full rounded-[10px] border border-line bg-surface-2 px-3 py-2 text-[13px] text-ink outline-none" /></label><label className="text-[11px] font-bold text-ink-soft">Paid with<select value={draft.funding} onChange={(e) => setDraft((d) => ({ ...d, funding: e.target.value }))} className="mt-1 w-full rounded-[10px] border border-line bg-surface-2 px-3 py-2 text-[13px] text-ink"><option value="dining_plan">Dining Plan</option><option value="husky_card">Husky Card</option><option value="personal">Personal</option><option value="unknown">Not tracked</option></select></label></div></>
          ) : (
            <div className="mt-4 grid grid-cols-4 gap-2">
              {cells.map((m) => (
                <div key={m.label} className="glass-panel rounded-[14px] px-2 py-3 text-center">
                  <p className={`font-display text-[18px] font-extrabold ${m.color}`}>
                    {m.value}<span className="text-[11px] font-bold text-ink-faint">{m.unit}</span>
                  </p>
                  <p className="mt-0.5 text-[10px] font-semibold text-ink-soft">{m.label}</p>
                </div>
              ))}
            </div>
          )}

          {entry.selections && entry.selections.length > 0 && (
            <div className="mt-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">What you picked</p>
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {entry.selections.map((choice, index) => (
                  <li key={index} className="flex items-baseline justify-between gap-3 rounded-[12px] bg-surface-2 px-3 py-2">
                    <span className="min-w-0">
                      <span className="block text-[13px] font-bold text-ink">
                        {choice.quantity !== 1 ? `${choice.quantity}× ` : ""}{choice.name}
                      </span>
                      <span className="block text-[11px] text-ink-soft">
                        {choice.source === "station" ? "Added from the station" : choice.group}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-[11px] font-semibold text-ink-soft">
                      {choice.price > 0 && (
                        <span className="block text-ink">
                          {choice.source === "size" ? "" : "+"}{formatMoney(choice.price * choice.quantity)}
                        </span>
                      )}
                      {typeof choice.calories === "number" ? `${Math.round(choice.calories * choice.quantity)} cal` : "cal n/a"}
                    </span>
                  </li>
                ))}
              </ul>
              {entry.calories_incomplete && (
                <p className="mt-1.5 text-[11px] text-ink-soft">
                  UW doesn&apos;t publish calories for part of this meal, so the real total is higher.
                </p>
              )}
            </div>
          )}

          {entry.description && !entry.selections?.length && (
            <div className="mt-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">Description</p>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{entry.description}</p>
            </div>
          )}
        </>
      ) : null}
    </BottomSheet>
  );
}

function formatLogTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", hour12: true });
  } catch {
    return "";
  }
}
