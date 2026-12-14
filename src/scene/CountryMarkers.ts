import {
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Country } from '../domain/types';
import { latLngToVec3 } from '../domain/geo';
import { GLOBE_RADIUS } from './Globe';

const COLOR_PENDING = new Color('#ffd166');
const COLOR_DELIVERED = new Color('#ff4d6d');
const COLOR_SELECTED = new Color('#ffffff');

const BASE_SCALE = 1;
const SELECTED_SCALE = 2.2;
const PULSE_SCALE = 3;
const PULSE_DURATION_MS = 900;

/**
 * Un punto por país, dibujado con un único InstancedMesh (una sola llamada de
 * dibujo para ~200 países). El índice de instancia coincide con el del array.
 */
export class CountryMarkers {
  readonly mesh: InstancedMesh;
  private readonly positions: Vector3[];
  private readonly delivered: boolean[];
  private readonly pulseStartedAt: number[];
  private selectedIndex = -1;
  private readonly matrix = new Matrix4();
  private readonly quaternion = new Quaternion();
  private readonly scaleVector = new Vector3();

  constructor(private readonly countries: readonly Country[]) {
    this.mesh = new InstancedMesh(
      new SphereGeometry(0.0085, 12, 12),
      new MeshBasicMaterial({ toneMapped: false }),
      countries.length,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.positions = countries.map((c) => {
      const v = latLngToVec3(c.lat, c.lng, GLOBE_RADIUS * 1.004);
      return new Vector3(v.x, v.y, v.z);
    });
    this.delivered = countries.map(() => false);
    this.pulseStartedAt = countries.map(() => -Infinity);
    countries.forEach((_, i) => this.writeInstance(i, BASE_SCALE));
  }

  positionOf(index: number): Vector3 {
    return this.positions[index] ?? new Vector3();
  }

  indexOf(code: string): number {
    return this.countries.findIndex((c) => c.code === code);
  }

  setDelivered(index: number, delivered: boolean, nowMs: number): void {
    if (this.delivered[index] === delivered) return;
    this.delivered[index] = delivered;
    if (delivered) this.pulseStartedAt[index] = nowMs;
    this.writeInstance(index, BASE_SCALE);
  }

  setSelected(index: number): void {
    const previous = this.selectedIndex;
    this.selectedIndex = index;
    if (previous >= 0) this.writeInstance(previous, BASE_SCALE);
    if (index >= 0) this.writeInstance(index, SELECTED_SCALE);
  }

  /** Anima el "latido" de los países que acaban de recibir su regalo. */
  update(nowMs: number): void {
    this.pulseStartedAt.forEach((startedAt, i) => {
      if (startedAt === -Infinity) return;
      const elapsed = nowMs - startedAt;
      if (elapsed < 0 || elapsed > PULSE_DURATION_MS) {
        this.pulseStartedAt[i] = -Infinity;
        this.writeInstance(i, BASE_SCALE);
        return;
      }
      const t = elapsed / PULSE_DURATION_MS;
      const pulse = 1 + (PULSE_SCALE - 1) * Math.sin(Math.PI * t);
      this.writeInstance(i, i === this.selectedIndex ? SELECTED_SCALE : pulse);
    });
  }

  private writeInstance(index: number, scale: number): void {
    const position = this.positions[index];
    if (!position) return;
    this.scaleVector.setScalar(index === this.selectedIndex ? SELECTED_SCALE : scale);
    this.matrix.compose(position, this.quaternion, this.scaleVector);
    this.mesh.setMatrixAt(index, this.matrix);
    const color =
      index === this.selectedIndex
        ? COLOR_SELECTED
        : this.delivered[index]
          ? COLOR_DELIVERED
          : COLOR_PENDING;
    this.mesh.setColorAt(index, color);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
