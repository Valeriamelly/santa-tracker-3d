import { BufferGeometry, Group, Line, LineBasicMaterial, Vector3 } from 'three';
import { outlineSegments, type Polygon } from '../domain/countryShapes';
import { GLOBE_RADIUS } from './Globe';

/** Un poco por encima del mapa para que la línea no parpadee con la textura. */
const LIFT = 1.0025;

/** Contorno de un país sobre el globo (el seleccionado, o el que tiene el ratón encima). */
export class CountryOutline {
  readonly object = new Group();
  private readonly material: LineBasicMaterial;

  constructor(color: string, opacity: number) {
    this.material = new LineBasicMaterial({
      color,
      transparent: true,
      opacity,
      toneMapped: false,
      depthWrite: false,
    });
  }

  show(polygons: readonly Polygon[]): void {
    this.clear();
    for (const points of outlineSegments(polygons)) {
      const vertices = points.map((p) =>
        new Vector3(p.x, p.y, p.z).multiplyScalar(GLOBE_RADIUS * LIFT),
      );
      this.object.add(new Line(new BufferGeometry().setFromPoints(vertices), this.material));
    }
  }

  clear(): void {
    for (const child of this.object.children) (child as Line).geometry.dispose();
    this.object.clear();
  }

  setOpacity(opacity: number): void {
    this.material.opacity = opacity;
  }
}
