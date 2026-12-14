import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error: módulo JavaScript de los scripts de datos, sin tipos.
import { isChristmasSong, parseKworbChart } from '../scripts/lib/kworb.mjs';

interface Row {
  pos: number;
  artist: string;
  title: string;
  trackId: string;
}

const html = readFileSync(new URL('./fixtures/kworb-sample.html', import.meta.url), 'utf8');
const chart = parseKworbChart(html) as { chartDate: string | null; rows: Row[] };

describe('parseKworbChart', () => {
  it('lee la fecha y todas las filas', () => {
    expect(chart.chartDate).toBe('2026/12/12');
    expect(chart.rows.map((r) => r.pos)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('separa artista, título, invitados e ID de Spotify', () => {
    expect(chart.rows[1]).toEqual({
      pos: 2,
      artist: 'Wham!',
      title: 'Last Christmas',
      trackId: '2FRnf9qhLbvw8fu4IBXx78',
    });
    expect(chart.rows[3]?.title).toBe('Jólin eru okkar (w/ Valdimar Guðmundsson, BRÍET)');
    expect(chart.rows[6]?.title).toBe("Rockin' Around The Christmas Tree");
  });

  it('tolera el HTML reformateado (etiquetas partidas en varias líneas)', () => {
    const formatted = readFileSync(
      new URL('./fixtures/kworb-sample-formatted.html', import.meta.url),
      'utf8',
    );
    expect(parseKworbChart(formatted)).toEqual(chart);
  });
});

describe('isChristmasSong', () => {
  it('reconoce villancicos en varios idiomas', () => {
    const christmas = chart.rows.filter((r) => isChristmasSong(r.title)).map((r) => r.pos);
    expect(christmas).toEqual([2, 3, 4, 6, 7]);
  });

  it('no confunde canciones que solo se llaman "Santa"', () => {
    expect(isChristmasSong('Santa')).toBe(false);
    expect(isChristmasSong('Santa Tell Me')).toBe(true);
    expect(isChristmasSong('Mi Burrito Sabanero')).toBe(true);
    expect(isChristmasSong('Julia')).toBe(false);
  });

  it('acepta títulos ya conocidos aunque no tengan palabras clave', () => {
    expect(isChristmasSong('Underneath It All')).toBe(false);
    expect(isChristmasSong('Mer jul')).toBe(true);
    expect(isChristmasSong('Aires De Navidad')).toBe(true);
    expect(isChristmasSong('Ef ég nenni', new Set(['efégnenni']))).toBe(true);
  });
});
