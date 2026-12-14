/**
 * Relojes intercambiables (patrón Strategy). La escena pregunta "¿qué hora es?"
 * sin saber si el viaje se ve en vivo o en una simulación acelerada.
 */
export interface Clock {
  /** Instante actual del viaje, en ms UTC. */
  now(): number;
}

export class RealClock implements Clock {
  constructor(private readonly source: () => number = Date.now) {}

  now(): number {
    return this.source();
  }
}

/**
 * Reproduce el intervalo [start, end] comprimido en `durationMs` de tiempo real,
 * en bucle. Se puede pausar y mover a una posición concreta (0..1).
 */
export class SimulatedClock implements Clock {
  private progressAtAnchor = 0;
  private anchorRealTime: number;
  private paused = false;

  constructor(
    private readonly start: number,
    private readonly end: number,
    private durationMs: number,
    private readonly realNow: () => number = () => performance.now(),
  ) {
    this.anchorRealTime = realNow();
  }

  /** Avance actual en el intervalo (0..1). */
  progress(): number {
    if (this.paused) return this.progressAtAnchor;
    const elapsed = this.realNow() - this.anchorRealTime;
    return (this.progressAtAnchor + elapsed / this.durationMs) % 1;
  }

  now(): number {
    return this.start + (this.end - this.start) * this.progress();
  }

  seek(progress: number): void {
    this.progressAtAnchor = Math.min(0.9999, Math.max(0, progress));
    this.anchorRealTime = this.realNow();
  }

  setDuration(durationMs: number): void {
    this.seek(this.progress());
    this.durationMs = durationMs;
  }

  setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    this.seek(this.progress());
    this.paused = paused;
  }

  isPaused(): boolean {
    return this.paused;
  }
}
