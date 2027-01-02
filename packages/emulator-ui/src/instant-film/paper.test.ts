import { expect, test } from 'vite-plus/test';
import { develop, layout, localDate, sheets, type Paper } from './paper';

test('portrait and landscape photos are center-cropped to the exposure, not the paper', () => {
  for (const format of Object.keys(sheets) as Paper['format'][]) {
    const [w, h, ew, eh] = sheets[format];
    for (const [width, height] of [
      [6240, 4160],
      [3200, 5100],
      [900, 600],
    ]) {
      const sheet = layout(format, width, height, 6144);
      const [left, top, iw, ih] = sheet.window;
      const [x, y, cw, ch] = sheet.crop;
      expect(x * 2 + cw).toBeCloseTo(width);
      expect(y * 2 + ch).toBeCloseTo(height);
      expect(cw / ch).toBeCloseTo(ew / eh);
      expect(Math.min(x, y)).toBeCloseTo(0);
      expect(sheet.width / sheet.height).toBeCloseTo(w / h);
      expect(Math.max(sheet.width, sheet.height)).toBeLessThanOrEqual(6144);
      expect(left * 2 + iw).toBe(sheet.width);
      expect(sheet.height - ih - top).toBeGreaterThan(top);
      expect(Math.abs(iw - (ih * ew) / eh)).toBeLessThan(2);
      expect(iw).toBeLessThanOrEqual(cw + 1);
      expect(ih).toBeLessThanOrEqual(ch + 1);
    }
  }
  expect(() => layout('wide', 0, 600, 1000)).toThrow();
});

test('local date is independent of UTC midnight', () => {
  expect(localDate(new Date(2026, 0, 2, 0, 1))).toBe('2026-01-02');
});

test('silver grain is stable across frames and leaves opacity untouched', () => {
  const pixels = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 50, 100, 100, 100, 180]);
  const same = pixels.slice();
  develop(pixels);
  develop(same);
  expect(pixels).toEqual(same);
  expect(pixels[0]).toBeGreaterThan(0);
  expect(pixels[6]).toBeLessThan(255);
  expect([pixels[3], pixels[7], pixels[11]]).toEqual([255, 50, 180]);
});
