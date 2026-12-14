import { describe, expect, it } from 'vitest';
import { placeLabels, type LabelBox } from '../src/domain/labelLayout';

const box = (id: number, x: number, priority: number, y = 10): LabelBox => ({
  id,
  x,
  y,
  width: 50,
  height: 16,
  priority,
});

describe('placeLabels', () => {
  const viewport = { width: 400, height: 300 };

  it('muestra las etiquetas que no se tocan', () => {
    expect(placeLabels([box(1, 0, 1), box(2, 100, 1)], viewport)).toEqual(new Set([1, 2]));
  });

  it('ante un choque se queda con la de mayor prioridad', () => {
    const shown = placeLabels([box(1, 0, 1), box(2, 20, 5)], viewport);
    expect(shown).toEqual(new Set([2]));
  });

  it('descarta las que se salen de la pantalla', () => {
    expect(placeLabels([box(1, 380, 1), box(2, 10, 1, -5)], viewport).size).toBe(0);
  });

  it('respeta la separación mínima', () => {
    expect(placeLabels([box(1, 0, 2), box(2, 52, 1)], viewport, 4)).toEqual(new Set([1]));
    expect(placeLabels([box(1, 0, 2), box(2, 52, 1)], viewport, 0)).toEqual(new Set([1, 2]));
  });
});
