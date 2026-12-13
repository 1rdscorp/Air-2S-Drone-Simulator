import {
  type BufferGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { beachTown } from './beachTown';
import { BeachTownView, plankPixels, PLANKS_PX } from './beachTownView';

const town = beachTown(1, 41, 42);

describe('the picture of the planks', () => {
  const pixels = plankPixels(3);

  it('is boards across the walk with a dark joint between them, the same in every row', () => {
    const { along, across, plank } = PLANKS_PX;
    const red = (x: number, y: number): number => pixels[(y * along + x) * 4] ?? 0;

    expect(pixels).toHaveLength(along * across * 4);
    for (let board = 0; board < along / plank; board++) {
      const from = board * plank;
      expect(red(from + plank - 1, 0)).toBeLessThan(red(from, 0) * 0.75);
      for (let x = from; x < from + plank - 1; x++) {
        expect(red(x, 0)).toBe(red(from, 0));
        expect(red(x, across - 1)).toBe(red(from, 0));
      }
    }
  });

  it('has boards of different tones, the same for the same seed', () => {
    const tones = new Set<number>();
    for (let x = 0; x < PLANKS_PX.along; x += PLANKS_PX.plank) {
      tones.add(pixels[x * 4] ?? 0);
    }
    expect(tones.size).toBeGreaterThan(4);
    expect(plankPixels(3)).toEqual(pixels);
    expect(plankPixels(4)).not.toEqual(pixels);
  });
});

describe('BeachTownView', () => {
  const root = new Group();
  const view = new BeachTownView(town, root, 1);
  root.updateMatrixWorld(true);
  const named = <T>(name: string): T => {
    const found = root.getObjectByName(name);
    if (!found) {
      throw new Error(`nothing called ${name}`);
    }
    return found as T;
  };

  it('draws the whole town in a handful of objects', () => {
    let meshes = 0;
    root.traverse((object) => {
      meshes += object instanceof Mesh ? 1 : 0;
    });

    expect(meshes).toBeLessThan(20);
    expect(view.counts.houses).toBe(town.houses);
    expect(view.counts.palms).toBe(town.palms.length);
    expect(view.counts.lamps).toBe(town.lampPosts.length);
    expect(view.counts.paving).toBeGreaterThanOrEqual(town.paint.length);
  });

  it('draws every box that the plan has, each where it stands and as high as it is', () => {
    const drawn = ['town-buildings-punched', 'town-buildings-strips', 'town-plain-boxes'].map(
      (name) => named<InstancedMesh>(name),
    );
    const matrix = new Matrix4();
    const at = new Vector3();
    const size = new Vector3();

    expect(drawn.reduce((sum, mesh) => sum + mesh.count, 0)).toBe(town.boxes.length);
    const walls = named<InstancedMesh>('town-buildings-punched');
    const first = town.boxes.find((box) => box.style === 'punched');
    walls.getMatrixAt(0, matrix);
    at.setFromMatrixPosition(matrix);
    size.setFromMatrixScale(matrix);
    expect(at.x).toBeCloseTo(((first?.minX ?? 0) + (first?.maxX ?? 0)) / 2, 6);
    expect(at.y).toBeCloseTo(first?.base ?? 0, 6);
    expect(size.y).toBeCloseTo((first?.top ?? 0) - (first?.base ?? 0), 6);
    expect(named<InstancedMesh>('town-roofs').count).toBe(town.gables.length);
    expect(named<InstancedMesh>('town-palms').count).toBe(town.palms.length);
    expect(named<InstancedMesh>('town-lamp-posts').count).toBe(town.lampPosts.length);
  });

  it('lays paving and paint flat on the ground, a few millimetres above it', () => {
    for (const name of ['town-boardwalk', 'town-paving', 'town-paint', 'town-pool']) {
      const mesh = named<Mesh>(name);
      const at = mesh.geometry.getAttribute('position');
      const material = mesh.material as MeshStandardMaterial;
      expect(material.polygonOffset).toBe(true);
      expect(mesh.castShadow).toBe(false);
      expect(mesh.receiveShadow).toBe(true);
      for (let i = 0; i < at.count; i++) {
        expect(at.getY(i)).toBeGreaterThan(town.ground);
        expect(at.getY(i)).toBeLessThan(town.ground + 0.01);
      }
    }
    // The pool shines; the boardwalk has its picture of planks.
    expect((named<Mesh>('town-pool').material as MeshStandardMaterial).roughness).toBeLessThan(0.3);
    expect((named<Mesh>('town-boardwalk').material as MeshStandardMaterial).map?.name).toBe(
      'planks',
    );
  });

  it('has a landing mark on the roof of the hotel’s tower', () => {
    const mark = named<Group>('landing-mark');

    expect(mark.position.x).toBe(town.hotel.pad.x);
    expect(mark.position.z).toBe(town.hotel.pad.z);
    expect(mark.position.y).toBe(town.hotel.top);
  });

  it('lights its windows and lamps at night', () => {
    const walls = named<InstancedMesh>('town-buildings-punched').material as MeshStandardMaterial;
    const lit = (): number => (walls.userData as { lit: { value: Vector3 } }).lit.value.x;

    view.update(0, 12, 0);
    expect(lit()).toBe(0);
    view.update(0, 21, 1);
    expect(lit()).toBeGreaterThan(0.2);
  });

  it('gives everything back when it is disposed of', () => {
    let freed = 0;
    const made = new Set<{ addEventListener(type: 'dispose', listener: () => void): void }>();
    root.traverse((object) => {
      if (object instanceof Mesh) {
        made.add(object.geometry as BufferGeometry);
        made.add(object.material as MeshStandardMaterial);
        const map = (object.material as MeshStandardMaterial).map;
        if (map) {
          made.add(map);
        }
      }
      if (object instanceof InstancedMesh) {
        made.add(object as never);
      }
    });
    made.forEach((thing) => {
      thing.addEventListener('dispose', () => freed++);
    });

    view.dispose();

    expect(made.size).toBeGreaterThan(20);
    expect(freed).toBe(made.size);
    expect(root.children).toHaveLength(0);
  });
});
