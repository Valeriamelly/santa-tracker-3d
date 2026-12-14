import { describe, expect, it } from 'vitest';
import { countdownTo } from '../src/domain/countdown';

describe('countdownTo', () => {
  it('descompone el tiempo restante', () => {
    const now = Date.UTC(2026, 11, 14, 0, 0, 0);
    const target = Date.UTC(2026, 11, 25, 1, 2, 3);
    expect(countdownTo(target, now)).toEqual({
      days: 11,
      hours: 1,
      minutes: 2,
      seconds: 3,
      done: false,
    });
  });

  it('se queda en cero cuando el objetivo ya pasó', () => {
    expect(countdownTo(0, 1000)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0, done: true });
  });
});
