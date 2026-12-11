import { describe, expect, it } from 'vitest';
import {
  BeachMarks,
  type BeachMarksLayout,
  PIER,
  PIER_LANDING,
  pierLamps,
  pierTop,
  TOWER,
  towerTop,
  UMBRELLA,
  umbrellaTop,
} from './beachMarks';

const railed = PIER.deck + PIER.rail.height;

describe('the pier', () => {
  it('is a deck to land on, with open water either side of it', () => {
    expect(pierTop(60, 0)).toBe(PIER.deck);
    expect(pierTop(60, 1.5)).toBe(PIER.deck);
    expect(pierTop(60, PIER.halfWidth + 0.01)).toBeNull();
    expect(pierTop(-0.01, 0)).toBeNull();
    expect(pierTop(PIER.length + 0.01, 0)).toBeNull();
  });

  it('has a handrail along both sides, open at the landward end', () => {
    expect(pierTop(60, PIER.halfWidth - 0.04)).toBe(railed);
    expect(pierTop(60, -PIER.halfWidth + 0.04)).toBe(railed);
    expect(pierTop(60, PIER.halfWidth - 0.2)).toBe(PIER.deck);
    expect(pierTop(0.02, 0)).toBe(PIER.deck);
  });

  it('ends in a wider platform with a rail all round, open only where the walkway comes in', () => {
    const { head, length } = PIER;
    const middle = (head.from + length) / 2;

    expect(pierTop(middle, head.halfWidth - 1)).toBe(PIER.deck);
    expect(pierTop(middle, head.halfWidth - 0.04)).toBe(railed);
    expect(pierTop(middle, head.halfWidth + 0.01)).toBeNull();
    expect(pierTop(length - 0.04, 0)).toBe(railed);
    expect(pierTop(head.from + 0.04, 4)).toBe(railed);
    expect(pierTop(head.from + 0.04, 0)).toBe(PIER.deck);
    // Beside the walkway, just short of the head, there is nothing.
    expect(pierTop(head.from - 0.5, 4)).toBeNull();
  });

  it('has a landing mark on the head with room all round it', () => {
    const { x, z, radius } = PIER_LANDING;

    for (const [dx, dz] of [
      [radius, 0],
      [-radius, 0],
      [0, radius],
      [0, -radius],
    ] as const) {
      expect(pierTop(x + dx, z + dz, 0.25)).toBe(PIER.deck);
    }
  });

  it('has lamp posts on the left rail', () => {
    const left = -PIER.halfWidth + PIER.rail.thick / 2;

    expect(pierTop(PIER.lamps.first, left)).toBe(PIER.deck + PIER.lamps.top);
    expect(pierTop(PIER.lamps.first + PIER.lamps.every, left)).toBe(PIER.deck + PIER.lamps.top);
    expect(pierTop(PIER.lamps.first + 5, left)).toBe(railed);
    expect(pierTop(PIER.lamps.first, -left)).toBe(railed);
  });

  it('has a lamp in every lantern, and its pool of light stays on the planks', () => {
    const lamps = pierLamps();
    const left = -PIER.halfWidth + PIER.rail.thick / 2;

    expect(lamps.length).toBeGreaterThanOrEqual(4);
    for (const lamp of lamps) {
      // The lamp is at the top of a post: the pier is solid there, up to just above it.
      expect(lamp.z).toBe(left);
      expect(pierTop(lamp.x, lamp.z)).toBe(PIER.deck + PIER.lamps.top);
      expect(lamp.y).toBeGreaterThan(PIER.deck + PIER.lamps.top - 0.3);
      expect(lamp.y).toBeLessThan(PIER.deck + PIER.lamps.top);
      expect(lamp.pool?.y).toBe(PIER.deck);
      expect(lamp.pool?.z).toBe(0);
      expect(lamp.pool?.radius).toBeLessThan(PIER.halfWidth);
    }
  });

  it('is wider by the margin: half the width of the aircraft', () => {
    expect(pierTop(60, PIER.halfWidth + 0.2, 0.25)).toBe(railed);
    expect(pierTop(60, PIER.halfWidth - 0.3, 0.25)).toBe(railed);
    expect(pierTop(60, PIER.halfWidth - 0.4, 0.25)).toBe(PIER.deck);
    expect(pierTop(-0.2, 0, 0.25)).toBe(PIER.deck);
  });
});

describe('the lifeguard tower', () => {
  const { platform, cabin, roof, ramp, flag } = TOWER;

  it('is highest at its flag, and its roof rises towards the sea', () => {
    expect(towerTop(flag.x, flag.z)).toBe(flag.top);
    expect(towerTop(roof.minX, 0)).toBeCloseTo(roof.back, 9);
    expect(towerTop(roof.maxX, 0)).toBeCloseTo(roof.front, 9);
    expect(towerTop(0, 0)).toBeGreaterThan(roof.back);
    expect(towerTop(0, 0)).toBeLessThan(roof.front);
    expect(roof.back).toBeGreaterThan(cabin.top);
  });

  it('has a deck in front that the roof does not cover, and a ramp down behind', () => {
    expect(towerTop(platform.maxX - 0.1, 0)).toBe(platform.top);
    // The roof reaches a little over the top of the ramp.
    const below = roof.minX - 0.01;
    expect(towerTop(below, 0)).toBeCloseTo(
      (platform.top * (below - ramp.minX)) / (ramp.maxX - ramp.minX),
      9,
    );
    expect(towerTop((ramp.minX + ramp.maxX) / 2, 0)).toBeCloseTo(platform.top / 2, 9);
    expect(towerTop(ramp.minX, 0)).toBeCloseTo(0, 9);
    expect(towerTop(ramp.minX + 1, ramp.maxZ + 0.01)).toBeNull();
  });

  it('is open sky beside it', () => {
    expect(towerTop(platform.maxX + 0.01, 0)).toBeNull();
    expect(towerTop(0, platform.maxZ + 0.01)).toBeNull();
    expect(towerTop(0, platform.maxZ + 0.2, 0.25)).not.toBeNull();
  });
});

describe('an umbrella', () => {
  it('is a shallow cone: its tip over the pole, its rim lower', () => {
    expect(umbrellaTop(0)).toBe(UMBRELLA.tip);
    expect(umbrellaTop(UMBRELLA.radius)).toBeCloseTo(UMBRELLA.edge, 9);
    expect(umbrellaTop(UMBRELLA.radius / 2)).toBeCloseTo((UMBRELLA.tip + UMBRELLA.edge) / 2, 9);
    expect(umbrellaTop(UMBRELLA.radius + 0.01)).toBeNull();
    expect(umbrellaTop(UMBRELLA.radius + 0.2, 0.25)).toBeCloseTo(UMBRELLA.edge, 1);
  });

  it('covers both of its loungers', () => {
    const { length, width, aside, top } = UMBRELLA.lounger;

    expect(Math.hypot(length / 2, aside + width / 2)).toBeLessThan(UMBRELLA.radius);
    expect(top + 0.4).toBeLessThan(UMBRELLA.edge);
  });
});

describe('the marks of a beach', () => {
  // The sea to the south: the pier runs towards +z, the tower looks that way.
  const layout: BeachMarksLayout = {
    pier: { x: 40, z: -20, headingDeg: 180 },
    tower: { x: -30, z: 6, headingDeg: 180, ground: 2.2 },
    umbrellas: [
      { x: -60, z: 10, ground: 1.9, colour: 0 },
      { x: -66.5, z: 10, ground: 1.8, colour: 1 },
      { x: 70, z: 4, ground: 2.1, colour: 2 },
    ],
  };
  const marks = new BeachMarks(layout, 0.5);

  it('puts the pier where the layout says, running out to sea', () => {
    expect(marks.topAt(40, -20 + 60)).toBe(0.5 + PIER.deck);
    expect(marks.topAt(40, -20 + PIER.length - 1)).toBe(0.5 + PIER.deck);
    expect(marks.topAt(40, -21)).toBeNull();
    expect(marks.topAt(40 + PIER.halfWidth + 0.1, 40)).toBeNull();
    // Heading 180: the pier's left is the east.
    expect(marks.topAt(40 + PIER.halfWidth - 0.04, -20 + PIER.lamps.first)).toBe(
      0.5 + PIER.deck + PIER.lamps.top,
    );
  });

  it('says where the landing mark on the head of the pier is', () => {
    const landing = marks.pierLanding();

    expect(landing.x).toBeCloseTo(40, 9);
    expect(landing.z).toBeCloseTo(-20 + PIER_LANDING.x, 9);
    expect(landing.y).toBe(0.5 + PIER.deck);
    expect(marks.topAt(landing.x, landing.z)).toBe(landing.y);
  });

  it('stands the tower on its own sand, its roof highest towards the sea', () => {
    const seaward = marks.topAt(-30, 6 + TOWER.roof.maxX - 0.01) ?? Number.NaN;
    const landward = marks.topAt(-30, 6 + TOWER.roof.minX + 0.01) ?? Number.NaN;

    expect(seaward).toBeCloseTo(2.2 + TOWER.roof.front, 1);
    expect(landward).toBeCloseTo(2.2 + TOWER.roof.back, 1);
    // The ramp comes down on the landward side.
    expect(marks.topAt(-30, 6 + TOWER.ramp.minX + 1)).toBeGreaterThan(2.2);
    expect(marks.topAt(-30, 6 - TOWER.ramp.minX)).toBeNull();
  });

  it('stands every umbrella on its own sand, with open sky between them', () => {
    expect(marks.topAt(-60, 10)).toBe(1.9 + UMBRELLA.tip);
    expect(marks.topAt(70, 4)).toBe(2.1 + UMBRELLA.tip);
    expect(marks.topAt(70 + UMBRELLA.radius + 0.1, 4)).toBeNull();
    expect(marks.topAt(0, 8)).toBeNull();
    expect(marks.topAt(-63.25, 10)).toBeNull(); // between two
    expect(marks.topAt(-65.2, 10)).toBeGreaterThan(1.8 + UMBRELLA.edge);
  });

  it('counts everything as wider by the margin it is given', () => {
    const wide = new BeachMarks(layout, 0.5, 0.25);

    expect(marks.topAt(40 + PIER.halfWidth + 0.2, 40)).toBeNull();
    expect(wide.topAt(40 + PIER.halfWidth + 0.2, 40)).toBe(0.5 + PIER.deck + PIER.rail.height);
    expect(wide.topAt(70 + UMBRELLA.radius + 0.2, 4)).not.toBeNull();
  });

  it('copes with a beach without umbrellas', () => {
    const bare = new BeachMarks({ ...layout, umbrellas: [] }, 0);

    expect(bare.topAt(-60, 10)).toBeNull();
    expect(bare.topAt(40, 40)).toBe(PIER.deck);
  });
});
