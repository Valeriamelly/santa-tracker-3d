import { byId } from './dom';

export type TimeMode = 'simulation' | 'live';

export interface TimeControlsHandlers {
  onModeChange(mode: TimeMode): void;
  onPauseChange(paused: boolean): void;
  onDurationChange(durationMs: number): void;
  onSeek(progress: number): void;
  onFollowChange(following: boolean): void;
}

/** Barra inferior: modo, pausa, duración de la simulación, línea de tiempo y cámara. */
export class TimeControls {
  private readonly modeButtons: HTMLButtonElement[];
  private readonly playToggle = byId<HTMLButtonElement>('play-toggle');
  private readonly speed = byId<HTMLSelectElement>('speed');
  private readonly timeline = byId<HTMLInputElement>('timeline');
  private readonly follow = byId<HTMLInputElement>('follow');
  private readonly timeLabel = byId('journey-time');
  private paused = false;
  private scrubbing = false;

  constructor(handlers: TimeControlsHandlers) {
    this.modeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-mode]')];
    for (const button of this.modeButtons) {
      button.addEventListener('click', () =>
        handlers.onModeChange(button.dataset.mode as TimeMode),
      );
    }
    this.playToggle.addEventListener('click', () => {
      this.setPaused(!this.paused);
      handlers.onPauseChange(this.paused);
    });
    this.speed.addEventListener('change', () =>
      handlers.onDurationChange(Number(this.speed.value)),
    );
    this.timeline.addEventListener('input', () => {
      this.scrubbing = true;
      handlers.onSeek(Number(this.timeline.value) / Number(this.timeline.max));
    });
    this.timeline.addEventListener('change', () => {
      this.scrubbing = false;
    });
    this.follow.addEventListener('change', () => handlers.onFollowChange(this.follow.checked));
  }

  durationMs(): number {
    return Number(this.speed.value);
  }

  setMode(mode: TimeMode, liveAvailable: boolean): void {
    for (const button of this.modeButtons) {
      const active = button.dataset.mode === mode;
      button.setAttribute('aria-checked', String(active));
      if (button.dataset.mode === 'live') {
        button.disabled = !liveAvailable;
        button.title = liveAvailable
          ? ''
          : 'Disponible durante el viaje real (24 y 25 de diciembre)';
      }
    }
    const simulated = mode === 'simulation';
    this.playToggle.disabled = !simulated;
    this.speed.disabled = !simulated;
    this.timeline.disabled = !simulated;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.playToggle.textContent = paused ? '▶' : '⏸';
    this.playToggle.setAttribute('aria-label', paused ? 'Reanudar' : 'Pausar');
  }

  setFollowing(following: boolean): void {
    this.follow.checked = following;
  }

  /** Refleja el avance (0..1) y la hora UTC del viaje. */
  update(progress: number, label: string): void {
    if (!this.scrubbing)
      this.timeline.value = String(Math.round(progress * Number(this.timeline.max)));
    if (this.timeLabel.textContent !== label) this.timeLabel.textContent = label;
  }
}
