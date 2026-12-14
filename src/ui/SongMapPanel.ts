import type { SongMap } from '../domain/charts';
import { el } from './dom';
import { songList } from './SongList';

/** Colores de las canciones líderes y de los grupos, en el orden de la leyenda. */
export const LEADER_COLORS = ['#ff4d6d', '#4cc9f0', '#ffd166', '#80ed99', '#c77dff', '#ff9f1c'];
export const OTHERS_COLOR = '#f1f5f9';
export const NONE_YET_COLOR = '#8d99ae';

export interface SongMapPanelOptions {
  readonly toggle: HTMLButtonElement;
  readonly legend: HTMLElement;
  readonly trackIds: Readonly<Record<string, string>>;
  readonly onChange: (active: boolean) => void;
}

/** Botón "Mapa de villancicos" y su leyenda. */
export class SongMapPanel {
  private active = false;

  constructor(
    private readonly options: SongMapPanelOptions,
    map: SongMap,
  ) {
    options.toggle.addEventListener('click', () => this.setActive(!this.active));
    const close = el('button', {
      className: 'legend__close',
      text: '✕',
      attrs: { type: 'button', 'aria-label': 'Cerrar el mapa de villancicos' },
    });
    close.addEventListener('click', () => this.setActive(false));

    const list = songList(
      map.leaders.map((entry) => ({
        title: entry.title,
        artist: entry.artist,
        meta: `n.º 1 en ${entry.countries}`,
        metaTitle: `Villancico n.º 1 en ${entry.countries} países`,
        trackId: entry.trackId,
      })),
      options.trackIds,
      'songs songs--compact songs--legend',
    );
    [...list.children].forEach((li, i) =>
      (li as HTMLElement).style.setProperty('--swatch', LEADER_COLORS[i] ?? OTHERS_COLOR),
    );

    const swatchRow = (color: string, text: string): HTMLElement =>
      el('li', {}, [
        el('span', { className: 'legend__swatch', attrs: { style: `--swatch: ${color}` } }),
        el('span', { text }),
      ]);
    options.legend.replaceChildren(
      el('div', { className: 'legend__heading' }, [
        el('h2', { text: '🎶 Mapa de villancicos', attrs: { id: 'legend-title' } }),
        close,
      ]),
      el('p', {
        className: 'muted',
        text: 'Cada país tiene el color de su canción navideña n.º 1 en Spotify hoy.',
      }),
      list,
      el('ul', { className: 'legend__groups' }, [
        map.othersCount
          ? swatchRow(OTHERS_COLOR, `Otra canción, a menudo local (${map.othersCount} países)`)
          : null,
        map.noneYetCount
          ? swatchRow(NONE_YET_COLOR, `Aún sin villancicos en el top (${map.noneYetCount})`)
          : null,
        swatchRow('#3d4a5c', 'Spotify no publica chart'),
      ]),
    );
  }

  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    this.options.toggle.setAttribute('aria-pressed', String(active));
    this.options.legend.hidden = !active;
    this.options.onChange(active);
  }
}
