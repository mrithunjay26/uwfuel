export interface Per100 {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export type ReferenceId = "table" | "usda" | "usda_survey" | "cnf" | "off";

export interface NutritionReference {
  id: ReferenceId;
  food: string;
  per100: Per100;
  exact: boolean;
}

export interface EstimateEvidence {
  ai: Per100 | null;
  references: NutritionReference[];
  grams: number;
  gramsLow?: number;
  gramsHigh?: number;
  typicalPortion?: number;
  scaleCue?: string;
  confidence?: number;
  photos: number;
}

export type Verdict = "confirmed" | "plausible" | "check";

export interface SourceRow {
  key: string;
  label: string;
  food: string;
  calories: number;
  agrees: boolean;
}

export interface Assessment {
  verdict: Verdict;
  low: number;
  high: number;
  sources: SourceRow[];
  warnings: string[];
  supporting: number;
}

export const REFERENCE_LABELS: Record<ReferenceId, string> = {
  table: "UW Fuel food table",
  usda: "USDA lab data",
  usda_survey: "USDA food survey",
  cnf: "Canadian Nutrient File",
  off: "Open Food Facts",
};

const AGREE = 0.25;
const CONFLICT = 0.35;
const NO_ENERGY_CHECK = /\b(beer|wine|cocktail|liquor|vodka|whiskey|rum|gin|tequila|margarita|cider|sake|soju|seltzer|coffee|tea)\b/i;

export function relativeGap(a: number, b: number): number {
  const top = Math.max(a, b);
  return top > 0 ? Math.abs(a - b) / top : 0;
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

function averageOf(items: Per100[]): Per100 {
  const mean = (key: keyof Per100) => items.reduce((sum, item) => sum + item[key], 0) / items.length;
  return { calories: mean("calories"), protein: mean("protein"), carbs: mean("carbs"), fat: mean("fat") };
}

export interface Consensus {
  per100: Per100 | null;
  agreeing: NutritionReference[];
}

export function findConsensus(ai: Per100 | null, references: NutritionReference[]): Consensus {
  const usable = references.filter((ref) => ref.per100.calories > 0);
  const exact = usable.filter((ref) => ref.exact);
  const pool = exact.length ? exact : usable;
  if (pool.length === 0) return { per100: ai, agreeing: [] };

  const values = pool.map((ref) => ref.per100.calories);
  let center = median(values);
  if (values.length === 2 && ai && relativeGap(values[0], values[1]) > AGREE) {
    center = relativeGap(values[0], ai.calories) <= relativeGap(values[1], ai.calories) ? values[0] : values[1];
  }
  if (exact.length === 0 && ai && relativeGap(center, ai.calories) > CONFLICT) return { per100: ai, agreeing: [] };

  const near = pool.filter((ref) => relativeGap(ref.per100.calories, center) <= AGREE);
  const blend = near.length ? near : [pool.reduce((best, ref) => (
    relativeGap(ref.per100.calories, center) < relativeGap(best.per100.calories, center) ? ref : best
  ))];
  const per100 = averageOf(blend.map((ref) => ref.per100));
  return { per100, agreeing: usable.filter((ref) => relativeGap(ref.per100.calories, per100.calories) <= AGREE) };
}

export function scalePer100(per100: Per100, grams: number): Per100 {
  const factor = grams / 100;
  return {
    calories: Math.round(per100.calories * factor),
    protein: Math.round(per100.protein * factor),
    carbs: Math.round(per100.carbs * factor),
    fat: Math.round(per100.fat * factor),
  };
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function assessEstimate(input: {
  name: string;
  evidence: EstimateEvidence;
  grams: number;
  portionSet?: boolean;
  campus?: { name: string; calories: number } | null;
}): Assessment | null {
  const { evidence, name, portionSet, campus } = input;
  const grams = Math.max(1, input.grams);
  const { per100, agreeing } = findConsensus(evidence.ai, evidence.references);
  if (!per100) return null;

  const kcalFor = (item: Per100) => Math.round((item.calories * grams) / 100);
  const calories = kcalFor(per100);
  const agreeingIds = new Set(agreeing.map((ref) => ref.id));
  const campusAgrees = Boolean(campus && relativeGap(campus.calories, calories) <= AGREE);

  const sources: SourceRow[] = evidence.references.map((ref) => ({
    key: ref.id,
    label: REFERENCE_LABELS[ref.id],
    food: ref.exact ? ref.food : `${ref.food} (closest match)`,
    calories: kcalFor(ref.per100),
    agrees: agreeingIds.has(ref.id),
  }));
  if (campus) sources.push({ key: "campus", label: "UW dining menu", food: `${campus.name}, one serving`, calories: Math.round(campus.calories), agrees: campusAgrees });
  if (evidence.ai) sources.push({ key: "ai", label: "AI's own guess", food: name, calories: kcalFor(evidence.ai), agrees: relativeGap(evidence.ai.calories, per100.calories) <= AGREE });

  const warnings: string[] = [];
  const supporting = agreeing.length + (campusAgrees ? 1 : 0);
  if (supporting === 0) warnings.push("No food database backs this number up. It rests on the AI's guess alone.");
  if (evidence.ai && agreeing.length > 0 && relativeGap(evidence.ai.calories, per100.calories) > CONFLICT) {
    warnings.push(`The AI guessed ${kcalFor(evidence.ai)} kcal but the databases point to ${calories}. Check that the food name is right.`);
  }
  if (evidence.typicalPortion && !portionSet) {
    const ratio = grams / evidence.typicalPortion;
    if (ratio > 2.5 || ratio < 0.35) {
      warnings.push(`${Math.round(grams)} g is ${ratio > 1 ? "much bigger" : "much smaller"} than a usual portion (about ${evidence.typicalPortion} g).`);
    }
  }
  const fromMacros = per100.protein * 4 + per100.carbs * 4 + per100.fat * 9;
  if (per100.calories >= 20 && !NO_ENERGY_CHECK.test(name) && relativeGap(fromMacros, per100.calories) > 0.3) {
    warnings.push("The protein, carbs and fat don't add up to these calories.");
  }
  if (!portionSet && evidence.confidence != null && evidence.confidence < 0.5) {
    warnings.push("This food was hard to make out in the photo.");
  }

  const fallbackSpread = evidence.photos > 1 ? 0.15 : 0.25;
  const below = evidence.gramsLow && evidence.gramsLow < evidence.grams ? 1 - evidence.gramsLow / evidence.grams : fallbackSpread;
  const above = evidence.gramsHigh && evidence.gramsHigh > evidence.grams ? evidence.gramsHigh / evidence.grams - 1 : fallbackSpread;
  const compared = [...agreeing.map((ref) => ref.per100.calories), ...(evidence.ai ? [evidence.ai.calories] : [])];
  const density = clamp(Math.max(0, ...compared.map((value) => relativeGap(value, per100.calories))), supporting ? 0.05 : 0.2, 0.4);
  const spread = (portion: number) => Math.hypot(portionSet ? 0 : clamp(portion, 0.1, 0.6), density);

  const exactSupport = agreeing.filter((ref) => ref.exact).length + (campusAgrees ? 1 : 0);
  const verdict: Verdict = warnings.length ? "check" : exactSupport >= 2 ? "confirmed" : "plausible";
  const step = calories >= 100 ? 10 : 5;
  return {
    verdict,
    low: Math.max(0, roundTo(calories * (1 - spread(below)), step)),
    high: roundTo(calories * (1 + spread(above)), step),
    sources,
    warnings,
    supporting,
  };
}

export function overallVerdict(items: { calories: number; verdict: Verdict }[]): Verdict {
  const total = items.reduce((sum, item) => sum + item.calories, 0);
  const share = (verdict: Verdict) => (total > 0 ? items.filter((item) => item.verdict === verdict).reduce((sum, item) => sum + item.calories, 0) / total : 0);
  if (total === 0 || share("check") > 0.15) return "check";
  return share("confirmed") >= 0.85 ? "confirmed" : "plausible";
}
