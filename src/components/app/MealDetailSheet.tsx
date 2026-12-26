"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import { AlertTriangle, Check, Clock, MapPin, Plus, ShoppingBag, X } from "lucide-react";
import { MealCustomizer } from "@/components/app/MealCustomizer";
import type { DietarySafetyProfile } from "@/lib/db/types";
import { selectionWarnings } from "@/lib/dietary/choices";
import { isOrderable, orderUrlFor, needsSearchAssist } from "@/lib/dining/ordering";
import type { FlatMenuItem } from "@/lib/menu/flattenMenu";
import {
  EMPTY_SELECTION,
  caloriesLabel,
  needsChoices,
  priceLabel,
  sidesFor,
  startingPrice,
  totals,
  validate,
  type MealSelection,
} from "@/lib/menu/customize";
import { useOnboardingProfile } from "@/lib/hooks/useOnboardingProfile";
import { formatMoney } from "@/lib/utils/nutrition";
import { BottomSheet } from "@/components/ui/BottomSheet";

interface MealDetailSheetProps {
  item: FlatMenuItem | null;
  onClose: () => void;
  onLog?: (item: FlatMenuItem, selection: MealSelection) => void;
  isLogging?: boolean;
  allItems?: FlatMenuItem[];
  presetSides?: FlatMenuItem[];
  actionLabel?: string;
}

export function MealDetailSheet({
  item,
  onClose,
  onLog,
  isLogging,
  allItems = [],
  presetSides = [],
  actionLabel = "Log this meal",
}: MealDetailSheetProps) {
  const { profile } = useOnboardingProfile();
  const dietary = profile?.dietary ?? null;
  const [picked, setPicked] = useState<{ key: string; selection: MealSelection } | null>(null);
  const customizable = item != null && needsChoices(item);

  if (!item && picked) setPicked(null);

  const selection: MealSelection = item && picked?.key === item.unique_key
    ? picked.selection
    : { ...EMPTY_SELECTION, sides: presetSides.map((side) => ({ item: side, quantity: 1 })) };

  const stationSides = item ? sidesFor(item, allItems) : [];
  const stationKeys = new Set(stationSides.map((side) => side.unique_key));
  const sides = [...presetSides.filter((side) => !stationKeys.has(side.unique_key)), ...stationSides];

  return (
    <BottomSheet
      open={item != null}
      onClose={onClose}
      label={item?.name}
      snapPoints={customizable ? [0.92] : [0.6, 0.92]}
      footer={item ? (
        <DetailFooter
          item={item}
          selection={selection}
          customizable={customizable}
          dietary={dietary}
          onLog={onLog}
          isLogging={isLogging}
          actionLabel={actionLabel}
        />
      ) : null}
    >
      {item ? (
        <DetailBody item={item} selection={selection} onClose={onClose}>
          {customizable && (
            <MealCustomizer
              key={item.unique_key}
              item={item}
              sides={sides}
              selection={selection}
              onChange={(next) => setPicked({ key: item.unique_key, selection: next })}
              dietary={dietary}
            />
          )}
        </DetailBody>
      ) : null}
    </BottomSheet>
  );
}

function DetailBody({ item, selection, onClose, children }: {
  item: FlatMenuItem;
  selection: MealSelection;
  onClose: () => void;
  children?: ReactNode;
}) {
  const total = totals(item, selection);
  const carbsEstimated = !((item.carbs_grams ?? 0) > 0);
  const fatEstimated = !((item.fat_grams ?? 0) > 0);
  const calorieText = total.calories > 0
    ? `${total.caloriesIncomplete ? "≥ " : ""}${Math.round(total.calories)}`
    : "N/A";

  const macroCells = [
    { label: "Calories", value: calorieText, unit: "", color: "text-flame" },
    { label: "Protein", value: Math.round(total.protein).toString(), unit: "g", color: "text-protein" },
    { label: "Carbs", value: Math.round(total.carbs).toString(), unit: carbsEstimated ? "g*" : "g", color: "text-carbs" },
    { label: "Fat", value: Math.round(total.fat).toString(), unit: fatEstimated ? "g*" : "g", color: "text-fat" },
  ];

  const descText = (item.description ?? "").trim();
  const ingText = item.ingredients.join(", ").trim();
  const normStr = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const duplicateText = Boolean(descText && ingText && (
    normStr(descText) === normStr(ingText) ||
    normStr(descText).includes(normStr(ingText)) ||
    normStr(ingText).includes(normStr(descText))
  ));
  const showDescription = Boolean(descText) && !duplicateText;

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-semibold text-ink-soft">
            {item.category_name}
          </span>
          <h2 className="mt-1.5 font-display text-[20px] font-extrabold leading-tight text-ink">{item.name}</h2>
        </div>
        <button onClick={onClose} aria-label="Close" className="tap-target grid shrink-0 place-items-center rounded-full bg-surface-3 text-ink-soft">
          <X className="size-4" />
        </button>
      </div>

      {item.image_url && (
        <div className="relative mt-3 h-40 w-full overflow-hidden rounded-[18px] bg-surface-2">
          <Image src={item.image_url} alt={item.name} fill className="object-cover" unoptimized />
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 font-semibold text-ink-soft">
          <MapPin className="size-3 text-accent" /> {item.location_name}
        </span>
        <span className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-bold ${item.available_now ? "bg-success/15 text-success" : "bg-surface-3 text-ink-faint"}`}>
          <span className={`size-1.5 rounded-full ${item.available_now ? "bg-success" : "bg-ink-faint"}`} />
          {item.available_now ? "Available now" : item.served_today === false ? "Closed today · typical menu" : "Not served now"}
        </span>
        {startingPrice(item) > 0 && (
          <span className="ml-auto font-display text-[18px] font-extrabold text-ink">{priceLabel(item)}</span>
        )}
      </div>

      {item.schedule_text && (
        <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-ink-faint">
          <Clock className="size-3" /> {item.schedule_text}
        </p>
      )}

      <div className="mt-4 grid grid-cols-4 gap-2">
        {macroCells.map((m) => (
          <div key={m.label} className="glass-panel rounded-[14px] px-2 py-3 text-center">
            <p className={`font-display text-[18px] font-extrabold ${m.color}`}>
              {m.value}<span className="text-[11px] font-bold text-ink-faint">{m.unit}</span>
            </p>
            <p className="mt-0.5 text-[10px] font-semibold text-ink-soft">{m.label}</p>
          </div>
        ))}
      </div>
      {(carbsEstimated || fatEstimated) && (
        <p className="mt-1.5 text-[10px] text-ink-faint">* carbs / fat estimated from calories &amp; protein</p>
      )}

      {children}

      {showDescription && (
        <div className="mt-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">Description</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{item.description}</p>
        </div>
      )}

      {item.ingredients.length > 0 && (
        <div className="mt-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">Ingredients</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{item.ingredients.join(", ")}</p>
        </div>
      )}

      {item.allergens.length > 0 ? (
        <div className="mt-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">Allergens</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {item.allergens.map((a) => (
              <span key={a} className="rounded-full bg-danger/10 px-2.5 py-0.5 text-[11px] font-semibold text-danger">{a}</span>
            ))}
          </div>
        </div>
      ) : (
        <p className="mt-4 text-[12px] font-semibold text-ink-soft">
          UW doesn&apos;t list allergens for this item. Ask at the station if you have an allergy.
        </p>
      )}
    </>
  );
}

function DetailFooter({ item, selection, customizable, dietary, onLog, isLogging, actionLabel }: {
  item: FlatMenuItem;
  selection: MealSelection;
  customizable: boolean;
  dietary: DietarySafetyProfile | null;
  onLog?: (item: FlatMenuItem, selection: MealSelection) => void;
  isLogging?: boolean;
  actionLabel: string;
}) {
  const orderable = isOrderable(item);
  const total = totals(item, selection);
  const check = validate(item, selection);
  const warnings = selectionWarnings(item, selection, dietary);
  return (
    <div className="flex flex-col gap-2">
      {customizable && (
        <>
          <div aria-live="polite" className="flex items-baseline justify-between gap-3">
            <span className="font-display text-[20px] font-extrabold text-ink">{formatMoney(total.price)}</span>
            <span className="text-[13px] font-bold text-ink-soft">
              {caloriesLabel(total.calories, total.caloriesIncomplete)} · {Math.round(total.protein)}g protein
            </span>
          </div>
          {warnings.length > 0 && (
            <div role="alert" className="flex items-start gap-2 rounded-[12px] bg-danger/10 px-3 py-2 text-[12px] font-semibold text-danger">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span>{warnings.map((warning) => `${warning.name}: ${warning.reasons.join(", ")}`).join(". ")}</span>
            </div>
          )}
          {check.missing.length > 0 && (
            <p aria-live="polite" className="text-[12px] font-semibold text-ink-soft">
              Still needed: {check.missing.join(", ")}
            </p>
          )}
        </>
      )}
      {onLog && (
        <button
          onClick={() => onLog(item, selection)}
          disabled={isLogging || !check.ok}
          className="press flex w-full items-center justify-center gap-2 rounded-[16px] bg-accent py-3.5 text-[15px] font-bold text-accent-contrast shadow-[var(--shadow-md)] disabled:opacity-60"
        >
          {isLogging ? <><Check className="size-4" /> Logging…</> : <><Plus className="size-4" strokeWidth={2.5} /> {actionLabel}</>}
        </button>
      )}
      {orderable && (
        <button
          onClick={() => {
            if (needsSearchAssist(item)) {
              navigator.clipboard?.writeText(item.name).catch(() => {});
            }
            window.open(orderUrlFor(item), "_blank", "noopener,noreferrer");
          }}
          className="press flex w-full items-center justify-center gap-2 rounded-[16px] border border-accent/35 bg-accent-soft py-3 text-[14px] font-bold text-accent-ink"
        >
          <ShoppingBag className="size-4" /> Order on Dub Grub
        </button>
      )}
      {orderable && needsSearchAssist(item) && (
        <p className="text-center text-[11px] text-ink-faint">
          Opens Dub Grub &amp; copies “{item.name}” so you can search it.
        </p>
      )}
    </div>
  );
}
