import { resolveCampusPlace } from "@/lib/campus/buildings";
import type { ClassSchedule, ClassStop, ScheduleTag, Weekday } from "@/lib/db/types";
import { fmtTime, toMinutes } from "@/lib/schedule/dayPlan";
import { DROPPED_PIN, NO_BUILDING, findCoordinates } from "@/lib/schedule/locations";
import { isClassStop } from "@/lib/schedule/quarters";

export const SCHEDULE_EXAMPLE = [
  "CSE 142, MWF, 9:30-10:20, KNE 130",
  "MATH 126, TTh, 1:30-2:50 PM, SMI 120",
  "Gym, Mon/Wed, 5-6 PM, IMA, gym",
  "Yoga, Sat, 9-10 AM, Green Lake, 47.6801, -122.3286, gym",
].join("\n");

export interface ScheduleEntry {
  title: string;
  days: Weekday[];
  start_time: string;
  end_time: string;
  building_label: string;
  tag: ScheduleTag;
  lat?: number;
  lng?: number;
}

export interface ScheduleProblem {
  line: number;
  text: string;
  reason: string;
}

export interface ParsedScheduleText {
  entries: ScheduleEntry[];
  problems: ScheduleProblem[];
}

export const WEEK_ORDER: Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

const SHORT_DAY: Record<Weekday, string> = {
  monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu", friday: "Fri", saturday: "Sat", sunday: "Sun",
};
const TAGS: ScheduleTag[] = ["class", "home", "gym", "club", "work", "study", "other"];
const NO_PLACE = /^(tba|tbd|arr|arranged|to be arranged|location tbd|none)$/i;
const TIME_RANGE = /(?<![\w:])(\d{1,2})(?::?(\d{2}))?\s*(am|pm|a|p)?\s*(?:-|\u2013|\u2014|to)\s*(\d{1,2})(?::?(\d{2}))?\s*(am|pm|a|p)?(?![\w:])/gi;
const DAY_WORD = "mondays?|mon|tuesdays?|tues|tue|wednesdays?|wed|thursdays?|thurs|thur|thu|fridays?|fri|saturdays?|sat|sundays?|sun";
const DAY_NAME = new RegExp(`^(?:${DAY_WORD})$`, "i");
const DAY_CODE = /^(?:th|tu|su|sa|m|t|w|r|f)+$/i;
const DAY_PAIRS: [string, Weekday][] = [
  ["th", "thursday"], ["tu", "tuesday"], ["su", "sunday"], ["sa", "saturday"],
  ["m", "monday"], ["t", "tuesday"], ["w", "wednesday"], ["r", "thursday"], ["f", "friday"],
];

function dayFromName(word: string): Weekday {
  const start = word.toLowerCase().slice(0, 3);
  return WEEK_ORDER.find((day) => day.startsWith(start)) as Weekday;
}

function daysInWord(word: string): Weekday[] | null {
  if (/^(daily|weekdays)$/i.test(word)) return WEEK_ORDER.slice(0, 5);
  if (DAY_NAME.test(word)) return [dayFromName(word)];
  if (!DAY_CODE.test(word)) return null;
  const days: Weekday[] = [];
  let rest = word.toLowerCase();
  while (rest) {
    const [code, day] = DAY_PAIRS.find(([c]) => rest.startsWith(c)) as [string, Weekday];
    days.push(day);
    rest = rest.slice(code.length);
  }
  return days;
}

function parseDays(text: string): Weekday[] | null {
  const cleaned = text.trim().replace(/[:.]+$/, "");
  const range = cleaned.match(/^([a-z]+)\s*(?:-|\u2013|to)\s*([a-z]+)$/i);
  if (range) {
    const from = daysInWord(range[1]);
    const to = daysInWord(range[2]);
    if (from?.length === 1 && to?.length === 1) {
      const a = WEEK_ORDER.indexOf(from[0]);
      const b = WEEK_ORDER.indexOf(to[0]);
      if (a < b) return WEEK_ORDER.slice(a, b + 1);
    }
  }
  const words = cleaned.split(/[\s/&+.\-\u2013]+|\band\b/i).filter(Boolean);
  if (words.length === 0) return null;
  const found = new Set<Weekday>();
  for (const word of words) {
    const days = daysInWord(word);
    if (!days) return null;
    days.forEach((day) => found.add(day));
  }
  return WEEK_ORDER.filter((day) => found.has(day));
}

function union(a: Weekday[], b: Weekday[]): Weekday[] {
  return WEEK_ORDER.filter((day) => a.includes(day) || b.includes(day));
}

const segmentsOf = (text: string) => text.split(",").map((part) => part.trim()).filter(Boolean);

function takeTrailingDays(text: string): { days: Weekday[]; rest: string[] } {
  const rest = segmentsOf(text);
  let days: Weekday[] = [];
  while (rest.length > 0) {
    const found = parseDays(rest[rest.length - 1]);
    if (!found) break;
    days = union(days, found);
    rest.pop();
  }
  if (days.length > 0 || rest.length === 0) return { days, rest };
  const words = rest[rest.length - 1].split(/\s+/);
  for (let cut = 1; cut < words.length; cut++) {
    const found = parseDays(words.slice(cut).join(" "));
    if (found) return { days: found, rest: [...rest.slice(0, -1), words.slice(0, cut).join(" ")] };
  }
  return { days, rest };
}

function takeLeadingDays(text: string): { days: Weekday[]; rest: string[] } {
  const rest = segmentsOf(text);
  let days: Weekday[] = [];
  while (rest.length > 0) {
    const found = parseDays(rest[0]);
    if (!found) break;
    days = union(days, found);
    rest.shift();
  }
  if (days.length > 0 || rest.length === 0) return { days, rest };
  const words = rest[0].split(/\s+/);
  for (let cut = words.length - 1; cut > 0; cut--) {
    const found = parseDays(words.slice(0, cut).join(" "));
    if (found) return { days: found, rest: [words.slice(cut).join(" "), ...rest.slice(1)] };
  }
  return { days, rest };
}

function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function withSuffix(hour: number, minute: number, suffix: string | undefined): number {
  if (!suffix || hour > 12) return hour * 60 + minute;
  const base = hour % 12;
  return (/^p/i.test(suffix) ? base + 12 : base) * 60 + minute;
}

function readRange(match: RegExpMatchArray): { start: number; end: number } | null {
  const [h1, m1, h2, m2] = [match[1], match[2], match[4], match[5]].map((part) => Number(part ?? 0));
  const [s1, s2] = [match[3], match[6]];
  if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) return null;

  let start: number;
  if (s1) start = withSuffix(h1, m1, s1);
  else if (s2) {
    const end = withSuffix(h2, m2, s2);
    const same = withSuffix(h1, m1, s2);
    start = same < end ? same : withSuffix(h1, m1, "am");
  } else start = (h1 >= 1 && h1 <= 6 ? h1 + 12 : h1) * 60 + m1;

  let end = withSuffix(h2, m2, s2);
  if (!s2 && end <= start && h2 < 12) end += 12 * 60;
  return { start, end };
}

function findRange(line: string): { match: RegExpMatchArray; start: number; end: number } | null {
  const found = [...line.matchAll(TIME_RANGE)].flatMap((match) => {
    const range = readRange(match);
    if (!range) return [];
    const before = line.slice(0, match.index);
    const after = line.slice((match.index ?? 0) + match[0].length);
    const alone = /(^|,)\s*$/.test(before) && /^\s*(,|$)/.test(after);
    const nearDays = takeTrailingDays(before).days.length > 0 || takeLeadingDays(after).days.length > 0;
    return [{ match, ...range, score: (alone ? 2 : 0) + (nearDays ? 1 : 0) }];
  });
  return found.sort((a, b) => b.score - a.score)[0] ?? null;
}

export function parseScheduleText(text: string): ParsedScheduleText {
  const entries: ScheduleEntry[] = [];
  const problems: ScheduleProblem[] = [];
  let heading: Weekday[] = [];

  text.split(/\r?\n/).forEach((raw, index) => {
    const spot = findCoordinates(raw);
    let line = spot.rest.replace(/[\t|;]/g, ",").replace(/^\s*[-*\u2022]\s+/, "").trim();
    if (!raw.replace(/[,\t|;]/g, "").trim()) return;
    const fail = (reason: string) => { problems.push({ line: index + 1, text: raw.trim(), reason }); };
    if (spot.kind === "invalid") { fail(spot.reason); return; }

    const alone = parseDays(line);
    if (alone) { heading = alone; return; }

    let lineDays: Weekday[] = [];
    const prefix = line.match(/^([a-z/&\s-]+):\s*(.+)$/i);
    const prefixDays = prefix ? parseDays(prefix[1]) : null;
    if (prefix && prefixDays) { lineDays = prefixDays; line = prefix[2]; }

    const range = findRange(line);
    if (!range) { fail("Add a start and end time, like 9:30-10:20."); return; }
    if (range.end <= range.start) { fail("The end time is before the start time."); return; }

    const before = takeTrailingDays(line.slice(0, range.match.index));
    let after = segmentsOf(line.slice((range.match.index ?? 0) + range.match[0].length));
    let days = union(lineDays, before.days);
    if (days.length === 0) {
      const lead = takeLeadingDays(after.join(","));
      days = lead.days;
      after = lead.rest;
    }
    if (days.length === 0) days = heading;
    if (days.length === 0) { fail("Add the days, like MWF or Tue/Thu."); return; }

    let title = before.rest.join(" ");
    if (!title) title = after.shift() ?? "";
    if (!title) { fail("Add the class name."); return; }

    let tag: ScheduleTag = "class";
    const last = after[after.length - 1]?.toLowerCase() as ScheduleTag | undefined;
    if (after.length > 1 && last && TAGS.includes(last)) { tag = last; after.pop(); }

    const label = after.join(" ");
    entries.push({
      title,
      days,
      start_time: clock(range.start),
      end_time: clock(range.end),
      building_label: (NO_PLACE.test(label) ? "" : label) || (spot.kind === "found" ? spot.name : ""),
      tag,
      ...(spot.kind === "found" ? { lat: spot.lat, lng: spot.lng } : {}),
    });
  });

  return { entries, problems };
}

export function daysLabel(days: Weekday[]): string {
  return days.map((day) => SHORT_DAY[day]).join("/");
}

export function timeLabel(entry: Pick<ScheduleEntry, "start_time" | "end_time">): string {
  return `${fmtTime(toMinutes(entry.start_time))} - ${fmtTime(toMinutes(entry.end_time))}`;
}

export function scheduleToText(schedule: ClassSchedule): string {
  const clean = (value: string) => value.replace(/[,\t|;]+/g, " ").replace(/\s+/g, " ").trim();
  const lines = new Map<string, { stop: ClassStop; days: Weekday[] }>();
  for (const day of WEEK_ORDER) {
    for (const stop of schedule[day] ?? []) {
      const key = [stop.title, stop.start_time, stop.end_time, stop.building_label, stop.lat, stop.lng].join("|");
      const line = lines.get(key) ?? { stop, days: [] };
      if (!line.days.includes(day)) line.days.push(day);
      lines.set(key, line);
    }
  }
  return [...lines.values()].map(({ stop, days }) => [
    clean(stop.title || "Class"), daysLabel(days), timeLabel(stop), clean(stop.building_label) || "TBA",
    ...(stop.lat != null && stop.lng != null ? [`${stop.lat.toFixed(6)}, ${stop.lng.toFixed(6)}`] : []),
  ].join(", ")).join("\n");
}

export interface ImportOptions {
  mode: "add" | "replace";
  quarter: string;
  newId?: () => string;
  savedPlaces?: { label: string; lat: number | null; lng: number | null }[];
}

export function applyImport(existing: ClassSchedule | null, entries: ScheduleEntry[], options: ImportOptions): ClassSchedule {
  const newId = options.newId ?? (() => crypto.randomUUID());
  const out: ClassSchedule = {};
  for (const day of WEEK_ORDER) {
    const stops = (existing?.[day] ?? []).filter((stop) => options.mode === "add" || !isClassStop(stop));
    for (const entry of entries) {
      if (!entry.days.includes(day)) continue;
      const typed = entry.lat != null && entry.lng != null ? { lat: entry.lat, lng: entry.lng } : null;
      const label = entry.building_label || (typed ? DROPPED_PIN : NO_BUILDING);
      const saved = options.savedPlaces?.find((place) => place.lat !== null && place.label.toLowerCase() === label.toLowerCase());
      const place = typed ?? saved ?? resolveCampusPlace(entry.building_label);
      const match = stops.findIndex((stop) => stop.title === entry.title && stop.start_time === entry.start_time
        && (stop.building_label === label || stop.building_label === NO_BUILDING));
      if (match !== -1) {
        if (place && (typed || stops[match].lat == null)) {
          stops[match] = { ...stops[match], building_label: label, lat: place.lat, lng: place.lng };
        }
        continue;
      }
      stops.push({
        id: newId(),
        title: entry.title,
        building_label: label,
        start_time: entry.start_time,
        end_time: entry.end_time,
        lat: place?.lat ?? null,
        lng: place?.lng ?? null,
        source: "import",
        tag: entry.tag,
        ...(entry.tag === "class" ? { quarter: options.quarter } : {}),
      });
    }
    if (stops.length > 0) out[day] = stops.sort((a, b) => a.start_time.localeCompare(b.start_time));
  }
  return out;
}
