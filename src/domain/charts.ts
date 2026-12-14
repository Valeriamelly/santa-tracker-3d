import type { ChartDataset, CountryChart } from './types';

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
