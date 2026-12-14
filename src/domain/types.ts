/**
 * Tipos del dominio. Esta capa no conoce Three.js ni el DOM: solo describe
 * países, canciones y la ruta de Santa, para poder probarla de forma aislada.
 */

export const CONTINENTS = [
  'oceania',
  'asia',
  'europe',
  'africa',
  'north-america',
  'south-america',
] as const;

export type Continent = (typeof CONTINENTS)[number];

export const CONTINENT_LABELS: Record<Continent, string> = {
  oceania: 'Oceanía',
  asia: 'Asia',
  europe: 'Europa',
  africa: 'África',
  'north-america': 'América del Norte y Central',
  'south-america': 'América del Sur',
};

export interface Country {
  /** Código ISO 3166-1 alfa-2, por ejemplo "PE". */
  readonly code: string;
  /** Nombre común en español. */
  readonly name: string;
  readonly flag: string;
  readonly lat: number;
  readonly lng: number;
  readonly continent: Continent;
  /** Zona horaria IANA representativa del país, por ejemplo "America/Lima". */
  readonly timeZone: string;
  /** Código ISO 3166-1 numérico ("604" para Perú): enlaza el país con su silueta. */
  readonly isoNumeric?: string;
  /** Superficie en km²; decide qué nombres se ven primero en el globo. */
  readonly areaKm2?: number;
}

export interface Song {
  /** Posición de la canción dentro del Top 200 diario de Spotify del país. */
  readonly chartPosition: number;
  readonly title: string;
  readonly artist: string;
  /** ID de la pista en Spotify (viene de los enlaces de kworb). */
  readonly trackId?: string;
}

export interface CountryChart {
  /** Fecha del chart en formato YYYY-MM-DD. */
  readonly chartDate: string;
  /** Las canciones navideñas mejor posicionadas en el Top 200 del país. */
  readonly songs: readonly Song[];
  /** Las 5 canciones más escuchadas del país, sean o no navideñas. */
  readonly top?: readonly Song[];
}

export interface ChartDataset {
  readonly source: { readonly name: string; readonly url: string; readonly note: string };
  readonly collectedAt: string;
  /** Charts por código de país, más la clave especial "GLOBAL". */
  readonly countries: Readonly<Record<string, CountryChart>>;
}

/** Comida típica de Navidad de un país y un dato curioso sobre ella. */
export interface ChristmasFood {
  readonly dish: string;
  readonly fact: string;
}

/** Una parada de Santa: un país y los instantes (ms UTC) relevantes. */
export interface Stop {
  readonly country: Country;
  /** Instante en que el país llega a la medianoche del 25 de diciembre. */
  readonly midnightUtc: number;
  /** Instante en que Santa deja el regalo (dentro de la hora siguiente a la medianoche). */
  readonly deliveryUtc: number;
}
