import {
  Box3,
  type BufferGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { bridgeParts, LANDMARK } from './cityMarks';
import { cityPlan, GROUND_M, TREE_CROWN_SHARE } from './cityPlan';
import {
  buildLandmark,
  CityView,
  createBuildingBox,
  createGableShape,
  LANDMARK_PAD,
  STREET_PX,
  streetPixels,
} from './cityView';

describe('the box every building is made of', () => {
  const box = createBuildingBox();
  box.computeBoundingBox();

  it('is one metre each way and stands on the ground', () => {
    expect(box.boundingBox?.min.toArray()).toEqual([-0.5, 0, -0.5]);
    expect(box.boundingBox?.max.toArray()).toEqual([0.5, 1, 0.5]);
  });

  it('has four walls and a roof, and no underside', () => {
    const corners = Array.from(box.getIndex()?.array ?? []);
    const normals = box.getAttribute('normal');
    const faces = new Set<string>();
    for (const corner of corners) {
      faces.add([normals.getX(corner), normals.getY(corner), normals.getZ(corner)].join());
    }

    expect(corners).toHaveLength(5 * 6);
    expect([...faces].sort()).toEqual(['-1,0,0', '0,0,-1', '0,0,1', '0,1,0', '1,0,0']);
  });
});

describe('the roof of a house', () => {
  const shape = createGableShape();
  shape.computeBoundingBox();
  const positions = shape.getAttribute('position');
  const normals = shape.getAttribute('normal');

  it('is one metre each way, with its ridge along z over the middle', () => {
    expect(shape.boundingBox?.min.toArray()).toEqual([-0.5, 0, -0.5]);
    expect(shape.boundingBox?.max.toArray()).toEqual([0.5, 1, 0.5]);
    for (let i = 0; i < positions.count; i++) {
      if (positions.getY(i) === 1) {
        expect(positions.getX(i)).toBe(0);
      } else {
        expect(positions.getY(i)).toBe(0);
        expect(Math.abs(positions.getX(i))).toBe(0.5);
      }
    }
  });

  it('is two slopes and two ends, every side facing outwards', () => {
    expect(positions.count).toBe(18);
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    for (let i = 0; i < positions.count; i += 3) {
      a.fromBufferAttribute(positions, i);
      b.fromBufferAttribute(positions, i + 1);
      c.fromBufferAttribute(positions, i + 2);
      const facing = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const given = new Vector3().fromBufferAttribute(normals, i);
      expect(given.length()).toBeCloseTo(1, 6);
      expect(facing.dot(given), `triangle ${i / 3}`).toBeCloseTo(1, 6);
      // Outwards: away from the middle of the roof.
      const middle = a
        .clone()
        .add(b)
        .add(c)
        .divideScalar(3)
        .sub(new Vector3(0, 0.3, 0));
      expect(middle.dot(given)).toBeGreaterThan(0);
    }
  });
});

describe('the surface of the roads', () => {
  const data = streetPixels(1);
  const { along, across, street } = STREET_PX;
  const at = (x: number, y: number): number[] =>
    Array.from(data.slice((y * along + x) * 4, (y * along + x) * 4 + 3));
  const bright = (x: number, y: number): boolean => (at(x, y)[0] ?? 0) > 150;

  it('is mostly asphalt, the same for the same seed', () => {
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) {
      dark += (data[i] ?? 0) < 80 ? 1 : 0;
    }
    expect(data).toHaveLength(along * across * 4);
    expect(dark / (along * across)).toBeGreaterThan(0.9);
    expect(streetPixels(1)).toEqual(data);
  });

  it('has a broken white line down the middle of a street', () => {
    expect(bright(2, street / 2)).toBe(true);
    expect(bright(along - 2, street / 2)).toBe(false);
    expect(bright(2, 3)).toBe(false);
    const [red, green, blue] = at(2, street / 2);
    expect(Math.abs((red ?? 0) - (blue ?? 0))).toBeLessThan(15); // white
    expect(green).toBeGreaterThan(200);
  });

  it('has a double yellow line down the middle of an avenue, and broken lane lines', () => {
    const rows = across - street;
    const yellow = [street + rows / 2 - 2, street + rows / 2 + 1];
    for (const row of yellow) {
      for (const x of [1, along / 2, along - 1]) {
        const [red, , blue] = at(x, row);
        expect((red ?? 0) - (blue ?? 0), `row ${row}`).toBeGreaterThan(80);
      }
    }
    expect(bright(1, street + rows / 4)).toBe(true);
    expect(bright(along - 1, street + rows / 4)).toBe(false);
    // The two halves are at the same scale: a pixel is a quarter of a metre across the road.
    expect(street / 12).toBe(STREET_PX.perMetre);
    expect(rows / 20).toBe(STREET_PX.perMetre);
  });
});

describe('the landmark as it is drawn', () => {
  const landmark = buildLandmark();
  const boxOf = (name: string): Box3 =>
    new Box3().setFromObject(landmark.getObjectByName(name) ?? new Group());

  it('is as high and as wide as its numbers say', () => {
    const whole = new Box3().setFromObject(landmark);

    expect(whole.max.y).toBeCloseTo(LANDMARK.mast.top, 6);
    expect(whole.min.y).toBeCloseTo(0, 6);
    expect(boxOf('landmark-hall').max.x).toBeCloseTo(LANDMARK.hall.radius, 6);
    expect(boxOf('landmark-hall').max.y).toBeCloseTo(LANDMARK.hall.top, 6);
    expect(boxOf('landmark-pod-roof').max.y).toBeCloseTo(LANDMARK.pod.top, 6);
    expect(boxOf('landmark-pod-roof').max.x).toBeCloseTo(LANDMARK.pod.radius, 6);
    expect(boxOf('landmark-pod').max.x).toBeCloseTo(LANDMARK.pod.radius, 6);
    expect(boxOf('landmark-pod-underside').min.y).toBeCloseTo(LANDMARK.pod.from, 6);
    expect(boxOf('landmark-upper').max.y).toBeCloseTo(LANDMARK.upper.top, 6);
    expect(boxOf('landmark-upper').max.x).toBeCloseTo(LANDMARK.upper.radius, 6);
    expect(boxOf('landmark-mast').max.z).toBeCloseTo(LANDMARK.mast.radius, 6);
    expect(boxOf('landmark-shaft').max.x).toBeCloseTo(LANDMARK.shaft.foot, 6);
  });

  it('has its landing mark on the roof of the pod, clear of the shaft and of the rim', () => {
    expect(LANDMARK_PAD.south - LANDMARK_PAD.radius).toBeGreaterThan(LANDMARK.upper.radius + 1);
    expect(LANDMARK_PAD.south + LANDMARK_PAD.radius).toBeLessThan(LANDMARK.pod.radius - 1);
  });
});

describe('the city as it is drawn', () => {
  const plan = cityPlan(1);
  const root = new Group();
  const view = new CityView(plan, root, 1);
  root.updateMatrixWorld(true);
  const named = <T extends Mesh>(name: string): T => {
    const found = root.getObjectByName(name);
    if (!found) {
      throw new Error(`nothing called ${name}`);
    }
    return found as T;
  };
  /** Where one copy of a repeated shape lies in the world. */
  const copy = (mesh: InstancedMesh, index: number): Box3 => {
    const matrix = new Matrix4();
    mesh.getMatrixAt(index, matrix);
    mesh.geometry.computeBoundingBox();
    return (mesh.geometry.boundingBox ?? new Box3()).clone().applyMatrix4(matrix);
  };

  it('draws thousands of buildings as a handful of objects', () => {
    const city = named<Mesh>('city');
    const styles = ['glass', 'punched', 'strips'] as const;
    const meshes = styles.map((style) => named<InstancedMesh>(`city-buildings-${style}`));

    expect(city.children.length).toBeLessThan(20);
    styles.forEach((style, i) => {
      expect(meshes[i]?.count).toBe(plan.boxes.filter((box) => box.style === style).length);
      expect(meshes[i]?.count).toBeGreaterThan(100);
    });
    // One shape for all of them, and one roof for all houses.
    expect(meshes[1]?.geometry).toBe(meshes[0]?.geometry);
    expect(named<InstancedMesh>('city-house-roofs').count).toBe(plan.gables.length);
    expect(view.counts.houses).toBe(plan.gables.length);
    expect(view.counts.buildings).toBeGreaterThan(800);
    expect(view.counts.trees).toBe(plan.trees.length);
  });

  it('draws every building where the plan has it, as big as the plan says', () => {
    for (const style of ['glass', 'punched', 'strips'] as const) {
      const mesh = named<InstancedMesh>(`city-buildings-${style}`);
      const list = plan.boxes.filter((box) => box.style === style);
      for (const index of [0, 1, Math.floor(list.length / 2), list.length - 1]) {
        const drawn = copy(mesh, index);
        const box = list[index];
        expect(drawn.min.toArray()).toEqual([
          expect.closeTo(box?.minX ?? 0, 3),
          expect.closeTo(box?.base ?? 0, 3),
          expect.closeTo(box?.minZ ?? 0, 3),
        ]);
        expect(drawn.max.toArray()).toEqual([
          expect.closeTo(box?.maxX ?? 0, 3),
          expect.closeTo(box?.top ?? 0, 3),
          expect.closeTo(box?.maxZ ?? 0, 3),
        ]);
      }
    }
  });

  it('gives each building its own colour and windows from the picture for its walls', () => {
    const glass = named<InstancedMesh>('city-buildings-glass');
    const material = glass.material as MeshStandardMaterial;

    expect(glass.instanceColor?.count).toBe(glass.count);
    expect((material.userData.windows as { name: string }).name).toBe('windows-glass');
    expect(
      (named<InstancedMesh>('city-buildings-strips').material as MeshStandardMaterial).userData
        .windows,
    ).not.toBe(material.userData.windows);
  });

  it('puts a pitched roof on every house, its ridge the right way, a little wider than the walls', () => {
    const roofs = named<InstancedMesh>('city-house-roofs');
    const position = new Vector3();
    const turn = new Quaternion();
    const scale = new Vector3();
    const matrix = new Matrix4();
    for (const index of [0, 7, 100, plan.gables.length - 1]) {
      const gable = plan.gables[index];
      if (!gable) {
        throw new Error('no such house');
      }
      const drawn = copy(roofs, index);
      expect(drawn.min.y).toBeCloseTo(gable.eaves, 3);
      expect(drawn.max.y).toBeCloseTo(gable.eaves + gable.rise, 3);
      expect(drawn.min.x).toBeCloseTo(gable.minX - 0.3, 3);
      expect(drawn.max.x).toBeCloseTo(gable.maxX + 0.3, 3);
      expect(drawn.min.z).toBeCloseTo(gable.minZ - 0.3, 3);
      expect(drawn.max.z).toBeCloseTo(gable.maxZ + 0.3, 3);
      // The shape's ridge runs along its own z: where does that point in the world?
      roofs.getMatrixAt(index, matrix);
      matrix.decompose(position, turn, scale);
      const ridge = new Vector3(0, 0, 1).applyQuaternion(turn);
      expect(Math.abs(gable.along === 'x' ? ridge.x : ridge.z)).toBeCloseTo(1, 6);
    }
  });

  it('draws machinery and both bridges as plain boxes, every part where its numbers say', () => {
    const plain = named<InstancedMesh>('city-plain-boxes');
    const machinery = plan.boxes.filter((box) => box.style === 'plain');
    const parts = plan.bridges.flatMap((bridge) => bridgeParts(bridge, GROUND_M));

    expect(plain.count).toBe(machinery.length + parts.length);
    parts.forEach((part, i) => {
      const drawn = copy(plain, machinery.length + i);
      expect(drawn.min.y, part.part).toBeCloseTo(part.base, 3);
      expect(drawn.max.y, part.part).toBeCloseTo(part.top, 3);
      expect(drawn.min.x, part.part).toBeCloseTo(part.minX, 3);
      expect(drawn.max.z, part.part).toBeCloseTo(part.maxZ, 3);
    });
    // These boxes are seen from below too, under a bridge: they keep their underside.
    expect(plain.geometry.getIndex()?.count).toBe(36);
  });

  it('draws the trees as they are solid: as tall, as wide, round on top', () => {
    const trunks = named<InstancedMesh>('city-tree-trunks');
    const big = named<InstancedMesh>('city-park-tree-crowns');
    const small = named<InstancedMesh>('city-tree-crowns');
    const parkTrees = plan.trees.filter((tree) => tree.park);
    const others = plan.trees.filter((tree) => !tree.park);

    expect(trunks.count).toBe(plan.trees.length);
    expect(big.count).toBe(parkTrees.length);
    expect(small.count).toBe(others.length);
    expect(big.geometry.getAttribute('position').count).toBeGreaterThan(
      small.geometry.getAttribute('position').count,
    );
    for (const [mesh, list] of [
      [big, parkTrees],
      [small, others],
    ] as const) {
      for (const index of [0, list.length - 1]) {
        const tree = list[index];
        const drawn = copy(mesh, index);
        expect(drawn.max.y).toBeCloseTo(GROUND_M + (tree?.height ?? 0), 3);
        expect(drawn.max.y - drawn.min.y).toBeCloseTo((tree?.height ?? 0) * TREE_CROWN_SHARE, 3);
        expect((drawn.max.x + drawn.min.x) / 2).toBeCloseTo(tree?.x ?? 0, 3);
        expect(drawn.max.x - drawn.min.x).toBeLessThanOrEqual((tree?.radius ?? 0) * 2 + 1e-3);
        expect(drawn.max.x - drawn.min.x).toBeGreaterThan((tree?.radius ?? 0) * 1.6);
      }
    }
  });

  it('lays the roads flat on the ground as one object, each piece where the plan has it', () => {
    const streets = named<Mesh>('city-streets');
    const shape = streets.geometry;
    const positions = shape.getAttribute('position');
    const material = streets.material as MeshStandardMaterial;
    shape.computeBoundingBox();

    expect(positions.count).toBe(plan.roads.length * 4);
    expect(view.counts.roadPieces).toBe(plan.roads.length);
    expect(shape.boundingBox?.min.y).toBeCloseTo(GROUND_M + 0.004, 6);
    expect(shape.boundingBox?.max.y).toBeCloseTo(GROUND_M + 0.004, 6);
    expect(shape.boundingBox?.min.x).toBeCloseTo(plan.bounds.minX, 3);
    expect(shape.boundingBox?.max.x).toBeCloseTo(plan.bounds.maxX, 3);
    expect(shape.boundingBox?.min.z).toBeCloseTo(plan.bounds.minZ, 3);
    expect(shape.boundingBox?.max.z).toBeCloseTo(plan.bounds.maxZ, 3);
    // Paint on the ground: pulled a little towards the viewer, so the land does not show through.
    expect(material.polygonOffset).toBe(true);
    expect(material.polygonOffsetFactor).toBeLessThan(0);
    expect(material.map?.name).toBe('streets');
    // Every triangle faces up.
    const index = shape.getIndex();
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    for (let i = 0; i < 300; i += 3) {
      a.fromBufferAttribute(positions, index?.getX(i) ?? 0);
      b.fromBufferAttribute(positions, index?.getX(i + 1) ?? 0);
      c.fromBufferAttribute(positions, index?.getX(i + 2) ?? 0);
      expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0);
    }
  });

  it('runs the picture of a road along the road, from kerb to kerb', () => {
    const shape = named<Mesh>('city-streets').geometry;
    const uv = shape.getAttribute('uv');
    const positions = shape.getAttribute('position');
    const { across, street } = STREET_PX;
    plan.roads.forEach((road, piece) => {
      const us = [0, 1, 2, 3].map((corner) => uv.getX(piece * 4 + corner));
      const vs = [0, 1, 2, 3].map((corner) => uv.getY(piece * 4 + corner));
      if (road.kind === 'crossing') {
        expect(new Set(us).size).toBe(1); // bare asphalt
        return;
      }
      // Along the road the picture repeats every twelve metres.
      const length = road.along === 'z' ? road.maxZ - road.minZ : road.maxX - road.minX;
      expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(length / 12, 4);
      // Across it: the street's rows or the avenue's.
      const rows = road.avenue ? [street, across] : [0, street];
      expect(Math.min(...vs) * across).toBeCloseTo((rows[0] ?? 0) + 0.5, 4);
      expect(Math.max(...vs) * across).toBeCloseTo((rows[1] ?? 0) - 0.5, 4);
      // The first two corners are the north side of the piece.
      expect(positions.getZ(piece * 4)).toBe(positions.getZ(piece * 4 + 1));
    });
  });

  it('paints pedestrian crossings at the ends of the roads, none on a bridge', () => {
    const crossings = named<Mesh>('city-crossings').geometry;
    const positions = crossings.getAttribute('position');
    const marked = plan.roads.filter(
      (road) =>
        road.kind === 'road' &&
        !road.bridge &&
        Math.max(road.maxX - road.minX, road.maxZ - road.minZ) >= 30,
    );

    expect(positions.count).toBe(marked.length * 2 * 4);
    for (let i = 0; i < positions.count; i++) {
      expect(Math.abs(positions.getZ(i) - plan.riverZ)).toBeGreaterThan(50);
    }
  });

  it('paves the blocks of the town, the square, the walks in the park and along the river', () => {
    const paving = named<Mesh>('city-paving').geometry;
    const colours = new Set<string>();
    const colour = paving.getAttribute('color');
    for (let i = 0; i < colour.count; i++) {
      colours.add([colour.getX(i), colour.getY(i), colour.getZ(i)].join());
    }

    expect(colours.size).toBe(4);
    // Long walks are cut into pieces: no triangle is too long to be drawn right.
    const positions = paving.getAttribute('position');
    for (let i = 0; i < positions.count; i += 4) {
      expect(positions.getX(i + 1) - positions.getX(i)).toBeLessThanOrEqual(200 + 1e-6);
    }
  });

  it('stands the landmark on its square and paints a landing mark on its pod and on the highest roof', () => {
    const landmark = named<Mesh>('landmark');
    const marks = named<Mesh>('city').children.filter((child) => child.name === 'landing-mark');

    expect(landmark.position.toArray()).toEqual([plan.landmark.x, GROUND_M, plan.landmark.z]);
    expect(marks.map((mark) => mark.position.toArray())).toEqual([
      [plan.landmark.x, GROUND_M + LANDMARK.pod.top, plan.landmark.z + LANDMARK_PAD.south],
      [plan.roofPad.x, plan.roofPad.top, plan.roofPad.z],
    ]);
  });

  it('has everything that stands cast a shadow, and paint on the ground only take them', () => {
    const casting: string[] = [];
    const flat: string[] = [];
    root.traverse((object) => {
      // The pools of light under the lamps are light, not things: no shadow either way.
      if (object instanceof Mesh && object.name !== 'city-lamps-pools') {
        expect(object.receiveShadow, object.name).toBe(true);
        (object.castShadow ? casting : flat).push(object.name);
      }
    });
    expect(casting).toContain('city-buildings-glass');
    expect(casting).toContain('city-house-roofs');
    expect(casting).toContain('city-tree-crowns');
    expect(casting).toContain('landmark-shaft');
    // Streets, crossings, paving and the landing marks lie flat: nothing to cast.
    expect([...new Set(flat)].sort()).toEqual([
      '',
      'city-crossings',
      'city-paving',
      'city-streets',
    ]);
  });

  it('gives everything back when it is disposed of', () => {
    let freed = 0;
    const made = new Set<{ addEventListener(type: 'dispose', listener: () => void): void }>();
    root.traverse((object) => {
      if (object instanceof Mesh) {
        made.add(object.geometry as BufferGeometry);
        const material = object.material as MeshStandardMaterial;
        made.add(material);
        for (const texture of [material.map, material.userData.windows as typeof material.map]) {
          if (texture) {
            made.add(texture);
          }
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

    expect(made.size).toBeGreaterThan(40);
    expect(freed).toBe(made.size);
    expect(root.children).toHaveLength(0);
  });
});
