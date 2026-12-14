import { describe, expect, it } from 'vitest';
import { SimulatedClock } from '../src/core/clock';

describe('SimulatedClock', () => {
  it('recorre el intervalo comprimido y vuelve a empezar', () => {
    let real = 0;
    const clock = new SimulatedClock(1000, 2000, 100, () => real);
    expect(clock.now()).toBe(1000);
    real = 50;
    expect(clock.now()).toBe(1500);
    real = 150;
    expect(clock.now()).toBe(1500);
  });

  it('se congela en pausa y permite saltar', () => {
    let real = 0;
    const clock = new SimulatedClock(0, 100, 100, () => real);
    clock.setPaused(true);
    real = 30;
    expect(clock.now()).toBe(0);
    clock.seek(0.25);
    expect(clock.now()).toBe(25);
  });
});
