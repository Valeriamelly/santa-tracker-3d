import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { latLngToVec3 } from '../domain/geo';
import { createLandTexture } from './landTexture';

export const GLOBE_RADIUS = 1;

/** Halo azulado alrededor del planeta (efecto Fresnel). */
function createAtmosphere(): Mesh {
  const material = new ShaderMaterial({
    transparent: true,
    side: BackSide,
    blending: AdditiveBlending,
    depthWrite: false,
    uniforms: { glowColor: { value: new Color('#7cc4ff') } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 glowColor;
      varying vec3 vNormal;
      void main() {
        float intensity = pow(0.75 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.0);
        gl_FragColor = vec4(glowColor, 1.0) * intensity;
      }
    `,
  });
  return new Mesh(new SphereGeometry(GLOBE_RADIUS * 1.18, 64, 64), material);
}

/** Bastón de caramelo que marca el Polo Norte, la "base" de Santa. */
function createNorthPoleMarker(): Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 64, 256);
    ctx.fillStyle = '#d62828';
    for (let i = -2; i < 12; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * 32);
      ctx.lineTo(64, i * 32 - 24);
      ctx.lineTo(64, i * 32 - 8);
      ctx.lineTo(0, i * 32 + 16);
      ctx.fill();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const pole = new Mesh(
    new CylinderGeometry(0.012, 0.012, 0.16, 16),
    new MeshStandardMaterial({ map: texture, roughness: 0.4 }),
  );
  pole.position.set(0, GLOBE_RADIUS + 0.08, 0);
  return pole;
}

/**
 * Línea de medianoche solar: el meridiano opuesto al Sol. Los países que la
 * cruzan están llegando a la medianoche, así que Santa vuela cerca de ella.
 */
export class MidnightLine {
  readonly object: Line;

  constructor() {
    const points: number[] = [];
    for (let lat = -88; lat <= 88; lat += 2) {
      const p = latLngToVec3(lat, 0, GLOBE_RADIUS * 1.003);
      points.push(p.x, p.y, p.z);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    this.object = new Line(
      geometry,
      new LineBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.55 }),
    );
  }

  /** Coloca la línea en la longitud indicada (grados). */
  setLongitude(lng: number): void {
    this.object.rotation.y = (lng * Math.PI) / 180;
  }
}

export interface Globe {
  readonly group: Group;
  readonly midnightLine: MidnightLine;
}

export function createGlobe(maxTextureSize: number): Globe {
  const group = new Group();
  const texture = createLandTexture(Math.min(4096, maxTextureSize));

  const earth = new Mesh(
    new SphereGeometry(GLOBE_RADIUS, 128, 128),
    new MeshStandardMaterial({ map: texture, roughness: 0.85, metalness: 0.05 }),
  );
  group.add(earth, createAtmosphere(), createNorthPoleMarker());

  const midnightLine = new MidnightLine();
  group.add(midnightLine.object);

  return { group, midnightLine };
}

/** Dirección (unitaria) hacia el Sol en un instante: punto subsolar aproximado. */
export function sunDirection(instantUtc: number): Vector3 {
  const date = new Date(instantUtc);
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1);
  const dayOfYear = (instantUtc - startOfYear) / 86_400_000;
  const declination = -23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10));
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60;
  const subsolarLng = (12 - utcHours) * 15;
  const v = latLngToVec3(declination, subsolarLng);
  return new Vector3(v.x, v.y, v.z);
}

/** Longitud (grados) donde es medianoche solar en un instante. */
export function solarMidnightLongitude(instantUtc: number): number {
  const date = new Date(instantUtc);
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60;
  const subsolarLng = (12 - utcHours) * 15;
  return subsolarLng + 180;
}
