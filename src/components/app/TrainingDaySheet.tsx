"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Check, Moon } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import {
  applyPatch, droppedDays, resetPatch, resolveWeek, shiftPatch,
  type OverridePatch, type SchedulePlan, type ScheduleOverrides, type ScheduleSlot,
} from "@/lib/workout/schedule";
import { WEEKDAY_LABELS, fullWeek } from "@/lib/workout/plans";
import type { ScheduleShiftScope, WorkoutPlanDay } from "@/lib/db/types";

const SCOPES: { id: ScheduleShiftScope; label: string; hint: string }[] = [
  { id: "week", label: "Rest of week", hint: "The days after this one follow your split in order. Next week goes back to your saved plan." },
  { id: "day", label: "Only this day", hint: "Every other day stays where it is." },
  { id: "onward", label: "From now on", hint: "Your split keeps running in this new order every week." },
];

const dayName = (day: WorkoutPlanDay) => (day.is_rest ? "Rest" : day.label);

export function TrainingDaySheet({ date, dateLabel, today, plan, overrides, current, onApply, onClose }: {
  date: string;
  dateLabel: string;
  today: string;
  plan: SchedulePlan;
  overrides: ScheduleOverrides;
  current: WorkoutPlanDay;
  onApply: (patch: OverridePatch) => Promise<void>;
  onClose: () => void;
}) {
  const [slot, setSlot] = useState<ScheduleSlot | null>(null);
  const [scope, setScope] = useState<ScheduleShiftScope>("week");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trainingDays = useMemo(() => fullWeek(plan.days).filter((day) => !day.is_rest), [plan]);
  const before = useMemo(() => resolveWeek(plan, overrides, date), [plan, overrides, date]);
  const patch = useMemo(() => (slot ? shiftPatch(plan, overrides, date, slot, scope) : null), [plan, overrides, date, slot, scope]);
  const after = useMemo(() => (patch ? resolveWeek(plan, applyPatch(overrides, patch), date) : before), [plan, overrides, patch, before, date]);
  const missed = useMemo(() => (patch ? droppedDays(plan, after) : []), [plan, patch, after]);
  const currentSlot: ScheduleSlot = current.is_rest ? "rest" : current.weekday;
  const isShifted = before.some((item) => item.shifted);

  async function apply(next: OverridePatch) {
    setSaving(true);
    setError(null);
    try {
      await onApply(next);
      onClose();
    } catch {
      setError("Couldn't save the change. Check your connection and try again.");
      setSaving(false);
    }
  }

  const option = (id: ScheduleSlot, title: string, detail: string) => {
    const selected = (slot ?? currentSlot) === id;
    return (
      <button
        key={id}
        onClick={() => setSlot(id === currentSlot ? null : id)}
        aria-pressed={selected}
        className={`press flex items-center gap-2 rounded-[13px] border px-3 py-2.5 text-left ${selected ? "border-accent bg-accent-soft" : "border-line bg-surface-2"}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-bold text-ink">{title}</span>
          <span className="block truncate text-[10px] text-ink-soft">{detail}</span>
        </span>
        {id === "rest" && !selected && <Moon className="size-3.5 shrink-0 text-ink-faint" />}
        {selected && <Check className="size-4 shrink-0 text-accent" />}
      </button>
    );
  };

  return (
    <BottomSheet
      open
      onClose={onClose}
      label="Change training day"
      snapPoints={[0.9]}
      footer={
        <div className="flex gap-2">
          <button
            onClick={() => patch && void apply(patch)}
            disabled={!patch || saving}
            className="press flex-1 rounded-[13px] bg-accent py-3 text-[13px] font-bold text-accent-contrast disabled:opacity-50"
          >
            {saving ? "Saving…" : "Apply change"}
          </button>
          {isShifted && (
            <button onClick={() => void apply(resetPatch(plan, overrides, date))} disabled={saving} className="press rounded-[13px] bg-surface-3 px-4 py-3 text-[12px] font-bold text-ink-soft disabled:opacity-50">
              Back to saved plan
            </button>
          )}
        </div>
      }
    >
      <h2 className="font-display text-[18px] font-extrabold text-ink">What are you training {date === today ? "today" : `on ${dateLabel}`}?</h2>
      <p className="mt-0.5 text-[12px] text-ink-soft">Currently {dayName(current)}. Pick any day from your saved plan.</p>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {trainingDays.map((day) => option(day.weekday, day.label, `${WEEKDAY_LABELS[day.weekday]} · ${day.exercises.length} exercises`))}
        {option("rest", "Rest day", "Train again the next day")}
      </div>

      <p className="mt-4 text-[12px] font-bold text-ink">Apply to</p>
      <div className="mt-1.5 flex gap-1 rounded-[13px] bg-surface-2 p-1">
        {SCOPES.map((item) => (
          <button key={item.id} onClick={() => setScope(item.id)} aria-pressed={scope === item.id} className={`flex-1 rounded-[10px] px-1 py-2 text-[11px] font-bold transition ${scope === item.id ? "bg-accent text-accent-contrast" : "text-ink-soft"}`}>{item.label}</button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-ink-soft">{SCOPES.find((item) => item.id === scope)?.hint}</p>

      <p className="mt-4 text-[12px] font-bold text-ink">{patch ? "Your week after this change" : "Your week"}</p>
      <div className="mt-1.5 flex flex-col overflow-hidden rounded-[13px] border border-line">
        {after.map((item, index) => {
          const was = dayName(before[index].day);
          const now = dayName(item.day);
          const changed = was !== now;
          return (
            <div key={item.date} className={`flex items-center gap-2 border-t border-line px-3 py-2 text-[12px] first:border-t-0 ${item.date === date ? "bg-accent-soft/60" : ""} ${item.date < today ? "opacity-55" : ""}`}>
              <span className="w-9 shrink-0 font-bold text-ink-soft">{Object.values(WEEKDAY_LABELS)[index].slice(0, 3)}</span>
              {changed && <><span className="min-w-0 truncate text-ink-faint line-through">{was}</span><ArrowRight className="size-3 shrink-0 text-ink-faint" /></>}
              <span className={`min-w-0 truncate ${changed ? "font-extrabold text-accent-ink" : "font-semibold text-ink"}`}>{now}</span>
            </div>
          );
        })}
      </div>
      {missed.length > 0 && (
        <p className="mt-2 text-[11px] font-semibold text-warning">Not trained this week: {missed.map((day) => day.label).join(", ")}</p>
      )}
      {error && <p role="alert" className="mt-2 text-[12px] font-semibold text-danger">{error}</p>}
    </BottomSheet>
  );
}
