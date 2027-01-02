"use client";

import { useMemo, useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { activeQuarter, scheduleGroups } from "@/lib/schedule/quarters";
import { cn } from "@/lib/utils/cn";
import type { ClassSchedule } from "@/lib/db/types";

interface ScheduleCleanupSheetProps {
  open: boolean;
  existing: ClassSchedule;
  saving: boolean;
  onClose: () => void;
  onDelete: (groupKeys: string[]) => Promise<boolean>;
}

export function ScheduleCleanupSheet({ open, existing, saving, onClose, onDelete }: ScheduleCleanupSheetProps) {
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const groups = useMemo(() => scheduleGroups(existing, activeQuarter()), [existing]);
  const isPicked = (key: string, kind: string) => changed[key] ?? (kind === "past" || kind === "untagged");
  const picked = groups.filter((group) => isPicked(group.key, group.kind));
  const total = picked.reduce((sum, group) => sum + group.count, 0);

  async function submit() {
    if (await onDelete(picked.map((group) => group.key))) setChanged({});
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      label="Delete old classes"
      snapPoints={[0.7, 0.94]}
      footer={
        <button
          onClick={() => void submit()}
          disabled={total === 0 || saving}
          className="w-full rounded-[14px] bg-danger py-3 text-[14px] font-bold text-white disabled:opacity-50"
        >
          {saving ? "Deleting…" : total === 0 ? "Choose what to delete" : `Delete ${total} from every day`}
        </button>
      }
    >
      <h2 className="font-display text-[20px] font-extrabold text-ink">Delete old classes</h2>
      <p className="mt-1 text-[12px] text-ink-soft">Checked groups are removed from the whole week. Check the names first.</p>
      <ul className="mt-3 flex flex-col gap-2">
        {groups.map((group) => {
          const on = isPicked(group.key, group.kind);
          return (
            <li key={group.key}>
              <label className={cn("flex cursor-pointer items-start gap-3 rounded-[14px] border p-3", on ? "border-danger bg-danger/10" : "border-line bg-surface")}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(event) => setChanged((before) => ({ ...before, [group.key]: event.target.checked }))}
                  className="mt-0.5 size-5 !min-h-0 shrink-0 accent-[var(--danger)]"
                />
                <span className="min-w-0">
                  <span className="block text-[13px] font-bold text-ink">
                    {group.label}{group.kind === "current" ? " (keep unless you dropped them)" : ""}
                  </span>
                  <span className="block text-[12px] text-ink-soft">{group.titles.join(", ")}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </BottomSheet>
  );
}
