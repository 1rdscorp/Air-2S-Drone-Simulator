import { describe, expect, it } from 'vitest';
import { LAMP_COLOURS, lampLit } from '../core/lamps';
import { AIR_2S_SPECS, LIGHTS_CHOSEN } from './air2s.config';
import { bottomLamp, bottomLight, DroneLights, navigationLamps } from './droneLights';
import { FLIGHT_PHASES } from './droneState';

describe('the navigation lights', () => {
  const lamps = navigationLamps();

  it('are red in front on both sides and green at the back, and lit by day too', () => {
    const red = lamps.filter((lamp) => lamp.color === LAMP_COLOURS.red);
    const green = lamps.filter((lamp) => lamp.color === LAMP_COLOURS.green);

    expect(red).toHaveLength(2);
    expect(green).toHaveLength(1);
    // The nose points to -z.
    expect(red.every((lamp) => lamp.z < 0)).toBe(true);
    expect(red.map((lamp) => Math.sign(lamp.x)).sort()).toEqual([-1, 1]);
    expect(green[0]?.z).toBeGreaterThan(0);
    expect(green[0]?.x).toBe(0);
    expect(lamps.every((lamp) => lamp.always)).toBe(true);
  });

  it('sit on the aircraft, not beside it', () => {
    const { length, width, height } = AIR_2S_SPECS.sizeUnfoldedM;
    for (const lamp of [...lamps, bottomLamp()]) {
      expect(Math.abs(lamp.x)).toBeLessThanOrEqual(width / 2);
      expect(Math.abs(lamp.z)).toBeLessThanOrEqual(length / 2 + 0.01);
      expect(lamp.y).toBeGreaterThanOrEqual(0);
      expect(lamp.y).toBeLessThanOrEqual(height);
    }
  });

  it('blink at the back only', () => {
    const [left, , rear] = lamps;
    const lit = new Set<number>();
    for (let time = 0; time < LIGHTS_CHOSEN.rearBlinkPeriod; time += 0.05) {
      expect(left && lampLit(left, time)).toBe(1);
      lit.add(rear ? lampLit(rear, time) : -1);
    }
    expect([...lit].sort()).toEqual([0, 1]);
  });
});

describe('the light underneath', () => {
  it('is off by day at any height', () => {
    for (const height of [0, 1, 4, 20]) {
      expect(bottomLight('flying', height, 0).on).toBe(0);
      expect(bottomLight('flying', height, 0).strength).toBe(0);
    }
  });

  it('is on in the dark near the surface and off higher up', () => {
    expect(bottomLight('flying', 0.5, 1).on).toBe(1);
    expect(bottomLight('flying', LIGHTS_CHOSEN.bottomLightBelow - 0.1, 1).on).toBe(1);
    const fading = bottomLight('flying', LIGHTS_CHOSEN.bottomLightBelow + 0.5, 1).on;
    expect(fading).toBeGreaterThan(0);
    expect(fading).toBeLessThan(1);
    expect(bottomLight('flying', 7, 1).on).toBe(0);
    expect(bottomLight('flying', 120, 1).on).toBe(0);
  });

  it('is on only while the motors run', () => {
    for (const phase of FLIGHT_PHASES) {
      const running = phase !== 'motorsOff' && phase !== 'crashed';
      expect(bottomLight(phase, 1, 1).on, phase).toBe(running ? 1 : 0);
    }
  });

  it('throws a pool that widens and weakens with the height', () => {
    const low = bottomLight('landing', 0.5, 1);
    const high = bottomLight('landing', 4, 1);

    expect(high.radius).toBeGreaterThan(low.radius * 2);
    expect(high.strength).toBeLessThan(low.strength / 2);
    // Standing on the ground there is still a small pool, and under the ground no nonsense.
    expect(bottomLight('idle', 0, 1).radius).toBeGreaterThan(0.1);
    expect(bottomLight('idle', -0.2, 1)).toEqual(bottomLight('idle', 0, 1));
  });
});

describe('the lights as they are drawn', () => {
  it('puts the pool on the surface below the aircraft, as wide as the light says', () => {
    const lights = new DroneLights();
    const light = bottomLight('flying', 2, 1);

    lights.update(3, 'flying', { x: 12, z: -7, surface: 40, height: 2 }, 1);

    expect(lights.onGround.visible).toBe(true);
    expect(lights.onGround.position.toArray()).toEqual([12, 40, -7]);
    expect(lights.onGround.scale.x).toBeCloseTo(light.radius, 9);
    expect(lights.onGround.scale.z).toBeCloseTo(light.radius, 9);

    lights.update(3, 'flying', { x: 12, z: -7, surface: 40, height: 2 }, 0);
    expect(lights.onGround.visible).toBe(false);
    lights.update(3, 'flying', { x: 12, z: -7, surface: 40, height: 30 }, 1);
    expect(lights.onGround.visible).toBe(false);
    lights.dispose();
  });

  it('has the lights on the aircraft and the pool apart from it', () => {
    const lights = new DroneLights();

    expect(lights.onAircraft.children).toHaveLength(2);
    expect(lights.onGround.children).toHaveLength(1);
    lights.dispose();
    expect(lights.onAircraft.children).toHaveLength(0);
    expect(lights.onGround.children).toHaveLength(0);
  });
});
