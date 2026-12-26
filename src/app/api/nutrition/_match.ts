const FILLER = new Set([
  "a", "an", "the", "of", "with", "and", "or", "in", "on", "fresh", "hot", "cold", "small", "medium", "large",
  "side", "plate", "bowl", "cup", "serving", "portion", "homemade", "piece", "slice", "fillet", "filet", "strip",
  "plain", "style", "order",
]);
const COOKING = new Set(["grilled", "baked", "roasted", "steamed", "fried", "cooked", "boiled", "broiled", "raw", "scrambled", "mashed", "breaded"]);
const EATEN_COOKED = /\b(rice|pasta|spaghetti|noodles?|macaroni|quinoa|couscous|oats?|oatmeal|lentils?|beans?|chickpeas?|potato(es)?|chicken|turkey|beef|steak|pork|lamb|bacon|sausage|salmon|tilapia|cod|shrimp|eggs?|fries)\b/i;
const UNCOOKED = /\b(raw|uncooked|unprepared)\b/i;
const DRIED = /\b(dry|dried)\b(?![\s-](?:heat|roast))/i;
const DRY_GRAIN = /\b(rice|pasta|spaghetti|noodles?|macaroni|quinoa|couscous|oats?|oatmeal)\b/i;
const NOT_A_MEAL = /\b(flour|powder|dehydrated|mix|babyfood|baby food|infant|concentrate|seeds?|leaves|fat only|skin only|bran|starch|imitation|substitute|puffed|whitener|unspecified|canned entree|condensed)\b/i;
const NOT_THE_DISH = /^(sauces?|spices?|gravy|salad dressing|candies|cereals?(?!, hot)|snacks?|crackers?)\b/i;
const OTHER_DISHES = new Set([
  "sub", "sandwich", "sandwiche", "wrap", "yakisoba", "pizza", "burrito", "taco", "salad", "soup", "casserole", "pie", "dumpling",
  "oil", "cake", "cookie", "candy", "bar", "relish", "cone", "roll", "spread", "loaf", "souffle", "stuffing", "pudding",
  "juice", "jam", "liqueur", "wine", "milkshake", "gravy", "benedict", "omelet", "duck", "goose", "quail",
  "meatless", "yolk", "feet", "vegetarian", "squash", "chip", "liver", "giblet", "gizzard", "heart", "bread", "bun", "pancake", "muffin",
]);
const GROUP = /^(?:(?:fast foods|grains|pasta|fish|crustaceans|fruit|vegetables?|alcohol|beverages?|entree|restaurant|dessert, frozen|cereals?, hot|pork, cured),\s*)+/i;
const READY = /\b(cooked|roasted|baked|boiled|broiled|grilled|prepared|heated|restaurant)\b/i;
const ALIASES: [RegExp, string][] = [
  [/sandwiches and burgers/g, " "],
  [/stir[\s-]fry/g, "stirfry"],
  [/\b(?:potato(?:es)?,? )?french[\s-](?:fried|fries)(?: potato(?:es)?)?/g, "frenchfry"],
  [/\b(?:fried rice|rice, fried)\b/g, "friedrice"],
  [/\bhot[\s-]?dogs?\b/g, "hotdog"],
  [/\bmac (?:and|&|n) cheese/g, "macaroni and cheese"],
  [/\byogh?ourts?\b|\byoghurts?\b/g, "yogurt"],
  [/\bdonuts?\b/g, "doughnut"],
  [/\boatmeal(?! cookie)/g, "oat"],
];

function words(text: string): string[] {
  const plain = (text || "").toLowerCase().replace(/\([^)]*\)/g, " ");
  return ALIASES.reduce((out, [from, to]) => out.replace(from, to), plain)
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (word.length > 3 && word.endsWith("ies") ? `${word.slice(0, -3)}y` : word.length > 3 && word.endsWith("oes") ? word.slice(0, -2) : word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word));
}

export function foodTokens(text: string): string[] {
  return words(text).filter((word) => !FILLER.has(word) && !COOKING.has(word));
}

export function cookedQuery(name: string): string {
  const head = foodTokens(name).at(-1) ?? "";
  return EATEN_COOKED.test(head) && !words(name).some((word) => COOKING.has(word)) ? `${name} cooked` : name;
}

export interface FoodMatch<T> {
  item: T;
  exact: boolean;
}

export function bestFoodMatch<T>(query: string, candidates: T[], nameOf: (item: T) => string): FoodMatch<T> | null {
  const want = foodTokens(query);
  if (want.length === 0) return null;
  const head = want[want.length - 1];
  const asked = new Set(words(query));
  const cooking = [...asked].filter((word) => COOKING.has(word));

  let best: { item: T; exact: boolean; score: number } | null = null;
  for (const item of candidates) {
    const name = nameOf(item);
    const component = words(name.match(NOT_THE_DISH)?.[0] ?? "").at(-1);
    if (component && !asked.has(component)) continue;
    const have = new Set(foodTokens(name));
    if (!have.has(head)) continue;
    const covered = want.filter((word) => have.has(word)).length / want.length;
    if (covered < 0.5) continue;
    const allWords = new Set(words(name));
    let score = covered * 2 + 0.5 * (want.length / Math.max(have.size, want.length));
    if (want.includes(foodTokens(name.replace(GROUP, ""))[0])) score += 0.4;
    if (EATEN_COOKED.test(query) && READY.test(name) && !/\bunprepared\b/i.test(name)) score += 0.3;
    for (const word of cooking) score += allWords.has(word) ? 0.25 : 0;
    if ((allWords.has("fried") || allWords.has("breaded")) && !cooking.includes("fried") && !cooking.includes("breaded")) score -= 0.4;
    const uncooked = (UNCOOKED.test(name) && EATEN_COOKED.test(query) && !UNCOOKED.test(query)) || (DRIED.test(name) && !DRIED.test(query));
    const wrongCooking = ["fried", "breaded"].some((word) => cooking.includes(word)) && !allWords.has("fried") && !allWords.has("breaded");
    if (DRY_GRAIN.test(query) && !READY.test(name)) score -= 0.5;
    const ingredient = NOT_A_MEAL.test(name) && !NOT_A_MEAL.test(query);
    if (uncooked) score -= 1;
    if (ingredient) score -= 1.2;
    const otherDish = [...allWords].some((word) => OTHER_DISHES.has(word) && !asked.has(word));
    if (otherDish) score -= 0.6;
    if (!best || score > best.score) best = { item, score, exact: covered === 1 && !otherDish && !uncooked && !ingredient && !wrongCooking };
  }
  return best && best.score >= 1 ? { item: best.item, exact: best.exact } : null;
}
