/**
 * Decide qué nombres de países caben en pantalla sin taparse entre sí.
 * Recorre las etiquetas de mayor a menor prioridad y descarta las que chocan
 * con una ya colocada (algoritmo voraz, suficiente para ~200 países por frame).
 */

export interface LabelBox {
  readonly id: number;
  /** Esquina superior izquierda y tamaño, en píxeles de pantalla. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Mayor = se coloca antes. */
  readonly priority: number;
}

export interface Viewport {
  readonly width: number;
  readonly height: number;
}

const overlaps = (a: LabelBox, b: LabelBox, gap: number): boolean =>
  a.x < b.x + b.width + gap &&
  b.x < a.x + a.width + gap &&
  a.y < b.y + b.height + gap &&
  b.y < a.y + a.height + gap;

const insideViewport = (box: LabelBox, viewport: Viewport): boolean =>
  box.x >= 0 &&
  box.y >= 0 &&
  box.x + box.width <= viewport.width &&
  box.y + box.height <= viewport.height;

/** Devuelve los `id` de las etiquetas que se pueden mostrar. */
export function placeLabels(
  candidates: readonly LabelBox[],
  viewport: Viewport,
  gap = 4,
): Set<number> {
  const placed: LabelBox[] = [];
  const sorted = [...candidates].sort((a, b) => b.priority - a.priority);
  for (const box of sorted) {
    if (!insideViewport(box, viewport)) continue;
    if (placed.some((other) => overlaps(box, other, gap))) continue;
    placed.push(box);
  }
  return new Set(placed.map((b) => b.id));
}
