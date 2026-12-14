import { describe, expect, it } from 'vitest';
import { ADVENT_COUNTRIES, openAdventDoors } from '../src/domain/advent';
import { songMap } from '../src/domain/charts';
import { formatDuration, giftsDelivered, TOTAL_GIFTS } from '../src/domain/gifts';
import { surfaceDistanceKm, latLngToVec3 } from '../src/domain/geo';
import { buildRoute, journeyStateAt, journeyWindow } from '../src/domain/route';
import { countryFromUrl, shareText, urlForCountry } from '../src/domain/share';
import { charts, christmasFood, countries } from '../src/data';

describe('songMap', () => {
  const codes = countries.map((c) => c.code);
  const map = songMap(charts, codes);

  it('clasifica cada país', () => {
    expect(Object.keys(map.byCountry)).toHaveLength(codes.length);
    expect(map.byCountry['AF']).toEqual({ kind: 'no-chart' });
  });

  it('ordena a las líderes por número de países y suma bien', () => {
    const songs = Object.values(map.byCountry).filter((n) => n.kind === 'song').length;
    const inLeaders = map.leaders.reduce((n, e) => n + e.countries, 0);
    expect(inLeaders + map.othersCount).toBe(songs);
    for (let i = 1; i < map.leaders.length; i++) {
      expect(map.leaders[i - 1]!.countries).toBeGreaterThanOrEqual(map.leaders[i]!.countries);
    }
  });
});

describe('openAdventDoors', () => {
  it('abre una puerta por día de diciembre, según la fecha local', () => {
    expect(openAdventDoors(Date.UTC(2026, 11, 14, 12), 'America/Lima')).toBe(14);
    // 1 de diciembre a la 1:00 en Lima es aún 30 de noviembre en Honolulu.
    expect(openAdventDoors(Date.UTC(2026, 11, 1, 6), 'America/Lima')).toBe(1);
    expect(openAdventDoors(Date.UTC(2026, 11, 1, 6), 'Pacific/Honolulu')).toBe(0);
  });

  it('las deja todas abiertas desde el 24 hasta Reyes', () => {
    expect(openAdventDoors(Date.UTC(2026, 11, 28, 12), 'UTC')).toBe(24);
    expect(openAdventDoors(Date.UTC(2027, 0, 5, 12), 'UTC')).toBe(24);
    expect(openAdventDoors(Date.UTC(2027, 0, 10, 12), 'UTC')).toBe(0);
  });

  it('cada puerta es un país con dato de comida', () => {
    expect(new Set(ADVENT_COUNTRIES).size).toBe(24);
    for (const code of ADVENT_COUNTRIES) expect(christmasFood[code]).toBeDefined();
  });
});

describe('giftsDelivered', () => {
  const route = buildRoute(countries, 2026);
  const { start, end } = journeyWindow(route);

  it('va de 0 al total y nunca retrocede', () => {
    let previous = -1;
    for (let k = 0; k <= 400; k++) {
      const t = start + ((end - start) * k) / 400;
      const n = giftsDelivered(journeyStateAt(route, t), route.length);
      expect(n).toBeGreaterThanOrEqual(previous);
      previous = n;
    }
    expect(giftsDelivered(journeyStateAt(route, start - 1), route.length)).toBe(0);
    expect(previous).toBe(TOTAL_GIFTS);
  });

  it('formatea duraciones', () => {
    expect(formatDuration(125 * 60_000)).toBe('2 h 05 min');
    expect(formatDuration(12 * 60_000)).toBe('12 min');
    expect(formatDuration((3 * 1440 + 4 * 60) * 60_000)).toBe('3 días 4 h');
  });
});

describe('surfaceDistanceKm', () => {
  it('mide distancias por la superficie', () => {
    const lima = latLngToVec3(-12.05, -77.04);
    const madrid = latLngToVec3(40.42, -3.7);
    expect(surfaceDistanceKm(lima, madrid)).toBeGreaterThan(9400);
    expect(surfaceDistanceKm(lima, madrid)).toBeLessThan(9600);
  });
});

describe('compartir', () => {
  const codes = new Set(countries.map((c) => c.code));

  it('lee el país de la URL sin importar mayúsculas', () => {
    expect(countryFromUrl('?pais=pe', codes)).toBe('PE');
    expect(countryFromUrl('?pais=XX', codes)).toBeNull();
    expect(countryFromUrl('', codes)).toBeNull();
  });

  it('arma la URL y el texto', () => {
    const url = urlForCountry('https://x.github.io/santa/?pais=MX#algo', 'PE');
    expect(url).toBe('https://x.github.io/santa/?pais=PE');
    const peru = countries.find((c) => c.code === 'PE')!;
    const text = shareText({
      country: peru,
      arrival: '25 dic, 00:00',
      topSong: { chartPosition: 1, title: 'Last Christmas', artist: 'Wham!' },
      food: christmasFood['PE']!,
      url,
    });
    expect(text).toContain('Perú el 25 dic, 00:00');
    expect(text).toContain('«Last Christmas» de Wham!');
    expect(text).toContain('Panetón');
    expect(text.endsWith(url)).toBe(true);
  });
});
