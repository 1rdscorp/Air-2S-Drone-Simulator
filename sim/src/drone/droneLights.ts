import { Group } from 'three';
import { LAMP_COLOURS, type Lamp, Lamps } from '../core/lamps';
import { AIR_2S_SPECS, LIGHTS_CHOSEN } from './air2s.config';
import { MOTOR_OFFSET } from './droneModel';
import { type FlightPhase, motorsRunning } from './droneState';

/**
 * The aircraft's lights: a red one under each front arm, a green one at the back that
 * blinks, and a white one underneath that comes on near the ground in the dark and
 * throws a pool of light on what is below. What is lit is worked out here as plain
 * numbers; `DroneLights` draws it. Lights never change the flight.
 */

const { length: LENGTH } = AIR_2S_SPECS.sizeUnfoldedM;

/** The lights that are always on, in the model's own coordinates (nose towards -z). */
export function navigationLamps(): Lamp[] {
  const front = { color: LAMP_COLOURS.red, size: 0.045, power: 1.1, always: true };
  return [
    { x: -MOTOR_OFFSET.x, y: 0.012, z: -MOTOR_OFFSET.z, ...front },
    { x: MOTOR_OFFSET.x, y: 0.012, z: -MOTOR_OFFSET.z, ...front },
    {
      x: 0,
      y: 0.04,
      z: LENGTH / 2 + 0.002,
      color: LAMP_COLOURS.green,
      size: 0.036,
      power: 0.9,
      always: true,
      period: LIGHTS_CHOSEN.rearBlinkPeriod,
      lit: LIGHTS_CHOSEN.rearBlinkLit,
    },
  ];
}

/** The light underneath, in the model's own coordinates. */
export function bottomLamp(): Lamp {
  return { x: 0, y: 0.014, z: 0.02, color: LAMP_COLOURS.white, size: 0.07, power: 1.6 };
}

export interface BottomLight {
  /** How far it is on, 0 to 1. */
  on: number;
  /** The pool of light on the surface below: its radius in metres and how strong it is. */
  radius: number;
  strength: number;
}

/**
 * The light underneath at a moment: on while the motors run, it is dark (`lampsOn`, 0 by
 * day and 1 at night) and the surface below is near. The pool widens and weakens with
 * the height above that surface.
 */
export function bottomLight(phase: FlightPhase, height: number, lampsOn: number): BottomLight {
  const { bottomLightBelow, bottomLightFade, bottomLightFromDark, bottomLightHalfAngleDeg } =
    LIGHTS_CHOSEN;
  const above = Math.max(0, height);
  const near = Math.min(
    1,
    Math.max(0, (bottomLightBelow + bottomLightFade - above) / bottomLightFade),
  );
  const dark = lampsOn >= bottomLightFromDark ? 1 : 0;
  const running = motorsRunning(phase) ? 1 : 0;
  const on = near * dark * running;
  return {
    on,
    radius: 0.25 + above * Math.tan((bottomLightHalfAngleDeg * Math.PI) / 180),
    strength: (on * 4.5) / (0.6 + above),
  };
}

/** Draws the aircraft's lights. `onAircraft` goes into the model; `onGround` into the scene. */
export class DroneLights {
  readonly onAircraft = new Group();
  readonly onGround = new Group();
  private readonly navigation = new Lamps(navigationLamps(), 'drone-lights');
  private readonly bottom = new Lamps([bottomLamp()], 'drone-bottom-light');
  /** A lamp that is only its pool: the light on the ground. */
  private readonly pool = new Lamps(
    [
      {
        x: 0,
        y: 0,
        z: 0,
        color: LAMP_COLOURS.white,
        size: 0.01,
        power: 0,
        pool: { radius: 1, y: 0 },
      },
    ],
    'drone-light-pool',
  );

  constructor() {
    this.onAircraft.name = 'drone-lights';
    this.onAircraft.add(this.navigation.object, this.bottom.object);
    this.onGround.name = 'drone-light-on-ground';
    this.onGround.add(this.pool.object);
    this.navigation.update(0, 1);
  }

  /**
   * Sets the moment. `x`, `z` is where the aircraft is, `surface` the height of what lies
   * below it (land, a roof or water) and `height` how far the aircraft is above that.
   */
  update(
    time: number,
    phase: FlightPhase,
    spot: { x: number; z: number; surface: number; height: number },
    lampsOn: number,
  ): void {
    this.navigation.update(time, 1);
    const light = bottomLight(phase, spot.height, lampsOn);
    this.bottom.update(time, light.on);
    this.onGround.visible = light.on > 0;
    this.onGround.position.set(spot.x, spot.surface, spot.z);
    this.onGround.scale.set(light.radius, 1, light.radius);
    this.pool.update(time, light.strength);
  }

  dispose(): void {
    this.navigation.dispose();
    this.bottom.dispose();
    this.pool.dispose();
  }
}
