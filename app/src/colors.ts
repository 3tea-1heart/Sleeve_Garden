import type { VisualFeature } from "./model";

export type Hsv = { h: number; s: number; v: number };

export function hexToHsv(hex: string): Hsv {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const i = Math.floor(h * 6) % 6;
  const f = h * 6 - Math.floor(h * 6);
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  const [r, g, b] = [
    [v, t, p],
    [q, v, p],
    [p, v, t],
    [p, q, v],
    [t, p, v],
    [v, p, q],
  ][i];
  return (
    "#" +
    [r, g, b]
      .map((x) => Math.round(x * 255).toString(16).padStart(2, "0"))
      .join("")
  );
}

export function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 1;
  return Math.min(d, 1 - d);
}

export function colorDistance(f: VisualFeature, target: Hsv): number {
  return Math.sqrt(
    hueDistance(f.avg.h, target.h) ** 2 +
      (f.avg.s - target.s) ** 2 +
      (f.avg.v - target.v) ** 2,
  );
}

export function sortByHue<T>(rows: T[], hue: (row: T) => number | undefined) {
  return [...rows].sort((a, b) => (hue(a) ?? 1) - (hue(b) ?? 1));
}

export function rankByColor<T>(rows: T[], distance: (row: T) => number) {
  return rows
    .map((row, i) => ({ row, d: distance(row), i }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map(({ row }) => row);
}
