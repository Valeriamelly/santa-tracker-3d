import { formatDuration } from '../domain/gifts';
import { el } from './dom';

export interface LiveStatsData {
  /** null antes del despegue. */
  readonly gifts: number | null;
  /** Distancia en km de Santa al visitante; null si no sabemos dónde está. */
  readonly distanceKm: number | null;
  /** "de ti" o "de Perú". */
  readonly placeLabel: string;
  /** Ms hasta la medianoche del visitante (negativo si ya pasó). */
  readonly untilArrivalMs: number | null;
  readonly simulated: boolean;
}

const numbers = new Intl.NumberFormat('es');

/** Contador de regalos y "Santa está a X km de ti". */
export class LiveStats {
  private readonly giftsLine = el('p', { className: 'live__gifts' });
  private readonly distanceLine = el('p', { className: 'live__distance' });
  private readonly locate = el('button', {
    className: 'live__locate',
    text: '📍 Usar mi ubicación exacta',
    attrs: { type: 'button' },
  });
  private last = '';

  constructor(root: HTMLElement, onLocate: () => Promise<void>) {
    this.locate.addEventListener('click', () => {
      this.locate.disabled = true;
      this.locate.textContent = '📍 Buscando…';
      onLocate()
        .then(() => this.locate.remove())
        .catch(() => {
          this.locate.disabled = false;
          this.locate.textContent = '📍 No se pudo obtener tu ubicación. Reintentar';
        });
    });
    root.replaceChildren(this.giftsLine, this.distanceLine, this.locate);
  }

  update(data: LiveStatsData): void {
    const gifts =
      data.gifts === null
        ? ''
        : `🎁 ${numbers.format(data.gifts)} regalos entregados${data.simulated ? ' (simulación)' : ''}`;
    let distance = '';
    if (data.distanceKm !== null) {
      const km = numbers.format(Math.round(data.distanceKm / 10) * 10);
      const eta =
        data.untilArrivalMs === null
          ? ''
          : data.untilArrivalMs > 0
            ? ` · llega a tu zona en ${formatDuration(data.untilArrivalMs)}`
            : ' · ya pasó por tu zona 🎉';
      distance = `🛷 Santa está a ${km} km ${data.placeLabel}${eta}`;
    }
    const key = `${gifts}|${distance}`;
    if (key === this.last) return;
    this.last = key;
    this.giftsLine.textContent = gifts;
    this.giftsLine.hidden = !gifts;
    this.distanceLine.textContent = distance;
    this.distanceLine.hidden = !distance;
  }
}
