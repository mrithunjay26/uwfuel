"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Building2, CalendarPlus, Check, ChevronDown, ChevronUp, Copy, MapPin, Plus, Repeat, Route,
  Search, Star, Trash2, X,
} from "lucide-react";
import { useUserDb } from "@/lib/hooks/useUserDb";
import { Portal } from "@/components/ui/Portal";
import { saveClassSchedule, saveSavedPlace, deleteSavedPlace } from "@/lib/db/userDb";
import { useSavedPlaces, type SavedPlaceEntry } from "@/lib/hooks/useSavedPlaces";
import { ClassLocationPicker } from "@/components/app/ClassLocationPicker";
import { DayRouteMap, type DayRoutePoint } from "@/components/app/DayRouteMap";
import { CAMPUS_BUILDINGS, resolveCampusPlace } from "@/lib/campus/buildings";
import { haptic } from "@/lib/utils/haptics";
import { ScheduleCleanupSheet } from "@/components/app/ScheduleCleanupSheet";
import { ScheduleImportSheet, type ScheduleImport } from "@/components/app/ScheduleImportSheet";
import { fmtTime, toMinutes } from "@/lib/schedule/dayPlan";
import { activeQuarter, isClassStop, quarterLabel, removeGroups, scheduleGroups } from "@/lib/schedule/quarters";
import { WEEK_ORDER, applyImport } from "@/lib/schedule/textImport";
import { useSheetDrag } from "@/lib/hooks/useSheetDrag";
import { DragHandle } from "@/components/ui/DragHandle";
import type { ClassSchedule, ClassStop, ScheduleTag, Weekday } from "@/lib/db/types";

const WEEKDAYS: { key: Weekday; label: string }[] = [
  { key: "monday",    label: "Mon" },
  { key: "tuesday",   label: "Tue" },
  { key: "wednesday", label: "Wed" },
  { key: "thursday",  label: "Thu" },
  { key: "friday",    label: "Fri" },
  { key: "saturday",  label: "Sat" },
  { key: "sunday",    label: "Sun" },
];

interface ClassScheduleModalProps {
  open:    boolean;
  initial: ClassSchedule | null;
  onClose: () => void;
  startImport?: boolean;
}

interface DraftStop {
  id:             string;
  title:          string;
  building_label: string;
  start_time:     string;
  end_time:       string;
  lat:            number | null;
  lng:            number | null;
  tag:            ScheduleTag;
  quarter?:       string;
}

const SCHEDULE_TAGS: { id: ScheduleTag; label: string; icon: string }[] = [
  { id: "class", label: "Class", icon: "🎓" },
  { id: "home",  label: "Home",  icon: "🏠" },
  { id: "gym",   label: "Gym",   icon: "💪" },
  { id: "club",  label: "Club",  icon: "🎭" },
  { id: "work",  label: "Work",  icon: "💼" },
  { id: "study", label: "Study", icon: "📚" },
  { id: "other", label: "Other", icon: "📌" },
];

interface PlaceOption {
  label: string;
  lat: number | null;
  lng: number | null;
  origin: "saved" | "schedule" | "campus";
  savedId?: string;
}

function newStop(): DraftStop {
  return {
    id: crypto.randomUUID(),
    title: "",
    building_label: "",
    start_time: "09:00",
    end_time: "10:00",
    lat: null,
    lng: null,
    tag: "class",
    quarter: activeQuarter(),
  };
}

const emptyWeek = (): Record<Weekday, DraftStop[]> => ({
  monday: [], tuesday: [], wednesday: [], thursday: [],
  friday: [], saturday: [], sunday: [],
});

function sameStop(a: DraftStop, b: DraftStop): boolean {
  return a.title.trim() === b.title.trim()
    && a.building_label.trim() === b.building_label.trim()
    && a.start_time === b.start_time;
}

function toDraft(schedule: ClassSchedule | null): Record<Weekday, DraftStop[]> {
  const week = emptyWeek();
  for (const day of WEEK_ORDER) {
    week[day] = (schedule?.[day] ?? []).map((stop) => ({
      id:             stop.id || crypto.randomUUID(),
      title:          stop.title ?? "",
      building_label: stop.building_label,
      start_time:     stop.start_time,
      end_time:       stop.end_time,
      lat:            stop.lat ?? null,
      lng:            stop.lng ?? null,
      tag:            stop.tag ?? "class",
      quarter:        stop.quarter,
    }));
  }
  return week;
}

function toSchedule(draft: Record<Weekday, DraftStop[]>): ClassSchedule {
  const out: ClassSchedule = {};
  for (const day of WEEK_ORDER) {
    const stops = draft[day].filter((stop) => stop.building_label.trim() || stop.title.trim());
    if (stops.length === 0) continue;
    out[day] = stops
      .sort((a, b) => a.start_time.localeCompare(b.start_time))
      .map(({ quarter, ...stop }): ClassStop => ({
        ...stop,
        title:          stop.title.trim(),
        building_label: stop.building_label.trim() || stop.title.trim(),
        source:         "manual",
        ...(quarter && isClassStop(stop) ? { quarter } : {}),
      }));
  }
  return out;
}

function firstDay(): Weekday {
  const today = WEEK_ORDER[(new Date().getDay() + 6) % 7];
  return today === "saturday" || today === "sunday" ? "monday" : today;
}

export function ClassScheduleModal({ open, ...props }: ClassScheduleModalProps) {
  return open ? <ScheduleEditor {...props} /> : null;
}

function ScheduleEditor({ initial, onClose, startImport = false }: Omit<ClassScheduleModalProps, "open">) {
  const drag = useSheetDrag(onClose);
  const handle = useUserDb();
  const { places: savedPlaces } = useSavedPlaces();

  const [activeDay,  setActiveDay]  = useState<Weekday>(firstDay);
  const [schedule,   setSchedule]   = useState(() => toDraft(initial));
  const [saving,     setSaving]     = useState(false);
  const [error,      setError]      = useState<string | null>(null);
  const [pinningId,  setPinningId]  = useState<string | null>(null);
  const [pickerId,   setPickerId]   = useState<string | null>(null);
  const [repeatId,   setRepeatId]   = useState<string | null>(null);
  const [showDayMap, setShowDayMap] = useState(false);
  const [copyOpen,   setCopyOpen]   = useState(false);
  const [editingId,  setEditingId]  = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(startImport);
  const [cleanOpen,  setCleanOpen]  = useState(false);
  const [notice,     setNotice]     = useState<{ text: string; before: ClassSchedule } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [loaded,     setLoaded]     = useState(initial);
  if (loaded !== initial) {
    setLoaded(initial);
    setSchedule(toDraft(initial));
    setPinningId(null);
    setPickerId(null);
    setRepeatId(null);
    setEditingId(null);
  }

  const dayRoutePoints = useMemo<DayRoutePoint[]>(() => {
    return schedule[activeDay]
      .filter((s) => s.lat != null && s.lng != null && s.building_label.trim())
      .slice()
      .sort((a, b) => a.start_time.localeCompare(b.start_time))
      .map((s) => ({
        lat: s.lat as number,
        lng: s.lng as number,
        label: s.title.trim() || s.building_label.trim(),
        time: `${s.start_time} to ${s.end_time}`,
      }));
  }, [schedule, activeDay]);

  const placeOptions = useMemo<PlaceOption[]>(() => {
    const seen = new Set<string>();
    const out: PlaceOption[] = [];

    for (const p of savedPlaces) {
      const key = p.label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ label: p.label, lat: p.lat, lng: p.lng, origin: "saved", savedId: p.id });
    }
    for (const day of Object.keys(schedule) as Weekday[]) {
      for (const s of schedule[day]) {
        const label = s.building_label.trim();
        if (!label) continue;
        const key = label.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ label, lat: s.lat, lng: s.lng, origin: "schedule" });
      }
    }
    for (const b of CAMPUS_BUILDINGS) {
      const key = b.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ label: b.name, lat: b.lat, lng: b.lng, origin: "campus" });
    }
    return out;
  }, [savedPlaces, schedule]);

  const stops = schedule[activeDay];

  function mutateDay(day: Weekday, fn: (list: DraftStop[]) => DraftStop[]) {
    setSchedule((prev) => ({ ...prev, [day]: fn(prev[day]) }));
  }

  function addStop() {
    const stop = newStop();
    mutateDay(activeDay, (list) => [...list, stop]);
    setEditingId(stop.id);
    setPickerId(stop.id);
    haptic("light");
    requestAnimationFrame(() => document.getElementById(`stop-${stop.id}`)?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }

  function removeStop(id: string) {
    mutateDay(activeDay, (list) => list.filter((s) => s.id !== id));
    if (pinningId === id) setPinningId(null);
    if (pickerId === id) setPickerId(null);
    if (repeatId === id) setRepeatId(null);
  }

  function updateStop<K extends keyof DraftStop>(id: string, field: K, value: DraftStop[K]) {
    mutateDay(activeDay, (list) => list.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  }

  function onLabelBlur(stop: DraftStop) {
    if (stop.lat != null || !stop.building_label.trim()) return;
    const match = resolveCampusPlace(stop.building_label);
    if (match) {
      mutateDay(activeDay, (list) =>
        list.map((s) => (s.id === stop.id ? { ...s, lat: match.lat, lng: match.lng } : s)));
    }
  }

  function applyPlace(id: string, place: PlaceOption) {
    mutateDay(activeDay, (list) =>
      list.map((s) => (s.id === id ? { ...s, building_label: place.label, lat: place.lat, lng: place.lng } : s)));
    setPickerId(null);
    haptic("light");
  }

  async function toggleSavedPlace(stop: DraftStop) {
    if (!handle || !stop.building_label.trim()) return;
    const existing = savedPlaces.find((p) => p.label.toLowerCase() === stop.building_label.trim().toLowerCase());
    haptic("light");
    if (existing) await deleteSavedPlace(handle.db, handle.uid, existing.id).catch(() => {});
    else await saveSavedPlace(handle.db, handle.uid, {
      label: stop.building_label.trim(), lat: stop.lat, lng: stop.lng,
    }).catch(() => {});
  }

  function toggleRepeat(stop: DraftStop, day: Weekday) {
    if (day === activeDay) return;
    haptic("light");
    setSchedule((prev) => {
      const match = prev[day].find((s) => sameStop(s, stop));
      return {
        ...prev,
        [day]: match
          ? prev[day].filter((s) => s.id !== match.id)
          : [...prev[day], { ...stop, id: crypto.randomUUID() }],
      };
    });
  }

  function copyDayTo(day: Weekday) {
    if (day === activeDay) return;
    haptic("light");
    setSchedule((prev) => {
      const additions = prev[activeDay]
        .filter((s) => s.building_label.trim() || s.title.trim())
        .filter((s) => !prev[day].some((t) => sameStop(t, s)))
        .map((s) => ({ ...s, id: crypto.randomUUID() }));
      return { ...prev, [day]: [...prev[day], ...additions] };
    });
  }

  function clearDay() {
    if (stops.length === 0) return;
    mutateDay(activeDay, () => []);
    haptic("medium");
  }

  function chooseDay(day: Weekday) {
    setActiveDay(day);
    setCopyOpen(false);
    setPickerId(null);
    setRepeatId(null);
    setPinningId(null);
    setEditingId(null);
    listRef.current?.scrollTo({ top: 0 });
  }

  async function persist(next: ClassSchedule): Promise<boolean> {
    if (!handle) {
      setError("Log in again, then retry.");
      return false;
    }
    setSaving(true);
    setError(null);
    try {
      await saveClassSchedule(handle.db, handle.uid, next);
      setSchedule(toDraft(next));
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    if (await persist(toSchedule(schedule))) onClose();
  }

  async function runImport({ entries, mode, quarter }: ScheduleImport): Promise<boolean> {
    const before = toSchedule(schedule);
    const next = applyImport(before, entries, { mode, quarter, savedPlaces });
    const saved = await persist(next);
    if (saved) {
      haptic("success");
      setNotice({ text: `Your ${quarterLabel(quarter)} week is saved.`, before });
      if (!next[activeDay]) setActiveDay(WEEK_ORDER.find((day) => next[day]) ?? activeDay);
    }
    setImportOpen(false);
    return saved;
  }

  async function runCleanup(keys: string[]): Promise<boolean> {
    const before = toSchedule(schedule);
    const saved = await persist(removeGroups(before, keys));
    if (saved) {
      haptic("medium");
      setNotice({ text: "Old classes deleted.", before });
    }
    setCleanOpen(false);
    return saved;
  }

  async function undo() {
    if (notice && await persist(notice.before)) setNotice(null);
  }

  const saved = toSchedule(schedule);
  const past = scheduleGroups(saved, activeQuarter()).filter((group) => group.kind === "past");
  const totalStops = (Object.keys(schedule) as Weekday[])
    .reduce((n, d) => n + schedule[d].filter((s) => s.building_label.trim() || s.title.trim()).length, 0);

  return (
    <Portal>
      <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Class schedule"
        className="glass-strong animate-rise fixed inset-x-0 bottom-0 z-50 mx-auto flex h-[94dvh] max-w-[480px] flex-col rounded-t-[28px] pt-3"
        style={drag.sheetStyle}
      >
        <DragHandle handleProps={drag.handleProps} />

        <div className="flex shrink-0 items-center justify-between px-5">
          <div>
            <h2 className="font-display text-[20px] font-extrabold text-ink">Class Schedule</h2>
            <p className="text-[11px] text-ink-soft">
              {totalStops === 0 ? "Add your timetable once and the app plans around it." : `${totalStops} stop${totalStops === 1 ? "" : "s"} this week`}
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-full bg-surface-3 text-ink-soft">
            <X className="size-4" />
          </button>
        </div>

        <div role="group" aria-label="Day of the week" className="mt-2 grid shrink-0 grid-cols-7 gap-1 border-b border-line/60 px-4 pb-3">
          {WEEKDAYS.map(({ key, label }) => {
            const count = schedule[key].filter((s) => s.building_label.trim() || s.title.trim()).length;
            const on = activeDay === key;
            return (
              <button
                key={key}
                onClick={() => chooseDay(key)}
                aria-pressed={on}
                aria-label={`${label}, ${count} stop${count === 1 ? "" : "s"}`}
                className={`flex !min-w-0 flex-col items-center justify-center rounded-[12px] py-1 text-[12px] font-bold leading-tight transition ${
                  on ? "bg-accent text-accent-contrast" : "bg-surface-2 text-ink-soft"
                }`}
              >
                {label}
                <span className={`text-[11px] ${on ? "text-accent-contrast" : "text-ink-faint"}`}>{count || "–"}</span>
              </button>
            );
          })}
        </div>

        <div ref={listRef} data-schedule-scroll className="thin-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 pt-3">
        {notice && (
          <div role="status" className="mb-3 flex items-center justify-between gap-3 rounded-[12px] bg-success/15 px-3 py-1">
            <span className="text-[12px] font-semibold text-ink">{notice.text}</span>
            <button onClick={() => void undo()} disabled={saving} className="shrink-0 px-2 text-[12px] font-bold text-accent-ink underline">Undo</button>
          </div>
        )}
        {!notice && past.length > 0 && (
          <button onClick={() => setCleanOpen(true)} className="press mb-3 w-full rounded-[12px] bg-warning/15 px-3 py-2.5 text-left text-[12px] font-semibold text-ink">
            You still have classes from {past.map((group) => group.label).join(" and ")}. <span className="font-bold text-accent-ink underline">Delete them</span>
          </button>
        )}

        <div className="flex gap-2">
          <button
            onClick={() => setImportOpen(true)}
            className="press flex flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-accent-soft px-3 py-2 text-[12px] font-bold text-accent-ink"
          >
            <CalendarPlus className="size-3.5" /> Import week
          </button>
          {totalStops > 0 && (
            <button
              onClick={() => setCleanOpen(true)}
              className="press flex flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-surface-2 px-3 py-2 text-[12px] font-bold text-danger"
            >
              <Trash2 className="size-3.5" /> Delete old
            </button>
          )}
        </div>

        <div className="mt-3">
          {stops.length === 0 ? (
            <div className="py-6 text-center">
              <span className="text-2xl">📚</span>
              <p className="mt-2 text-[13px] font-semibold text-ink">No classes on {WEEKDAYS.find((d) => d.key === activeDay)?.label}</p>
              <p className="text-[12px] text-ink-soft">Add one below, or import your whole week.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {stops.map((stop) => {
                const isPinning = pinningId === stop.id;
                const isPicking = pickerId === stop.id;
                const isRepeating = repeatId === stop.id;
                const hasPin = stop.lat != null && stop.lng != null;
                const isSaved = savedPlaces.some((p) => p.label.toLowerCase() === stop.building_label.trim().toLowerCase());
                const repeatDays = WEEKDAYS.filter((d) => d.key !== activeDay && schedule[d.key].some((s) => sameStop(s, stop)));

                if (editingId !== stop.id) {
                  return (
                    <button
                      key={stop.id}
                      id={`stop-${stop.id}`}
                      onClick={() => setEditingId(stop.id)}
                      aria-expanded={false}
                      className="press flex w-full items-center gap-3 rounded-[14px] bg-surface-2 px-3 py-2.5 text-left"
                    >
                      <span className="w-[62px] shrink-0">
                        <span className="block text-[12px] font-extrabold text-ink">{fmtTime(toMinutes(stop.start_time))}</span>
                        <span className="block text-[11px] text-ink-faint">{fmtTime(toMinutes(stop.end_time))}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-bold text-ink">{stop.title || stop.building_label || "Untitled"}</span>
                        <span className={`block truncate text-[11px] ${hasPin ? "text-ink-soft" : "text-warning"}`}>
                          {stop.building_label || "No building"}{hasPin ? "" : " · not pinned"}
                        </span>
                      </span>
                      <ChevronDown className="size-4 shrink-0 text-ink-faint" />
                    </button>
                  );
                }

                return (
                  <div key={stop.id} id={`stop-${stop.id}`} className="scroll-mt-2 rounded-[14px] bg-surface-2 p-3">
                    <button
                      onClick={() => { setEditingId(null); setPickerId(null); setPinningId(null); setRepeatId(null); }}
                      aria-expanded
                      className="-mt-1 mb-1 flex w-full items-center justify-between text-[12px] font-bold text-ink-soft"
                    >
                      Editing <span className="flex items-center gap-1 text-accent-ink">Done <ChevronUp className="size-4" /></span>
                    </button>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Class name, like CSE 142"
                        value={stop.title}
                        onChange={(e) => updateStop(stop.id, "title", e.target.value)}
                        className="min-w-0 flex-1 rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-faint focus:border-accent"
                      />
                      <button
                        onClick={() => removeStop(stop.id)}
                        aria-label="Remove class"
                        className="grid size-8 shrink-0 place-items-center rounded-full bg-surface text-danger"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <button
                        onClick={() => { setPickerId(isPicking ? null : stop.id); setRepeatId(null); }}
                        className="press flex min-w-0 flex-1 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 py-2 text-left"
                      >
                        <Building2 className={`size-3.5 shrink-0 ${hasPin ? "text-success" : "text-ink-faint"}`} />
                        <span className={`min-w-0 flex-1 truncate text-[13px] ${stop.building_label ? "text-ink" : "text-ink-faint"}`}>
                          {stop.building_label || "Choose a building"}
                        </span>
                        <ChevronDown className={`size-3.5 shrink-0 text-ink-faint transition-transform ${isPicking ? "rotate-180" : ""}`} />
                      </button>
                      <button
                        onClick={() => void toggleSavedPlace(stop)}
                        disabled={!stop.building_label.trim()}
                        aria-label={isSaved ? "Remove from saved places" : "Save this place for reuse"}
                        title={isSaved ? "Saved — reuse on any day" : "Save this place for reuse"}
                        className={`grid size-8 shrink-0 place-items-center rounded-full disabled:opacity-40 ${isSaved ? "bg-accent text-accent-contrast" : "bg-surface text-ink-faint"}`}
                      >
                        <Star className={`size-3.5 ${isSaved ? "fill-current" : ""}`} />
                      </button>
                    </div>

                    {isPicking && (
                      <PlacePicker
                        options={placeOptions}
                        onPick={(p) => applyPlace(stop.id, p)}
                        onManual={(text) => { updateStop(stop.id, "building_label", text); setPickerId(null); }}
                      />
                    )}

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {SCHEDULE_TAGS.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => updateStop(stop.id, "tag", t.id)}
                          className={`press flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                            (stop.tag ?? "class") === t.id ? "bg-accent text-accent-contrast" : "bg-surface-3 text-ink-soft"
                          }`}
                        >
                          <span aria-hidden>{t.icon}</span> {t.label}
                        </button>
                      ))}
                    </div>

                    <div className="mt-2 flex gap-2">
                      <label className="flex-1">
                        <span className="text-[10px] font-semibold text-ink-soft">Start</span>
                        <input
                          type="time"
                          value={stop.start_time}
                          onChange={(e) => updateStop(stop.id, "start_time", e.target.value)}
                          className="mt-0.5 w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] text-ink outline-none focus:border-accent"
                        />
                      </label>
                      <label className="flex-1">
                        <span className="text-[10px] font-semibold text-ink-soft">End</span>
                        <input
                          type="time"
                          value={stop.end_time}
                          onChange={(e) => updateStop(stop.id, "end_time", e.target.value)}
                          className="mt-0.5 w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] text-ink outline-none focus:border-accent"
                        />
                      </label>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <button
                        onClick={() => { setPinningId(isPinning ? null : stop.id); setPickerId(null); onLabelBlur(stop); }}
                        className={`press flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                          isPinning ? "bg-accent text-accent-contrast" : hasPin ? "bg-success/15 text-success" : "bg-surface-3 text-ink-soft"
                        }`}
                      >
                        <MapPin className="size-3" />
                        {isPinning ? "Close map" : hasPin ? "Pinned" : "Pin on map"}
                      </button>

                      <button
                        onClick={() => { setRepeatId(isRepeating ? null : stop.id); setPickerId(null); }}
                        className={`press flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                          isRepeating ? "bg-accent text-accent-contrast" : repeatDays.length > 0 ? "bg-accent-soft text-accent-ink" : "bg-surface-3 text-ink-soft"
                        }`}
                      >
                        <Repeat className="size-3" />
                        {repeatDays.length > 0 ? `Also ${repeatDays.map((d) => d.label).join(", ")}` : "Repeat on days"}
                      </button>

                      {hasPin && (
                        <button
                          onClick={() => { updateStop(stop.id, "lat", null); updateStop(stop.id, "lng", null); }}
                          className="text-[11px] font-semibold text-ink-faint"
                        >
                          Clear pin
                        </button>
                      )}
                    </div>

                    {isRepeating && (
                      <div className="mt-2 flex flex-wrap gap-1.5 rounded-[12px] bg-surface p-2">
                        {WEEKDAYS.filter((d) => d.key !== activeDay).map((d) => {
                          const on = schedule[d.key].some((s) => sameStop(s, stop));
                          return (
                            <button
                              key={d.key}
                              onClick={() => toggleRepeat(stop, d.key)}
                              className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                                on ? "bg-accent text-accent-contrast" : "bg-surface-2 text-ink-soft"
                              }`}
                            >
                              {on && <Check className="size-3" />}
                              {d.label}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {isPinning && (
                      <>
                        <div className="mt-2 overflow-hidden rounded-[12px] border border-line" style={{ height: "190px" }}>
                          <ClassLocationPicker
                            lat={stop.lat}
                            lng={stop.lng}
                            onChange={(lat, lng) => {
                              mutateDay(activeDay, (list) => list.map((s) => (s.id === stop.id ? { ...s, lat, lng } : s)));
                            }}
                            onClear={() => {
                              mutateDay(activeDay, (list) => list.map((s) => (s.id === stop.id ? { ...s, lat: null, lng: null } : s)));
                            }}
                            className="h-full w-full"
                          />
                        </div>
                        <p className="mt-1.5 text-center text-[10px] text-ink-faint">
                          Tap the map to place a pin · drag to fine-tune
                        </p>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <button
          onClick={addStop}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-[12px] border border-dashed border-line-strong py-2.5 text-[13px] font-semibold text-ink-soft"
        >
          <Plus className="size-4" /> Add class
        </button>

        {stops.length > 0 && (
          <div className="mt-2 flex items-center gap-2">
            <button
              onClick={() => setCopyOpen((c) => !c)}
              aria-expanded={copyOpen}
              className="press flex items-center gap-1.5 rounded-full px-2 py-1.5 text-[12px] font-bold text-ink-soft"
            >
              <Copy className="size-3" /> Copy day to…
            </button>
            <button onClick={clearDay} className="press rounded-full px-2 py-1.5 text-[12px] font-bold text-danger">
              Clear {WEEKDAYS.find((d) => d.key === activeDay)?.label}
            </button>
          </div>
        )}
        {copyOpen && (
          <div className="mt-2 flex flex-wrap gap-1.5 rounded-[12px] bg-surface-2 p-2">
            {WEEKDAYS.filter((d) => d.key !== activeDay).map((d) => (
              <button
                key={d.key}
                onClick={() => copyDayTo(d.key)}
                className="press rounded-full bg-surface px-2.5 py-1 text-[11px] font-bold text-ink"
              >
                + {d.label}
              </button>
            ))}
          </div>
        )}

        {dayRoutePoints.length > 0 && (
          <div className="mt-3">
            <button
              onClick={() => setShowDayMap((s) => !s)}
              className="flex w-full items-center justify-between rounded-[12px] bg-surface-2 px-3 py-2"
            >
              <span className="flex items-center gap-2 text-[13px] font-bold text-ink">
                <Route className="size-4 text-accent" />
                Day route · {dayRoutePoints.length} stop{dayRoutePoints.length === 1 ? "" : "s"}
              </span>
              {showDayMap ? <ChevronUp className="size-4 text-ink-soft" /> : <ChevronDown className="size-4 text-ink-soft" />}
            </button>
            {showDayMap && (
              <div className="mt-2 overflow-hidden rounded-[14px] border border-line" style={{ height: "180px" }}>
                <DayRouteMap points={dayRoutePoints} className="h-full w-full" />
              </div>
            )}
          </div>
        )}

        </div>

        <div className="shrink-0 border-t border-line/60 px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-3">
          {error && <p role="alert" className="mb-2 text-[12px] text-danger">{error}</p>}
          <button
            onClick={() => void handleSave()}
            disabled={saving}
            className="w-full rounded-[14px] bg-accent py-3 text-[14px] font-bold text-accent-contrast disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save schedule"}
          </button>
        </div>
      </div>

      <ScheduleImportSheet
        open={importOpen}
        existing={saved}
        savedLabels={savedPlaces.map((place) => place.label.toLowerCase())}
        saving={saving}
        onClose={() => setImportOpen(false)}
        onImport={runImport}
      />
      <ScheduleCleanupSheet
        open={cleanOpen}
        existing={saved}
        saving={saving}
        onClose={() => setCleanOpen(false)}
        onDelete={runCleanup}
      />
    </Portal>
  );
}

const ORIGIN_LABEL: Record<PlaceOption["origin"], string> = {
  saved: "Saved",
  schedule: "In your week",
  campus: "UW buildings",
};

function PlacePicker({
  options,
  onPick,
  onManual,
}: {
  options: PlaceOption[];
  onPick: (p: PlaceOption) => void;
  onManual: (text: string) => void;
}) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    const list = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
    return list.slice(0, 40);
  }, [options, q]);

  const groups: PlaceOption["origin"][] = ["saved", "schedule", "campus"];

  return (
    <div className="mt-2 rounded-[12px] border border-line bg-surface p-2">
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-faint" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search buildings or saved places…"
          className="w-full rounded-[10px] border border-line bg-surface-2 py-2 pl-8 pr-3 text-[13px] text-ink outline-none focus:border-accent"
        />
      </div>

      <div className="thin-scrollbar mt-2 max-h-[190px] overflow-y-auto">
        {matches.length === 0 ? (
          <button
            onClick={() => onManual(query.trim())}
            disabled={!query.trim()}
            className="press w-full rounded-[10px] bg-surface-2 px-3 py-2 text-left text-[12px] font-semibold text-ink disabled:opacity-40"
          >
            Use “{query.trim() || "…"}” as a custom place
          </button>
        ) : (
          groups.map((origin) => {
            const rows = matches.filter((m) => m.origin === origin);
            if (rows.length === 0) return null;
            return (
              <div key={origin} className="mb-1.5">
                <p className="px-1 py-1 text-[9px] font-bold uppercase tracking-wide text-ink-faint">{ORIGIN_LABEL[origin]}</p>
                {rows.map((p, i) => (
                  <button
                    key={`${origin}-${i}`}
                    onClick={() => onPick(p)}
                    className="press flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left hover:bg-surface-2"
                  >
                    {origin === "saved"
                      ? <Star className="size-3.5 shrink-0 fill-current text-accent" />
                      : <Building2 className="size-3.5 shrink-0 text-ink-faint" />}
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink">{p.label}</span>
                    {p.lat != null && <MapPin className="size-3 shrink-0 text-success" />}
                  </button>
                ))}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
