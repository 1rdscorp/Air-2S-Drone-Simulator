import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Group,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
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
import { Lamps } from '../core/lamps';
import { castsFarShadow } from '../core/sunShadows';
import { type BeachTown, type PaintKind, townLamps, type TownBox } from './beachTown';
import {
  createBuildingMaterial,
  createWindowTexture,
  setWindowsLit,
  type WindowStyle,
} from './buildingMaterial';
import {
  boxes,
  createBuildingBox,
  createGableShape,
  createStreetLampShape,
  EAVES_OVERHANG_M,
  finish,
  Flats,
  ground,
  PAINT_LIFT_M,
} from './cityView';
import { disposeTree } from './dispose';
import { createPalmGeometry } from './forestView';
import { landingMark } from './landingMark';
import { createRandom } from './terrain/noise';

/**
 * The town behind the beach as it is drawn. Every size comes from `beachTown.ts`, which
 * is also what the aircraft meets. All houses of one kind of wall are one object, all
 * roofs another, all paving a third: a whole town in a dozen draw calls.
 */

/** Colours of what lies flat on the ground. The boardwalk has a picture of planks instead. */
const PAINT: Record<Exclude<PaintKind, 'boardwalk' | 'pool'>, number> = {
  plaza: 0xcbbf9f,
  street: 0x4a4d51,
  line: 0xd9b23c,
  bay: 0xe2e0d6,
  parking: 0x55585c,
  poolDeck: 0xdcd2bd,
};
/** What lies on top of other paving. */
const UPPER: readonly PaintKind[] = ['line', 'bay', 'pool'];
const POOL = 0x2fb4d8;
const LAMP_POST = 0x4a4e54;

/** One copy of the planks' picture covers this much boardwalk, in metres. */
export const PLANKS_REPEAT_M = 2;
/** The picture: this many pixels along the walk, a plank every `plank` of them. */
export const PLANKS_PX = { along: 64, across: 4, plank: 8 } as const;
const PLANK_RGB = [181, 164, 137] as const;

/**
 * Weathered planks laid across the walk, as numbers: each a little lighter or darker
 * than the next, with a dark joint between them. It repeats without a seam.
 */
export function plankPixels(seed: number): Uint8Array {
  const { along, across, plank } = PLANKS_PX;
  const random = createRandom(seed ^ 0x0b0a2d);
  const tones = Array.from({ length: along / plank }, () => 0.8 + random() * 0.28);
  const data = new Uint8Array(along * across * 4);
  for (let y = 0; y < across; y++) {
    for (let x = 0; x < along; x++) {
      const light = (tones[Math.floor(x / plank)] ?? 1) * (x % plank === plank - 1 ? 0.62 : 1);
      const at = (y * along + x) * 4;
      data[at] = Math.min(255, Math.round(PLANK_RGB[0] * light));
      data[at + 1] = Math.min(255, Math.round(PLANK_RGB[1] * light));
      data[at + 2] = Math.min(255, Math.round(PLANK_RGB[2] * light));
      data[at + 3] = 255;
    }
  }
  return data;
}

function planksTexture(seed: number): DataTexture {
  const texture = new DataTexture(plankPixels(seed), PLANKS_PX.along, PLANKS_PX.across, RGBAFormat);
  texture.name = 'planks';
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

const matrix = new Matrix4();
const position = new Vector3();
const size = new Vector3();
const upright = new Quaternion();
const turned = new Quaternion();
const quarterTurn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
const up = new Vector3(0, 1, 0);
const tint = new Color();

export interface BeachTownCounts {
  houses: number;
  palms: number;
  lamps: number;
  /** Flat pieces of paving and paint. */
  paving: number;
}

/** Puts the town into the scene. It stands still; only lamps and windows change. */
export class BeachTownView {
  readonly counts: BeachTownCounts;
  private readonly group = new Group();
  private readonly instanced: InstancedMesh[] = [];
  private readonly textures: DataTexture[] = [];
  private readonly walls: MeshStandardMaterial[] = [];
  private readonly lamps: Lamps;

  constructor(
    town: BeachTown,
    private readonly root: Object3D,
    seed: number,
  ) {
    const group = this.group;
    group.name = 'beach-town';
    const y = town.ground + PAINT_LIFT_M;

    // --- Paving and paint --------------------------------------------------------------
    const planks = new Flats();
    const paved = new Flats();
    const painted = new Flats();
    const pool = new Flats();
    for (const patch of town.paint) {
      if (patch.kind === 'boardwalk') {
        planks.add(patch, y, (x, z) => [x / PLANKS_REPEAT_M, z / PLANKS_REPEAT_M]);
      } else if (patch.kind === 'pool') {
        pool.add(patch, y + PAINT_LIFT_M, () => [0, 0]);
      } else {
        const upper = UPPER.includes(patch.kind);
        (upper ? painted : paved).add(
          patch,
          upper ? y + PAINT_LIFT_M : y,
          () => [0, 0],
          new Color(PAINT[patch.kind]),
        );
      }
    }
    const flat = (shape: BufferGeometry, material: MeshStandardMaterial, name: string): void => {
      const mesh = new Mesh(shape, material);
      mesh.name = name;
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    flat(
      planks.build(),
      ground(new MeshStandardMaterial({ map: planksTexture(seed), roughness: 0.95 }), 0),
      'town-boardwalk',
    );
    flat(
      paved.build(),
      ground(new MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 0),
      'town-paving',
    );
    flat(
      painted.build(),
      ground(new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 1),
      'town-paint',
    );
    // The pool is paint as well, smooth enough to catch the sun.
    flat(
      pool.build(),
      ground(new MeshStandardMaterial({ color: POOL, roughness: 0.12 }), 1),
      'town-pool',
    );

    // --- Houses and the hotel ----------------------------------------------------------
    const box = createBuildingBox();
    for (const style of ['punched', 'strips'] as const satisfies readonly WindowStyle[]) {
      const windows = createWindowTexture(style, seed ^ 0xbeac);
      this.textures.push(windows);
      const walls = createBuildingMaterial(windows, style);
      this.walls.push(walls);
      const list = town.boxes.filter((entry: TownBox) => entry.style === style);
      const mesh = boxes(box, walls, list, `town-buildings-${style}`);
      castsFarShadow(mesh);
      this.instanced.push(mesh);
      group.add(mesh);
    }
    const plain = boxes(
      new BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new MeshStandardMaterial({ roughness: 0.8 }),
      town.boxes.filter((entry) => entry.style === 'plain'),
      'town-plain-boxes',
    );
    this.instanced.push(plain);
    group.add(plain);

    const roofs = new InstancedMesh(
      createGableShape(),
      new MeshStandardMaterial({ roughness: 0.9 }),
      town.gables.length,
    );
    town.gables.forEach((gable, index) => {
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
    this.instanced.push(finish(roofs, 'town-roofs'));
    group.add(roofs);

    // --- Palms -------------------------------------------------------------------------
    const palms = new InstancedMesh(
      createPalmGeometry(),
      new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide }),
      town.palms.length,
    );
    town.palms.forEach((palm, index) => {
      position.set(palm.x, town.ground, palm.z);
      size.set(palm.radius, palm.height, palm.radius);
      // Each turned its own way, so no two bow alike.
      turned.setFromAxisAngle(up, index * 2.399963);
      palms.setMatrixAt(index, matrix.compose(position, turned, size));
    });
    this.instanced.push(finish(palms, 'town-palms'));
    group.add(palms);

    // --- Lamps, and the landing mark on the hotel ----------------------------------------
    const posts = new InstancedMesh(
      createStreetLampShape(),
      new MeshStandardMaterial({ color: LAMP_POST, roughness: 0.7 }),
      town.lampPosts.length,
    );
    town.lampPosts.forEach((post, index) => {
      matrix.makeRotationY(Math.atan2(-post.armZ, post.armX));
      matrix.setPosition(post.x, town.ground, post.z);
      posts.setMatrixAt(index, matrix);
    });
    this.instanced.push(finish(posts, 'town-lamp-posts'));
    group.add(posts);
    this.lamps = new Lamps(townLamps(town), 'town-lamps');
    group.add(this.lamps.object);

    const { pad } = town.hotel;
    group.add(landingMark(pad.x, town.hotel.top, pad.z, pad.radius));

    root.add(group);
    this.counts = {
      houses: town.houses,
      palms: town.palms.length,
      lamps: this.lamps.count,
      paving: planks.count + paved.count + painted.count + pool.count,
    };
  }

  /**
   * Sets the moment: the hour of the clock for the windows, and how far lamps are
   * switched on (0 by day, 1 in the dark).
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
