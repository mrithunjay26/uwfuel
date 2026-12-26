import type { ScheduleShiftScope, Weekday, WorkoutLogExercise, WorkoutPlanDay, WorkoutScheduleOverride } from "@/lib/db/types";
import { WEEKDAYS, fullWeek, loggerExercisesFromPlan } from "@/lib/workout/plans";
import { normName } from "@/lib/workout/exerciseSearch";

export type ScheduleOverrides = Record<string, WorkoutScheduleOverride>;
export type ScheduleSlot = Weekday | "rest";

export interface ResolvedDay {
  date: string;
  day: WorkoutPlanDay;
  shifted: boolean;
}

export interface SchedulePlan {
  plan_id?: string;
  days: WorkoutPlanDay[];
}

const mod7 = (n: number) => ((n % 7) + 7) % 7;

function parseKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function addDays(key: string, delta: number): string {
  const date = parseKey(key);
  date.setDate(date.getDate() + delta);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function weekdayIndex(key: string): number {
  return mod7(parseKey(key).getDay() + 6);
}

export function weekStart(key: string): string {
  return addDays(key, -weekdayIndex(key));
}

function restDay(date: string): WorkoutPlanDay {
  return { weekday: WEEKDAYS[weekdayIndex(date)], label: "Rest", is_rest: true, exercises: [] };
}

function shiftsFor(plan: SchedulePlan, overrides: ScheduleOverrides): WorkoutScheduleOverride[] {
  return Object.values(overrides)
    .filter((item) => item?.action === "shift" && item.slot && (!item.plan_id || !plan.plan_id || item.plan_id === plan.plan_id))
    .sort((a, b) => a.date.localeCompare(b.date));
}

interface Rotation {
  offset: number;
  onward: number;
  changedAt: string;
}

function rotationAt(plan: SchedulePlan, overrides: ScheduleOverrides, date: string): Rotation {
  let offset = 0;
  let onward = 0;
  let onwardChangedAt = "";
  let changedAt = "";
  let week = "";
  for (const item of shiftsFor(plan, overrides)) {
    if (item.date > date) break;
    if (item.scope === "day") continue;
    const itemWeek = weekStart(item.date);
    if (itemWeek !== week) { offset = onward; changedAt = onwardChangedAt; week = itemWeek; }
    offset = item.slot === "rest"
      ? mod7(offset - 1)
      : mod7(WEEKDAYS.indexOf(item.slot as Weekday) - weekdayIndex(item.date));
    changedAt = item.updated_at;
    if (item.scope === "onward") { onward = offset; onwardChangedAt = item.updated_at; }
  }
  if (weekStart(date) !== week) return { offset: onward, onward, changedAt: onwardChangedAt };
  return { offset, onward, changedAt };
}

export function resolveWorkoutDay(plan: SchedulePlan | null, overrides: ScheduleOverrides, date: string): ResolvedDay | null {
  const exact = overrides[date];
  const { offset, changedAt } = plan ? rotationAt(plan, overrides, date) : { offset: 0, changedAt: "" };

  const incoming = Object.values(overrides)
    .filter((item) => item?.action === "move" && item.moved_to === date && item.day)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  const ownShift = exact && plan ? shiftsFor(plan, { [date]: exact })[0] : undefined;

  if (!ownShift) {
    if (incoming?.day && incoming.updated_at > changedAt) return { date, day: incoming.day, shifted: true };
    if (exact && exact.action !== "shift" && exact.updated_at > changedAt) {
      if (exact.action === "replace" && exact.day) return { date, day: exact.day, shifted: true };
      if (exact.action !== "replace") return { date, day: restDay(date), shifted: true };
    }
  }

  if (!plan) return null;
  const week = fullWeek(plan.days);
  const planned = week[weekdayIndex(date)];
  if (ownShift?.slot === "rest") return { date, day: restDay(date), shifted: !planned.is_rest };
  const slot = ownShift
    ? WEEKDAYS.indexOf(ownShift.slot as Weekday)
    : mod7(weekdayIndex(date) + offset);
  const day = week[slot] ?? planned;
  return { date, day, shifted: day.weekday !== planned.weekday && !(day.is_rest && planned.is_rest) };
}

export function resolveWeek(plan: SchedulePlan | null, overrides: ScheduleOverrides, date: string): ResolvedDay[] {
  const start = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => resolveWorkoutDay(plan, overrides, addDays(start, i)))
    .filter((item): item is ResolvedDay => item !== null);
}

export type OverridePatch = Record<string, WorkoutScheduleOverride | null>;

function clearFrom(overrides: ScheduleOverrides, from: string, to: string | null): OverridePatch {
  const patch: OverridePatch = {};
  for (const [key, item] of Object.entries(overrides)) {
    const inRange = (value: string | undefined) => Boolean(value && value >= from && (!to || value <= to));
    if (inRange(key) || inRange(item?.moved_to)) patch[key] = null;
  }
  return patch;
}

export function shiftPatch(
  plan: SchedulePlan,
  overrides: ScheduleOverrides,
  date: string,
  slot: ScheduleSlot,
  scope: ScheduleShiftScope,
  now = new Date().toISOString(),
): OverridePatch {
  const patch: OverridePatch = {};
  if (scope === "day") {
    const current = overrides[date];
    if (current?.action === "shift" && current.scope !== "day") {
      let next = addDays(date, 1);
      while (overrides[next]?.action === "shift" && overrides[next].scope === "day") next = addDays(next, 1);
      const carries = current.scope === "onward" || weekStart(next) === weekStart(date);
      if (carries && overrides[next]?.action !== "shift") {
        const { offset } = rotationAt(plan, overrides, next);
        patch[next] = shiftRecord(plan, next, WEEKDAYS[mod7(weekdayIndex(next) + offset)], current.scope ?? "week", now);
      }
    }
  } else {
    Object.assign(patch, clearFrom(overrides, addDays(date, 1), scope === "week" ? addDays(weekStart(date), 6) : null));
  }
  patch[date] = shiftRecord(plan, date, slot, scope, now);
  return patch;
}

function shiftRecord(plan: SchedulePlan, date: string, slot: ScheduleSlot, scope: ScheduleShiftScope, now: string): WorkoutScheduleOverride {
  return { date, action: "shift", slot, scope, ...(plan.plan_id ? { plan_id: plan.plan_id } : {}), updated_at: now };
}

export function resetPatch(plan: SchedulePlan, overrides: ScheduleOverrides, date: string, now = new Date().toISOString()): OverridePatch {
  const start = weekStart(date);
  const patch = clearFrom(overrides, start, null);
  if (rotationAt(plan, overrides, addDays(start, -1)).onward !== 0) {
    patch[start] = shiftRecord(plan, start, "monday", "onward", now);
  }
  return patch;
}

export function applyPatch(overrides: ScheduleOverrides, patch: OverridePatch): ScheduleOverrides {
  const next = { ...overrides };
  for (const [key, value] of Object.entries(patch)) {
    if (value) next[key] = value;
    else delete next[key];
  }
  return next;
}

export function droppedDays(plan: SchedulePlan, week: ResolvedDay[]): WorkoutPlanDay[] {
  const used = new Set(week.filter((item) => !item.day.is_rest).map((item) => item.day.weekday));
  return fullWeek(plan.days).filter((day) => !day.is_rest && !used.has(day.weekday));
}

export function mergeLoggedWithDay(logged: WorkoutLogExercise[], day: WorkoutPlanDay): WorkoutLogExercise[] {
  const kept = logged.filter((exercise) => exercise.sets.length > 0);
  if (day.is_rest) return kept;
  const names = new Set(kept.map((exercise) => normName(exercise.name)));
  return [...kept, ...loggerExercisesFromPlan(day).filter((exercise) => !names.has(normName(exercise.name)))];
}
