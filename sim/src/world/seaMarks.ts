import { LAMP_COLOURS, type Lamp } from '../core/lamps';
import type { BuoyKind } from './oceanLand';
import { type Wave, waveHeight, waveSlope } from './water/waves';

/**
 * What stands in and on the sea, as plain numbers: a lighthouse, a ship at anchor and
 * buoys. This file says how big they are, how the ship and the buoys ride the swell, and
 * how high the top of each is over any spot. The simulation asks it; `seaMarksView.ts`
 * draws exactly what it says.
 */

/**
 * The lighthouse, in metres above the ground it stands on. A round tower that gets
 * narrower towards the top, a gallery with a parapet, the lantern and its roof; beside
 * it the keeper's house.
 */
export const LIGHTHOUSE = {
  plinth: { radius: 5.1, top: 1.2 },
  tower: { bottomRadius: 3.6, topRadius: 2.5, top: 20 },
  gallery: { radius: 3.45, floor: 0.35, parapet: 0.9 },
  lantern: { radius: 1.9, height: 3.25 },
  roof: { radius: 2.25, height: 1.9, ball: 0.3 },
  /** The house: its middle (ahead of and to the right of the tower's door), size and roof. */
  house: { ahead: -1, right: 10.5, length: 7, width: 5, wall: 3, ridge: 4.7, eaves: 0.4 },
} as const;

/** Height of the gallery floor's top, the parapet's top and the tip of the roof, above the ground. */
export const LIGHTHOUSE_GALLERY_M = LIGHTHOUSE.tower.top + LIGHTHOUSE.gallery.floor;
const PARAPET_TOP_M = LIGHTHOUSE_GALLERY_M + LIGHTHOUSE.gallery.parapet;
const LANTERN_TOP_M = LIGHTHOUSE_GALLERY_M + LIGHTHOUSE.lantern.height;
export const LIGHTHOUSE_TOP_M = LANTERN_TOP_M + LIGHTHOUSE.roof.height + LIGHTHOUSE.roof.ball * 2;

/**
 * The ship: a small coaster. Lengths in metres; `x` runs from the stern (negative) to the
 * bow, `z` to starboard, heights are above the waterline of the ship at rest.
 */
export const SHIP = {
  stern: -22,
  bow: 22,
  halfBeam: 4.5,
  /** From here forward the hull narrows to the stem. */
  bowFrom: 6,
  /** From here aft it narrows a little to the stern, down to this half width. */
  sternFrom: -18,
  sternHalfBeam: 3.8,
  draft: 2.4,
  deck: 2.4,
  /** The raised deck at the bow: from where, and how high. */
  forecastle: { from: 13, top: 3.6 },
  /** Hatch covers on the main deck; the after one carries the landing mark. */
  hatches: [
    { minX: -6.5, maxX: 1.5, minZ: -3, maxZ: 3, top: 3.2 },
    { minX: 3.5, maxX: 11.5, minZ: -3, maxZ: 3, top: 3.2 },
  ],
  house: { minX: -20.5, maxX: -9.5, minZ: -3.9, maxZ: 3.9, top: 7.6 },
  bridge: { minX: -17.5, maxX: -10, minZ: -4.4, maxZ: 4.4, top: 10.2 },
  funnel: { x: -19.2, z: 0, radius: 1.05, top: 12.4 },
  mast: { x: -13, z: 0, radius: 0.15, top: 15.4 },
  foremast: { x: 16.5, z: 0, radius: 0.12, top: 8.6 },
} as const;

/** The middle of the hatch cover that is painted as a landing place, and its height. */
export const SHIP_LANDING = { x: -2.5, z: 0, top: 3.2, radius: 2.3 } as const;

/**
 * The lighthouse's lamp: how high it burns above the ground, how long its two beams take
 * for a turn (so a flash every half of that), and how far and how wide a beam is drawn.
 */
export const LIGHTHOUSE_LIGHT = {
  height: LIGHTHOUSE_GALLERY_M + LIGHTHOUSE.lantern.height * 0.55,
  turn: 12,
  reach: 520,
  halfAngleDeg: 1.1,
} as const;

/** How far the lighthouse's beams have turned at a moment, in radians: from +x towards +z. */
export function lighthouseBeamAngle(time: number): number {
  return (2 * Math.PI * time) / LIGHTHOUSE_LIGHT.turn;
}

/**
 * The lighthouse's lamp, at the foot of the tower's own spot (heights above its ground).
 * It is far brighter to an eye that a beam points at.
 */
export function lighthouseLamp(): Lamp {
  return {
    x: 0,
    y: LIGHTHOUSE_LIGHT.height,
    z: 0,
    color: LAMP_COLOURS.white,
    size: 2.6,
    power: 1.2,
    beam: { turn: LIGHTHOUSE_LIGHT.turn, flare: 14 },
  };
}

/**
 * The ship's lights, in her own frame: a white light on each mast, red to port and green
 * to starboard on the wings of the bridge, a white one at the stern, and two lamps on the
 * front of the bridge that light the hatch with the landing mark.
 */
export function shipLamps(): Lamp[] {
  const { mast, foremast, bridge, stern, deck } = SHIP;
  const side = { size: 0.7, power: 1.3 };
  const work = {
    color: LAMP_COLOURS.white,
    size: 0.8,
    pool: {
      radius: 2.9,
      y: SHIP_LANDING.top,
      x: SHIP_LANDING.x,
      strength: 0.45,
    },
  };
  return [
    { x: mast.x, y: mast.top + 0.2, z: 0, color: LAMP_COLOURS.white, size: 0.9, power: 1.4 },
    { x: foremast.x, y: foremast.top + 0.2, z: 0, color: LAMP_COLOURS.white, size: 0.8 },
    {
      x: bridge.maxX - 1,
      y: bridge.top - 0.4,
      z: bridge.minZ - 0.1,
      color: LAMP_COLOURS.red,
      ...side,
    },
    {
      x: bridge.maxX - 1,
      y: bridge.top - 0.4,
      z: bridge.maxZ + 0.1,
      color: LAMP_COLOURS.green,
      ...side,
    },
    { x: stern + 0.3, y: deck + 1.2, z: 0, color: LAMP_COLOURS.white, size: 0.7 },
    { x: bridge.maxX + 0.1, y: bridge.top - 0.3, z: -2.4, ...work, pool: { ...work.pool, z: -1 } },
    { x: bridge.maxX + 0.1, y: bridge.top - 0.3, z: 2.4, ...work, pool: { ...work.pool, z: 1 } },
  ];
}

/**
 * The light on top of a buoy, in the buoy's own frame: red and green flash in their own
 * colour, the yellow mark flashes white-yellow. `index` sets every buoy off from the next.
 */
export function buoyLamp(kind: BuoyKind, index: number): Lamp {
  return {
    x: 0,
    y: BUOY.top + 0.15,
    z: 0,
    color:
      kind === 'red'
        ? LAMP_COLOURS.red
        : kind === 'green'
          ? LAMP_COLOURS.green
          : LAMP_COLOURS.amber,
    size: 0.7,
    power: 1.5,
    period: kind === 'yellow' ? 5 : 4,
    lit: kind === 'yellow' ? 0.5 : 0.25,
    phase: (index * 0.37) % 1,
  };
}

/** A buoy: a float with a tower and a top mark; heights above its own waterline, in metres. */
export const BUOY = {
  float: { radius: 1, top: 0.7, below: 0.6 },
  tower: { bottomRadius: 0.55, topRadius: 0.25, top: 2.9 },
  top: 3.4,
} as const;

/** How much of the waves' slope a buoy leans by, and the ship pitches and rolls by. */
const BUOY_LEAN = 0.6;
const SHIP_PITCH = 0.85;
const SHIP_ROLL = 0.5;
/** Where along and across the ship the sea is felt for her pitch and roll, in metres from the middle. */
const SHIP_FEEL = { along: 15, across: 6 } as const;

/** Half the width of the ship's hull at a place along her, in metres; 0 beyond bow and stern. */
export function hullHalfBeam(x: number): number {
  if (x < SHIP.stern || x > SHIP.bow) {
    return 0;
  }
  if (x < SHIP.sternFrom) {
    const share = (SHIP.sternFrom - x) / (SHIP.sternFrom - SHIP.stern);
    return SHIP.halfBeam + (SHIP.sternHalfBeam - SHIP.halfBeam) * share;
  }
  if (x <= SHIP.bowFrom) {
    return SHIP.halfBeam;
  }
  const share = (x - SHIP.bowFrom) / (SHIP.bow - SHIP.bowFrom);
  return SHIP.halfBeam * (1 - Math.pow(share, 1.7));
}

function inBox(
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
  x: number,
  z: number,
  margin: number,
): boolean {
  return (
    x >= box.minX - margin &&
    x <= box.maxX + margin &&
    z >= box.minZ - margin &&
    z <= box.maxZ + margin
  );
}

/**
 * The top of the ship over a spot of her own deck plan, above her waterline, or null
 * beside her. `margin` makes everything that much wider: half the width of the aircraft.
 */
export function shipTop(x: number, z: number, margin = 0): number | null {
  if (x < SHIP.stern - margin || x > SHIP.bow + margin) {
    return null;
  }
  const along = Math.min(Math.max(x, SHIP.stern), SHIP.bow);
  // Near the stem the hull is narrower than the margin; it is still there.
  if (Math.abs(z) > hullHalfBeam(along) + margin) {
    return null;
  }
  let top: number = x >= SHIP.forecastle.from - margin ? SHIP.forecastle.top : SHIP.deck;
  for (const part of [...SHIP.hatches, SHIP.house, SHIP.bridge]) {
    if (inBox(part, x, z, margin)) {
      top = Math.max(top, part.top);
    }
  }
  for (const post of [SHIP.funnel, SHIP.mast, SHIP.foremast]) {
    if (Math.hypot(x - post.x, z - post.z) <= post.radius + margin) {
      top = Math.max(top, post.top);
    }
  }
  return top;
}

/** The top of the lighthouse and its house over a spot, above their ground, or null beside them. */
export function lighthouseTop(ahead: number, right: number, margin = 0): number | null {
  const { plinth, tower, gallery, roof, house } = LIGHTHOUSE;
  const distance = Math.hypot(ahead, right);
  if (distance <= roof.radius + margin) {
    return LIGHTHOUSE_TOP_M;
  }
  if (distance <= gallery.radius + margin) {
    return PARAPET_TOP_M;
  }
  if (distance <= tower.bottomRadius + margin) {
    // The wall leans in: the further out, the lower its surface.
    const share = (tower.bottomRadius + margin - distance) / (tower.bottomRadius - tower.topRadius);
    return plinth.top + Math.min(share, 1) * (tower.top - plinth.top);
  }
  if (distance <= plinth.radius + margin) {
    return plinth.top;
  }
  const along = Math.abs(ahead - house.ahead);
  const across = Math.abs(right - house.right);
  const halfRoof = house.width / 2 + house.eaves;
  if (along <= house.length / 2 + house.eaves + margin && across <= halfRoof + margin) {
    // A roof with a ridge along the house: highest in the middle, falling to the eaves.
    const fall = (house.ridge - house.wall) / (house.width / 2);
    return house.ridge - fall * Math.max(across - margin, 0);
  }
  return null;
}

export interface SeaMarksLayout {
  /** The lighthouse and the height of the ground it stands on. */
  lighthouse: { x: number; z: number; headingDeg: number; ground: number };
  ship: { x: number; z: number; headingDeg: number };
  buoys: readonly { x: number; z: number; kind: BuoyKind }[];
}

/** How the ship lies at a moment. Angles in radians. */
export interface ShipPose {
  /** Her waterline above the still sea, in metres. */
  heave: number;
  /** Bow up is positive. */
  pitch: number;
  /** Starboard side up is positive. */
  roll: number;
}

export interface BuoyPose {
  /** Height of its waterline, in metres. */
  y: number;
  /** How far it leans, as the slope of the sea under it towards east (`x`) and south (`z`). */
  leanX: number;
  leanZ: number;
}

interface Frame {
  x: number;
  z: number;
  /** Unit vectors along and across, as x and z. */
  aheadX: number;
  aheadZ: number;
  rightX: number;
  rightZ: number;
}

function frame(place: { x: number; z: number; headingDeg: number }): Frame {
  const heading = (place.headingDeg * Math.PI) / 180;
  // Heading 0 is north, -z; to its right is east, +x.
  return {
    x: place.x,
    z: place.z,
    aheadX: Math.sin(heading),
    aheadZ: -Math.cos(heading),
    rightX: Math.cos(heading),
    rightZ: Math.sin(heading),
  };
}

/** Longer than anything is from its middle to its furthest corner, in metres: for a quick "not near". */
const SHIP_REACH_M = 24;
const LIGHTHOUSE_REACH_M = 16;
const BUOY_REACH_M = 1.5;

/**
 * The sea marks of a place: where each one is, how it moves, and what is solid.
 * Everything that moves depends on simulated time only.
 */
export class SeaMarks {
  private readonly shipFrame: Frame;
  private readonly lighthouseFrame: Frame;
  /** The pose of the ship is asked for many times in one step; the last one is kept. */
  private poseTime = Number.NaN;
  private pose: ShipPose = { heave: 0, pitch: 0, roll: 0 };

  /**
   * @param waves the waves that move the surface
   * @param level height of the still sea
   * @param margin half the width of the aircraft: everything counts as that much wider
   */
  constructor(
    readonly layout: SeaMarksLayout,
    private readonly waves: readonly Wave[],
    private readonly level: number,
    private readonly margin = 0,
  ) {
    this.shipFrame = frame(layout.ship);
    this.lighthouseFrame = frame(layout.lighthouse);
  }

  /** How the ship lies at `time`: lifted, pitched and rolled by the sea under her. */
  shipPose(time: number): ShipPose {
    if (time !== this.poseTime) {
      const f = this.shipFrame;
      const sea = (along: number, across: number): number =>
        waveHeight(
          this.waves,
          f.x + f.aheadX * along + f.rightX * across,
          f.z + f.aheadZ * along + f.rightZ * across,
          time,
        );
      const bow = sea(SHIP_FEEL.along, 0);
      const stern = sea(-SHIP_FEEL.along, 0);
      const starboard = sea(0, SHIP_FEEL.across);
      const port = sea(0, -SHIP_FEEL.across);
      this.pose = {
        // A long hull lies on several waves at once: it follows their average.
        heave: (bow + stern + starboard + port + 2 * sea(0, 0)) / 6,
        pitch: Math.atan2(bow - stern, 2 * SHIP_FEEL.along) * SHIP_PITCH,
        roll: Math.atan2(starboard - port, 2 * SHIP_FEEL.across) * SHIP_ROLL,
      };
      this.poseTime = time;
    }
    return this.pose;
  }

  /** How a buoy floats at `time`: on the surface, leaning with the wave under it. */
  buoyPose(index: number, time: number): BuoyPose {
    const buoy = this.layout.buoys[index];
    if (!buoy) {
      throw new Error(`No buoy ${index}`);
    }
    const slope = waveSlope(this.waves, buoy.x, buoy.z, time);
    return {
      y: this.level + waveHeight(this.waves, buoy.x, buoy.z, time),
      leanX: slope.x * BUOY_LEAN,
      leanZ: slope.z * BUOY_LEAN,
    };
  }

  /** Height of the ship's deck plan spot (`along`, `across`) in the world at `time`. */
  shipPointHeight(along: number, across: number, above: number, time: number): number {
    const pose = this.shipPose(time);
    return (
      this.level + pose.heave + above + along * Math.tan(pose.pitch) + across * Math.tan(pose.roll)
    );
  }

  /**
   * The top of whatever sea mark is over a spot at a moment, in metres, or null where
   * there is none. A buoy counts as upright: its lean moves its top by a hand's width.
   */
  topAt(x: number, z: number, time: number): number | null {
    const s = this.shipFrame;
    let dx = x - s.x;
    let dz = z - s.z;
    if (Math.abs(dx) < SHIP_REACH_M && Math.abs(dz) < SHIP_REACH_M) {
      const along = dx * s.aheadX + dz * s.aheadZ;
      const across = dx * s.rightX + dz * s.rightZ;
      const top = shipTop(along, across, this.margin);
      return top === null ? null : this.shipPointHeight(along, across, top, time);
    }

    const l = this.lighthouseFrame;
    dx = x - l.x;
    dz = z - l.z;
    if (Math.abs(dx) < LIGHTHOUSE_REACH_M && Math.abs(dz) < LIGHTHOUSE_REACH_M) {
      const top = lighthouseTop(
        dx * l.aheadX + dz * l.aheadZ,
        dx * l.rightX + dz * l.rightZ,
        this.margin,
      );
      return top === null ? null : this.layout.lighthouse.ground + top;
    }

    for (let i = 0; i < this.layout.buoys.length; i++) {
      const buoy = this.layout.buoys[i];
      if (!buoy || Math.abs(x - buoy.x) > BUOY_REACH_M || Math.abs(z - buoy.z) > BUOY_REACH_M) {
        continue;
      }
      const distance = Math.hypot(x - buoy.x, z - buoy.z);
      if (distance <= BUOY.tower.bottomRadius + this.margin) {
        return this.buoyPose(i, time).y + BUOY.top;
      }
      if (distance <= BUOY.float.radius + this.margin) {
        return this.buoyPose(i, time).y + BUOY.float.top;
      }
    }
    return null;
  }
}
