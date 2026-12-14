import { Matrix4, Vector3, type PerspectiveCamera } from 'three';
import type { Country } from '../domain/types';
import { latLngToVec3 } from '../domain/geo';
import { placeLabels, type LabelBox } from '../domain/labelLayout';

/** Por debajo de este ángulo con el horizonte el nombre no se muestra (coseno). */
const MIN_FACING = 0.12;
/** Desde aquí el nombre ya se ve opaco: los que quedan de lado se desvanecen. */
const FULL_FACING = 0.4;
/** Separación entre el punto del país y la parte de abajo del nombre, en píxeles. */
const OFFSET_Y = 7;

interface LabelState {
  readonly element: HTMLButtonElement;
  readonly position: Vector3;
  readonly baseWeight: number;
  width: number;
  height: number;
  visible: boolean;
  x: number;
  y: number;
  opacity: number;
}

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * Nombres de los países sobre el globo. Son botones HTML (texto nítido a
 * cualquier tamaño y fáciles de tocar) colocados en cada frame sobre la
 * proyección de su punto. Solo se muestran los de la cara visible y, si
 * chocan, gana el país más grande; al acercar la cámara caben más nombres.
 */
export class CountryLabels {
  private readonly layer = document.createElement('div');
  private readonly labels: LabelState[];
  private readonly lastCamera = new Matrix4();
  private readonly toCamera = new Vector3();
  private readonly projected = new Vector3();
  private selectedIndex = -1;
  private dirty = true;
  private needsMeasure = true;
  private lastWidth = 0;
  private lastHeight = 0;

  constructor(
    container: HTMLElement,
    countries: readonly Country[],
    onPick: (index: number) => void,
  ) {
    this.layer.className = 'country-labels';
    this.labels = countries.map((country, index) => {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = 'country-label';
      element.textContent = country.name;
      // El teclado ya tiene el buscador de países; estos botones son para ratón y tacto.
      element.tabIndex = -1;
      element.dataset.index = String(index);
      this.layer.appendChild(element);
      const p = latLngToVec3(country.lat, country.lng);
      return {
        element,
        position: new Vector3(p.x, p.y, p.z),
        // Raíz de la superficie: Rusia gana a Mónaco, pero no aplasta a todos los demás.
        baseWeight: Math.sqrt(country.areaKm2 ?? 1),
        width: 0,
        height: 0,
        visible: false,
        x: Number.NaN,
        y: Number.NaN,
        opacity: -1,
      };
    });
    this.layer.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('.country-label');
      const index = Number(target?.dataset.index);
      if (Number.isInteger(index)) onPick(index);
    });
    container.appendChild(this.layer);
    window.addEventListener('resize', () => {
      this.needsMeasure = true;
      this.dirty = true;
    });
  }

  setSelected(index: number): void {
    if (index === this.selectedIndex) return;
    this.labels[this.selectedIndex]?.element.classList.remove('is-selected');
    this.labels[index]?.element.classList.add('is-selected');
    this.selectedIndex = index;
    // El nombre seleccionado cambia de tamaño: hay que volver a medirlo.
    this.needsMeasure = true;
    this.dirty = true;
  }

  /** Recoloca los nombres. Si la cámara no se movió no hace nada. */
  update(camera: PerspectiveCamera, width: number, height: number): void {
    camera.updateMatrixWorld();
    const moved = !this.lastCamera.equals(camera.matrixWorld);
    const resized = width !== this.lastWidth || height !== this.lastHeight;
    if (!moved && !resized && !this.dirty) return;
    this.lastCamera.copy(camera.matrixWorld);
    this.lastWidth = width;
    this.lastHeight = height;
    this.dirty = false;

    if (this.needsMeasure) this.measure();

    const candidates: LabelBox[] = [];
    const facingByIndex = new Map<number, number>();
    this.labels.forEach((label, index) => {
      // Coseno entre la normal del punto y la dirección a la cámara: >0 = cara visible.
      this.toCamera.subVectors(camera.position, label.position).normalize();
      const facing = label.position.dot(this.toCamera);
      if (facing < MIN_FACING) return;

      this.projected.copy(label.position).project(camera);
      if (this.projected.z > 1) return;
      const x = ((this.projected.x + 1) / 2) * width;
      const y = ((1 - this.projected.y) / 2) * height;
      facingByIndex.set(index, facing);
      candidates.push({
        id: index,
        x: x - label.width / 2,
        y: y - OFFSET_Y - label.height,
        width: label.width,
        height: label.height,
        // El seleccionado siempre se ve; entre los demás, el grande y el que mira de frente.
        priority: index === this.selectedIndex ? Infinity : label.baseWeight * facing,
      });
    });

    const shown = placeLabels(candidates, { width, height });
    for (const box of candidates) {
      if (!shown.has(box.id)) continue;
      const label = this.labels[box.id] as LabelState;
      const facing = facingByIndex.get(box.id) ?? 1;
      this.show(label, box.x, box.y, smoothstep(MIN_FACING, FULL_FACING, facing));
    }
    this.labels.forEach((label, index) => {
      if (label.visible && !shown.has(index)) this.hide(label);
    });
  }

  /** Lee el tamaño de todos los nombres de una vez (una sola reflow). */
  private measure(): void {
    for (const label of this.labels) {
      label.width = label.element.offsetWidth;
      label.height = label.element.offsetHeight;
    }
    this.needsMeasure = this.labels.some((l) => l.width === 0);
  }

  private show(label: LabelState, x: number, y: number, opacity: number): void {
    const rx = Math.round(x);
    const ry = Math.round(y);
    if (rx !== label.x || ry !== label.y) {
      label.element.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      label.x = rx;
      label.y = ry;
    }
    const roundedOpacity = Math.round(opacity * 20) / 20;
    if (roundedOpacity !== label.opacity) {
      label.element.style.opacity = String(roundedOpacity);
      label.opacity = roundedOpacity;
    }
    if (!label.visible) {
      label.element.classList.add('is-visible');
      label.visible = true;
    }
  }

  private hide(label: LabelState): void {
    label.element.classList.remove('is-visible');
    label.visible = false;
  }
}
