import type { ScannedFood } from "@/lib/nutrition/scan";
import type { RawFood } from "./_vision";
import { lookupFood } from "./_foods";
import { bestFoodMatch, cookedQuery } from "./_match";
import { findConsensus, scalePer100, type EstimateEvidence, type NutritionReference, type Per100 } from "@/lib/nutrition/evidence";

const memo = new Map<string, { at: number; value: unknown }>();
const TTL = 10 * 60 * 1000;

function cacheGet<T>(key: string): T | undefined {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value as T;
  return undefined;
}
function cacheSet(key: string, value: unknown) {
  if (memo.size > 500) memo.clear();
  memo.set(key, { at: Date.now(), value });
}

async function fetchJson(url: string, init?: RequestInit, ms = 8000): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`Upstream ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

const num = (v: unknown) => (typeof v === "number" && isFinite(v) && v >= 0 ? v : 0);

export async function offBarcode(code: string): Promise<ScannedFood | null> {
  const gtin = code.replace(/\D/g, "");
  if (!gtin) return null;
  const key = `off:${gtin}`;
  const cached = cacheGet<ScannedFood | null>(key);
  if (cached !== undefined) return cached;

  const url = `https://world.openfoodfacts.org/api/v2/product/${gtin}.json?fields=product_name,brands,serving_size,serving_quantity,nutriments`;
  let data: { status?: number; product?: Record<string, unknown> };
  try {
    data = (await fetchJson(url)) as typeof data;
  } catch {
    return null;
  }
  if (!data || data.status !== 1 || !data.product) {
    cacheSet(key, null);
    return null;
  }
  const p = data.product;
  const n = (p.nutriments ?? {}) as Record<string, number>;
  const perServing = n["energy-kcal_serving"] != null;
  const grams = num(p.serving_quantity as number) || (perServing ? undefined : 100);
  const pick = (base: string) => (perServing ? n[`${base}_serving`] : n[`${base}_100g`]);

  const food: ScannedFood = {
    name: String(p.product_name || "Packaged food").slice(0, 80),
    brand: p.brands ? String(p.brands).split(",")[0].trim().slice(0, 40) : undefined,
    grams,
    calories: Math.round(num(pick("energy-kcal"))),
    protein: Math.round(num(pick("proteins"))),
    carbs: Math.round(num(pick("carbohydrates"))),
    fat: Math.round(num(pick("fat"))),
    servingDescription: p.serving_size ? String(p.serving_size).slice(0, 60) : perServing ? "per serving" : "per 100 g",
    source: "barcode",
    grounded: true,
  };
  cacheSet(key, food);
  return food;
}

export async function offSearch(query: string): Promise<ScannedFood[]> {
  const key = `offsearch:${query.toLowerCase()}`;
  const cached = cacheGet<ScannedFood[]>(key);
  if (cached) return cached;
  const url =
    `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}` +
    `&search_simple=1&action=process&json=1&page_size=6` +
    `&fields=product_name,brands,serving_size,serving_quantity,nutriments`;
  let products: Record<string, unknown>[] = [];
  try {
    const data = (await fetchJson(url)) as { products?: Record<string, unknown>[] };
    products = data.products ?? [];
  } catch {
    return [];
  }
  const out = products
    .map((p) => {
      const n = (p.nutriments ?? {}) as Record<string, number>;
      const perServing = n["energy-kcal_serving"] != null;
      const pick = (base: string) => (perServing ? n[`${base}_serving`] : n[`${base}_100g`]);
      return {
        name: String(p.product_name || "").slice(0, 80),
        brand: p.brands ? String(p.brands).split(",")[0].trim().slice(0, 40) : undefined,
        grams: num(p.serving_quantity as number) || (perServing ? undefined : 100),
        calories: Math.round(num(pick("energy-kcal"))),
        protein: Math.round(num(pick("proteins"))),
        carbs: Math.round(num(pick("carbohydrates"))),
        fat: Math.round(num(pick("fat"))),
        servingDescription: p.serving_size ? String(p.serving_size).slice(0, 60) : perServing ? "per serving" : "per 100 g",
        source: "search" as const,
        grounded: true,
      };
    })
    .filter((f) => f.name && f.calories > 0);
  cacheSet(key, out);
  return out;
}

interface FdcNutrients { kcal: number; protein: number; carbs: number; fat: number; }

function readFdcNutrients(food: Record<string, unknown>): FdcNutrients {
  const arr = (food.foodNutrients ?? []) as Record<string, unknown>[];
  let kcal = 0, protein = 0, carbs = 0, fat = 0;
  for (const fn of arr) {
    const name = String(fn.nutrientName ?? fn.name ?? "").toLowerCase();
    const unit = String(fn.unitName ?? "").toLowerCase();
    const value = num(fn.value ?? fn.amount);
    if (name.startsWith("energy") && (unit === "kcal" || unit === "")) kcal = kcal || value;
    else if (name.startsWith("protein")) protein = value;
    else if (name.startsWith("carbohydrate")) carbs = value;
    else if (name.startsWith("total lipid")) fat = value;
  }
  return { kcal, protein, carbs, fat };
}

async function fdcSearchRaw(query: string, dataType: string, pageSize: number): Promise<Record<string, unknown>[]> {
  const key = process.env.FDC_API_KEY;
  if (!key) return [];
  const cacheKey = `fdc:${dataType}:${pageSize}:${query.toLowerCase()}`;
  const cached = cacheGet<Record<string, unknown>[]>(cacheKey);
  if (cached) return cached;

  const url =
    `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${key}` +
    `&query=${encodeURIComponent(query)}&pageSize=${pageSize}&dataType=${encodeURIComponent(dataType)}`;
  try {
    const data = (await fetchJson(url)) as { foods?: Record<string, unknown>[] };
    const foods = data.foods ?? [];
    cacheSet(cacheKey, foods);
    return foods;
  } catch {
    return [];
  }
}

export async function fdcSearch(query: string): Promise<ScannedFood[]> {
  const foods = await fdcSearchRaw(query, "Foundation,SR Legacy,Branded", 6);
  return foods.map((f) => {
    const nut = readFdcNutrients(f);
    return {
      name: String(f.description || "Food").slice(0, 80),
      brand: f.brandName ? String(f.brandName).slice(0, 40) : undefined,
      grams: 100,
      calories: Math.round(nut.kcal),
      protein: Math.round(nut.protein),
      carbs: Math.round(nut.carbs),
      fat: Math.round(nut.fat),
      servingDescription: "per 100 g",
      source: "search" as const,
      grounded: true,
    };
  }).filter((f) => f.calories > 0);
}

const PORTION_FALLBACK = 150;

async function fdcReference(id: "usda" | "usda_survey", name: string): Promise<NutritionReference | null> {
  const foods = await fdcSearchRaw(cookedQuery(name), id === "usda" ? "Foundation,SR Legacy" : "Survey (FNDDS)", 15);
  const rows = foods
    .map((food) => ({ name: String(food.description ?? ""), nutrients: readFdcNutrients(food) }))
    .filter((row) => row.nutrients.kcal > 0);
  const hit = bestFoodMatch(name, rows, (row) => row.name);
  if (!hit) return null;
  const { kcal, protein, carbs, fat } = hit.item.nutrients;
  return { id, food: hit.item.name.slice(0, 80), exact: hit.exact, per100: { calories: kcal, protein, carbs, fat } };
}

interface CnfFood { food_code: number; food_description: string }
const CNF = "https://food-nutrition.canada.ca/api/canadian-nutrient-file";
let cnfFoods: Promise<CnfFood[]> | null = null;

function loadCnfFoods(): Promise<CnfFood[]> {
  cnfFoods ??= fetchJson(`${CNF}/food/?lang=en&type=json`, undefined, 8000)
    .then((data) => {
      if (!Array.isArray(data) || data.length === 0) throw new Error("Empty food list.");
      return data as CnfFood[];
    })
    .catch(() => { cnfFoods = null; return []; });
  return cnfFoods;
}

async function cnfReference(name: string): Promise<NutritionReference | null> {
  const hit = bestFoodMatch(name, await loadCnfFoods(), (food) => food.food_description);
  if (!hit) return null;
  const { food_code, food_description } = hit.item;
  const key = `cnf:${food_code}`;
  let per100 = cacheGet<Per100>(key);
  if (!per100) {
    const rows = await fetchJson(`${CNF}/nutrientamount/?lang=en&type=json&id=${food_code}`, undefined, 6000).catch(() => null);
    if (!Array.isArray(rows)) return null;
    const value = (id: number) => num((rows as { nutrient_name_id?: number; nutrient_value?: number }[]).find((row) => row.nutrient_name_id === id)?.nutrient_value);
    per100 = { calories: value(208), protein: value(203), carbs: value(205), fat: value(204) };
    cacheSet(key, per100);
  }
  return per100.calories > 0 ? { id: "cnf", food: food_description.slice(0, 80), exact: hit.exact, per100 } : null;
}

async function offReference(name: string): Promise<NutritionReference | null> {
  const hits = (await offSearch(name)).filter((hit) => hit.grams && hit.grams > 0);
  const hit = bestFoodMatch(name, hits, (food) => food.name);
  if (!hit) return null;
  const factor = 100 / hit.item.grams!;
  const { calories, protein, carbs, fat } = hit.item;
  return {
    id: "off",
    food: hit.item.brand ? `${hit.item.name} (${hit.item.brand})` : hit.item.name,
    exact: hit.exact,
    per100: { calories: calories * factor, protein: protein * factor, carbs: carbs * factor, fat: fat * factor },
  };
}

async function gatherReferences(name: string): Promise<{ references: NutritionReference[]; typicalPortion?: number; exactPortion: boolean }> {
  const table = lookupFood(name);
  const found = await Promise.all([
    fdcReference("usda", name),
    fdcReference("usda_survey", name),
    cnfReference(name),
  ].map((lookup) => lookup.catch(() => null)));
  const references = found.filter((ref): ref is NutritionReference => ref !== null);
  if (table) {
    references.unshift({
      id: "table", food: table.food, exact: table.exact,
      per100: { calories: table.kcal, protein: table.protein, carbs: table.carbs, fat: table.fat },
    });
  }
  if (references.filter((ref) => ref.exact).length < 2) {
    const off = await offReference(name).catch(() => null);
    if (off) references.push(off);
  }
  return { references, typicalPortion: table?.portion, exactPortion: Boolean(table?.exact) };
}

export async function groundFoods(items: RawFood[], photos: number): Promise<Omit<ScannedFood, "source">[]> {
  return Promise.all(
    items.map(async ({ gramsLow, gramsHigh, scaleCue, ...item }) => {
      const { references, typicalPortion, exactPortion } = await gatherReferences(item.name);
      const seen = num(item.grams);
      const grams = Math.round(seen || typicalPortion || PORTION_FALLBACK);
      const factor = 100 / grams;
      const ai: Per100 | null = item.calories > 0
        ? { calories: item.calories * factor, protein: item.protein * factor, carbs: item.carbs * factor, fat: item.fat * factor }
        : null;
      const { per100, agreeing } = findConsensus(ai, references);
      const evidence: EstimateEvidence = {
        ai, references, grams, photos,
        ...(seen && gramsLow ? { gramsLow } : {}),
        ...(seen && gramsHigh ? { gramsHigh } : {}),
        ...(typicalPortion && exactPortion ? { typicalPortion } : {}),
        ...(scaleCue ? { scaleCue } : {}),
        ...(item.confidence != null ? { confidence: item.confidence } : {}),
      };
      return { ...item, grams, ...(per100 ? scalePer100(per100, grams) : {}), grounded: agreeing.length > 0, evidence };
    }),
  );
}
