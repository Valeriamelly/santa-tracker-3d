import { describe, expect, it } from 'vitest';
import { resolveChart, worldwideTop } from '../src/domain/charts';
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

describe('worldwideTop', () => {
  it('suma puntos por puesto en cada país, sin contar el chart global', () => {
    const top = worldwideTop(dataset, 3);
    // FULL aporta T1..T5 (5..1 puntos) y FEW aporta T40 como su n.º 1 (5 puntos).
    expect(top.map((s) => s.title)).toEqual(['T1', 'T40', 'T2']);
    expect(top[0]).toMatchObject({ points: 5, countries: 1 });
  });

  it('une la misma canción aunque cambien mayúsculas o signos', () => {
    const top = worldwideTop({
      ...dataset,
      countries: {
        A: {
          chartDate: '',
          songs: [{ chartPosition: 1, title: "Rockin' Around The Tree", artist: 'B' }],
        },
        B: {
          chartDate: '',
          songs: [{ chartPosition: 3, title: 'Rockin Around the tree', artist: 'B' }],
        },
      },
    });
    expect(top).toHaveLength(1);
    expect(top[0]).toMatchObject({ points: 10, countries: 2 });
  });

  it('con los datos reales, encabezan los clásicos', () => {
    const top = worldwideTop(charts, 10);
    expect(top).toHaveLength(10);
    expect(top[0]?.title).toBe('Last Christmas');
  });
});
