"use client";

import { useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronUp, CircleHelp, ShieldCheck, X } from "lucide-react";
import type { Assessment, EstimateEvidence, Verdict } from "@/lib/nutrition/evidence";

const VERDICTS: Record<Verdict, { label: string; className: string; Icon: typeof Check }> = {
  confirmed: { label: "Sources agree", className: "bg-success/15 text-success", Icon: ShieldCheck },
  plausible: { label: "Looks reasonable", className: "bg-surface-3 text-ink-soft", Icon: CircleHelp },
  check: { label: "Double-check", className: "bg-warning/15 text-warning", Icon: AlertTriangle },
};

export function VerdictChip({ verdict }: { verdict: Verdict }) {
  const { label, className, Icon } = VERDICTS[verdict];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${className}`}>
      <Icon className="size-3" /> {label}
    </span>
  );
}

function portionNote(evidence: EstimateEvidence, portionSet: boolean): string {
  if (portionSet) return "You set the portion, so the range only covers differences between sources.";
  if (evidence.photos === 0) return "The portion comes from your description. Adjust the grams if you know the weight.";
  const from = evidence.photos > 1 ? `${evidence.photos} photos` : "one photo";
  return `The portion was judged from ${from}${evidence.scaleCue ? `, using the ${evidence.scaleCue} for scale` : ""}. Databases can't confirm that part, so adjust the grams if they look wrong.`;
}

export function EstimateCheck({ assessment, evidence, grams, portionSet }: {
  assessment: Assessment;
  evidence: EstimateEvidence;
  grams: number;
  portionSet: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { verdict, low, high, sources, warnings } = assessment;

  return (
    <div className="mt-2.5 rounded-[12px] border border-line px-3 py-2">
      <button onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        <span className="min-w-0 flex-1 text-[12px] font-bold text-ink">Likely {low} to {high} kcal</span>
        <VerdictChip verdict={verdict} />
        {open ? <ChevronUp className="size-3.5 shrink-0 text-ink-faint" /> : <ChevronDown className="size-3.5 shrink-0 text-ink-faint" />}
      </button>

      {warnings.length > 0 && (
        <ul className="mt-1.5 flex flex-col gap-1">
          {warnings.map((warning) => (
            <li key={warning} className="flex gap-1.5 text-[11px] leading-snug text-ink-soft"><AlertTriangle className="mt-0.5 size-3 shrink-0 text-warning" /> {warning}</li>
          ))}
        </ul>
      )}

      {open && (
        <div className="mt-2 border-t border-line pt-2">
          <p className="text-[11px] font-bold text-ink">What each source says for {Math.round(grams)} g</p>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {sources.map((source) => (
              <li key={source.key} className="flex items-center gap-2 text-[11px]">
                <span className={`grid size-4 shrink-0 place-items-center rounded-full ${source.agrees ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}>
                  {source.agrees ? <Check className="size-2.5" aria-label="Agrees" /> : <X className="size-2.5" aria-label="Differs" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{source.label}</span>
                  <span className="block truncate text-ink-faint">{source.food}</span>
                </span>
                <span className="shrink-0 font-bold text-ink">{source.calories} kcal</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-soft">{portionNote(evidence, portionSet)}</p>
        </div>
      )}
    </div>
  );
}
