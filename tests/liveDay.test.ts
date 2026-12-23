/**
 * El viaje real de 2026 visto desde Lima (UTC-5), con el reloj puesto en los
 * momentos clave del 23 al 26 de diciembre: lo que verá el modo En vivo.
 */
import { describe, expect, it } from 'vitest';
import { countries } from '../src/data';
import { countdownTo } from '../src/domain/countdown';
import {
  buildHubs,
  buildRoute,
  christmasYearFor,
  journeyStateAt,
  journeyWindow,
} from '../src/domain/route';
import { zonedTimeToUtc } from '../src/domain/timezone';
import { santaFlightAt } from '../src/scene/santaPath';

const LIMA = 'America/Lima';
/** Hora de Lima → instante UTC. Diciembre es el mes 11. */
const lima = (day: number, hour: number, minute = 0): number =>
  zonedTimeToUtc(LIMA, 2026, 11, day, hour, minute);

describe('día en vivo 2026 (hora de Lima)', () => {
  const year = christmasYearFor(lima(23, 2));
  const route = buildRoute(countries, year);
  const hubs = buildHubs(route);
  const window = journeyWindow(route);
  const peru = route.findIndex((s) => s.country.code === 'PE');

  it('usa la Navidad de 2026 durante todo el 23, 24 y 25', () => {
    for (const t of [lima(23, 2), lima(24, 12), lima(25, 23)])
      expect(christmasYearFor(t)).toBe(2026);
  });

  it('el 23 Santa espera en el Polo Norte y la cuenta regresiva corre', () => {
    expect(journeyStateAt(route, lima(23, 2)).phase).toBe('waiting');
    const left = countdownTo(lima(25, 0), lima(23, 2));
    expect(left.days).toBe(1);
    expect(left.hours).toBe(22);
  });

  it('despega el 24 a las 4:00 de Lima, una hora antes de la medianoche de Kiribati', () => {
    expect(window.start).toBe(lima(24, 4));
    expect(journeyStateAt(route, lima(24, 3, 59)).phase).toBe('waiting');
    expect(journeyStateAt(route, lima(24, 4, 30)).phase).toBe('departing');
    expect(journeyStateAt(route, lima(24, 5, 1)).deliveredCount).toBeGreaterThan(0);
  });

  it('al mediodía del 24 ya repartió en Oceanía y Asia, pero no en América', () => {
    const state = journeyStateAt(route, lima(24, 12));
    expect(state.phase).toBe('delivering');
    expect(state.deliveredCount).toBeGreaterThan(0);
    expect(state.deliveredCount).toBeLessThan(peru);
  });

  it('Perú recibe su regalo en la primera media hora del 25, hora de Lima', () => {
    const stop = route[peru];
    expect(stop?.midnightUtc).toBe(lima(25, 0));
    expect(journeyStateAt(route, lima(24, 23, 59)).deliveredCount).toBeLessThanOrEqual(peru);
    expect(journeyStateAt(route, lima(25, 0, 30)).deliveredCount).toBeGreaterThan(peru);
  });

  it('vuelve al Polo después de la última zona y luego todo queda entregado', () => {
    expect(journeyStateAt(route, window.end + 1)).toMatchObject({
      phase: 'finished',
      deliveredCount: route.length,
    });
    expect(window.end).toBeLessThan(lima(26, 6));
  });

  it('la posición del trineo es válida en cada minuto del viaje', () => {
    for (let t = window.start - 3_600_000; t <= window.end + 3_600_000; t += 60_000) {
      const pose = santaFlightAt(hubs, t, (t - window.start) / 1000);
      for (const v of [pose.position, pose.heading]) {
        expect(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)).toBe(true);
      }
    }
  });

  it('después del 26 pasa a la Navidad de 2027', () => {
    expect(christmasYearFor(lima(26, 12))).toBe(2027);
  });
});
