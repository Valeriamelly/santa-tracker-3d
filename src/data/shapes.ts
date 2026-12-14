/**
 * Siluetas de los países a partir de world-atlas (Natural Earth 1:110m), enlazadas
 * con nuestra lista por el código ISO numérico. Es el mismo mapa que dibuja el globo.
 */
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { Feature, Geometry } from 'geojson';
import worldTopology from 'world-atlas/countries-110m.json';
import type { Country } from '../domain/types';
import type { CountryShapeInput, Polygon } from '../domain/countryShapes';

function polygonsOf(geometry: Geometry | null): Polygon[] {
  if (geometry?.type === 'Polygon') return [geometry.coordinates as unknown as Polygon];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates as unknown as Polygon[];
  return [];
}

export function countryShapes(countries: readonly Country[]): CountryShapeInput[] {
  const topology = worldTopology as unknown as Topology<{ countries: GeometryCollection }>;
  const collection = feature(topology, topology.objects.countries);
  const features: Feature[] = 'features' in collection ? collection.features : [collection];
  const featureById = new Map(features.map((f) => [String(f.id), f]));

  return countries.flatMap((country, countryIndex) => {
    const shape = country.isoNumeric ? featureById.get(country.isoNumeric) : undefined;
    const polygons = polygonsOf(shape?.geometry ?? null);
    return polygons.length > 0 ? [{ countryIndex, polygons }] : [];
  });
}
