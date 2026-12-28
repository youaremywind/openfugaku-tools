import { render } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { ViewportControls } from '../ViewportControls';
import { canShowPoseGuide, sessionState } from '../session/state';
import { LCDViewer } from './lcd';
import { PoseOverlay } from './PoseGuide';
import { scenes } from './poses';

let dispose: () => void;
afterEach(() => {
  dispose();
  document.body.replaceChildren();
});

function mount() {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 480;
  const host = document.createElement('div');
  document.body.append(host);
  host.append(canvas);
  const viewer = new LCDViewer(host, canvas);
  const [active, setActive] = createSignal(true);
  const [state, setState] = createSignal({ ...sessionState(), idle: false }, { equals: false });
  dispose = render(
    () => (
      <>
        <PoseOverlay viewer={viewer} />
        <ViewportControls
          active={active()}
          viewer={canShowPoseGuide(state()) ? viewer : undefined}
          title="X-H2S"
          modSupported={false}
          modEnabled={false}
          modDisabled
          selectMod={() => {}}
        />
      </>
    ),
    host,
  );
  flush();
  const button = (label: string) =>
    [...host.querySelectorAll('button')].find(
      (b) => b.textContent === label || b.getAttribute('aria-label') === label,
    )!;
  const click = (label: string) => {
    button(label).click();
    flush();
  };
  return {
    host,
    canvas,
    viewer,
    button,
    click,
    setActive,
    state,
    setState,
    overlay: () => host.querySelector('.pose-overlay'),
  };
}

test('pose outlines, mirror and opacity affect only the overlay and leave camera pixels alone', () => {
  const { canvas, viewer, button, click, overlay, host } = mount();
  const context = vi.spyOn(canvas, 'getContext');
  const capture = vi.spyOn(canvas, 'toDataURL').mockReturnValue('clean');
  expect(overlay()).toBeNull();
  click('Pose guides');
  expect(button('Recent').disabled).toBe(true);
  for (const scene of scenes) {
    click(scene.name);
    for (const pose of scene.poses) {
      click(pose.name);
      expect(button(pose.name).getAttribute('aria-pressed')).toBe('true');
      expect(overlay()?.querySelector('path')?.getAttribute('d')).toBe(pose.path);
    }
  }
  click('Mirror');
  const opacity = host.querySelector('input')!;
  opacity.value = '0.45';
  opacity.dispatchEvent(new Event('input', { bubbles: true }));
  flush();
  click('Done');
  expect(overlay()?.getAttribute('viewBox')).toBe('0 -15 375 250');
  const path = overlay()?.querySelector('path');
  expect(path?.getAttribute('transform')).toContain('scale(-1 1)');
  expect(path?.getAttribute('opacity')).toBe('0.45');
  expect(context).not.toHaveBeenCalled();
  expect(viewer.captureView()).toBe('clean');
  expect(capture).toHaveBeenCalledWith('image/png');
});

test('recent poses are unique and closing the picker preserves the guide until Off', () => {
  const { host, click, button, overlay, setActive } = mount();
  click('Pose guides');
  click('By the cheek');
  click('Street');
  click('Mid-stride');
  click('Mid-stride');
  click('Recent');
  expect(host.querySelectorAll('.pose-options button')).toHaveLength(2);
  click('By the cheek');
  button('Mirror').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  flush();
  expect(document.activeElement).toBe(button('Pose guides'));
  expect(host.querySelector('.pose-menu')).toBeNull();
  expect(overlay()).not.toBeNull();
  click('Pose guides');
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  flush();
  expect(host.querySelector('.pose-menu')).toBeNull();
  click('Pose guides');
  click('Off');
  expect(overlay()).toBeNull();
  setActive(false);
  flush();
  expect(button('Pose guides')).toBeUndefined();
});

test('playback and menu keys clear the guide and keep it available in Recent', () => {
  const { viewer, overlay, click, button } = mount();
  try {
    for (const id of ['playback_button', 'menu_ok_button', 'quick_menu_button', 'q_button']) {
      click('Pose guides');
      click('By the cheek');
      click('Done');
      viewer.pressFeedback('iso_button', 'ISO');
      flush();
      expect(overlay()).not.toBeNull();
      viewer.pressFeedback(id, id);
      flush();
      expect(overlay()).toBeNull();
    }
    click('Pose guides');
    click('Recent');
    expect(button('By the cheek')).toBeDefined();
  } finally {
    viewer.dispose();
  }
});

test('the picker follows the current desktop camera state across boot and power changes', () => {
  const { state, setState, button } = mount();
  const camera = state();
  for (const key of ['idle', 'loading', 'poweredOn'] as const) {
    camera[key] = key !== 'poweredOn';
    setState(camera);
    flush();
    expect(button('Pose guides')).toBeUndefined();
    camera[key] = key === 'poweredOn';
    setState(camera);
    flush();
    expect(button('Pose guides')).toBeDefined();
  }
});
