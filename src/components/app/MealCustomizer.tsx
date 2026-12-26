"use client";

import { useId, useState, type ReactNode } from "react";
import { AlertTriangle, ChevronDown, Minus, Plus } from "lucide-react";
import { itemConflicts, optionConflicts } from "@/lib/dietary/choices";
import type { DietarySafetyProfile } from "@/lib/db/types";
import type { GroupOption, OptionGroup, SideComponent } from "@/lib/firebase/dining";
import {
  SIZE_PROMPT,
  groupQuantity,
  requiredCount,
  setOptionQuantity,
  setSideQuantity,
  type MealSelection,
} from "@/lib/menu/customize";
import type { FlatMenuItem } from "@/lib/menu/flattenMenu";
import { cn } from "@/lib/utils/cn";
import { haptic } from "@/lib/utils/haptics";

const COLLAPSED_KINDS = new Set(["removal", "preparation", "drink_addon"]);

const STATION_GROUPS: { title: string; matches: (component: SideComponent | undefined) => boolean }[] = [
  { title: "Vegetables", matches: (component) => component === "vegetable" },
  { title: "Starches", matches: (component) => component === "starch" },
  { title: "Sauces", matches: (component) => component === "sauce" },
  { title: "Proteins", matches: (component) => component === "protein" },
  { title: "Other", matches: (component) => !component || !["vegetable", "starch", "sauce", "protein"].includes(component) },
];

interface MealCustomizerProps {
  item: FlatMenuItem;
  sides: FlatMenuItem[];
  selection: MealSelection;
  onChange: (selection: MealSelection) => void;
  dietary: DietarySafetyProfile | null;
}

export function MealCustomizer({ item, sides, selection, onChange, dietary }: MealCustomizerProps) {
  const change = (next: MealSelection) => {
    haptic("light");
    onChange(next);
  };
  const hasPrompts = Boolean(item.option_groups?.length);

  return (
    <div className="mt-4 flex flex-col gap-3">
      {item.sizes && item.sizes.length > 0 && (
        <SizePicker item={item} selection={selection} onChange={change} />
      )}
      {(item.option_groups ?? []).map((group, index) => (
        <PromptGroup
          key={index}
          group={group}
          quantityOf={(id) => selection.options[index]?.[id] ?? 0}
          total={groupQuantity(selection, index)}
          onQuantity={(id, quantity) => change(setOptionQuantity(item, selection, index, id, quantity))}
          onClear={() => change({ ...selection, options: { ...selection.options, [index]: {} } })}
          dietary={dietary}
        />
      ))}
      {item.choices_unlisted && (
        <p className="rounded-[12px] bg-warning/10 px-3 py-2 text-[12px] font-semibold text-ink-soft">
          {sides.length > 0
            ? "UW doesn't list the choices for this item. Add what you picked from the station below."
            : "UW doesn't list the choices for this item."}
        </p>
      )}
      {sides.length > 0 && (
        <StationSides
          sides={sides}
          selection={selection}
          onQuantity={(side, quantity) => change(setSideQuantity(selection, side, quantity))}
          startOpen={!hasPrompts || selection.sides.length > 0}
          dietary={dietary}
        />
      )}
    </div>
  );
}

function PromptBox({ title, badge, required, action, children }: {
  title: string;
  badge?: string;
  required?: boolean;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <fieldset className="glass-panel min-w-0 rounded-[16px] p-3">
      <legend className="float-left w-full">
        <span className="flex items-center justify-between gap-2">
          <span className="font-display text-[14px] font-extrabold text-ink">{title}</span>
          {badge && (
            <span className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
              required ? "bg-accent-soft text-accent-ink" : "bg-surface-2 text-ink-soft",
            )}>
              {badge}
            </span>
          )}
        </span>
      </legend>
      <div className="clear-both flex flex-col gap-1.5 pt-2">
        {action}
        {children}
      </div>
    </fieldset>
  );
}

function SizePicker({ item, selection, onChange }: {
  item: FlatMenuItem;
  selection: MealSelection;
  onChange: (selection: MealSelection) => void;
}) {
  const name = useId();
  return (
    <PromptBox title={SIZE_PROMPT} badge="Required" required>
      <div className="flex flex-col gap-1.5">
        {(item.sizes ?? []).map((size) => (
          <ChoiceRow key={size.id} selected={selection.sizeId === size.id}>
            <input
              type="radio"
              name={name}
              checked={selection.sizeId === size.id}
              onChange={() => onChange({ ...selection, sizeId: size.id })}
              className="size-[18px] shrink-0 accent-[var(--accent)]"
            />
            <ChoiceText
              name={size.name}
              price={`$${size.price.toFixed(2)}`}
              calories={size.calories}
            />
          </ChoiceRow>
        ))}
      </div>
    </PromptBox>
  );
}

function PromptGroup({ group, quantityOf, total, onQuantity, onClear, dietary }: {
  group: OptionGroup;
  quantityOf: (optionId: number) => number;
  total: number;
  onQuantity: (optionId: number, quantity: number) => void;
  onClear: () => void;
  dietary: DietarySafetyProfile | null;
}) {
  const name = useId();
  const listId = useId();
  const required = requiredCount(group) > 0;
  const collapsible = !required && COLLAPSED_KINDS.has(group.kind);
  const [open, setOpen] = useState(!collapsible);
  const single = group.max === 1;
  const stepper = !single && group.allow_repeat;
  const full = total >= group.max;

  const optionText = (option: GroupOption) => (
    <ChoiceText
      name={option.name}
      price={option.price_delta > 0 ? `+$${option.price_delta.toFixed(2)}` : ""}
      calories={option.calories}
      allergens={group.kind === "removal" ? undefined : option.allergens ?? []}
      conflicts={optionConflicts(group, option, dietary)}
    />
  );

  return (
    <PromptBox
      title={group.prompt}
      badge={required ? "Required" : `Optional · up to ${group.max}`}
      required={required}
      action={(collapsible || !single || (!required && total > 0)) && (
        <div className="flex items-center gap-3">
          {collapsible && (
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-controls={listId}
              className="flex items-center gap-1 py-1 text-[12px] font-bold text-accent-ink"
            >
              {open ? "Hide" : `Show ${group.options.length} option${group.options.length === 1 ? "" : "s"}`}
              <ChevronDown className={cn("size-3.5 transition", open && "rotate-180")} />
            </button>
          )}
          {!single && (
            <p className="text-[11px] font-semibold text-ink-faint" aria-live="polite">{total} of {group.max} picked</p>
          )}
          {single && !required && total > 0 && (
            <button type="button" onClick={onClear} className="py-1 text-[12px] font-bold text-ink-soft underline">
              Clear
            </button>
          )}
        </div>
      )}
    >
      <div id={listId} hidden={!open} className={cn("flex-col gap-1.5", open ? "flex" : "hidden")}>
        {group.options.map((option) => {
          const quantity = quantityOf(option.id);
          if (stepper) {
            return (
              <ChoiceRow key={option.id} as="div" selected={quantity > 0}>
                {optionText(option)}
                <Stepper name={option.name} quantity={quantity} canAdd={!full} onQuantity={(next) => onQuantity(option.id, next)} />
              </ChoiceRow>
            );
          }
          const checked = quantity > 0;
          const disabled = !single && !checked && full;
          return (
            <ChoiceRow key={option.id} selected={checked} disabled={disabled}>
              <input
                type={single ? "radio" : "checkbox"}
                name={name}
                checked={checked}
                disabled={disabled}
                onClick={single && !required && checked ? onClear : undefined}
                onChange={(event) => onQuantity(option.id, event.target.checked ? 1 : 0)}
                className="size-[18px] shrink-0 accent-[var(--accent)]"
              />
              {optionText(option)}
            </ChoiceRow>
          );
        })}
      </div>
    </PromptBox>
  );
}

function StationSides({ sides, selection, onQuantity, startOpen, dietary }: {
  sides: FlatMenuItem[];
  selection: MealSelection;
  onQuantity: (side: FlatMenuItem, quantity: number) => void;
  startOpen: boolean;
  dietary: DietarySafetyProfile | null;
}) {
  const [open, setOpen] = useState(startOpen);
  const listId = useId();
  const picked = selection.sides.reduce((sum, side) => sum + side.quantity, 0);
  const groups = STATION_GROUPS
    .map(({ title, matches }) => ({ title, items: sides.filter((side) => matches(side.component)) }))
    .filter((group) => group.items.length > 0);

  return (
    <section className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={listId}
        className="flex items-center justify-between gap-2 py-1 text-left"
      >
        <span>
          <span className="block font-display text-[14px] font-extrabold text-ink">Add from this station</span>
          <span className="block text-[11px] text-ink-soft">
            {picked > 0 ? `${picked} added` : "Sold separately. Each one adds its own price."}
          </span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-ink-soft transition", open && "rotate-180")} />
      </button>
      <div id={listId} hidden={!open} className={cn("flex-col gap-3", open ? "flex" : "hidden")}>
        {groups.map((group) => (
          <PromptBox key={group.title} title={group.title}>
            <div className="flex flex-col gap-1.5">
              {group.items.map((side) => {
                const quantity = selection.sides.find((choice) => choice.item.unique_key === side.unique_key)?.quantity ?? 0;
                return (
                  <ChoiceRow key={side.unique_key} as="div" selected={quantity > 0}>
                    <ChoiceText
                      name={side.name}
                      price={side.price > 0 ? `+$${side.price.toFixed(2)}` : ""}
                      calories={side.calories_known === false ? undefined : side.calories}
                      allergens={side.allergens}
                      conflicts={itemConflicts(side, dietary)}
                    />
                    <Stepper name={side.name} quantity={quantity} canAdd={quantity < 9} onQuantity={(next) => onQuantity(side, next)} />
                  </ChoiceRow>
                );
              })}
            </div>
          </PromptBox>
        ))}
      </div>
    </section>
  );
}

function ChoiceRow({ as: Tag = "label", selected, disabled, children }: {
  as?: "label" | "div";
  selected: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Tag className={cn(
      "flex min-h-11 items-center gap-2.5 rounded-[12px] border px-3 py-2 transition",
      selected ? "border-accent bg-accent-soft" : "border-line bg-surface-2",
      disabled ? "opacity-50" : Tag === "label" && "cursor-pointer",
    )}>
      {children}
    </Tag>
  );
}

function ChoiceText({ name, price, calories, allergens, conflicts = [] }: {
  name: string;
  price: string;
  calories?: number;
  allergens?: string[];
  conflicts?: string[];
}) {
  const facts = [
    typeof calories === "number" ? `${Math.round(calories)} cal` : "cal n/a",
    ...(allergens ? [allergens.length > 0 ? allergens.join(", ") : "Allergens not listed"] : []),
  ];
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 text-[13px] font-bold text-ink">{name}</span>
        {price && <span className="shrink-0 text-[12px] font-bold text-ink">{price}</span>}
      </span>
      <span className="block text-[11px] text-ink-soft">{facts.join(" · ")}</span>
      {conflicts.length > 0 && (
        <span className="mt-0.5 flex items-start gap-1 text-[11px] font-bold text-danger">
          <AlertTriangle className="mt-px size-3 shrink-0" /> {conflicts.join(". ")}
        </span>
      )}
    </span>
  );
}

function Stepper({ name, quantity, canAdd, onQuantity }: {
  name: string;
  quantity: number;
  canAdd: boolean;
  onQuantity: (quantity: number) => void;
}) {
  return (
    <span role="group" aria-label={`${name} quantity`} className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={() => onQuantity(quantity - 1)}
        disabled={quantity === 0}
        aria-label={`Remove one ${name}`}
        className="press grid size-9 place-items-center rounded-full bg-surface text-ink disabled:opacity-35"
      >
        <Minus className="size-4" />
      </button>
      <span aria-live="polite" className="w-5 text-center text-[14px] font-bold text-ink">{quantity}</span>
      <button
        type="button"
        onClick={() => onQuantity(quantity + 1)}
        disabled={!canAdd}
        aria-label={`Add one ${name}`}
        className="press grid size-9 place-items-center rounded-full bg-accent text-accent-contrast disabled:opacity-35"
      >
        <Plus className="size-4" />
      </button>
    </span>
  );
}
