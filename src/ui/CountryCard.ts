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

const formatChartDate = (isoDate: string): string =>
  new Intl.DateTimeFormat('es', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${isoDate}T00:00:00Z`));

function songList(songs: readonly Song[], className = 'songs'): HTMLElement {
  return el(
    'ol',
    { className },
    songs.map((song) =>
      el('li', {}, [
        el('span', {}, [
          el('span', { className: 'songs__title', text: song.title }),
          el('span', { className: 'songs__artist', text: song.artist }),
        ]),
        el('span', {
          className: 'songs__rank',
          text: `#${song.chartPosition}`,
          attrs: { title: 'Posición en el Top 200 de Spotify' },
        }),
      ]),
    ),
  );
}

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
    private readonly visitorTimeZone: string,
  ) {}

  show(stop: Stop, delivered: boolean, worldNowUtc: number): void {
    const { country } = stop;
    this.root.replaceChildren(
      el('article', { className: 'country', attrs: { 'aria-live': 'polite' } }, [
        el('header', { className: 'country__header' }, [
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
            el('span', {
              className: `badge ${delivered ? 'badge--delivered' : 'badge--pending'}`,
              text: delivered ? '🎁 Regalos entregados' : '⏳ Esperando a Santa',
            }),
          ]),
        ]),
        el('dl', { className: 'country__facts' }, [
          el('dt', { text: 'Continente' }),
          el('dd', { text: CONTINENT_LABELS[country.continent] }),
          el('dt', { text: 'Zona horaria' }),
          el('dd', { text: country.timeZone }),
          el('dt', { text: 'Hora del viaje allí' }),
          el('dd', { text: formatInZone(worldNowUtc, country.timeZone) }),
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
          songList(resolution.local.songs),
          sourceLine(resolution.local, 'de este país'),
        ];

      case 'partial': {
        const localTitles = new Set(resolution.local.songs.map((s) => s.title));
        const filler = (resolution.global?.songs ?? [])
          .filter((s) => !localTitles.has(s.title))
          .slice(0, 5 - resolution.local.songs.length);
        return [
          heading,
          songList(resolution.local.songs),
          sourceLine(resolution.local, 'de este país'),
          el('p', {
            className: 'muted',
            text: `Solo ${resolution.local.songs.length} villancico(s) entran en el Top 200 local. Se completa con el chart global:`,
          }),
          songList(filler, 'songs songs--global'),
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
              songList(resolution.global.songs, 'songs songs--global'),
              sourceLine(resolution.global, 'mundial'),
            ]
          : [heading, el('p', { className: 'muted', text: reason })];
      }
    }
  }
}
