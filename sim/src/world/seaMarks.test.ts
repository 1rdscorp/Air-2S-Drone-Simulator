import { Box3, Group, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  BUOY,
  buoyLamp,
  hullHalfBeam,
  LIGHTHOUSE,
  LIGHTHOUSE_GALLERY_M,
  LIGHTHOUSE_LIGHT,
  LIGHTHOUSE_TOP_M,
  lighthouseBeamAngle,
  lighthouseLamp,
  lighthouseTop,
  SeaMarks,
  type SeaMarksLayout,
  SHIP,
  SHIP_LANDING,
  shipLamps,
  shipTop,
} from './seaMarks';
import {
  buildBuoy,
  buildLighthouse,
  buildLighthouseLight,
  buildShip,
  SeaMarksView,
} from './seaMarksView';
import { LAMP_COLOURS, lampLit } from '../core/lamps';
import { makeWaves, waveHeight } from './water/waves';

const swell = makeWaves(4, {
  headingDeg: 200,
  spreadDeg: 30,
  height: 1,
  longest: 90,
  shortest: 9,
  count: 6,
  ripple: 0.1,
  rippleLongest: 2,
  rippleShortest: 0.3,
}).shape;

const layout: SeaMarksLayout = {
  lighthouse: { x: -300, z: 400, headingDeg: 30, ground: 16 },
  // Bow to the east: along the ship is +x, her starboard side is +z.
  ship: { x: 200, z: 100, headingDeg: 90 },
  buoys: [
    { x: 50, z: 60, kind: 'red' },
    { x: 90, z: 60, kind: 'green' },
    { x: 70, z: 160, kind: 'yellow' },
  ],
};
const LEVEL = 0;
const marks = new SeaMarks(layout, swell, LEVEL);

describe('the ship as a shape', () => {
  it('is 44 m long and 9 m wide, with a pointed bow and a square stern', () => {
    expect(hullHalfBeam(0)).toBe(4.5);
    expect(hullHalfBeam(SHIP.stern)).toBeCloseTo(3.8, 9);
    expect(hullHalfBeam(SHIP.bow)).toBeCloseTo(0, 9);
    expect(hullHalfBeam(14)).toBeLessThan(4.5);
    expect(hullHalfBeam(14)).toBeGreaterThan(2);
    expect(hullHalfBeam(SHIP.bow + 0.1)).toBe(0);
  });

  it('has a deck, hatch covers, a deckhouse with the bridge on it, a funnel and masts', () => {
    expect(shipTop(-8, 4)).toBe(SHIP.deck);
    expect(shipTop(SHIP_LANDING.x, SHIP_LANDING.z)).toBe(SHIP_LANDING.top);
    expect(shipTop(7, 0)).toBe(3.2);
    expect(shipTop(18, 0)).toBe(SHIP.forecastle.top);
    expect(shipTop(-19.8, 3)).toBe(SHIP.house.top);
    expect(shipTop(-15, 4.2)).toBe(SHIP.bridge.top);
    expect(shipTop(SHIP.funnel.x, 0.5)).toBe(SHIP.funnel.top);
    expect(shipTop(SHIP.mast.x, 0)).toBe(SHIP.mast.top);
    expect(shipTop(SHIP.foremast.x, 0)).toBe(SHIP.foremast.top);
  });

  it('ends at her sides, her stem and her stern', () => {
    expect(shipTop(0, 4.6)).toBeNull();
    expect(shipTop(0, -4.6)).toBeNull();
    expect(shipTop(22.1, 0)).toBeNull();
    expect(shipTop(-22.1, 0)).toBeNull();
    expect(shipTop(18, 3)).toBeNull(); // beside the narrowing bow
  });

  it('counts as wider by the margin, which stands for the aircraft itself', () => {
    expect(shipTop(0, 4.7, 0.25)).toBe(SHIP.deck);
    expect(shipTop(0, 4.8, 0.25)).toBeNull();
    expect(shipTop(22.2, 0, 0.25)).toBe(SHIP.forecastle.top);
    expect(shipTop(SHIP.mast.x + 0.3, 0, 0.25)).toBe(SHIP.mast.top);
    expect(shipTop(1.6, 0, 0.25)).toBe(3.2);
  });
});

describe('the lighthouse as a shape', () => {
  it('is highest in the middle and steps down outwards: roof, gallery, wall, plinth', () => {
    expect(lighthouseTop(0, 0)).toBe(LIGHTHOUSE_TOP_M);
    expect(LIGHTHOUSE_TOP_M).toBeGreaterThan(25);
    expect(lighthouseTop(0, 3)).toBeCloseTo(LIGHTHOUSE_GALLERY_M + LIGHTHOUSE.gallery.parapet, 9);
    expect(lighthouseTop(3.55, 0)).toBeGreaterThan(LIGHTHOUSE.plinth.top);
    expect(lighthouseTop(3.55, 0)).toBeLessThan(5);
    expect(lighthouseTop(-4.5, 0)).toBe(LIGHTHOUSE.plinth.top);
    expect(lighthouseTop(6, 0)).toBeNull();
  });

  it('has a house beside it whose roof is highest along its ridge', () => {
    const { house } = LIGHTHOUSE;

    expect(lighthouseTop(house.ahead, house.right)).toBe(house.ridge);
    expect(lighthouseTop(house.ahead + 3, house.right)).toBe(house.ridge);
    expect(lighthouseTop(house.ahead, house.right + house.width / 2)).toBeCloseTo(house.wall, 9);
    expect(lighthouseTop(house.ahead, house.right + 3.5)).toBeNull();
    expect(lighthouseTop(house.ahead + 4.5, house.right)).toBeNull();
  });
});

describe('SeaMarks', () => {
  it('lets the ship ride the swell: lifted, pitched and rolled a little, never much', () => {
    const heaves: number[] = [];
    for (let time = 0; time < 60; time += 0.5) {
      const pose = marks.shipPose(time);
      heaves.push(pose.heave);
      expect(Math.abs(pose.heave)).toBeLessThan(1);
      expect(Math.abs(pose.pitch)).toBeLessThan((3 * Math.PI) / 180);
      expect(Math.abs(pose.roll)).toBeLessThan((4 * Math.PI) / 180);
    }

    expect(Math.max(...heaves) - Math.min(...heaves)).toBeGreaterThan(0.2);
    expect(marks.shipPose(7)).toEqual(marks.shipPose(7));
  });

  it('floats the buoys on the surface, leaning with the wave under them', () => {
    for (const time of [0, 3.7, 41]) {
      const pose = marks.buoyPose(0, time);

      expect(pose.y).toBe(LEVEL + waveHeight(swell, 50, 60, time));
      expect(Math.hypot(pose.leanX, pose.leanZ)).toBeLessThan(0.2);
    }
    expect(marks.buoyPose(0, 3).y).not.toBe(marks.buoyPose(0, 4).y);
    expect(() => marks.buoyPose(9, 0)).toThrow();
  });

  it('is solid where the ship is, at the height she has at that moment', () => {
    for (const time of [0, 2.5, 13]) {
      const pose = marks.shipPose(time);
      // Amidships on the after hatch: 2.5 m aft of her middle, which is west of it.
      const hatch = marks.topAt(200 + SHIP_LANDING.x, 100, time);
      expect(hatch).toBeCloseTo(
        LEVEL + pose.heave + SHIP_LANDING.top + SHIP_LANDING.x * Math.tan(pose.pitch),
        9,
      );
      // Her starboard side is to the south.
      expect(marks.topAt(200, 100 + 4.4, time)).toBeCloseTo(
        LEVEL + pose.heave + SHIP.deck + 4.4 * Math.tan(pose.roll),
        9,
      );
    }
    expect(marks.topAt(200, 100 + 4.6, 0)).toBeNull();
    expect(marks.topAt(200 + 23, 100, 0)).toBeNull();
    expect(marks.topAt(200, 100, 1)).not.toBe(marks.topAt(200, 100, 2));
  });

  it('is solid where the lighthouse stands, measured from its ground and turned as it is', () => {
    const { lighthouse } = layout;
    const { house } = LIGHTHOUSE;
    const heading = (lighthouse.headingDeg * Math.PI) / 180;
    // The house: `ahead` along the heading and `right` of it.
    const houseX = lighthouse.x + Math.sin(heading) * house.ahead + Math.cos(heading) * house.right;
    const houseZ = lighthouse.z - Math.cos(heading) * house.ahead + Math.sin(heading) * house.right;

    expect(marks.topAt(lighthouse.x, lighthouse.z, 0)).toBe(16 + LIGHTHOUSE_TOP_M);
    expect(marks.topAt(lighthouse.x, lighthouse.z, 50)).toBe(16 + LIGHTHOUSE_TOP_M);
    expect(marks.topAt(houseX, houseZ, 0)).toBeCloseTo(16 + house.ridge, 9);
    expect(marks.topAt(lighthouse.x + 7, lighthouse.z - 7, 0)).toBeNull();
  });

  it('is solid where a buoy floats: its tower in the middle, its float round it', () => {
    const time = 5;
    const water = LEVEL + waveHeight(swell, 90, 60, time);

    expect(marks.topAt(90, 60, time)).toBeCloseTo(water + BUOY.top, 9);
    expect(marks.topAt(90.8, 60, time)).toBeCloseTo(water + BUOY.float.top, 9);
    expect(marks.topAt(91.2, 60, time)).toBeNull();
    expect(marks.topAt(0, 0, time)).toBeNull();
  });

  it('counts everything as wider by the margin it is given', () => {
    const wide = new SeaMarks(layout, swell, LEVEL, 0.25);

    expect(wide.topAt(91.2, 60, 0)).not.toBeNull();
    expect(wide.topAt(200, 100 + 4.7, 0)).not.toBeNull();
    expect(wide.topAt(200, 100 + 4.8, 0)).toBeNull();
  });
});

describe('what is drawn', () => {
  const sizeOf = (group: Group): Box3 => {
    group.updateMatrixWorld(true);
    return new Box3().setFromObject(group);
  };

  it('is a lighthouse as tall and as wide as the solid one, with its house', () => {
    const box = sizeOf(buildLighthouse());
    const { house, plinth } = LIGHTHOUSE;

    expect(box.max.y).toBeCloseTo(LIGHTHOUSE_TOP_M, 6);
    expect(box.min.x).toBeCloseTo(-(plinth.radius + 0.1), 1);
    expect(box.max.z).toBeCloseTo(house.right + house.width / 2 + house.eaves, 6);
    expect(box.min.y).toBeLessThan(0); // it reaches into the ground
  });

  it('is a ship as long, as wide and as tall as the solid one', () => {
    const ship = buildShip();
    const hull = ship.getObjectByName('hull');
    const box = new Box3().setFromObject(hull ?? ship);
    const all = sizeOf(ship);

    expect(box.min.x).toBeCloseTo(SHIP.stern, 6);
    expect(box.max.x).toBeCloseTo(SHIP.bow, 6);
    expect(box.max.z).toBeCloseTo(SHIP.halfBeam, 6);
    expect(box.min.z).toBeCloseTo(-SHIP.halfBeam, 6);
    expect(box.max.y).toBeCloseTo(SHIP.deck, 6);
    expect(box.min.y).toBeCloseTo(-SHIP.draft, 6);
    expect(all.max.y).toBeCloseTo(SHIP.mast.top, 6);
    expect(ship.getObjectByName('landing-mark')?.position.toArray()).toEqual([
      SHIP_LANDING.x,
      SHIP_LANDING.top,
      SHIP_LANDING.z,
    ]);
  });

  it('is a buoy as tall as the solid one, in its colour, with its own top mark', () => {
    for (const kind of ['red', 'green', 'yellow'] as const) {
      const box = sizeOf(buildBuoy(kind));

      expect(box.max.y).toBeCloseTo(BUOY.top, 6);
      expect(box.min.y).toBeCloseTo(-BUOY.float.below, 6);
      expect(box.max.x).toBeCloseTo(BUOY.float.radius, 1);
    }
  });

  it('puts every point of the ship where the numbers say it is, at any moment', () => {
    const root = new Group();
    const view = new SeaMarksView(marks, LEVEL, root);
    const ship = root.getObjectByName('ship');

    for (const time of [0, 4.2, 27]) {
      view.update(time);
      root.updateMatrixWorld(true);
      for (const [along, across, above] of [
        [SHIP_LANDING.x, 0, SHIP_LANDING.top],
        [20, 0, SHIP.forecastle.top],
        [-20, 3.5, SHIP.house.top],
        [0, -4.4, SHIP.deck],
      ] as const) {
        const drawn = ship?.localToWorld(new Vector3(along, above, across));
        // The ship's bow points east: along is +x, across (to starboard) is +z.
        expect(drawn?.x).toBeCloseTo(200 + along, 0);
        expect(drawn?.z).toBeCloseTo(100 + across, 0);
        expect(drawn?.y).toBeCloseTo(marks.shipPointHeight(along, across, above, time), 2);
      }
    }
  });

  it('floats every buoy at its place and puts the lighthouse on its ground', () => {
    const root = new Group();
    const view = new SeaMarksView(marks, LEVEL, root);
    view.update(9);

    const yellow = root.getObjectByName('buoy-yellow');
    expect(yellow?.position.x).toBe(70);
    expect(yellow?.position.z).toBe(160);
    expect(yellow?.position.y).toBe(marks.buoyPose(2, 9).y);
    expect(root.getObjectByName('lighthouse')?.position.toArray()).toEqual([-300, 16, 400]);
    // The lighthouse, its light, the ship and three buoys.
    expect(root.children).toHaveLength(6);
    expect(root.getObjectByName('lighthouse-light')?.position.toArray()).toEqual([-300, 16, 400]);
  });

  it('turns the lighthouse so that its house stands where the solid one does', () => {
    const root = new Group();
    new SeaMarksView(marks, LEVEL, root);
    root.updateMatrixWorld(true);
    const { house } = LIGHTHOUSE;
    const roof = root.getObjectByName('house');
    const middle = new Box3().setFromObject(roof ?? root).getCenter(new Vector3());

    expect(marks.topAt(middle.x, middle.z, 0)).toBeCloseTo(16 + house.ridge, 6);
  });
});

describe('the lights of the sea marks', () => {
  it('burns the lighthouse lamp inside the lantern, and turns its beams steadily', () => {
    const lamp = lighthouseLamp();

    expect(lamp.y).toBeGreaterThan(LIGHTHOUSE_GALLERY_M);
    expect(lamp.y).toBeLessThan(LIGHTHOUSE_GALLERY_M + LIGHTHOUSE.lantern.height);
    expect(lamp.beam?.turn).toBe(LIGHTHOUSE_LIGHT.turn);
    expect(lamp.beam?.flare).toBeGreaterThan(3);
    expect(lighthouseBeamAngle(0)).toBe(0);
    expect(lighthouseBeamAngle(LIGHTHOUSE_LIGHT.turn)).toBeCloseTo(2 * Math.PI, 9);
    expect(lighthouseBeamAngle(LIGHTHOUSE_LIGHT.turn / 4)).toBeCloseTo(Math.PI / 2, 9);
  });

  it('draws two beams from the lamp, opposite each other, only when lamps are on', () => {
    const { group, beams, lamps } = buildLighthouseLight();
    const box = new Box3().setFromObject(beams);

    expect(beams.children).toHaveLength(2);
    expect(beams.position.y).toBe(LIGHTHOUSE_LIGHT.height);
    expect(box.min.x).toBeCloseTo(-LIGHTHOUSE_LIGHT.reach, 3);
    expect(box.max.x).toBeCloseTo(LIGHTHOUSE_LIGHT.reach, 3);
    // Narrow: far thinner than long.
    expect(box.max.z - box.min.z).toBeLessThan(LIGHTHOUSE_LIGHT.reach / 10);
    expect(beams.visible).toBe(false);
    expect(lamps.count).toBe(1);
    expect(group.children).toContain(beams);
    lamps.dispose();
  });

  it('turns the beams with the time and switches everything on at night', () => {
    const root = new Group();
    const view = new SeaMarksView(marks, LEVEL, root);
    const beams = root.getObjectByName('lighthouse-beams');

    view.update(3, 0);
    expect(beams?.visible).toBe(false);

    view.update(3, 1);
    expect(beams?.visible).toBe(true);
    expect(beams?.rotation.y).toBeCloseTo(-lighthouseBeamAngle(3), 9);
    // At a quarter of a turn the beam that began along +x points along +z.
    view.update(LIGHTHOUSE_LIGHT.turn / 4, 1);
    root.updateMatrixWorld(true);
    const tip = beams?.localToWorld(new Vector3(100, 0, 0));
    expect((tip?.x ?? 0) - -300).toBeCloseTo(0, 6);
    expect((tip?.z ?? 0) - 400).toBeCloseTo(100, 6);
    view.dispose();
  });

  it('shows red to port and green to starboard, and white on the masts and astern', () => {
    const lamps = shipLamps();
    const red = lamps.filter((lamp) => lamp.color === LAMP_COLOURS.red);
    const green = lamps.filter((lamp) => lamp.color === LAMP_COLOURS.green);

    // z runs to starboard.
    expect(red).toHaveLength(1);
    expect(green).toHaveLength(1);
    expect(red[0]?.z).toBeLessThan(-SHIP.halfBeam + 0.5);
    expect(green[0]?.z).toBeGreaterThan(SHIP.halfBeam - 0.5);
    expect(lamps.some((lamp) => lamp.y > SHIP.mast.top && lamp.x === SHIP.mast.x)).toBe(true);
    expect(lamps.some((lamp) => lamp.x < SHIP.stern + 1)).toBe(true);
    expect(lamps.every((lamp) => !lamp.period)).toBe(true);
  });

  it('lights the hatch with the landing mark, and nothing beside it', () => {
    const pools = shipLamps().flatMap((lamp) => (lamp.pool ? [lamp.pool] : []));
    const hatch = SHIP.hatches[0];

    expect(pools.length).toBeGreaterThan(0);
    for (const pool of pools) {
      expect(pool.y).toBe(SHIP_LANDING.top);
      expect((pool.x ?? NaN) - pool.radius).toBeGreaterThanOrEqual(hatch.minX);
      expect((pool.x ?? NaN) + pool.radius).toBeLessThanOrEqual(hatch.maxX);
      expect(Math.abs(pool.z ?? NaN) + pool.radius).toBeLessThanOrEqual(hatch.maxZ + 1);
    }
  });

  it('flashes a buoy in its own colour, each at its own moment', () => {
    const red = buoyLamp('red', 0);
    const green = buoyLamp('green', 1);
    const yellow = buoyLamp('yellow', 2);

    expect(red.color).toBe(LAMP_COLOURS.red);
    expect(green.color).toBe(LAMP_COLOURS.green);
    expect(yellow.color).toBe(LAMP_COLOURS.amber);
    for (const lamp of [red, green, yellow]) {
      expect(lamp.y).toBeGreaterThan(BUOY.top);
      expect(lamp.period).toBeGreaterThan(1);
    }
    const differ = Array.from({ length: 80 }, (_, i) => i * 0.1).some(
      (time) => lampLit(red, time) !== lampLit(buoyLamp('red', 1), time),
    );
    expect(differ).toBe(true);
  });
});
