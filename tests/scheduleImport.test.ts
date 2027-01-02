import assert from "node:assert/strict";
import { test } from "node:test";
import type { ClassSchedule } from "@/lib/db/types";
import { parseIcsSchedule } from "@/lib/schedule/ics";
import { activeQuarter, nextQuarter, quarterLabel, removeGroups, scheduleGroups } from "@/lib/schedule/quarters";
import { SCHEDULE_EXAMPLE, applyImport, parseScheduleText, scheduleToText } from "@/lib/schedule/textImport";

const one = (line: string) => {
  const { entries, problems } = parseScheduleText(line);
  assert.deepEqual(problems, [], line);
  assert.equal(entries.length, 1, line);
  const e = entries[0];
  return [e.title, e.days.map((d) => d.slice(0, 2)).join(""), `${e.start_time}-${e.end_time}`, e.building_label, e.tag];
};

test("the example shown in the field imports cleanly", () => {
  const { entries, problems } = parseScheduleText(SCHEDULE_EXAMPLE);
  assert.equal(problems.length, 0);
  assert.deepEqual(entries.map((e) => [e.title, e.days.length, e.start_time, e.end_time, e.building_label, e.tag]), [
    ["CSE 142", 3, "09:30", "10:20", "KNE 130", "class"],
    ["MATH 126", 2, "13:30", "14:50", "SMI 120", "class"],
    ["Gym", 2, "17:00", "18:00", "IMA", "gym"],
    ["Yoga", 1, "09:00", "10:00", "Green Lake", "gym"],
  ]);
  assert.deepEqual([entries[3].lat, entries[3].lng], [47.6801, -122.3286]);
});

test("common ways of writing a class all work", () => {
  const cse = ["CSE 142", "mowefr", "09:30-10:20", "KNE 130", "class"];
  for (const line of [
    "CSE 142 MWF 930-1020 KNE 130",
    "CSE 142\tMWF\t9:30 - 10:20 AM\tKNE 130",
    "CSE 142, Mon, Wed, Fri, 9:30-10:20, KNE 130",
    "CSE 142 Mon/Wed/Fri 9:30 to 10:20 KNE 130",
    "CSE 142, 9:30am-10:20am, MWF, KNE 130",
    "- CSE 142 | M W F | 9:30\u201310:20 | KNE 130",
  ]) assert.deepEqual(one(line), cse, line);
  assert.deepEqual(one("Chem Lab F, MWF, 8-9, BAG 154")[0], "Chem Lab F");
  assert.deepEqual(one("PHYS 121, Daily, 11:30-12:20, PAA A102")[1], "motuwethfr");
  assert.deepEqual(one("PHYS 121, Mon-Thu, 11:30-12:20, PAA A102")[1], "motuweth");
});

test("day codes split Tuesday from Thursday", () => {
  assert.equal(one("A 1, TTh, 9-10, KNE")[1], "tuth");
  assert.equal(one("A 1, TuTh, 9-10, KNE")[1], "tuth");
  assert.equal(one("A 1, T, 9-10, KNE")[1], "tu");
  assert.equal(one("A 1, Th, 9-10, KNE")[1], "th");
  assert.equal(one("A 1, MTWThF, 9-10, KNE")[1], "motuwethfr");
});

test("times without AM or PM follow class hours", () => {
  const time = (t: string) => one(`A 1, M, ${t}, KNE`)[2];
  assert.equal(time("1230-120"), "12:30-13:20");
  assert.equal(time("130-320"), "13:30-15:20");
  assert.equal(time("630-920P"), "18:30-21:20");
  assert.equal(time("11:30-12:20 PM"), "11:30-12:20");
  assert.equal(time("9-5 PM"), "09:00-17:00");
  assert.equal(time("13:30-14:50"), "13:30-14:50");
  assert.equal(time("12-1"), "12:00-13:00");
});

test("a weekday heading covers the lines below it", () => {
  const { entries } = parseScheduleText("Monday:\n9:30-10:20 CSE 142, KNE 130\n\nTue\nMATH 126, 1:30-2:50, SMI 120\nFri: ENGL 131 10-11 SAV 130");
  assert.deepEqual(entries.map((e) => [e.title, e.days[0], e.building_label]), [
    ["CSE 142", "monday", "KNE 130"], ["MATH 126", "tuesday", "SMI 120"], ["ENGL 131", "friday", "SAV 130"],
  ]);
});

test("bad lines say what to fix and leave the good ones alone", () => {
  const { entries, problems } = parseScheduleText("CSE 142, MWF, KNE 130\nMATH 126, 1:30-2:50, SMI 120\nMWF, 9-10\nX, M, 3 PM-1 PM, KNE\nOK 1, M, 9-10, KNE");
  assert.deepEqual(entries.map((e) => e.title), ["OK 1"]);
  assert.deepEqual(problems.map((p) => p.line), [1, 2, 3, 4]);
  assert.match(problems[0].reason, /time/);
  assert.match(problems[1].reason, /days/);
  assert.match(problems[2].reason, /name/);
  assert.match(problems[3].reason, /before/);
});

let n = 0;
const newId = () => `id${n++}`;
const winter = { mode: "replace" as const, quarter: "winter-2027", newId };
const old: ClassSchedule = {
  monday: [
    { id: "a", title: "HIST 101", building_label: "KNE 110", start_time: "10:30", end_time: "11:20", lat: 1, lng: 1, source: "manual", tag: "class", quarter: "autumn-2026" },
    { id: "b", title: "Shift", building_label: "HUB", start_time: "16:00", end_time: "18:00", lat: 1, lng: 1, source: "manual", tag: "work" },
  ],
  friday: [{ id: "c", title: "ART 190", building_label: "ART 3", start_time: "09:00", end_time: "10:00", lat: 1, lng: 1, source: "manual" }],
};

test("replacing swaps classes, keeps work, and pins known buildings", () => {
  const out = applyImport(old, parseScheduleText("CSE 142, MWF, 9:30-10:20, KNE 130\nOnline 1, F, 1-2, TBA").entries, winter);
  assert.deepEqual(out.monday?.map((s) => s.title), ["CSE 142", "Shift"]);
  assert.equal(out.monday?.[0].quarter, "winter-2027");
  assert.equal(typeof out.monday?.[0].lat, "number");
  assert.deepEqual(out.friday?.map((s) => [s.title, s.building_label, s.lat]), [["CSE 142", "KNE 130", out.monday?.[0].lat], ["Online 1", "Location TBD", null]]);
  assert.ok(!JSON.stringify(Object.values(out).flat().map((s) => Object.values(s))).includes("undefined"));
});

test("adding twice does not duplicate a class", () => {
  const { entries } = parseScheduleText("CSE 142, MWF, 9:30-10:20, KNE 130");
  const once = applyImport(old, entries, { ...winter, mode: "add" });
  const twice = applyImport(once, entries, { ...winter, mode: "add" });
  assert.deepEqual(twice, once);
  assert.equal(once.monday?.length, 3);
});

test("quarters roll over once the last one ends", () => {
  assert.equal(activeQuarter(new Date(2026, 10, 2)), "autumn-2026");
  assert.equal(activeQuarter(new Date(2026, 11, 20)), "winter-2027");
  assert.equal(activeQuarter(new Date(2027, 0, 2)), "winter-2027");
  assert.equal(activeQuarter(new Date(2027, 2, 25)), "spring-2027");
  assert.equal(nextQuarter("summer-2027"), "autumn-2027");
  assert.equal(quarterLabel("winter-2027"), "Winter 2027");
});

test("deleting last quarter leaves this quarter and other stops", () => {
  const mixed = applyImport(old, parseScheduleText("CSE 142, M, 9:30-10:20, KNE 130").entries, { ...winter, mode: "add" });
  assert.deepEqual(scheduleGroups(mixed, "winter-2027").map((g) => [g.kind, g.count]), [["past", 1], ["untagged", 1], ["current", 1], ["other", 1]]);
  const out = removeGroups(mixed, ["autumn-2026", "untagged"]);
  assert.deepEqual(out.monday?.map((s) => s.title), ["CSE 142", "Shift"]);
  assert.equal(out.friday, undefined);
});

test("a calendar file turns into editable lines and skips ended classes", () => {
  const event = (name: string, until: string) => `BEGIN:VEVENT\nUID:${name}\nSUMMARY:${name}\nLOCATION:Kane Hall\\, 130\nDTSTART;TZID=America/Los_Angeles:20270104T093000\nDTEND;TZID=America/Los_Angeles:20270104T102000\nRRULE:FREQ=WEEKLY;UNTIL=${until};BYDAY=MO,WE\nEND:VEVENT`;
  const text = scheduleToText(parseIcsSchedule(`BEGIN:VCALENDAR\n${event("NEW 1", "20270312T235959Z")}\n${event("OLD 1", "20261212T235959Z")}\nEND:VCALENDAR`, new Date(2027, 0, 2)));
  assert.equal(text.split("\n").length, 1);
  assert.deepEqual(one(text), ["NEW 1", "mowe", "09:30-10:20", "Kane Hall 130", "class"]);
});
