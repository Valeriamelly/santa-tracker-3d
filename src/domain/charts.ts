import type { ChartDataset, CountryChart, Song } from './types';
import { songKey } from './spotify';

export const GLOBAL_CHART_KEY = 'GLOBAL';

/**
 * Qué top 5 mostrar para un país:
 *  - `local`: el chart del país tiene 5 canciones navideñas.
 *  - `partial`: el chart del país tiene menos de 5; se completa con el global.
 *  - `global`: no hay chart del país (Spotify no publica uno) o no tiene villancicos.
 */
export type ChartResolution =
  | { readonly kind: 'local'; readonly local: CountryChart }
  | { readonly kind: 'partial'; readonly local: CountryChart; readonly global: CountryChart | null }
  | {
      readonly kind: 'global';
      readonly hasLocalChart: boolean;
      readonly global: CountryChart | null;
    };

export const TOP_SIZE = 5;

export function resolveChart(dataset: ChartDataset, countryCode: string): ChartResolution {
  const local = dataset.countries[countryCode];
  const global = dataset.countries[GLOBAL_CHART_KEY] ?? null;

  if (!local || local.songs.length === 0) {
    return { kind: 'global', hasLocalChart: Boolean(local), global };
  }
  if (local.songs.length < TOP_SIZE) {
    return { kind: 'partial', local, global };
  }
  return { kind: 'local', local };
}

/** Una canción del top navideño mundial, combinando los charts de todos los países. */
export interface WorldwideSong {
  readonly title: string;
  readonly artist: string;
  /** Puntos: 5 por cada país donde es el villancico n.º 1, 4 si es el n.º 2, etc. */
  readonly points: number;
  /** En cuántos países entra en el top navideño. */
  readonly countries: number;
  readonly trackId?: string | undefined;
}

/**
 * Top navideño mundial: suma, país por país, los puntos de cada villancico
 * según su puesto en el top 5 local (5 al primero … 1 al quinto). Así pesa
 * igual un país pequeño que uno grande, y no solo el chart global de Spotify.
 */
export function worldwideTop(dataset: ChartDataset, limit = 10): WorldwideSong[] {
  const byKey = new Map<
    string,
    {
      title: string;
      artist: string;
      points: number;
      countries: number;
      trackId?: string | undefined;
    }
  >();
  for (const [code, chart] of Object.entries(dataset.countries)) {
    if (code === GLOBAL_CHART_KEY) continue;
    chart.songs.slice(0, TOP_SIZE).forEach((song, rank) => {
      const key = songKey(song.title);
      const entry = byKey.get(key) ?? {
        title: song.title,
        artist: song.artist,
        points: 0,
        countries: 0,
      };
      entry.points += TOP_SIZE - rank;
      entry.countries += 1;
      entry.trackId ??= song.trackId;
      byKey.set(key, entry);
    });
  }
  return [...byKey.values()]
    .sort(
      (a, b) =>
        b.points - a.points || b.countries - a.countries || a.title.localeCompare(b.title, 'es'),
    )
    .slice(0, limit);
}

/** Cuántos países aportan canciones al top mundial. */
export function countriesWithChristmasCharts(dataset: ChartDataset): number {
  return Object.entries(dataset.countries).filter(
    ([code, chart]) => code !== GLOBAL_CHART_KEY && chart.songs.length > 0,
  ).length;
}

/** Qué suena primero en un país, para el mapa de villancicos. */
export type NumberOne =
  | { readonly kind: 'song'; readonly key: string; readonly song: Song }
  /** Spotify publica chart, pero todavía no entra ningún villancico. */
  | { readonly kind: 'none-yet' }
  /** Spotify no publica chart para ese país. */
  | { readonly kind: 'no-chart' };

export interface SongMapEntry {
  readonly key: string;
  readonly title: string;
  readonly artist: string;
  readonly trackId?: string | undefined;
  /** En cuántos países es el villancico n.º 1. */
  readonly countries: number;
}

export interface SongMap {
  /** Canciones con color propio, de la que es n.º 1 en más países a la que menos. */
  readonly leaders: readonly SongMapEntry[];
  /** Cuántos países tienen como n.º 1 una canción que no está entre las líderes. */
  readonly othersCount: number;
  readonly noneYetCount: number;
  readonly byCountry: Readonly<Record<string, NumberOne>>;
}

/**
 * Mapa de villancicos: la canción navideña n.º 1 de cada país. Las que lideran
 * en más países reciben un color propio; el resto se agrupa como "otras".
 */
export function songMap(
  dataset: ChartDataset,
  countryCodes: readonly string[],
  maxLeaders = 6,
): SongMap {
  const byCountry: Record<string, NumberOne> = {};
  const counts = new Map<string, SongMapEntry>();
  let noneYetCount = 0;
  for (const code of countryCodes) {
    const chart = dataset.countries[code];
    const first = chart?.songs[0];
    if (!chart) {
      byCountry[code] = { kind: 'no-chart' };
    } else if (!first) {
      byCountry[code] = { kind: 'none-yet' };
      noneYetCount++;
    } else {
      const key = songKey(first.title);
      byCountry[code] = { kind: 'song', key, song: first };
      const entry = counts.get(key);
      counts.set(key, {
        key,
        title: entry?.title ?? first.title,
        artist: entry?.artist ?? first.artist,
        trackId: entry?.trackId ?? first.trackId,
        countries: (entry?.countries ?? 0) + 1,
      });
    }
  }
  const ranked = [...counts.values()].sort(
    (a, b) => b.countries - a.countries || a.title.localeCompare(b.title, 'es'),
  );
  // Solo se destaca una canción si es n.º 1 en al menos dos países.
  const leaders = ranked.filter((e) => e.countries >= 2).slice(0, maxLeaders);
  const leaderKeys = new Set(leaders.map((e) => e.key));
  const othersCount = ranked
    .filter((e) => !leaderKeys.has(e.key))
    .reduce((n, e) => n + e.countries, 0);
  return { leaders, othersCount, noneYetCount, byCountry };
}
