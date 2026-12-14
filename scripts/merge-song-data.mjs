// Une los archivos crudos de charts navideños (uno o varios JSON con la forma
// { source, retrievedAt, countries: { <code>: { chartDate, songs[] } } })
// en src/data/christmas-charts.json, que es lo que consume la app.
//
// Uso: node scripts/merge-song-data.mjs data/raw/archivo1.json [archivo2.json ...]
//
// Reglas:
//   - Se guardan como máximo 5 canciones por país, ordenadas por posición en el chart.
//   - Se descartan charts con más de MAX_CHART_AGE_DAYS de antigüedad (kworb mantiene
//     páginas de países cuyo chart ya no se actualiza, por ejemplo Rusia desde 2022).
//   - Los países con error de descarga se omiten; la app usará el top global.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUTPUT = fileURLToPath(new URL('../src/data/christmas-charts.json', import.meta.url));
const MAX_SONGS = 5;
const MAX_CHART_AGE_DAYS = 30;

const inputs = process.argv.slice(2);
if (inputs.length === 0) {
  console.error('Uso: node scripts/merge-song-data.mjs <archivo.json> [...]');
  process.exit(1);
}

const parseChartDate = (value) =>
  value ? new Date(value.replaceAll('/', '-') + 'T00:00:00Z') : null;

const merged = {};
const skipped = [];
let newestChart = null;

for (const file of inputs) {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  for (const [code, entry] of Object.entries(raw.countries)) {
    const date = parseChartDate(entry.chartDate);
    if (entry.error || !date) {
      skipped.push(`${code}: ${entry.error ?? 'sin fecha'}`);
      continue;
    }
    if (!newestChart || date > newestChart) newestChart = date;
    merged[code] = { date, entry };
  }
}

const toSongs = (rows) =>
  [...rows]
    .sort((a, b) => a.pos - b.pos)
    .slice(0, MAX_SONGS)
    .map(({ pos, title, artist, trackId }) =>
      trackId
        ? { chartPosition: pos, title, artist, trackId }
        : { chartPosition: pos, title, artist },
    );

const countries = {};
for (const [code, { date, entry }] of Object.entries(merged)) {
  const ageDays = (newestChart - date) / 86_400_000;
  if (ageDays > MAX_CHART_AGE_DAYS) {
    skipped.push(`${code}: chart antiguo (${entry.chartDate})`);
    continue;
  }
  countries[code.toUpperCase()] = {
    chartDate: date.toISOString().slice(0, 10),
    songs: toSongs(entry.songs),
    ...(entry.top?.length ? { top: toSongs(entry.top) } : {}),
  };
}

const output = {
  source: {
    name: 'Spotify Daily Top 200 por país, vía kworb.net',
    url: 'https://kworb.net/spotify/',
    note:
      'Canciones navideñas mejor posicionadas dentro del Top 200 diario de cada país. ' +
      'Se actualiza cada día de noviembre a enero.',
  },
  collectedAt: new Date().toISOString().slice(0, 10),
  countries: Object.fromEntries(Object.entries(countries).sort(([a], [b]) => a.localeCompare(b))),
};

writeFileSync(OUTPUT, JSON.stringify(output, null, 2) + '\n');
console.log(`Escritos ${Object.keys(countries).length} charts en ${OUTPUT}`);
if (skipped.length) console.log(`Omitidos:\n  ${skipped.join('\n  ')}`);
