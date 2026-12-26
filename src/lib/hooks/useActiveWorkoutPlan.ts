"use client";

import { useEffect, useState } from "react";
import { ref } from "firebase/database";
import { onValue } from "@/lib/offline/db";
import { PATHS } from "@/lib/db/paths";
import { useUserDb } from "@/lib/hooks/useUserDb";
import { readPlanDays } from "@/lib/workout/plans";
import type { ActiveWorkoutPlan } from "@/lib/db/types";

export function useActiveWorkoutPlan(): ActiveWorkoutPlan | null {
  const handle = useUserDb();
  const [plan, setPlan] = useState<ActiveWorkoutPlan | null>(null);

  useEffect(() => {
    if (!handle) { queueMicrotask(() => setPlan(null)); return; }
    return onValue(ref(handle.db, PATHS.activeWorkout(handle.uid)), (snap) => {
      if (!snap.exists()) { setPlan(null); return; }
      const next = snap.val() as ActiveWorkoutPlan;
      setPlan({
        ...next,
        days: readPlanDays(next.days),
      });
    });
  }, [handle]);

  return plan;
}
