import { InstancedMesh, Matrix4, Points, type ShaderMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GLOW_MAX_PX, GLOW_MIN_PX, LAMP_COLOURS, type Lamp, lampLit, Lamps } from './lamps';

const street: Lamp = {
  x: 10,
  y: 8,
  z: -4,
  color: LAMP_COLOURS.street,
  size: 1.2,
  pool: { radius: 12, y: 5 },
};
const beacon: Lamp = {
  x: 0,
  y: 60,
  z: 0,
  color: LAMP_COLOURS.red,
  size: 3,
  power: 2,
  period: 2,
  lit: 0.25,
  phase: 0.5,
};

describe('a lamp', () => {
  it('is lit all the time when it is steady', () => {
    for (const time of [0, 0.3, 17, 4000]) {
      expect(lampLit(street, time)).toBe(1);
    }
  });

  it('flashes by simulated time: lit for its share of every period, from its own start', () => {
    // Period 2 s, lit a quarter of it, starting half-way: lit from 1.0 to 1.5, 3.0 to 3.5...
    expect(lampLit(beacon, 0.9)).toBe(0);
    expect(lampLit(beacon, 1.1)).toBe(1);
    expect(lampLit(beacon, 1.4)).toBe(1);
    expect(lampLit(beacon, 1.6)).toBe(0);
    expect(lampLit(beacon, 3.2)).toBe(1);
    let lit = 0;
    for (let i = 0; i < 2000; i++) {
      lit += lampLit(beacon, i * 0.01);
    }
    expect(lit / 2000).toBeCloseTo(0.25, 2);
  });

  it('has sizes on the screen that make sense', () => {
    expect(GLOW_MIN_PX).toBeGreaterThan(1);
    expect(GLOW_MAX_PX).toBeGreaterThan(GLOW_MIN_PX * 10);
  });
});

describe('a set of lamps as it is drawn', () => {
  it('draws every lamp as one point, with its colour, size and flashing', () => {
    const lamps = new Lamps([street, beacon], 'test');
    const points = lamps.object.children.find((child) => child instanceof Points) as Points;

    expect(lamps.count).toBe(2);
    expect(points.geometry.getAttribute('position').count).toBe(2);
    expect([...points.geometry.getAttribute('position').array]).toEqual([10, 8, -4, 0, 60, 0]);
    expect([...points.geometry.getAttribute('aColor').array].slice(3)).toEqual(
      [...LAMP_COLOURS.red].map((part) => Math.fround(part)),
    );
    // Size in metres, power, lit by day.
    expect([...points.geometry.getAttribute('aLamp').array].slice(0, 3)).toEqual([
      Math.fround(1.2),
      1,
      0,
    ]);
    expect([...points.geometry.getAttribute('aBlink').array].slice(3)).toEqual([2, 0.25, 0.5]);
    lamps.dispose();
  });

  it('lays a pool of light under the lamps that have one, just above its surface', () => {
    const lamps = new Lamps([street, beacon, { ...street, x: 50 }], 'test');
    const pools = lamps.object.children.find(
      (child) => child instanceof InstancedMesh,
    ) as InstancedMesh;
    const matrix = new Matrix4();
    const at = new Vector3();
    const scale = new Vector3();

    expect(lamps.pools).toBe(2);
    expect(pools.count).toBe(2);
    pools.getMatrixAt(1, matrix);
    at.setFromMatrixPosition(matrix);
    scale.setFromMatrixScale(matrix);
    expect(at.x).toBe(50);
    expect(at.z).toBe(-4);
    expect(at.y).toBeGreaterThan(5);
    expect(at.y).toBeLessThan(5.05);
    expect(scale.x).toBeCloseTo(12, 9);
    expect(scale.z).toBeCloseTo(12, 9);
    lamps.dispose();
  });

  it('puts a pool where it is told to, when that is not under the lamp', () => {
    const lamps = new Lamps([{ ...street, pool: { radius: 2, y: 3, x: 1, z: 2 } }], 'test');
    const pools = lamps.object.children.find(
      (child) => child instanceof InstancedMesh,
    ) as InstancedMesh;
    const matrix = new Matrix4();
    pools.getMatrixAt(0, matrix);

    expect(new Vector3().setFromMatrixPosition(matrix).toArray().slice(0, 3)).toEqual([
      1,
      expect.closeTo(3.012, 6),
      2,
    ]);
    lamps.dispose();
  });

  it('is switched on by the hour, and draws no pools by day', () => {
    const lamps = new Lamps([street], 'test');
    const points = lamps.object.children.find((child) => child instanceof Points) as Points;
    const pools = lamps.object.children.find((child) => child instanceof InstancedMesh);
    const uniforms = (points.material as ShaderMaterial).uniforms;

    lamps.update(12.5, 0);
    expect(lamps.on).toBe(0);
    expect(pools?.visible).toBe(false);

    lamps.update(12.5, 0.7);
    expect(lamps.on).toBe(0.7);
    expect(uniforms.uTime?.value).toBe(12.5);
    expect(pools?.visible).toBe(true);
    lamps.dispose();
  });

  it('keeps the pool of a lamp that is lit by day', () => {
    const lamps = new Lamps([{ ...street, always: true }], 'test');
    lamps.update(0, 0);

    expect(lamps.object.children.find((child) => child instanceof InstancedMesh)?.visible).toBe(
      true,
    );
    lamps.dispose();
  });

  it('frees what it made and takes itself out of the scene', () => {
    const lamps = new Lamps([street, beacon], 'test');
    const parent = new InstancedMesh(undefined, undefined, 0).add(lamps.object);
    let freed = 0;
    lamps.object.traverse((object) => {
      const drawn = object as Points | InstancedMesh;
      if (drawn.geometry) {
        drawn.geometry.addEventListener('dispose', () => freed++);
        (drawn.material as ShaderMaterial).addEventListener('dispose', () => freed++);
      }
    });

    lamps.dispose();

    expect(freed).toBe(4);
    expect(parent.children).toHaveLength(0);
  });
});
