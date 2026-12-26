const FILLER = new Set([
  "a", "an", "the", "of", "with", "and", "or", "in", "on", "fresh", "hot", "cold", "small", "medium", "large",
  "side", "plate", "bowl", "cup", "serving", "portion", "homemade", "piece", "slice", "fillet", "filet", "strip",
  "plain", "style", "order",
]);
const COOKING = new Set(["grilled", "baked", "roasted", "steamed", "fried", "cooked", "boiled", "broiled", "raw", "scrambled", "mashed", "breaded"]);
const EATEN_COOKED = /\b(rice|pasta|spaghetti|noodles?|macaroni|quinoa|couscous|oats?|oatmeal|lentils?|beans?|chickpeas?|potato(es)?|chicken|turkey|beef|pork|lamb|bacon|sausage|salmon|tilapia|cod|shrimp|eggs?)\b/i;
const UNCOOKED = /\b(raw|dry|dried|uncooked|unprepared)\b/i;
const NOT_A_MEAL = /\b(flour|powder|dehydrated|mix|babyfood|baby food|infant|concentrate|seeds?|leaves|fat only|skin only|bran|starch|imitation|substitute)\b/i;

function words(text: string): string[] {
  return (text || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (word.length > 3 && word.endsWith("ies") ? `${word.slice(0, -3)}y` : word.length > 3 && word.endsWith("oes") ? word.slice(0, -2) : word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word));
}

export function foodTokens(text: string): string[] {
  return words(text).filter((word) => !FILLER.has(word) && !COOKING.has(word));
}

export interface FoodMatch<T> {
  item: T;
  exact: boolean;
}

export function bestFoodMatch<T>(query: string, candidates: T[], nameOf: (item: T) => string): FoodMatch<T> | null {
  const want = foodTokens(query);
  if (want.length === 0) return null;
  const head = want[want.length - 1];
  const cooking = words(query).filter((word) => COOKING.has(word));

  let best: { item: T; exact: boolean; score: number } | null = null;
  for (const item of candidates) {
    const name = nameOf(item);
    const have = new Set(foodTokens(name));
    if (!have.has(head)) continue;
    const covered = want.filter((word) => have.has(word)).length / want.length;
    if (covered < 0.5) continue;
    const allWords = new Set(words(name));
    let score = covered * 2 + 0.5 * (want.length / Math.max(have.size, want.length));
    if (want.includes(foodTokens(name)[0])) score += 0.4;
    for (const word of cooking) score += allWords.has(word) ? 0.25 : 0;
    if ((allWords.has("fried") || allWords.has("breaded")) && !cooking.includes("fried") && !cooking.includes("breaded")) score -= 0.4;
    if (UNCOOKED.test(name) && EATEN_COOKED.test(query) && !UNCOOKED.test(query)) score -= 1;
    if (NOT_A_MEAL.test(name) && !NOT_A_MEAL.test(query)) score -= 1.2;
    if (!best || score > best.score) best = { item, score, exact: covered === 1 };
  }
  return best && best.score >= 1 ? { item: best.item, exact: best.exact } : null;
}
