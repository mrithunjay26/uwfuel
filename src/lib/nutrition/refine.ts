import type { EstimateEvidence, Verdict } from "@/lib/nutrition/evidence";
import type { ScannedFood } from "@/lib/nutrition/scan";

export interface RefineItem {
  ref: number;
  name: string;
  grams?: number;
  calories: number;
}

export interface RefinableFood {
  id: string;
  name: string;
  servings: number;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  qty: string;
  price: number;
  servingDescription?: string;
  evidence?: EstimateEvidence;
  portionSet?: boolean;
  range?: { low: number; high: number; verdict: Verdict };
}

export interface RefineChange {
  id: string;
  kind: "added" | "removed" | "portion" | "swapped";
  name: string;
  detail: string;
}

export interface RefineResult<T> {
  foods: T[];
  changes: RefineChange[];
}

const MIN_SHIFT = 0.05;
const MIN_GRAMS = 5;

const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const trim = (value: number) => Math.round(value * 100) / 100;
const servingsText = (value: number) => `${trim(value)} serving${trim(value) === 1 ? "" : "s"}`;

export function toRefineItems(foods: RefinableFood[]): RefineItem[] {
  return foods.flatMap((food, index) => (food.name.trim() ? [{
    ref: index + 1,
    name: food.name.trim().slice(0, 80),
    ...(food.grams > 0 ? { grams: Math.round(food.grams * food.servings) } : {}),
    calories: Math.round(food.calories * food.servings),
  }] : []));
}

function scaleTo<T extends RefinableFood>(food: T, factor: number, update?: ScannedFood): { food: T; detail: string } {
  if (food.grams <= 0) {
    const servings = Math.max(0.05, trim(food.servings * factor));
    return { food: { ...food, servings }, detail: `${servingsText(food.servings)} to ${servingsText(servings)}` };
  }
  const before = Math.round(food.grams * food.servings);
  const grams = Math.max(1, Math.round(before * factor));
  const scale = food.servings * factor;
  const description = update?.servingDescription ?? `${grams} g`;
  const evidence = food.evidence && (update?.evidence ?? food.evidence);
  return {
    food: {
      ...food,
      grams,
      servings: 1,
      calories: Math.round(food.calories * scale),
      protein: Math.round(food.protein * scale),
      carbs: Math.round(food.carbs * scale),
      fat: Math.round(food.fat * scale),
      price: trim(food.price * food.servings),
      servingDescription: description,
      qty: description,
      portionSet: false,
      ...(evidence ? { evidence } : {}),
      ...(food.range ? { range: { ...food.range, low: Math.round(food.range.low * scale), high: Math.round(food.range.high * scale) } } : {}),
    },
    detail: `${before} g to ${grams} g`,
  };
}

function portionFactor(food: RefinableFood, next: ScannedFood): number {
  if (food.grams > 0) {
    const before = food.grams * food.servings;
    const after = next.grams ?? 0;
    return after > 0 && Math.abs(after - before) >= Math.max(MIN_GRAMS, before * MIN_SHIFT) ? after / before : 1;
  }
  const before = food.calories * food.servings;
  const ai = next.evidence?.ai ? (next.evidence.ai.calories * next.evidence.grams) / 100 : next.calories;
  return before > 0 && ai > 0 && Math.abs(ai / before - 1) >= MIN_SHIFT ? ai / before : 1;
}

export function mergeRefined<T extends RefinableFood>(current: T[], incoming: ScannedFood[], make: (food: ScannedFood) => T): RefineResult<T> {
  const next = new Map<number, ScannedFood>();
  const fresh: ScannedFood[] = [];
  const open = (index: number) => Boolean(current[index]?.name.trim()) && !next.has(index);

  for (const food of incoming) {
    const index = (food.ref ?? 0) - 1;
    if (open(index)) next.set(index, food);
    else fresh.push(food);
  }
  const added = fresh.filter((food) => {
    const index = current.findIndex((item, i) => open(i) && key(item.name) === key(food.name));
    if (index === -1) return true;
    next.set(index, food);
    return false;
  });

  const foods: T[] = [];
  const changes: RefineChange[] = [];
  current.forEach((food, index) => {
    if (!food.name.trim()) { foods.push(food); return; }
    const update = next.get(index);
    if (!update) {
      changes.push({ id: food.id, kind: "removed", name: food.name, detail: "" });
      return;
    }
    if (key(update.name) !== key(food.name)) {
      const swapped = { ...make(update), id: food.id, price: trim(food.price * food.servings) };
      foods.push(swapped);
      changes.push({ id: food.id, kind: "swapped", name: swapped.name, detail: `was ${food.name}` });
      return;
    }
    const factor = portionFactor(food, update);
    if (factor === 1) { foods.push(food); return; }
    const scaled = scaleTo(food, factor, update);
    foods.push(scaled.food);
    changes.push({ id: food.id, kind: "portion", name: food.name, detail: scaled.detail });
  });
  for (const food of added) {
    const item = make(food);
    foods.push(item);
    changes.push({ id: item.id, kind: "added", name: item.name, detail: item.grams > 0 ? `${item.grams} g` : "" });
  }
  return { foods, changes };
}

const PORTION_NOTES: Record<string, number> = { "half eaten": 0.5, "larger portion": 1.25, "smaller portion": 0.75 };

export function applyPortionNote<T extends RefinableFood>(current: T[], note: string): RefineResult<T> {
  const factor = PORTION_NOTES[key(note)];
  if (!factor) return { foods: current, changes: [] };
  const changes: RefineChange[] = [];
  const foods = current.map((food) => {
    if (!food.name.trim()) return food;
    const scaled = scaleTo(food, factor);
    changes.push({ id: food.id, kind: "portion", name: food.name, detail: scaled.detail });
    return scaled.food;
  });
  return { foods, changes };
}

export function refineInstruction(items: RefineItem[], note: string, description?: string): string {
  return [
    "This is a CORRECTION to an estimate you already gave, not a new scan.",
    description ? `The meal was first described as: ${JSON.stringify(description)}.` : "",
    `The current list is: ${JSON.stringify(items)}.`,
    `The person who ate the meal now says: ${JSON.stringify(note)}.`,
    "Their words are AUTHORITATIVE. They override the photos, the description, and the current list.",
    'Return the COMPLETE updated list in "items", and apply what they said so the list visibly changes.',
    'Give every food that is already on the list its "ref" number, as an extra number field on that item.',
    "Foods they did not mention: copy the name, grams, and calories exactly as they are on the list.",
    'Foods they say are missing: add them without a "ref", even if no photo shows them, with a realistic weight.',
    "Foods they say are not there, or that they did not eat: leave them out.",
    "Foods they say are really something else: keep the ref and give the corrected name.",
    "If they say a portion is larger, smaller, or a given amount: change grams and calories to match. If they give no amount, change it by about a quarter.",
    "If they only ate part of the meal: scale the grams and calories of every food they mean.",
    'If they mention extra oil, butter, sauce, or dressing: add it as its own food, such as "ranch dressing" at 30 grams.',
    "If they say there was none: remove it from the list, or rename the food to its plain version.",
  ].filter(Boolean).join(" ");
}
