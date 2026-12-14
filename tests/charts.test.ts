import { describe, expect, it } from 'vitest';
import { resolveChart } from '../src/domain/charts';
import type { ChartDataset, Song } from '../src/domain/types';
import { charts } from '../src/data';

const song = (n: number): Song => ({ chartPosition: n, title: `T${n}`, artist: 'A' });
const dataset: ChartDataset = {
  source: { name: '', url: '', note: '' },
  collectedAt: '2026-12-14',
  countries: {
    GLOBAL: { chartDate: '2026-12-12', songs: [1, 2, 3, 4, 5].map(song) },
    FULL: { chartDate: '2026-12-12', songs: [1, 2, 3, 4, 5].map(song) },
    FEW: { chartDate: '2026-12-12', songs: [song(40)] },
    NONE: { chartDate: '2026-12-12', songs: [] },
  },
};

describe('resolveChart', () => {
  it('usa el chart local cuando tiene 5 villancicos', () => {
    expect(resolveChart(dataset, 'FULL').kind).toBe('local');
  });

  it('completa con el global cuando hay menos de 5', () => {
    expect(resolveChart(dataset, 'FEW').kind).toBe('partial');
  });

  it('distingue entre "sin chart" y "chart sin villancicos"', () => {
    expect(resolveChart(dataset, 'NONE')).toMatchObject({ kind: 'global', hasLocalChart: true });
    expect(resolveChart(dataset, 'XX')).toMatchObject({ kind: 'global', hasLocalChart: false });
  });

  it('el dataset real tiene chart global con 5 canciones', () => {
    expect(charts.countries.GLOBAL?.songs).toHaveLength(5);
  });
});
