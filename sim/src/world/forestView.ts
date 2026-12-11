import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  type Object3D,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vec3 } from './collision';
import {
  CONIFER_TRUNK,
  CROWN_STARTS_AT,
  type Forest,
  PALM_DROOP,
  PALM_TRUNK as PALM_TRUNK_SHAPE,
  type Tree,
} from './forest';

/**
 * Draws the forest round the viewer. The trees of each square of land are one object
 * that the graphics card draws in one go, however many trees it holds. Near the viewer
 * a tree has a trunk and a crown in two tiers; further away it is a single cone.
 */

export interface ForestViewOptions {
  forest: Forest;
  /** Everything drawn is put in here. */
  root: Object3D;
  /** Side of one square of forest, in metres. A whole number of the forest's own squares. */
  tile?: number;
  /** Trees are drawn out to this distance, and in full shape out to `nearReach`, in metres. */
  reach?: number;
  nearReach?: number;
  /** Both distances are this many times as long: the graphics quality. Left out: 1. */
  detail?: number;
}

/** Squares of forest built per frame while flying. Building one takes about a millisecond. */
const TILES_PER_FRAME = 2;
/** A square changes between full and simple trees a little later than it would have to, so it does not flip back and forth. */
const HYSTERESIS_M = 40;

const TRUNK = 0x6b5138;
const CROWN_LOW = 0x3d7340;
const CROWN_HIGH = 0x4f8a4c;

/** Gives every point of a shape one colour. */
function painted(geometry: BufferGeometry, hex: number): BufferGeometry {
  const color = new Color(hex);
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

/**
 * A conifer one unit high whose crown is one unit in radius; each tree stretches it to
 * its own size. With a trunk and two tiers of branches.
 */
export function createTreeGeometry(): BufferGeometry {
  const trunk = painted(new CylinderGeometry(0.1, CONIFER_TRUNK, CROWN_STARTS_AT + 0.05, 5), TRUNK);
  trunk.translate(0, (CROWN_STARTS_AT + 0.05) / 2, 0);
  const lower = painted(new ConeGeometry(1, 0.5, 7), CROWN_LOW);
  lower.translate(0, CROWN_STARTS_AT + 0.25, 0);
  const upper = painted(new ConeGeometry(0.66, 0.52, 7), CROWN_HIGH);
  upper.translate(0, 0.48 + 0.26, 0);
  const tree = mergeGeometries([trunk, lower, upper]);
  [trunk, lower, upper].forEach((part) => {
    part.dispose();
  });
  tree.name = 'tree';
  return tree;
}

/** The same tree as a single open cone, for the ones far away. */
export function createFarTreeGeometry(): BufferGeometry {
  const cone = painted(new ConeGeometry(0.85, 1 - CROWN_STARTS_AT * 0.5, 5, 1, true), CROWN_LOW);
  cone.translate(0, CROWN_STARTS_AT * 0.5 + (1 - CROWN_STARTS_AT * 0.5) / 2, 0);
  cone.name = 'far-tree';
  return cone;
}

const PALM_TRUNK = 0x8a7558;
const FROND = 0x4f8f3e;
const FROND_DARK = 0x3a7434;

/**
 * One frond of a palm: a blade that rises a little from the top of the trunk, bends
 * over and hangs down to its tip one unit out. Folded along its middle like a roof, so
 * it is seen from every side. `turn` is the way it points, in radians.
 */
function frond(turn: number, lift: number, folded: boolean, hex: number): BufferGeometry {
  // Along the blade: how far out, how high (above the top of the trunk), how wide.
  const ribs: [number, number, number][] = [
    [0.04, 0, 0.05],
    [0.42, lift, 0.2],
    [0.8, lift - PALM_DROOP * 0.45, 0.15],
    [1, -PALM_DROOP, 0],
  ];
  const fold = folded ? 0.035 : 0;
  const points: number[] = [];
  const corners: number[] = [];
  ribs.forEach(([out, up, width]) => {
    // Left edge, spine, right edge; the spine stands a little proud of the edges.
    points.push(out, 1 + up - fold, -width, out, 1 + up, 0, out, 1 + up - fold, width);
  });
  for (let rib = 0; rib < ribs.length - 1; rib++) {
    const a = rib * 3;
    const b = a + 3;
    if (folded) {
      corners.push(a, a + 1, b + 1, a, b + 1, b, a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
    } else {
      corners.push(a, a + 2, b + 2, a, b + 2, b);
    }
  }
  const blade = new BufferGeometry();
  blade.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  blade.setIndex(corners);
  blade.computeVertexNormals();
  blade.rotateY(turn);
  return painted(blade, hex);
}

/**
 * A palm one unit high whose fronds reach one unit out; each tree stretches it to its
 * own size. A slightly bowed trunk and a crown of drooping fronds.
 */
export function createPalmGeometry(): BufferGeometry {
  const trunk = painted(new CylinderGeometry(0.035, PALM_TRUNK_SHAPE.foot, 1, 5, 4), PALM_TRUNK);
  trunk.translate(0, 0.5, 0);
  // A palm never grows dead straight: the trunk bows out and comes back under its crown.
  const at = trunk.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    at.setX(i, at.getX(i) + Math.sin(at.getY(i) * Math.PI) * PALM_TRUNK_SHAPE.bow);
  }
  trunk.computeVertexNormals();
  const parts = [trunk];
  const fronds = 9;
  for (let i = 0; i < fronds; i++) {
    // Every other one stands a little higher and is a little darker.
    const high = i % 2 === 0;
    parts.push(
      frond((i / fronds) * Math.PI * 2, high ? 0.05 : 0.015, true, high ? FROND : FROND_DARK),
    );
  }
  const palm = mergeGeometries(parts.map((part) => part.toNonIndexed()));
  parts.forEach((part) => {
    part.dispose();
  });
  palm.name = 'palm';
  return palm;
}

/** The same palm with a three-sided trunk and five flat fronds, for the ones far away. */
export function createFarPalmGeometry(): BufferGeometry {
  const trunk = painted(new CylinderGeometry(0.04, 0.06, 1, 3, 1, true), PALM_TRUNK);
  trunk.translate(0, 0.5, 0);
  const parts = [trunk];
  for (let i = 0; i < 5; i++) {
    parts.push(frond((i / 5) * Math.PI * 2, 0.04, false, FROND));
  }
  const palm = mergeGeometries(parts.map((part) => part.toNonIndexed()));
  parts.forEach((part) => {
    part.dispose();
  });
  palm.name = 'far-palm';
  return palm;
}

interface ForestTile {
  ix: number;
  iz: number;
  trees: Tree[];
  /** Null for a square without trees. */
  mesh: InstancedMesh | null;
  near: boolean;
}

export interface ForestStats {
  /** Trees drawn (before the ones outside the picture are left out). */
  trees: number;
  /** Squares of forest that are wanted but not built yet. */
  treesWaiting: number;
}

const up = new Vector3(0, 1, 0);
const matrix = new Matrix4();
const position = new Vector3();
const turn = new Quaternion();
const size = new Vector3();
const tint = new Color();

export class ForestView {
  private readonly forest: Forest;
  private readonly root: Object3D;
  private readonly tile: number;
  private readonly reach: number;
  private readonly nearReach: number;
  private readonly nearShape: BufferGeometry;
  private readonly farShape: BufferGeometry;
  private readonly material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private readonly tiles = new Map<string, ForestTile>();
  private waiting = 0;
  private disposed = false;

  constructor(options: ForestViewOptions) {
    this.forest = options.forest;
    this.root = options.root;
    const palms = this.forest.rules.kind === 'palm';
    this.nearShape = palms ? createPalmGeometry() : createTreeGeometry();
    this.farShape = palms ? createFarPalmGeometry() : createFarTreeGeometry();
    if (palms) {
      this.material.side = DoubleSide; // a frond is a single sheet, seen from above and below
    }
    const spacing = this.forest.rules.spacing;
    this.tile = options.tile ?? spacing * 16;
    if (!Number.isInteger(this.tile / spacing)) {
      throw new Error(
        `A forest tile of ${this.tile} m is not a whole number of ${spacing} m squares`,
      );
    }
    const detail = options.detail ?? 1;
    this.reach = (options.reach ?? 1000) * detail;
    this.nearReach = (options.nearReach ?? 260) * detail;
    this.material.name = 'trees';
  }

  /** Builds all the forest a viewer at this point can see. Used while the loading screen is shown. */
  prepare(view: Vec3): void {
    this.refresh(view, Infinity);
  }

  /** Call for every drawn frame: brings in forest ahead and lets go of forest left behind. */
  update(view: Vec3): void {
    this.refresh(view, TILES_PER_FRAME);
  }

  stats(): ForestStats {
    let trees = 0;
    for (const tile of this.tiles.values()) {
      trees += tile.mesh?.count ?? 0;
    }
    return { trees, treesWaiting: this.waiting };
  }

  dispose(): void {
    this.disposed = true;
    for (const tile of this.tiles.values()) {
      this.drop(tile);
    }
    this.tiles.clear();
    this.nearShape.dispose();
    this.farShape.dispose();
    this.material.dispose();
  }

  private refresh(view: Vec3, allowed: number): void {
    if (this.disposed) {
      return;
    }
    const { tile, reach } = this;
    const centreX = Math.floor(view.x / tile);
    const centreZ = Math.floor(view.z / tile);
    const span = Math.ceil(reach / tile);

    // What is wanted now, the nearest first.
    const wanted: { ix: number; iz: number; distance: number }[] = [];
    for (let iz = centreZ - span; iz <= centreZ + span; iz++) {
      for (let ix = centreX - span; ix <= centreX + span; ix++) {
        const distance = Math.hypot((ix + 0.5) * tile - view.x, (iz + 0.5) * tile - view.z);
        if (distance <= reach) {
          wanted.push({ ix, iz, distance });
        }
      }
    }
    wanted.sort((a, b) => a.distance - b.distance);
    const keep = new Set<string>();

    let built = 0;
    this.waiting = 0;
    for (const { ix, iz, distance } of wanted) {
      const key = `${ix}/${iz}`;
      keep.add(key);
      const existing = this.tiles.get(key);
      if (!existing) {
        if (built >= allowed) {
          this.waiting++;
          continue;
        }
        built++;
        const trees = this.forest.treesIn(ix * tile, iz * tile, tile);
        const fresh: ForestTile = { ix, iz, trees, mesh: null, near: distance < this.nearReach };
        fresh.mesh = this.build(fresh);
        this.tiles.set(key, fresh);
        continue;
      }
      // Full trees close by, simple ones further off.
      const near = existing.near
        ? distance < this.nearReach + HYSTERESIS_M
        : distance < this.nearReach - HYSTERESIS_M;
      if (near !== existing.near && existing.trees.length > 0) {
        if (built >= allowed) {
          this.waiting++;
          continue;
        }
        built++;
        this.drop(existing);
        existing.near = near;
        existing.mesh = this.build(existing);
      }
    }

    for (const [key, tile] of this.tiles) {
      if (!keep.has(key)) {
        this.drop(tile);
        this.tiles.delete(key);
      }
    }
  }

  private build(tile: ForestTile): InstancedMesh | null {
    if (tile.trees.length === 0) {
      return null;
    }
    const x0 = tile.ix * this.tile;
    const z0 = tile.iz * this.tile;
    const mesh = new InstancedMesh(
      tile.near ? this.nearShape : this.farShape,
      this.material,
      tile.trees.length,
    );
    mesh.name = `trees-${tile.ix}/${tile.iz}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(x0, 0, z0);
    tile.trees.forEach((tree, index) => {
      position.set(tree.x - x0, tree.ground, tree.z - z0);
      turn.setFromAxisAngle(up, tree.variety * Math.PI * 2);
      size.set(tree.radius, tree.height, tree.radius);
      mesh.setMatrixAt(index, matrix.compose(position, turn, size));
      // Some trees a little lighter, some darker, some more yellow.
      const light = 0.78 + tree.variety * 0.44;
      mesh.setColorAt(index, tint.setRGB(light * 1.04, light, light * 0.9));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.root.add(mesh);
    return mesh;
  }

  private drop(tile: ForestTile): void {
    if (tile.mesh) {
      this.root.remove(tile.mesh);
      tile.mesh.dispose();
      tile.mesh = null;
    }
  }
}
