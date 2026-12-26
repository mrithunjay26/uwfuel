import assert from "node:assert/strict";
import { test } from "node:test";
import { filterSafeMenuItems, hasUnsafeRequiredGroup, selectionWarnings } from "@/lib/dietary/choices";
import type { DietarySafetyProfile } from "@/lib/db/types";
import {
  EMPTY_SELECTION,
  buildLogEntry,
  needsChoices,
  priceLabel,
  requiredPrompts,
  setOptionQuantity,
  setSideQuantity,
  sidesFor,
  startingPrice,
  totals,
  validate,
  type MealSelection,
} from "@/lib/menu/customize";
import { flattenLocationMenu, isMealRecommendationCandidate, type FlatMenuItem } from "@/lib/menu/flattenMenu";
import { packMenu, unpackMenu } from "@/lib/menu/menuCache";
import { buildStationSections, uniqueDishes } from "@/lib/menu/sections";
import { estimateMacros } from "@/lib/utils/nutrition";
import { CAFE, CANTINA, GLOBAL_STATION, LEGACY } from "./menuFixtures";

const cantina = flattenLocationMenu(CANTINA, "cantina", "Cantina");
const station = flattenLocationMenu(GLOBAL_STATION, "global", "Global Station");
const cafe = flattenLocationMenu(CAFE, "cafe", "Husky Grind");
const legacy = flattenLocationMenu(LEGACY, "legacy", "Local Point");

function find(items: FlatMenuItem[], name: string): FlatMenuItem {
  const item = items.find((candidate) => candidate.name === name);
  assert.ok(item, `${name} is in the fixture`);
  return item;
}

function choose(item: FlatMenuItem, picks: [string, number?][], start: MealSelection = EMPTY_SELECTION): MealSelection {
  return picks.reduce((selection, [name, quantity = 1]) => {
    const groups = item.option_groups ?? [];
    const groupIndex = groups.findIndex((group) => group.options.some((option) => option.name === name));
    const option = groups[groupIndex]?.options.find((candidate) => candidate.name === name);
    assert.ok(option, `${name} is an option`);
    return setOptionQuantity(item, selection, groupIndex, option.id, quantity);
  }, start);
}

const profile = (patch: Partial<DietarySafetyProfile>): DietarySafetyProfile => ({
  styles: [], allergens: [], hard_exclusions: [], dislikes: [], cross_contact_sensitive: false, allow_unknown: true, ...patch,
});

test("a burrito with chicken and guacamole matches UW's total and needs beans first", () => {
  const burrito = find(cantina, "Cantina Burrito");
  const picked = choose(burrito, [["Grilled Chicken"], ["Guacamole"]]);
  assert.equal(totals(burrito, picked).price, 14.58);
  assert.equal(totals(burrito, picked).calories, 930);
  assert.equal(totals(burrito, picked).caloriesIncomplete, true);
  assert.deepEqual(validate(burrito, picked), { ok: false, missing: ["Choose 1 Beans"], over: [] });
  assert.equal(validate(burrito, choose(burrito, [["Black Beans"]], picked)).ok, true);
});

test("a single choice group replaces the earlier pick", () => {
  const plate = find(station, "Teriyaki Plate");
  assert.deepEqual(validate(plate, EMPTY_SELECTION).missing, ["Choose 1 Rice", "Choose 1 Sides"]);
  const picked = choose(plate, [["Jasmine Rice"], ["Steamed Broccoli"], ["Potstickers"]]);
  assert.equal(validate(plate, picked).ok, true);
  assert.deepEqual(buildLogEntry(plate, picked).selections?.map((choice) => choice.name), ["Jasmine Rice", "Potstickers"]);
});

test("a repeatable group takes two different entrées or one twice, never three", () => {
  const plate = find(station, "Firecracker 2 Entrées");
  assert.equal(validate(plate, choose(plate, [["Orange Chicken"]])).ok, false);
  assert.equal(validate(plate, choose(plate, [["Orange Chicken"], ["Mapo Tofu"]])).ok, true);
  const twice = choose(plate, [["Orange Chicken", 2]]);
  assert.equal(validate(plate, twice).ok, true);
  assert.equal(totals(plate, twice).calories, 960);
  const third = choose(plate, [["Mapo Tofu"]], twice);
  assert.deepEqual(buildLogEntry(plate, third).selections?.map(({ name, quantity }) => [name, quantity]), [["Orange Chicken", 2]]);
  assert.deepEqual(validate(plate, { ...EMPTY_SELECTION, options: { 0: { 15: 2, 16: 1 } } }).over, ["Choose 2 Entrées"]);
});

test("station sides come from paired categories and add their full price", () => {
  const gyro = find(station, "Beef Lamb Gyro");
  assert.equal(gyro.option_groups, undefined);
  assert.equal(needsChoices(gyro), true);
  const sides = sidesFor(gyro, [...station, ...cantina]);
  assert.deepEqual(sides.map((side) => side.component), ["vegetable", "starch", "sauce", "protein"]);
  const picked = setSideQuantity(EMPTY_SELECTION, find(sides, "Hummus"), 2);
  const entry = buildLogEntry(gyro, picked);
  assert.equal(entry.price, 14.47);
  assert.equal(entry.calories, 770);
  assert.equal(entry.name, "Beef Lamb Gyro");
  assert.equal(entry.description, "+ 2× Hummus");
  assert.deepEqual(totals(gyro, picked).allergens, ["Wheat", "Milk", "Sesame"]);
  assert.equal(totals(gyro, setSideQuantity(EMPTY_SELECTION, find(sides, "Falafel"), 1)).caloriesIncomplete, true);
  assert.deepEqual(setSideQuantity(picked, find(sides, "Hummus"), 0).sides, []);
});

test("a size replaces the price, calories and protein", () => {
  const latte = find(cafe, "Caffè Latte");
  assert.deepEqual(validate(latte, EMPTY_SELECTION).missing, ["Choose a size"]);
  const medium = { ...EMPTY_SELECTION, sizeId: 2 };
  assert.deepEqual([totals(latte, medium).price, totals(latte, medium).calories, totals(latte, medium).protein], [4.95, 240, 16]);
  assert.equal(totals(latte, medium).caloriesIncomplete, false);
  assert.equal(totals(latte, { ...EMPTY_SELECTION, sizeId: 3 }).caloriesIncomplete, true);
  assert.equal(priceLabel(latte), "from $4.25");
});

test("items without choices keep their old log entry", () => {
  const water = find(cantina, "Bottled Water");
  const burger = find(legacy, "Cheeseburger");
  assert.equal(needsChoices(water), false);
  assert.equal(needsChoices(burger), false);
  const macros = estimateMacros(640, 34);
  assert.deepEqual(buildLogEntry(burger), {
    name: "Cheeseburger", description: "Beef patty with cheese", calories: 640, protein_grams: 34,
    carbs_grams: macros.carbs, fat_grams: macros.fat, price: 8.49, location_id: "legacy", location_name: "Local Point",
    is_custom: false, funding_source: "dining_plan",
  });
});

test("log entries never hold undefined and leave unknown calories out", () => {
  const burrito = find(cantina, "Cantina Burrito");
  const entry = buildLogEntry(burrito, choose(burrito, [["Black Beans"], ["Guacamole"]]));
  assert.deepEqual(JSON.parse(JSON.stringify(entry)), entry);
  assert.equal(entry.calories_incomplete, true);
  assert.deepEqual(entry.selections?.[1], { source: "option", group: "Add Toppings", name: "Guacamole", quantity: 1, price: 2.59 });
});

test("the starting price covers the cheapest required choices", () => {
  const base = find(station, "Teriyaki Plate");
  const priced = (deltas: number[], min: number, allow_repeat: boolean): FlatMenuItem => ({
    ...base,
    price: 5,
    option_groups: [{
      name: "", prompt: "Pick", kind: "entree", required: min > 0, min, max: 3, allow_repeat,
      options: deltas.map((price_delta, id) => ({ id, name: `Option ${id}`, price_delta })),
    }],
  });
  assert.equal(startingPrice(base), 11.29);
  assert.equal(startingPrice(priced([1, 2, 3], 2, false)), 8);
  assert.equal(startingPrice(priced([1, 2, 3], 2, true)), 7);
  assert.equal(startingPrice(priced([1, 2, 3], 0, false)), 5);
  assert.equal(validate(priced([1], 2, false), { ...EMPTY_SELECTION, options: { 0: { 0: 1 } } }).ok, true);
});

test("flattening resolves groups, keeps UW's order and skips what is missing", () => {
  const burrito = find(cantina, "Cantina Burrito");
  assert.equal(burrito.option_groups?.length, 4);
  assert.deepEqual(requiredPrompts(burrito), ["Choose 1 Beans"]);
  assert.deepEqual(station.map((item) => item.name).slice(0, 4), ["Egg Scramble", "Teriyaki Plate", "Beef Lamb Gyro", "Firecracker 2 Entrées"]);
  assert.deepEqual(find(station, "Beef Lamb Gyro").pair_with, ["a_sides"]);
  assert.equal(isMealRecommendationCandidate({ ...find(station, "Beef Lamb Gyro"), role: "side" }), false);
  assert.equal(isMealRecommendationCandidate(find(station, "Beef Lamb Gyro")), true);
  const closed = flattenLocationMenu({ ...LEGACY, served_today: false }, "legacy", "Local Point");
  assert.deepEqual([closed[0].served_today, closed[0].available_now], [false, false]);
  assert.deepEqual(flattenLocationMenu({ updated_at: "" }, "empty", "Empty"), []);
});

test("station sections put the current menu first and sides after mains", () => {
  const [section] = buildStationSections(station);
  assert.deepEqual(section.menus.map((menu) => [menu.name, menu.servingNow]), [["Lunch & Dinner", true], ["Breakfast", false]]);
  assert.deepEqual(section.menus[0].categories.map((category) => category.name), ["Global", "Sides"]);
  assert.equal(buildStationSections(legacy)[0].menus[0].name, "");
  assert.equal(uniqueDishes([...legacy, { ...legacy[0], unique_key: "other" }]).length, 1);
});

test("only required groups with nothing safe hide an item", () => {
  const plate = find(station, "Teriyaki Plate");
  const burrito = find(cantina, "Cantina Burrito");
  const firecracker = find(station, "Firecracker 2 Entrées");
  const dairyFree = profile({ allergens: ["Milk"] });
  assert.equal(filterSafeMenuItems([burrito], dairyFree).length, 1);
  const onlyWheat = { ...plate, option_groups: [{ ...plate.option_groups![1], options: [plate.option_groups![1].options[1]] }] };
  assert.equal(hasUnsafeRequiredGroup(onlyWheat, profile({ allergens: ["Wheat"] })), true);
  assert.equal(hasUnsafeRequiredGroup(plate, profile({ allergens: ["Wheat"] })), false);
  assert.equal(hasUnsafeRequiredGroup(firecracker, profile({ allergens: ["Soy", "Shellfish"] })), false);
  const warnings = selectionWarnings(burrito, choose(burrito, [["Sour Cream"]]), dairyFree);
  assert.deepEqual(warnings.map((warning) => warning.name), ["Sour Cream"]);
});

test("the offline menu cache restores shared groups and reads old copies", () => {
  const stored = JSON.parse(JSON.stringify(packMenu([...station, ...cantina])));
  assert.deepEqual(unpackMenu(stored), JSON.parse(JSON.stringify([...station, ...cantina])));
  assert.deepEqual(unpackMenu({ savedAt: "", items: JSON.parse(JSON.stringify(legacy)) }), JSON.parse(JSON.stringify(legacy)));
  assert.deepEqual(unpackMenu(null), []);
});
