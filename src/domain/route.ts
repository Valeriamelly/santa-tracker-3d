import type { Country, Stop } from './types';
import { zonedTimeToUtc } from './timezone';

const DECEMBER = 11;
const HOUR = 3_600_000;

/** Tiempo que tarda Santa en volar del Polo Norte a la primera parada (y en volver). */
export const POLE_FLIGHT_MS = HOUR;

/** Ventana máxima, tras la medianoche, en la que Santa reparte en una misma zona horaria. */
const MAX_DELIVERY_WINDOW_MS = HOUR;

/** Medianoche del 25 de diciembre del año indicado, en la zona horaria del país. */
export function christmasMidnightUtc(country: Country, year: number): number {
  return zonedTimeToUtc(country.timeZone, year, DECEMBER, 25);
}

/**
 * Año de la próxima Navidad "en curso": mientras quede algún lugar del mundo
 * en el 25 de diciembre se usa el año actual; después, el siguiente.
 * La última zona habitada es UTC-11, así que el 25 termina allí a las 11:00 UTC del 26.
 */
export function christmasYearFor(nowUtc: number): number {
  const year = new Date(nowUtc).getUTCFullYear();
  const lastChristmasMomentUtc = Date.UTC(year, DECEMBER, 26, 11);
  return nowUtc > lastChristmasMomentUtc ? year + 1 : year;
}

/**
 * Construye la ruta de Santa: los países ordenados por la hora en que llegan a
 * la medianoche. Los países que comparten medianoche se reparten de este a oeste
 * dentro de la hora siguiente, para que el trineo no tenga que teletransportarse.
 */
export function buildRoute(countries: readonly Country[], year: number): Stop[] {
  const byMidnight = new Map<number, Country[]>();
  for (const country of countries) {
    const midnight = christmasMidnightUtc(country, year);
    const group = byMidnight.get(midnight) ?? [];
    group.push(country);
    byMidnight.set(midnight, group);
  }

  const midnights = [...byMidnight.keys()].sort((a, b) => a - b);
  const stops: Stop[] = [];

  midnights.forEach((midnight, index) => {
    const nextMidnight = midnights[index + 1];
    const window =
      nextMidnight === undefined
        ? MAX_DELIVERY_WINDOW_MS
        : Math.min(nextMidnight - midnight, MAX_DELIVERY_WINDOW_MS);
    const group = [...(byMidnight.get(midnight) ?? [])].sort((a, b) => b.lng - a.lng);

    group.forEach((country, k) => {
      stops.push({
        country,
        midnightUtc: midnight,
        deliveryUtc: midnight + (window * k) / group.length,
      });
    });
  });

  return stops;
}

export type JourneyPhase = 'waiting' | 'departing' | 'delivering' | 'returning' | 'finished';

/** Estado del viaje en un instante: dónde está Santa y cuántos regalos ha dejado. */
export interface JourneyState {
  readonly phase: JourneyPhase;
  /** Número de paradas ya entregadas (los primeros N elementos de la ruta). */
  readonly deliveredCount: number;
  /** Última parada entregada, si la hay. */
  readonly previous: Stop | null;
  /** Próxima parada, si la hay. */
  readonly next: Stop | null;
  /** Avance (0..1) del tramo actual entre `previous` (o el Polo) y `next` (o el Polo). */
  readonly legProgress: number;
}

/** Índice de la primera parada con entrega posterior a `t` (búsqueda binaria). */
function countDeliveredBy(stops: readonly Stop[], t: number): number {
  let low = 0;
  let high = stops.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if ((stops[mid] as Stop).deliveryUtc <= t) low = mid + 1;
    else high = mid;
  }
  return low;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

export function journeyStateAt(stops: readonly Stop[], t: number): JourneyState {
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) {
    return { phase: 'finished', deliveredCount: 0, previous: null, next: null, legProgress: 1 };
  }

  const departure = first.deliveryUtc - POLE_FLIGHT_MS;
  const homecoming = last.deliveryUtc + POLE_FLIGHT_MS;

  if (t < departure) {
    return { phase: 'waiting', deliveredCount: 0, previous: null, next: first, legProgress: 0 };
  }
  if (t < first.deliveryUtc) {
    return {
      phase: 'departing',
      deliveredCount: 0,
      previous: null,
      next: first,
      legProgress: clamp01((t - departure) / POLE_FLIGHT_MS),
    };
  }
  if (t >= homecoming) {
    return {
      phase: 'finished',
      deliveredCount: stops.length,
      previous: last,
      next: null,
      legProgress: 1,
    };
  }

  const delivered = countDeliveredBy(stops, t);
  const previous = stops[delivered - 1] ?? null;
  const next = stops[delivered] ?? null;

  if (!next) {
    return {
      phase: 'returning',
      deliveredCount: delivered,
      previous,
      next: null,
      legProgress: clamp01((t - last.deliveryUtc) / POLE_FLIGHT_MS),
    };
  }

  const legStart = previous?.deliveryUtc ?? departure;
  const legDuration = next.deliveryUtc - legStart;
  return {
    phase: 'delivering',
    deliveredCount: delivered,
    previous,
    next,
    legProgress: legDuration > 0 ? clamp01((t - legStart) / legDuration) : 1,
  };
}

/** Intervalo completo del viaje, del despegue en el Polo Norte al regreso. */
export function journeyWindow(stops: readonly Stop[]): { start: number; end: number } {
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) return { start: 0, end: 0 };
  return { start: first.deliveryUtc - POLE_FLIGHT_MS, end: last.deliveryUtc + POLE_FLIGHT_MS };
}
