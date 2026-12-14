import { POLE_FLIGHT_MS, type ZoneHub } from '../domain/route';
import { easeInOut, latLngToVec3, normalize, slerp, type Vec3 } from '../domain/geo';

const POLE_LAT = 84;
const POLE_ALTITUDE = 1.09;
const HOVER_ALTITUDE = 1.045;
const CRUISE_ALTITUDE = 1.08;
/** Radio (en grados) del círculo que Santa traza sobre cada zona mientras reparte. */
const HOVER_RADIUS_DEG = 1.6;
/** Velocidades de giro, en grados por segundo de tiempo real. */
const POLE_SPIN_DEG_PER_SEC = 8;
const HOVER_SPIN_DEG_PER_SEC = 32;

const DEG = Math.PI / 180;
const NORTH_POLE: Vec3 = { x: 0, y: 1, z: 0 };

export type FlightMode = 'waiting' | 'departing' | 'hovering' | 'flying' | 'returning' | 'finished';

export interface SantaPose {
  readonly position: Vec3;
  /** Dirección de avance aproximada (no normalizada). */
  readonly heading: Vec3;
}

export interface SantaFlight extends SantaPose {
  readonly mode: FlightMode;
  /** Zona que Santa sobrevuela o hacia la que vuela (-1 en el Polo Norte). */
  readonly hubIndex: number;
  /**
   * Punto alrededor del que gira la cámara cuando Santa da vueltas (sobre una
   * zona o sobre el Polo); null cuando va de viaje y la cámara lo persigue.
   */
  readonly orbitCenter: Vec3 | null;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const scaled = (v: Vec3, s: number): Vec3 => ({ x: v.x * s, y: v.y * s, z: v.z * s });

/** Punto de un pequeño círculo alrededor de `center` (dirección unitaria). */
function circleAround(center: Vec3, radiusDeg: number, angleDeg: number): Vec3 {
  const east = normalize({ x: center.z, y: 0, z: -center.x });
  const north = {
    x: center.y * east.z - center.z * east.y,
    y: center.z * east.x - center.x * east.z,
    z: center.x * east.y - center.y * east.x,
  };
  const r = radiusDeg * DEG;
  const a = angleDeg * DEG;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return normalize({
    x: center.x * c + (east.x * Math.cos(a) + north.x * Math.sin(a)) * s,
    y: center.y * c + (east.y * Math.cos(a) + north.y * Math.sin(a)) * s,
    z: center.z * c + (east.z * Math.cos(a) + north.z * Math.sin(a)) * s,
  });
}

const hubCenter = (hub: ZoneHub): Vec3 => latLngToVec3(hub.lat, hub.lng);
const hoverPoint = (hub: ZoneHub, spin: number): Vec3 =>
  circleAround(hubCenter(hub), HOVER_RADIUS_DEG, spin);
const polePoint = (realSec: number): Vec3 =>
  latLngToVec3(POLE_LAT, realSec * POLE_SPIN_DEG_PER_SEC);

interface Sample {
  readonly mode: FlightMode;
  readonly hubIndex: number;
  readonly direction: Vec3;
  readonly altitude: number;
  /** Duración del tramo actual, para elegir el paso con que se calcula el rumbo. */
  readonly legMs: number;
}

/** Último índice de zona cuya medianoche ya llegó (búsqueda binaria). */
function currentHub(hubs: readonly ZoneHub[], t: number): number {
  let low = 0;
  let high = hubs.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if ((hubs[mid] as ZoneHub).midnightUtc <= t) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

function sample(hubs: readonly ZoneHub[], t: number, realSec: number): Sample {
  const spin = realSec * HOVER_SPIN_DEG_PER_SEC;
  const first = hubs[0];
  const last = hubs[hubs.length - 1];
  if (!first || !last) {
    return {
      mode: 'waiting',
      hubIndex: -1,
      direction: polePoint(realSec),
      altitude: POLE_ALTITUDE,
      legMs: POLE_FLIGHT_MS,
    };
  }

  const departure = first.midnightUtc - POLE_FLIGHT_MS;
  const homecoming = last.leaveUtc + POLE_FLIGHT_MS;
  const flight = (
    from: Vec3,
    to: Vec3,
    fromAlt: number,
    toAlt: number,
    p: number,
  ): Pick<Sample, 'direction' | 'altitude'> => {
    const e = easeInOut(Math.min(1, Math.max(0, p)));
    return {
      direction: slerp(from, to, e),
      altitude: mix(fromAlt, toAlt, e) + (CRUISE_ALTITUDE - HOVER_ALTITUDE) * Math.sin(Math.PI * e),
    };
  };

  if (t < departure) {
    return {
      mode: 'waiting',
      hubIndex: -1,
      direction: polePoint(realSec),
      altitude: POLE_ALTITUDE,
      legMs: POLE_FLIGHT_MS,
    };
  }
  if (t >= homecoming) {
    return {
      mode: 'finished',
      hubIndex: -1,
      direction: polePoint(realSec),
      altitude: POLE_ALTITUDE,
      legMs: POLE_FLIGHT_MS,
    };
  }
  if (t < first.midnightUtc) {
    return {
      mode: 'departing',
      hubIndex: 0,
      legMs: POLE_FLIGHT_MS,
      ...flight(
        polePoint(realSec),
        hoverPoint(first, spin),
        POLE_ALTITUDE,
        HOVER_ALTITUDE,
        (t - departure) / POLE_FLIGHT_MS,
      ),
    };
  }

  const i = currentHub(hubs, t);
  const hub = hubs[i] as ZoneHub;
  const next = hubs[i + 1];
  if (t < hub.leaveUtc) {
    return {
      mode: 'hovering',
      hubIndex: i,
      direction: hoverPoint(hub, spin),
      altitude: HOVER_ALTITUDE,
      legMs: hub.leaveUtc - hub.midnightUtc,
    };
  }
  if (next) {
    const legMs = next.midnightUtc - hub.leaveUtc;
    return {
      mode: 'flying',
      hubIndex: i + 1,
      legMs,
      ...flight(
        hoverPoint(hub, spin),
        hoverPoint(next, spin),
        HOVER_ALTITUDE,
        HOVER_ALTITUDE,
        (t - hub.leaveUtc) / legMs,
      ),
    };
  }
  return {
    mode: 'returning',
    hubIndex: -1,
    legMs: POLE_FLIGHT_MS,
    ...flight(
      hoverPoint(hub, spin),
      polePoint(realSec),
      HOVER_ALTITUDE,
      POLE_ALTITUDE,
      (t - hub.leaveUtc) / POLE_FLIGHT_MS,
    ),
  };
}

const position = (s: Sample): Vec3 => scaled(s.direction, s.altitude);

/**
 * Dónde está Santa en el instante `t` (ms UTC del viaje) y hacia dónde mira.
 * `realSec` es tiempo real: hace que el trineo siga dando vueltas aunque la
 * simulación esté en pausa.
 */
export function santaFlightAt(hubs: readonly ZoneHub[], t: number, realSec: number): SantaFlight {
  const here = sample(hubs, t, realSec);
  // El rumbo combina el avance en el tiempo del viaje y el giro en tiempo real.
  const dt = Math.max(1, here.legMs * 0.01);
  const dReal = 0.05;
  const ahead = position(sample(hubs, t + dt, realSec + dReal));
  const behind = position(sample(hubs, t - dt, realSec - dReal));
  const hub = hubs[here.hubIndex];

  let orbitCenter: Vec3 | null = null;
  if (here.mode === 'hovering' && hub) orbitCenter = scaled(hubCenter(hub), HOVER_ALTITUDE);
  if (here.mode === 'waiting' || here.mode === 'finished') {
    orbitCenter = scaled(NORTH_POLE, POLE_ALTITUDE * Math.cos((90 - POLE_LAT) * DEG));
  }

  return {
    mode: here.mode,
    hubIndex: here.hubIndex,
    position: position(here),
    heading: { x: ahead.x - behind.x, y: ahead.y - behind.y, z: ahead.z - behind.z },
    orbitCenter,
  };
}
