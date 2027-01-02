import type { ClassSchedule, ClassStop, Weekday } from "@/lib/db/types";

const DAY_CODES: Record<string, Weekday> = { MO: "monday", TU: "tuesday", WE: "wednesday", TH: "thursday", FR: "friday", SA: "saturday", SU: "sunday" };

function unfold(text: string) { return text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/); }
function valueOf(lines: string[], key: string) {
  const line = lines.find((item) => item.startsWith(`${key}:`) || item.startsWith(`${key};`));
  return line?.slice(line.indexOf(":") + 1).replace(/\\,/g, ",").replace(/\\n/g, " ").trim() ?? "";
}
const WEEK: Weekday[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function dateOf(raw: string): Date | null {
  const match = raw.match(/(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map((part) => Number(part ?? 0));
  return raw.endsWith("Z")
    ? new Date(Date.UTC(year, month - 1, day, hour, minute))
    : new Date(year, month - 1, day, hour, minute);
}
function timeOf(raw: string) {
  const date = /T\d{4}/.test(raw) ? dateOf(raw) : null;
  if (!date) return "";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
function shiftDays(days: Weekday[], startRaw: string): Weekday[] {
  const start = dateOf(startRaw);
  if (!start || !startRaw.endsWith("Z")) return days;
  const shift = start.getDay() - start.getUTCDay();
  return days.map((day) => WEEK[(WEEK.indexOf(day) + shift + 7) % 7]);
}
function hasEnded(startRaw: string, rule: string, now: Date): boolean {
  const until = rule.match(/UNTIL=([^;]+)/)?.[1];
  if (rule && !until) return false;
  const last = dateOf(until ?? startRaw);
  return last !== null && last.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

export function parseIcsSchedule(text: string, now = new Date()): ClassSchedule {
  const lines = unfold(text);
  const events: string[][] = [];
  let current: string[] | null = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") current = [];
    else if (line === "END:VEVENT" && current) { events.push(current); current = null; }
    else current?.push(line);
  }
  const schedule: ClassSchedule = {};
  events.forEach((event, index) => {
    const startRaw = valueOf(event, "DTSTART");
    const endRaw = valueOf(event, "DTEND");
    const rule = valueOf(event, "RRULE");
    if (hasEnded(startRaw, rule, now)) return;
    const byDay = rule.match(/BYDAY=([^;]+)/)?.[1]?.split(",").map((code) => DAY_CODES[code]).filter(Boolean) ?? [];
    const start = dateOf(startRaw);
    const days = byDay.length ? shiftDays(byDay, startRaw) : start ? [WEEK[start.getDay()]] : [];
    const stop: ClassStop = {
      id: valueOf(event, "UID") || `ics-${index}`,
      title: valueOf(event, "SUMMARY") || "Class",
      building_label: valueOf(event, "LOCATION") || "Location TBD",
      start_time: timeOf(startRaw),
      end_time: timeOf(endRaw),
      lat: null,
      lng: null,
      source: "ics",
    };
    if (!stop.start_time || !stop.end_time) return;
    days.forEach((day) => { (schedule[day] ||= []).push({ ...stop, id: `${stop.id}-${day}` }); });
  });
  Object.values(schedule).forEach((stops) => stops?.sort((a, b) => a.start_time.localeCompare(b.start_time)));
  return schedule;
}
