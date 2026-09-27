// Lightweight cross-platform "filters" rendered as a tint overlay on media.
export type FilterId = "none" | "warm" | "cool" | "sunset" | "mint" | "noir";

export const FILTERS: { id: FilterId; label: string; color: string | null }[] = [
  { id: "none", label: "None", color: null },
  { id: "warm", label: "Warm", color: "rgba(255,148,54,0.20)" },
  { id: "cool", label: "Cool", color: "rgba(54,140,255,0.20)" },
  { id: "sunset", label: "Sunset", color: "rgba(255,64,129,0.22)" },
  { id: "mint", label: "Mint", color: "rgba(46,214,161,0.20)" },
  { id: "noir", label: "Noir", color: "rgba(0,0,0,0.40)" },
];

export function filterColor(id?: string | null): string | null {
  if (!id) return null;
  return FILTERS.find((f) => f.id === id)?.color ?? null;
}

// Aspect-ratio crop frames for video posts (video cover-fills the frame).
export type CropId = "portrait" | "square" | "reel" | "landscape";

export const CROPS: { id: CropId; label: string; ratio: number }[] = [
  { id: "portrait", label: "4:5", ratio: 4 / 5 },
  { id: "square", label: "1:1", ratio: 1 },
  { id: "reel", label: "9:16", ratio: 9 / 16 },
  { id: "landscape", label: "16:9", ratio: 16 / 9 },
];

export function cropRatio(id?: string | null): number {
  return CROPS.find((c) => c.id === id)?.ratio ?? 4 / 5;
}
