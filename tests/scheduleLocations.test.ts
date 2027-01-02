import assert from "node:assert/strict";
import { test } from "node:test";
import type { ClassSchedule } from "@/lib/db/types";
import { parseIcsSchedule } from "@/lib/schedule/ics";
import { farFromCampus, findCoordinates, placeGroups, unplacedGroups } from "@/lib/schedule/locations";
import { applyImport, parseScheduleText, scheduleToText } from "@/lib/schedule/textImport";

const spot = (text: string) => {
  const found = findCoordinates(text);
  return found.kind === "found" ? [found.lat, found.lng] : found.kind;
};
const here = [47.6801, -122.3286];

test("coordinates are read in the ways people paste them", () => {
  for (const text of [
    "47.6801, -122.3286", "(47.6801,-122.3286)", "47.6801 -122.3286", "47.6801\u00b0 N, 122.3286\u00b0 W", "-122.3286, 47.6801",
    "https://www.google.com/maps/place/Green+Lake/@47.1,-122.1,17z/data=!3m1!8m2!3d47.6801!4d-122.3286",
    "https://www.google.com/maps/@47.6801,-122.3286,17z", "https://maps.google.com/?q=47.6801%2C-122.3286", "https://maps.apple.com/?ll=47.6801,-122.3286",
  ]) assert.deepEqual(spot(text), here, text);
  for (const text of ["KNE 130", "9:30-10:20", "GWN 301", "https://washington.zoom.us/j/123"]) assert.equal(spot(text), "none", text);
  assert.equal(spot("147.68, -122.32"), "invalid");
  assert.equal(spot("https://maps.app.goo.gl/abc123"), "invalid");
});

test("coordinates work with or without a building, tag, or days first", () => {
  const read = (line: string) => parseScheduleText(line).entries.map((e) => [e.title, e.days.length, e.building_label, e.tag, e.lat, e.lng])[0];
  assert.deepEqual(read("Yoga, Tue, 5-6 PM, Studio 2, 47.6801, -122.3286, gym"), ["Yoga", 1, "Studio 2", "gym", ...here]);
  assert.deepEqual(read("Yoga, TTh, 5-6 PM, 47.6801, -122.3286"), ["Yoga", 2, "", "class", ...here]);
  assert.deepEqual(read("Yoga\tM\t5-6 PM\tStudio\t47.6801\t-122.3286"), ["Yoga", 1, "Studio", "class", ...here]);
  assert.deepEqual(read("Yoga, M, 5-6 PM, https://www.google.com/maps/place/Green+Lake/@47.6801,-122.3286,17z"), ["Yoga", 1, "Green Lake", "class", ...here]);
  assert.match(parseScheduleText("Yoga, M, 5-6 PM, https://maps.app.goo.gl/abc").problems[0].reason, /coordinates/);
});

let n = 0;
const options = { mode: "add" as const, quarter: "winter-2027", newId: () => `id${n++}` };
const add = (week: ClassSchedule | null, text: string, savedPlaces?: { label: string; lat: number; lng: number }[]) =>
  applyImport(week, parseScheduleText(text).entries, { ...options, savedPlaces });

test("typed coordinates beat saved places and the building list", () => {
  const saved = [{ label: "KNE 130", lat: 1, lng: 2 }];
  assert.deepEqual([add(null, "A 1, M, 9-10, KNE 130", saved).monday?.[0].lat, add(null, "A 1, M, 9-10, KNE 130, 47.6801, -122.3286", saved).monday?.[0].lat], [1, 47.6801]);
});

test("importing again with coordinates pins the class already there", () => {
  const first = add(null, "A 1, M, 9-10, Mystery Lab\nB 1, M, 11-12, TBA");
  const again = add(first, "A 1, M, 9-10, Mystery Lab, 47.6801, -122.3286\nB 1, M, 11-12, KNE 130");
  assert.deepEqual(again.monday?.map((s) => [s.title, s.building_label, s.lat !== null]), [["A 1", "Mystery Lab", true], ["B 1", "KNE 130", true]]);
  assert.equal(again.monday?.[0].id, first.monday?.[0].id);
});

test("only the chosen stops get the location", () => {
  const week = add(null, "A 1, MW, 9-10, Mystery Lab\nB 1, M, 11-12, TBA\nC 1, M, 1-2, Zoom\nD 1, M, 2-3, KNE 130");
  const groups = unplacedGroups(week);
  assert.deepEqual(groups.map((g) => [g.title, g.label, g.days.length]), [["A 1", "Mystery Lab", 2], ["B 1", "", 1]]);
  const pin = { label: "Kane Hall", lat: 47.6566, lng: -122.3091 };
  const one = placeGroups(week, [groups[0].key], pin);
  assert.deepEqual([one.monday?.[0].building_label, one.monday?.[0].lat, one.wednesday?.[0].lat, one.monday?.[1].lat], ["Mystery Lab", pin.lat, pin.lat, null]);
  const both = placeGroups(one, [groups[1].key], pin);
  assert.equal(both.monday?.[1].building_label, "Kane Hall");
  assert.equal(unplacedGroups(both).length, 0);
});

test("calendar files keep their coordinates", () => {
  const event = (extra: string) => `BEGIN:VEVENT\nUID:a\nSUMMARY:A 1\nLOCATION:Studio\n${extra}\nDTSTART:20270104T093000\nDTEND:20270104T102000\nRRULE:FREQ=WEEKLY;BYDAY=MO\nEND:VEVENT`;
  for (const extra of ["GEO:47.6801;-122.3286", 'X-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-TITLE="Studio":geo:47.6801,-122.3286']) {
    const { entries } = parseScheduleText(scheduleToText(parseIcsSchedule(event(extra), new Date(2027, 0, 2))));
    assert.deepEqual([entries[0].building_label, entries[0].lat, entries[0].lng], ["Studio", ...here]);
  }
});

test("a missing minus sign is flagged as far away", () => {
  assert.equal(farFromCampus({ lat: 47.68, lng: 122.32 }), true);
  assert.equal(farFromCampus({ lat: 47.68, lng: -122.32 }), false);
});
