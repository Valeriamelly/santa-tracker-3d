import {
  BufferGeometry,
  CapsuleGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  BoxGeometry,
} from 'three';

/**
 * Modelo low-poly de Santa, su trineo y nueve renos, construido solo con
 * geometrías de Three.js (sin archivos externos).
 *
 * Sistema local: +Z es "hacia delante" (los renos van delante), +Y es "arriba".
 */

const material = (
  color: string,
  extra: Partial<{ emissive: string; roughness: number; metalness: number }> = {},
) =>
  new MeshStandardMaterial({
    color,
    roughness: extra.roughness ?? 0.6,
    metalness: extra.metalness ?? 0,
    emissive: extra.emissive ?? '#000000',
  });

const MATERIALS = {
  sleigh: material('#c1121f', { roughness: 0.35 }),
  gold: material('#f4c542', { roughness: 0.25, metalness: 0.8 }),
  suit: material('#d62828'),
  fur: material('#fdfdfd', { roughness: 0.9 }),
  skin: material('#f1c27d'),
  belt: material('#1d1d1d'),
  sack: material('#7f5539', { roughness: 0.95 }),
  reindeer: material('#8b5e3c'),
  reindeerLight: material('#d9b38c'),
  antler: material('#e9d8a6'),
  hoof: material('#2b2118'),
  noseRed: material('#ff1f1f', { emissive: '#ff1f1f' }),
  noseBlack: material('#111111'),
  gifts: ['#2a9d8f', '#e76f51', '#8338ec', '#ffbe0b'].map((c) => material(c)),
};

function mesh(geometry: BufferGeometry, mat: MeshStandardMaterial, x = 0, y = 0, z = 0): Mesh {
  const m = new Mesh(geometry, mat);
  m.position.set(x, y, z);
  return m;
}

function createSleighBody(): Group {
  const sleigh = new Group();

  // Perfil lateral (x = largo, y = alto) extruido a lo ancho.
  const profile = new Shape();
  profile.moveTo(-1.2, 0);
  profile.lineTo(1.0, 0);
  profile.quadraticCurveTo(1.55, 0.1, 1.45, 0.75);
  profile.quadraticCurveTo(1.35, 1.0, 1.15, 0.85);
  profile.quadraticCurveTo(1.05, 0.5, 0.6, 0.55);
  profile.lineTo(-0.6, 0.55);
  profile.quadraticCurveTo(-0.9, 0.6, -0.95, 1.2);
  profile.lineTo(-1.3, 1.25);
  profile.quadraticCurveTo(-1.35, 0.4, -1.2, 0);

  const width = 1.1;
  const body = new ExtrudeGeometry(profile, {
    depth: width,
    bevelEnabled: true,
    bevelSize: 0.05,
    bevelThickness: 0.05,
    bevelSegments: 2,
  });
  body.translate(0, 0, -width / 2);
  body.rotateY(-Math.PI / 2);
  sleigh.add(new Mesh(body, MATERIALS.sleigh));

  // Patines dorados que se curvan hacia arriba por delante.
  for (const side of [-0.45, 0.45]) {
    const curve = new CatmullRomCurve3([
      new Vector3(side, -0.25, -1.3),
      new Vector3(side, -0.35, -0.6),
      new Vector3(side, -0.35, 0.8),
      new Vector3(side, -0.15, 1.5),
      new Vector3(side, 0.25, 1.7),
      new Vector3(side, 0.35, 1.5),
    ]);
    sleigh.add(new Mesh(new TubeGeometry(curve, 40, 0.05, 8), MATERIALS.gold));
    for (const z of [-0.8, 0.6]) {
      sleigh.add(mesh(new CylinderGeometry(0.035, 0.035, 0.4, 8), MATERIALS.gold, side, -0.15, z));
    }
  }
  return sleigh;
}

function createSanta(): Group {
  const santa = new Group();
  santa.add(mesh(new CylinderGeometry(0.33, 0.42, 0.75, 16), MATERIALS.suit, 0, 0.9, 0));
  santa.add(mesh(new CylinderGeometry(0.43, 0.43, 0.1, 16), MATERIALS.belt, 0, 0.72, 0));
  santa.add(mesh(new BoxGeometry(0.16, 0.12, 0.04), MATERIALS.gold, 0, 0.72, 0.43));
  santa.add(mesh(new SphereGeometry(0.24, 16, 16), MATERIALS.skin, 0, 1.45, 0));
  const beard = mesh(new ConeGeometry(0.24, 0.45, 16), MATERIALS.fur, 0, 1.2, 0.1);
  beard.rotation.x = Math.PI;
  santa.add(beard);
  santa.add(mesh(new TorusGeometry(0.22, 0.06, 8, 20), MATERIALS.fur, 0, 1.62, 0));
  const hat = mesh(new ConeGeometry(0.22, 0.5, 16), MATERIALS.suit, 0, 1.85, -0.05);
  hat.rotation.x = -0.35;
  santa.add(hat);
  santa.add(mesh(new SphereGeometry(0.08, 10, 10), MATERIALS.fur, 0, 2.05, -0.2));
  // Brazos sujetando las riendas.
  for (const side of [-1, 1]) {
    const arm = mesh(new CapsuleGeometry(0.09, 0.45, 4, 8), MATERIALS.suit, side * 0.38, 1.0, 0.25);
    arm.rotation.x = Math.PI / 2.6;
    santa.add(arm);
    santa.add(mesh(new SphereGeometry(0.1, 8, 8), MATERIALS.fur, side * 0.38, 0.86, 0.55));
  }
  santa.position.set(0, 0, 0.1);
  return santa;
}

function createSack(): Group {
  const sack = new Group();
  const bag = mesh(new SphereGeometry(0.55, 16, 16), MATERIALS.sack, 0, 0.95, -0.75);
  bag.scale.set(1, 1.15, 0.9);
  sack.add(bag);
  MATERIALS.gifts.forEach((mat, i) => {
    const box = mesh(
      new BoxGeometry(0.28, 0.28, 0.28),
      mat,
      -0.25 + i * 0.17,
      1.6 + (i % 2) * 0.1,
      -0.75,
    );
    box.rotation.set(0.3 * i, 0.5 * i, 0);
    sack.add(box);
  });
  return sack;
}

interface Reindeer {
  readonly root: Group;
  readonly legs: Object3D[];
  readonly phase: number;
}

function createReindeer(isRudolph: boolean, phase: number): Reindeer {
  const root = new Group();
  const body = mesh(new CapsuleGeometry(0.22, 0.6, 4, 12), MATERIALS.reindeer, 0, 0, 0);
  body.rotation.x = Math.PI / 2;
  root.add(body);
  root.add(mesh(new SphereGeometry(0.12, 8, 8), MATERIALS.reindeerLight, 0, 0.05, -0.48));

  const neck = mesh(new CylinderGeometry(0.09, 0.12, 0.4, 8), MATERIALS.reindeer, 0, 0.25, 0.42);
  neck.rotation.x = -0.6;
  root.add(neck);
  root.add(mesh(new SphereGeometry(0.15, 12, 12), MATERIALS.reindeer, 0, 0.45, 0.58));
  const snout = mesh(new CapsuleGeometry(0.08, 0.15, 4, 8), MATERIALS.reindeerLight, 0, 0.4, 0.73);
  snout.rotation.x = Math.PI / 2;
  root.add(snout);
  root.add(
    mesh(
      new SphereGeometry(isRudolph ? 0.065 : 0.04, 10, 10),
      isRudolph ? MATERIALS.noseRed : MATERIALS.noseBlack,
      0,
      0.42,
      0.86,
    ),
  );
  if (isRudolph) {
    // La intensidad y el alcance están en unidades del mundo (el trineo se
    // escala a ~0.0075): un brillo rojo suave solo alrededor del trineo.
    const glow = new PointLight('#ff2a2a', 0.0012, 0.08);
    glow.position.set(0, 0.42, 0.95);
    root.add(glow);
  }

  // Astas: un tronco y dos ramas por lado.
  for (const side of [-1, 1]) {
    const antler = new Group();
    antler.add(mesh(new CylinderGeometry(0.02, 0.025, 0.3, 6), MATERIALS.antler, 0, 0.15, 0));
    for (const [y, tilt] of [
      [0.12, 0.8],
      [0.24, 0.6],
    ] as const) {
      const branch = mesh(new CylinderGeometry(0.015, 0.02, 0.14, 6), MATERIALS.antler, 0, y, 0.05);
      branch.rotation.x = tilt;
      antler.add(branch);
    }
    antler.position.set(side * 0.08, 0.56, 0.55);
    antler.rotation.z = -side * 0.5;
    root.add(antler);
  }

  // Patas con el pivote en la cadera para poder animar el galope.
  const legs: Object3D[] = [];
  for (const [x, z] of [
    [-0.12, 0.3],
    [0.12, 0.3],
    [-0.12, -0.3],
    [0.12, -0.3],
  ] as const) {
    const pivot = new Group();
    pivot.position.set(x, -0.1, z);
    pivot.add(mesh(new CylinderGeometry(0.04, 0.035, 0.45, 6), MATERIALS.reindeer, 0, -0.22, 0));
    pivot.add(mesh(new CylinderGeometry(0.045, 0.045, 0.06, 6), MATERIALS.hoof, 0, -0.46, 0));
    root.add(pivot);
    legs.push(pivot);
  }
  return { root, legs, phase };
}

export class SantaSleigh {
  readonly object = new Group();
  private readonly reindeer: Reindeer[] = [];
  private readonly team = new Group();

  constructor() {
    const sleigh = createSleighBody();
    sleigh.add(createSanta(), createSack());
    this.object.add(sleigh);

    // Cuatro parejas y Rudolph al frente.
    const rows = [2.4, 3.7, 5.0, 6.3];
    rows.forEach((z, row) => {
      for (const x of [-0.45, 0.45]) {
        const deer = createReindeer(false, row * 0.9 + (x > 0 ? 0.4 : 0));
        deer.root.position.set(x, 0.5, z);
        this.reindeer.push(deer);
        this.team.add(deer.root);
      }
    });
    const rudolph = createReindeer(true, 4.2);
    rudolph.root.position.set(0, 0.5, 7.6);
    this.reindeer.push(rudolph);
    this.team.add(rudolph.root);
    this.object.add(this.team, this.createReins());
  }

  private createReins(): LineSegments {
    const points: Vector3[] = [];
    const sleighFront = [new Vector3(-0.3, 1.0, 0.6), new Vector3(0.3, 1.0, 0.6)];
    for (const deer of this.reindeer) {
      const harness = deer.root.position.clone().add(new Vector3(0, 0.1, 0.3));
      const from = deer.root.position.x < 0 ? sleighFront[0] : sleighFront[1];
      points.push(from ?? new Vector3(), harness);
    }
    return new LineSegments(
      new BufferGeometry().setFromPoints(points),
      new LineBasicMaterial({ color: '#f4c542' }),
    );
  }

  /** Galope de los renos y ligero balanceo del trineo. `timeSec` es tiempo real. */
  animate(timeSec: number): void {
    for (const deer of this.reindeer) {
      const t = timeSec * 9 + deer.phase;
      deer.root.position.y = 0.5 + Math.sin(t) * 0.08;
      deer.legs.forEach((leg, i) => {
        leg.rotation.x = Math.sin(t + (i < 2 ? 0 : Math.PI)) * 0.6;
      });
    }
    this.object.children[0]?.rotation.set(
      Math.sin(timeSec * 2) * 0.03,
      0,
      Math.sin(timeSec * 1.3) * 0.04,
    );
  }
}
