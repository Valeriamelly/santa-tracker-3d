import {
  ACESFilmicToneMapping,
  AmbientLight,
  Clock as FrameClock,
  DirectionalLight,
  HemisphereLight,
  Matrix4,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Country } from '../domain/types';
import { createGlobe, solarMidnightLongitude, sunDirection, type Globe } from './Globe';
import { CountryMarkers } from './CountryMarkers';
import { SantaSleigh } from './SantaSleigh';
import { GiftDrops } from './GiftDrops';
import { Snowfall, SparkleTrail, createStarfield } from './effects';
import type { SantaPose } from './santaPath';

const SANTA_SCALE = 0.0075;
const FOLLOW_DISTANCE = 1.9;
const CLICK_MAX_DRAG_PX = 5;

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
  private flyTarget: Vector3 | null = null;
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
      this.markers.mesh,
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
    this.following = following;
    if (following) this.flyTarget = null;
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

  setSantaPose(pose: SantaPose): void {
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
    this.gifts.update(now);
    this.markers.update(now);
    this.snow?.update(delta, elapsed);
    this.trail.emit(this.santaPosition);
    this.trail.update(delta);
    this.updateCamera(delta);

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private updateCamera(delta: number): void {
    const distance = this.camera.position.length();
    let desiredDirection: Vector3 | null = null;
    if (this.following) desiredDirection = this.santaPosition.clone().normalize();
    else if (this.flyTarget) desiredDirection = this.flyTarget;
    if (!desiredDirection) return;

    const targetDistance = this.following ? FOLLOW_DISTANCE : Math.max(distance, 2.2);
    const current = this.camera.position.clone().normalize();
    const blend = 1 - Math.exp(-delta * 2.5);
    current.lerp(desiredDirection, blend).normalize();
    const newDistance = distance + (targetDistance - distance) * blend;
    this.camera.position.copy(current.multiplyScalar(newDistance));

    if (this.flyTarget && this.camera.position.clone().normalize().dot(this.flyTarget) > 0.9995) {
      this.flyTarget = null;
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
      const hit = raycaster.intersectObject(this.markers.mesh)[0];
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
