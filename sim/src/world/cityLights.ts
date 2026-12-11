import { bridgeParts, LANDMARK } from './cityMarks';
import type { CityPlan, RoadPiece } from './cityPlan';
import { LAMP_COLOURS, type Lamp } from '../core/lamps';
import type { SolidRound } from './solidGrid';

/**
 * The lights of the city as plain numbers: where the street lamps stand, and every lamp
 * that is lit at night (street lamps, the lanterns of the bridges, the red lights on the
 * landmark and on high roofs). Lit windows are the walls' own business (`buildingMaterial.ts`).
 */

/**
 * A street lamp: a post on the pavement with an arm that holds the lamp over the road.
 * Lengths in metres. A lamp stands every `every` metres, by turns left and right of a
 * street and on both sides of an avenue.
 */
export const STREET_LAMP = {
  every: 44,
  /** No lamp nearer than this to the end of a stretch of road, where the crossing is. */
  fromEnd: 9,
  /** The post stands this far behind the kerb, and is this thick. */
  fromKerb: 0.9,
  thick: 0.22,
  /** The lamp hangs this high, at the end of an arm this long. */
  height: 8.5,
  arm: 2.6,
  /** The light it throws on the street: its radius. */
  pool: 14,
} as const;

/** Roofs higher than this above the streets carry a red light. */
export const ROOF_LIGHT_FROM_M = 60;

export interface StreetLamp {
  /** The foot of the post. */
  x: number;
  z: number;
  /** The way its arm points, towards the middle of the road: a unit step along x or z. */
  armX: number;
  armZ: number;
}

/** Where the street lamps stand: along every stretch of road that is not on a bridge. */
export function streetLamps(roads: readonly RoadPiece[]): StreetLamp[] {
  const { every, fromEnd, fromKerb } = STREET_LAMP;
  const lamps: StreetLamp[] = [];
  let turn = 0;
  for (const road of roads) {
    if (road.kind !== 'road' || road.bridge) {
      continue;
    }
    const alongZ = road.along === 'z';
    const from = alongZ ? road.minZ : road.minX;
    const length = (alongZ ? road.maxZ : road.maxX) - from;
    const room = length - 2 * fromEnd;
    if (room < 0) {
      continue;
    }
    const count = Math.floor(room / every) + 1;
    const first = from + (length - (count - 1) * every) / 2;
    const [kerbLow, kerbHigh] = alongZ ? [road.minX, road.maxX] : [road.minZ, road.maxZ];
    for (let i = 0; i < count; i++) {
      const along = first + i * every;
      // -1 is the side of lower x (or z), +1 the other.
      const sides = road.avenue ? [-1, 1] : [turn++ % 2 === 0 ? -1 : 1];
      for (const side of sides) {
        const across = side < 0 ? kerbLow - fromKerb : kerbHigh + fromKerb;
        lamps.push(
          alongZ
            ? { x: across, z: along, armX: -side, armZ: 0 }
            : { x: along, z: across, armX: 0, armZ: -side },
        );
      }
    }
  }
  return lamps;
}

/** The posts of the street lamps as what is solid, seen from above. */
export function streetLampSolids(lamps: readonly StreetLamp[], ground: number): SolidRound[] {
  return lamps.map((lamp) => ({
    x: lamp.x,
    z: lamp.z,
    radius: STREET_LAMP.thick / 2,
    top: ground + STREET_LAMP.height,
  }));
}

/** Every lamp of the city that is lit at night. `ground` is the height of the streets. */
export function cityLamps(
  plan: Pick<CityPlan, 'bridges' | 'landmark' | 'boxes'>,
  street: readonly StreetLamp[],
  ground: number,
): Lamp[] {
  const lamps: Lamp[] = [];
  const { height, arm, fromKerb, pool } = STREET_LAMP;
  for (const lamp of street) {
    lamps.push({
      x: lamp.x + lamp.armX * arm,
      y: ground + height - 0.2,
      z: lamp.z + lamp.armZ * arm,
      color: LAMP_COLOURS.street,
      size: 1.3,
      // The pool reaches the pavement behind the post as well.
      pool: { radius: pool + fromKerb, y: ground },
    });
  }
  for (const bridge of plan.bridges) {
    for (const part of bridgeParts(bridge, ground)) {
      if (part.part === 'lantern') {
        lamps.push({
          x: (part.minX + part.maxX) / 2,
          y: (part.base + part.top) / 2,
          z: (part.minZ + part.maxZ) / 2,
          color: LAMP_COLOURS.white,
          size: 1.1,
          pool: { radius: 10, y: ground, strength: 0.8 },
        });
      }
    }
  }
  // The landmark: a flashing red light on the mast, steady ones below it and round the pod.
  const { x, z } = plan.landmark;
  const { mast, upper, pod } = LANDMARK;
  lamps.push({
    x,
    y: ground + mast.top + 0.5,
    z,
    color: LAMP_COLOURS.red,
    size: 3.2,
    power: 2.2,
    period: 2,
    lit: 0.5,
  });
  for (const [dx, dz] of [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const) {
    lamps.push(
      {
        x: x + dx * (upper.radius + 0.2),
        y: ground + upper.top,
        z: z + dz * (upper.radius + 0.2),
        color: LAMP_COLOURS.red,
        size: 1.6,
        power: 1.4,
      },
      {
        x: x + dx * (pod.radius + 0.2),
        y: ground + pod.full,
        z: z + dz * (pod.radius + 0.2),
        color: LAMP_COLOURS.white,
        size: 1.4,
      },
    );
  }
  // High roofs: a red light on the north-east corner.
  for (const box of plan.boxes) {
    if (box.style === 'plain' || box.top - ground < ROOF_LIGHT_FROM_M) {
      continue;
    }
    // Only the top of a tower carries it: skip a part with another part standing on it.
    const covered = plan.boxes.some(
      (other) =>
        other !== box &&
        other.style !== 'plain' &&
        other.base >= box.top - 0.01 &&
        other.minX < box.maxX &&
        other.maxX > box.minX &&
        other.minZ < box.maxZ &&
        other.maxZ > box.minZ,
    );
    if (!covered) {
      lamps.push({
        x: box.maxX - 0.6,
        y: box.top + 1.2,
        z: box.minZ + 0.6,
        color: LAMP_COLOURS.red,
        size: 1.5,
        power: 1.3,
      });
    }
  }
  return lamps;
}
