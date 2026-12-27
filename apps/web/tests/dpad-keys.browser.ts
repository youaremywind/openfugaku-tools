/** Press each D-pad direction where pointer automation aims and check the camera receives it. */
import { chromium, webkit, type Page } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import type { WasmRequest } from '@fujimod/emulator-ui/engine/wasm-worker-protocol';
declare global {
  interface Window {
    dpadRequests: string[];
  }
}
const base = process.env.FUJIMOD_WEB_URL;
if (!base) throw Error('Set FUJIMOD_WEB_URL.');
// The X-A2 first start opens on a language list whose highlight the selector moves.
const firmware = process.env.FUJIMOD_DPAD_FIRMWARE ?? 'xa2-130';
const url = new URL(`/?scenario=camera-rec&firmware=${firmware}#workspace`, base).href;
const output = new URL(`../build/dpad-keys/${firmware}/`, import.meta.url);
await mkdir(output, { recursive: true });
const xh2s = firmware === 'xh2s-730';
const cardinal = ['up', 'down', 'left', 'right'];
const directions = xh2s
  ? [
      ...cardinal.map((key) => `selector_${key}_button`),
      'menu_ok_button',
      ...[...cardinal, 'up_right', 'down_right', 'down_left', 'up_left'].map(
        (key) => `focus_stick.${key}`,
      ),
      'focus_stick',
    ]
  : cardinal.map((key) => `selector.${key}`);

async function frame(page: Page) {
  return page.locator('#lcd-source').evaluate(async (canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    const hash = await crypto.subtle.digest('SHA-256', pixels);
    return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
  });
}

for (const type of [chromium, webkit]) {
  const browser = await type.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1400, height: 1100 },
      hasTouch: xh2s,
    });
    await context.routeWebSocket('**/*', () => {});
    await context.addInitScript(() => {
      window.dpadRequests = [];
      const Original = window.Worker;
      window.Worker = class extends Original {
        constructor(...args: ConstructorParameters<typeof Worker>) {
          super(...args);
          this.postMessage = (
            message: unknown,
            options?: Transferable[] | StructuredSerializeOptions,
          ) => {
            const packet = message as { type: string; request?: WasmRequest };
            const request = packet.request;
            if (
              packet.type === 'rpc' &&
              request &&
              (request.action === 'press' || request.action === 'release')
            )
              window.dpadRequests.push(`${request.action} ${request.id}`);
            if (Array.isArray(options)) super.postMessage(message, options);
            else super.postMessage(message, options);
          };
        }
      };
    });
    const page = await context.newPage(),
      errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(url);
    // Every wedge's box center must lie on its own key.
    await page.locator(`.dpad [data-id="${directions[0]}"][aria-disabled="false"]`).waitFor({
      timeout: xh2s ? 900000 : 300000,
    });
    const targets = await page.evaluate(
      (ids) =>
        ids.map((id) => {
          const box = document.querySelector(`.dpad [data-id="${id}"]`)!.getBoundingClientRect();
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return [id, hit?.closest('[data-id]')?.getAttribute('data-id')];
        }),
      directions,
    );
    assert.deepEqual(
      targets,
      directions.map((id) => [id, id]),
    );
    await page.waitForFunction(
      () => (window.cameraPerformance?.guestTicks ?? 0) >= 40 * 12_000_000,
      undefined,
      { timeout: 300000 },
    );
    const pressed: string[] = [];
    const press = async (id: string) => {
      // Playwright aims at the box center and refuses a target another element covers.
      await page.locator(`button[data-id="${id}"]`).click({ delay: 250 });
      await page.waitForFunction(
        (wanted) => window.dpadRequests.at(-1) === `release ${wanted}`,
        id,
      );
      if (xh2s) {
        // XP5 can run well below wall speed. Let the camera finish drawing the new menu.
        const now = await page.evaluate(() => window.cameraPerformance!.virtualSeconds);
        await page.waitForFunction(
          (start) => window.cameraPerformance!.virtualSeconds >= start + 0.6,
          now,
          { timeout: 120000 },
        );
      } else await page.waitForTimeout(3000);
      pressed.push(id);
      await page.locator('#lcd-source').screenshot({
        path: new URL(`${type.name()}-${pressed.length}-${id}.png`, output).pathname,
      });
      return frame(page);
    };
    // X-H2S opens in Movie mode. Enter the menu, move the highlight with
    // both pads, enter MOVIE MODE with the stick press and return with BACK.
    const steps = xh2s
      ? {
          menu: 'menu_ok_button',
          down: 'selector_down_button',
          stick: 'focus_stick.down',
          enter: 'focus_stick',
          back: 'disp_back_button',
        }
      : { down: 'selector.down', up: 'selector.up', ok: 'menu_ok_button' };
    const frames: Record<string, string> = { start: await frame(page) };
    let previous = frames.start;
    for (const [name, id] of Object.entries(steps)) {
      const current = await press(id);
      assert.notEqual(current, previous, `${id} left the screen unchanged`);
      frames[name] = current;
      previous = current;
    }
    if (xh2s) {
      assert.equal(
        frames.back,
        frames.stick,
        'DISP/BACK did not restore the selected movie setting',
      );
      await page.locator('#workspace').screenshot({
        path: new URL(`${type.name()}-panel.png`, output).pathname,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      const diagonal = 'focus_stick.up_right';
      await page.locator(`.dpad [data-id="${diagonal}"]`).tap();
      await page.waitForFunction((id) => window.dpadRequests.at(-1) === `release ${id}`, diagonal);
      pressed.push(diagonal);
    }
    const requests = await page.evaluate(() => window.dpadRequests);
    assert.deepEqual(
      requests,
      pressed.flatMap((id) => [`press ${id}`, `release ${id}`]),
    );
    assert.deepEqual(errors, []);
    await writeFile(
      new URL(`${type.name()}.json`, output),
      JSON.stringify({ url, targets, requests, frames }, null, 2) + '\n',
    );
    console.log(`${type.name()}: ${firmware} ${pressed.join(', ')} reached the camera.`);
  } finally {
    await browser.close();
  }
}
