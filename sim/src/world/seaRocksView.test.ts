import { type BufferGeometry, Group, Mesh, type MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { Rock, type RockPlan, SeaRocks } from './seaRocks';
import { rockShape, SeaRocksView } from './seaRocksView';

const ARCH: RockPlan = {
  x: 40,
  z: -30,
  headingDeg: 90,
  length: 62,
  width: 18,
  height: 23,
  seed: 9,
  arch: { at: -11, width: 12, height: 13 },
};
const STACK: RockPlan = {
  x: 200,
  z: -50,
  headingDeg: 30,
  length: 24,
  width: 16,
  height: 15,
  seed: 5,
};

/** Every corner of every triangle of a shape, as x, y, z. */
function corners(shape: BufferGeometry): [number, number, number][] {
  const at = shape.getAttribute('position');
  const index = shape.getIndex();
  return Array.from(index?.array ?? []).map((i) => [at.getX(i), at.getY(i), at.getZ(i)]);
}

describe('the shape of a rock', () => {
  const rock = new Rock(STACK, 0, -6);
  const shape = rockShape(rock);

  it('is the rock’s own grid: every corner lies on the surface that is solid', () => {
    const drawn = corners(shape);

    expect(drawn.length).toBeGreaterThan(600);
    for (const [u, y, v] of drawn) {
      expect(y).toBeCloseTo(rock.surface(u, v), 4);
    }
  });

  it('faces up, and leaves out the flat ground beside the rock', () => {
    const drawn = corners(shape);
    for (let i = 0; i < drawn.length; i += 3) {
      const [a, b, c] = [drawn[i], drawn[i + 1], drawn[i + 2]];
      if (!a || !b || !c) {
        continue;
      }
      // The normal's upward part: (b - a) x (c - a), its y.
      const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      expect(up).toBeGreaterThan(0);
      expect(Math.max(a[1], b[1], c[1])).toBeGreaterThan(rock.foot);
    }
    expect(drawn.length / 3).toBeLessThan((rock.columns - 1) * (rock.rows - 1) * 2);
  });

  it('is coloured dark and wet at the water and lighter above', () => {
    const colour = shape.getAttribute('color');
    const at = shape.getAttribute('position');
    let low = 0;
    let lows = 0;
    let high = 0;
    let highs = 0;
    for (let i = 0; i < at.count; i++) {
      const light = colour.getX(i) + colour.getY(i) + colour.getZ(i);
      if (at.getY(i) < 0.5) {
        low += light;
        lows++;
      } else if (at.getY(i) > 6) {
        high += light;
        highs++;
      }
    }
    expect(lows).toBeGreaterThan(10);
    expect(highs).toBeGreaterThan(10);
    expect(high / highs).toBeGreaterThan((low / lows) * 2);
  });
});

describe('the shape of a rock with an arch', () => {
  const rock = new Rock(ARCH, 0, -6);
  const shape = rockShape(rock);
  const drawn = corners(shape);

  it('has the ceiling of the opening, seen from below, exactly where the rock is solid from', () => {
    let under = 0;
    for (let i = 0; i < drawn.length; i += 3) {
      const [a, b, c] = [drawn[i], drawn[i + 1], drawn[i + 2]];
      if (!a || !b || !c) {
        continue;
      }
      const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      if (up >= 0) {
        continue;
      }
      under++;
      for (const [u, y, v] of [a, b, c]) {
        const ceiling = rock.ceiling(u);
        expect(ceiling).not.toBeNull();
        expect(y).toBeCloseTo(Math.min(ceiling ?? 0, rock.surface(u, v)), 4);
      }
    }
    expect(under).toBeGreaterThan(100);
  });

  it('draws nothing in the mouth of the arch, where the ceiling is above the rock', () => {
    const arch = ARCH.arch ?? { at: 0, width: 0, height: 0 };
    // Just outside the wall, in line with the opening: the rock's surface there is low.
    const v = ARCH.width / 2 - 1.5;
    expect(rock.surface(arch.at, v)).toBeLessThan(rock.ceiling(arch.at) ?? 0);
    const there = drawn.filter(([u, , z]) => Math.abs(u - arch.at) < 0.6 && Math.abs(z - v) < 0.6);
    expect(there).toHaveLength(0);
  });
});

describe('SeaRocksView', () => {
  it('puts every rock where its plan says, turned its way, sharing one material', () => {
    const root = new Group();
    const view = new SeaRocksView(new SeaRocks([ARCH, STACK], 0, [-6, -7]), root);
    const arch = root.getObjectByName('arch-rock') as Mesh;
    const stack = root.getObjectByName('sea-stack') as Mesh;

    expect(arch.position.toArray()).toEqual([ARCH.x, 0, ARCH.z]);
    expect(stack.position.toArray()).toEqual([STACK.x, 0, STACK.z]);
    expect(arch.material).toBe(stack.material);
    expect((arch.material as MeshStandardMaterial).flatShading).toBe(true);
    expect(arch.castShadow && arch.receiveShadow).toBe(true);
    // The shape's x runs along the rock: turned so that it points the plan's way (east).
    root.updateMatrixWorld(true);
    const along = arch.localToWorld(arch.position.clone().set(10, 0, 0));
    expect(along.x).toBeCloseTo(ARCH.x + 10, 6);
    expect(along.z).toBeCloseTo(ARCH.z, 6);
    const slant = stack.localToWorld(stack.position.clone().set(10, 0, 0));
    expect(slant.x).toBeCloseTo(STACK.x + 5, 6);
    expect(slant.z).toBeCloseTo(STACK.z - Math.cos(Math.PI / 6) * 10, 6);

    let freed = 0;
    for (const mesh of [arch, stack]) {
      mesh.geometry.addEventListener('dispose', () => freed++);
    }
    (arch.material as MeshStandardMaterial).addEventListener('dispose', () => freed++);
    view.dispose();
    expect(freed).toBe(3);
    expect(root.children).toHaveLength(0);
  });
});
