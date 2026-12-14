import { describe, expect, it } from 'vitest';
import {
  CountryLocator,
  outlineSegments,
  unwrapRing,
  type Polygon,
} from '../src/domain/countryShapes';

/** Cuadrado de lado `size` grados con la esquina inferior izquierda en (lng, lat). */
const square = (lng: number, lat: number, size: number): Polygon => [
  [
    [lng, lat],
    [lng + size, lat],
    [lng + size, lat + size],
    [lng, lat + size],
    [lng, lat],
  ],
];

describe('CountryLocator', () => {
  const markers = [
    { lat: 5, lng: 5 }, // 0: país con silueta
    { lat: 0, lng: 178 }, // 1: cruza el antimeridiano
    { lat: 30, lng: 30 }, // 2: isla sin silueta
    { lat: -20, lng: -60 }, // 3: país con un hueco (lago o enclave)
  ];
  const withHole: Polygon = [...square(-65, -25, 10), ...square(-62, -22, 4)];
  const locator = new CountryLocator(
    [
      { countryIndex: 0, polygons: [square(0, 0, 10)] },
      {
        countryIndex: 1,
        polygons: [
          [
            [
              [175, -5],
              [-175, -5],
              [-175, 5],
              [175, 5],
              [175, -5],
            ],
          ],
        ],
      },
      { countryIndex: 3, polygons: [withHole] },
    ],
    markers,
  );

  it('encuentra el país que contiene el punto', () => {
    expect(locator.countryAt(5, 5)).toBe(0);
    expect(locator.countryAt(5, 15)).toBe(-1);
  });

  it('funciona a ambos lados del antimeridiano', () => {
    expect(locator.countryAt(0, 179)).toBe(1);
    expect(locator.countryAt(0, -178)).toBe(1);
    expect(locator.countryAt(0, 170)).toBe(-1);
  });

  it('respeta los huecos del polígono', () => {
    expect(locator.countryAt(-24, -64)).toBe(3);
    expect(locator.countryAt(-20, -60)).toBe(-1);
  });

  it('encuentra por cercanía un país sin silueta', () => {
    expect(locator.pick(30.5, 30.5)).toBe(2);
    expect(locator.pick(40, 40)).toBe(-1);
    // Un país con silueta no se elige por cercanía, solo si se toca su territorio.
    expect(locator.pick(5, 11)).toBe(-1);
  });
});

describe('unwrapRing', () => {
  it('hace continuas las longitudes que cruzan el antimeridiano', () => {
    expect(
      unwrapRing([
        [179, 0],
        [-179, 0],
      ]),
    ).toEqual([
      [179, 0],
      [181, 0],
    ]);
  });
});

describe('outlineSegments', () => {
  it('subdivide los tramos largos y mantiene los puntos en la esfera', () => {
    const [line] = outlineSegments([square(0, 0, 10)], 1);
    expect(line?.length).toBeGreaterThan(40);
    for (const p of line ?? []) expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(1);
  });
});

describe('CountryLocator con el mapa real', async () => {
  const { countries } = await import('../src/data');
  const { countryShapes } = await import('../src/data/shapes');
  const locator = new CountryLocator(countryShapes(countries), countries);
  const codeAt = (lat: number, lng: number): string | undefined =>
    countries[locator.pick(lat, lng)]?.code;

  it('reconoce países por su territorio', () => {
    expect(codeAt(-12.05, -77.04)).toBe('PE'); // Lima
    expect(codeAt(55.75, 37.62)).toBe('RU'); // Moscú
    expect(codeAt(64.7, 177.5)).toBe('RU'); // Chukotka, al otro lado del antimeridiano
    expect(codeAt(-23.55, -46.63)).toBe('BR'); // São Paulo
    expect(codeAt(35.68, 139.69)).toBe('JP'); // Tokio
  });

  it('encuentra países pequeños sin silueta por cercanía', () => {
    expect(codeAt(1.29, 103.85)).toBe('SG'); // Singapur
    expect(codeAt(43.73, 7.42)).toBe('MC'); // Mónaco, dentro del contorno de Francia
    expect(codeAt(40.85, 14.27)).toBe('IT'); // Nápoles sigue siendo Italia
  });

  it('el mar no es ningún país', () => {
    expect(locator.pick(0, -30)).toBe(-1); // Atlántico
  });
});
