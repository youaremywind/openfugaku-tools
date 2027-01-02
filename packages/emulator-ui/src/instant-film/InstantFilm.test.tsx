import { render } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import type { CardEntry } from 'fujimod/emulator';
import { downloadBlob } from '../ui/download';
import { InstantFilm, type FilmCard } from './InstantFilm';

vi.mock('../ui/download', () => ({ downloadBlob: vi.fn() }));
vi.mock('./print', () => ({
  printPhoto: vi.fn(),
  encodeJpeg: async () => new Blob(['jpeg']),
}));

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function setup() {
  class Bitmap {
    close = vi.fn();
  }
  vi.stubGlobal('ImageBitmap', Bitmap);
  vi.stubGlobal('createImageBitmap', async () => new Bitmap());
  const readCardFile = vi.fn<FilmCard['engine']['readCardFile']>(async () => new Uint8Array([1]));
  const engine = { readCardFile };
  const [card, setCard] = createSignal<FilmCard>();
  const publish = (revision: number, ...paths: string[]) => {
    const files = paths.map((path): CardEntry => ({
      path,
      name: path.split('/').at(-1)!,
      bytes: 10,
      kind: 'file',
      children: [],
    }));
    setCard({ revision, files, engine });
    flush();
  };
  dispose = render(() => <InstantFilm card={card()} />, document.body);
  flush();
  publish(1, '/DCIM/old.JPG');
  document.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
  flush();
  return {
    publish,
    readCardFile,
    eject: () => {
      setCard(undefined);
      flush();
    },
  };
}

test('opt-in SD printing skips existing and non-photo files and reads one settled revision', async () => {
  const { publish, readCardFile } = setup();
  publish(2, '/DCIM/old.JPG', '/DCIM/shot.RAF', '/other.JPG');
  expect(readCardFile).not.toHaveBeenCalled();
  publish(3, '/DCIM/old.JPG', '/DCIM/100_FUJI/shot.JPG');
  expect(readCardFile).toHaveBeenCalledWith('/DCIM/100_FUJI/shot.JPG', { revision: 3 });
  await vi.waitFor(() =>
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'shot-wide.jpg'),
  );
  publish(4, '/DCIM/100_FUJI/shot.JPG');
  expect(readCardFile).toHaveBeenCalledTimes(1);
});

test('a delayed JPEG from an ejected SD card cannot be downloaded', async () => {
  const { publish, readCardFile, eject } = setup();
  let finish!: (bytes: Uint8Array) => void;
  readCardFile.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  publish(2, '/DCIM/late.jpg');
  eject();
  publish(1, '/DCIM/other.jpg');
  finish(new Uint8Array([1]));
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
  expect(readCardFile).toHaveBeenCalledTimes(1);
  expect(downloadBlob).not.toHaveBeenCalled();
});

test('turning off automatic prints cancels a pending download', async () => {
  const { publish, readCardFile } = setup();
  publish(2, '/DCIM/pending.jpg');
  expect(readCardFile).toHaveBeenCalledTimes(1);
  document.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
  flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(downloadBlob).not.toHaveBeenCalled();
});
