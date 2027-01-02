"use client";

import { useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarPlus, Check, MapPin } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { resolveCampusPlace } from "@/lib/campus/buildings";
import { parseIcsSchedule } from "@/lib/schedule/ics";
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
}

interface ScheduleImportSheetProps {
  open: boolean;
  existing: ClassSchedule;
  savedLabels: string[];
  saving: boolean;
  onClose: () => void;
  onImport: (result: ScheduleImport) => Promise<boolean>;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;

export function ScheduleImportSheet({ open, existing, savedLabels, saving, onClose, onImport }: ScheduleImportSheetProps) {
  const [text, setText] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [current] = useState(() => activeQuarter());
  const [quarter, setQuarter] = useState(current);
  const [chosenMode, setChosenMode] = useState<"add" | "replace" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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

  async function submit() {
    if (await onImport({ entries, mode, quarter })) {
      setText("");
      setChosenMode(null);
    }
  }

  const count = plural(entries.length, "item");

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      label="Import your week"
      snapPoints={[0.94]}
      footer={
        <button
          onClick={() => void submit()}
          disabled={entries.length === 0 || saving}
          className="w-full rounded-[14px] bg-accent py-3 text-[14px] font-bold text-accent-contrast disabled:opacity-50"
        >
          {saving ? "Saving…" : entries.length === 0 ? "Import" : hasClasses && mode === "replace" ? `Replace my classes with ${count}` : `Import ${count}`}
        </button>
      }
    >
      <h2 className="font-display text-[20px] font-extrabold text-ink">Import your week</h2>

      <label htmlFor="schedule-text" className="mt-3 block text-[13px] font-bold text-ink">
        One class per line
      </label>
      <p id="schedule-format" className="text-[12px] text-ink-soft">
        Name, days, time, building and room
      </p>
      <textarea
        id="schedule-text"
        aria-describedby="schedule-format schedule-tags"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={SCHEDULE_EXAMPLE}
        rows={6}
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        className="mt-2 w-full resize-y rounded-[14px] border border-line bg-surface px-3 py-2.5 text-[14px] leading-relaxed text-ink outline-none placeholder:text-ink-faint focus:border-accent"
      />
      <p id="schedule-tags" className="mt-1 text-[11px] leading-relaxed text-ink-faint">
        For something that isn&apos;t a class, end the line with gym, work, club, study, or home.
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
          <ul aria-label="What will be imported" className="mt-3 flex flex-col gap-1.5">
            {entries.map((entry, i) => {
              const saved = savedLabels.includes(entry.building_label.toLowerCase());
              const place = resolveCampusPlace(entry.building_label);
              return (
                <li key={`${i}-${entry.title}`} className="rounded-[12px] bg-surface-2 px-3 py-2">
                  <p className="text-[13px] font-bold text-ink">{entry.title}</p>
                  <p className="text-[12px] text-ink-soft">{daysLabel(entry.days)} · {timeLabel(entry)}</p>
                  <p className={cn("flex items-center gap-1 text-[11px]", place || saved ? "text-ink-soft" : "text-warning")}>
                    <MapPin className="size-3 shrink-0" />
                    {!entry.building_label
                      ? "No building yet"
                      : saved
                        ? entry.building_label
                        : place
                          ? `${entry.building_label} · ${place.name}`
                          : `${entry.building_label} · not on our map, so pin it after importing`}
                  </p>
                </li>
              );
            })}
          </ul>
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
