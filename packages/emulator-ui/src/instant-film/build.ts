/** A local preview that can be opened from disk without a server or firmware. */
import { build } from 'vite';
import solid from '@solidjs/vite-plugin';
import { copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));
const outDir = path('../../build/instant-film/');
await build({
  configFile: false,
  plugins: [solid()],
  build: {
    outDir,
    emptyOutDir: false,
    lib: {
      entry: path('standalone.tsx'),
      name: 'InstantFilm',
      formats: ['iife'],
      fileName: () => 'instant.js',
      cssFileName: 'instant',
    },
  },
});
await copyFile(path('index.html'), path('../../build/instant-film/index.html'));
