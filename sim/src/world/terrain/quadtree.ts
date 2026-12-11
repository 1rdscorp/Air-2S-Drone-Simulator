import { LATTICE_M } from './heightField';

/**
 * Which tiles of land to draw, and how finely.
 *
 * The land is covered by big square tiles. A tile that is near the viewer is replaced by
 * four tiles of half the size, each with the same number of triangles, and so on: fine
 * detail close by, broad shapes far away. This file only decides; it draws nothing.
 */

/** How detailed the land is drawn. */
export interface TerrainDetail {
  /** Side of the biggest tiles, in metres. */
  rootSize: number;
  /** How many times a tile can be halved. */
  maxLevel: number;
  /** Squares along one side of every tile. */
  cells: number;
  /** A tile is halved when the viewer is nearer than this many of its side lengths. */
  splitFactor: number;
  /** How many of the biggest tiles are kept around the one the viewer is over. */
  rootRing: number;
}

/**
 * The finest tiles have squares of `LATTICE_M`; land is drawn out to at least 4 km.
 * The graphics quality makes `splitFactor` bigger or smaller (`scaledDetail`).
 */
export const DEFAULT_DETAIL: TerrainDetail = {
  rootSize: 4096,
  maxLevel: 6,
  cells: 32,
  splitFactor: 1.5,
  rootRing: 1,
};

/**
 * The same detail with land kept fine `land` times as far from the viewer. The finest
 * tiles stay what they are, so what the aircraft meets is drawn the same in every quality.
 */
export function scaledDetail(detail: TerrainDetail, land = 1): TerrainDetail {
  return land === 1 ? detail : { ...detail, splitFactor: detail.splitFactor * land };
}

/** One tile: `level` 0 is the biggest; `ix`, `iz` count tiles of that size east and south. */
export interface ChunkNode {
  level: number;
  ix: number;
  iz: number;
}

/** Where the viewer is. */
export interface View {
  x: number;
  y: number;
  z: number;
  /** Height of the land straight below the viewer. */
  ground: number;
}

export function nodeSize(detail: TerrainDetail, level: number): number {
  return detail.rootSize / 2 ** level;
}

export function nodeKey(node: ChunkNode): string {
  return `${node.level}/${node.ix}/${node.iz}`;
}

/** The four tiles of half the size that cover the same land. */
export function childrenOf(node: ChunkNode): ChunkNode[] {
  const level = node.level + 1;
  const ix = node.ix * 2;
  const iz = node.iz * 2;
  return [
    { level, ix, iz },
    { level, ix: ix + 1, iz },
    { level, ix, iz: iz + 1 },
    { level, ix: ix + 1, iz: iz + 1 },
  ];
}

/** Checks that the finest tiles line up with the lattice the surface is defined on. */
export function checkDetail(detail: TerrainDetail): void {
  const finest = nodeSize(detail, detail.maxLevel) / detail.cells;
  if (finest < LATTICE_M || !Number.isInteger(finest / LATTICE_M)) {
    throw new Error(
      `Terrain detail does not fit the lattice: finest square ${finest} m, lattice ${LATTICE_M} m`,
    );
  }
}

/** Distance from the viewer to the nearest point of a tile, counting the viewer's height above the land. */
export function distanceTo(node: ChunkNode, view: View, detail: TerrainDetail): number {
  const size = nodeSize(detail, node.level);
  const x0 = node.ix * size;
  const z0 = node.iz * size;
  const dx = Math.max(x0 - view.x, 0, view.x - (x0 + size));
  const dz = Math.max(z0 - view.z, 0, view.z - (z0 + size));
  const up = Math.max(view.y - view.ground, 0);
  return Math.hypot(dx, dz, up);
}

export function wantsSplit(node: ChunkNode, view: View, detail: TerrainDetail): boolean {
  return (
    node.level < detail.maxLevel &&
    distanceTo(node, view, detail) < detail.splitFactor * nodeSize(detail, node.level)
  );
}

/** The biggest tiles around the viewer. */
export function rootsAround(view: View, detail: TerrainDetail): ChunkNode[] {
  const centreX = Math.floor(view.x / detail.rootSize);
  const centreZ = Math.floor(view.z / detail.rootSize);
  const roots: ChunkNode[] = [];
  for (let dz = -detail.rootRing; dz <= detail.rootRing; dz++) {
    for (let dx = -detail.rootRing; dx <= detail.rootRing; dx++) {
      roots.push({ level: 0, ix: centreX + dx, iz: centreZ + dz });
    }
  }
  return roots;
}

export interface Selection {
  /** The tiles to draw. They cover the land once: no gaps between them and no overlap. */
  draw: ChunkNode[];
  /** Tiles that are wanted but not built yet, the most urgent first. */
  missing: ChunkNode[];
  /** Every tile that was looked at and is built. None of these may be thrown away yet. */
  used: ChunkNode[];
}

/**
 * Chooses the tiles to draw for a viewer.
 *
 * A tile is only replaced by its four smaller ones once all four are built; until then
 * the tile itself is drawn. So there is never a hole while finer land is being made, and
 * what is drawn once everything is built depends on nothing but where the viewer is.
 */
export function selectChunks(
  view: View,
  detail: TerrainDetail,
  isReady: (node: ChunkNode) => boolean,
): Selection {
  const draw: ChunkNode[] = [];
  const missing: { node: ChunkNode; distance: number }[] = [];
  const used: ChunkNode[] = [];

  const visit = (node: ChunkNode): void => {
    used.push(node);
    if (wantsSplit(node, view, detail)) {
      const children = childrenOf(node);
      const unbuilt = children.filter((child) => !isReady(child));
      if (unbuilt.length === 0) {
        children.forEach(visit);
        return;
      }
      for (const child of children) {
        if (isReady(child)) {
          used.push(child); // built already: keep it for when its siblings arrive
        } else {
          missing.push({ node: child, distance: distanceTo(child, view, detail) });
        }
      }
    }
    draw.push(node);
  };

  for (const root of rootsAround(view, detail)) {
    if (isReady(root)) {
      visit(root);
    } else {
      missing.push({ node: root, distance: distanceTo(root, view, detail) });
    }
  }

  // Broad shapes before fine ones, and near before far.
  missing.sort((a, b) => a.node.level - b.node.level || a.distance - b.distance);
  return { draw, missing: missing.map((entry) => entry.node), used };
}
