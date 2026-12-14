import type { ChristmasFood, Country, Song } from './types';

export const COUNTRY_PARAM = 'pais';

/** Código de país pedido en la URL (?pais=PE), si existe entre los países. */
export function countryFromUrl(search: string, codes: ReadonlySet<string>): string | null {
  const value = new URLSearchParams(search).get(COUNTRY_PARAM)?.trim().toUpperCase();
  return value && codes.has(value) ? value : null;
}

/** URL de la página con el país elegido, conservando el resto. */
export function urlForCountry(currentUrl: string, code: string): string {
  const url = new URL(currentUrl);
  url.searchParams.set(COUNTRY_PARAM, code);
  url.hash = '';
  return url.toString();
}

export interface ShareInput {
  readonly country: Country;
  /** Hora local de llegada ya formateada, por ejemplo "25 dic, 00:00". */
  readonly arrival: string;
  readonly topSong: Song | null;
  readonly food: ChristmasFood | null;
  readonly url: string;
}

/** Texto para compartir "Mi Navidad" de un país (WhatsApp, redes, etc.). */
export function shareText({ country, arrival, topSong, food, url }: ShareInput): string {
  const lines = [
    `🎅 Santa llega a ${country.flag} ${country.name} el ${arrival} (hora local).`,
    topSong
      ? `🎶 Su villancico más escuchado: «${topSong.title}» de ${topSong.artist}.`
      : '🎶 Allí todavía no suena ningún villancico en el top de Spotify.',
    food ? `🍽️ En la mesa: ${food.dish}.` : null,
    `Síguelo en 3D: ${url}`,
  ];
  return lines.filter(Boolean).join('\n');
}
