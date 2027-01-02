"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarPlus, Check, MapPin } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { LocationStep, SelectRow } from "@/components/app/LocationStep";
import type { PlaceOption } from "@/components/app/PlacePicker";
import { resolveCampusPlace } from "@/lib/campus/buildings";
import { parseIcsSchedule } from "@/lib/schedule/ics";
import { DROPPED_PIN, coordinatesLabel, farFromCampus, isOnline, locationKey, type Pin } from "@/lib/schedule/locations";
import { activeQuarter, isClassStop, nextQuarter, quarterLabel } from "@/lib/schedule/quarters";
import {
  SCHEDULE_EXAMPLE, daysLabel, parseScheduleText, scheduleToText, timeLabel, type ScheduleEntry,
} from "@/lib/schedule/textImport";
import { cn } from "@/lib/utils/cn";
import type { ClassSchedule } from "@/lib/db/types";

export interface ScheduleImport {
  entries: ScheduleEntry[];
  mode: "add" | "replace";
  quarter: string;
  pins: Pin[];
}

interface ScheduleImportSheetProps {
  open: boolean;
  existing: ClassSchedule;
  placeOptions: PlaceOption[];
  saving: boolean;
  onClose: () => void;
  onImport: (result: ScheduleImport) => Promise<boolean>;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;

const keyOf = (entry: ScheduleEntry) => locationKey(entry.title, entry.building_label);

function whereIs(entry: ScheduleEntry, pin: Pin | undefined, savedLabels: string[]): { text: string; placed: boolean; warn: boolean } {
  const typed = pin ?? (entry.lat != null && entry.lng != null ? { lat: entry.lat, lng: entry.lng } : null);
  if (typed) {
    const far = farFromCampus(typed);
    const name = entry.building_label || pin?.label || DROPPED_PIN;
    return { text: `${name} · ${coordinatesLabel(typed)}${far ? " · far from campus, check the minus sign" : ""}`, placed: true, warn: far };
  }
  if (!entry.building_label) return { text: "No building yet · needs a location", placed: false, warn: true };
  if (isOnline(entry.building_label) || savedLabels.includes(entry.building_label.toLowerCase())) {
    return { text: entry.building_label, placed: true, warn: false };
  }
  const campus = resolveCampusPlace(entry.building_label);
  return campus
    ? { text: `${entry.building_label} · ${campus.name}`, placed: true, warn: false }
    : { text: `${entry.building_label} · needs a location`, placed: false, warn: true };
}

export function ScheduleImportSheet({ open, existing, placeOptions, saving, onClose, onImport }: ScheduleImportSheetProps) {
  const [text, setText] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [current] = useState(() => activeQuarter());
  const [quarter, setQuarter] = useState(current);
  const [chosenMode, setChosenMode] = useState<"add" | "replace" | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [pins, setPins] = useState<Record<string, Pin>>({});
  const [placing, setPlacing] = useState(false);
  const [draftPin, setDraftPin] = useState<Pin | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const wasPlacing = useRef(false);

  useEffect(() => {
    if (placing) topRef.current?.scrollIntoView({ block: "start" });
    else if (wasPlacing.current) listRef.current?.scrollIntoView({ block: "start" });
    wasPlacing.current = placing;
  }, [placing]);

  const { entries, problems } = useMemo(() => parseScheduleText(text), [text]);
  const oldClasses = useMemo(
    () => Object.values(existing).flatMap((stops) => stops ?? []).filter(isClassStop),
    [existing],
  );
  const hasClasses = oldClasses.length > 0;
  const mode = chosenMode ?? (oldClasses.some((stop) => stop.quarter !== quarter) ? "replace" : "add");

  async function readFile(file: File) {
    setFileError(null);
    try {
      const lines = scheduleToText(parseIcsSchedule(await file.text()));
      if (!lines) {
        setFileError("No upcoming classes found in that file. Classes that already ended are skipped.");
        return;
      }
      setText((before) => (before.trim() ? `${before.trimEnd()}\n${lines}` : lines));
    } catch {
      setFileError("Couldn't read that file.");
    }
  }

  const savedLabels = placeOptions.filter((option) => option.origin === "saved" && option.lat != null).map((option) => option.label.toLowerCase());
  const rows = entries.map((entry) => ({ entry, key: keyOf(entry), where: whereIs(entry, pins[keyOf(entry)], savedLabels) }));
  const chosen = [...new Map(rows.filter((row) => ticked.includes(row.key)).map((row) => [row.key, row])).values()];
  const missing = rows.filter((row) => !row.where.placed);

  function toggle(key: string) {
    setTicked((keys) => (keys.includes(key) ? keys.filter((item) => item !== key) : [...keys, key]));
  }

  function closeStep() {
    setPlacing(false);
    setDraftPin(null);
  }

  function saveLocation() {
    if (!draftPin) return;
    setPins((before) => ({ ...before, ...Object.fromEntries(chosen.map((row) => [row.key, draftPin])) }));
    setTicked([]);
    closeStep();
  }

  async function submit() {
    const placed = entries.map((entry) => {
      const pin = pins[keyOf(entry)];
      return pin ? { ...entry, lat: pin.lat, lng: pin.lng, building_label: entry.building_label || pin.label } : entry;
    });
    const named = entries.flatMap((entry) => {
      const pin = pins[keyOf(entry)];
      return pin && entry.building_label ? [{ ...pin, label: entry.building_label }] : [];
    });
    if (await onImport({ entries: placed, mode, quarter, pins: named })) {
      setText("");
      setTicked([]);
      setPins({});
      setChosenMode(null);
    }
  }

  const count = plural(entries.length, "item");

  return (
    <BottomSheet
      open={open}
      onClose={() => { closeStep(); onClose(); }}
      label="Import your week"
      snapPoints={[0.94]}
      footer={placing ? (
        <button
          onClick={saveLocation}
          disabled={!draftPin}
          className="w-full rounded-[14px] bg-accent py-3 text-[14px] font-bold text-accent-contrast disabled:opacity-50"
        >
          Save location
        </button>
      ) : (
        <>
        {chosen.length > 0 && (
          <button
            onClick={() => setPlacing(true)}
            className="press mb-2 flex w-full items-center justify-center gap-1.5 rounded-[14px] bg-accent-soft py-3 text-[14px] font-bold text-accent-ink"
          >
            <MapPin className="size-4" /> Set location for {chosen.length}
          </button>
        )}
        <button
          onClick={() => void submit()}
          disabled={entries.length === 0 || saving}
          className="w-full rounded-[14px] bg-accent py-3 text-[14px] font-bold text-accent-contrast disabled:opacity-50"
        >
          {saving ? "Saving…" : entries.length === 0 ? "Import" : hasClasses && mode === "replace" ? `Replace my classes with ${count}` : `Import ${count}`}
        </button>
        </>
      )}
    >
      <div ref={topRef} />
      {placing ? (
        <LocationStep
          names={chosen.map((row) => row.entry.title)}
          options={placeOptions}
          pin={draftPin}
          onPin={setDraftPin}
          onBack={closeStep}
        />
      ) : (
      <>
      <h2 className="font-display text-[20px] font-extrabold text-ink">Import your week</h2>

      <label htmlFor="schedule-text" className="mt-3 block text-[13px] font-bold text-ink">
        One class per line
      </label>
      <p id="schedule-format" className="text-[12px] text-ink-soft">
        Name, days, time, building and room, then coordinates if you have them
      </p>
      <textarea
        id="schedule-text"
        aria-describedby="schedule-format schedule-tags"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={SCHEDULE_EXAMPLE}
        rows={7}
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        className="mt-2 w-full resize-y rounded-[14px] border border-line bg-surface px-3 py-2.5 text-[14px] leading-relaxed text-ink outline-none placeholder:text-ink-faint focus:border-accent"
      />
      <p id="schedule-tags" className="mt-1 text-[11px] leading-relaxed text-ink-faint">
        Coordinates look like 47.6553, -122.3035, or paste a full Google Maps link. For something that isn&apos;t a class, end the line with gym, work, club, study, or home.
      </p>

      <button
        onClick={() => fileRef.current?.click()}
        className="press mt-2 flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-2 text-[12px] font-bold text-ink-soft"
      >
        <CalendarPlus className="size-3.5" /> Use a calendar file (.ics)
      </button>
      <input
        ref={fileRef}
        type="file"
        accept=".ics,text/calendar"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readFile(file);
        }}
      />
      {fileError && <p role="alert" className="mt-2 text-[12px] font-semibold text-danger">{fileError}</p>}

      <div aria-live="polite">
        {problems.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1.5">
            {problems.map((problem) => (
              <li key={problem.line} className="flex items-start gap-2 rounded-[12px] bg-warning/15 px-3 py-2">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />
                <span className="min-w-0 text-[12px] text-ink">
                  <b className="font-bold">Line {problem.line}:</b> {problem.reason}
                  <span className="block truncate text-[11px] text-ink-soft">{problem.text}</span>
                </span>
              </li>
            ))}
          </ul>
        )}

        {entries.length > 0 && (
          <div ref={listRef} className="mt-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-bold text-ink">What will be imported</p>
              {missing.length > 1 && (
                <button onClick={() => setTicked(missing.map((row) => row.key))} className="shrink-0 px-1 text-[12px] font-bold text-accent-ink underline">
                  Tick all {missing.length} missing
                </button>
              )}
            </div>
            <p className="text-[12px] text-ink-soft">
              {missing.length > 0
                ? `${missing.length === 1 ? "One needs" : `${missing.length} need`} a location. Tick any at the same place to set it now.`
                : "Tick any to change its location."}
            </p>
            <div className="mt-2 flex flex-col gap-1.5">
              {rows.map(({ entry, key, where }, i) => (
                <SelectRow key={`${i}-${key}`} checked={ticked.includes(key)} onToggle={() => toggle(key)}>
                  <span className="block text-[13px] font-bold text-ink">{entry.title}</span>
                  <span className="block text-[12px] text-ink-soft">{daysLabel(entry.days)} · {timeLabel(entry)}</span>
                  <span className={cn("flex items-center gap-1 text-[11px]", where.warn ? "text-warning" : "text-ink-soft")}>
                    <MapPin className="size-3 shrink-0" /> {where.text}
                  </span>
                </SelectRow>
              ))}
            </div>
          </div>
        )}
      </div>

      <fieldset className="mt-4">
        <legend className="text-[13px] font-bold text-ink">Quarter</legend>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          {[current, nextQuarter(current)].map((key) => (
            <Choice key={key} name="schedule-quarter" checked={quarter === key} onSelect={() => setQuarter(key)} title={quarterLabel(key)} />
          ))}
        </div>
      </fieldset>

      {hasClasses && (
        <fieldset className="mt-4 pb-2">
          <legend className="text-[13px] font-bold text-ink">Classes already saved</legend>
          <div className="mt-1.5 flex flex-col gap-2">
            <Choice
              name="schedule-mode" checked={mode === "replace"} onSelect={() => setChosenMode("replace")}
              title="Replace them" detail="Removes your saved classes. Gym, work, and other stops stay."
            />
            <Choice
              name="schedule-mode" checked={mode === "add"} onSelect={() => setChosenMode("add")}
              title="Keep them and add these"
            />
          </div>
        </fieldset>
      )}
      </>
      )}
    </BottomSheet>
  );
}

function Choice({ name, checked, onSelect, title, detail }: {
  name: string; checked: boolean; onSelect: () => void; title: string; detail?: string;
}) {
  return (
    <label className={cn(
      "flex min-h-11 cursor-pointer items-center gap-2 rounded-[12px] border px-3 py-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
      checked ? "border-accent bg-accent-soft" : "border-line bg-surface",
    )}>
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold text-ink">{title}</span>
        {detail && <span className="block text-[11px] text-ink-soft">{detail}</span>}
      </span>
      {checked && <Check className="size-4 shrink-0 text-accent" />}
    </label>
  );
}
