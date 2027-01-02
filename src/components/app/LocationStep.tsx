"use client";

import { useState } from "react";
import { Check, ChevronLeft, MapPin } from "lucide-react";
import { ClassLocationPicker } from "@/components/app/ClassLocationPicker";
import { PlacePicker, type PlaceOption } from "@/components/app/PlacePicker";
import { coordinatesLabel, farFromCampus, type Pin } from "@/lib/schedule/locations";
import { cn } from "@/lib/utils/cn";

interface LocationStepProps {
  names: string[];
  options: PlaceOption[];
  pin: Pin | null;
  onPin: (pin: Pin | null) => void;
  onBack: () => void;
}

export function LocationStep({ names, options, pin, onPin, onBack }: LocationStepProps) {
  const [mapKey, setMapKey] = useState(0);
  const placed = options.filter((option) => option.lat != null && option.lng != null);

  return (
    <div>
      <button onClick={onBack} className="press -ml-2 flex items-center gap-1 px-2 text-[13px] font-bold text-accent-ink">
        <ChevronLeft className="size-4" /> Back
      </button>
      <h2 className="font-display text-[20px] font-extrabold text-ink">Where is it?</h2>
      <p className="text-[12px] text-ink-soft">For {names.join(", ")}. Pick a place, tap the map below, or paste coordinates.</p>

      <p aria-live="polite" className={cn("mt-2 flex min-h-5 items-center gap-1.5 text-[12px] font-semibold", pin && farFromCampus(pin) ? "text-warning" : "text-ink")}>
        {pin && <MapPin className="size-3.5 shrink-0" />}
        {pin
          ? `${pin.label ? `${pin.label} · ` : ""}${coordinatesLabel(pin)}${farFromCampus(pin) ? " · far from campus, check the minus sign" : ""}`
          : "No place picked yet."}
      </p>

      <PlacePicker
        compact
        options={placed}
        autoFocus={false}
        onPick={(place) => {
          onPin({ label: place.label, lat: place.lat as number, lng: place.lng as number });
          setMapKey((key) => key + 1);
        }}
      />

      <div className="mt-2 h-[200px] overflow-hidden rounded-[14px] border border-line">
        <ClassLocationPicker
          key={mapKey}
          lat={pin?.lat ?? null}
          lng={pin?.lng ?? null}
          onChange={(lat, lng) => onPin({ label: "", lat, lng })}
          onClear={() => onPin(null)}
          className="h-full w-full"
        />
      </div>
    </div>
  );
}

export function SelectRow({ checked, onToggle, children }: { checked: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <label className={cn(
      "relative flex min-h-11 cursor-pointer items-center gap-3 rounded-[12px] border px-3 py-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
      checked ? "border-accent bg-accent-soft" : "border-transparent bg-surface-2",
    )}>
      <input type="checkbox" checked={checked} onChange={onToggle} className="sr-only" />
      <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-[6px] border-2", checked ? "border-accent bg-accent text-accent-contrast" : "border-line-strong bg-surface")}>
        {checked && <Check className="size-3.5" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}
