import type { OptionGroup } from "@/lib/firebase/dining";
import type { FlatMenuItem } from "@/lib/menu/flattenMenu";

const KEY = "uwfuel.public-menu-cache";

type PackedItem = Omit<FlatMenuItem, "option_groups"> & { group_refs?: number[] };

interface PackedMenu {
  savedAt: string;
  items: PackedItem[];
  groups?: OptionGroup[];
}

export function packMenu(items: FlatMenuItem[]): PackedMenu {
  const refs = new Map<OptionGroup, number>();
  const packed = items.map(({ option_groups, ...item }): PackedItem => {
    if (!option_groups?.length) return item;
    const group_refs = option_groups.map((group) => {
      const known = refs.get(group);
      if (known !== undefined) return known;
      refs.set(group, refs.size);
      return refs.size - 1;
    });
    return { ...item, group_refs };
  });
  return { savedAt: new Date().toISOString(), items: packed, groups: [...refs.keys()] };
}

export function unpackMenu(menu: PackedMenu | null): FlatMenuItem[] {
  if (!Array.isArray(menu?.items)) return [];
  return menu.items.map(({ group_refs, ...item }) => {
    const groups = (group_refs ?? []).flatMap((ref) => menu.groups?.[ref] ?? []);
    return groups.length > 0 ? { ...item, option_groups: groups } : item;
  });
}

export function saveMenuCache(items: FlatMenuItem[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(packMenu(items))); } catch {}
}

export function readMenuCache(): FlatMenuItem[] {
  try { return unpackMenu(JSON.parse(localStorage.getItem(KEY) || "null") as PackedMenu | null); } catch { return []; }
}
