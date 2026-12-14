import { ADVENT_COUNTRIES } from '../domain/advent';
import { GLOBAL_CHART_KEY } from '../domain/charts';
import type { ChartDataset, ChristmasFood, Country } from '../domain/types';
import { el } from './dom';
import { songList } from './SongList';

const STORAGE_KEY = 'santa-tracker:advent-opened';

export interface AdventCalendarOptions {
  readonly dialog: HTMLDialogElement;
  readonly openButton: HTMLButtonElement;
  readonly countries: readonly Country[];
  readonly charts: ChartDataset;
  readonly food: Readonly<Record<string, ChristmasFood>>;
  readonly trackIds: Readonly<Record<string, string>>;
  /** Cuántas puertas se pueden abrir ahora (según la fecha del visitante). */
  readonly openDoors: () => number;
  readonly onShowCountry: (index: number) => void;
}

/** Puertas ya abiertas por este visitante (se recuerda en este navegador). */
function loadOpened(): Set<number> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return new Set(raw ? (JSON.parse(raw) as number[]) : []);
  } catch {
    return new Set();
  }
}

function saveOpened(opened: Set<number>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...opened]));
  } catch {
    // Sin almacenamiento (modo privado, etc.): solo se olvida al recargar.
  }
}

/**
 * Calendario de Adviento: 24 puertas, una por día de diciembre. Cada una
 * descubre un país con su plato navideño y su villancico n.º 1 en Spotify.
 */
export class AdventCalendar {
  private readonly opened = loadOpened();

  constructor(private readonly options: AdventCalendarOptions) {
    options.openButton.addEventListener('click', () => {
      this.renderGrid();
      options.dialog.showModal();
    });
    // Clic fuera del contenido (en el fondo del diálogo): cerrar.
    options.dialog.addEventListener('click', (event) => {
      if (event.target === options.dialog) options.dialog.close();
    });
    this.updateBadge();
  }

  /** Marca el botón si hay una puerta disponible que aún no se abrió. */
  updateBadge(): void {
    const available = this.options.openDoors();
    const pending = Array.from({ length: available }, (_, i) => i + 1).some(
      (day) => !this.opened.has(day),
    );
    this.options.openButton.classList.toggle('toolbar__button--new', pending);
  }

  private header(title: string, back?: () => void): HTMLElement {
    const close = el('button', {
      className: 'advent__close',
      text: '✕',
      attrs: { type: 'button', 'aria-label': 'Cerrar el calendario' },
    });
    close.addEventListener('click', () => this.options.dialog.close());
    const children: HTMLElement[] = [];
    if (back) {
      const backButton = el('button', {
        className: 'advent__back',
        text: '← Calendario',
        attrs: { type: 'button' },
      });
      backButton.addEventListener('click', back);
      children.push(backButton);
    }
    children.push(el('h2', { text: title, attrs: { id: 'advent-title' } }), close);
    return el('header', { className: 'advent__header' }, children);
  }

  private renderGrid(): void {
    const available = this.options.openDoors();
    const doors = ADVENT_COUNTRIES.map((code, i) => {
      const day = i + 1;
      const country = this.options.countries.find((c) => c.code === code);
      const unlocked = day <= available;
      const seen = this.opened.has(day);
      const door = el(
        'button',
        {
          className: [
            'advent__door',
            unlocked ? 'advent__door--unlocked' : 'advent__door--locked',
            seen ? 'advent__door--seen' : '',
            day === available && available < ADVENT_COUNTRIES.length ? 'advent__door--today' : '',
          ].join(' '),
          attrs: {
            type: 'button',
            'aria-label': unlocked
              ? `Día ${day}${seen && country ? `: ${country.name}` : ''}`
              : `Día ${day}, se abre el ${day} de diciembre`,
          },
        },
        [
          el('span', { className: 'advent__day', text: String(day) }),
          el('span', {
            className: 'advent__icon',
            text: !unlocked ? '🔒' : seen ? (country?.flag ?? '🎁') : '🎁',
            attrs: { 'aria-hidden': 'true' },
          }),
        ],
      );
      if (!unlocked) door.disabled = true;
      else door.addEventListener('click', () => this.openDoor(day));
      return door;
    });

    const note =
      available === 0
        ? 'Las puertas se abren del 1 al 24 de diciembre, una cada día.'
        : available >= ADVENT_COUNTRIES.length
          ? '¡Todas las puertas están abiertas!'
          : `Hoy se abre la puerta ${available}. Vuelve mañana para la siguiente.`;
    this.options.dialog.replaceChildren(
      el('div', { className: 'advent__content' }, [
        this.header('📅 Calendario de Adviento'),
        el('p', { className: 'muted', text: note }),
        el('div', { className: 'advent__grid' }, doors),
      ]),
    );
  }

  private openDoor(day: number): void {
    this.opened.add(day);
    saveOpened(this.opened);
    this.updateBadge();

    const code = ADVENT_COUNTRIES[day - 1] ?? '';
    const index = this.options.countries.findIndex((c) => c.code === code);
    const country = this.options.countries[index];
    const food = this.options.food[code];
    if (!country) return;

    const chart = this.options.charts.countries[code];
    const christmasSong = chart?.songs[0];
    const localTop = chart?.top?.[0];
    const globalSong = this.options.charts.countries[GLOBAL_CHART_KEY]?.songs[0];
    const song = christmasSong ?? localTop ?? globalSong;
    const songHeading = christmasSong
      ? '🎶 Su villancico n.º 1 en Spotify hoy'
      : localTop
        ? '🎶 Aún no suena ningún villancico allí; lo más escuchado hoy es'
        : '🎶 Spotify no publica chart allí; el villancico n.º 1 del mundo es';
    const show = el('button', {
      className: 'advent__show',
      text: '🌍 Ver en el globo',
      attrs: { type: 'button' },
    });
    show.addEventListener('click', () => {
      this.options.dialog.close();
      this.options.onShowCountry(index);
    });

    this.options.dialog.replaceChildren(
      el('div', { className: 'advent__content advent__content--door' }, [
        this.header(`Día ${day}`, () => this.renderGrid()),
        el('div', { className: 'advent__reveal' }, [
          el('span', {
            className: 'advent__flag',
            text: country.flag,
            attrs: { 'aria-hidden': 'true' },
          }),
          el('h3', { text: country.name }),
        ]),
        food
          ? el('div', { className: 'fact fact--card' }, [
              el('p', { className: 'fact__dish', text: `🍽️ ${food.dish}` }),
              el('p', { className: 'fact__text', text: food.fact }),
            ])
          : null,
        el('h4', { text: songHeading }),
        song
          ? songList(
              [
                {
                  title: song.title,
                  artist: song.artist,
                  meta: `#${song.chartPosition}`,
                  metaTitle: 'Posición en el Top 200 de Spotify',
                  trackId: song.trackId,
                },
              ],
              this.options.trackIds,
              'songs songs--compact',
            )
          : null,
        show,
      ]),
    );
  }
}
