import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPortionNote, mergeRefined, refineInstruction, toRefineItems, type RefinableFood } from "@/lib/nutrition/refine";
import type { ScannedFood } from "@/lib/nutrition/scan";

const food = (id: string, name: string, grams: number, calories: number, extra: Partial<RefinableFood> = {}): RefinableFood => ({
  id, name, grams, calories, protein: 10, carbs: 20, fat: 5, servings: 1, qty: "", price: 0, ...extra,
});
const scan = (name: string, grams: number, calories: number, ref?: number): ScannedFood => ({
  name, grams, calories, protein: 1, carbs: 1, fat: 1, source: "vision", ...(ref ? { ref } : {}),
});
let n = 0;
const make = (s: ScannedFood) => food(`new${n++}`, s.name, s.grams ?? 0, s.calories);
const plate = [food("a", "White rice", 200, 260, { price: 4 }), food("b", "Black beans", 100, 130)];

test("a missing food is added and the rest stays exactly the same", () => {
  const out = mergeRefined(plate, [scan("white rice", 201, 999, 1), scan("Black beans", 100, 1, 2), scan("French fries", 150, 470)], make);
  assert.equal(out.foods[0], plate[0]);
  assert.equal(out.foods[1], plate[1]);
  assert.deepEqual(out.changes.map((c) => [c.kind, c.name, c.detail]), [["added", "French fries", "150 g"]]);
});

test("a food they did not eat is removed", () => {
  const out = mergeRefined(plate, [scan("White rice", 200, 260, 1)], make);
  assert.deepEqual(out.foods.map((f) => f.id), ["a"]);
  assert.deepEqual(out.changes.map((c) => [c.kind, c.name]), [["removed", "Black beans"]]);
});

test("a new amount rescales calories and keeps the price", () => {
  const out = mergeRefined(plate, [scan("White rice", 300, 5, 1), scan("Black beans", 100, 130, 2)], make);
  assert.deepEqual([out.foods[0].grams, out.foods[0].calories, out.foods[0].protein, out.foods[0].price], [300, 390, 15, 4]);
  assert.equal(out.changes[0].detail, "200 g to 300 g");
});

test("amounts already doubled by servings are not doubled again", () => {
  const two = [food("a", "White rice", 200, 260, { servings: 2, price: 4 })];
  assert.equal(toRefineItems(two)[0].grams, 400);
  assert.equal(mergeRefined(two, [scan("White rice", 400, 1, 1)], make).changes.length, 0);
  const half = mergeRefined(two, [scan("White rice", 200, 1, 1)], make).foods[0];
  assert.deepEqual([half.grams, half.servings, half.calories, half.price], [200, 1, 260, 8]);
});

test("a corrected food takes the new numbers in the same spot", () => {
  const out = mergeRefined(plate, [scan("Brown rice", 200, 246, 1), scan("Black beans", 100, 130, 2)], make);
  assert.deepEqual([out.foods[0].id, out.foods[0].name, out.foods[0].calories, out.foods[0].price], ["a", "Brown rice", 246, 4]);
  assert.equal(out.changes[0].detail, "was White rice");
});

test("a campus dish with no grams scales by servings", () => {
  const dish = [food("a", "Teriyaki Plate", 0, 800)];
  const reply = { ...scan("Teriyaki Plate", 300, 500, 1), evidence: { ai: { calories: 400 / 3, protein: 1, carbs: 1, fat: 1 }, references: [], grams: 300, photos: 1 } };
  const out = mergeRefined(dish, [reply], make);
  assert.deepEqual([out.foods[0].servings, out.foods[0].calories], [0.5, 800]);
  assert.equal(out.changes[0].detail, "1 serving to 0.5 servings");
});

test("names still match when the reply forgets the numbering, and blank rows survive", () => {
  const out = mergeRefined([...plate, food("c", "", 0, 0)], [scan("black beans", 100, 130), scan("White Rice", 200, 260), scan("Salsa", 30, 10)], make);
  assert.deepEqual(out.foods.map((f) => f.name), ["White rice", "Black beans", "", "Salsa"]);
  assert.deepEqual(out.changes.map((c) => c.kind), ["added"]);
});

test("portion buttons still work when the AI changes nothing", () => {
  const out = applyPortionNote(plate, "Half eaten");
  assert.deepEqual(out.foods.map((f) => [f.grams, f.calories]), [[100, 130], [50, 65]]);
  assert.equal(applyPortionNote(plate, "it was nice").changes.length, 0);
});

test("the instruction carries the list and the exact words", () => {
  const text = refineInstruction(toRefineItems(plate), 'add "crispy" fries');
  assert.match(text, /"ref":2,"name":"Black beans"/);
  assert.match(text, /add \\"crispy\\" fries/);
});
