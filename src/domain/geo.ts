/**
 * Geometría esférica mínima, sin depender de Three.js, para poder probarla aislada.
 * Convención: eje Y hacia el Polo Norte; longitud 0 mirando hacia +Z.
 */

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const DEG = Math.PI / 180;

export function latLngToVec3(lat: number, lng: number, radius = 1): Vec3 {
  const phi = lat * DEG;
  const lambda = lng * DEG;
  return {
    x: radius * Math.cos(phi) * Math.sin(lambda),
    y: radius * Math.sin(phi),
    z: radius * Math.cos(phi) * Math.cos(lambda),
  };
}

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const scale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const length = (a: Vec3): number => Math.sqrt(dot(a, a));
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / (length(a) || 1));

/** Inversa de latLngToVec3 (para un vector de cualquier longitud). */
export function vec3ToLatLng(v: Vec3): { lat: number; lng: number } {
  const n = normalize(v);
  return {
    lat: Math.asin(Math.max(-1, Math.min(1, n.y))) / DEG,
    lng: Math.atan2(n.x, n.z) / DEG,
  };
}

/**
 * Interpolación esférica entre dos direcciones (gran círculo). Devuelve un vector unitario.
 * Si los puntos son casi opuestos se rodea por el norte para evitar la ambigüedad.
 */
export function slerp(from: Vec3, to: Vec3, t: number): Vec3 {
  const a = normalize(from);
  const b = normalize(to);
  const cosOmega = Math.min(1, Math.max(-1, dot(a, b)));

  if (cosOmega < -0.999) {
    const halfway = normalize(add(add(a, b), { x: 0, y: 1, z: 0 }));
    return t < 0.5 ? slerp(a, halfway, t * 2) : slerp(halfway, b, (t - 0.5) * 2);
  }
  if (cosOmega > 0.9999) return normalize(add(scale(a, 1 - t), scale(b, t)));

  const omega = Math.acos(cosOmega);
  const sinOmega = Math.sin(omega);
  const weightA = Math.sin((1 - t) * omega) / sinOmega;
  const weightB = Math.sin(t * omega) / sinOmega;
  return normalize(add(scale(a, weightA), scale(b, weightB)));
}

/** Suavizado ease-in-out para que el trineo acelere y frene en cada tramo. */
export const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

const EARTH_RADIUS_KM = 6371;

/** Distancia en km por la superficie entre dos direcciones (no hace falta normalizarlas). */
export function surfaceDistanceKm(a: Vec3, b: Vec3): number {
  const cos = Math.min(1, Math.max(-1, dot(normalize(a), normalize(b))));
  return Math.acos(cos) * EARTH_RADIUS_KM;
}
