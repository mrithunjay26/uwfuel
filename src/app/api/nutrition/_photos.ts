import { MAX_PHOTOS } from "@/lib/nutrition/scan";

const MAX_PHOTO_CHARS = 1_600_000;
const MAX_TOTAL_CHARS = 4_000_000;

export function readPhotos(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((image): image is string => typeof image === "string" && image.length > 0) : [];
}

export function photoProblem(images: string[]): { error: string; status: number } | null {
  if (images.length > MAX_PHOTOS) return { error: `Use up to ${MAX_PHOTOS} photos.`, status: 400 };
  if (images.some((image) => image.length > MAX_PHOTO_CHARS) || images.reduce((sum, image) => sum + image.length, 0) > MAX_TOTAL_CHARS) {
    return { error: "Those photos are too large. Try fewer or smaller ones.", status: 413 };
  }
  return null;
}
