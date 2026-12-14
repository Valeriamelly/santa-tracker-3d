/**
 * Siluetas de los países para saber cuál hay bajo un punto del globo.
 * No depende de Three.js ni del DOM: recibe polígonos GeoJSON (lng, lat) ya
 * enlazados con el índice de cada país, para poder probarlo de forma aislada.
 */
import { latLngToVec3, slerp, type Vec3 } from './geo';

/** Un anillo es una lista de [lng, lat]; el primero de cada polígono es el borde exterior. */
export type Ring = readonly (readonly [number, number])[];
export type Polygon = readonly Ring[];

export interface CountryShapeInput {
  readonly countryIndex: number;
  readonly polygons: readonly Polygon[];
}

interface PreparedPolygon {
  readonly rings: Ring[];
  readonly minLng: number;
  readonly maxLng: number;
  readonly minLat: number;
  readonly maxLat: number;
}

/**
 * Hace continuas las longitudes de un anillo que cruza el antimeridiano
 * (Rusia, Fiyi…): tras esto puede tener longitudes fuera de [-180, 180].
 */
export function unwrapRing(ring: Ring): Ring {
  const result: [number, number][] = [];
  let shift = 0;
  let previous: number | null = null;
  for (const [lng, lat] of ring) {
    if (previous !== null) {
      if (lng - previous > 180) shift -= 360;
      else if (lng - previous < -180) shift += 360;
    }
    result.push([lng + shift, lat]);
    previous = lng;
  }
  return result;
}

/** Regla par-impar: cuenta cuántos bordes cruza un rayo horizontal desde el punto. */
function insideRings(rings: readonly Ring[], lng: number, lat: number): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i] as readonly [number, number];
      const [xj, yj] = ring[j] as readonly [number, number];
      if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
  }
  return inside;
}

function prepare(polygon: Polygon): PreparedPolygon {
  const rings = polygon.map(unwrapRing);
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of rings[0] ?? []) {
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  return { rings, minLng, maxLng, minLat, maxLat };
}

function containsPoint(polygon: PreparedPolygon, lng: number, lat: number): boolean {
  if (lat < polygon.minLat || lat > polygon.maxLat) return false;
  // El polígono "desenrollado" puede salirse de [-180, 180]: se prueba el punto desplazado.
  for (const candidate of [lng, lng + 360, lng - 360]) {
    if (candidate < polygon.minLng || candidate > polygon.maxLng) continue;
    if (insideRings(polygon.rings, candidate, lat)) return true;
  }
  return false;
}

/** Distancia angular en grados entre dos direcciones unitarias. */
function angleDeg(a: Vec3, b: Vec3): number {
  const cos = Math.min(1, Math.max(-1, a.x * b.x + a.y * b.y + a.z * b.z));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Radio (en grados, unos 33 km) en el que un país sin silueta gana a su vecino. */
const SMALL_COUNTRY_PRIORITY_DEG = 0.3;

export interface MarkerPoint {
  readonly lat: number;
  readonly lng: number;
}

/**
 * Responde "¿qué país hay en esta latitud/longitud?". Los países demasiado
 * pequeños para tener silueta en el mapa (Mónaco, Tuvalu…) se encuentran por
 * cercanía a su marcador.
 */
export class CountryLocator {
  private readonly shapes: { countryIndex: number; polygons: PreparedPolygon[] }[];
  private readonly shapeByCountry = new Map<number, readonly Polygon[]>();
  private readonly shapelessMarkers: { index: number; direction: Vec3 }[];

  constructor(shapes: readonly CountryShapeInput[], markers: readonly MarkerPoint[]) {
    this.shapes = shapes.map((s) => ({
      countryIndex: s.countryIndex,
      polygons: s.polygons.map(prepare),
    }));
    for (const s of shapes) this.shapeByCountry.set(s.countryIndex, s.polygons);
    this.shapelessMarkers = markers
      .map((m, index) => ({ index, direction: latLngToVec3(m.lat, m.lng) }))
      .filter((m) => !this.shapeByCountry.has(m.index));
  }

  /** Índice del país cuya silueta contiene el punto, o -1 si es mar (u otro territorio). */
  countryAt(lat: number, lng: number): number {
    for (const shape of this.shapes) {
      if (shape.polygons.some((p) => containsPoint(p, lng, lat))) return shape.countryIndex;
    }
    return -1;
  }

  /**
   * Como `countryAt`, pero contando con los países pequeños sin silueta. Muy cerca
   * de su punto ganan aunque caigan dentro del contorno simplificado de un vecino
   * (Singapur dentro de Malasia, el Vaticano dentro de Italia); en el mar se
   * eligen hasta `maxDistanceDeg` de distancia.
   */
  pick(lat: number, lng: number, maxDistanceDeg = 2.5): number {
    const nearest = this.nearestShapeless(lat, lng, maxDistanceDeg);
    if (nearest.index >= 0 && nearest.angle <= SMALL_COUNTRY_PRIORITY_DEG) return nearest.index;
    const hit = this.countryAt(lat, lng);
    return hit >= 0 ? hit : nearest.index;
  }

  private nearestShapeless(
    lat: number,
    lng: number,
    maxDistanceDeg: number,
  ): { index: number; angle: number } {
    const point = latLngToVec3(lat, lng);
    let index = -1;
    let angle = maxDistanceDeg;
    for (const marker of this.shapelessMarkers) {
      const candidate = angleDeg(point, marker.direction);
      if (candidate <= angle) {
        index = marker.index;
        angle = candidate;
      }
    }
    return { index, angle };
  }

  /** Polígonos originales del país (vacío si no tiene silueta). */
  polygonsOf(countryIndex: number): readonly Polygon[] {
    return this.shapeByCountry.get(countryIndex) ?? [];
  }
}

/**
 * Convierte los bordes exteriores de un país en una polilínea sobre la esfera.
 * Los tramos largos se subdividen siguiendo el gran círculo para que la línea
 * no se hunda bajo la superficie (por ejemplo, la frontera recta entre EE. UU. y Canadá).
 */
export function outlineSegments(polygons: readonly Polygon[], maxStepDeg = 1): Vec3[][] {
  return polygons.map((polygon) => {
    const ring = polygon[0] ?? [];
    const points: Vec3[] = [];
    for (let i = 0; i < ring.length; i++) {
      const [lng, lat] = ring[i] as readonly [number, number];
      const current = latLngToVec3(lat, lng);
      const previous = points[points.length - 1];
      if (previous) {
        const steps = Math.ceil(angleDeg(previous, current) / maxStepDeg);
        for (let s = 1; s < steps; s++) points.push(slerp(previous, current, s / steps));
      }
      points.push(current);
    }
    return points;
  });
}
