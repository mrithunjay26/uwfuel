import { NextResponse } from "next/server";
import { groundFoods } from "../_db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: { name?: unknown; grams?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  const grams = typeof body.grams === "number" && isFinite(body.grams) ? Math.max(0, Math.min(5000, body.grams)) : 0;
  if (name.length < 2) {
    return NextResponse.json({ error: "Name the food first." }, { status: 400 });
  }
  try {
    const [food] = await groundFoods([{ name, grams, calories: 0, protein: 0, carbs: 0, fat: 0 }], 0);
    return NextResponse.json({ item: food.grounded ? { ...food, source: "search" } : null });
  } catch {
    return NextResponse.json({ error: "Lookup failed." }, { status: 502 });
  }
}
