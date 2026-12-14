import type { JourneyState } from '../domain/route';
import { easeInOut, latLngToVec3, slerp, type Vec3 } from '../domain/geo';

const NORTH_POLE: Vec3 = { x: 0, y: 1, z: 0 };
const CRUISE_ALTITUDE = 1.09;
const HOP_HEIGHT = 0.05;

const directionOfStop = (stop: JourneyState['next']): Vec3 =>
  stop ? latLngToVec3(stop.country.lat, stop.country.lng) : NORTH_POLE;

/**
 * Dirección (unitaria, desde el centro del planeta) en la que está Santa para
 * un estado del viaje y un avance del tramo dado.
 */
function directionAt(state: JourneyState, legProgress: number, waitingAngle: number): Vec3 {
  switch (state.phase) {
    case 'waiting':
    case 'finished':
      // Da vueltas lentas sobre el Polo Norte mientras espera.
      return latLngToVec3(84, waitingAngle);
    case 'departing':
      return slerp(
        latLngToVec3(84, waitingAngle),
        directionOfStop(state.next),
        easeInOut(legProgress),
      );
    case 'returning':
      return slerp(directionOfStop(state.previous), NORTH_POLE, easeInOut(legProgress));
    case 'delivering':
      return slerp(
        directionOfStop(state.previous),
        directionOfStop(state.next),
        easeInOut(legProgress),
      );
  }
}

export interface SantaPose {
  readonly position: Vec3;
  /** Dirección de avance aproximada (no normalizada). */
  readonly heading: Vec3;
}

/** Posición de Santa sobre el globo y hacia dónde mira. */
export function santaPoseAt(state: JourneyState, waitingAngle: number): SantaPose {
  const p = state.legProgress;
  const altitude = CRUISE_ALTITUDE + HOP_HEIGHT * Math.sin(Math.PI * p);
  const here = directionAt(state, p, waitingAngle);
  const ahead =
    state.phase === 'waiting' || state.phase === 'finished'
      ? directionAt(state, p, waitingAngle + 2)
      : directionAt(state, Math.min(1, p + 0.02), waitingAngle);
  const behind =
    state.phase === 'waiting' || state.phase === 'finished'
      ? here
      : directionAt(state, Math.max(0, p - 0.02), waitingAngle);

  return {
    position: { x: here.x * altitude, y: here.y * altitude, z: here.z * altitude },
    heading: { x: ahead.x - behind.x, y: ahead.y - behind.y, z: ahead.z - behind.z },
  };
}
