import { describe, expect, it } from 'vitest';
import {
  POLE_FLIGHT_MS,
  buildRoute,
  christmasYearFor,
  journeyStateAt,
  journeyWindow,
} from '../src/domain/route';
import type { Country } from '../src/domain/types';
import { countries } from '../src/data';

const country = (code: string, timeZone: string, lng: number): Country => ({
  code,
  name: code,
  flag: '',
  lat: 0,
  lng,
  continent: 'asia',
  timeZone,
});

describe('christmasYearFor', () => {
  it('usa el año actual antes y durante Navidad', () => {
    expect(christmasYearFor(Date.UTC(2026, 11, 14))).toBe(2026);
    expect(christmasYearFor(Date.UTC(2026, 11, 26, 10))).toBe(2026);
  });

  it('pasa al año siguiente cuando terminó el 25 en todo el mundo', () => {
    expect(christmasYearFor(Date.UTC(2026, 11, 26, 12))).toBe(2027);
  });
});

describe('buildRoute', () => {
  const route = buildRoute(countries, 2026);

  it('incluye todos los países una sola vez', () => {
    expect(route).toHaveLength(countries.length);
    expect(new Set(route.map((s) => s.country.code)).size).toBe(countries.length);
  });

  it('empieza en Kiribati (UTC+14) y avanza hacia el oeste en el tiempo', () => {
    expect(route[0]?.country.code).toBe('KI');
    for (let i = 1; i < route.length; i++) {
      expect(route[i]!.deliveryUtc).toBeGreaterThanOrEqual(route[i - 1]!.deliveryUtc);
    }
  });

  it('entrega dentro de la hora siguiente a la medianoche local', () => {
    for (const stop of route) {
      const delay = stop.deliveryUtc - stop.midnightUtc;
      expect(delay).toBeGreaterThanOrEqual(0);
      expect(delay).toBeLessThan(3_600_000);
    }
  });

  it('reparte de este a oeste los países que comparten medianoche', () => {
    const route2 = buildRoute(
      [country('A', 'Europe/Madrid', 2), country('B', 'Europe/Berlin', 13)],
      2026,
    );
    expect(route2.map((s) => s.country.code)).toEqual(['B', 'A']);
    expect(route2[1]!.deliveryUtc).toBeGreaterThan(route2[0]!.deliveryUtc);
  });
});

describe('journeyStateAt', () => {
  const route = buildRoute(countries, 2026);
  const { start, end } = journeyWindow(route);

  it('espera en el Polo Norte antes del despegue', () => {
    const state = journeyStateAt(route, Date.UTC(2026, 11, 14));
    expect(state.phase).toBe('waiting');
    expect(state.deliveredCount).toBe(0);
  });

  it('despega una hora antes de la primera entrega', () => {
    expect(journeyStateAt(route, start + POLE_FLIGHT_MS / 2).phase).toBe('departing');
  });

  it('cuenta las entregas a mitad del viaje', () => {
    const stop = route[50]!;
    const state = journeyStateAt(route, stop.deliveryUtc);
    expect(state.phase).toBe('delivering');
    expect(state.previous?.country.code).toBe(stop.country.code);
    expect(state.deliveredCount).toBe(route.indexOf(stop) + 1);
  });

  it('termina con todos los regalos entregados', () => {
    const state = journeyStateAt(route, end + 1);
    expect(state.phase).toBe('finished');
    expect(state.deliveredCount).toBe(route.length);
  });
});
