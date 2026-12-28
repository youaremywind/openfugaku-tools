import { strict as assert } from 'node:assert';
import { dlopen, ptr, suffix } from 'bun:ffi';
import { test } from 'bun:test';
import { scenes } from '../../packages/emulator-ui/src/viewer/poses.ts';

const { symbols } = dlopen(`./build/xh2s-poses/libpose.${suffix}`, {
  pose_select: { args: ['ptr', 'u32'], returns: 'i32' },
  pose_row: { args: ['ptr', 'u32', 'u32', 'u32', 'ptr', 'u32'], returns: 'i32' },
});

const choices = scenes.flatMap((s) => s.poses);
const live = 1;
const storage = new Uint16Array(66);
const view = new Uint8Array(4);
function read(width: number, height: number, y: number, capacity = 32) {
  storage.fill(65535);
  const n = symbols.pose_row(ptr(view), width, height, y, ptr(storage), capacity);
  assert.equal(storage[capacity * 2], 65535);
  assert.ok(n >= -1 && n <= capacity);
  return n;
}

test('off and invalid choices keep the three most recent distinct poses', () => {
  const selection = new Uint8Array(4);
  for (const id of [1, 2, 3, 4, 4, 3]) assert.equal(symbols.pose_select(ptr(selection), id), 1);
  assert.deepEqual([...selection], [3, 3, 4, 2]);
  assert.equal(symbols.pose_select(ptr(selection), 0), 1);
  assert.equal(symbols.pose_select(ptr(selection), choices.length + 1), 0);
  assert.deepEqual([...selection], [0, 3, 4, 2]);
});

test('unsupported sizes, hidden states, half and full press paint nothing', () => {
  for (const state of [0, 3, 5, 9, 13]) {
    view.set([1, 0, 255, state]);
    assert.equal(read(900, 600, 300), 0);
  }
  for (const options of [
    [0, 0, 255, live],
    [255, 0, 255, live],
    [1, 0, 0, live],
  ]) {
    view.set(options);
    assert.equal(read(900, 600, 300), 0);
  }
  view.set([1, 0, 255, live]);
  assert.equal(read(912, 600, 300), 0);
  assert.equal(read(900, 600, 600), 0);
  assert.equal(read(900, 600, 300, 1), -1);
  assert.ok(read(900, 600, 300) > 1);
});

for (const [width, height] of [
  [900, 600],
  [1600, 1200],
]) {
  test(`all outlines have ordered, bounded and exactly mirrored strokes at ${width} × ${height}`, () => {
    const signatures = new Set<number>();
    for (let id = 1; id <= choices.length; id++) {
      let pixels = 0;
      let peak = 0;
      for (let y = 0; y < height; y++) {
        view.set([id, 0, 204, live]);
        const n = read(width, height, y);
        assert.ok(n >= 0);
        peak = Math.max(peak, n);
        const normal = storage.slice(0, n * 2);
        for (let j = 0; j < 2 * n; j += 2) {
          const left = normal[j],
            right = normal[j + 1];
          assert.ok(left < right && right <= width && (j === 0 || normal[j - 1] < left));
          pixels += right - left;
        }
        view[1] = 1;
        assert.equal(read(width, height, y), n);
        for (let j = 0; j < 2 * n; j++) assert.equal(storage[j], width - normal[2 * n - 1 - j]);
      }
      assert.ok(peak >= 5 && pixels > height * 10, choices[id - 1].name);
      signatures.add(pixels);
    }
    assert.equal(signatures.size, choices.length);
  });
}
