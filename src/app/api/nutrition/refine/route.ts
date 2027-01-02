import { NextResponse } from "next/server";
import { visionAnalyze, fallbackConfigured, UpstreamError } from "../_vision";
import { groundFoods } from "../_db";
import { photoProblem, readPhotos } from "../_photos";
import { refineInstruction, type RefineItem } from "@/lib/nutrition/refine";
import type { ScannedFood } from "@/lib/nutrition/scan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const amount = (value: unknown) => (typeof value === "number" && isFinite(value) && value > 0 ? Math.min(20000, Math.round(value)) : 0);

function readItems(value: unknown): RefineItem[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 40).flatMap((raw) => {
    const item = (raw ?? {}) as Record<string, unknown>;
    const name = typeof item.name === "string" ? item.name.trim().slice(0, 80) : "";
    const ref = amount(item.ref);
    const grams = amount(item.grams);
    return name && ref ? [{ ref, name, ...(grams ? { grams } : {}), calories: amount(item.calories) }] : [];
  });
}

export async function POST(req: Request) {
  let body: { images?: unknown; description?: unknown; items?: unknown; note?: unknown; cohereKey?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  const cohereKey = typeof body.cohereKey === "string" && body.cohereKey ? body.cohereKey : undefined;
  if (!cohereKey && !fallbackConfigured()) {
    return NextResponse.json({ error: "Add your Cohere key in Settings to refine meals." }, { status: 503 });
  }
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
  const description = typeof body.description === "string" ? body.description.trim().slice(0, 400) : "";
  const items = readItems(body.items);
  const images = readPhotos(body.images);
  if (!note) return NextResponse.json({ error: "Say what to change." }, { status: 400 });
  if (items.length === 0) return NextResponse.json({ error: "There is nothing to refine yet." }, { status: 400 });
  const problem = photoProblem(images);
  if (problem) return NextResponse.json({ error: problem.error }, { status: problem.status });

  try {
    const result = await visionAnalyze({ images, cohereKey, instruction: refineInstruction(items, note, description) });
    const source = images.length > 0 ? "vision" as const : "nlp" as const;
    const foods: ScannedFood[] = (await groundFoods(result.items, images.length)).map((food) => ({ ...food, source }));
    return NextResponse.json({ items: foods, ingredients: result.ingredients });
  } catch (e) {
    const status = e instanceof UpstreamError ? e.status : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't refine that." }, { status });
  }
}
