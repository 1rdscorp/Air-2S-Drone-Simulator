import type { SolidBox, SolidRound } from './solidGrid';

/**
 * The two things of the city that are not ordinary buildings, as plain numbers: the
 * landmark tower and a bridge over the river. This file says how big they are and what
 * of them is solid; `cityView.ts` draws them from the same numbers.
 */

/**
 * The landmark tower: a round hall at its foot, a slim shaft, a pod with a level roof
 * to land on, a thinner shaft above it and a mast. Radii in metres, heights in metres
 * above its ground.
 */
export const LANDMARK = {
  hall: { radius: 20, top: 9 },
  /** The shaft, as it is drawn: its radius at the ground and where it meets the pod. */
  shaft: { foot: 8.5, neck: 5.5 },
  /** The pod: where its underside begins to widen, where it is full width, and its roof. */
  pod: { radius: 15, from: 146, full: 156, top: 168 },
  upper: { radius: 4.5, top: 204 },
  mast: { radius: 1, top: 262 },
} as const;

/**
 * What of the landmark is solid, seen from above: four discs, one inside the other. The
 * shaft is hidden under the pod.
 */
export function landmarkSolids(place: { x: number; z: number }, ground: number): SolidRound[] {
  const { hall, pod, upper, mast } = LANDMARK;
  return [hall, pod, upper, mast].map((part) => ({
    x: place.x,
    z: place.z,
    radius: part.radius,
    top: ground + part.top,
  }));
}

/**
 * A road bridge: a level deck at the height of the streets, on two piers that stand in
 * the river, with a walkway and a railing on either side and lamps along the railings.
 * Lengths in metres; heights are above the deck, depths below it.
 */
export const BRIDGE = {
  length: 116,
  /** Half the width of the deck: the road and the two walkways. */
  halfWidth: 13.5,
  thickness: 1.5,
  rail: { height: 1.1, thick: 0.3 },
  /** The piers: how far each stands from the middle, how thick, and how far down they are drawn. */
  piers: { at: 20, thick: 3, foot: 11 },
  /** The ends of the bridge rest on these blocks: how long, and how far down they are drawn. */
  abutment: { length: 13, foot: 9 },
  /** Lamp posts on both railings: the first from each end, the gap, their top, their thickness. */
  lamps: { first: 10, every: 24, top: 7.5, thick: 0.3 },
} as const;

/** A box that is drawn in one plain colour. Heights in the world, in metres. */
export interface PlainBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  base: number;
  top: number;
  /** Colour as a hex number. */
  colour: number;
  /** What it is, for the tests. */
  part: string;
  /** Whether the aircraft can stand on it or fly into it; the rest is under something solid. */
  solid: boolean;
}

const CONCRETE = 0xb9b6ad;
const DARK_CONCRETE = 0x8d8a83;
const RAIL = 0x4a5058;
const LANTERN = 0xf2ead2;

/** How far along the bridge the lamp posts stand, from its middle, in metres. */
export function bridgeLamps(): number[] {
  const { length, lamps } = BRIDGE;
  const spots: number[] = [];
  for (
    let along = -length / 2 + lamps.first;
    along <= length / 2 - lamps.first;
    along += lamps.every
  ) {
    spots.push(along);
  }
  return spots;
}

/**
 * Everything a bridge is made of, as boxes. The bridge runs north-south and has its
 * middle at `place`; `deck` is the height of its road.
 */
export function bridgeParts(place: { x: number; z: number }, deck: number): PlainBox[] {
  const { length, halfWidth, thickness, rail, piers, abutment, lamps } = BRIDGE;
  const north = place.z - length / 2;
  const south = place.z + length / 2;
  const west = place.x - halfWidth;
  const east = place.x + halfWidth;
  const parts: PlainBox[] = [
    {
      part: 'deck',
      minX: west,
      maxX: east,
      minZ: north,
      maxZ: south,
      base: deck - thickness,
      top: deck,
      colour: CONCRETE,
      solid: true,
    },
  ];
  for (const side of [-1, 1]) {
    // A railing along each side of the deck.
    const edge = place.x + side * halfWidth;
    parts.push({
      part: 'rail',
      minX: Math.min(edge, edge - side * rail.thick),
      maxX: Math.max(edge, edge - side * rail.thick),
      minZ: north,
      maxZ: south,
      base: deck,
      top: deck + rail.height,
      colour: RAIL,
      solid: true,
    });
    for (const along of bridgeLamps()) {
      const z = place.z + along;
      const x = edge - (side * rail.thick) / 2;
      parts.push({
        part: 'lamp-post',
        minX: x - lamps.thick / 2,
        maxX: x + lamps.thick / 2,
        minZ: z - lamps.thick / 2,
        maxZ: z + lamps.thick / 2,
        base: deck,
        top: deck + lamps.top,
        colour: RAIL,
        solid: true,
      });
      // The lantern. Its light is one of `cityLamps`.
      parts.push({
        part: 'lantern',
        minX: x - lamps.thick * 1.4,
        maxX: x + lamps.thick * 1.4,
        minZ: z - lamps.thick * 1.4,
        maxZ: z + lamps.thick * 1.4,
        base: deck + lamps.top - 0.5,
        top: deck + lamps.top,
        colour: LANTERN,
        solid: false,
      });
    }
    // A pier in the river, and the block the end of the bridge rests on.
    const pier = place.z + side * piers.at;
    parts.push({
      part: 'pier',
      minX: west + 1,
      maxX: east - 1,
      minZ: pier - piers.thick / 2,
      maxZ: pier + piers.thick / 2,
      base: deck - piers.foot,
      top: deck - thickness,
      colour: DARK_CONCRETE,
      solid: true,
    });
    const end = side < 0 ? north : south;
    parts.push({
      part: 'abutment',
      minX: west,
      maxX: east,
      minZ: Math.min(end, end - side * abutment.length),
      maxZ: Math.max(end, end - side * abutment.length),
      base: deck - abutment.foot,
      top: deck - thickness,
      colour: DARK_CONCRETE,
      solid: true,
    });
  }
  return parts;
}

/**
 * What of a bridge is solid: its deck with the railings and lamp posts on it, and below
 * it the piers and the blocks its ends rest on. Between those there is room under the
 * deck: the piers and the blocks reach down into the ground, the rest has an underside.
 */
export function bridgeSolids(place: { x: number; z: number }, deck: number): SolidBox[] {
  return bridgeParts(place, deck)
    .filter((part) => part.solid)
    .map(({ minX, maxX, minZ, maxZ, top, base, part }) =>
      part === 'pier' || part === 'abutment'
        ? { minX, maxX, minZ, maxZ, top }
        : { minX, maxX, minZ, maxZ, top, bottom: base },
    );
}
