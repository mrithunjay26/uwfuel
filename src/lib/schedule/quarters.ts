import type { ClassSchedule, ClassStop, Weekday } from "@/lib/db/types";
import { currentQuarterDefaults } from "@/lib/onboarding/catalog";

const SEASONS = ["winter", "spring", "summer", "autumn"];

export type StopGroupKind = "past" | "untagged" | "current" | "other";

export interface StopGroup {
  key: string;
  kind: StopGroupKind;
  label: string;
  titles: string[];
  count: number;
}

const OTHER_KEY = "other";
const UNTAGGED_KEY = "untagged";

function dateKey(date: Date): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function rank(key: string): number {
  const [season, year] = key.split("-");
  return Number(year) * 4 + SEASONS.indexOf(season);
}

export function nextQuarter(key: string): string {
  const [season, year] = key.split("-");
  const i = SEASONS.indexOf(season) + 1;
  return i === SEASONS.length ? `${SEASONS[0]}-${Number(year) + 1}` : `${SEASONS[i]}-${year}`;
}

export function activeQuarter(now = new Date()): string {
  const { key, end } = currentQuarterDefaults(now);
  return dateKey(now) > end ? nextQuarter(key) : key;
}

export function quarterLabel(key: string): string {
  const [season, year] = key.split("-");
  return `${season.charAt(0).toUpperCase()}${season.slice(1)} ${year}`;
}

export function isClassStop(stop: Pick<ClassStop, "tag">): boolean {
  return (stop.tag ?? "class") === "class";
}

export function stopGroupKey(stop: Pick<ClassStop, "tag" | "quarter">): string {
  if (!isClassStop(stop)) return OTHER_KEY;
  return stop.quarter ?? UNTAGGED_KEY;
}

function kindOf(key: string, current: string): StopGroupKind {
  if (key === OTHER_KEY) return "other";
  if (key === UNTAGGED_KEY) return "untagged";
  return rank(key) < rank(current) ? "past" : "current";
}

function labelOf(key: string): string {
  if (key === OTHER_KEY) return "Gym, work, and other stops";
  if (key === UNTAGGED_KEY) return "Classes with no quarter saved";
  return quarterLabel(key);
}

export function scheduleGroups(schedule: ClassSchedule | null, current: string): StopGroup[] {
  const titles = new Map<string, Set<string>>();
  for (const stop of Object.values(schedule ?? {}).flatMap((stops) => stops ?? [])) {
    const key = stopGroupKey(stop);
    const set = titles.get(key) ?? new Set<string>();
    set.add(stop.title?.trim() || stop.building_label || "Untitled");
    titles.set(key, set);
  }
  const order: StopGroupKind[] = ["past", "untagged", "current", "other"];
  return [...titles.entries()]
    .map(([key, set]) => ({ key, kind: kindOf(key, current), label: labelOf(key), titles: [...set], count: set.size }))
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || (a.kind === "past" || a.kind === "current" ? rank(a.key) - rank(b.key) : 0));
}

export function removeGroups(schedule: ClassSchedule | null, keys: string[]): ClassSchedule {
  const out: ClassSchedule = {};
  for (const [day, stops] of Object.entries(schedule ?? {}) as [Weekday, ClassStop[]][]) {
    const kept = (stops ?? []).filter((stop) => !keys.includes(stopGroupKey(stop)));
    if (kept.length > 0) out[day] = kept;
  }
  return out;
}
