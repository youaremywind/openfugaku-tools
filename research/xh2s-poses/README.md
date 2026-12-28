# X-H2S 7.30 portrait guide renderer

This freestanding C module turns the twelve original [portrait paths](../../packages/emulator-ui/src/viewer/poses.ts)
into white horizontal strokes. It targets the 900 × 600 LCD and 1600 × 1200
EVF sizes used in the X-H2S 7.30 emulator. Other dimensions return blank rows.
The object contains no firmware, device access, display driver or menu binding.
It has not been tested on a physical camera.

## Interface

- Start with a zeroed `pose_selection`. Call `pose_select` with the one-based
  index in scene order (Café, Street, Outdoors, Together). Zero turns the guide
  off while retaining the last three distinct selections in memory.
- Snapshot the choice, mirror flag, opacity (0–255) and state in a `pose_view`
  once per frame. Only `POSE_LIVE` alone draws. The caller must supply menu and
  shutter flags and clear live view during playback and capture.
- Call `pose_row` with the visible width and height, zero-based row and a caller-owned
  run array. A capacity of 32 uses 128 bytes and covers all tested outlines.
  Discard the row on a negative result. Paint each half-open interval
  `[left,right)` in white at the view opacity behind existing indicators in a
  fresh display overlay. Never pass photo or video data into this API.

The TypeScript generator flattens the curves, precomputes stroke normals and
indexes line segments by vertical band. At runtime the renderer uses integer
arithmetic, read-only tables and the caller's buffer. The vector conversion
approximates the SVG stroke without its CSS shadow or antialiasing.

## Reproduce from the repository root

Regenerate after every artwork change. The generated header stays under build.

```sh
node research/xh2s-poses/generate.ts
clang -std=c11 -Wall -Wextra -Werror -Ibuild/xh2s-poses -Oz \
  --target=aarch64-none-elf -mgeneral-regs-only -mstrict-align \
  -ffreestanding -fno-builtin -c research/xh2s-poses/pose.c -o build/xh2s-poses/pose.o
```

Host checks with Clang and Bun on macOS (on Linux use `-shared -fPIC` and
`libpose.so` for the library).

```sh
clang -std=c11 -Wall -Wextra -Werror -Ibuild/xh2s-poses -O2 -dynamiclib \
  research/xh2s-poses/pose.c -o build/xh2s-poses/libpose.dylib
bun test research/xh2s-poses/pose.test.ts
npm install --prefix build/xh2s-poses/check --ignore-scripts --no-save @types/bun@1.5.0
pnpm exec tsc --ignoreConfig --strict --noEmit --allowImportingTsExtensions \
  --target ES2022 --module NodeNext --typeRoots build/xh2s-poses/check/node_modules/@types \
  --types bun research/xh2s-poses/generate.ts research/xh2s-poses/pose.test.ts
```
