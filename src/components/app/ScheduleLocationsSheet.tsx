"use client";

import { useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { LocationStep, SelectRow } from "@/components/app/LocationStep";
import type { PlaceOption } from "@/components/app/PlacePicker";
import type { Pin, UnplacedGroup } from "@/lib/schedule/locations";
import { daysLabel } from "@/lib/schedule/textImport";

interface ScheduleLocationsSheetProps {
  open: boolean;
  groups: UnplacedGroup[];
  placeOptions: PlaceOption[];
  saving: boolean;
  onClose: () => void;
  onSave: (keys: string[], pin: Pin) => Promise<boolean>;
}

export function ScheduleLocationsSheet({ open, groups, placeOptions, saving, onClose, onSave }: ScheduleLocationsSheetProps) {
  const [ticked, setTicked] = useState<string[]>([]);
  const [placing, setPlacing] = useState(false);
  const [pin, setPin] = useState<Pin | null>(null);

  const selected = groups.length === 1 ? groups : groups.filter((group) => ticked.includes(group.key));

  function reset() {
    setTicked([]);
    setPlacing(false);
    setPin(null);
  }

  async function save() {
    if (pin && await onSave(selected.map((group) => group.key), pin)) reset();
  }

  return (
    <BottomSheet
      open={open}
      onClose={() => { reset(); onClose(); }}
      label="Add locations"
      snapPoints={[0.94]}
      footer={placing ? (
        <button
          onClick={() => void save()}
          disabled={!pin || saving || selected.length === 0}
          className="w-full rounded-[14px] bg-accent py-3 text-[14px] font-bold text-accent-contrast disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save location"}
        </button>
      ) : (
        <button
          onClick={() => setPlacing(true)}
          disabled={selected.length === 0}
          className="w-full rounded-[14px] bg-accent py-3 text-[14px] font-bold text-accent-contrast disabled:opacity-50"
        >
          {selected.length === 0 ? "Set location" : `Set location for ${selected.length}`}
        </button>
      )}
    >
      {placing ? (
        <LocationStep
          names={selected.map((group) => group.title)}
          options={placeOptions}
          pin={pin}
          onPin={setPin}
          onBack={() => { setPlacing(false); setPin(null); }}
        />
      ) : (
        <>
          <h2 className="font-display text-[20px] font-extrabold text-ink">Add locations</h2>
          <p className="text-[12px] text-ink-soft">Tick the ones at the same place, then set where it is.</p>
          <div className="mt-3 flex flex-col gap-1.5">
            {groups.map((group) => (
              <SelectRow
                key={group.key}
                checked={selected.includes(group)}
                onToggle={() => setTicked((keys) => (keys.includes(group.key) ? keys.filter((key) => key !== group.key) : [...keys, group.key]))}
              >
                <span className="block text-[13px] font-bold text-ink">{group.title}</span>
                <span className="block text-[12px] text-ink-soft">{daysLabel(group.days)} · {group.label || "No building yet"}</span>
              </SelectRow>
            ))}
          </div>
        </>
      )}
    </BottomSheet>
  );
}
