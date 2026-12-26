import { NextResponse } from "next/server";
import { visionAnalyze, fallbackConfigured, UpstreamError } from "../_vision";
import { groundFoods } from "../_db";
import { MAX_PHOTOS, type ScannedFood } from "@/lib/nutrition/scan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_PHOTO_CHARS = 1_600_000;
const MAX_TOTAL_CHARS = 4_000_000;

export async function POST(req: Request) {
  let body: { images?: unknown; cohereKey?: unknown; note?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  const images = Array.isArray(body.images)
    ? body.images.filter((image): image is string => typeof image === "string" && image.length > 0)
    : [];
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
  if (images.length > MAX_PHOTOS) {
    return NextResponse.json({ error: `Use up to ${MAX_PHOTOS} photos.` }, { status: 400 });
  }
  if (images.some((image) => image.length > MAX_PHOTO_CHARS) || images.reduce((sum, image) => sum + image.length, 0) > MAX_TOTAL_CHARS) {
    return NextResponse.json({ error: "Those photos are too large. Try fewer or smaller ones." }, { status: 413 });
  }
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
