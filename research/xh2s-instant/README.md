# X-H2S instant print research

**No camera build is available here.** Firmware 7.31 is an unverified target.
The [X-H2S status page](https://fujimod.com/bodies/x-h2s/) lists 7.30 with
Film Borders builds marked “Not run”. The [7.31 release notes](https://www.fujifilm-x.com/global/support/download/firmware/cameras/x-h2s/)
describe bug fixes. This directory has no shutter callback, camera loader,
firmware patch or SD card files. The object below cannot be installed.

## Pixel contract

The freestanding C module takes an exclusively owned developed still before
JPEG compression. It assumes packed 4:2:2 pairs in Y0 Y1 Cb Cr byte order and
a byte stride divisible by 16. This follows the [XP5 encoder model](../../crates/emulator-ip/src/jpeg.rs).
The buffer format, color range, CPU mode and ownership have yet to be checked
on the X-H2S. The nine regular L/M/S sizes come from the [camera manual](https://fujifilm-dsc.com/en/manual/x-h2s/menu_shooting/image_quality_setting/).

- `xh2s_layout` reports the centered paper window and the inset photo rectangle.
  It aligns the output size to 16 × 8 pixels. It can supply framing guides to
  a future viewfinder integration.
- `xh2s_print422` overwrites the margins inside that window. It crops without
  resampling. For example, on a 6240 × 4160 source Mini keeps a 2608 × 4160
  sheet, with only 2220 pixels of photo width. Compose for the inset rectangle.
  The bottom margin is deeper than the top. No extra image buffer is allocated.
- Select Wide, Square, Mini, Polaroid or 65:24 panorama, one of five paper
  colors/themes, and a blank, brand or dated caption. The date comes from
  the caller (2000–2099). Set silver to 1 for a fixed grain field and tone
  shift. The art, lettering and grain are original approximations.

A camera integration needs a supported way to invoke the code on a single
JPEG exposure, validate the surface before writing and synchronize with the
encoder. Exclude shared buffers, RAW, HEIF, video and bursts. On success the
encoder must consume the returned origin and size at the original pitch.
Update EXIF dimensions, orientation handling, playback previews and thumbnails
consistently. On failure keep the original capture. Timing, memory coherency,
orientation and saved files all require hardware tests.

## Reproduce from the repository root

Compile a freestanding AArch64 object and check for undefined symbols.

```sh
mkdir -p build/xh2s-print
clang -target aarch64-none-elf -mcpu=cortex-a53 -mgeneral-regs-only \
  -ffreestanding -fno-builtin -fno-stack-protector -fstack-usage \
  -std=c11 -Wall -Wextra -Werror -O2 -c research/xh2s-instant/instant.c \
  -o build/xh2s-print/instant.o
nm -u build/xh2s-print/instant.o
```

Run synthetic surface tests against a host build on 64-bit macOS with Bun.
For Linux use the shared library suffix `.so`. The local type dependency
is isolated in the ignored build directory.

```sh
clang -std=c11 -Wall -Wextra -Werror -O2 -shared -fPIC \
  research/xh2s-instant/instant.c -o build/xh2s-print/libinstant.dylib
bun test research/xh2s-instant/instant.test.ts
npm install --prefix ./build/xh2s-print --ignore-scripts --no-package-lock --no-save @types/bun@1.5.0
pnpm exec tsc --ignoreConfig --strict --noEmit --target esnext --module esnext \
  --moduleResolution bundler --typeRoots ./build/xh2s-print/node_modules/@types \
  --types bun research/xh2s-instant/instant.test.ts
pnpm run check:typescript-policy
```
