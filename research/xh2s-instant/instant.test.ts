import { strict as assert } from 'node:assert';
import { dlopen, ptr, suffix } from 'bun:ffi';
import { test } from 'bun:test';

const { symbols } = dlopen(`./build/xh2s-print/libinstant.${suffix}`, {
  xh2s_layout: { args: ['u32', 'u32', 'u32', 'ptr'], returns: 'i32' },
  xh2s_print422: {
    args: ['ptr', 'u64', 'u32', 'u32', 'u32', 'ptr', 'ptr'],
    returns: 'i32',
  },
});

const sizes = [
  [6240, 4160],
  [4160, 4160],
  [6240, 3512],
  [4416, 2944],
  [2944, 2944],
  [4416, 2488],
  [3120, 2080],
  [2080, 2080],
  [3120, 1760],
];
const sheets = [
  [108, 86, 98, 62],
  [72, 86, 62, 62],
  [54, 86, 46, 62],
  [88, 107, 79, 79],
  [75, 39, 65, 24],
];

test('all regular still sizes preserve print and exposure ratios', () => {
  const window = new Uint32Array(8);
  for (const [width, height] of sizes) {
    for (const [format, [pw, ph, iw, ih]] of sheets.entries()) {
      assert.equal(symbols.xh2s_layout(width, height, format, ptr(window)), 1);
      const [x, y, w, h, left, top, right, bottom] = window;
      assert.equal(x * 2 + w, width);
      assert.equal(y * 2 + h, height);
      assert.equal((x % 8) + (w % 16) + (h % 8) + (left % 2) + (right % 2), 0);
      assert.ok(left > 0 && left < right && right === w - left);
      assert.ok(top > 0 && top < bottom && h - bottom > top);
      assert.ok(Math.abs((w * ph) / (h * pw) - 1) < 0.016);
      assert.ok(Math.abs(((right - left) * ih) / ((bottom - top) * iw) - 1) < 0.002);
    }
  }
});

const width = 3120,
  height = 1760,
  stride = width * 2 + 32;
const capacity = stride * (height - 1) + width * 2;
const guard = 64;
function render(format: number, paper: number, caption = 0, silver = 0, date = 20240229) {
  const storage = Buffer.alloc(capacity + 2 * guard, 0xa5);
  const pixels = storage.subarray(guard, guard + capacity);
  const window = new Uint32Array(8);
  const options = new Uint32Array([format, paper, caption, silver, date]);
  assert.equal(
    symbols.xh2s_print422(
      ptr(pixels),
      BigInt(capacity),
      stride,
      width,
      height,
      ptr(options),
      ptr(window),
    ),
    1,
  );
  const [x, y, w, h, left, top, right, bottom] = window;
  function offset(col: number, row: number) {
    return (y + row) * stride + (x + col) * 2;
  }
  function pair(col: number, row: number) {
    const start = offset(col, row);
    return [...pixels.subarray(start, start + 4)];
  }
  return { storage, pixels, w, h, left, top, right, bottom, offset, pair };
}

test('blank prints preserve every byte outside the paper margins, including padding', () => {
  const colors = [
    [249, 249, 126, 129],
    [230, 230, 112, 137],
    [29, 29, 129, 128],
    [90, 90, 131, 126],
  ];
  for (const format of sheets.keys()) {
    const paper = format % colors.length;
    const r = render(format, paper);
    const expected = Buffer.alloc(r.storage.length, 0xa5);
    for (let row = 0; row < r.h; row++) {
      const start = guard + r.offset(0, row);
      const end = start + r.w * 2;
      const color = Buffer.from(colors[paper]);
      if (row < r.top || row >= r.bottom) expected.fill(color, start, end);
      else {
        expected.fill(color, start, start + r.left * 2);
        expected.fill(color, start + r.right * 2, end);
      }
    }
    assert.ok(expected.equals(r.storage));
  }
});

test('winter art, brand and date stay in the bottom margin', () => {
  for (const format of sheets.keys()) {
    const plain = render(format, 4);
    const brand = render(format, 4, 1);
    const dated = render(format, 4, 2);
    const changed = render(format, 4, 2, 0, 20240301);
    const split = plain.offset(0, plain.bottom);
    for (const r of [brand, dated, changed]) {
      assert.ok(r.pixels.subarray(0, split).equals(plain.pixels.subarray(0, split)));
      assert.ok(!r.pixels.equals(plain.pixels));
    }
    assert.ok(!dated.pixels.equals(brand.pixels));
    assert.ok(!dated.pixels.equals(changed.pixels));
    const margin = plain.pixels.subarray(split);
    assert.ok(margin.includes(Buffer.from([85, 85, 108, 154])));
    assert.ok(margin.includes(Buffer.from([93, 93, 121, 99])));
  }
});

test('all 45 crops keep decorated prints inside the encoder window', () => {
  const window = new Uint32Array(8);
  const options = new Uint32Array([0, 4, 2, 1, 20261228]);
  const buffer = Buffer.alloc((6240 * 2 + 32) * 4160 + 2 * guard, 0xa5);
  const reference = Buffer.alloc(buffer.length, 0xa5);
  for (const [w, h] of sizes) {
    const pitch = 2 * w + 32;
    const span = pitch * (h - 1) + 2 * w;
    const surface = buffer.subarray(guard, guard + span);
    for (const format of sheets.keys()) {
      options[0] = format;
      assert.equal(
        symbols.xh2s_print422(ptr(surface), BigInt(span), pitch, w, h, ptr(options), ptr(window)),
        1,
      );
      const [x, y, cols, rows] = window;
      let end = 0;
      for (let line = 0; line < rows; line++) {
        const start = guard + (y + line) * pitch + 2 * x;
        assert.equal(buffer.compare(reference, end, start, end, start), 0);
        end = start + 2 * cols;
      }
      const limit = guard + span + guard;
      assert.equal(buffer.compare(reference, end, limit, end, limit), 0);
      buffer.fill(0xa5, guard, limit);
    }
  }
});

test('silver grain is repeatable and leaves the border alone', () => {
  const a = render(1, 2, 0, 1);
  const b = render(1, 2, 0, 1);
  assert.ok(a.storage.equals(b.storage));
  assert.deepEqual(a.pair(0, a.top), [29, 29, 129, 128]);
  assert.deepEqual(a.pair(a.left, a.top).slice(2), [155, 162]);
  assert.notDeepEqual(a.pair(a.left, a.top), a.pair(a.left + 2, a.top));
});

test('unsupported or incomplete surfaces and invalid options leave both outputs untouched', () => {
  const pixels = Buffer.alloc(capacity, 0x55);
  const window = new Uint32Array(8).fill(123);
  const options = new Uint32Array(5);
  function reject(values: number[], span = capacity, pitch = stride, w = width, h = height) {
    options.fill(0);
    options.set(values);
    assert.equal(
      symbols.xh2s_print422(ptr(pixels), BigInt(span), pitch, w, h, ptr(options), ptr(window)),
      0,
    );
  }
  reject([], capacity - 1);
  reject([], capacity, width * 2 - 16);
  reject([], capacity, width * 2 + 4);
  reject([], capacity, 0xfffffff0);
  reject([], capacity, stride, 1920, 1080);
  reject([], capacity, stride, 0xffffffff, 1);
  reject([5]);
  reject([0, 5]);
  reject([0, 0, 3]);
  reject([0, 0, 0, 2]);
  for (const date of [0, 20230229, 20260431, 20260001, 20261301, 21000101])
    reject([0, 0, 2, 0, date]);
  assert.equal(
    symbols.xh2s_print422(ptr(pixels), BigInt(capacity), stride, width, height, null, ptr(window)),
    0,
  );
  assert.ok(window.every((value) => value === 123));
  assert.ok(pixels.equals(Buffer.alloc(capacity, 0x55)));
});
