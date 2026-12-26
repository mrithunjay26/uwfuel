import type { DiningLocation } from "@/lib/firebase/dining";

export function pacificWeekday(): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "long" }).format(new Date());
}

export function locationHoursText(loc: DiningLocation, weekday: string): string | undefined {
  return loc.hours?.[weekday] ?? loc.closes_at ?? undefined;
}
