import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Points,
  PointsMaterial,
  ShaderMaterial,
  Vector3,
} from 'three';

/** Textura circular difuminada para partículas (copos, estrellas, chispas). */
function createDotTexture(): CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.4, 'rgba(255,255,255,0.6)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  return new CanvasTexture(canvas);
}

const dotTexture = createDotTexture();

/** Cielo estrellado: puntos fijos en una esfera lejana. */
export function createStarfield(count = 2500, radius = 60): Points {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const v = new Vector3().randomDirection().multiplyScalar(radius * (0.7 + Math.random() * 0.3));
    positions.set([v.x, v.y, v.z], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  return new Points(
    geometry,
    new PointsMaterial({
      size: 0.35,
      map: dotTexture,
      transparent: true,
      depthWrite: false,
      color: '#cfe8ff',
    }),
  );
}

/** Nieve que cae alrededor del planeta y reaparece arriba al salir por abajo. */
export class Snowfall {
  readonly object: Points;
  private readonly positions: Float32Array;
  private readonly speeds: Float32Array;

  constructor(
    private readonly count = 1500,
    private readonly extent = 6,
  ) {
    this.positions = new Float32Array(count * 3);
    this.speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.positions[i * 3] = (Math.random() - 0.5) * extent;
      this.positions[i * 3 + 1] = (Math.random() - 0.5) * extent;
      this.positions[i * 3 + 2] = (Math.random() - 0.5) * extent;
      this.speeds[i] = 0.05 + Math.random() * 0.12;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.object = new Points(
      geometry,
      new PointsMaterial({
        size: 0.025,
        map: dotTexture,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      }),
    );
    // Con la cámara pegada al trineo, los copos cercanos se verían como manchas
    // enormes: se desvanecen cuando están a menos de ~0.5 unidades de la cámara.
    (this.object.material as PointsMaterial).onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying float vNearFade;\nvoid main() {')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvNearFade = smoothstep(0.2, 0.6, -mvPosition.z);',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'varying float vNearFade;\nvoid main() {')
        .replace(
          '#include <fog_fragment>',
          '#include <fog_fragment>\ngl_FragColor.a *= vNearFade;',
        );
    };
  }

  update(deltaSec: number, timeSec: number): void {
    const half = this.extent / 2;
    for (let i = 0; i < this.count; i++) {
      const y = i * 3 + 1;
      let next = (this.positions[y] ?? 0) - (this.speeds[i] ?? 0.1) * deltaSec;
      if (next < -half) next += this.extent;
      this.positions[y] = next;
      this.positions[i * 3] = (this.positions[i * 3] ?? 0) + Math.sin(timeSec + i) * 0.0008;
    }
    (this.object.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }
}

/** Estela de chispas doradas detrás del trineo. */
export class SparkleTrail {
  readonly object: Points;
  private readonly positions: Float32Array;
  private readonly ages: Float32Array;
  private cursor = 0;

  constructor(
    private readonly count = 400,
    lifetimeSec = 1.6,
  ) {
    this.positions = new Float32Array(count * 3);
    this.ages = new Float32Array(count).fill(lifetimeSec);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    geometry.setAttribute('age', new BufferAttribute(this.ages, 1));
    this.object = new Points(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { lifetime: { value: lifetimeSec }, map: { value: dotTexture } },
        vertexShader: /* glsl */ `
          attribute float age;
          uniform float lifetime;
          varying float vLife;
          void main() {
            vLife = 1.0 - clamp(age / lifetime, 0.0, 1.0);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            // Con la cámara pegada al trineo, sin tope cada chispa mediría ~90 px.
            gl_PointSize = min(14.0 * vLife * (1.0 / -mv.z), 12.0 * vLife);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D map;
          varying float vLife;
          void main() {
            vec4 tex = texture2D(map, gl_PointCoord);
            gl_FragColor = vec4(vec3(1.0, 0.85, 0.4), tex.a * vLife);
          }
        `,
      }),
    );
    this.object.frustumCulled = false;
  }

  emit(position: Vector3): void {
    const i = this.cursor;
    this.positions[i * 3] = position.x + (Math.random() - 0.5) * 0.006;
    this.positions[i * 3 + 1] = position.y + (Math.random() - 0.5) * 0.006;
    this.positions[i * 3 + 2] = position.z + (Math.random() - 0.5) * 0.006;
    this.ages[i] = 0;
    this.cursor = (this.cursor + 1) % this.count;
  }

  update(deltaSec: number): void {
    for (let i = 0; i < this.count; i++) this.ages[i] = (this.ages[i] ?? 0) + deltaSec;
    const geometry = this.object.geometry;
    (geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (geometry.getAttribute('age') as BufferAttribute).needsUpdate = true;
  }
}
