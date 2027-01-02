import { createEffect, createMemo, createSignal, For, onCleanup, Show, untrack } from 'solid-js';
import type { CardEntry } from 'fujimod/emulator';
import type { Engine } from '../engine/api';
import { downloadBlob } from '../ui/download';
import { SegmentedControl } from '../ui/SegmentedControl';
import { localDate, papers, type Paper } from './paper';
import { encodeJpeg, printPhoto } from './print';
import './instant-film.css';

export interface FilmCard {
  engine: Pick<Engine, 'readCardFile'>;
  revision: number;
  files: CardEntry[];
}

const colors: { value: Paper['color']; label: string }[] = [
  { value: 'white', label: 'Classic white' },
  { value: 'cream', label: 'Cream' },
  { value: 'black', label: 'Matte black' },
  { value: 'slate', label: 'Slate' },
  { value: 'winter', label: 'Christmas' },
];
const formats: { value: Paper['format']; label: string }[] = [
  { value: 'square', label: 'Square' },
  { value: 'wide', label: 'Wide' },
  { value: 'mini', label: 'Mini' },
];
const captions: { value: Paper['caption']; label: string }[] = [
  { value: 'none', label: 'Blank' },
  { value: 'logo', label: 'Logo' },
  { value: 'date', label: 'Logo + date' },
];

export function InstantFilm(props: {
  live?: HTMLCanvasElement | HTMLVideoElement;
  card?: FilmCard;
  sample?: string;
  standalone?: boolean;
}) {
  const [format, setFormat] = createSignal<Paper['format']>('wide');
  const [color, setColor] = createSignal<Paper['color']>('winter');
  const [caption, setCaption] = createSignal<Paper['caption']>('date');
  const [date, setDate] = createSignal(localDate(new Date()));
  const [silver, setSilver] = createSignal(true);
  const [error, setError] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const [auto, setAuto] = createSignal(false);
  const [still, setStill] = createSignal<{ image: ImageBitmap; name: string }>();
  const [video, setVideo] = createSignal<HTMLVideoElement>();
  const instax = () => format() !== 'polaroid' && format() !== 'panorama';
  const paper = createMemo<Paper>(() => ({
    format: format(),
    color: color(),
    caption: caption(),
    date: date(),
    silver: silver(),
  }));
  const source = () => still()?.image ?? video() ?? props.live;
  const photos = createMemo(
    () =>
      props.card?.files.filter(
        (file) => file.bytes > 0 && /(?:^|[\\/])DCIM[\\/].*\.jpe?g$/i.test(file.path),
      ) ?? [],
  );
  let preview!: HTMLCanvasElement, input!: HTMLInputElement;
  let generation = 0;
  let reading: 'file' | 'card' | 'auto' = 'file';
  let stream: MediaStream | undefined;
  function reset() {
    ++generation;
    reading = 'file';
    still()?.image.close();
    setStill(undefined);
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = undefined;
    setVideo(undefined);
    setError('');
    setBusy(false);
  }
  onCleanup(reset);

  function fail(cause: unknown) {
    setError(cause instanceof Error ? cause.message : 'Could not process photo.');
  }
  async function camera() {
    reset();
    const current = generation;
    setBusy(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error('Camera unavailable in this browser.');
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      if (current !== generation) {
        for (const track of media.getTracks()) track.stop();
        return;
      }
      stream = media;
      const live = document.createElement('video');
      live.muted = true;
      live.playsInline = true;
      live.srcObject = media;
      for (const track of media.getVideoTracks()) {
        track.addEventListener(
          'ended',
          () => {
            if (current === generation) reset();
          },
          { once: true },
        );
      }
      await live.play();
      if (current === generation) setVideo(live);
    } catch (cause) {
      if (current === generation) {
        reset();
        fail(cause);
      }
    } finally {
      if (current === generation) setBusy(false);
    }
  }

  async function save(image = source(), name = still()?.name ?? 'instant', settings = paper()) {
    if (!image) return;
    const current = generation;
    setBusy(true);
    setError('');
    try {
      const output = document.createElement('canvas');
      printPhoto(output, image, settings);
      const blob = await encodeJpeg(output);
      if (current === generation)
        downloadBlob(blob, name.replace(/\.[^.]+$/, '') + '-' + settings.format + '.jpg');
    } catch (cause) {
      if (current === generation) fail(cause);
    } finally {
      if (current === generation) setBusy(false);
    }
  }

  async function load(name: string, read: () => Promise<Blob>, card?: { print?: Paper }) {
    reset();
    reading = card ? (card.print ? 'auto' : 'card') : 'file';
    const current = generation;
    setBusy(true);
    try {
      const image = await createImageBitmap(await read());
      if (current !== generation) {
        image.close();
        return;
      }
      setStill({ image, name });
      if (card?.print) await save(image, name, card.print);
    } catch (cause) {
      if (current === generation) fail(cause);
    } finally {
      if (current === generation) setBusy(false);
    }
  }

  function fromCard(card: FilmCard, entry: CardEntry, settings?: Paper) {
    return load(
      entry.name,
      async () => {
        const bytes = await card.engine.readCardFile(entry.path, { revision: card.revision });
        return new Blob([bytes.slice().buffer], { type: 'image/jpeg' });
      },
      { print: settings },
    );
  }

  // Start from the current listing. Never download existing photos just by opening the panel.
  let previous: Map<string, number> | undefined;
  createEffect(
    () => ({ card: props.card, files: photos(), enabled: auto() }),
    ({ card, files, enabled }) => {
      if (!card && reading !== 'file') reset();
      if (!enabled && reading === 'auto' && untrack(busy)) reset();
      const before = previous;
      previous =
        card && enabled ? new Map(files.map((file) => [file.path, file.bytes])) : undefined;
      if (!before || !card || !enabled) return;
      const latest = files.filter((file) => before.get(file.path) !== file.bytes).at(-1);
      if (latest) void fromCard(card, latest, untrack(paper));
    },
  );

  createEffect(
    () => ({ image: source(), settings: paper() }),
    ({ image, settings }) => {
      if (!image) {
        preview.width = 0;
        return;
      }
      function paint() {
        if (!image) return;
        try {
          printPhoto(preview, image, settings, props.standalone ? 1500 : 640);
        } catch (cause) {
          fail(cause);
        }
      }
      paint();
      if (image instanceof ImageBitmap) return;
      const timer = setInterval(() => {
        if (!document.hidden) paint();
      }, 125);
      return () => clearInterval(timer);
    },
  );
  createEffect(
    () => props.sample,
    (url) => {
      if (url) void load('Sample', async () => (await fetch(url)).blob());
    },
  );

  return (
    <section class="instant-film" aria-label="Instant film">
      <div class="film-stage">
        <canvas
          ref={(element) => {
            preview = element;
          }}
          hidden={!source()}
          aria-label="Print preview"
        />
        <Show when={!source()}>
          <span>Open a photo or start the camera</span>
        </Show>
        <small>
          {still()?.name ??
            (video() ? 'Live camera' : props.live ? 'Live LCD · includes overlays' : '')}
        </small>
      </div>
      <div class="film-controls">
        <div class="film-actions">
          <input
            ref={(element) => {
              input = element;
            }}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            aria-label="Choose photo"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void load(file.name, async () => file);
            }}
          />
          <button class="pill" onClick={() => input.click()}>
            Open photo
          </button>
          <Show
            when={props.standalone}
            fallback={
              <button class="pill" disabled={!still()} onClick={reset}>
                Live LCD
              </button>
            }
          >
            <button class="pill" onClick={() => (video() ? reset() : void camera())}>
              {video() ? 'Stop camera' : 'Camera'}
            </button>
          </Show>
        </div>
        <Show when={props.card}>
          <label class="film-switch">
            Save latest new SD JPEG
            <input
              type="checkbox"
              checked={auto()}
              onChange={(event) => setAuto(event.currentTarget.checked)}
            />
          </label>
          <Show when={photos().length}>
            <select
              aria-label="Open SD photo"
              value=""
              onChange={(event) => {
                const card = props.card;
                const file = photos().find((item) => item.path === event.currentTarget.value);
                event.currentTarget.value = '';
                if (card && file) void fromCard(card, file);
              }}
            >
              <option value="">Open SD photo…</option>
              <For each={photos()}>{(item) => <option value={item.path}>{item.path}</option>}</For>
            </select>
          </Show>
        </Show>
        <div class="cap">PAPER</div>
        <SegmentedControl
          label="Paper series"
          value={instax() ? 'wide' : format()}
          options={[
            { value: 'wide', label: 'Instax' },
            { value: 'polaroid', label: 'Polaroid' },
            { value: 'panorama', label: '65:24' },
          ]}
          onSelect={(value: Paper['format']) => setFormat(value)}
        />
        <Show when={instax()}>
          <SegmentedControl
            label="Instax format"
            options={formats}
            value={format()}
            onSelect={setFormat}
          />
        </Show>
        <div class="cap">BORDER · {colors.find((item) => item.value === color())?.label}</div>
        <div class="film-swatches" role="group" aria-label="Border color">
          <For each={colors}>
            {(item) => (
              <button
                style={{ background: papers[item.value] }}
                aria-label={item.label}
                title={item.label}
                aria-pressed={color() === item.value ? 'true' : 'false'}
                onClick={() => setColor(item.value)}
              >
                {item.value === 'winter' ? '❄' : ''}
              </button>
            )}
          </For>
        </div>
        <div class="cap">IMPRINT</div>
        <SegmentedControl
          label="Imprint"
          options={captions}
          value={caption()}
          onSelect={setCaption}
        />
        <Show when={caption() === 'date'}>
          <input
            type="date"
            aria-label="Print date"
            value={date()}
            onInput={(event) => setDate(event.currentTarget.value)}
          />
        </Show>
        <label class="film-switch">
          Silver grain
          <input
            type="checkbox"
            checked={silver()}
            onChange={(event) => setSilver(event.currentTarget.checked)}
          />
        </label>
        <button class="pill primary" disabled={busy() || !source()} onClick={() => void save()}>
          {busy()
            ? 'Processing…'
            : video()
              ? 'Shoot JPEG'
              : still()
                ? 'Save JPEG'
                : 'Save LCD JPEG'}
        </button>
        <Show when={error()}>
          <span class="film-error" role="alert">
            {error()}
          </span>
        </Show>
      </div>
    </section>
  );
}
