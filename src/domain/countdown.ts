export interface Countdown {
  readonly days: number;
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
  /** True cuando el instante objetivo ya pasó. */
  readonly done: boolean;
}

/** Descompone el tiempo que falta hasta `targetUtc` en días, horas, minutos y segundos. */
export function countdownTo(targetUtc: number, nowUtc: number): Countdown {
  const remaining = Math.max(0, targetUtc - nowUtc);
  const totalSeconds = Math.floor(remaining / 1000);
  return {
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3_600),
    minutes: Math.floor((totalSeconds % 3_600) / 60),
    seconds: totalSeconds % 60,
    done: remaining === 0,
  };
}
