import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type BeachMarks, PIER, PIER_LANDING, pierLamps, TOWER, UMBRELLA } from './beachMarks';
import { Lamps } from '../core/lamps';
import { landingMark } from './landingMark';

/**
 * The pier, the lifeguard tower and the umbrellas as they are drawn. Every size comes
 * from `beachMarks.ts`, which is also what the aircraft meets: what is drawn here is what
 * is solid there. Nothing here casts a shadow yet (see the test field for why).
 */

const COLOURS = {
  deck: 0xa98d68,
  timber: 0x5f4c3a,
  rail: 0xece7da,
  iron: 0x33383e,
  lantern: 0xdfe6e2,
  cabin: 0xf2eee4,
  trim: 0xc8402f,
  roof: 0xd9d3c4,
  glass: 0x27404d,
  flagRed: 0xd3342a,
  flagYellow: 0xf3c62f,
  lounger: 0xf1eee6,
  pole: 0xd8d4c8,
} as const;

/** The colours an umbrella can have. */
export const UMBRELLA_PAINT = [0xe0483c, 0xf2c53a, 0x2c8fd2, 0xf3f0e8] as const;

function paint(color: number, roughness = 0.85): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness });
}

function part(geometry: BufferGeometry, material: MeshStandardMaterial, name: string): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** A box given by its edges on the ground plan and its bottom and top, as a shape of its own. */
function boxShape(
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
  from: number,
  to: number,
): BufferGeometry {
  const shape = new BoxGeometry(box.maxX - box.minX, to - from, box.maxZ - box.minZ);
  shape.translate((box.minX + box.maxX) / 2, (from + to) / 2, (box.minZ + box.maxZ) / 2);
  return shape;
}

/** An upright round post from `from` to `to`. */
function postShape(x: number, z: number, radius: number, from: number, to: number): BufferGeometry {
  const shape = new CylinderGeometry(radius, radius, to - from, 8);
  shape.translate(x, (from + to) / 2, z);
  return shape;
}

/** Many shapes of one material as a single object, so the graphics card draws them in one go. */
function merged(shapes: BufferGeometry[], material: MeshStandardMaterial, name: string): Mesh {
  const whole = mergeGeometries(shapes);
  shapes.forEach((shape) => {
    shape.dispose();
  });
  return part(whole, material, name);
}

/**
 * Turns a group so that its own +x points along a compass heading and its +z to the
 * right of it: that is how pier and tower are measured in `beachMarks.ts`.
 */
function faceHeading(group: Object3D, headingDeg: number): void {
  group.rotation.y = Math.PI / 2 - (headingDeg * Math.PI) / 180;
}

/** A handrail between two spots of the deck: a top rail, a rail half-way up, and posts. */
function railing(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  shapes: BufferGeometry[],
): void {
  const { deck, rail } = PIER;
  const half = rail.thick / 2;
  const span = {
    minX: Math.min(fromX, toX) - half,
    maxX: Math.max(fromX, toX) + half,
    minZ: Math.min(fromZ, toZ) - half,
    maxZ: Math.max(fromZ, toZ) + half,
  };
  shapes.push(boxShape(span, deck + rail.height - rail.thick, deck + rail.height));
  shapes.push(boxShape(span, deck + rail.height * 0.5 - half, deck + rail.height * 0.5 + half));
  const length = Math.hypot(toX - fromX, toZ - fromZ);
  const posts = Math.max(1, Math.round(length / 2.5));
  for (let i = 0; i <= posts; i++) {
    const x = fromX + ((toX - fromX) * i) / posts;
    const z = fromZ + ((toZ - fromZ) * i) / posts;
    shapes.push(
      boxShape(
        { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half },
        deck,
        deck + rail.height,
      ),
    );
  }
}

/** The pier; the group's origin is where it leaves the land, at the height of the still sea. */
export function buildPier(): Group {
  const { length, halfWidth, deck, thickness, rail, head, piles, lamps } = PIER;
  const group = new Group();
  group.name = 'pier';
  const wood = paint(COLOURS.deck, 0.9);

  group.add(
    part(
      boxShape(
        { minX: 0, maxX: head.from, minZ: -halfWidth, maxZ: halfWidth },
        deck - thickness,
        deck,
      ),
      wood,
      'pier-deck',
    ),
    part(
      boxShape(
        { minX: head.from, maxX: length, minZ: -head.halfWidth, maxZ: head.halfWidth },
        deck - thickness,
        deck,
      ),
      wood,
      'pier-head',
    ),
  );

  // Piles in pairs under the walkway, in rows of four under the head, each row with a beam.
  const timber: BufferGeometry[] = [];
  const under = deck - thickness;
  for (let x = piles.every / 2; x < length; x += piles.every) {
    const half = (x >= head.from ? head.halfWidth : halfWidth) - piles.inset;
    const places = x >= head.from ? [-half, -half / 3, half / 3, half] : [-half, half];
    for (const z of places) {
      timber.push(postShape(x, z, piles.radius, piles.foot, under));
    }
    timber.push(
      boxShape(
        { minX: x - 0.15, maxX: x + 0.15, minZ: -half - 0.3, maxZ: half + 0.3 },
        under - 0.3,
        under,
      ),
    );
  }
  group.add(merged(timber, paint(COLOURS.timber, 0.95), 'pier-piles'));

  // Handrails: along the walkway, round the head, open where the walkway comes in.
  const rails: BufferGeometry[] = [];
  const edge = halfWidth - rail.thick / 2;
  const headEdge = head.halfWidth - rail.thick / 2;
  const end = length - rail.thick / 2;
  for (const side of [-1, 1]) {
    railing(0, side * edge, head.from, side * edge, rails);
    railing(
      head.from + rail.thick / 2,
      side * edge,
      head.from + rail.thick / 2,
      side * headEdge,
      rails,
    );
    railing(head.from, side * headEdge, end, side * headEdge, rails);
  }
  railing(end, -headEdge, end, headEdge, rails);
  group.add(merged(rails, paint(COLOURS.rail, 0.8), 'pier-rails'));

  // Lamp posts on the left rail. Their light is the view's `lamps`.
  const posts: BufferGeometry[] = [];
  const lanterns: BufferGeometry[] = [];
  const lanternHalf = lamps.radius / Math.SQRT2;
  for (let x = lamps.first; x < head.from; x += lamps.every) {
    posts.push(postShape(x, -edge, 0.06, deck, deck + lamps.top - 0.3));
    lanterns.push(
      boxShape(
        {
          minX: x - lanternHalf,
          maxX: x + lanternHalf,
          minZ: -edge - lanternHalf,
          maxZ: -edge + lanternHalf,
        },
        deck + lamps.top - 0.3,
        deck + lamps.top,
      ),
    );
  }
  group.add(
    merged(posts, paint(COLOURS.iron, 0.6), 'pier-lamp-posts'),
    merged(lanterns, lanternGlass(), 'pier-lanterns'),
  );

  // The landing mark, its H upright for a pilot who looks along the pier.
  const mark = landingMark(PIER_LANDING.x, deck, PIER_LANDING.z, PIER_LANDING.radius);
  mark.rotation.y = Math.PI / 2;
  group.add(mark);
  return group;
}

/**
 * A slab that slopes along x: its upper side is `fromTop` high at `minX` and `toTop` high
 * at `maxX`.
 */
function slopedSlab(
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
  fromTop: number,
  toTop: number,
  thickness: number,
): BufferGeometry {
  const slab = boxShape(box, -thickness, 0);
  const at = slab.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const share = (at.getX(i) - box.minX) / (box.maxX - box.minX);
    at.setY(i, at.getY(i) + fromTop + (toTop - fromTop) * share);
  }
  slab.computeVertexNormals();
  return slab;
}

/** The lifeguard tower; the group's origin is on the sand under the middle of its platform. */
export function buildTower(): Group {
  const { platform, cabin, roof, ramp, legs, flag } = TOWER;
  const group = new Group();
  group.name = 'lifeguard-tower';
  const timber = paint(COLOURS.timber, 0.95);
  const white = paint(COLOURS.cabin, 0.8);

  // Four legs that reach a little into the sand, and the platform on them.
  const frameShapes: BufferGeometry[] = [];
  for (const x of [platform.minX + legs.inset, platform.maxX - legs.inset]) {
    for (const z of [platform.minZ + legs.inset, platform.maxZ - legs.inset]) {
      frameShapes.push(postShape(x, z, legs.radius, -0.6, platform.top - platform.thickness));
    }
  }
  group.add(merged(frameShapes, timber, 'tower-legs'));
  group.add(
    part(
      boxShape(platform, platform.top - platform.thickness, platform.top),
      white,
      'tower-platform',
    ),
    part(slopedSlab(ramp, 0, platform.top, 0.12), white, 'tower-ramp'),
    part(boxShape(cabin, platform.top, cabin.top), white, 'tower-cabin'),
  );

  // A red band round the cabin and a window that looks out to sea.
  const proud = 0.02;
  group.add(
    part(
      boxShape(
        {
          minX: cabin.minX - proud,
          maxX: cabin.maxX + proud,
          minZ: cabin.minZ - proud,
          maxZ: cabin.maxZ + proud,
        },
        platform.top + 0.25,
        platform.top + 0.6,
      ),
      paint(COLOURS.trim, 0.7),
      'tower-band',
    ),
    part(
      boxShape(
        {
          minX: cabin.maxX - 0.3,
          maxX: cabin.maxX + proud * 2,
          minZ: cabin.minZ + 0.35,
          maxZ: cabin.maxZ - 0.35,
        },
        platform.top + 1,
        platform.top + 1.75,
      ),
      paint(COLOURS.glass, 0.2),
      'tower-window',
    ),
    part(
      slopedSlab(roof, roof.back, roof.front, roof.thickness),
      paint(COLOURS.roof, 0.7),
      'tower-roof',
    ),
  );

  // The flag: red over yellow, flying inland of its pole.
  group.add(
    part(
      postShape(flag.x, flag.z, flag.radius, platform.top, flag.top),
      paint(COLOURS.rail, 0.6),
      'tower-flag-pole',
    ),
  );
  const half = 0.3;
  const cloths: [number, number][] = [
    [COLOURS.flagRed, flag.top - half / 2 - 0.05],
    [COLOURS.flagYellow, flag.top - half * 1.5 - 0.05],
  ];
  for (const [color, y] of cloths) {
    const cloth = part(
      new PlaneGeometry(0.9, half),
      new MeshStandardMaterial({ color, roughness: 0.9, side: DoubleSide }),
      'tower-flag',
    );
    cloth.position.set(flag.x - 0.45 - flag.radius, y, flag.z);
    group.add(cloth);
  }
  return group;
}

/** The canopy of an umbrella: an open cone with its rim at `edge` and its tip at `tip`. */
function canopyShape(): BufferGeometry {
  const cone = new ConeGeometry(UMBRELLA.radius, UMBRELLA.tip - UMBRELLA.edge, 10, 1, true);
  cone.translate(0, (UMBRELLA.tip + UMBRELLA.edge) / 2, 0);
  return cone;
}

/** A lounger: a low bed with a raised back, its head towards -x. */
function loungerShape(): BufferGeometry {
  const { length, width, top } = UMBRELLA.lounger;
  const bed = boxShape(
    { minX: -length * 0.18, maxX: length / 2, minZ: -width / 2, maxZ: width / 2 },
    top - 0.08,
    top,
  );
  // The back rest rises from the bed to the head end.
  const back = slopedSlab(
    { minX: -length / 2, maxX: -length * 0.18, minZ: -width / 2, maxZ: width / 2 },
    top + 0.32,
    top,
    0.08,
  );
  const legs = boxShape(
    { minX: -length * 0.4, maxX: length * 0.4, minZ: -width / 2 + 0.05, maxZ: width / 2 - 0.05 },
    0,
    top - 0.08,
  );
  const whole = mergeGeometries([bed, back, legs]);
  [bed, back, legs].forEach((shape) => {
    shape.dispose();
  });
  return whole;
}

const matrix = new Matrix4();
const position = new Vector3();
const turn = new Quaternion();
const size = new Vector3(1, 1, 1);
const up = new Vector3(0, 1, 0);
const tint = new Color();

/** All the umbrellas with their poles and loungers: three objects, however many umbrellas. */
export function buildUmbrellas(
  umbrellas: readonly { x: number; z: number; ground: number; colour: number }[],
  headingDeg: number,
): Group {
  const group = new Group();
  group.name = 'umbrellas';
  const count = umbrellas.length;
  if (count === 0) {
    return group;
  }
  const canopies = new InstancedMesh(
    canopyShape(),
    new MeshStandardMaterial({ roughness: 0.9, side: DoubleSide }),
    count,
  );
  canopies.name = 'umbrella-canopies';
  const poles = new InstancedMesh(
    postShape(0, 0, UMBRELLA.pole, 0, UMBRELLA.tip),
    paint(COLOURS.pole, 0.6),
    count,
  );
  poles.name = 'umbrella-poles';
  const loungers = new InstancedMesh(loungerShape(), paint(COLOURS.lounger, 0.8), count * 2);
  loungers.name = 'loungers';

  // The loungers look the way the place does: out to sea.
  turn.setFromAxisAngle(up, Math.PI / 2 - (headingDeg * Math.PI) / 180);
  const aside = new Vector3(0, 0, UMBRELLA.lounger.aside).applyQuaternion(turn);
  umbrellas.forEach((umbrella, index) => {
    position.set(umbrella.x, umbrella.ground, umbrella.z);
    matrix.compose(position, turn, size);
    canopies.setMatrixAt(index, matrix);
    canopies.setColorAt(
      index,
      tint.setHex(UMBRELLA_PAINT[umbrella.colour % UMBRELLA_PAINT.length] ?? 0xffffff),
    );
    poles.setMatrixAt(index, matrix);
    for (const side of [-1, 1]) {
      position.set(umbrella.x + aside.x * side, umbrella.ground, umbrella.z + aside.z * side);
      loungers.setMatrixAt(index * 2 + (side + 1) / 2, matrix.compose(position, turn, size));
    }
  });
  for (const mesh of [canopies, poles, loungers]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (canopies.instanceColor) {
    canopies.instanceColor.needsUpdate = true;
  }
  return group;
}

/** The glass of a lantern: pale by day, glowing at night (`emissiveIntensity`). */
function lanternGlass(): MeshStandardMaterial {
  const glass = paint(COLOURS.lantern, 0.4);
  glass.emissive.setHex(0xffc37a);
  glass.emissiveIntensity = 0;
  return glass;
}

/** How brightly a lantern's glass glows when all lamps are on. */
const LANTERN_GLOW = 1.8;

/** Puts the marks of a beach into the scene. They stand still; only the lamps change. */
export class BeachMarksView {
  readonly pier: Group;
  readonly tower: Group;
  readonly umbrellas: Group;
  private readonly lamps: Lamps;
  private readonly lanterns: MeshStandardMaterial | null;

  /** @param level height of the still sea */
  constructor(marks: BeachMarks, level: number, root: Object3D) {
    const { pier, tower, umbrellas } = marks.layout;
    this.pier = buildPier();
    this.pier.position.set(pier.x, level, pier.z);
    faceHeading(this.pier, pier.headingDeg);
    this.lamps = new Lamps(pierLamps(), 'pier-lamps');
    this.pier.add(this.lamps.object);
    const lanterns = this.pier.getObjectByName('pier-lanterns');
    this.lanterns = lanterns instanceof Mesh ? (lanterns.material as MeshStandardMaterial) : null;

    this.tower = buildTower();
    this.tower.position.set(tower.x, tower.ground, tower.z);
    faceHeading(this.tower, tower.headingDeg);

    this.umbrellas = buildUmbrellas(umbrellas, tower.headingDeg);
    root.add(this.pier, this.tower, this.umbrellas);
  }

  /** Switches the lamps of the pier on as far as `lampsOn` says: 0 by day, 1 in the dark. */
  update(time: number, lampsOn: number): void {
    this.lamps.update(time, lampsOn);
    if (this.lanterns) {
      this.lanterns.emissiveIntensity = lampsOn * LANTERN_GLOW;
    }
  }

  /**
   * Frees the lamps, and lets go of what the umbrellas keep on the graphics card besides
   * their shapes and materials. Those, and everything else here, go with the place's root
   * (`disposeTree`).
   */
  dispose(): void {
    this.lamps.dispose();
    this.umbrellas.traverse((object) => {
      if (object instanceof InstancedMesh) {
        object.dispose();
      }
    });
  }
}
