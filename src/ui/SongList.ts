import { spotifyLinks } from '../domain/spotify';
import { el } from './dom';

export interface SongRow {
  readonly title: string;
  readonly artist: string;
  /** Texto a la derecha: "#3" o "en 26 países". */
  readonly meta: string;
  readonly metaTitle?: string;
  readonly trackId?: string | undefined;
}

/** Solo un reproductor abierto a la vez en toda la página. */
let openPlayer: { row: HTMLElement; player: HTMLElement; button: HTMLButtonElement } | null = null;

function closeOpenPlayer(): void {
  if (!openPlayer) return;
  openPlayer.player.remove(); // quitar el iframe detiene el audio
  openPlayer.row.classList.remove('songs__item--playing');
  openPlayer.button.setAttribute('aria-expanded', 'false');
  openPlayer.button.textContent = '▶';
  openPlayer = null;
}

/**
 * Lista numerada de canciones. Cada una se puede escuchar aquí mismo con el
 * reproductor de Spotify (si conocemos la pista) o abrir en Spotify.
 */
export function songList(
  rows: readonly SongRow[],
  trackIds: Readonly<Record<string, string>>,
  className = 'songs',
): HTMLElement {
  return el(
    'ol',
    { className },
    rows.map((song) => {
      const links = spotifyLinks(trackIds, song.title, song.artist, song.trackId);
      const label = `${song.title} — ${song.artist}`;
      const item = el('li', {}, [
        el('span', {}, [
          el('span', { className: 'songs__title', text: song.title }),
          el('span', { className: 'songs__artist', text: song.artist }),
        ]),
        el('span', {
          className: 'songs__rank',
          text: song.meta,
          attrs: song.metaTitle ? { title: song.metaTitle } : {},
        }),
      ]);

      if (!links.embedUrl) {
        item.append(
          el('a', {
            className: 'songs__play songs__play--link',
            text: '↗',
            attrs: {
              href: links.openUrl,
              target: '_blank',
              rel: 'noopener',
              title: 'Buscar en Spotify',
              'aria-label': `Buscar ${label} en Spotify`,
            },
          }),
        );
        return item;
      }

      const embedUrl = links.embedUrl;
      const button = el('button', {
        className: 'songs__play',
        text: '▶',
        attrs: {
          type: 'button',
          title: 'Escuchar aquí',
          'aria-label': `Escuchar ${label}`,
          'aria-expanded': 'false',
        },
      });
      button.addEventListener('click', () => {
        const wasOpen = openPlayer?.row === item;
        closeOpenPlayer();
        if (wasOpen) return;
        const player = el('div', { className: 'songs__player' }, [
          el('iframe', {
            attrs: {
              src: embedUrl,
              title: `Reproductor de Spotify: ${label}`,
              width: '100%',
              height: '80',
              loading: 'lazy',
              allow: 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture',
            },
          }),
          el('a', {
            className: 'songs__open',
            text: 'Abrir en Spotify ↗',
            attrs: { href: links.openUrl, target: '_blank', rel: 'noopener' },
          }),
        ]);
        item.append(player);
        item.classList.add('songs__item--playing');
        button.setAttribute('aria-expanded', 'true');
        button.textContent = '✕';
        openPlayer = { row: item, player, button };
      });
      item.append(button);
      return item;
    }),
  );
}
