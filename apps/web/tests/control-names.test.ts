import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { unknownDevicePanelInputIds } from '@fujimod/emulator-ui/ui/layout';
import { panel as xh2s } from '../devices/xh2s';
import { panel as x70 } from '../devices/x70';
import { controls, icons } from '../../../catalog/input-presentation.json';

const namedControls = Object.entries(controls)
  .filter(([, entry]) => entry.label.trim())
  .map(([id]) => ({ id }));

test('X70 panel presentation uses semantic body-control IDs', () => {
  assert.deepEqual(unknownDevicePanelInputIds(x70, namedControls), []);
  assert.equal(controls.control_ring_options_button.label, 'Side Fn');
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    assert.equal(controls[`selector.${direction}`].icon, direction);
    assert.ok(icons[direction].lines.length);
  }
});

test('the X-H2S web panel has input badges for all controls and all eight stick directions', () => {
  assert.equal(xh2s.body, 'xh2s');
  assert.deepEqual(unknownDevicePanelInputIds(xh2s, namedControls), []);
  for (const direction of [
    'up',
    'up_right',
    'right',
    'down_right',
    'down',
    'down_left',
    'left',
    'up_left',
  ] as const) {
    assert.equal(controls[`focus_stick.${direction}`].icon, direction);
    assert.ok(icons[direction].lines.length);
  }
});
