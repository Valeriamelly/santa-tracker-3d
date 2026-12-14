/**
 * Punto único de acceso a los datos estáticos. El resto de la app depende de
 * estas funciones y no de la forma de los archivos JSON.
 */
import type { ChartDataset, ChristmasFood, Country } from '../domain/types';
import countriesJson from './countries.json';
import chartsJson from './christmas-charts.json';
import foodJson from './christmas-food.json';
import spotifyJson from './spotify-tracks.json';

export const countries: readonly Country[] = countriesJson as Country[];
export const charts: ChartDataset = chartsJson as ChartDataset;

/** Comida navideña por código de país (solo países con una tradición clara). */
export const christmasFood: Readonly<Record<string, ChristmasFood>> = foodJson;

/** ID de pista de Spotify por título de canción (comprobados a mano). */
export const spotifyTrackIds: Readonly<Record<string, string>> = spotifyJson.tracks;
