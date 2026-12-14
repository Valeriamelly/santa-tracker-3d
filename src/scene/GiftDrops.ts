import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';

const FALL_DURATION_MS = 1400;
const MAX_ACTIVE_GIFTS = 48;
const WRAP_COLORS = ['#e63946', '#2a9d8f', '#8338ec', '#ffbe0b', '#3a86ff', '#fb5607'];

interface ActiveGift {
  readonly mesh: Group;
  readonly from: Vector3;
  readonly to: Vector3;
  readonly startedAt: number;
  readonly spin: Vector3;
  readonly onLanded: () => void;
}

function createGiftMesh(color: string): Group {
  const gift = new Group();
  gift.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color, roughness: 0.5 })));
  const ribbon = new MeshStandardMaterial({ color: '#fff3b0', roughness: 0.3, metalness: 0.4 });
  gift.add(new Mesh(new BoxGeometry(1.04, 1.04, 0.2), ribbon));
  gift.add(new Mesh(new BoxGeometry(0.2, 1.04, 1.04), ribbon));
  gift.scale.setScalar(0.014);
  return gift;
}

/**
 * Regalos que caen desde el trineo hasta el país. Usa un "pool" de mallas
 * reutilizables para no crear y destruir objetos en cada entrega.
 */
export class GiftDrops {
  readonly object = new Group();
  private readonly pool: Group[] = [];
  private readonly active: ActiveGift[] = [];

  constructor() {
    for (let i = 0; i < MAX_ACTIVE_GIFTS; i++) {
      const gift = createGiftMesh(WRAP_COLORS[i % WRAP_COLORS.length] ?? '#e63946');
      gift.visible = false;
      this.pool.push(gift);
      this.object.add(gift);
    }
  }

  /** Lanza un regalo. Si no quedan mallas libres (simulación muy rápida) se entrega al instante. */
  drop(from: Vector3, to: Vector3, nowMs: number, onLanded: () => void): void {
    const mesh = this.pool.pop();
    if (!mesh) {
      onLanded();
      return;
    }
    mesh.visible = true;
    mesh.position.copy(from);
    this.active.push({
      mesh,
      from: from.clone(),
      to: to.clone(),
      startedAt: nowMs,
      spin: new Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      onLanded,
    });
  }

  update(nowMs: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const gift = this.active[i];
      if (!gift) continue;
      const t = Math.min(1, (nowMs - gift.startedAt) / FALL_DURATION_MS);
      // Caída acelerada (t²) con un pequeño arco hacia fuera al principio.
      const eased = t * t;
      gift.mesh.position.lerpVectors(gift.from, gift.to, eased);
      gift.mesh.position.multiplyScalar(1 + Math.sin(Math.PI * t) * 0.03);
      gift.mesh.rotation.set(gift.spin.x * t, gift.spin.y * t, gift.spin.z * t);
      if (t >= 1) {
        gift.mesh.visible = false;
        this.pool.push(gift.mesh);
        this.active.splice(i, 1);
        gift.onLanded();
      }
    }
  }

  /** Cancela todos los regalos en el aire (por ejemplo, al saltar en la línea de tiempo). */
  clear(): void {
    for (const gift of this.active) {
      gift.mesh.visible = false;
      this.pool.push(gift.mesh);
    }
    this.active.length = 0;
  }
}
