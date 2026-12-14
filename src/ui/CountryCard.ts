import { resolveChart } from '../domain/charts';
import { formatInZone } from '../domain/timezone';
import {
  CONTINENT_LABELS,
  type ChartDataset,
  type ChristmasFood,
  type CountryChart,
  type Song,
  type Stop,
} from '../domain/types';
import { el } from './dom';
import { songList, type SongRow } from './SongList';

const formatChartDate = (isoDate: string): string =>
  new Intl.DateTimeFormat('es', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${isoDate}T00:00:00Z`));

const chartRows = (songs: readonly Song[]): SongRow[] =>
  songs.map((song) => ({
    title: song.title,
    artist: song.artist,
    meta: `#${song.chartPosition}`,
    metaTitle: 'Posición en el Top 200 de Spotify',
    trackId: song.trackId,
  }));

const sourceLine = (chart: CountryChart, scope: string): HTMLElement =>
  el('p', {
    className: 'muted',
    text: `Fuente: Top 200 diario de Spotify ${scope}, ${formatChartDate(chart.chartDate)}.`,
  });

/** Ficha del país seleccionado: hora local, llegada de Santa y top 5 navideño. */
export class CountryCard {
  constructor(
    private readonly root: HTMLElement,
    private readonly charts: ChartDataset,
    private readonly food: Readonly<Record<string, ChristmasFood>>,
    private readonly trackIds: Readonly<Record<string, string>>,
    private readonly visitorTimeZone: string,
    private readonly onShare: (stop: Stop, anchor: HTMLElement) => void,
  ) {}

  private shownCode = '';
  private shownDelivered = false;
  private badge: HTMLElement | null = null;
  private travelTime: HTMLElement | null = null;

  /**
   * Muestra la ficha. Si es el mismo país solo actualiza la hora y el estado,
   * para no cortar la canción que se esté escuchando.
   */
  show(stop: Stop, delivered: boolean, worldNowUtc: number): void {
    const { country } = stop;
    if (country.code === this.shownCode && this.badge && this.travelTime) {
      this.travelTime.textContent = formatInZone(worldNowUtc, country.timeZone);
      if (delivered !== this.shownDelivered) {
        this.shownDelivered = delivered;
        this.setBadge(this.badge, delivered);
      }
      return;
    }
    this.shownCode = country.code;
    this.shownDelivered = delivered;
    this.badge = el('span');
    this.setBadge(this.badge, delivered);
    this.travelTime = el('dd', { text: formatInZone(worldNowUtc, country.timeZone) });

    this.root.replaceChildren(
      el('article', { className: 'country', attrs: { 'aria-live': 'polite' } }, [
        el('header', { className: 'country__header' }, [
          this.shareButton(stop),
          el('span', {
            className: 'country__flag',
            text: country.flag,
            attrs: { 'aria-hidden': 'true' },
          }),
          el('div', {}, [
            el('h2', {
              className: 'country__name',
              text: country.name,
              attrs: { id: 'country-title' },
            }),
            this.badge,
          ]),
        ]),
        el('dl', { className: 'country__facts' }, [
          el('dt', { text: 'Continente' }),
          el('dd', { text: CONTINENT_LABELS[country.continent] }),
          el('dt', { text: 'Zona horaria' }),
          el('dd', { text: country.timeZone }),
          el('dt', { text: 'Hora del viaje allí' }),
          this.travelTime,
          el('dt', { text: 'Medianoche (local)' }),
          el('dd', { text: formatInZone(stop.midnightUtc, country.timeZone) }),
          el('dt', { text: 'En tu hora' }),
          el('dd', { text: formatInZone(stop.midnightUtc, this.visitorTimeZone) }),
        ]),
        ...this.foodSection(country.code),
        ...this.songsSection(country.code),
      ]),
    );
  }

  private shareButton(stop: Stop): HTMLElement {
    const button = el('button', {
      className: 'country__share',
      text: '📤 Compartir',
      attrs: { type: 'button', title: `Compartir la Navidad de ${stop.country.name}` },
    });
    button.addEventListener('click', () => this.onShare(stop, button));
    return button;
  }

  private setBadge(badge: HTMLElement, delivered: boolean): void {
    badge.className = `badge ${delivered ? 'badge--delivered' : 'badge--pending'}`;
    badge.textContent = delivered ? '🎁 Regalos entregados' : '⏳ Esperando a Santa';
  }

  private foodSection(code: string): HTMLElement[] {
    const food = this.food[code];
    if (!food) return [];
    return [
      el('h3', { text: '🍽️ En la mesa navideña' }),
      el('div', { className: 'fact fact--card' }, [
        el('p', { className: 'fact__dish', text: food.dish }),
        el('p', { className: 'fact__text', text: food.fact }),
      ]),
    ];
  }

  private songsSection(code: string): HTMLElement[] {
    const resolution = resolveChart(this.charts, code);
    const heading = el('h3', { text: '🎶 Top 5 navideño' });

    switch (resolution.kind) {
      case 'local':
        return [
          heading,
          songList(chartRows(resolution.local.songs), this.trackIds),
          sourceLine(resolution.local, 'de este país'),
        ];

      case 'partial': {
        const localTitles = new Set(resolution.local.songs.map((s) => s.title));
        const filler = (resolution.global?.songs ?? [])
          .filter((s) => !localTitles.has(s.title))
          .slice(0, 5 - resolution.local.songs.length);
        return [
          heading,
          songList(chartRows(resolution.local.songs), this.trackIds),
          sourceLine(resolution.local, 'de este país'),
          el('p', {
            className: 'muted',
            text: `Solo ${resolution.local.songs.length} villancico(s) entran en el Top 200 local. Se completa con el chart global:`,
          }),
          songList(chartRows(filler), this.trackIds, 'songs songs--global'),
        ];
      }

      case 'global': {
        const reason = resolution.hasLocalChart
          ? 'Ningún villancico entra todavía en el Top 200 de Spotify de este país.'
          : 'Spotify no publica un chart para este país.';
        return resolution.global
          ? [
              heading,
              el('p', {
                className: 'muted',
                text: `${reason} Se muestra el top navideño mundial:`,
              }),
              songList(chartRows(resolution.global.songs), this.trackIds, 'songs songs--global'),
              sourceLine(resolution.global, 'mundial'),
            ]
          : [heading, el('p', { className: 'muted', text: reason })];
      }
    }
  }
}
