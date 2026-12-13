import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  CylinderGeometry,
  DataTexture,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { castsFarShadow } from '../core/sunShadows';
import {
  createBuildingMaterial,
  createWindowTexture,
  setWindowsLit,
  type WindowStyle,
} from './buildingMaterial';
import { cityLamps, STREET_LAMP, streetLamps } from './cityLights';
import { Lamps } from '../core/lamps';
import { bridgeParts, LANDMARK, type PlainBox } from './cityMarks';
import {
  AVENUE_M,
  type CityBox,
  type CityPlan,
  GROUND_M,
  type Paving,
  type Rect,
  STREET_M,
  TREE_CROWN_SHARE,
  TREE_TRUNK_FOOT,
  treeTrunkRadius,
} from './cityPlan';
import { disposeTree } from './dispose';
import { landingMark } from './landingMark';
import { createRandom } from './terrain/noise';

/**
 * The city as it is drawn. Every size and place comes from the plan (`cityPlan.ts`) and
 * from `cityMarks.ts`, which are also what the aircraft meets. Thousands of buildings
 * are drawn as a handful of objects: one box, one roof and one tree, each repeated.
 * Nothing here casts a shadow yet (see the test field for why).
 */

/** One copy of the street picture covers this length of road, in metres. */
export const STREET_REPEAT_M = 12;
/** The street picture: its size in pixels, and how many metres of road width a pixel is. */
export const STREET_PX = { along: 64, across: 128, street: 48, perMetre: 4 } as const;

const ASPHALT_RGB = [58, 61, 66] as const;
const WHITE_RGB = [214, 214, 206] as const;
const YELLOW_RGB = [201, 168, 62] as const;

/**
 * The surface of the roads as plain numbers: the lower rows are a street, with a broken
 * white line down its middle; the upper rows an avenue, with a double yellow line and
 * broken lane lines. Along the road it repeats.
 */
export function streetPixels(seed: number): Uint8Array {
  const random = createRandom(seed ^ 0x51ee7);
  const { along, across, street } = STREET_PX;
  const data = new Uint8Array(along * across * 4);
  const dash = (x: number): boolean => x < along / 3;
  for (let y = 0; y < across; y++) {
    for (let x = 0; x < along; x++) {
      let rgb: readonly number[] = ASPHALT_RGB;
      if (y < street) {
        if ((y === street / 2 - 1 || y === street / 2) && dash(x)) {
          rgb = WHITE_RGB;
        }
      } else {
        const row = y - street;
        const rows = across - street;
        if (row === rows / 2 - 2 || row === rows / 2 + 1) {
          rgb = YELLOW_RGB;
        } else if ((row === rows / 4 || row === (rows * 3) / 4 - 1) && dash(x)) {
          rgb = WHITE_RGB;
        }
      }
      // A little grain, so the road is not one flat grey.
      const grain = rgb === ASPHALT_RGB ? Math.round((random() - 0.5) * 10) : 0;
      const at = (y * along + x) * 4;
      data[at] = (rgb[0] ?? 0) + grain;
      data[at + 1] = (rgb[1] ?? 0) + grain;
      data[at + 2] = (rgb[2] ?? 0) + grain;
      data[at + 3] = 255;
    }
  }
  return data;
}

function roadTexture(data: Uint8Array, width: number, height: number, name: string): DataTexture {
  const texture = new DataTexture(data, width, height, RGBAFormat);
  texture.name = name;
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8; // roads are seen at a shallow angle
  texture.needsUpdate = true;
  return texture;
}

/** The stripes of a pedestrian crossing: white and asphalt, turn about. */
function zebraPixels(): Uint8Array {
  const data = new Uint8Array(8 * 2 * 4);
  for (let i = 0; i < 16; i++) {
    const rgb = i % 8 < 4 ? WHITE_RGB : ASPHALT_RGB;
    data.set([rgb[0], rgb[1], rgb[2], 255], i * 4);
  }
  return data;
}
/** One white stripe and the gap after it are this wide, in metres. */
const ZEBRA_REPEAT_M = 1.4;

const PAVING_COLOURS: Record<Paving['kind'], number> = {
  pavement: 0x8f8f8a,
  plaza: 0xb5b0a4,
  promenade: 0xa39d90,
  path: 0xc9b98f,
};

const COLOURS = {
  concrete: 0xcfd2d4,
  shaft: 0xbfc2c4,
  glass: 0x2e4250,
  mast: 0xd4523f,
  trunk: 0x5d4a3a,
  leaves: 0x4f8a3c,
  lampPost: 0x4a4e54,
} as const;

/**
 * Paint on the ground lies this far above it, in metres, and is pulled a little towards
 * the viewer (`ground`): far away the graphics card cannot tell a few millimetres apart.
 */
export const PAINT_LIFT_M = 0.004;
/** No flat piece of ground is longer than this, in metres: see "World" in CLAUDE.md. */
const LONGEST_FLAT_M = 200;

export function ground<T extends Material>(material: T, layer: number): T {
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1 - layer;
  material.polygonOffsetUnits = -2 * (1 + layer);
  return material;
}

/** Flat rectangles on the ground, gathered into one shape. */
export class Flats {
  private readonly positions: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colours: number[] = [];
  private readonly indices: number[] = [];

  /**
   * @param uv for each corner, in the order north-west, north-east, south-west, south-east
   */
  add(rect: Rect, y: number, uv: (x: number, z: number) => [number, number], colour?: Color): void {
    // Long pieces are cut up, so that no triangle is too long to be drawn right.
    const pieces = Math.max(1, Math.ceil((rect.maxX - rect.minX) / LONGEST_FLAT_M));
    for (let piece = 0; piece < pieces; piece++) {
      const minX = rect.minX + ((rect.maxX - rect.minX) * piece) / pieces;
      const maxX = rect.minX + ((rect.maxX - rect.minX) * (piece + 1)) / pieces;
      const first = this.positions.length / 3;
      for (const [x, z] of [
        [minX, rect.minZ],
        [maxX, rect.minZ],
        [minX, rect.maxZ],
        [maxX, rect.maxZ],
      ] as const) {
        this.positions.push(x, y, z);
        this.uvs.push(...uv(x, z));
        if (colour) {
          this.colours.push(colour.r, colour.g, colour.b);
        }
      }
      // Seen from above, both triangles turn anticlockwise: they face up.
      this.indices.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
    }
  }

  get count(): number {
    return this.indices.length / 6;
  }

  build(): BufferGeometry {
    const shape = new BufferGeometry();
    const count = this.positions.length / 3;
    shape.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    const normals = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      normals[i * 3 + 1] = 1;
    }
    shape.setAttribute('normal', new BufferAttribute(normals, 3));
    shape.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2));
    if (this.colours.length > 0) {
      shape.setAttribute('color', new BufferAttribute(new Float32Array(this.colours), 3));
    }
    shape.setIndex(this.indices);
    return shape;
  }
}

/**
 * The box every building is made of: one metre each way, standing on the ground plane
 * with its middle over the origin. It has no underside: that is never seen.
 */
export function createBuildingBox(): BufferGeometry {
  const box = new BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  // The faces come in the order +x, -x, +y, -y, +z, -z, six corner numbers each.
  const corners = Array.from(box.getIndex()?.array ?? []);
  box.setIndex([...corners.slice(0, 18), ...corners.slice(24)]);
  box.clearGroups();
  return box;
}

/**
 * A pitched roof, one metre each way: it stands on the ground plane, its ridge runs
 * along z over the origin and is one metre high. The two ends are closed.
 */
export function createGableShape(): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const face = (corners: [number, number, number][], normal: [number, number, number]): void => {
    for (const corner of corners) {
      positions.push(...corner);
      normals.push(...normal);
    }
  };
  const slope = Math.hypot(1, 0.5);
  // The two slopes.
  face(
    [
      [-0.5, 0, 0.5],
      [0, 1, 0.5],
      [0, 1, -0.5],
      [-0.5, 0, 0.5],
      [0, 1, -0.5],
      [-0.5, 0, -0.5],
    ],
    [-1 / slope, 0.5 / slope, 0],
  );
  face(
    [
      [0.5, 0, 0.5],
      [0, 1, -0.5],
      [0, 1, 0.5],
      [0.5, 0, 0.5],
      [0.5, 0, -0.5],
      [0, 1, -0.5],
    ],
    [1 / slope, 0.5 / slope, 0],
  );
  // The two ends.
  face(
    [
      [-0.5, 0, 0.5],
      [0.5, 0, 0.5],
      [0, 1, 0.5],
    ],
    [0, 0, 1],
  );
  face(
    [
      [0.5, 0, -0.5],
      [-0.5, 0, -0.5],
      [0, 1, -0.5],
    ],
    [0, 0, -1],
  );
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  shape.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  return shape;
}

/**
 * The crown of a small tree: a ball of twenty flat sides, one metre in radius, turned so
 * that one of its corners is the very top. The tree is then as tall as the plan says.
 */
export function createSmallCrown(): BufferGeometry {
  const golden = (1 + Math.sqrt(5)) / 2;
  return new IcosahedronGeometry(1, 0).rotateZ(Math.atan(1 / golden));
}

/** A roof reaches this far out over the walls of its house, in metres. */
export const EAVES_OVERHANG_M = 0.3;

const matrix = new Matrix4();
const position = new Vector3();
const size = new Vector3();
const upright = new Quaternion();
const quarterTurn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
const tint = new Color();

export function finish<T extends InstancedMesh>(mesh: T, name: string): T {
  mesh.name = name;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) {
    mesh.instanceColor.needsUpdate = true;
  }
  mesh.computeBoundingSphere();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

/** Boxes as copies of one shape, each stretched to its size and given its colour. */
export function boxes(
  shape: BufferGeometry,
  material: Material,
  list: readonly (Rect & { base: number; top: number; colour: number })[],
  name: string,
): InstancedMesh {
  const mesh = new InstancedMesh(shape, material, list.length);
  list.forEach((box, index) => {
    position.set((box.minX + box.maxX) / 2, box.base, (box.minZ + box.maxZ) / 2);
    size.set(box.maxX - box.minX, box.top - box.base, box.maxZ - box.minZ);
    mesh.setMatrixAt(index, matrix.compose(position, upright, size));
    mesh.setColorAt(index, tint.setHex(box.colour));
  });
  return finish(mesh, name);
}

function part(shape: BufferGeometry, color: number, name: string, roughness = 0.85): Mesh {
  const mesh = new Mesh(shape, new MeshStandardMaterial({ color, roughness }));
  mesh.name = name;
  mesh.castShadow = true;
  castsFarShadow(mesh);
  mesh.receiveShadow = true;
  return mesh;
}

/** The landmark tower; the group's origin is the middle of its foot. */
export function buildLandmark(): Group {
  const { hall, shaft, pod, upper, mast } = LANDMARK;
  const group = new Group();
  group.name = 'landmark';
  const column = (
    top: number,
    bottom: number,
    from: number,
    to: number,
    sides: number,
    open = false,
  ): BufferGeometry => {
    const shape = new CylinderGeometry(top, bottom, to - from, sides, 1, open);
    shape.translate(0, (from + to) / 2, 0);
    return shape;
  };
  const roofSlab = 2.5;
  group.add(
    part(column(hall.radius, hall.radius, 0, hall.top, 40), COLOURS.concrete, 'landmark-hall'),
    part(
      column(shaft.neck, shaft.foot, hall.top, pod.from, 28, true),
      COLOURS.shaft,
      'landmark-shaft',
    ),
    part(
      column(pod.radius, shaft.neck, pod.from, pod.full, 40, true),
      COLOURS.concrete,
      'landmark-pod-underside',
    ),
    part(
      column(pod.radius, pod.radius, pod.full, pod.top - roofSlab, 40, true),
      COLOURS.glass,
      'landmark-pod',
      0.35,
    ),
    part(
      column(pod.radius, pod.radius, pod.top - roofSlab, pod.top, 40),
      COLOURS.concrete,
      'landmark-pod-roof',
    ),
    part(
      column(upper.radius, upper.radius, pod.top, upper.top, 20),
      COLOURS.shaft,
      'landmark-upper',
    ),
    part(column(mast.radius, mast.radius, upper.top, mast.top, 10), COLOURS.mast, 'landmark-mast'),
  );
  return group;
}

/** Where the landing mark lies on the roof of the landmark's pod, from its middle, in metres. */
export const LANDMARK_PAD = {
  /** Half-way between the upper shaft and the rim, on the side the sun is on. */
  south: (LANDMARK.upper.radius + LANDMARK.pod.radius) / 2,
  radius: 2.4,
} as const;

/** A street lamp, standing at 0, 0 with its arm towards +x: post, arm and the lamp's housing. */
export function createStreetLampShape(): BufferGeometry {
  const { thick, height, arm } = STREET_LAMP;
  return mergeGeometries([
    new BoxGeometry(thick, height, thick).translate(0, height / 2, 0),
    new BoxGeometry(arm, 0.12, 0.12).translate(arm / 2, height - 0.06, 0),
    new BoxGeometry(0.8, 0.16, 0.34).translate(arm, height - 0.14, 0),
  ]);
}

export interface CityViewCounts {
  buildings: number;
  houses: number;
  trees: number;
  roadPieces: number;
  streetLamps: number;
  /** Everything that is lit at night, street lamps included. */
  lamps: number;
}

export class CityView {
  readonly counts: CityViewCounts;
  private readonly group = new Group();
  private readonly instanced: InstancedMesh[] = [];
  /** The pictures of windows. The roads' pictures are freed with their materials. */
  private readonly textures: DataTexture[] = [];
  private readonly walls: MeshStandardMaterial[] = [];
  private readonly lamps: Lamps;

  constructor(
    plan: CityPlan,
    private readonly root: Object3D,
    seed: number,
  ) {
    const group = this.group;
    group.name = 'city';
    const y = GROUND_M + PAINT_LIFT_M;

    // --- Roads -----------------------------------------------------------------------
    const { along, across, street } = STREET_PX;
    const streets = roadTexture(streetPixels(seed), along, across, 'streets');
    const zebra = roadTexture(zebraPixels(), 8, 2, 'zebra');
    const surface = new Flats();
    const crossings = new Flats();
    const plain: [number, number] = [0.7, 10.5 / across]; // a spot of bare asphalt
    for (const road of plan.roads) {
      if (road.kind === 'crossing') {
        surface.add(road, y, () => plain);
        continue;
      }
      // Across the road the picture goes from one kerb to the other.
      const [from, to] = road.avenue
        ? [(street + 0.5) / across, (across - 0.5) / across]
        : [0.5 / across, (street - 0.5) / across];
      const wide = road.avenue ? AVENUE_M : STREET_M;
      surface.add(road, y, (x, z) =>
        road.along === 'z'
          ? [z / STREET_REPEAT_M, from + ((x - road.minX) / wide) * (to - from)]
          : [x / STREET_REPEAT_M, from + ((z - road.minZ) / wide) * (to - from)],
      );
      // A pedestrian crossing at each end, except on a bridge and on short pieces.
      const length = road.along === 'z' ? road.maxZ - road.minZ : road.maxX - road.minX;
      if (road.bridge || length < 30) {
        continue;
      }
      for (const end of [0, 1]) {
        const band: Rect =
          road.along === 'z'
            ? {
                ...road,
                minZ: end === 0 ? road.minZ + 1 : road.maxZ - 4,
                maxZ: end === 0 ? road.minZ + 4 : road.maxZ - 1,
              }
            : {
                ...road,
                minX: end === 0 ? road.minX + 1 : road.maxX - 4,
                maxX: end === 0 ? road.minX + 4 : road.maxX - 1,
              };
        crossings.add(band, y + PAINT_LIFT_M, (x, z) => [
          (road.along === 'z' ? x - road.minX : z - road.minZ) / ZEBRA_REPEAT_M + 0.25,
          0.5,
        ]);
      }
    }
    const flat = (shape: BufferGeometry, material: MeshStandardMaterial, name: string): void => {
      const mesh = new Mesh(shape, material);
      mesh.name = name;
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    flat(
      surface.build(),
      ground(new MeshStandardMaterial({ map: streets, roughness: 0.95 }), 0),
      'city-streets',
    );
    flat(
      crossings.build(),
      ground(new MeshStandardMaterial({ map: zebra, roughness: 0.95 }), 1),
      'city-crossings',
    );

    // --- Pavements, squares, walks ---------------------------------------------------
    const paved = new Flats();
    for (const tile of plan.paving) {
      paved.add(tile, y, () => [0, 0], new Color(PAVING_COLOURS[tile.kind]));
    }
    flat(
      paved.build(),
      ground(new MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 0),
      'city-paving',
    );

    // --- Buildings -------------------------------------------------------------------
    const box = createBuildingBox();
    for (const style of ['glass', 'punched', 'strips'] as const satisfies readonly WindowStyle[]) {
      const windows = createWindowTexture(style, seed);
      this.textures.push(windows);
      const list = plan.boxes.filter((entry: CityBox) => entry.style === style);
      const walls = createBuildingMaterial(windows, style);
      this.walls.push(walls);
      const mesh = boxes(box, walls, list, `city-buildings-${style}`);
      // Towers shade streets far away; trees, roofs of houses and machinery do not.
      castsFarShadow(mesh);
      this.instanced.push(mesh);
      group.add(mesh);
    }
    // Machinery on the roofs and everything a bridge is made of: boxes without windows.
    const plainBoxes: PlainBox[] = plan.bridges.flatMap((bridge) => bridgeParts(bridge, GROUND_M));
    const machinery = plan.boxes.filter((entry) => entry.style === 'plain');
    const plainMesh = boxes(
      new BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new MeshStandardMaterial({ roughness: 0.85 }),
      [...machinery, ...plainBoxes],
      'city-plain-boxes',
    );
    this.instanced.push(plainMesh);
    group.add(plainMesh);

    // --- The roofs of the houses -----------------------------------------------------
    const roofs = new InstancedMesh(
      createGableShape(),
      new MeshStandardMaterial({ roughness: 0.9 }),
      plan.gables.length,
    );
    plan.gables.forEach((gable, index) => {
      const sizeX = gable.maxX - gable.minX + EAVES_OVERHANG_M * 2;
      const sizeZ = gable.maxZ - gable.minZ + EAVES_OVERHANG_M * 2;
      position.set((gable.minX + gable.maxX) / 2, gable.eaves, (gable.minZ + gable.maxZ) / 2);
      // The shape's ridge runs along z; turned a quarter, along x.
      if (gable.along === 'z') {
        size.set(sizeX, gable.rise, sizeZ);
        roofs.setMatrixAt(index, matrix.compose(position, upright, size));
      } else {
        size.set(sizeZ, gable.rise, sizeX);
        roofs.setMatrixAt(index, matrix.compose(position, quarterTurn, size));
      }
      roofs.setColorAt(index, tint.setHex(gable.colour));
    });
    this.instanced.push(finish(roofs, 'city-house-roofs'));
    group.add(roofs);

    // --- Trees -----------------------------------------------------------------------
    const leafy = new MeshLambertMaterial({ color: COLOURS.leaves, flatShading: true });
    const trunks = new InstancedMesh(
      new CylinderGeometry(1, TREE_TRUNK_FOOT, 1, 6, 1, true).translate(0, 0.5, 0),
      new MeshLambertMaterial({ color: COLOURS.trunk }),
      plan.trees.length,
    );
    // The big trees of the park are rounder than the small ones in gardens and on the quays.
    const big = plan.trees.filter((tree) => tree.park).length;
    const crowns = [
      new InstancedMesh(new IcosahedronGeometry(1, 1), leafy, big),
      new InstancedMesh(createSmallCrown(), leafy, plan.trees.length - big),
    ] as const;
    const placed = [0, 0];
    plan.trees.forEach((tree, index) => {
      const crown = (tree.height * TREE_CROWN_SHARE) / 2;
      const thick = treeTrunkRadius(tree.height);
      position.set(tree.x, GROUND_M, tree.z);
      size.set(thick, tree.height - crown, thick);
      trunks.setMatrixAt(index, matrix.compose(position, upright, size));
      position.set(tree.x, GROUND_M + tree.height - crown, tree.z);
      size.set(tree.radius, crown, tree.radius);
      const kind = tree.park ? 0 : 1;
      const at = placed[kind] ?? 0;
      placed[kind] = at + 1;
      crowns[kind].setMatrixAt(at, matrix.compose(position, upright, size));
      // Some trees a little lighter, some darker, some more yellow.
      const light = 0.78 + tree.variety * 0.44;
      crowns[kind].setColorAt(at, tint.setRGB(light * 1.05, light, light * 0.88));
    });
    this.instanced.push(
      finish(trunks, 'city-tree-trunks'),
      finish(crowns[0], 'city-park-tree-crowns'),
      finish(crowns[1], 'city-tree-crowns'),
    );
    group.add(trunks, ...crowns);

    // --- The landmark and the two landing marks ----------------------------------------
    const landmark = buildLandmark();
    landmark.position.set(plan.landmark.x, GROUND_M, plan.landmark.z);
    group.add(landmark);
    group.add(
      landingMark(
        plan.landmark.x,
        GROUND_M + LANDMARK.pod.top,
        plan.landmark.z + LANDMARK_PAD.south,
        LANDMARK_PAD.radius,
      ),
      landingMark(plan.roofPad.x, plan.roofPad.top, plan.roofPad.z, plan.roofPad.radius),
    );

    // --- Street lamps, and everything that is lit at night ------------------------------
    const streetPosts = streetLamps(plan.roads);
    const posts = new InstancedMesh(
      createStreetLampShape(),
      new MeshStandardMaterial({ color: COLOURS.lampPost, roughness: 0.7 }),
      streetPosts.length,
    );
    streetPosts.forEach((lamp, index) => {
      matrix.makeRotationY(Math.atan2(-lamp.armZ, lamp.armX));
      matrix.setPosition(lamp.x, GROUND_M, lamp.z);
      posts.setMatrixAt(index, matrix);
    });
    this.instanced.push(finish(posts, 'city-street-lamps'));
    group.add(posts);
    this.lamps = new Lamps(cityLamps(plan, streetPosts, GROUND_M), 'city-lamps');
    group.add(this.lamps.object);

    root.add(group);
    this.counts = {
      streetLamps: streetPosts.length,
      lamps: this.lamps.count,
      buildings: plan.boxes.length - machinery.length - plan.gables.length,
      houses: plan.gables.length,
      trees: plan.trees.length,
      roadPieces: surface.count,
    };
  }

  /**
   * Sets the moment: the hour of the clock for the windows, how far lamps are switched on
   * (0 by day, 1 in the dark) and the simulated time for lights that flash.
   */
  update(time: number, hour: number, lampsOn: number): void {
    for (const walls of this.walls) {
      setWindowsLit(walls, hour, lampsOn);
    }
    this.lamps.update(time, lampsOn);
  }

  dispose(): void {
    this.lamps.dispose();
    for (const mesh of this.instanced) {
      mesh.dispose();
    }
    for (const texture of this.textures) {
      texture.dispose();
    }
    disposeTree(this.group);
    this.root.remove(this.group);
  }
}
