/** Sheet and exposure dimensions in mm. Instax Wide is used in landscape. */
export const sheets = {
  wide: [108, 86, 98, 62],
  square: [72, 86, 62, 62],
  mini: [54, 86, 46, 62],
  polaroid: [88, 107, 79, 79],
  panorama: [75, 39, 65, 24],
} as const;
export const papers = {
  white: '#faf9f5',
  cream: '#f4e6ca',
  black: '#1d1d1e',
  slate: '#575b60',
  winter: '#f6f1e9',
};
export type Paper = {
  format: keyof typeof sheets;
  color: keyof typeof papers;
  caption: 'none' | 'logo' | 'date';
  silver: boolean;
  date: string;
};
export function localDate(now: Date) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
}

export function layout(format: Paper['format'], width: number, height: number, limit: number) {
  if (![width, height, limit].every((n) => Number.isFinite(n) && n > 0))
    throw Error('No image to frame.');
  const [w, h, imageW, imageH] = sheets[format];
  const scale = Math.min(width / imageW, height / imageH, limit / Math.max(w, h));
  const cropW = Math.min(width, (height * imageW) / imageH);
  const cropH = Math.min(height, (width * imageH) / imageW);
  const left = Math.round((scale * (w - imageW)) / 2);
  const top = Math.round(scale * 5);
  return {
    width: Math.round(w * scale),
    height: Math.round(h * scale),
    crop: [(width - cropW) / 2, (height - cropH) / 2, cropW, cropH] as const,
    window: [left, top, Math.round(w * scale) - 2 * left, Math.round(scale * imageH)] as const,
  };
}

/** Lift the toe and soften highlights. Grain is monochrome and fixed across live frames. */
export function develop(pixels: Uint8ClampedArray, seed = 17) {
  for (let i = 0; i < pixels.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const grain = ((seed >>> 24) + ((seed >>> 16) & 255) - 255) * 0.035;
    const mid = (pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) / 4;
    const lift = 13 + mid * 0.06 + grain;
    pixels[i] = pixels[i] * 0.87 + lift + 3;
    pixels[i + 1] = pixels[i + 1] * 0.86 + lift;
    pixels[i + 2] = pixels[i + 2] * 0.81 + lift + 5;
  }
  return seed;
}
