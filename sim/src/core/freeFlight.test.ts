import { describe, expect, it } from 'vitest';
import { FREE_FLIGHT_RULES, flightRules, freeFlightMessage } from './freeFlight';

const REAL = { drain: 1, signalRange: 12_000, avoidance: 'brake' } as const;
const NONE = { drain: false, signalRange: false, avoidance: false };

describe('the rules a flight is flown by', () => {
  it('are the real ones with free flight off', () => {
    expect(flightRules(false, REAL, NONE)).toEqual(REAL);
  });

  it('are none with free flight on: no drain, no end to the signal, no sensors', () => {
    expect(flightRules(true, REAL, NONE)).toEqual({
      drain: 0,
      signalRange: Infinity,
      avoidance: 'off',
    });
    expect(FREE_FLIGHT_RULES.drain).toBe(0);
  });

  it('leave alone what the address of the page asks for', () => {
    expect(flightRules(true, { ...REAL, drain: 20 }, { ...NONE, drain: true })).toEqual({
      drain: 20,
      signalRange: Infinity,
      avoidance: 'off',
    });
    expect(
      flightRules(true, { ...REAL, signalRange: 300 }, { ...NONE, signalRange: true }),
    ).toEqual({
      drain: 0,
      signalRange: 300,
      avoidance: 'off',
    });
    expect(
      flightRules(true, { ...REAL, avoidance: 'bypass' }, { ...NONE, avoidance: true }).avoidance,
    ).toBe('bypass');
  });

  it('give back a copy, not the rules handed in', () => {
    const rules = flightRules(false, REAL, NONE);
    expect(rules).not.toBe(REAL);
  });

  it('say in words what is switched on and off', () => {
    expect(freeFlightMessage(true)).toMatch(/^Free flight/);
    expect(freeFlightMessage(false)).toMatch(/^Real flight/);
  });
});
