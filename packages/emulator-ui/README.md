# Emulator UI

`@fujimod/emulator-ui` owns the session controller, workspace, LCD viewer,
control renderer, card browser, loading and connection status, faults, Undo,
webcam input, and report UI. The homepage imports these implementations from
this package. The `Engine` contract and worker protocol each have one definition
under `src/engine/`.

The session controller receives an engine factory, boot configuration and
frontend callbacks. It uses only `Engine`; it does not import an engine
implementation, catalog, firmware patcher or saved-camera library. The web app
supplies `WasmEngine` and keeps firmware choice and saved-camera policy in
`apps/web/src/home/controller.ts`.

`EmulatorWorkspace` renders the session's viewer, inputs, card and status. Its
slots hold frontend controls and the firmware prompt. `DevicePanel` is the
control layout data used by the shared renderer. `EmulatorWorkspace` owns the
layout editor and reports edits to the frontend through `onLayoutChange`.

`src/style.css` owns shared emulator presentation. The web app's
`src/home/site.css` adds its shell, catalog and page styles. Lucide icon
attribution remains in [the web app's license](../../apps/web/third_party/lucide-LICENSE).

From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm --filter fujimod-web run check
pnpm --filter fujimod-web test
```

Running `pnpm test` in this package runs its unit and Solid component tests. The
web app's `pnpm test` runs this package's tests and then the app tests. Each
package's Vite configuration discovers tests only under its own source tree.
Browser integration checks remain in `apps/web/`, alongside the frontend they
exercise.

## Instant film

Expand **Instant film** below the camera controls for a live LCD print preview.
**Save LCD JPEG** includes everything on the display, including the camera's
status icons. Choose **Open photo** for a clean print from a local JPEG, PNG
or WebP. For engines that expose the SD file tree, **Open SD photo** reads
a JPEG from DCIM. **Save latest new SD JPEG** opts in to printing the last
new or resized DCIM JPEG in each refreshed listing while the panel stays
open. It skips existing files when enabled. Closing the panel ends the
preview and resets its options.

The preview and download use the same centered crop. Instax square, wide
and mini use the film exposure dimensions. Polaroid uses a square exposure
and panorama uses 65:24. Choose a border, imprint and optional silver grain.
The date defaults to the local day and can be edited. The downloaded JPEG
has a maximum long edge of 6144 pixels and does not copy EXIF metadata.
Printing runs in the viewer and never writes to the virtual card or firmware.

To use the same renderer without firmware, run
`pnpm -C packages/emulator-ui exec node src/instant-film/build.ts` and open
`packages/emulator-ui/build/instant-film/index.html`. Keep the adjacent CSS
and script with the HTML. Use **Camera** to preview a webcam, **Shoot JPEG**
to save a frame and **Stop camera** to release it. The included sample comes
from the web playback demo (Unsplash via Lorem Picsum).
