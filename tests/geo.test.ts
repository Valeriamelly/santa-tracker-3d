import { describe, expect, it } from 'vitest';
import { latLngToVec3, slerp } from '../src/domain/geo';

describe('geo', () => {
  it('pone el Polo Norte en +Y y el meridiano 0 en +Z', () => {
    const pole = latLngToVec3(90, 0);
    expect(pole.y).toBeCloseTo(1);
    const origin = latLngToVec3(0, 0);
    expect(origin.z).toBeCloseTo(1);
  });

  it('slerp devuelve los extremos y vectores unitarios', () => {
    const a = latLngToVec3(0, 0);
    const b = latLngToVec3(0, 90);
    expect(slerp(a, b, 0).z).toBeCloseTo(1);
    expect(slerp(a, b, 1).x).toBeCloseTo(1);
    const mid = slerp(a, b, 0.5);
    expect(Math.hypot(mid.x, mid.y, mid.z)).toBeCloseTo(1);
  });

  it('rodea por el norte entre puntos opuestos', () => {
    const mid = slerp(latLngToVec3(0, 0), latLngToVec3(0, 180), 0.5);
    expect(mid.y).toBeGreaterThan(0.9);
  });
});
