/**
 * Utilidades de zona horaria basadas solo en la API estándar Intl, sin librerías.
 */

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

/** Desfase de la zona respecto a UTC, en minutos, en un instante dado (incluye horario de verano). */
export function utcOffsetMinutes(timeZone: string, instantUtc: number): number {
  const parts = formatterFor(timeZone).formatToParts(new Date(instantUtc));
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asIfUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  const wholeSeconds = Math.floor(instantUtc / 1000) * 1000;
  return Math.round((asIfUtc - wholeSeconds) / 60_000);
}

/**
 * Convierte una hora local ("pared") de una zona a un instante UTC en ms.
 * Se hace en dos pasadas para acertar aunque el desfase cambie cerca de esa hora.
 */
/** Año, mes (0-11) y día locales de un instante en una zona horaria. */
export function zonedDateParts(
  instantUtc: number,
  timeZone: string,
): { year: number; month: number; day: number } {
  const local = new Date(instantUtc + utcOffsetMinutes(timeZone, instantUtc) * 60_000);
  return { year: local.getUTCFullYear(), month: local.getUTCMonth(), day: local.getUTCDate() };
}

export function zonedTimeToUtc(
  timeZone: string,
  year: number,
  monthIndex: number,
  day: number,
  hour = 0,
  minute = 0,
): number {
  const wallClockAsUtc = Date.UTC(year, monthIndex, day, hour, minute);
  const firstGuess = wallClockAsUtc - utcOffsetMinutes(timeZone, wallClockAsUtc) * 60_000;
  return wallClockAsUtc - utcOffsetMinutes(timeZone, firstGuess) * 60_000;
}

/** True si el entorno reconoce la zona horaria IANA. */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    formatterFor(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** Formatea un instante en la zona indicada, por ejemplo "24 dic, 00:00". */
export function formatInZone(instantUtc: number, timeZone: string, locale = 'es'): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(instantUtc));
}
