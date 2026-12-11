import { describe, expect, it } from 'vitest';
import { createRandom } from './noise';
import {
  checkDetail,
  childrenOf,
  type ChunkNode,
  DEFAULT_DETAIL,
  distanceTo,
  nodeKey,
  nodeSize,
  rootsAround,
  scaledDetail,
  selectChunks,
  type TerrainDetail,
  type View,
} from './quadtree';

const DETAIL = DEFAULT_DETAIL;
const everythingBuilt = (): boolean => true;
const onTheGround = (x: number, z: number): View => ({ x, y: 2, z, ground: 0 });

/** How many of the tiles a spot on the ground lies in. Spots on a border are not asked for. */
function tilesOver(tiles: ChunkNode[], x: number, z: number, detail = DETAIL): ChunkNode[] {
  return tiles.filter((tile) => {
    const size = nodeSize(detail, tile.level);
    return (
      x > tile.ix * size &&
      x < (tile.ix + 1) * size &&
      z > tile.iz * size &&
      z < (tile.iz + 1) * size
    );
  });
}

/** Spots all over the land the biggest tiles cover, none of them on a tile border. */
function spots(view: View, count: number): [number, number][] {
  const random = createRandom(31);
  const centreX = (Math.floor(view.x / DETAIL.rootSize) + 0.5) * DETAIL.rootSize;
  const centreZ = (Math.floor(view.z / DETAIL.rootSize) + 0.5) * DETAIL.rootSize;
  const reach = DETAIL.rootSize * 3;
  const near: [number, number][] = Array.from({ length: count / 2 }, () => [
    view.x + (random() - 0.5) * 600 + 0.123,
    view.z + (random() - 0.5) * 600 + 0.123,
  ]);
  const far: [number, number][] = Array.from({ length: count / 2 }, () => [
    centreX + (random() - 0.5) * reach * 0.999 + 0.0123,
    centreZ + (random() - 0.5) * reach * 0.999 + 0.0123,
  ]);
  return [...near, ...far];
}

describe('tiles', () => {
  it('halve in size with every level, down to squares of the lattice', () => {
    expect(nodeSize(DETAIL, 0)).toBe(4096);
    expect(nodeSize(DETAIL, 1)).toBe(2048);
    expect(nodeSize(DETAIL, DETAIL.maxLevel) / DETAIL.cells).toBe(2);
    expect(() => {
      checkDetail(DETAIL);
    }).not.toThrow();
  });

  it('refuses a detail whose finest squares do not fit the lattice', () => {
    expect(() => {
      checkDetail({ ...DETAIL, cells: 24 });
    }).toThrow(/lattice/);
    expect(() => {
      checkDetail({ ...DETAIL, maxLevel: 8 });
    }).toThrow(/lattice/);
  });

  it('are replaced by four that cover the same land', () => {
    const parent = { level: 2, ix: -3, iz: 5 };
    const children = childrenOf(parent);
    const size = nodeSize(DETAIL, 2);

    expect(children).toHaveLength(4);
    expect(new Set(children.map(nodeKey)).size).toBe(4);
    for (const child of children) {
      expect(child.level).toBe(3);
      expect(child.ix * (size / 2)).toBeGreaterThanOrEqual(parent.ix * size);
      expect((child.ix + 1) * (size / 2)).toBeLessThanOrEqual((parent.ix + 1) * size);
      expect(child.iz * (size / 2)).toBeGreaterThanOrEqual(parent.iz * size);
      expect((child.iz + 1) * (size / 2)).toBeLessThanOrEqual((parent.iz + 1) * size);
    }
  });

  it('measure distance to their nearest point, with the height above the land', () => {
    const tile = { level: 0, ix: 0, iz: 0 };

    expect(distanceTo(tile, { x: 100, y: 0, z: 100, ground: 0 }, DETAIL)).toBe(0);
    expect(distanceTo(tile, { x: -30, y: 0, z: 100, ground: 0 }, DETAIL)).toBe(30);
    expect(distanceTo(tile, { x: -30, y: 50, z: -40, ground: 10 }, DETAIL)).toBeCloseTo(
      Math.hypot(30, 40, 40),
      9,
    );
    // Below the surface counts as on it.
    expect(distanceTo(tile, { x: 5, y: -20, z: 5, ground: 0 }, DETAIL)).toBe(0);
  });

  it('the biggest ones are kept all round the one the viewer is over', () => {
    const roots = rootsAround(onTheGround(5000, -100), DETAIL);

    expect(roots).toHaveLength(9);
    expect(roots.map(nodeKey)).toContain('0/1/-1');
    expect(roots.every((root) => Math.abs(root.ix - 1) <= 1 && Math.abs(root.iz + 1) <= 1)).toBe(
      true,
    );
  });
});

describe('choosing the tiles to draw', () => {
  it('covers the land exactly once: no gaps and no overlap', () => {
    for (const view of [onTheGround(0, 0), onTheGround(1234.5, -987.6), onTheGround(-4096, 4096)]) {
      const { draw, missing } = selectChunks(view, DETAIL, everythingBuilt);

      expect(missing).toEqual([]);
      for (const [x, z] of spots(view, 600)) {
        expect(tilesOver(draw, x, z), `at ${x}, ${z}`).toHaveLength(1);
      }
    }
  });

  it('draws the finest tiles under the viewer and coarser ones further away', () => {
    const view = onTheGround(300, 300);
    const { draw } = selectChunks(view, DETAIL, everythingBuilt);
    const levelAt = (x: number, z: number): number => tilesOver(draw, x, z)[0]?.level ?? -1;

    expect(levelAt(300.5, 300.5)).toBe(DETAIL.maxLevel);
    expect(levelAt(300.5 + 400, 300.5)).toBeLessThan(DETAIL.maxLevel);
    expect(levelAt(300.5 + 400, 300.5)).toBeGreaterThan(levelAt(300.5 + 3000, 300.5));
    expect(levelAt(300.5 + 3000, 300.5)).toBeGreaterThan(levelAt(300.5 + 7000, 300.5));
    expect(levelAt(300.5 + 7000, 300.5)).toBeLessThanOrEqual(1);
    // Never further away than the tile is allowed to be for its size.
    for (const tile of draw) {
      if (tile.level > 0) {
        const parentSize = nodeSize(DETAIL, tile.level - 1);
        expect(distanceTo(tile, view, DETAIL)).toBeLessThan(
          DETAIL.splitFactor * parentSize + parentSize,
        );
      }
    }
  });

  it('draws a sensible number of tiles', () => {
    const { draw } = selectChunks(onTheGround(100, 100), DETAIL, everythingBuilt);

    expect(draw.length).toBeGreaterThan(100);
    expect(draw.length).toBeLessThan(400);
  });

  it('needs less detail from high up', () => {
    const low = selectChunks({ x: 0, y: 2, z: 0, ground: 0 }, DETAIL, everythingBuilt);
    const high = selectChunks({ x: 0, y: 400, z: 0, ground: 0 }, DETAIL, everythingBuilt);
    const finest = (tiles: ChunkNode[]): number => Math.max(...tiles.map((tile) => tile.level));

    expect(finest(low.draw)).toBe(DETAIL.maxLevel);
    expect(finest(high.draw)).toBeLessThan(DETAIL.maxLevel - 1);
    expect(high.draw.length).toBeLessThan(low.draw.length);
  });

  it('counts height above the land, not above sea level', () => {
    const onAHill = selectChunks({ x: 0, y: 402, z: 0, ground: 400 }, DETAIL, everythingBuilt);

    expect(Math.max(...onAHill.draw.map((tile) => tile.level))).toBe(DETAIL.maxLevel);
  });
});

describe('while tiles are still being built', () => {
  it('draws nothing and asks for the biggest tiles when there is nothing at all', () => {
    const { draw, missing } = selectChunks(onTheGround(0, 0), DETAIL, () => false);

    expect(draw).toEqual([]);
    expect(missing).toHaveLength(9);
    expect(missing.every((tile) => tile.level === 0)).toBe(true);
  });

  it('draws a tile until all four of its smaller ones are there', () => {
    const built = new Set(rootsAround(onTheGround(10, 10), DETAIL).map(nodeKey));
    const isBuilt = (tile: ChunkNode): boolean => built.has(nodeKey(tile));
    const home = { level: 0, ix: 0, iz: 0 };

    const first = selectChunks(onTheGround(10, 10), DETAIL, isBuilt);
    expect(first.draw.map(nodeKey)).toContain('0/0/0');
    expect(first.missing.map(nodeKey)).toEqual(
      expect.arrayContaining(childrenOf(home).map(nodeKey)),
    );

    // Three of the four arrive: the big tile is still drawn, and the three are kept.
    childrenOf(home)
      .slice(0, 3)
      .forEach((tile) => built.add(nodeKey(tile)));
    const partly = selectChunks(onTheGround(10, 10), DETAIL, isBuilt);
    expect(partly.draw.map(nodeKey)).toContain('0/0/0');
    expect(partly.draw.some((tile) => tile.level === 1 && tile.ix >= 0 && tile.ix <= 1)).toBe(
      false,
    );
    expect(partly.used.map(nodeKey)).toEqual(
      expect.arrayContaining(childrenOf(home).slice(0, 3).map(nodeKey)),
    );

    // The fourth arrives: now the four are drawn instead.
    childrenOf(home).forEach((tile) => built.add(nodeKey(tile)));
    const { draw } = selectChunks(onTheGround(10, 10), DETAIL, isBuilt);
    expect(draw.map(nodeKey)).not.toContain('0/0/0');
    expect(draw.map(nodeKey)).toEqual(expect.arrayContaining(childrenOf(home).map(nodeKey)));
  });

  it('asks for broad shapes before fine ones, and for near before far', () => {
    const built = new Set<string>();
    const isBuilt = (tile: ChunkNode): boolean => built.has(nodeKey(tile));
    const view = onTheGround(10, 10);
    // Build the biggest tiles and two levels below the home tile, leave the rest.
    rootsAround(view, DETAIL).forEach((tile) => built.add(nodeKey(tile)));
    childrenOf({ level: 0, ix: 0, iz: 0 }).forEach((tile) => built.add(nodeKey(tile)));

    const { missing } = selectChunks(view, DETAIL, isBuilt);

    expect(missing.length).toBeGreaterThan(4);
    for (let i = 1; i < missing.length; i++) {
      const before = missing[i - 1];
      const after = missing[i];
      if (!before || !after) {
        continue;
      }
      expect(after.level).toBeGreaterThanOrEqual(before.level);
      if (after.level === before.level) {
        expect(distanceTo(after, view, DETAIL)).toBeGreaterThanOrEqual(
          distanceTo(before, view, DETAIL),
        );
      }
    }
  });

  it('never leaves a hole, whatever order the tiles arrive in, and ends with everything', () => {
    const random = createRandom(8);
    const view = onTheGround(777, -333);
    const built = new Set(rootsAround(view, DETAIL).map(nodeKey));
    const isBuilt = (tile: ChunkNode): boolean => built.has(nodeKey(tile));
    const where = spots(view, 200);

    let rounds = 0;
    for (;;) {
      const { draw, missing } = selectChunks(view, DETAIL, isBuilt);
      for (const [x, z] of where) {
        expect(tilesOver(draw, x, z)).toHaveLength(1);
      }
      if (missing.length === 0) {
        break;
      }
      // A few of the wanted tiles arrive, not necessarily the most urgent ones.
      for (let n = 0; n < 5; n++) {
        const arrived = missing[Math.floor(random() * missing.length)];
        if (arrived) {
          built.add(nodeKey(arrived));
        }
      }
      expect(++rounds).toBeLessThan(2000);
    }

    const settled = selectChunks(view, DETAIL, isBuilt);
    const ideal = selectChunks(view, DETAIL, everythingBuilt);
    expect(settled.draw.map(nodeKey).sort()).toEqual(ideal.draw.map(nodeKey).sort());
  });

  it('keeps every tile it relies on: the drawn ones and all the bigger ones above them', () => {
    const { draw, used } = selectChunks(onTheGround(50, 50), DETAIL, everythingBuilt);
    const kept = new Set(used.map(nodeKey));

    for (const tile of draw) {
      let node: ChunkNode = tile;
      while (node.level > 0) {
        expect(kept.has(nodeKey(node))).toBe(true);
        node = { level: node.level - 1, ix: Math.floor(node.ix / 2), iz: Math.floor(node.iz / 2) };
      }
      expect(kept.has(nodeKey(node))).toBe(true);
    }
  });
});

describe('other levels of detail', () => {
  it('a larger split factor draws fine tiles further out', () => {
    const wide: TerrainDetail = { ...DETAIL, splitFactor: 2.5 };
    const view = onTheGround(0.5, 0.5);
    const finestReach = (detail: TerrainDetail): number => {
      const { draw } = selectChunks(view, detail, everythingBuilt);
      return draw.filter((tile) => tile.level === detail.maxLevel).length;
    };

    expect(finestReach(wide)).toBeGreaterThan(finestReach(DETAIL));
  });
});

describe('detail by graphics quality', () => {
  const flying: View = { x: 37, y: 60, z: -112, ground: 0 };

  it('is the detail itself at 1: Medium changes nothing', () => {
    expect(scaledDetail(DETAIL)).toBe(DETAIL);
    expect(scaledDetail(DETAIL, 1)).toBe(DETAIL);
  });

  it('keeps land fine further out for more, nearer for less, with the same finest tiles', () => {
    const count = (land: number): number =>
      selectChunks(flying, scaledDetail(DETAIL, land), everythingBuilt).draw.length;

    expect(scaledDetail(DETAIL, 1.8).splitFactor).toBeCloseTo(DETAIL.splitFactor * 1.8, 9);
    expect(count(0.75)).toBeLessThan(count(1));
    expect(count(1.35)).toBeGreaterThan(count(1));
    expect(count(1.8)).toBeGreaterThan(count(1.35));
    for (const land of [0.75, 1.35, 1.8]) {
      const detail = scaledDetail(DETAIL, land);
      expect(detail.maxLevel).toBe(DETAIL.maxLevel);
      expect(detail.cells).toBe(DETAIL.cells);
      expect(() => {
        checkDetail(detail);
      }).not.toThrow();
    }
  });
});
