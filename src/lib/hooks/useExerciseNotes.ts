"use client";

import { useCallback, useEffect, useState } from "react";
import { ref } from "firebase/database";
import { onValue } from "@/lib/offline/db";
import { PATHS } from "@/lib/db/paths";
import { saveExerciseNote } from "@/lib/db/userDb";
import { useUserDb } from "@/lib/hooks/useUserDb";
import { exerciseNoteKey } from "@/lib/workout/notes";
import type { ExerciseNote } from "@/lib/db/types";

export function useExerciseNotes() {
  const handle = useUserDb();
  const [notes, setNotes] = useState<Record<string, ExerciseNote>>({});

  useEffect(() => {
    if (!handle) { queueMicrotask(() => setNotes({})); return; }
    return onValue(ref(handle.db, PATHS.exerciseNotes(handle.uid)), (snap) => {
      setNotes(snap.exists() ? snap.val() as Record<string, ExerciseNote> : {});
    });
  }, [handle]);

  const noteFor = useCallback((name: string): ExerciseNote | null => notes[exerciseNoteKey(name)] ?? null, [notes]);

  const saveNote = useCallback(async (name: string, setup: string, form: string) => {
    if (!handle) throw new Error("Sign in to save notes.");
    await saveExerciseNote(handle.db, handle.uid, name, setup, form);
  }, [handle]);

  return { noteFor, saveNote };
}
