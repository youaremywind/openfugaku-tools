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

## Portrait pose guides

In the web or desktop emulator, open **Pose guides** (the walking figure under
the LCD). Pick a scene and an outline, then choose **Done** to keep the
outline while framing. **Mirror** flips the pose and the slider adjusts its
opacity. **Recent** holds the last three choices. **Off** clears the outline.

Holding either shutter stage hides the outline until release. Playback,
MENU/OK and quick menu buttons clear it. The overlay passes touches through
to the LCD and stays out of LCD captures and saved photographs. It runs in
the viewer and does not install anything on a physical camera.

## Development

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
