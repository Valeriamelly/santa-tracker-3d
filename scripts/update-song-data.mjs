// Descarga el Top 200 diario de Spotify de cada país desde kworb.net, se
// queda con las canciones navideñas mejor posicionadas y regenera
// src/data/christmas-charts.json (vía merge-song-data.mjs).
//
// Uso: node scripts/update-song-data.mjs
// Lo ejecuta cada día el workflow de despliegue (ver .github/workflows/deploy.yml).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isChristmasSong, normalizeTitle, parseKworbChart } from './lib/kworb.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CURRENT = `${ROOT}src/data/christmas-charts.json`;
const RAW = `${ROOT}data/raw/kworb-daily.json`;
const MAX_SONGS = 5;
const DELAY_MS = 400;
/** Si fallan más países que esto, no se toca nada (mejor datos de ayer que datos rotos). */
const MIN_COUNTRIES_OK = 40;

const current = JSON.parse(readFileSync(CURRENT, 'utf8'));
const codes = [
  ...new Set([...Object.keys(current.countries).map((c) => c.toLowerCase()), 'global']),
];
// Títulos ya clasificados como navideños en ediciones anteriores.
const known = new Set(
  Object.values(current.countries).flatMap((chart) =>
    chart.songs.map((s) => normalizeTitle(s.title)),
  ),
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const countries = {};
let ok = 0;

for (const code of codes) {
  const url = `https://kworb.net/spotify/country/${code}_daily.html`;
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'santa-tracker-3d (https://github.com/Valeriamelly/santa-tracker-3d)',
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { chartDate, rows } = parseKworbChart(await response.text());
    if (!chartDate || rows.length < 50) throw new Error(`página inesperada (${rows.length} filas)`);
    countries[code] = {
      chartDate,
      songs: rows.filter((r) => isChristmasSong(r.title, known)).slice(0, MAX_SONGS),
      // Lo más escuchado del país, sea o no navideño.
      top: rows.slice(0, MAX_SONGS),
    };
    ok++;
  } catch (error) {
    // Si falla un país, se conservan sus datos anteriores (el merge descarta
    // los que tengan más de 30 días).
    const previous = current.countries[code.toUpperCase()];
    console.warn(
      `${code}: ${error.message ?? error}${previous ? ' (se conservan los datos anteriores)' : ''}`,
    );
    countries[code] = previous
      ? {
          chartDate: previous.chartDate.replaceAll('-', '/'),
          songs: previous.songs.map(({ chartPosition, ...song }) => ({
            pos: chartPosition,
            ...song,
          })),
        }
      : { error: String(error.message ?? error) };
  }
  await sleep(DELAY_MS);
}

console.log(`Leídos ${ok} de ${codes.length} charts.`);
if (ok < MIN_COUNTRIES_OK) {
  console.error(`Demasiados errores (mínimo ${MIN_COUNTRIES_OK}): no se actualizan los datos.`);
  process.exit(1);
}

mkdirSync(`${ROOT}data/raw`, { recursive: true });
writeFileSync(
  RAW,
  JSON.stringify(
    {
      source: 'kworb.net Spotify Daily Charts',
      retrievedAt: new Date().toISOString().slice(0, 10),
      countries,
    },
    null,
    2,
  ) + '\n',
);
execFileSync(process.execPath, [`${ROOT}scripts/merge-song-data.mjs`, RAW], { stdio: 'inherit' });
