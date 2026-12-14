import { GLOBAL_CHART_KEY } from '../domain/charts';
import { formatInZone } from '../domain/timezone';
import {
  CONTINENT_LABELS,
  type ChartDataset,
  type ChristmasFood,
  type Country,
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
        ...this.songsSection(country),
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

  /**
   * Música del país: sus villancicos más escuchados y lo más escuchado en
   * general. Solo si Spotify no publica chart allí se recurre al top mundial.
   */
  private songsSection(country: Country): HTMLElement[] {
    const chart = this.charts.countries[country.code];
    const playlist = el('a', {
      className: 'country__playlist',
      text: `▶ Abrir el Top 50 de ${country.name} en Spotify`,
      attrs: {
        href: `https://open.spotify.com/search/${encodeURIComponent(`Top 50 ${country.name}`)}/playlists`,
        target: '_blank',
        rel: 'noopener',
      },
    });

    if (!chart) {
      const global = this.charts.countries[GLOBAL_CHART_KEY];
      return [
        el('h3', { text: '🎶 Música' }),
        el('p', {
          className: 'muted',
          text: `Spotify no publica un chart para ${country.name}, así que no hay datos de lo que se escucha allí. Como referencia, el top navideño mundial:`,
        }),
        global ? songList(chartRows(global.songs), this.trackIds, 'songs songs--global') : null,
        global ? sourceLine(global, 'mundial') : null,
      ].filter((node): node is HTMLElement => node !== null);
    }

    const christmas: HTMLElement[] = [el('h3', { text: `🎄 Villancicos más escuchados` })];
    if (chart.songs.length > 0) {
      christmas.push(songList(chartRows(chart.songs), this.trackIds));
      if (chart.songs.length < 5) {
        christmas.push(
          el('p', {
            className: 'muted',
            text: `Por ahora solo ${chart.songs.length === 1 ? 'entra 1 villancico' : `entran ${chart.songs.length} villancicos`} en el Top 200 de ${country.name}.`,
          }),
        );
      }
    } else {
      christmas.push(
        el('p', {
          className: 'muted',
          text: `Todavía no entra ningún villancico en el Top 200 de Spotify de ${country.name}. Esto es lo que más suena allí:`,
        }),
      );
    }

    const top: HTMLElement[] = chart.top?.length
      ? [
          el('h3', { text: `🔥 Lo más escuchado hoy en ${country.name}` }),
          songList(chartRows(chart.top), this.trackIds),
        ]
      : [];

    return [...christmas, ...top, sourceLine(chart, `de ${country.name}`), playlist];
  }
}
