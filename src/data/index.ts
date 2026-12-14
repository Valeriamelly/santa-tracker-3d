/**
 * Punto único de acceso a los datos estáticos. El resto de la app depende de
 * estas funciones y no de la forma de los archivos JSON.
 */
import type { ChartDataset, Country } from '../domain/types';
import countriesJson from './countries.json';
import chartsJson from './christmas-charts.json';

export const countries: readonly Country[] = countriesJson as Country[];
export const charts: ChartDataset = chartsJson as ChartDataset;
