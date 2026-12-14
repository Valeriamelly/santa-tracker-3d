import {
  ACESFilmicToneMapping,
  AmbientLight,
  Clock as FrameClock,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Raycaster,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Country } from '../domain/types';
import { latLngToVec3 } from '../domain/geo';
import { createGlobe, solarMidnightLongitude, sunDirection, type Globe } from './Globe';
import { CountryMarkers } from './CountryMarkers';
import { SantaSleigh } from './SantaSleigh';
import { GiftDrops } from './GiftDrops';
import { Snowfall, SparkleTrail, createStarfield } from './effects';
import type { SantaFlight } from './santaPath';

const SANTA_SCALE = 0.0075;
const CLICK_MAX_DRAG_PX = 5;

/** Cámara de persecución (detrás y algo por encima del trineo), en unidades del globo. */
const CHASE_BACK = 0.15;
const CHASE_UP = 0.055;
const CHASE_SIDE = 0.07;
const CHASE_LOOK_AHEAD = 0.06;
/** Cámara que gira alrededor de Santa mientras reparte en una zona. */
const ORBIT_DISTANCE = 0.2;
const ORBIT_HEIGHT = 0.09;
const ORBIT_DEG_PER_SEC = 7;
/** Al dejar de seguir a Santa la cámara se aleja hasta esta distancia antes de devolver el control. */
const RELEASE_DISTANCE = 2.6;

export interface WorldSceneOptions {
  readonly container: HTMLElement;
  readonly countries: readonly Country[];
  readonly reducedMotion: boolean;
  readonly onCountryClick: (index: number) => void;
}

/**
 * Todo lo que es Three.js vive aquí: cámara, luces, globo, marcadores, trineo y
 * efectos. La lógica de la app solo le pasa "qué hora es" y "dónde está Santa".
 */
export class WorldScene {
  readonly markers: CountryMarkers;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera: PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly globe: Globe;
  private readonly sun = new DirectionalLight('#fff4e0', 2.2);
  private readonly santa = new SantaSleigh();
  private readonly gifts = new GiftDrops();
  private readonly snow: Snowfall | null;
  private readonly trail = new SparkleTrail();
  private readonly frameClock = new FrameClock();
  private readonly santaPosition = new Vector3();
  private readonly lastHeading = new Vector3(1, 0, 0);
  private following = false;
  /** La cámara vuelve de la vista cercana a la vista del planeta. */
  private releasing = false;
  private readonly lookTarget = new Vector3();
  private orbitCenter: Vector3 | null = null;
  /** El círculo sobre el Polo es más grande que el de las zonas: la cámara se aleja más. */
  private orbitScale = 1;
  private flyTarget: Vector3 | null = null;
  private userPin: Mesh | null = null;
  private onFollowChange: ((following: boolean) => void) | null = null;

  constructor(private readonly options: WorldSceneOptions) {
    const { container } = options;
    this.renderer = new WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    container.appendChild(this.renderer.domElement);

    this.camera = new PerspectiveCamera(45, 1, 0.01, 200);
    this.camera.position.set(0, 1.2, 3.4);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.25;
    this.controls.maxDistance = 8;
    this.controls.rotateSpeed = 0.5;
    this.controls.addEventListener('start', () => this.stopFollowingByUser());

    this.globe = createGlobe(this.renderer.capabilities.maxTextureSize);
    this.markers = new CountryMarkers(options.countries);
    this.santa.object.scale.setScalar(SANTA_SCALE);

    this.scene.add(
      new AmbientLight('#7d8fb3', 0.55),
      new HemisphereLight('#cfe6ff', '#1b1030', 0.5),
      this.sun,
      this.globe.group,
      this.markers.object,
      this.santa.object,
      this.gifts.object,
      this.trail.object,
      createStarfield(),
    );

    this.snow = options.reducedMotion ? null : new Snowfall();
    if (this.snow) this.scene.add(this.snow.object);

    this.setupPicking();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Avisa cuando el seguimiento de Santa se activa o se apaga. */
  setFollowListener(listener: (following: boolean) => void): void {
    this.onFollowChange = listener;
  }

  setFollowing(following: boolean): void {
    if (following === this.following) {
      this.onFollowChange?.(following);
      return;
    }
    this.following = following;
    if (following) {
      this.flyTarget = null;
      this.releasing = false;
      this.lookTarget.copy(this.controls.target);
    } else {
      this.releasing = true;
    }
    // Mientras la cámara sigue a Santa (o vuelve), OrbitControls no la mueve.
    this.controls.enabled = !following && !this.releasing;
    this.onFollowChange?.(following);
  }

  /** Gira la cámara hasta mirar un punto de la superficie. */
  flyTo(surfacePoint: Vector3): void {
    this.setFollowing(false);
    this.flyTarget = surfacePoint.clone().normalize();
  }

  /** Ilumina el planeta según la posición real del Sol en ese instante. */
  setWorldTime(instantUtc: number): void {
    this.sun.position.copy(sunDirection(instantUtc)).multiplyScalar(10);
    this.globe.midnightLine.setLongitude(solarMidnightLongitude(instantUtc));
  }

  setSantaPose(pose: SantaFlight): void {
    if (pose.orbitCenter) {
      this.orbitCenter ??= new Vector3();
      this.orbitCenter.set(pose.orbitCenter.x, pose.orbitCenter.y, pose.orbitCenter.z);
      this.orbitScale = pose.mode === 'hovering' ? 1 : 1.6;
    } else {
      this.orbitCenter = null;
    }
    this.santaPosition.set(pose.position.x, pose.position.y, pose.position.z);
    const up = this.santaPosition.clone().normalize();
    const heading = new Vector3(pose.heading.x, pose.heading.y, pose.heading.z);
    // Se proyecta la dirección sobre el plano tangente para que el trineo vuele "a ras".
    heading.sub(up.clone().multiplyScalar(heading.dot(up)));
    if (heading.lengthSq() > 1e-10) this.lastHeading.copy(heading.normalize());
    const forward = this.lastHeading;
    const right = new Vector3().crossVectors(up, forward).normalize();
    const correctedForward = new Vector3().crossVectors(right, up);
    this.santa.object.quaternion.setFromRotationMatrix(
      new Matrix4().makeBasis(right, up, correctedForward),
    );
    this.santa.object.position.copy(this.santaPosition);
  }

  /** Marca en el globo la posición del visitante (un anillo celeste que late). */
  setUserLocation(lat: number, lng: number): void {
    if (!this.userPin) {
      this.userPin = new Mesh(
        new RingGeometry(0.012, 0.018, 32),
        new MeshBasicMaterial({
          color: '#5ce1ff',
          side: DoubleSide,
          transparent: true,
          toneMapped: false,
        }),
      );
      this.scene.add(this.userPin);
    }
    const v = latLngToVec3(lat, lng, 1.003);
    this.userPin.position.set(v.x, v.y, v.z);
    this.userPin.lookAt(this.userPin.position.clone().multiplyScalar(2));
  }

  /** Suelta un regalo desde el trineo hacia el país `index`. */
  dropGift(index: number, onLanded: () => void): void {
    this.gifts.drop(
      this.santaPosition,
      this.markers.positionOf(index),
      performance.now(),
      onLanded,
    );
  }

  clearGifts(): void {
    this.gifts.clear();
  }

  render(): void {
    const delta = Math.min(this.frameClock.getDelta(), 0.1);
    const elapsed = this.frameClock.elapsedTime;
    const now = performance.now();

    this.santa.animate(elapsed);
    if (this.userPin) {
      const pulse = 1 + 0.25 * Math.sin(elapsed * 3);
      this.userPin.scale.setScalar(pulse * Math.max(0.5, this.camera.position.length() - 1));
    }
    this.gifts.update(now);
    this.markers.update(now);
    this.snow?.update(delta, elapsed);
    this.trail.emit(this.santaPosition);
    this.trail.update(delta);
    this.updateCamera(delta, elapsed);
    this.markers.setViewScale(this.camera.position.length() - 1, now);

    if (this.controls.enabled) this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private updateCamera(delta: number, elapsed: number): void {
    const blend = 1 - Math.exp(-delta * 3);
    if (this.following) {
      this.followSanta(blend, elapsed);
      return;
    }
    if (this.releasing) {
      this.releaseCamera(blend);
      return;
    }
    if (!this.flyTarget) return;

    const distance = this.camera.position.length();
    const current = this.camera.position.clone().normalize();
    current.lerp(this.flyTarget, blend).normalize();
    const newDistance = distance + (Math.max(distance, 2.2) - distance) * blend;
    this.camera.position.copy(current.multiplyScalar(newDistance));
    if (this.camera.position.clone().normalize().dot(this.flyTarget) > 0.9995) {
      this.flyTarget = null;
    }
  }

  /**
   * Vista cercana del trineo: detrás de Santa cuando viaja, y girando despacio a
   * su alrededor cuando sobrevuela una zona (o espera en el Polo Norte).
   */
  private followSanta(blend: number, elapsed: number): void {
    const santa = this.santaPosition;
    const up = santa.clone().normalize();
    const desiredPosition = new Vector3();
    const desiredLook = new Vector3();

    if (this.orbitCenter) {
      const center = this.orbitCenter;
      const centerUp = center.clone().normalize();
      const east = new Vector3(0, 1, 0).cross(centerUp);
      if (east.lengthSq() < 1e-6) east.set(1, 0, 0);
      east.normalize();
      const north = new Vector3().crossVectors(centerUp, east);
      const angle = (elapsed * ORBIT_DEG_PER_SEC * Math.PI) / 180;
      const around = east
        .multiplyScalar(Math.cos(angle))
        .add(north.multiplyScalar(Math.sin(angle)));
      const scale = this.orbitScale;
      desiredPosition
        .copy(center)
        .addScaledVector(around, ORBIT_DISTANCE * scale)
        .addScaledVector(centerUp, ORBIT_HEIGHT * scale);
      desiredLook.copy(santa).lerp(center, 0.5);
    } else {
      const forward = this.lastHeading;
      const right = new Vector3().crossVectors(up, forward).normalize();
      desiredPosition
        .copy(santa)
        .addScaledVector(forward, -CHASE_BACK)
        .addScaledVector(up, CHASE_UP)
        .addScaledVector(right, CHASE_SIDE);
      desiredLook.copy(santa).addScaledVector(forward, CHASE_LOOK_AHEAD);
    }

    this.camera.position.lerp(desiredPosition, blend);
    this.lookTarget.lerp(desiredLook, blend);
    this.camera.up.lerp(up, blend).normalize();
    this.camera.lookAt(this.lookTarget);
  }

  /** Aleja la cámara hasta la vista del planeta y devuelve el control al usuario. */
  private releaseCamera(blend: number): void {
    const direction = (this.flyTarget ?? this.camera.position).clone().normalize();
    const distance = this.camera.position.length();
    const current = this.camera.position.clone().normalize().lerp(direction, blend).normalize();
    this.camera.position.copy(
      current.multiplyScalar(distance + (RELEASE_DISTANCE - distance) * blend),
    );
    this.lookTarget.lerp(new Vector3(), blend);
    this.camera.up.lerp(new Vector3(0, 1, 0), blend).normalize();
    this.camera.lookAt(this.lookTarget);

    const settled =
      this.lookTarget.length() < 0.01 &&
      this.camera.up.y > 0.999 &&
      Math.abs(this.camera.position.length() - RELEASE_DISTANCE) < 0.05;
    if (settled) {
      this.releasing = false;
      this.camera.up.set(0, 1, 0);
      this.controls.target.set(0, 0, 0);
      this.controls.enabled = true;
      this.controls.update();
    }
  }

  private stopFollowingByUser(): void {
    this.flyTarget = null;
    if (this.following) this.setFollowing(false);
  }

  /** Clic (sin arrastrar) sobre un marcador → selecciona ese país. */
  private setupPicking(): void {
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const canvas = this.renderer.domElement;
    let downAt: { x: number; y: number } | null = null;

    canvas.addEventListener('pointerdown', (e) => {
      downAt = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!downAt) return;
      const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
      downAt = null;
      if (moved > CLICK_MAX_DRAG_PX) return;

      const rect = canvas.getBoundingClientRect();
      pointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, this.camera);
      raycaster.params.Points = { threshold: 0.02 };
      const hit = raycaster.intersectObjects(this.markers.pickables, false)[0];
      if (hit?.instanceId !== undefined) this.options.onCountryClick(hit.instanceId);
    });
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.options.container;
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / Math.max(1, clientHeight);
    this.camera.updateProjectionMatrix();
  }
}
