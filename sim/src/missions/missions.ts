import { LIGHTHOUSE, LIGHTHOUSE_GALLERY_M } from '../world/seaMarks';
import {
  type GateGoal,
  type Goal,
  type HoverGoal,
  type LandGoal,
  type Mission,
  type MissionId,
  type MissionSite,
  MISSION_IDS,
  siteNumber,
} from './mission';

/**
 * The six training missions, from the first take-off to a landing on a roof at night.
 * Each one says where its goals are in the place as it is: a place made from another
 * seed has its pier, its ship and its roofs elsewhere, and the goals go with them.
 *
 * Every number here is chosen: sizes of gates, heights, good times. Tune a mission here.
 */

const takeOff = (): Goal => ({
  kind: 'takeOff',
  text: 'Start the motors and take off',
  height: 1,
});

const hold = (
  x: number,
  y: number,
  z: number,
  seconds: number,
  text: string,
  radius = 2.5,
): HoverGoal => ({ kind: 'hover', text, x, y, z, radius, hold: seconds });

const gate = (
  x: number,
  y: number,
  z: number,
  headingDeg: number,
  text = 'Fly through the gate',
  radius = 3,
): GateGoal => ({ kind: 'gate', text, x, y, z, radius, headingDeg });

const land = (x: number, y: number, z: number, radius: number, text: string): LandGoal => ({
  kind: 'land',
  text,
  x,
  y,
  z,
  radius,
});

/** The landing pad every place has at its start, 1.5 m across from its middle to its ring. */
const START_PAD_RADIUS_M = 1.5;

const backOnThePad = (site: MissionSite): LandGoal =>
  land(
    site.spawn.x,
    site.spawn.y,
    site.spawn.z,
    START_PAD_RADIUS_M,
    'Land on the pad you started from',
  );

/** A spot a way from the start along a compass bearing, and a height above what is there. */
function away(
  site: MissionSite,
  metres: number,
  bearingDeg: number,
  above: number,
): { x: number; y: number; z: number } {
  const bearing = (bearingDeg * Math.PI) / 180;
  const x = site.spawn.x + Math.sin(bearing) * metres;
  const z = site.spawn.z - Math.cos(bearing) * metres;
  return { x, y: site.surfaceAt(x, z) + above, z };
}

/** The compass bearing from one spot to another, in degrees. */
export function bearingDeg(from: { x: number; z: number }, to: { x: number; z: number }): number {
  const degrees = (Math.atan2(to.x - from.x, -(to.z - from.z)) * 180) / Math.PI;
  return (degrees + 360) % 360;
}

/** The wind of the fourth mission: where it comes from, as a compass bearing. */
const WIND_FROM_DEG = 250;

export const MISSIONS: Record<MissionId, Mission> = {
  first: {
    id: 'first',
    name: 'First flight',
    place: 'test',
    summary: 'Take off, hold a hover, fly a little way forward and land on the pad.',
    brief: 'Take off, hold still in the two markers, then land on the pad again',
    setup: { time: 10, weather: 'clear' },
    parSeconds: 50,
    limitSeconds: 300,
    plan: (site) => {
      const { x, y, z } = site.spawn;
      return [
        takeOff(),
        hold(x, y + 10, z, 5, 'Climb into the marker above you and hold still for 5 seconds'),
        hold(x, y + 10, z - 25, 3, 'Fly forward into the next marker and hold for 3 seconds'),
        backOnThePad(site),
      ];
    },
  },

  gates: {
    id: 'gates',
    name: 'Gate course',
    place: 'test',
    summary: 'Five gates round the field: between the pillars, over the tower, under the arch.',
    brief: 'Fly through the five gates in their order, then land on the pad',
    setup: { time: 10, weather: 'clear' },
    parSeconds: 95,
    limitSeconds: 360,
    plan: (site) => {
      const { y } = site.spawn;
      return [
        takeOff(),
        gate(-13.5, y + 4, -22, 0, 'Fly through the gate between the two pillars', 2.6),
        gate(-28, y + 35, -40, 270, 'Climb through the gate above the tower'),
        gate(-40, y + 15, -10, 180, 'Turn south and come down through the gate'),
        gate(0, y + 6, 28, 90),
        gate(21.5, y + 2, 20, 0, 'Fly low through the gate under the arch', 1.8),
        backOnThePad(site),
      ];
    },
  },

  pier: {
    id: 'pier',
    name: 'Pier landing',
    place: 'beach',
    summary: 'Out over the surf and down onto the mark at the end of the pier.',
    brief: 'Fly out over the water and land on the mark at the end of the pier',
    setup: { time: 'golden', weather: 'clear', wind: { speed: 3, fromDeg: 200, gusts: 0.2 } },
    parSeconds: 55,
    limitSeconds: 300,
    plan: (site) => {
      const head = {
        x: siteNumber(site, 'pierHeadX'),
        y: siteNumber(site, 'pierDeck'),
        z: siteNumber(site, 'pierHeadZ'),
      };
      const radius = siteNumber(site, 'pierHeadRadius');
      const way = bearingDeg(site.spawn, head);
      const far = Math.hypot(head.x - site.spawn.x, head.z - site.spawn.z);
      const over = away(site, far * 0.45, way, 0);
      return [
        takeOff(),
        gate(
          over.x,
          Math.max(over.y, head.y) + 9,
          over.z,
          way,
          'Fly through the gate over the surf',
        ),
        hold(head.x, head.y + 6, head.z, 3, 'Hold still above the end of the pier for 3 seconds'),
        land(head.x, head.y, head.z, radius, 'Land on the mark at the end of the pier'),
      ];
    },
  },

  wind: {
    id: 'wind',
    name: 'Wind on the hills',
    place: 'hills',
    summary: 'Hold a hover in a strong wind, then fly against it, across it and with it.',
    brief: 'Strong wind. Hold in the marker, fly the three gates, land on the pad',
    setup: {
      time: 15,
      weather: 'windy',
      wind: { speed: 10, fromDeg: WIND_FROM_DEG, gusts: 0.4 },
    },
    parSeconds: 125,
    limitSeconds: 420,
    plan: (site) => {
      const above = away(site, 0, 0, 20);
      const upwind = away(site, 100, WIND_FROM_DEG, 22);
      // From the upwind gate 90 m across the wind, and from there back to the line north of the start.
      const acrossX = upwind.x;
      const acrossZ = upwind.z - 90;
      const backZ = acrossZ;
      return [
        takeOff(),
        hold(
          above.x,
          above.y,
          above.z,
          8,
          'Climb into the marker and hold still in the wind for 8 seconds',
          3,
        ),
        gate(upwind.x, upwind.y, upwind.z, WIND_FROM_DEG, 'Fly against the wind through the gate'),
        gate(
          acrossX,
          site.surfaceAt(acrossX, acrossZ) + 25,
          acrossZ,
          0,
          'Turn north and fly across the wind through the gate',
        ),
        gate(
          site.spawn.x,
          site.surfaceAt(site.spawn.x, backZ) + 22,
          backZ,
          90,
          'Fly with the wind through the gate, and mind your speed',
        ),
        backOnThePad(site),
      ];
    },
  },

  lighthouse: {
    id: 'lighthouse',
    name: 'Lighthouse and ship',
    place: 'ocean',
    summary: 'A photo of the lighthouse from close by, then a landing on the ship at anchor.',
    brief: 'Photograph the lighthouse, then land on the ship. Both are far out',
    setup: { time: 15, weather: 'clear', wind: { speed: 4, fromDeg: 250, gusts: 0.2 } },
    parSeconds: 145,
    limitSeconds: 540,
    plan: (site) => {
      const lantern = {
        x: siteNumber(site, 'lighthouseX'),
        y:
          siteNumber(site, 'lighthouseGround') +
          LIGHTHOUSE_GALLERY_M +
          LIGHTHOUSE.lantern.height / 2,
        z: siteNumber(site, 'lighthouseZ'),
      };
      const ship = { x: siteNumber(site, 'shipX'), z: siteNumber(site, 'shipZ') };
      return [
        takeOff(),
        {
          kind: 'photo',
          text: 'Fly to the lighthouse and take a photo of its lantern from within 80 m',
          ...lantern,
          within: 80,
        },
        land(
          ship.x,
          site.surfaceAt(ship.x, ship.z),
          ship.z,
          siteNumber(site, 'shipRadius'),
          'Fly to the ship and land on the mark on its deck',
        ),
      ];
    },
  },

  night: {
    id: 'night',
    name: 'Night landing in the city',
    place: 'city',
    summary: 'Up between the lit towers at night and down onto the mark on the highest roof.',
    brief: 'It is night. Climb to the highest roof and land on the mark on it',
    // From the park the highest roof is hidden behind other towers, and the signal would
    // be lost on the way to it. The mission is about landing in the dark.
    setup: { time: 22, weather: 'clear', clearSignal: true },
    parSeconds: 110,
    limitSeconds: 480,
    plan: (site) => {
      const roof = {
        x: siteNumber(site, 'roofX'),
        y: siteNumber(site, 'roofTop'),
        z: siteNumber(site, 'roofZ'),
      };
      return [
        takeOff(),
        hold(
          roof.x,
          roof.y + 8,
          roof.z,
          3,
          'Climb to the marker above the roof and hold for 3 seconds',
          3,
        ),
        land(
          roof.x,
          roof.y,
          roof.z,
          siteNumber(site, 'roofRadius'),
          'Land on the mark on the roof',
        ),
      ];
    },
  },
};

/** The missions in the order of the list. */
export const MISSION_LIST: readonly Mission[] = MISSION_IDS.map((id) => MISSIONS[id]);

export function isMissionId(value: unknown): value is MissionId {
  return MISSION_IDS.some((id) => id === value);
}
