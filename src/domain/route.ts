import type { Country, Stop } from './types';
import { zonedTimeToUtc } from './timezone';
import { latLngToVec3, normalize, vec3ToLatLng } from './geo';

const DECEMBER = 11;
const HOUR = 3_600_000;

/** Tiempo que tarda Santa en volar del Polo Norte a la primera parada (y en volver). */
export const POLE_FLIGHT_MS = HOUR;

/** Ventana máxima, tras la medianoche, que Santa dedica a una misma zona horaria. */
const MAX_ZONE_WINDOW_MS = HOUR;

/**
 * Dentro de la ventana de una zona, Santa sobrevuela la zona durante esta fracción
 * (repartiendo todos sus regalos en la primera mitad) y el resto lo usa para volar
 * a la siguiente zona horaria.
 */
const HOVER_SHARE = 0.55;
const DELIVERY_SHARE = 0.5;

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

/** Ventana (ms) de una zona: hasta la siguiente medianoche, como mucho una hora. */
const zoneWindow = (midnight: number, nextMidnight: number | undefined): number =>
  nextMidnight === undefined
    ? MAX_ZONE_WINDOW_MS
    : Math.min(nextMidnight - midnight, MAX_ZONE_WINDOW_MS);

/**
 * Construye la ruta de Santa: los países ordenados por la hora en que llegan a
 * la medianoche. Los países que comparten medianoche reciben sus regalos de este
 * a oeste durante la primera mitad de esa ventana, mientras Santa sobrevuela la zona.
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
    const window = zoneWindow(midnight, nextMidnight);
    const group = [...(byMidnight.get(midnight) ?? [])].sort((a, b) => b.lng - a.lng);

    group.forEach((country, k) => {
      stops.push({
        country,
        midnightUtc: midnight,
        deliveryUtc: midnight + (window * DELIVERY_SHARE * k) / group.length,
      });
    });
  });

  return stops;
}

/**
 * Una zona horaria del viaje: los países que llegan juntos a la medianoche.
 * Santa no visita cada país por separado: sobrevuela el centro de la zona y
 * lanza los regalos a todos sus países.
 */
export interface ZoneHub {
  readonly midnightUtc: number;
  /** Instante en que Santa deja de sobrevolar la zona y sale hacia la siguiente. */
  readonly leaveUtc: number;
  /** Índice, dentro de la ruta, de la primera parada de la zona. */
  readonly firstStop: number;
  readonly stopCount: number;
  /** Centro aproximado de los países de la zona. */
  readonly lat: number;
  readonly lng: number;
}

export function buildHubs(stops: readonly Stop[]): ZoneHub[] {
  const hubs: ZoneHub[] = [];
  let i = 0;
  while (i < stops.length) {
    const midnight = (stops[i] as Stop).midnightUtc;
    let j = i;
    while (j < stops.length && (stops[j] as Stop).midnightUtc === midnight) j++;
    const nextMidnight = stops[j]?.midnightUtc;
    const center = normalize(
      stops
        .slice(i, j)
        .map((s) => latLngToVec3(s.country.lat, s.country.lng))
        .reduce((a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }), { x: 0, y: 0, z: 0 }),
    );
    const { lat, lng } = vec3ToLatLng(center);
    hubs.push({
      midnightUtc: midnight,
      leaveUtc: midnight + zoneWindow(midnight, nextMidnight) * HOVER_SHARE,
      firstStop: i,
      stopCount: j - i,
      lat,
      lng,
    });
    i = j;
  }
  return hubs;
}

/** Diferencia con UTC de una zona, a partir de su medianoche del 25: "UTC+5:45". */
export function utcOffsetLabel(midnightUtc: number): string {
  const year = new Date(midnightUtc + 14 * HOUR).getUTCFullYear();
  const minutes = Math.round((Date.UTC(year, DECEMBER, 25) - midnightUtc) / 60_000);
  const sign = minutes < 0 ? '−' : '+';
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? `:${String(m).padStart(2, '0')}` : ''}`;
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
  const homecoming = journeyWindow(stops).end;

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
      legProgress: clamp01((t - last.deliveryUtc) / (homecoming - last.deliveryUtc)),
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

/**
 * Intervalo completo del viaje: del despegue en el Polo Norte (una hora antes
 * de la primera medianoche) al regreso, tras sobrevolar la última zona.
 */
export function journeyWindow(stops: readonly Stop[]): { start: number; end: number } {
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) return { start: 0, end: 0 };
  const lastLeave = last.midnightUtc + MAX_ZONE_WINDOW_MS * HOVER_SHARE;
  return { start: first.midnightUtc - POLE_FLIGHT_MS, end: lastLeave + POLE_FLIGHT_MS };
}
