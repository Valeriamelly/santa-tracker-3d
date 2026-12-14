import { describe, expect, it } from 'vitest';
import { buildHubs, buildRoute, journeyWindow, utcOffsetLabel } from '../src/domain/route';
import { santaFlightAt } from '../src/scene/santaPath';
import { countries } from '../src/data';

const route = buildRoute(countries, 2026);
const hubs = buildHubs(route);
const { start, end } = journeyWindow(route);
const distance = (a: { x: number; y: number; z: number }, b: typeof a): number =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('buildHubs', () => {
  it('agrupa en una zona los países que comparten medianoche', () => {
    expect(hubs.reduce((n, h) => n + h.stopCount, 0)).toBe(route.length);
    for (const hub of hubs) {
      const stops = route.slice(hub.firstStop, hub.firstStop + hub.stopCount);
      expect(new Set(stops.map((s) => s.midnightUtc))).toEqual(new Set([hub.midnightUtc]));
    }
  });

  it('entrega todos los regalos de una zona antes de que Santa se vaya', () => {
    for (const hub of hubs) {
      const last = route[hub.firstStop + hub.stopCount - 1]!;
      expect(last.deliveryUtc).toBeLessThan(hub.leaveUtc);
    }
  });

  it('nombra la diferencia con UTC de cada zona', () => {
    expect(utcOffsetLabel(Date.UTC(2026, 11, 24, 23))).toBe('UTC+1');
    expect(utcOffsetLabel(Date.UTC(2026, 11, 24, 18, 15))).toBe('UTC+5:45');
    expect(utcOffsetLabel(Date.UTC(2026, 11, 25, 5))).toBe('UTC−5');
    expect(utcOffsetLabel(Date.UTC(2026, 11, 24, 10))).toBe('UTC+14');
  });
});

describe('santaFlightAt', () => {
  it('sobrevuela una zona con varios países a su medianoche', () => {
    const busiest = hubs.reduce((a, b) => (b.stopCount > a.stopCount ? b : a));
    const flight = santaFlightAt(hubs, busiest.midnightUtc + 60_000, 0);
    expect(flight.mode).toBe('hovering');
    expect(hubs[flight.hubIndex]).toBe(busiest);
    expect(flight.orbitCenter).not.toBeNull();
  });

  it('vuela sin saltos de una zona a la siguiente', () => {
    const steps = 20_000;
    let previous = santaFlightAt(hubs, start, 10);
    let maxJump = 0;
    for (let k = 1; k <= steps; k++) {
      const t = start + ((end - start) * k) / steps;
      const flight = santaFlightAt(hubs, t, 10);
      maxJump = Math.max(maxJump, distance(previous.position, flight.position));
      previous = flight;
    }
    // Cada paso es ~5 s del viaje: nunca debería moverse más que un salto pequeño.
    expect(maxJump).toBeLessThan(0.02);
  });

  it('vuelve al Polo Norte al terminar', () => {
    expect(santaFlightAt(hubs, end + 1, 0).mode).toBe('finished');
    expect(santaFlightAt(hubs, start - 1, 0).mode).toBe('waiting');
  });
});
