import { zonedDateParts } from './timezone';

/**
 * Un país por cada día de Adviento, del 1 al 24 de diciembre. Se alternan
 * continentes y el último día queda para Perú.
 */
export const ADVENT_COUNTRIES = [
  'FI',
  'MX',
  'JP',
  'DE',
  'PH',
  'AR',
  'IS',
  'AU',
  'PL',
  'CO',
  'GB',
  'VE',
  'IT',
  'BR',
  'SE',
  'CL',
  'FR',
  'NZ',
  'ES',
  'ZA',
  'US',
  'NO',
  'CA',
  'PE',
] as const;

/**
 * Cuántas puertas del calendario se pueden abrir en el instante dado, según la
 * fecha local del visitante: en diciembre, una por día (hasta 24); del 25 de
 * diciembre al 6 de enero, todas; el resto del año, ninguna.
 */
export function openAdventDoors(nowUtc: number, timeZone: string): number {
  const { month, day } = zonedDateParts(nowUtc, timeZone);
  if (month === 11) return Math.min(day, ADVENT_COUNTRIES.length);
  if (month === 0 && day <= 6) return ADVENT_COUNTRIES.length;
  return 0;
}
