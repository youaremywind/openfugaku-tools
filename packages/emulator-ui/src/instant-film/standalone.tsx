import { render } from '@solidjs/web';
import { InstantFilm } from './InstantFilm';
import sample from '../../../../apps/web/public/features/playback/img/29.webp?inline';
import './standalone.css';

render(
  () => (
    <main>
      <header>
        <div>
          <span class="film-mark" aria-hidden="true" />
          FujiMod
        </div>
        <h1>Instant film</h1>
      </header>
      <InstantFilm standalone sample={sample} />
      <footer>
        Photos stay on this device. The original file is unchanged. · Sample via Unsplash / Lorem
        Picsum
      </footer>
    </main>
  ),
  document.getElementById('root')!,
);
