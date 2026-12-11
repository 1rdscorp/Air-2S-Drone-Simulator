import { describe, expect, it } from 'vitest';
import {
  BRIDGE,
  bridgeLamps,
  bridgeParts,
  bridgeSolids,
  LANDMARK,
  landmarkSolids,
} from './cityMarks';
import { type Gap, Spans } from './collision';
import { SolidGrid } from './solidGrid';

describe('the landmark tower', () => {
  it('is far taller than it is wide, with a pod high up', () => {
    expect(LANDMARK.mast.top).toBeGreaterThan(250);
    expect(LANDMARK.pod.top).toBeGreaterThan(150);
    expect(LANDMARK.pod.radius).toBeGreaterThan(LANDMARK.shaft.foot);
    expect(LANDMARK.shaft.foot).toBeGreaterThan(LANDMARK.shaft.neck);
    expect(LANDMARK.pod.from).toBeLessThan(LANDMARK.pod.full);
    expect(LANDMARK.pod.full).toBeLessThan(LANDMARK.pod.top);
  });

  it('is solid as rings one inside the other: hall, pod, upper shaft, mast', () => {
    const grid = new SolidGrid([], landmarkSolids({ x: 100, z: -50 }, 5), 0.25);

    expect(grid.topAt(100, -50)).toBe(5 + LANDMARK.mast.top);
    expect(grid.topAt(100 + 3, -50)).toBe(5 + LANDMARK.upper.top);
    expect(grid.topAt(100, -50 + 10)).toBe(5 + LANDMARK.pod.top); // the roof of the pod
    expect(grid.topAt(100 - 18, -50)).toBe(5 + LANDMARK.hall.top);
    expect(grid.topAt(100 - 21, -50)).toBeNull();
  });

  it('has room on the roof of its pod to land beside the upper shaft', () => {
    expect(LANDMARK.pod.radius - LANDMARK.upper.radius).toBeGreaterThan(8);
  });
});

describe('a bridge', () => {
  const place = { x: 200, z: 300 };
  const deck = 5;
  const parts = bridgeParts(place, deck);
  const named = (part: string) => parts.filter((entry) => entry.part === part);

  it('is one deck at the height of the streets, from one end to the other', () => {
    const [found] = named('deck');

    expect(named('deck')).toHaveLength(1);
    expect(found).toMatchObject({
      minX: place.x - BRIDGE.halfWidth,
      maxX: place.x + BRIDGE.halfWidth,
      minZ: place.z - BRIDGE.length / 2,
      maxZ: place.z + BRIDGE.length / 2,
      top: deck,
      base: deck - BRIDGE.thickness,
      solid: true,
    });
  });

  it('has a railing along each side, and lamps on both', () => {
    const rails = named('rail');

    expect(rails).toHaveLength(2);
    expect(Math.min(...rails.map((rail) => rail.minX))).toBe(place.x - BRIDGE.halfWidth);
    expect(Math.max(...rails.map((rail) => rail.maxX))).toBe(place.x + BRIDGE.halfWidth);
    for (const rail of rails) {
      expect(rail.maxX - rail.minX).toBeCloseTo(BRIDGE.rail.thick, 9);
      expect(rail.top).toBe(deck + BRIDGE.rail.height);
      expect(rail.maxZ - rail.minZ).toBe(BRIDGE.length);
    }
    expect(named('lamp-post')).toHaveLength(bridgeLamps().length * 2);
    expect(named('lantern')).toHaveLength(bridgeLamps().length * 2);
    expect(bridgeLamps().length).toBeGreaterThanOrEqual(4);
    // The lamps stand the same way from both ends.
    const lamps = bridgeLamps();
    expect(lamps[0]).toBeCloseTo(-(lamps.at(-1) ?? 0), 9);
  });

  it('stands on two piers in the river and rests on a block at each end', () => {
    const piers = named('pier');
    const blocks = named('abutment');

    expect(piers).toHaveLength(2);
    expect(blocks).toHaveLength(2);
    for (const under of [...piers, ...blocks]) {
      expect(under.top).toBe(deck - BRIDGE.thickness);
      expect(under.base).toBeLessThan(-3); // into the bed of the river
      expect(under.minX).toBeGreaterThanOrEqual(place.x - BRIDGE.halfWidth);
      expect(under.maxX).toBeLessThanOrEqual(place.x + BRIDGE.halfWidth);
      expect(under.solid).toBe(true); // between them there is room under the deck
    }
    expect((piers[0]?.minZ ?? 0) + (piers[1]?.maxZ ?? 0)).toBeCloseTo(place.z * 2, 9);
    expect(Math.min(...blocks.map((block) => block.minZ))).toBe(place.z - BRIDGE.length / 2);
    expect(Math.max(...blocks.map((block) => block.maxZ))).toBe(place.z + BRIDGE.length / 2);
  });

  it('is solid as it is drawn: the road, the railings, the lamp posts', () => {
    const grid = new SolidGrid(bridgeSolids(place, deck), [], 0.25);
    const lamp = named('lamp-post')[0];

    expect(grid.topAt(place.x, place.z)).toBe(deck);
    expect(grid.topAt(place.x + 9, place.z - 50)).toBe(deck);
    expect(grid.topAt(place.x + BRIDGE.halfWidth - 0.1, place.z + 3)).toBe(
      deck + BRIDGE.rail.height,
    );
    expect(grid.topAt(place.x - BRIDGE.halfWidth - 0.2, place.z + 3)).toBe(
      deck + BRIDGE.rail.height,
    );
    expect(grid.topAt(lamp?.minX ?? 0, lamp?.minZ ?? 0)).toBe(deck + BRIDGE.lamps.top);
    // Beside the bridge and beyond its ends there is nothing of it.
    expect(grid.topAt(place.x + BRIDGE.halfWidth + 0.3, place.z)).toBeNull();
    expect(grid.topAt(place.x, place.z + BRIDGE.length / 2 + 0.3)).toBeNull();
    // The lanterns are drawn but not solid: they sit on the posts.
    // And the piers and the blocks at the ends, which stand in the way under the road.
    expect(bridgeSolids(place, deck)).toHaveLength(1 + 2 + bridgeLamps().length * 2 + 4);
  });
});

describe('room under a bridge', () => {
  const place = { x: 200, z: 300 };
  const deck = 5;
  const river = 0;
  const grid = new SolidGrid(bridgeSolids(place, deck), [], 0.25);
  const spans = new Spans();
  const room = (x: number, z: number, y: number, ground = river - 3): Gap => {
    grid.spansAt(x, z, spans.clear());
    return spans.gapFor(ground, y, { floor: NaN, ceiling: NaN });
  };
  const underside = deck - BRIDGE.thickness;

  it('has room between the water and the deck, from one side of the bridge to the other', () => {
    for (const across of [-BRIDGE.halfWidth - 0.2, -6, 0, 6, BRIDGE.halfWidth + 0.2]) {
      expect(room(place.x + across, place.z, river + 1.5), `${across} m across`).toEqual({
        floor: river - 3,
        ceiling: underside,
      });
    }
    // Enough for an aircraft, with water below it.
    expect(underside - river).toBeGreaterThan(3);
  });

  it('has the road on top as it always was', () => {
    expect(room(place.x, place.z, deck)).toEqual({ floor: deck, ceiling: Infinity });
    expect(room(place.x, place.z, deck + 40)).toEqual({ floor: deck, ceiling: Infinity });
    // The railing stands on the deck: a height inside it is above the room it is given.
    const top = deck + BRIDGE.rail.height;
    expect(room(place.x + BRIDGE.halfWidth - 0.1, place.z + 3, top).floor).toBe(top);
    expect(room(place.x + BRIDGE.halfWidth - 0.1, place.z + 3, deck + 0.3).ceiling).toBe(underside);
  });

  it('has its piers standing in the water, and its ends on the banks', () => {
    const parts = bridgeParts(place, deck);
    const pier = parts.find((entry) => entry.part === 'pier');
    const block = parts.find((entry) => entry.part === 'abutment');
    if (!pier || !block) {
      throw new Error('no pier or no block');
    }
    const at = (part: typeof pier): [number, number] => [
      (part.minX + part.maxX) / 2,
      (part.minZ + part.maxZ) / 2,
    ];

    expect(room(...at(pier), river + 1.5)).toEqual({ floor: deck, ceiling: Infinity });
    expect(room(...at(block), river + 1.5)).toEqual({ floor: deck, ceiling: Infinity });
    // Beside a pier, and between the two of them, the way is free.
    expect(room(pier.minX + 4, pier.maxZ + 0.3, river + 1.5).ceiling).toBe(underside);
    expect(room(pier.minX + 4, pier.minZ - 0.3, river + 1.5).ceiling).toBe(underside);
  });

  it('is thick enough to be told from a kerb', () => {
    expect(BRIDGE.thickness).toBeGreaterThan(0.5);
  });
});
