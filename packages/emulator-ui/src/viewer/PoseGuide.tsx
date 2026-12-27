import { createSignal, For, onSettled, Show } from 'solid-js';
import { Icon } from '../ui/icons';
import type { LCDViewer } from './lcd';
import { scenes, type Pose } from './poses';
import './pose-guide.css';

export function PoseOverlay(props: { viewer: LCDViewer }) {
  const ui = () => props.viewer.ui;
  // Match the LCD's object-fit: contain even when the frame changes aspect ratio.
  // Leave room at the top and bottom for shooting information.
  const width = () => 250 * ui().aspect;
  return (
    <Show when={ui().pose}>
      {(pose) => (
        <svg class="pose-overlay" aria-hidden="true" viewBox={`0 -15 ${width()} 250`}>
          <path
            transform={`translate(${width() / 2} 0) scale(${ui().mirrored ? -1 : 1} 1) translate(-100 0)`}
            d={pose().path}
            opacity={ui().opacity}
          />
        </svg>
      )}
    </Show>
  );
}

export function PosePicker(props: { viewer: LCDViewer }) {
  const [open, setOpen] = createSignal(false);
  const [scene, setScene] = createSignal<(typeof scenes)[number] | undefined>(scenes[0]);
  const [recent, setRecent] = createSignal<Pose[]>([]);
  const ui = () => props.viewer.ui;
  let root!: HTMLDivElement;
  let trigger!: HTMLButtonElement;
  function close() {
    setOpen(false);
    trigger.focus();
  }
  function select(pose?: Pose) {
    props.viewer.selectPose(pose);
    if (!pose) close();
    else setRecent((old) => [pose, ...old.filter((p) => p.name !== pose.name)].slice(0, 3));
  }
  onSettled(() => {
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  });
  return (
    <div
      class="pose-picker"
      ref={(element) => (root = element)}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open()) {
          event.stopPropagation();
          event.preventDefault();
          close();
        }
      }}
      onFocusOut={(event) => {
        if (event.relatedTarget instanceof Node && !root.contains(event.relatedTarget))
          setOpen(false);
      }}
    >
      <button
        type="button"
        ref={(element) => (trigger = element)}
        aria-label="Pose guides"
        title="Pose guides"
        aria-expanded={open() ? 'true' : 'false'}
        class={{ 'pose-active': !!ui().pose }}
        onClick={() => setOpen(!open())}
      >
        <Icon name="walk" />
      </button>
      <Show when={open()}>
        <div class="pose-menu" role="group" aria-label="Pose guides">
          <div class="pose-scenes" role="group" aria-label="Scene">
            <For each={scenes}>
              {(item) => (
                <button
                  type="button"
                  aria-pressed={scene() === item ? 'true' : 'false'}
                  onClick={() => setScene(item)}
                >
                  {item.name}
                </button>
              )}
            </For>
            <button
              type="button"
              disabled={!recent().length}
              aria-pressed={!scene() ? 'true' : 'false'}
              onClick={() => setScene(undefined)}
            >
              Recent
            </button>
          </div>
          <div class="pose-options">
            <For each={scene()?.poses ?? recent()}>
              {(pose) => (
                <button
                  type="button"
                  aria-pressed={ui().pose?.name === pose.name ? 'true' : 'false'}
                  onClick={() => select(pose)}
                >
                  <svg aria-hidden="true" viewBox="0 0 200 220">
                    <path d={pose.path} />
                  </svg>
                  {pose.name}
                </button>
              )}
            </For>
          </div>
          <div class="pose-actions">
            <button type="button" onClick={() => select()}>
              Off
            </button>
            <button
              type="button"
              aria-pressed={ui().mirrored ? 'true' : 'false'}
              onClick={() => props.viewer.mirrorPose()}
            >
              Mirror
            </button>
            <input
              type="range"
              title="Guide opacity"
              aria-label="Guide opacity"
              min="0.2"
              max="1"
              step="0.05"
              value={ui().opacity}
              onInput={(event) => props.viewer.setPoseOpacity(event.currentTarget.valueAsNumber)}
            />
            <button type="button" onClick={close}>
              Done
            </button>
          </div>
        </div>
      </Show>
    </div>
  );
}
