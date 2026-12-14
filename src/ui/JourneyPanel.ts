import type { JourneyState } from '../domain/route';
import { CONTINENTS, CONTINENT_LABELS, type Continent, type Stop } from '../domain/types';
import { el } from './dom';

interface ContinentRow {
  readonly count: HTMLElement;
  readonly bar: HTMLElement;
  readonly total: number;
}

/** Estado del viaje: dónde está Santa, regalos entregados y avance por continente. */
export class JourneyPanel {
  private readonly rows = new Map<Continent, ContinentRow>();
  private lastKey = '';

  constructor(
    private readonly status: HTMLElement,
    private readonly bar: HTMLElement,
    private readonly progress: HTMLElement,
    private readonly count: HTMLElement,
    continentList: HTMLElement,
    private readonly route: readonly Stop[],
  ) {
    for (const continent of CONTINENTS) {
      const total = route.filter((s) => s.country.continent === continent).length;
      const countNode = el('span', { className: 'muted' });
      const barNode = el('div', { className: 'progress__bar' });
      continentList.append(
        el('li', {}, [
          el('span', { text: CONTINENT_LABELS[continent] }),
          countNode,
          el('div', { className: 'progress' }, [barNode]),
        ]),
      );
      this.rows.set(continent, { count: countNode, bar: barNode, total });
    }
  }

  update(state: JourneyState): void {
    const key = `${state.phase}:${state.deliveredCount}:${state.next?.country.code ?? ''}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    this.status.textContent = this.describe(state);

    const total = this.route.length;
    const percent = total ? (state.deliveredCount / total) * 100 : 0;
    this.bar.style.width = `${percent}%`;
    this.progress.setAttribute('aria-valuenow', String(Math.round(percent)));
    this.count.textContent = `🎁 ${state.deliveredCount} de ${total} países con regalos`;

    const delivered = new Map<Continent, number>();
    for (const stop of this.route.slice(0, state.deliveredCount)) {
      const c = stop.country.continent;
      delivered.set(c, (delivered.get(c) ?? 0) + 1);
    }
    for (const [continent, row] of this.rows) {
      const done = delivered.get(continent) ?? 0;
      row.count.textContent = `${done}/${row.total}`;
      row.bar.style.width = row.total ? `${(done / row.total) * 100}%` : '0';
    }
  }

  private describe(state: JourneyState): string {
    const next = state.next?.country;
    switch (state.phase) {
      case 'waiting':
        return '🏠 Santa está en el Polo Norte preparando los regalos.';
      case 'departing':
        return `🛷 ¡Santa despegó! Primera parada: ${next?.flag ?? ''} ${next?.name ?? ''}.`;
      case 'delivering':
        return `🎅 Rumbo a ${next?.flag ?? ''} ${next?.name ?? ''}.`;
      case 'returning':
        return '🛷 Último regalo entregado. Santa vuelve al Polo Norte.';
      case 'finished':
        return '✨ ¡Misión cumplida! Todos los regalos fueron entregados.';
    }
  }
}
