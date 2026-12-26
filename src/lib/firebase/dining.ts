import { get, ref } from "firebase/database";
import { getDiningDb } from "@/lib/firebase/diningApp";
import { cacheRead, cacheReadFresh, cacheWrite } from "@/lib/offline/cache";

export interface DiningMetadata {
  last_scrape_at: string;
  last_date_key: string;
  location_count: number;
}

export interface DiningLocation {
  name: string;
  address: string;
  phone: string;
  current_status: string;
  closes_at: string;
  latitude: number | null;
  longitude: number | null;
  hours: Record<string, string>;
  location_group: string;
  updated_at: string;
}

export type MenuRole = "main" | "protein" | "side" | "dessert" | "beverage";

export type SideComponent =
  | "vegetable"
  | "starch"
  | "sauce"
  | "protein"
  | "side"
  | "dessert"
  | "beverage";

export type OptionGroupKind =
  | "entree"
  | "protein"
  | "base"
  | "side"
  | "vegetable"
  | "sauce"
  | "cheese"
  | "topping"
  | "drink_addon"
  | "variety"
  | "preparation"
  | "removal"
  | "other";

export interface ItemSize {
  id: number;
  name: string;
  price: number;
  calories?: number;
  protein_grams?: number;
}

export interface GroupOption {
  id: number;
  name: string;
  kind?: "protein" | "vegetable" | "cheese";
  price_delta: number;
  calories?: number;
  protein_grams?: number;
  allergens?: string[];
}

export interface OptionGroup {
  name: string;
  prompt: string;
  kind: OptionGroupKind;
  required: boolean;
  min: number;
  max: number;
  allow_repeat: boolean;
  options: GroupOption[];
}

export interface DiningMenuItem {
  name: string;
  description: string;
  price: number;
  calories: number;
  ingredients: string[];
  allergens: string[];
  protein_grams: number;
  order_url?: string;
  orderable?: boolean;
  calories_known?: boolean;
  sequence?: number;
  sizes?: ItemSize[];
  option_group_ids?: string[];
  component?: SideComponent;
  choices_unlisted?: true;
}

export interface DiningMenuCategory {
  category_name: string;
  menu_name?: string;
  schedule_text: string;
  role?: MenuRole;
  sequence?: number;
  pair_with?: string[];
  items: Record<string, DiningMenuItem>;
}

export interface DiningMenuLocation {
  categories?: Record<string, DiningMenuCategory>;
  option_groups?: Record<string, OptionGroup>;
  served_today?: boolean;
  service_date?: string;
  updated_at: string;
}

export type DiningMenuSnapshot = Record<string, DiningMenuLocation>;

export type DiningLocationsSnapshot = Record<string, DiningLocation>;

export function todayPacificKey(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .formatToParts(new Date())
    .reduce<Record<string, string>>((acc, p) => {
      if (p.type !== "literal") acc[p.type] = p.value;
      return acc;
    }, {});
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export async function resolveMenuDate(): Promise<{
  dateKey: string;
  isFallback: boolean;
}> {
  const today = todayPacificKey();
  const db = getDiningDb();

  try {
    const snap = await get(ref(db, `uw_dining/menus/${today}`));
    if (snap.exists()) return { dateKey: today, isFallback: false };
  } catch {}

  try {
    const meta = await getDiningMetadata();
    if (meta?.last_date_key && meta.last_date_key !== today) {
      return { dateKey: meta.last_date_key, isFallback: true };
    }
  } catch {}

  return { dateKey: today, isFallback: true };
}

export async function getDiningMetadata(): Promise<DiningMetadata | null> {
  const snap = await get(ref(getDiningDb(), "uw_dining/metadata"));
  return snap.exists() ? (snap.val() as DiningMetadata) : null;
}

async function cachedGet<T>(key: string, ttlMs: number, fetcher: () => Promise<T>): Promise<T | null> {
  const fresh = cacheReadFresh<T>(key, ttlMs);
  if (fresh !== null) return fresh;
  try {
    const value = await fetcher();
    if (value !== null && value !== undefined) cacheWrite(key, value);
    return value;
  } catch (err) {
    const stale = cacheRead<T>(key);
    if (stale !== null) return stale;
    throw err;
  }
}

const LOCATIONS_TTL = 12 * 60 * 60 * 1000;
const MENU_TTL = 6 * 60 * 60 * 1000;

export async function getDiningLocations(): Promise<DiningLocationsSnapshot> {
  const value = await cachedGet<DiningLocationsSnapshot>("dining:locations", LOCATIONS_TTL, async () => {
    const snap = await get(ref(getDiningDb(), "uw_dining/locations"));
    return snap.exists() ? (snap.val() as DiningLocationsSnapshot) : {};
  });
  return value ?? {};
}

export async function getDiningMenu(
  dateKey: string,
  locationId?: string,
): Promise<DiningMenuSnapshot | DiningMenuLocation | null> {
  const path = locationId
    ? `uw_dining/menus/${dateKey}/${locationId}`
    : `uw_dining/menus/${dateKey}`;
  return cachedGet(`dining:menu:${dateKey}${locationId ? `:${locationId}` : ""}`, MENU_TTL, async () => {
    const snap = await get(ref(getDiningDb(), path));
    if (!snap.exists()) return null;
    return snap.val() as DiningMenuSnapshot | DiningMenuLocation;
  });
}

export function isLocationOpenNow(hoursText: string | undefined): boolean | null {
  if (!hoursText) return null;
  const clean = hoursText.replace(/\s+/g, " ").trim().toUpperCase();
  if (/\bCLOSED\b/.test(clean)) return false;
  const rangeMatch = clean.match(
    /(\d{1,2}(?::\d{2})?\s*(?:AM|PM))\s*[-–]\s*(\d{1,2}(?::\d{2})?\s*(?:AM|PM))/,
  );
  if (!rangeMatch) return null;

  const toMinutes = (t: string): number => {
    const m = t.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/);
    if (!m) return 0;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2] || "0", 10);
    const ampm = m[3];
    if (ampm === "PM" && h !== 12) h += 12;
    if (ampm === "AM" && h === 12) h = 0;
    return h * 60 + min;
  };

  const openMin = toMinutes(rangeMatch[1]);
  const closeMin = toMinutes(rangeMatch[2]);

  const nowParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  })
    .formatToParts(new Date())
    .reduce<Record<string, string>>((acc, p) => {
      if (p.type !== "literal") acc[p.type] = p.value;
      return acc;
    }, {});
  const nowMinutes =
    parseInt(nowParts.hour ?? "0", 10) * 60 + parseInt(nowParts.minute ?? "0", 10);

  if (closeMin <= openMin) {
    return nowMinutes >= openMin || nowMinutes < closeMin;
  }
  return nowMinutes >= openMin && nowMinutes < closeMin;
}
