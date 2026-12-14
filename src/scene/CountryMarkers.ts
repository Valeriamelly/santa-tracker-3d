import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Country } from '../domain/types';
import { latLngToVec3 } from '../domain/geo';
import { GLOBE_RADIUS } from './Globe';

const COLOR_PENDING = new Color('#ffd166');
const COLOR_AWAITING = new Color('#fff3c4');
const COLOR_SELECTED = new Color('#ffffff');
const COLOR_NO_DATA = new Color('#5b6b82');
const PALETTE_SCALE = 1.9;
const WRAP_COLORS = ['#e63946', '#2a9d8f', '#8338ec', '#3a86ff', '#fb5607', '#06d6a0'].map(
  (c) => new Color(c),
);

/**
 * Lado de la caja de regalo (unidades del globo, radio 1) con la cámara lejos.
 * De cerca, puntos y regalos se encogen (ver `setViewScale`) para no tapar al trineo.
 */
const GIFT_SIZE = 0.026;
const MIN_VIEW_SCALE = 0.4;
const DOT_SCALE = 1;
const SELECTED_SCALE = 1.8;
const POP_DURATION_MS = 700;
const AWAIT_PULSE_MS = 1100;

/** Caja (con la base en el origen) y su lazo: cinta en cruz y dos lazadas. */
function giftGeometries(): { box: BufferGeometry; ribbon: BufferGeometry } {
  const box = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const loop = (angle: number): BufferGeometry =>
    new TorusGeometry(0.17, 0.06, 6, 14).rotateY(angle).rotateZ(0.5).translate(0, 1.12, 0);
  const ribbon = mergeGeometries([
    new BoxGeometry(1.04, 1.03, 0.18).translate(0, 0.5, 0),
    new BoxGeometry(0.18, 1.03, 1.04).translate(0, 0.5, 0),
    loop(0.6).translate(0.08, 0, 0),
    loop(Math.PI - 0.6).translate(-0.08, 0, 0),
  ]);
  return { box, ribbon };
}

/**
 * Marcas de los países sobre el globo. Mientras esperan, cada país es un punto
 * dorado; cuando le llega su regalo, el punto se convierte en una caja de regalo
 * 3D que "salta" al aterrizar. Todo se dibuja con mallas instanciadas: el índice
 * de instancia es el índice del país, en las tres mallas.
 */
export class CountryMarkers {
  readonly object = new Group();
  readonly dots: InstancedMesh;
  readonly gifts: InstancedMesh;
  private readonly ribbons: InstancedMesh;
  private readonly normals: Vector3[];
  private readonly giftRotations: Quaternion[];
  private readonly delivered: boolean[];
  private readonly popStartedAt = new Map<number, number>();
  private awaiting = new Set<number>();
  private selectedIndex = -1;
  private viewScale = 1;
  /** Mapa de villancicos: color de cada país (null = país sin datos). */
  private palette: readonly (Color | null)[] | null = null;
  private readonly matrix = new Matrix4();
  private readonly identity = new Quaternion();
  private readonly scaleVector = new Vector3();
  private readonly positionVector = new Vector3();

  constructor(private readonly countries: readonly Country[]) {
    const n = countries.length;
    this.dots = new InstancedMesh(
      new SphereGeometry(0.0085, 12, 12),
      new MeshBasicMaterial({ toneMapped: false }),
      n,
    );
    const { box, ribbon } = giftGeometries();
    this.gifts = new InstancedMesh(box, new MeshStandardMaterial({ roughness: 0.45 }), n);
    this.ribbons = new InstancedMesh(
      ribbon,
      new MeshStandardMaterial({
        color: '#ffd166',
        roughness: 0.3,
        metalness: 0.5,
        emissive: '#5a3d00',
      }),
      n,
    );
    for (const mesh of [this.dots, this.gifts, this.ribbons]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      this.object.add(mesh);
    }

    const up = new Vector3(0, 1, 0);
    this.normals = countries.map((c) => {
      const v = latLngToVec3(c.lat, c.lng);
      return new Vector3(v.x, v.y, v.z);
    });
    // Cada regalo apunta "hacia arriba" desde la superficie, con un giro propio.
    this.giftRotations = this.normals.map((normal, i) =>
      new Quaternion()
        .setFromUnitVectors(up, normal)
        .multiply(new Quaternion().setFromAxisAngle(up, i * 2.399)),
    );
    countries.forEach((_, i) => {
      this.gifts.setColorAt(i, WRAP_COLORS[i % WRAP_COLORS.length] as Color);
    });
    this.delivered = countries.map(() => false);
    countries.forEach((_, i) => this.write(i, 0));
  }

  /** Mallas sobre las que se puede hacer clic (índice de instancia = país). */
  get pickables(): Object3D[] {
    return [this.dots, this.gifts];
  }

  positionOf(index: number): Vector3 {
    return (this.normals[index] ?? new Vector3()).clone().multiplyScalar(GLOBE_RADIUS * 1.004);
  }

  indexOf(code: string): number {
    return this.countries.findIndex((c) => c.code === code);
  }

  setDelivered(index: number, delivered: boolean, nowMs: number, animate = true): void {
    if (this.delivered[index] === delivered) return;
    this.delivered[index] = delivered;
    if (delivered && animate) this.popStartedAt.set(index, nowMs);
    else this.popStartedAt.delete(index);
    this.write(index, nowMs);
  }

  isSelected(index: number): boolean {
    return index === this.selectedIndex;
  }

  setSelected(index: number): void {
    const previous = this.selectedIndex;
    this.selectedIndex = index;
    if (previous >= 0) this.write(previous, 0);
    if (index >= 0) this.write(index, 0);
  }

  /** Países de la zona a la que Santa va o que está sobrevolando: laten mientras esperan. */
  setAwaiting(indices: readonly number[], nowMs: number): void {
    const previous = this.awaiting;
    this.awaiting = new Set(indices);
    for (const i of previous) this.write(i, nowMs);
  }

  /** Activa (con un color por país) o desactiva el mapa de villancicos. */
  setPalette(palette: readonly (Color | null)[] | null, nowMs: number): void {
    this.palette = palette;
    this.countries.forEach((_, i) => this.write(i, nowMs));
  }

  /**
   * Ajusta el tamaño de las marcas a la altura de la cámara sobre el planeta:
   * 1 desde lejos, hasta 0.4 con la cámara pegada al trineo.
   */
  setViewScale(cameraAltitude: number, nowMs: number): void {
    const scale = Math.min(1, Math.max(MIN_VIEW_SCALE, cameraAltitude / 1.2));
    if (Math.abs(scale - this.viewScale) < 0.01) return;
    this.viewScale = scale;
    this.countries.forEach((_, i) => this.write(i, nowMs));
  }

  update(nowMs: number): void {
    for (const [i, startedAt] of this.popStartedAt) {
      if (nowMs - startedAt > POP_DURATION_MS) this.popStartedAt.delete(i);
      this.write(i, nowMs);
    }
    for (const i of this.awaiting) this.write(i, nowMs);
  }

  private write(i: number, nowMs: number): void {
    const normal = this.normals[i];
    if (!normal) return;
    const selected = i === this.selectedIndex;
    const delivered = this.delivered[i] ?? false;

    // Punto dorado (solo mientras el país espera).
    let dotScale = 0;
    let dotColor = COLOR_PENDING;
    if (this.palette) {
      // Mapa de villancicos: todos los países con el color de su canción n.º 1.
      const color = this.palette[i];
      dotColor = color ?? COLOR_NO_DATA;
      dotScale = (color ? PALETTE_SCALE : PALETTE_SCALE * 0.55) * (selected ? 1.5 : 1);
    } else if (!delivered) {
      dotScale = selected ? SELECTED_SCALE : DOT_SCALE;
      if (this.awaiting.has(i)) {
        const wave = 0.5 + 0.5 * Math.sin((nowMs / AWAIT_PULSE_MS) * Math.PI * 2 + i);
        dotScale *= 1.2 + 0.5 * wave;
        dotColor = COLOR_AWAITING;
      }
      if (selected) dotColor = COLOR_SELECTED;
    }
    this.positionVector.copy(normal).multiplyScalar(GLOBE_RADIUS * 1.004);
    // Los puntos se encogen más que los regalos: de cerca solo deben insinuarse.
    // En el mapa de villancicos se ven siempre a tamaño completo.
    const shrink = this.palette ? this.viewScale : this.viewScale * this.viewScale;
    this.scaleVector.setScalar(dotScale * shrink);
    this.matrix.compose(this.positionVector, this.identity, this.scaleVector);
    this.dots.setMatrixAt(i, this.matrix);
    this.dots.setColorAt(i, dotColor);

    // Caja de regalo (solo cuando ya se entregó), con un salto elástico al llegar.
    let giftScale = 0;
    if (delivered && !this.palette) {
      giftScale = GIFT_SIZE * this.viewScale * (selected ? SELECTED_SCALE : 1);
      const startedAt = this.popStartedAt.get(i);
      if (startedAt !== undefined) {
        const t = Math.min(1, (nowMs - startedAt) / POP_DURATION_MS);
        // Sube de 0 a ~1.35 y se asienta en 1.
        giftScale *= 1 - Math.cos(t * Math.PI * 2.5) * Math.exp(-4 * t);
      }
    }
    this.positionVector.copy(normal).multiplyScalar(GLOBE_RADIUS * 1.001);
    this.scaleVector.setScalar(giftScale);
    this.matrix.compose(this.positionVector, this.giftRotations[i] as Quaternion, this.scaleVector);
    this.gifts.setMatrixAt(i, this.matrix);
    this.ribbons.setMatrixAt(i, this.matrix);

    for (const mesh of [this.dots, this.gifts, this.ribbons]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
