import { describe, expect, it } from 'vitest';
import { isValidTimeZone, utcOffsetMinutes, zonedTimeToUtc } from '../src/domain/timezone';
import { countries } from '../src/data';

describe('timezone', () => {
  it('calcula el desfase de Lima (UTC-5, sin horario de verano)', () => {
    expect(utcOffsetMinutes('America/Lima', Date.UTC(2026, 11, 25))).toBe(-300);
  });

  it('respeta el horario de verano del hemisferio sur', () => {
    // Sídney está en UTC+11 en diciembre.
    expect(utcOffsetMinutes('Australia/Sydney', Date.UTC(2026, 11, 25))).toBe(660);
  });

  it('convierte la medianoche local a UTC', () => {
    expect(zonedTimeToUtc('America/Lima', 2026, 11, 25)).toBe(Date.UTC(2026, 11, 25, 5));
    expect(zonedTimeToUtc('Pacific/Kiritimati', 2026, 11, 25)).toBe(Date.UTC(2026, 11, 24, 10));
    expect(zonedTimeToUtc('Asia/Kolkata', 2026, 11, 25)).toBe(Date.UTC(2026, 11, 24, 18, 30));
  });

  it('todas las zonas del dataset de países son válidas', () => {
    const invalid = countries.filter((c) => !isValidTimeZone(c.timeZone)).map((c) => c.code);
    expect(invalid).toEqual([]);
  });
});
