import type { Spans } from './collision';
import { type Cover, createCover } from './terrain/cover';
import type { HeightField } from './terrain/heightField';

/**
 * Where the trees stand. Like the land, the forest is worked out from the seed and is
 * never stored: any spot can be asked whether a tree stands there, and gets the same
 * answer every time. The pictures and the collisions both ask here.
 *
 * Where woods grow at all is the land's cover rule (`TerrainShape.cover`), which also
 * tints the land; the forest only adds the single trees.
 */

/** How the trees stand and how big they are. Heights and distances in metres. */
export interface TreeRules {
  /** One tree at most per square of this size. */
  spacing: number;
  /** Height of a full-grown tree, smallest and tallest. */
  smallest: number;
  tallest: number;
  /** Widest part of the crown, as a share of the tree's height. */
  crownShare: number;
  /**
   * What kind of tree. A conifer (the default) is a cone from its tip down to the ground;
   * a palm is a bare trunk with a crown of fronds on top that droop towards their tips.
   */
  kind?: 'conifer' | 'palm';
}

export interface Tree {
  x: number;
  z: number;
  /** Height of the ground it stands on. */
  ground: number;
  height: number;
  /** Radius of the crown at its widest. */
  radius: number;
  /** A number from 0 to 1 that is different for every tree: for its colour and the way it is turned. */
  variety: number;
}

/** Where the crown begins, as a share of the tree's height from the ground. */
export const CROWN_STARTS_AT = 0.15;
/** How far the tips of a palm's fronds hang below its top, as a share of its height. */
export const PALM_DROOP = 0.2;

/**
 * The trunks, as shares of the crown's radius: a conifer's at its foot, and a palm's with
 * the bow it grows in. `forestView.ts` draws them from the same numbers.
 */
export const CONIFER_TRUNK = 0.14;
export const PALM_TRUNK = { foot: 0.06, bow: 0.09 } as const;
/** A trunk counts as this much thicker than it is, for the aircraft's own width, in metres. */
const TRUNK_MARGIN_M = 0.2;
/** How thick a palm's crown of fronds is taken to be: a share of its height, and at least this, in metres. */
const PALM_CROWN = { share: 0.1, least: 0.6 } as const;

/** A whole number that is thoroughly different for every cell and seed. */
function hash(ix: number, iz: number, seed: number): number {
  let h =
    (Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1) ^ Math.imul(seed + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}

/** Three numbers from 0 to 1 out of one hash. */
function shares(h: number): [number, number, number] {
  return [(h & 0x3ff) / 1024, ((h >>> 10) & 0x3ff) / 1024, ((h >>> 20) & 0xfff) / 4096];
}

/** Cells remembered at most; the aircraft only ever asks about the ones round it. */
const REMEMBERED_CELLS = 30000;

export class Forest {
  private readonly cover: Cover;
  private readonly seed: number;
  private readonly remembered = new Map<number, Tree | null>();

  /**
   * @param where left out, trees grow wherever the cover rule lets them; given, only on
   *   the spots it says yes to. A place with two kinds of tree has a forest for each.
   */
  constructor(
    private readonly field: HeightField,
    readonly rules: TreeRules,
    private readonly where?: (x: number, z: number) => boolean,
  ) {
    const cover = field.shape.cover;
    if (!cover) {
      throw new Error('A forest needs land with a cover rule: that says where woods grow');
    }
    this.seed = field.shape.seed;
    this.cover = createCover(cover, this.seed);
  }

  /** The tree in one square of the grid, if one stands there. */
  treeInCell(ix: number, iz: number): Tree | null {
    // Good for a hundred kilometres in every direction; further out cells would be mixed up.
    const key = (ix + 32768) * 65536 + (iz + 32768);
    const known = this.remembered.get(key);
    if (known !== undefined) {
      return known;
    }
    const tree = this.grow(ix, iz);
    if (this.remembered.size >= REMEMBERED_CELLS) {
      this.remembered.clear();
    }
    this.remembered.set(key, tree);
    return tree;
  }

  /** Every tree in a square of land with its north-west corner at `x0`, `z0`. */
  treesIn(x0: number, z0: number, size: number): Tree[] {
    const { spacing } = this.rules;
    const trees: Tree[] = [];
    const fromX = Math.floor(x0 / spacing);
    const fromZ = Math.floor(z0 / spacing);
    const toX = Math.ceil((x0 + size) / spacing);
    const toZ = Math.ceil((z0 + size) / spacing);
    for (let iz = fromZ; iz < toZ; iz++) {
      for (let ix = fromX; ix < toX; ix++) {
        const tree = this.treeInCell(ix, iz);
        if (tree && tree.x >= x0 && tree.x < x0 + size && tree.z >= z0 && tree.z < z0 + size) {
          trees.push(tree);
        }
      }
    }
    return trees;
  }

  /**
   * The height of the top of the tree over a spot, or null where the sky is open. A
   * conifer is a cone: its tip at the trunk, falling away to the edge of the crown. A
   * palm is a shallow dome of fronds: highest at the trunk, drooping towards the tips.
   */
  topAt(x: number, z: number): number | null {
    const { spacing } = this.rules;
    const cx = Math.floor(x / spacing);
    const cz = Math.floor(z / spacing);
    let top: number | null = null;
    for (let iz = cz - 1; iz <= cz + 1; iz++) {
      for (let ix = cx - 1; ix <= cx + 1; ix++) {
        const tree = this.treeInCell(ix, iz);
        if (!tree) {
          continue;
        }
        const distance = Math.hypot(x - tree.x, z - tree.z);
        if (distance < tree.radius) {
          const share = distance / tree.radius;
          const fall =
            this.rules.kind === 'palm'
              ? tree.height * PALM_DROOP * share * share
              : tree.height * (1 - CROWN_STARTS_AT) * share;
          const height = tree.ground + tree.height - fall;
          top = top === null ? height : Math.max(top, height);
        }
      }
    }
    return top;
  }

  /**
   * What of the trees is solid over a spot, added to `spans`: the trunk from the ground
   * up, and the crown from its underside to its top. Between the trunks and below the
   * crowns there is room to fly. The tops are those of `topAt`.
   */
  spansAt(x: number, z: number, spans: Spans): void {
    const { spacing, kind } = this.rules;
    const cx = Math.floor(x / spacing);
    const cz = Math.floor(z / spacing);
    for (let iz = cz - 1; iz <= cz + 1; iz++) {
      for (let ix = cx - 1; ix <= cx + 1; ix++) {
        const tree = this.treeInCell(ix, iz);
        if (!tree) {
          continue;
        }
        const distance = Math.hypot(x - tree.x, z - tree.z);
        if (distance >= tree.radius) {
          continue;
        }
        const share = distance / tree.radius;
        if (kind === 'palm') {
          const top = tree.ground + tree.height * (1 - PALM_DROOP * share * share);
          const thick = Math.max(tree.height * PALM_CROWN.share, PALM_CROWN.least);
          spans.add(top - thick, top);
          if (distance < tree.radius * (PALM_TRUNK.foot + PALM_TRUNK.bow) + TRUNK_MARGIN_M) {
            spans.column(top);
          }
        } else {
          const under = tree.ground + tree.height * CROWN_STARTS_AT;
          spans.add(under, tree.ground + tree.height - tree.height * (1 - CROWN_STARTS_AT) * share);
          if (distance < tree.radius * CONIFER_TRUNK + TRUNK_MARGIN_M) {
            spans.column(under);
          }
        }
      }
    }
  }

  private grow(ix: number, iz: number): Tree | null {
    const rules = this.rules;
    const [a, b, c] = shares(hash(ix, iz, this.seed));
    // Somewhere in its square, but not so near the edge that two crowns grow into one.
    const x = (ix + 0.15 + a * 0.7) * rules.spacing;
    const z = (iz + 0.15 + b * 0.7) * rules.spacing;
    if (this.where && !this.where(x, z)) {
      return null;
    }

    const ground = this.field.heightAt(x, z);
    const reach = 2;
    const rise =
      Math.hypot(
        this.field.sample(x + reach, z) - this.field.sample(x - reach, z),
        this.field.sample(x, z + reach) - this.field.sample(x, z - reach),
      ) /
      (2 * reach);
    const slope = (Math.atan(rise) * 180) / Math.PI;
    // The thicker the cover, the more likely a tree stands in this square.
    if (c >= this.cover.at(x, z, ground, slope)) {
      return null;
    }

    const variety = (a * 7 + b * 13 + c * 17) % 1;
    // Smaller towards the line where the woods end.
    const stunted = 1 - 0.55 * this.cover.nearLine(x, z, ground);
    const height = (rules.smallest + (rules.tallest - rules.smallest) * variety) * stunted;
    return { x, z, ground, height, radius: height * rules.crownShare, variety };
  }
}
