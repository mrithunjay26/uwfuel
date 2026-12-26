import type { FoodLogEntry, FoodLogSelection } from "@/lib/db/types";
import type { GroupOption, ItemSize, OptionGroup } from "@/lib/firebase/dining";
import type { FlatMenuItem } from "@/lib/menu/flattenMenu";
import { estimateMacros, estimateProteinGrams } from "@/lib/utils/nutrition";

export interface SideChoice {
  item: FlatMenuItem;
  quantity: number;
}

export interface MealSelection {
  sizeId: number | null;
  options: Record<number, Record<number, number>>;
  sides: SideChoice[];
}

export interface SelectionCheck {
  ok: boolean;
  missing: string[];
  over: string[];
}

export interface MealTotals {
  price: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  allergens: string[];
  caloriesIncomplete: boolean;
}

export interface ChosenOption {
  group: OptionGroup;
  option: GroupOption;
  quantity: number;
}

export const EMPTY_SELECTION: MealSelection = { sizeId: null, options: {}, sides: [] };

export const SIZE_PROMPT = "Choose a size";

const cents = (value: number) => Math.round((value + Number.EPSILON) * 100);
const oneDecimal = (value: number) => Math.round(value * 10) / 10;

export function needsChoices(item: FlatMenuItem): boolean {
  return Boolean(item.sizes?.length || item.option_groups?.length || item.pair_with?.length);
}

export function sidesFor(item: FlatMenuItem, allItems: FlatMenuItem[]): FlatMenuItem[] {
  const keys = new Set(item.pair_with ?? []);
  if (keys.size === 0) return [];
  return allItems.filter((other) => other.location_id === item.location_id && keys.has(other.category_key));
}

export function requiredCount(group: OptionGroup): number {
  return Math.min(group.min, group.options.length);
}

export function groupQuantity(selection: MealSelection, groupIndex: number): number {
  return Object.values(selection.options[groupIndex] ?? {}).reduce((sum, quantity) => sum + quantity, 0);
}

export function chosenSize(item: FlatMenuItem, selection: MealSelection): ItemSize | null {
  return item.sizes?.find((size) => size.id === selection.sizeId) ?? null;
}

export function chosenOptions(item: FlatMenuItem, selection: MealSelection): ChosenOption[] {
  return (item.option_groups ?? []).flatMap((group, index) =>
    group.options.flatMap((option) => {
      const quantity = selection.options[index]?.[option.id] ?? 0;
      return quantity > 0 ? [{ group, option, quantity }] : [];
    }),
  );
}

export function setOptionQuantity(
  item: FlatMenuItem,
  selection: MealSelection,
  groupIndex: number,
  optionId: number,
  quantity: number,
): MealSelection {
  const group = item.option_groups?.[groupIndex];
  if (!group) return selection;
  const current = selection.options[groupIndex] ?? {};
  const others = group.max === 1
    ? {}
    : Object.fromEntries(Object.entries(current).filter(([id]) => Number(id) !== optionId));
  const taken = Object.values(others).reduce((sum, count) => sum + count, 0);
  const perOption = group.allow_repeat ? group.max : 1;
  const next = Math.max(0, Math.min(quantity, perOption, group.max - taken));
  return {
    ...selection,
    options: { ...selection.options, [groupIndex]: next > 0 ? { ...others, [optionId]: next } : others },
  };
}

export function setSideQuantity(selection: MealSelection, side: FlatMenuItem, quantity: number): MealSelection {
  const exists = selection.sides.some((choice) => choice.item.unique_key === side.unique_key);
  const sides = exists
    ? selection.sides.map((choice) => (choice.item.unique_key === side.unique_key ? { ...choice, quantity } : choice))
    : [...selection.sides, { item: side, quantity }];
  return { ...selection, sides: sides.filter((choice) => choice.quantity > 0) };
}

export function validate(item: FlatMenuItem, selection: MealSelection): SelectionCheck {
  const missing: string[] = [];
  const over: string[] = [];
  if (item.sizes?.length && !chosenSize(item, selection)) missing.push(SIZE_PROMPT);
  (item.option_groups ?? []).forEach((group, index) => {
    const quantity = groupQuantity(selection, index);
    if (quantity < requiredCount(group)) missing.push(group.prompt);
    else if (quantity > group.max) over.push(group.prompt);
  });
  return { ok: missing.length === 0 && over.length === 0, missing, over };
}

interface Part {
  price: number;
  calories: number;
  caloriesKnown: boolean;
  protein: number;
  carbs?: number;
  fat?: number;
  allergens: string[];
  quantity: number;
}

function supplied(value: number | undefined): number | undefined {
  return typeof value === "number" && value > 0 ? value : undefined;
}

function basePart(item: FlatMenuItem, selection: MealSelection): Part {
  const size = chosenSize(item, selection);
  const calories = size ? size.calories ?? 0 : item.calories;
  const protein = size ? size.protein_grams : item.protein_grams;
  return {
    price: size ? size.price : item.price,
    calories,
    caloriesKnown: size ? typeof size.calories === "number" : item.calories_known !== false,
    protein: supplied(protein) ?? estimateProteinGrams(item.name, item.description, calories),
    carbs: size ? undefined : supplied(item.carbs_grams),
    fat: size ? undefined : supplied(item.fat_grams),
    allergens: item.allergens,
    quantity: 1,
  };
}

function mealParts(item: FlatMenuItem, selection: MealSelection): Part[] {
  const options = chosenOptions(item, selection).map(({ group, option, quantity }): Part => ({
    price: option.price_delta,
    calories: option.calories ?? 0,
    caloriesKnown: typeof option.calories === "number",
    protein: option.protein_grams ?? 0,
    allergens: group.kind === "removal" ? [] : option.allergens ?? [],
    quantity,
  }));
  const sides = selection.sides.map(({ item: side, quantity }): Part => ({
    price: side.price,
    calories: side.calories,
    caloriesKnown: side.calories_known !== false,
    protein: side.protein_grams,
    carbs: supplied(side.carbs_grams),
    fat: supplied(side.fat_grams),
    allergens: side.allergens,
    quantity,
  }));
  return [basePart(item, selection), ...options, ...sides];
}

function macroTotal(parts: Part[], key: "carbs" | "fat"): number {
  const listed = parts.filter((part) => part[key] !== undefined);
  const unlisted = parts.filter((part) => part[key] === undefined);
  const known = listed.reduce((sum, part) => sum + (part[key] ?? 0) * part.quantity, 0);
  const calories = unlisted.reduce((sum, part) => sum + part.calories * part.quantity, 0);
  const protein = unlisted.reduce((sum, part) => sum + part.protein * part.quantity, 0);
  return oneDecimal(known + estimateMacros(calories, protein)[key]);
}

function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, string>();
  names.forEach((name) => {
    const key = name.trim().toLowerCase();
    if (key && !seen.has(key)) seen.set(key, name.trim());
  });
  return [...seen.values()];
}

export function totals(item: FlatMenuItem, selection: MealSelection): MealTotals {
  const parts = mealParts(item, selection);
  return {
    price: parts.reduce((sum, part) => sum + cents(part.price) * part.quantity, 0) / 100,
    calories: oneDecimal(parts.reduce((sum, part) => sum + part.calories * part.quantity, 0)),
    protein: oneDecimal(parts.reduce((sum, part) => sum + part.protein * part.quantity, 0)),
    carbs: macroTotal(parts, "carbs"),
    fat: macroTotal(parts, "fat"),
    allergens: uniqueNames(parts.flatMap((part) => part.allergens)),
    caloriesIncomplete: parts.some((part) => !part.caloriesKnown),
  };
}

export function startingPrice(item: FlatMenuItem): number {
  const base = item.sizes?.length ? Math.min(...item.sizes.map((size) => size.price)) : item.price;
  const required = (item.option_groups ?? []).reduce((sum, group) => {
    const needed = requiredCount(group);
    const deltas = group.options.map((option) => cents(option.price_delta)).sort((a, b) => a - b);
    const cheapest = group.allow_repeat
      ? (deltas[0] ?? 0) * needed
      : deltas.slice(0, needed).reduce((total, delta) => total + delta, 0);
    return sum + cheapest;
  }, 0);
  return (cents(base) + required) / 100;
}

export function priceVaries(item: FlatMenuItem): boolean {
  const sizePrices = new Set((item.sizes ?? []).map((size) => cents(size.price)));
  if (sizePrices.size > 1) return true;
  return (item.option_groups ?? []).some((group) => {
    const deltas = new Set(group.options.map((option) => cents(option.price_delta)));
    if (deltas.size > 1) return true;
    return !deltas.has(0) && group.max > requiredCount(group);
  });
}

export function priceLabel(item: FlatMenuItem): string {
  const price = `$${startingPrice(item).toFixed(2)}`;
  return priceVaries(item) ? `from ${price}` : price;
}

export function caloriesLabel(calories: number, incomplete = false): string {
  if (incomplete && calories <= 0) return "cal n/a";
  return `${incomplete ? "≥ " : ""}${Math.round(calories)} cal`;
}

export function requiredPrompts(item: FlatMenuItem): string[] {
  return [
    ...(item.sizes?.length ? [SIZE_PROMPT] : []),
    ...(item.option_groups ?? []).filter((group) => requiredCount(group) > 0).map((group) => group.prompt),
  ];
}

export function selectionList(item: FlatMenuItem, selection: MealSelection): FoodLogSelection[] {
  const size = chosenSize(item, selection);
  return [
    ...(size
      ? [{
          source: "size" as const,
          group: SIZE_PROMPT,
          name: size.name,
          quantity: 1,
          price: cents(size.price) / 100,
          ...(typeof size.calories === "number" ? { calories: size.calories } : {}),
        }]
      : []),
    ...chosenOptions(item, selection).map(({ group, option, quantity }) => ({
      source: "option" as const,
      group: group.prompt,
      name: option.name,
      quantity,
      price: cents(option.price_delta) / 100,
      ...(typeof option.calories === "number" ? { calories: option.calories } : {}),
    })),
    ...selection.sides.map(({ item: side, quantity }) => ({
      source: "station" as const,
      name: side.name,
      quantity,
      price: cents(side.price) / 100,
      ...(side.calories_known === false ? {} : { calories: side.calories }),
    })),
  ];
}

export function describeSelections(selections: FoodLogSelection[]): string {
  return selections
    .map(({ source, name, quantity }) => `${source === "station" ? "+ " : ""}${quantity > 1 ? `${quantity}× ` : ""}${name}`)
    .join(", ");
}

export function buildLogEntry(
  item: FlatMenuItem,
  selection: MealSelection = EMPTY_SELECTION,
): Omit<FoodLogEntry, "logged_at"> {
  const total = totals(item, selection);
  const selections = selectionList(item, selection);
  return {
    name: item.name,
    description: selections.length > 0 ? describeSelections(selections) : item.description,
    calories: total.calories,
    protein_grams: total.protein,
    carbs_grams: total.carbs,
    fat_grams: total.fat,
    price: total.price,
    location_id: item.location_id,
    location_name: item.location_name,
    is_custom: false,
    funding_source: "dining_plan",
    ...(selections.length > 0 ? { selections } : {}),
    ...(total.caloriesIncomplete ? { calories_incomplete: true } : {}),
  };
}
