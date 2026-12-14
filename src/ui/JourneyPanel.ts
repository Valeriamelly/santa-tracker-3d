import { utcOffsetLabel, type JourneyState, type ZoneHub } from '../domain/route';
import type { SantaFlight } from '../scene/santaPath';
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
    private readonly hubs: readonly ZoneHub[],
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

  update(state: JourneyState, flight: SantaFlight): void {
    const key = `${flight.mode}:${flight.hubIndex}:${state.deliveredCount}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    this.status.textContent = this.describe(state, flight);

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

  private describe(state: JourneyState, flight: SantaFlight): string {
    const hub = this.hubs[flight.hubIndex];
    const zone = hub ? this.describeZone(hub) : '';
    switch (flight.mode) {
      case 'waiting':
        return '🏠 Santa está en el Polo Norte preparando los regalos.';
      case 'departing':
        return `🛷 ¡Santa despegó! Primera parada: ${zone}.`;
      case 'flying':
        return `🛷 Volando hacia ${zone}.`;
      case 'hovering': {
        if (!hub) return '';
        const done = Math.min(hub.stopCount, Math.max(0, state.deliveredCount - hub.firstStop));
        return hub.stopCount === 1
          ? `🎁 Medianoche en ${zone}: ¡regalos en camino!`
          : `🎁 Medianoche en ${zone}: ${done} de ${hub.stopCount} países con regalo.`;
      }
      case 'returning':
        return '🛷 Último regalo entregado. Santa vuelve al Polo Norte.';
      case 'finished':
        return '✨ ¡Misión cumplida! Todos los regalos fueron entregados.';
    }
  }

  /** "🇮🇳 India" si la zona tiene un país; "UTC+1 (45 países)" si tiene varios. */
  private describeZone(hub: ZoneHub): string {
    if (hub.stopCount === 1) {
      const country = this.route[hub.firstStop]?.country;
      return country ? `${country.flag} ${country.name}` : utcOffsetLabel(hub.midnightUtc);
    }
    return `${utcOffsetLabel(hub.midnightUtc)} (${hub.stopCount} países)`;
  }
}
