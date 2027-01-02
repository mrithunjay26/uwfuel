import { NextResponse } from "next/server";
import { visionAnalyze, fallbackConfigured, UpstreamError } from "../_vision";
import { groundFoods } from "../_db";
import { photoProblem, readPhotos } from "../_photos";
import type { ScannedFood } from "@/lib/nutrition/scan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  let body: { images?: unknown; cohereKey?: unknown; note?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  const images = readPhotos(body.images);
  const cohereKey = typeof body.cohereKey === "string" && body.cohereKey ? body.cohereKey : undefined;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : undefined;
  if (!cohereKey && !fallbackConfigured()) {
    return NextResponse.json(
      { error: "Add your Cohere key in Settings to scan meals." },
      { status: 503 },
    );
  }
  if (images.length === 0) {
    return NextResponse.json({ error: "Missing photo." }, { status: 400 });
  }
  const problem = photoProblem(images);
  if (problem) return NextResponse.json({ error: problem.error }, { status: problem.status });
  try {
    const result = await visionAnalyze({ images, cohereKey, note });
    const items: ScannedFood[] = (await groundFoods(result.items, images.length)).map((f) => ({
      ...f,
      source: "vision" as const,
    }));
    return NextResponse.json({ items, ingredients: result.ingredients });
  } catch (e) {
    const status = e instanceof UpstreamError ? e.status : 502;
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Couldn't read that photo." },
      { status },
    );
  }
}
