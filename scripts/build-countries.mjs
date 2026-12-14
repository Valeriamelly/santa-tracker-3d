// Genera src/data/countries.json a partir de dos paquetes de datos abiertos:
//   - world-countries: nombres (también en español), bandera, coordenadas y región.
//   - countries-and-timezones: zonas horarias IANA de cada país.
//
// Se ejecuta a mano (`npm run data:countries`) y su salida se versiona, de modo
// que la app no depende de estos paquetes en tiempo de ejecución.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import worldCountries from 'world-countries';
import ct from 'countries-and-timezones';

const OUTPUT = fileURLToPath(new URL('../src/data/countries.json', import.meta.url));

/**
 * Países con varias zonas horarias cuyo nombre de capital no coincide con
 * ninguna zona IANA. Se elige la zona de la capital o de la ciudad principal.
 * Kiribati usa Kiritimati (UTC+14): es el primer lugar habitado del mundo en
 * llegar a la medianoche, así que el viaje de Santa empieza ahí.
 */
const TIMEZONE_OVERRIDES = {
  AU: 'Australia/Sydney',
  BR: 'America/Sao_Paulo',
  CA: 'America/Toronto',
  CD: 'Africa/Lagos',
  CN: 'Asia/Shanghai',
  EC: 'America/Guayaquil',
  FM: 'Pacific/Guadalcanal',
  KI: 'Pacific/Kiritimati',
  KZ: 'Asia/Almaty',
  MH: 'Pacific/Kwajalein',
  MN: 'Asia/Ulaanbaatar',
  MY: 'Asia/Singapore',
  NZ: 'Pacific/Auckland',
  US: 'America/New_York',
  VN: 'Asia/Ho_Chi_Minh',
};

/**
 * Coordenadas corregidas para que el marcador coincida con la zona horaria
 * elegida (Kiritimati está en el otro extremo de Kiribati respecto a Tarawa).
 */
const COORDINATE_OVERRIDES = {
  KI: [1.87, -157.4],
};

/** Territorios no independientes que se incluyen porque tienen chart propio en Spotify. */
const EXTRA_TERRITORIES = new Set(['HK', 'TW']);

/** Traduce la región/subregión de world-countries a nuestros continentes. */
function continentOf(country) {
  switch (country.region) {
    case 'Africa':
      return 'africa';
    case 'Asia':
      return 'asia';
    case 'Europe':
      return 'europe';
    case 'Oceania':
      return 'oceania';
    case 'Americas':
      return country.subregion === 'South America' ? 'south-america' : 'north-america';
    default:
      return null;
  }
}

function timeZoneOf(country) {
  if (TIMEZONE_OVERRIDES[country.cca2]) return TIMEZONE_OVERRIDES[country.cca2];
  const zones = ct.getCountry(country.cca2)?.timezones ?? [];
  const capital = country.capital?.[0] ?? '';
  const capitalZone = zones.find((z) => z.split('/').pop().replace(/_/g, ' ') === capital);
  return capitalZone ?? zones[0] ?? null;
}

const isIncluded = (c) =>
  (c.independent || c.unMember || EXTRA_TERRITORIES.has(c.cca2)) && continentOf(c) !== null;

const countries = worldCountries
  .filter(isIncluded)
  .map((c) => ({
    code: c.cca2,
    name: c.translations?.spa?.common ?? c.name.common,
    flag: c.flag,
    lat: (COORDINATE_OVERRIDES[c.cca2] ?? c.latlng)[0],
    lng: (COORDINATE_OVERRIDES[c.cca2] ?? c.latlng)[1],
    continent: continentOf(c),
    timeZone: timeZoneOf(c),
    // Enlaza el país con su silueta en world-atlas (que usa el código numérico ISO).
    isoNumeric: c.ccn3,
    // Superficie en km²: decide qué nombres se muestran primero en el globo.
    areaKm2: c.area,
  }))
  .filter((c) => {
    if (!c.timeZone) console.warn(`Sin zona horaria, se omite: ${c.code}`);
    return Boolean(c.timeZone);
  })
  .sort((a, b) => a.code.localeCompare(b.code));

writeFileSync(OUTPUT, JSON.stringify(countries, null, 2) + '\n');
console.log(`Escritos ${countries.length} países en ${OUTPUT}`);
