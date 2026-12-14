import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, Geometry, Position } from 'geojson';
import worldTopology from 'world-atlas/countries-110m.json';

/**
 * Dibuja el mapa del mundo (proyección equirectangular) en un canvas que luego
 * se usa como textura del globo. Así no hace falta descargar imágenes externas.
 */

const COLORS = {
  oceanTop: '#0b2a4a',
  oceanBottom: '#06182d',
  land: '#e8f1f5',
  landShade: '#c9dbe4',
  border: 'rgba(36, 76, 104, 0.55)',
  graticule: 'rgba(255, 255, 255, 0.06)',
};

type Ring = Position[];

/**
 * Hace continuas las longitudes de un anillo que cruza el antimeridiano
 * (por ejemplo, Rusia o Fiyi) para que no aparezcan franjas de lado a lado.
 */
function unwrapRing(ring: Ring): Ring {
  const result: Ring = [];
  let shift = 0;
  let previousLng: number | null = null;
  for (const [lng = 0, lat = 0] of ring) {
    if (previousLng !== null) {
      const delta = lng - previousLng;
      if (delta > 180) shift -= 360;
      else if (delta < -180) shift += 360;
    }
    result.push([lng + shift, lat]);
    previousLng = lng;
  }
  return result;
}

function polygonsOf(geometry: Geometry | null): Ring[][] {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

export function createLandTexture(width = 4096): CanvasTexture {
  const height = width / 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible');

  const x = (lng: number): number => ((lng + 180) / 360) * width;
  const y = (lat: number): number => ((90 - lat) / 180) * height;

  const ocean = ctx.createLinearGradient(0, 0, 0, height);
  ocean.addColorStop(0, COLORS.oceanTop);
  ocean.addColorStop(0.5, COLORS.oceanBottom);
  ocean.addColorStop(1, COLORS.oceanTop);
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = COLORS.graticule;
  ctx.lineWidth = 1;
  for (let lng = -180; lng <= 180; lng += 15) {
    ctx.beginPath();
    ctx.moveTo(x(lng), 0);
    ctx.lineTo(x(lng), height);
    ctx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    ctx.beginPath();
    ctx.moveTo(0, y(lat));
    ctx.lineTo(width, y(lat));
    ctx.stroke();
  }

  const topology = worldTopology as unknown as Topology<{ countries: GeometryCollection }>;
  const collection = feature(topology, topology.objects.countries);
  const features: Feature[] =
    'features' in collection ? (collection.features as Feature[]) : [collection as Feature];

  const traceRing = (ring: Ring, offset: number): void => {
    ring.forEach(([lng = 0, lat = 0], i) => {
      const px = x(lng + offset);
      const py = y(lat);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
  };

  ctx.lineWidth = Math.max(1, width / 2048);
  ctx.lineJoin = 'round';
  for (const f of features) {
    for (const polygon of polygonsOf(f.geometry)) {
      // La Antártida rodea el polo: se dibuja tal cual, sin "desenrollar".
      const touchesPole = polygon.some((ring) => ring.some(([, lat = 0]) => lat < -85));
      const rings = touchesPole ? polygon : polygon.map(unwrapRing);
      // Se dibuja tres veces desplazado 360° para cubrir lo que cruza el borde del mapa.
      for (const offset of touchesPole ? [0] : [-360, 0, 360]) {
        ctx.beginPath();
        rings.forEach((ring) => traceRing(ring, offset));
        const shade = ctx.createLinearGradient(0, 0, 0, height);
        shade.addColorStop(0, COLORS.land);
        shade.addColorStop(0.5, COLORS.landShade);
        shade.addColorStop(1, COLORS.land);
        ctx.fillStyle = shade;
        ctx.fill('evenodd');
        ctx.strokeStyle = COLORS.border;
        ctx.stroke();
      }
    }
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  // SphereGeometry empieza su coordenada U en la longitud -90°; el mapa, en -180°.
  texture.offset.x = 0.25;
  texture.anisotropy = 8;
  return texture;
}
