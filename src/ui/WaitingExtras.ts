import { countriesWithChristmasCharts, worldwideTop } from '../domain/charts';
import type { ChartDataset, ChristmasFood, Country } from '../domain/types';
import { el } from './dom';
import { songList } from './SongList';

const FACT_ROTATION_MS = 12_000;

const formatDay = (isoDate: string): string =>
  new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${isoDate}T00:00:00Z`),
  );
const TOP_LENGTH = 10;

export interface WaitingExtrasOptions {
  readonly root: HTMLElement;
  readonly charts: ChartDataset;
  readonly food: Readonly<Record<string, ChristmasFood>>;
  readonly trackIds: Readonly<Record<string, string>>;
  readonly countries: readonly Country[];
  /** Al pulsar "Ver en el globo": selecciona el país (índice en `countries`). */
  readonly onShowCountry: (index: number) => void;
}

/** Mezcla Fisher–Yates, para que cada visita empiece por un dato distinto. */
function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
  }
  return copy;
}

/**
 * Lo que se muestra mientras dura la cuenta regresiva: un dato curioso sobre la
 * comida navideña de algún país (cambia solo cada pocos segundos) y el top
 * navideño mundial, que combina los charts de todos los países.
 */
export class WaitingExtras {
  private readonly factCard: HTMLElement;
  private readonly order: number[];
  private position = 0;
  private timer: number | undefined;
  private visible = false;

  constructor(private readonly options: WaitingExtrasOptions) {
    const { root, charts, food, countries } = options;
    this.order = shuffled(countries.map((c, i) => (food[c.code] ? i : -1)).filter((i) => i >= 0));

    this.factCard = el('div', { className: 'fact', attrs: { 'aria-live': 'off' } });
    const next = el('button', {
      className: 'fact__button',
      text: 'Otro dato →',
      attrs: { type: 'button' },
    });
    next.addEventListener('click', () => {
      this.advance();
      this.restartTimer();
    });

    const top = worldwideTop(charts, TOP_LENGTH);
    root.replaceChildren(
      el('section', { className: 'extras__block', attrs: { 'aria-labelledby': 'fact-title' } }, [
        el('div', { className: 'extras__heading' }, [
          el('h2', { text: '🍽️ ¿Sabías que…?', attrs: { id: 'fact-title' } }),
          next,
        ]),
        this.factCard,
      ]),
      el(
        'section',
        { className: 'extras__block', attrs: { 'aria-labelledby': 'world-top-title' } },
        [
          el('h2', { text: '🎶 Top navideño mundial', attrs: { id: 'world-top-title' } }),
          songList(
            top.map((song) => ({
              title: song.title,
              artist: song.artist,
              meta: `en ${song.countries} ${song.countries === 1 ? 'país' : 'países'}`,
              metaTitle: `${song.points} puntos`,
              trackId: song.trackId,
            })),
            options.trackIds,
            'songs songs--compact',
          ),
          el('p', {
            className: 'muted',
            text: `Combina el top navideño de Spotify de ${countriesWithChristmasCharts(charts)} países: cada canción suma puntos según su puesto en cada uno. Actualizado el ${formatDay(charts.collectedAt)}.`,
          }),
        ],
      ),
    );
    this.renderFact();
  }

  /** Se muestra mientras falte para Navidad; el dato rota solo cuando se ve. */
  setVisible(visible: boolean): void {
    if (visible === this.visible) return;
    this.visible = visible;
    this.options.root.hidden = !visible;
    if (visible) this.restartTimer();
    else window.clearInterval(this.timer);
  }

  private restartTimer(): void {
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.advance(), FACT_ROTATION_MS);
  }

  private advance(): void {
    if (this.order.length === 0) return;
    this.position = (this.position + 1) % this.order.length;
    this.renderFact();
  }

  private renderFact(): void {
    const index = this.order[this.position];
    const country = index === undefined ? undefined : this.options.countries[index];
    const food = country ? this.options.food[country.code] : undefined;
    if (!country || !food || index === undefined) {
      this.factCard.replaceChildren();
      return;
    }
    const show = el('button', {
      className: 'fact__link',
      text: `${country.flag} ${country.name}`,
      attrs: { type: 'button', title: 'Ver este país en el globo' },
    });
    show.addEventListener('click', () => this.options.onShowCountry(index));
    this.factCard.replaceChildren(
      show,
      el('p', { className: 'fact__dish', text: food.dish }),
      el('p', { className: 'fact__text', text: food.fact }),
    );
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.factCard.animate(
        [
          { opacity: 0, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 350, easing: 'ease-out' },
      );
    }
  }
}
