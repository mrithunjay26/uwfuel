import type { MenuRole } from "@/lib/firebase/dining";
import type { FlatMenuItem } from "@/lib/menu/flattenMenu";

export interface MenuCategorySection {
  key: string;
  name: string;
  items: FlatMenuItem[];
}

export interface MenuSection {
  key: string;
  name: string;
  schedule: string;
  servingNow: boolean;
  categories: MenuCategorySection[];
}

export interface StationSection {
  id: string;
  name: string;
  closedToday: boolean;
  menus: MenuSection[];
}

const ROLE_ORDER: Record<MenuRole, number> = { main: 0, protein: 0, side: 1, dessert: 2, beverage: 3 };

export function roleRank(role: MenuRole | undefined): number {
  return role ? ROLE_ORDER[role] ?? 0 : 0;
}

function groupBy<T>(items: T[], keyOf: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  items.forEach((item) => {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  });
  return [...groups.entries()];
}

function menuSections(items: FlatMenuItem[]): MenuSection[] {
  return groupBy(items, (item) => item.menu_name ?? "")
    .map(([name, menuItems]): MenuSection => {
      const schedules = new Set(menuItems.map((item) => item.schedule_text).filter(Boolean));
      return {
        key: name || "menu",
        name,
        schedule: schedules.size === 1 ? [...schedules][0] : "",
        servingNow: menuItems.some((item) => item.available_now),
        categories: groupBy(menuItems, (item) => item.category_key)
          .map(([key, categoryItems]) => ({ key, name: categoryItems[0].category_name, items: categoryItems }))
          .sort((a, b) => roleRank(a.items[0].role) - roleRank(b.items[0].role)),
      };
    })
    .sort((a, b) => Number(b.servingNow) - Number(a.servingNow));
}

export function buildStationSections(items: FlatMenuItem[]): StationSection[] {
  return groupBy(items, (item) => item.location_id)
    .map(([id, stationItems]) => ({
      id,
      name: stationItems[0].location_name,
      closedToday: stationItems[0].served_today === false,
      menus: menuSections(stationItems),
    }))
    .sort((a, b) => Number(b.menus.some((menu) => menu.servingNow)) - Number(a.menus.some((menu) => menu.servingNow)));
}

export function uniqueDishes(items: FlatMenuItem[]): FlatMenuItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.location_id}::${item.name.trim().toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
