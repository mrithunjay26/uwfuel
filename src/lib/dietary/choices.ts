import type { DietarySafetyProfile } from "@/lib/db/types";
import type { GroupOption, OptionGroup } from "@/lib/firebase/dining";
import { assessDietarySafety, isDietaryConflict, type DietaryCandidate } from "@/lib/dietary/safety";
import { chosenOptions, requiredCount, type MealSelection } from "@/lib/menu/customize";
import type { FlatMenuItem } from "@/lib/menu/flattenMenu";

const PLANT_MILK = /\b(oat|soy|almond|coconut|cashew|macadamia|hemp|rice|pea) ?milk\b/gi;
const VEGAN_SWAP = /\bvegan \w+/gi;
const LEFT_OUT = /^(no|without|hold|remove)\b/i;

function conflictReasons(candidate: DietaryCandidate, profile: DietarySafetyProfile | null): string[] {
  const assessment = assessDietarySafety(candidate, profile);
  return isDietaryConflict(assessment) ? assessment.reasons : [];
}

export function optionConflicts(
  group: OptionGroup,
  option: GroupOption,
  profile: DietarySafetyProfile | null,
): string[] {
  if (group.kind === "removal" || LEFT_OUT.test(option.name.trim())) return [];
  const name = option.name.replace(PLANT_MILK, "$1").replace(VEGAN_SWAP, "vegan");
  return conflictReasons({ name, allergens: option.allergens }, profile);
}

export function itemConflicts(item: FlatMenuItem, profile: DietarySafetyProfile | null): string[] {
  return conflictReasons(item, profile);
}

export function hasUnsafeRequiredGroup(item: FlatMenuItem, profile: DietarySafetyProfile | null): boolean {
  if (!profile) return false;
  return (item.option_groups ?? []).some((group) => {
    const needed = requiredCount(group);
    if (needed === 0) return false;
    const safe = group.options.filter((option) => optionConflicts(group, option, profile).length === 0).length;
    return safe < (group.allow_repeat ? 1 : needed);
  });
}

export function isMenuItemBlocked(item: FlatMenuItem, profile: DietarySafetyProfile | null): boolean {
  return itemConflicts(item, profile).length > 0 || hasUnsafeRequiredGroup(item, profile);
}

export function filterSafeMenuItems(items: FlatMenuItem[], profile: DietarySafetyProfile | null): FlatMenuItem[] {
  return items.filter((item) => !isMenuItemBlocked(item, profile));
}

export function selectionWarnings(
  item: FlatMenuItem,
  selection: MealSelection,
  profile: DietarySafetyProfile | null,
): { name: string; reasons: string[] }[] {
  return [
    ...chosenOptions(item, selection).map(({ group, option }) => ({
      name: option.name,
      reasons: optionConflicts(group, option, profile),
    })),
    ...selection.sides.map(({ item: side }) => ({ name: side.name, reasons: itemConflicts(side, profile) })),
  ].filter((warning) => warning.reasons.length > 0);
}
