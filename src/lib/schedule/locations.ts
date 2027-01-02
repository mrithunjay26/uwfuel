import { CAMPUS_CENTER } from "@/lib/campus/buildings";
import type { ClassSchedule, ClassStop, Weekday } from "@/lib/db/types";
import { haversineMetres } from "@/lib/geo/distance";

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface Pin extends Coordinates {
  label: string;
}

export type CoordinateSearch =
  | { kind: "none"; rest: string }
  | { kind: "invalid"; rest: string; reason: string }
  | { kind: "found"; rest: string; lat: number; lng: number; name: string };

export const NO_BUILDING = "Location TBD";
export const DROPPED_PIN = "Dropped pin";

const FAR_METRES = 50_000;
const ONLINE = /^(online|remote|virtual|zoom|asynchronous|async)\b/i;
const MAP_HOST = /^https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.|maps\.)?google\.[a-z.]+\/(?:maps|\?)|maps\.google\.|maps\.apple\.)/i;
const PAIR = /\(?\s*(?<![\d.\-])(-?\d{1,3}\.\d{2,})\s*°?\s*([NS])?\s*[,\s]\s*(-?\d{1,3}\.\d{2,})\s*°?\s*([EW])?(?![\w.])\s*\)?/i;

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;

function signed(value: string, side: string | undefined): number {
  const number = Number(value);
  return side && /[SW]/i.test(side) ? -Math.abs(number) : number;
}

function checked(a: number, b: number): Coordinates | null {
  const [lat, lng] = Math.abs(a) > 90 && Math.abs(b) <= 90 ? [b, a] : [a, b];
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  return { lat: round6(lat), lng: round6(lng) };
}

function decode(url: string): string {
  try { return decodeURIComponent(url); } catch { return url; }
}

function fromMapLink(raw: string): (Coordinates & { name: string }) | null {
  const url = decode(raw);
  const match = url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)
    ?? url.match(/[?&](?:q|ll|query|destination|daddr|coordinate)=(?:loc:)?(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/)
    ?? url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  const spot = match && checked(Number(match[1]), Number(match[2]));
  if (!spot) return null;
  const name = url.match(/\/place\/([^/@]+)\//)?.[1].replace(/[+,]+/g, " ").replace(/\s+/g, " ").trim() ?? "";
  return { ...spot, name: /°/.test(name) || /^-?\d+\.\d+/.test(name) ? "" : name };
}

export function findCoordinates(text: string): CoordinateSearch {
  const link = text.match(/https?:\/\/\S+/)?.[0].replace(/[,.)]+$/, "");
  if (link && MAP_HOST.test(link)) {
    const rest = text.replace(link, "");
    const spot = fromMapLink(link);
    return spot
      ? { kind: "found", rest, ...spot }
      : { kind: "invalid", rest, reason: "That map link doesn't show its coordinates. Paste the numbers instead, like 47.6553, -122.3035." };
  }
  const match = text.match(PAIR);
  if (!match) return { kind: "none", rest: text };
  const rest = text.replace(match[0], " ");
  const spot = checked(signed(match[1], match[2]), signed(match[3], match[4]));
  return spot
    ? { kind: "found", rest, ...spot, name: "" }
    : { kind: "invalid", rest, reason: "Those coordinates aren't a real place. Use latitude then longitude, like 47.6553, -122.3035." };
}

export function coordinatesLabel({ lat, lng }: Coordinates): string {
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

export function farFromCampus({ lat, lng }: Coordinates): boolean {
  return haversineMetres(lat, lng, CAMPUS_CENTER.lat, CAMPUS_CENTER.lng) > FAR_METRES;
}

export function isOnline(label: string): boolean {
  return ONLINE.test(label.trim());
}

export function locationKey(title: string | undefined, label: string): string {
  return `${title ?? ""}|${label}`.trim().toLowerCase();
}

export interface UnplacedGroup {
  key: string;
  title: string;
  label: string;
  days: Weekday[];
}

const needsPlace = (stop: ClassStop) => (stop.lat == null || stop.lng == null) && !isOnline(stop.building_label);

const hasNoBuilding = (stop: ClassStop) =>
  !stop.building_label.trim() || stop.building_label === NO_BUILDING || stop.building_label === stop.title;

export function unplacedGroups(schedule: ClassSchedule): UnplacedGroup[] {
  const groups = new Map<string, UnplacedGroup>();
  const days: Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
  for (const day of days) {
    for (const stop of schedule[day] ?? []) {
      if (!needsPlace(stop)) continue;
      const key = locationKey(stop.title, stop.building_label);
      const group = groups.get(key) ?? {
        key,
        title: stop.title || stop.building_label || "Untitled",
        label: hasNoBuilding(stop) ? "" : stop.building_label,
        days: [],
      };
      if (!group.days.includes(day)) group.days.push(day);
      groups.set(key, group);
    }
  }
  return [...groups.values()];
}

export function placeGroups(schedule: ClassSchedule, keys: string[], pin: Pin): ClassSchedule {
  const out: ClassSchedule = {};
  for (const [day, stops] of Object.entries(schedule) as [Weekday, ClassStop[] | undefined][]) {
    if (!stops) continue;
    out[day] = stops.map((stop) => (needsPlace(stop) && keys.includes(locationKey(stop.title, stop.building_label))
      ? { ...stop, lat: pin.lat, lng: pin.lng, building_label: hasNoBuilding(stop) ? pin.label || DROPPED_PIN : stop.building_label }
      : stop));
  }
  return out;
}
