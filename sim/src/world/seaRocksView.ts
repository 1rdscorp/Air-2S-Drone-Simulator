import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from 'three';
import { disposeTree } from './dispose';
import { ROCK_CELL_M, type Rock, type SeaRocks } from './seaRocks';
import { createNoise } from './terrain/noise';

/**
 * The rocks in the sea as they are drawn. Every height comes from `seaRocks.ts`, which
 * is also what the aircraft meets: the triangles drawn here are the triangles that are
 * solid there.
 */

/** Rock that the sea keeps wet, the body of the rock in two tones, and its sunlit top. */
const COLOURS = {
  wet: 0x2c2823,
  dark: 0x74513a,
  body: 0xa26e48,
  top: 0xb99468,
} as const;
/** The wet band reaches this far above the still sea, and fades out over this much more, in metres. */
const WET_BAND_M = { to: 1.1, fade: 1.6 } as const;

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * The shape of one rock, in its own frame: `x` along its length, `z` across it, heights
 * in the world. Its upper side is the grid of `rock.tops`; an arch adds the ceiling of
 * its opening, seen from below.
 */
export function rockShape(rock: Rock): BufferGeometry {
  const { columns, rows, tops, ceilings, foot, level } = rock;
  const halfLength = rock.plan.length / 2;
  const halfWidth = rock.plan.width / 2;
  const noise = createNoise(rock.plan.seed ^ 0x77);
  const wet = new Color(COLOURS.wet);
  const dark = new Color(COLOURS.dark);
  const body = new Color(COLOURS.body);
  const crest = new Color(COLOURS.top);
  const tint = new Color();

  const positions: number[] = [];
  const colours: number[] = [];
  const corners: number[] = [];
  const paint = (u: number, y: number, v: number): void => {
    // Bands of darker and lighter rock that follow the height and waver a little.
    const band = noise((y + noise(u / 11, v / 11) * 3) / 3.1, 0.5) * 0.5 + 0.5;
    tint.copy(dark).lerp(body, band);
    tint.lerp(crest, smoothstep(0.55, 1, (y - level) / rock.plan.height) * 0.7);
    tint.lerp(
      wet,
      1 - smoothstep(level + WET_BAND_M.to, level + WET_BAND_M.to + WET_BAND_M.fade, y),
    );
    colours.push(tint.r, tint.g, tint.b);
  };

  // The upper side: one point for every point of the grid.
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const u = column * ROCK_CELL_M - halfLength;
      const v = row * ROCK_CELL_M - halfWidth;
      const y = tops[row * columns + column] ?? foot;
      positions.push(u, y, v);
      paint(u, y, v);
    }
  }
  /** The ceiling of the opening at a point of the grid, never above the rock's own surface there. */
  const under = (row: number, column: number): number =>
    Math.min(ceilings?.[column] ?? Number.NaN, tops[row * columns + column] ?? foot);
  // The underside of the arch: its own points, for the columns the opening spans.
  const below = new Map<number, number>();
  if (ceilings) {
    for (let column = 0; column < columns; column++) {
      if (Number.isNaN(ceilings[column] ?? Number.NaN)) {
        continue;
      }
      for (let row = 0; row < rows; row++) {
        const u = column * ROCK_CELL_M - halfLength;
        const v = row * ROCK_CELL_M - halfWidth;
        const y = under(row, column);
        below.set(row * columns + column, positions.length / 3);
        positions.push(u, y, v);
        paint(u, y, v);
      }
    }
  }

  for (let row = 0; row < rows - 1; row++) {
    for (let column = 0; column < columns - 1; column++) {
      const a = row * columns + column; // 00
      const b = a + 1; // 10
      const c = a + columns; // 01
      const d = c + 1; // 11
      // The two triangles of a square, split as `Rock.surface` reads them.
      for (const [p, q, r] of [
        [a, c, b],
        [b, c, d],
      ] as const) {
        const heights = [tops[p] ?? foot, tops[q] ?? foot, tops[r] ?? foot];
        if (heights.every((height) => height <= foot)) {
          continue; // beside the rock
        }
        const open = [p, q, r].map((at) => below.get(at));
        const [p2, q2, r2] = open;
        if (p2 === undefined || q2 === undefined || r2 === undefined) {
          corners.push(p, q, r);
          continue;
        }
        // In the opening: nothing where the ceiling is above the rock's surface.
        const roofed = [p, q, r].some(
          (at) => (tops[at] ?? foot) > (ceilings?.[at % columns] ?? Infinity),
        );
        if (roofed) {
          corners.push(p, q, r);
          corners.push(p2, r2, q2); // seen from below
        }
      }
    }
  }

  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  shape.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3));
  shape.setIndex(corners);
  shape.computeVertexNormals();
  shape.name = 'rock';
  return shape;
}

/** Puts the rocks of a place into the scene. They stand still. */
export class SeaRocksView {
  private readonly group = new Group();

  constructor(
    rocks: SeaRocks,
    private readonly root: Object3D,
  ) {
    this.group.name = 'sea-rocks';
    // Facets, as broken rock has; one material for all of them.
    const material = new MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.95,
    });
    material.name = 'rock';
    for (const rock of rocks.rocks) {
      const mesh = new Mesh(rockShape(rock), material);
      mesh.name = rock.plan.arch ? 'arch-rock' : 'sea-stack';
      mesh.position.set(rock.plan.x, 0, rock.plan.z);
      mesh.rotation.y = Math.PI / 2 - (rock.plan.headingDeg * Math.PI) / 180;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    root.add(this.group);
  }

  dispose(): void {
    disposeTree(this.group);
    this.root.remove(this.group);
  }
}
