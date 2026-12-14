import { countdownTo } from '../domain/countdown';
import { el } from './dom';

const LABELS = ['días', 'horas', 'min', 'seg'] as const;

/** Cuenta regresiva hasta la medianoche del 25 de diciembre en la zona horaria del visitante. */
export class CountdownPanel {
  private readonly values: HTMLElement[];
  private lastRendered = '';

  constructor(
    private readonly root: HTMLElement,
    note: HTMLElement,
    private readonly targetUtc: number,
    visitorTimeZone: string,
  ) {
    this.values = LABELS.map(() => el('span', { className: 'countdown__value', text: '--' }));
    root.replaceChildren(
      ...LABELS.map((label, i) =>
        el('div', { className: 'countdown__cell' }, [
          this.values[i],
          el('span', { className: 'countdown__label', text: label }),
        ]),
      ),
    );
    note.textContent = `Hasta la medianoche del 25 de diciembre en tu zona horaria (${visitorTimeZone}).`;
  }

  /** Actualiza los números y devuelve si la cuenta regresiva ya terminó. */
  update(nowUtc: number): boolean {
    const c = countdownTo(this.targetUtc, nowUtc);
    const key = `${c.days}:${c.hours}:${c.minutes}:${c.seconds}`;
    if (key === this.lastRendered) return c.done;
    this.lastRendered = key;

    if (c.done) {
      this.root.classList.add('countdown--done');
      this.root.replaceChildren('🎁 ¡Feliz Navidad! 🎁');
      return true;
    }
    [c.days, c.hours, c.minutes, c.seconds].forEach((value, i) => {
      const node = this.values[i];
      if (node) node.textContent = String(value).padStart(2, '0');
    });
    return false;
  }
}
