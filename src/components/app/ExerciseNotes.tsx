"use client";

import { useState } from "react";
import { NotebookPen, Pencil } from "lucide-react";
import type { ExerciseNote } from "@/lib/db/types";

export function ExerciseNotes({ name, note, onSave }: {
  name: string;
  note: ExerciseNote | null;
  onSave: (setup: string, form: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [setup, setSetup] = useState("");
  const [form, setForm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function startEditing() {
    setSetup(note?.setup ?? "");
    setForm(note?.form ?? "");
    setError(null);
    setEditing(true);
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(setup, form);
      setEditing(false);
    } catch {
      setError("Couldn't save this note. Try again.");
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div className="mb-2.5 rounded-[12px] border border-accent/30 bg-accent-soft/40 p-3">
        <label className="block text-[11px] font-bold text-ink">
          Machine setup
          <textarea
            autoFocus
            value={setup}
            onChange={(event) => setSetup(event.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Seat 4, back pad 2, narrow handles"
            className="mt-1 w-full resize-none rounded-[10px] border border-line bg-surface px-3 py-2 text-[12px] font-normal text-ink outline-none focus:border-accent"
          />
        </label>
        <label className="mt-2 block text-[11px] font-bold text-ink">
          Form notes
          <textarea
            value={form}
            onChange={(event) => setForm(event.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="Elbows tucked, pause at the bottom"
            className="mt-1 w-full resize-none rounded-[10px] border border-line bg-surface px-3 py-2 text-[12px] font-normal text-ink outline-none focus:border-accent"
          />
        </label>
        <p className="mt-1.5 text-[10px] text-ink-soft">Saved to {name}. You&apos;ll see it every day this exercise comes up.</p>
        {error && <p role="alert" className="mt-1.5 text-[11px] font-semibold text-danger">{error}</p>}
        <div className="mt-2 flex gap-2">
          <button onClick={() => void save()} disabled={saving} className="press flex-1 rounded-[10px] bg-accent py-2 text-[12px] font-bold text-accent-contrast disabled:opacity-60">{saving ? "Saving…" : "Save notes"}</button>
          <button onClick={() => setEditing(false)} className="press rounded-[10px] bg-surface-3 px-4 py-2 text-[12px] font-bold text-ink-soft">Cancel</button>
        </div>
      </div>
    );
  }

  if (!note) {
    return (
      <button onClick={startEditing} className="press mb-2.5 flex w-full items-center gap-1.5 rounded-[10px] border border-dashed border-line-strong px-3 py-2 text-left text-[12px] font-semibold text-ink-soft">
        <NotebookPen className="size-3.5 text-accent" /> Add machine setup or form notes
      </button>
    );
  }

  return (
    <div className="mb-2.5 rounded-[10px] bg-surface-2 px-3 py-2">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] font-bold text-ink-soft"><NotebookPen className="size-3.5" /> Your notes</span>
        <button onClick={startEditing} className="press flex items-center gap-1 text-[11px] font-bold text-accent-ink"><Pencil className="size-3" /> Edit</button>
      </div>
      {note.setup && <p className="mt-1.5 whitespace-pre-wrap break-words text-[12px] leading-relaxed text-ink"><b className="font-bold">Setup:</b> {note.setup}</p>}
      {note.form && <p className="mt-1 whitespace-pre-wrap break-words text-[12px] leading-relaxed text-ink"><b className="font-bold">Form:</b> {note.form}</p>}
    </div>
  );
}
