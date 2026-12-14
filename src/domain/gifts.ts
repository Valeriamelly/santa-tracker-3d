import type { JourneyState } from './route';

/**
 * Regalos de la estimación "mágica": alrededor de 2 200 millones, una cifra del
 * orden de los niños menores de 15 años del mundo. Es un número de fantasía,
 * como el del contador de NORAD, y la interfaz lo presenta así.
 */
export const TOTAL_GIFTS = 2_200_000_000;

/** Regalos entregados en un estado del viaje, avanzando suave entre paradas. */
export function giftsDelivered(state: JourneyState, totalStops: number): number {
  if (totalStops === 0) return 0;
  const partial = state.phase === 'delivering' ? state.legProgress : 0;
  const fraction = Math.min(1, (state.deliveredCount + partial) / totalStops);
  return Math.round(TOTAL_GIFTS * fraction);
}

/** "2 h 05 min", "3 días 4 h", "12 min". */
export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days} ${days === 1 ? 'día' : 'días'} ${hours} h`;
  if (hours > 0) return `${hours} h ${String(mins).padStart(2, '0')} min`;
  return `${mins} min`;
}
