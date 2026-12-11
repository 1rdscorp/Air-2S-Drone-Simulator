import {
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  UniformsLib,
  UniformsUtils,
} from 'three';
import { castsFarShadow } from '../core/sunShadows';
import { Lamps } from '../core/lamps';
import { landingMark } from './landingMark';
import type { BuoyKind } from './oceanLand';
import {
  BUOY,
  buoyLamp,
  hullHalfBeam,
  LIGHTHOUSE,
  LIGHTHOUSE_GALLERY_M,
  LIGHTHOUSE_LIGHT,
  lighthouseBeamAngle,
  lighthouseLamp,
  type SeaMarks,
  SHIP,
  SHIP_LANDING,
  shipLamps,
} from './seaMarks';

/**
 * The lighthouse, the ship and the buoys as they are drawn. Every size comes from
 * `seaMarks.ts`, which is also what the aircraft meets: what is drawn here is what is
 * solid there. Nothing here casts a shadow yet (see the test field for why).
 */

/** Glass with a lamp behind it, and the name of every material that glows with it at night. */
const LIT_GLASS = 0xffd9a0;
const GLOWS_AT_NIGHT = 'glows-at-night';

const COLOURS = {
  white: 0xf1eee6,
  red: 0xb7352b,
  stone: 0x9a968c,
  iron: 0x30353b,
  glass: 0x1d2c36,
  lantern: 0x86a9bd,
  roof: 0x9c3327,
  hull: 0x2b4a72,
  deck: 0x7b4a3a,
  hatch: 0x8b939a,
  funnel: 0xd8672c,
  buoyRed: 0xc62f29,
  buoyGreen: 0x2c8a50,
  buoyYellow: 0xe6c22e,
} as const;

function paint(color: number, roughness = 0.8): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness });
}

function part(geometry: BufferGeometry, material: MeshStandardMaterial, name: string): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  // The lighthouse and the ship are seen from far off, and so are their shadows.
  castsFarShadow(mesh);
  mesh.receiveShadow = true;
  return mesh;
}

/** A round piece standing upright from `from` to `to`, in metres above the group's origin. */
function round(
  bottomRadius: number,
  topRadius: number,
  from: number,
  to: number,
  material: MeshStandardMaterial,
  name: string,
): Mesh {
  const mesh = part(new CylinderGeometry(topRadius, bottomRadius, to - from, 28), material, name);
  mesh.position.y = (from + to) / 2;
  return mesh;
}

/** A box given by its edges on the ground plan and its bottom and top. */
function block(
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
  from: number,
  to: number,
  material: MeshStandardMaterial,
  name: string,
): Mesh {
  const mesh = part(
    new BoxGeometry(box.maxX - box.minX, to - from, box.maxZ - box.minZ),
    material,
    name,
  );
  mesh.position.set((box.minX + box.maxX) / 2, (from + to) / 2, (box.minZ + box.maxZ) / 2);
  return mesh;
}

/**
 * Turns a group so that its own +x points along a compass heading and its +z to the
 * right of it: that is how ship and lighthouse are measured in `seaMarks.ts`.
 */
function faceHeading(group: Object3D, headingDeg: number): void {
  group.rotation.order = 'YZX';
  group.rotation.y = Math.PI / 2 - (headingDeg * Math.PI) / 180;
}

/** The lighthouse and the keeper's house; the group's origin is on the ground under the tower. */
export function buildLighthouse(): Group {
  const { plinth, tower, gallery, lantern, roof, house } = LIGHTHOUSE;
  const group = new Group();
  group.name = 'lighthouse';
  const white = paint(COLOURS.white, 0.7);
  const red = paint(COLOURS.red, 0.7);
  const iron = paint(COLOURS.iron, 0.6);

  // The plinth reaches a little into the ground, so no gap shows under it.
  group.add(
    round(plinth.radius + 0.1, plinth.radius, -1, plinth.top, paint(COLOURS.stone, 0.95), 'plinth'),
  );

  // The tower in three bands: white, red, white. It gets evenly narrower all the way up.
  const radiusAt = (height: number): number =>
    tower.bottomRadius +
    ((tower.topRadius - tower.bottomRadius) * (height - plinth.top)) / (tower.top - plinth.top);
  const bands: [number, number, MeshStandardMaterial][] = [
    [plinth.top, 7.6, white],
    [7.6, 13.8, red],
    [13.8, tower.top, white],
  ];
  for (const [from, to, material] of bands) {
    group.add(round(radiusAt(from), radiusAt(to), from, to, material, 'tower'));
  }

  // The door and two windows, on the side the house is not on.
  const door = part(new BoxGeometry(0.3, 2, 1), iron, 'door');
  door.position.set(radiusAt(2.2) + 0.02, plinth.top + 1, 0);
  group.add(door);
  for (const height of [9.5, 16]) {
    const window = part(new BoxGeometry(0.3, 1.1, 0.6), iron, 'window');
    window.position.set(radiusAt(height) + 0.02, height, 0);
    group.add(window);
  }

  // The gallery: a floor that juts out, and a closed parapet round it.
  group.add(
    round(gallery.radius - 0.2, gallery.radius, tower.top, LIGHTHOUSE_GALLERY_M, iron, 'gallery'),
  );
  const parapetMaterial = paint(COLOURS.iron, 0.6);
  parapetMaterial.side = DoubleSide;
  const parapet = part(
    new CylinderGeometry(gallery.radius, gallery.radius, gallery.parapet, 28, 1, true),
    parapetMaterial,
    'parapet',
  );
  parapet.position.y = LIGHTHOUSE_GALLERY_M + gallery.parapet / 2;
  group.add(parapet);

  // The lantern: dark glass by day. At night it glows; lamp and beams are `buildLighthouseLight`.
  const lanternTop = LIGHTHOUSE_GALLERY_M + lantern.height;
  const glass = new MeshStandardMaterial({
    color: COLOURS.lantern,
    roughness: 0.15,
    emissive: LIT_GLASS,
    emissiveIntensity: 0,
  });
  glass.name = GLOWS_AT_NIGHT;
  group.add(
    round(lantern.radius, lantern.radius, LIGHTHOUSE_GALLERY_M, lanternTop, glass, 'lantern'),
  );
  const cap = part(
    new ConeGeometry(roof.radius, roof.height, 28),
    paint(COLOURS.roof, 0.6),
    'roof',
  );
  cap.position.y = lanternTop + roof.height / 2;
  const ball = part(new SphereGeometry(roof.ball, 12, 8), iron, 'roof-ball');
  ball.position.y = lanternTop + roof.height + roof.ball;
  group.add(cap, ball);

  // The keeper's house: white walls and a red roof with its ridge along the house.
  const halfLength = house.length / 2;
  const halfWidth = house.width / 2;
  const walls = {
    minX: house.ahead - halfLength,
    maxX: house.ahead + halfLength,
    minZ: house.right - halfWidth,
    maxZ: house.right + halfWidth,
  };
  group.add(block(walls, -1, house.wall, white, 'house'));
  const fall = (house.ridge - house.wall) / halfWidth;
  const halfRoof = halfWidth + house.eaves;
  const gable = new Shape();
  gable.moveTo(-halfRoof, house.ridge - fall * halfRoof);
  gable.lineTo(halfRoof, house.ridge - fall * halfRoof);
  gable.lineTo(0, house.ridge);
  gable.closePath();
  const roofLength = house.length + house.eaves * 2;
  const houseRoof = part(
    new ExtrudeGeometry(gable, { depth: roofLength, bevelEnabled: false }),
    paint(COLOURS.roof, 0.75),
    'house-roof',
  );
  // The shape is drawn across the house and pushed along it.
  houseRoof.rotation.y = Math.PI / 2;
  houseRoof.position.set(house.ahead - roofLength / 2, 0, house.right);
  group.add(houseRoof);
  return group;
}

/** The outline of the hull from `fromX` forward to the stem and back, as a shape seen from above. */
function hullShape(fromX: number): Shape {
  const shape = new Shape();
  const steps = 28;
  const points: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const x = fromX + ((SHIP.bow - fromX) * i) / steps;
    points.push([x, hullHalfBeam(x)]);
  }
  shape.moveTo(fromX, -hullHalfBeam(fromX));
  for (const [x, half] of points) {
    shape.lineTo(x, half);
  }
  for (const [x, half] of points.reverse()) {
    shape.lineTo(x, -half);
  }
  shape.closePath();
  return shape;
}

/** A slab with the outline of the hull, standing from `from` to `to` above the waterline. */
function hullSlab(
  fromX: number,
  from: number,
  to: number,
  top: MeshStandardMaterial,
  side: MeshStandardMaterial,
  name: string,
): Mesh {
  const geometry = new ExtrudeGeometry(hullShape(fromX), { depth: to - from, bevelEnabled: false });
  // Drawn lying down and pushed upwards: stand it up, with what was pushed pointing up.
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, from, 0);
  const mesh = new Mesh(geometry, [top, side]);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** The ship; the group's origin is on her waterline amidships, +x is her bow. */
export function buildShip(): Group {
  const group = new Group();
  group.name = 'ship';
  const hull = paint(COLOURS.hull, 0.55);
  const deck = paint(COLOURS.deck, 0.9);
  const white = paint(COLOURS.white, 0.6);
  const iron = paint(COLOURS.iron, 0.6);

  group.add(hullSlab(SHIP.stern, -SHIP.draft, SHIP.deck, deck, hull, 'hull'));
  group.add(
    hullSlab(SHIP.forecastle.from, SHIP.deck, SHIP.forecastle.top, deck, hull, 'forecastle'),
  );

  const hatch = paint(COLOURS.hatch, 0.8);
  for (const cover of SHIP.hatches) {
    group.add(block(cover, SHIP.deck, cover.top, hatch, 'hatch'));
  }
  group.add(landingMark(SHIP_LANDING.x, SHIP_LANDING.top, SHIP_LANDING.z, SHIP_LANDING.radius));

  group.add(block(SHIP.house, SHIP.deck, SHIP.house.top, white, 'deckhouse'));
  group.add(block(SHIP.bridge, SHIP.house.top, SHIP.bridge.top, white, 'bridge'));
  // The bridge windows: a dark band that stands a finger's width proud of the wall. Lit at night.
  const band = { ...SHIP.bridge };
  const bridgeGlass = new MeshStandardMaterial({
    color: COLOURS.glass,
    roughness: 0.2,
    emissive: LIT_GLASS,
    emissiveIntensity: 0,
  });
  bridgeGlass.name = GLOWS_AT_NIGHT;
  group.add(
    block(
      {
        minX: band.minX - 0.04,
        maxX: band.maxX + 0.04,
        minZ: band.minZ - 0.04,
        maxZ: band.maxZ + 0.04,
      },
      SHIP.bridge.top - 1.5,
      SHIP.bridge.top - 0.6,
      bridgeGlass,
      'bridge-windows',
    ),
  );

  const { funnel, mast, foremast } = SHIP;
  const stack = round(
    funnel.radius,
    funnel.radius * 0.92,
    SHIP.house.top,
    funnel.top - 0.9,
    paint(COLOURS.funnel, 0.6),
    'funnel',
  );
  const stackTop = round(
    funnel.radius * 0.92,
    funnel.radius * 0.9,
    funnel.top - 0.9,
    funnel.top,
    iron,
    'funnel-top',
  );
  for (const piece of [stack, stackTop]) {
    piece.position.x = funnel.x;
    piece.position.z = funnel.z;
    group.add(piece);
  }
  const mainMast = round(mast.radius, mast.radius * 0.7, SHIP.bridge.top, mast.top, white, 'mast');
  mainMast.position.x = mast.x;
  const yard = part(new BoxGeometry(0.12, 0.12, 3.4), white, 'yard');
  yard.position.set(mast.x, mast.top - 1.3, 0);
  const fore = round(
    foremast.radius,
    foremast.radius * 0.7,
    SHIP.forecastle.top,
    foremast.top,
    white,
    'foremast',
  );
  fore.position.x = foremast.x;
  group.add(mainMast, yard, fore);

  // The anchor chain, from the bow down into the water ahead of her.
  const chain = part(new CylinderGeometry(0.07, 0.07, 11, 6), iron, 'anchor-chain');
  chain.position.set(SHIP.bow + 2.2, -0.9, 0);
  chain.rotation.z = (32 * Math.PI) / 180;
  group.add(chain);
  return group;
}

const BUOY_COLOURS: Record<BuoyKind, number> = {
  red: COLOURS.buoyRed,
  green: COLOURS.buoyGreen,
  yellow: COLOURS.buoyYellow,
};

/** A buoy; the group's origin is on its waterline. Red ones carry a can, green ones a cone. */
export function buildBuoy(kind: BuoyKind): Group {
  const group = new Group();
  group.name = `buoy-${kind}`;
  const colour = paint(BUOY_COLOURS[kind], 0.55);
  const { float, tower } = BUOY;
  group.add(round(float.radius * 0.85, float.radius, -float.below, float.top, colour, 'float'));
  group.add(round(tower.bottomRadius, tower.topRadius, float.top, tower.top, colour, 'tower'));
  const markHeight = BUOY.top - tower.top;
  const mark =
    kind === 'red'
      ? part(new CylinderGeometry(0.36, 0.36, markHeight, 16), colour, 'top-mark')
      : kind === 'green'
        ? part(new ConeGeometry(0.42, markHeight, 16), colour, 'top-mark')
        : part(new SphereGeometry(markHeight / 2, 14, 10), colour, 'top-mark');
  mark.position.y = tower.top + markHeight / 2;
  group.add(mark);
  return group;
}

const BEAM_VERTEX = /* glsl */ `
varying float vAlong;
varying float vFacing;
varying float vFogDepth;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vAlong = abs(position.x) / ${LIGHTHOUSE_LIGHT.reach.toFixed(1)};
  // Seen through its middle a beam is brightest; its edges fade out.
  vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz)));
  vFogDepth = -mvPosition.z;
}
`;

const BEAM_FRAGMENT = /* glsl */ `
uniform float uOn;
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
varying float vAlong;
varying float vFacing;
varying float vFogDepth;
void main() {
  float light = pow(1.0 - vAlong, 2.0) * vFacing * uOn * 0.08;
  float haze = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
  gl_FragColor = vec4(vec3(1.0, 0.95, 0.82) * light * haze, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * The light of the lighthouse: its lamp and two beams of light that turn. The group's
 * origin is the foot of the tower; it must not be turned, only moved. `beams` is what
 * turns (about y).
 */
export function buildLighthouseLight(): {
  group: Group;
  beams: Group;
  lamps: Lamps;
  beam: ShaderMaterial;
} {
  const { height, reach, halfAngleDeg } = LIGHTHOUSE_LIGHT;
  const group = new Group();
  group.name = 'lighthouse-light';
  const lamps = new Lamps([lighthouseLamp()], 'lighthouse-lamp');
  group.add(lamps.object);

  const beam = new ShaderMaterial({
    name: 'lighthouse-beam',
    vertexShader: BEAM_VERTEX,
    fragmentShader: BEAM_FRAGMENT,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uOn: { value: 0 } },
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    fog: true,
  });
  const beams = new Group();
  beams.name = 'lighthouse-beams';
  beams.position.y = height;
  const radius = reach * Math.tan((halfAngleDeg * Math.PI) / 180);
  for (const turn of [0, Math.PI]) {
    // A cone with its point at the lamp, lying along +x (or -x).
    const cone = new ConeGeometry(radius, reach, 20, 1, true);
    cone.translate(0, -reach / 2, 0);
    cone.rotateZ(Math.PI / 2);
    cone.rotateY(turn);
    const mesh = new Mesh(cone, beam);
    mesh.name = 'lighthouse-beam';
    mesh.renderOrder = 6;
    beams.add(mesh);
  }
  beams.visible = false;
  group.add(beams);
  return { group, beams, lamps, beam };
}

/** How brightly glass with a lamp behind it glows when all lamps are on. */
const GLASS_GLOW = 0.9;

/**
 * Draws the sea marks of a place, moves the ship and the buoys with the sea, and lights
 * their lamps at night. `dispose` frees the lamps; everything else goes with the place's
 * root (`disposeTree`).
 */
export class SeaMarksView {
  private readonly ship: Group;
  private readonly buoys: Group[];
  private readonly lamps: Lamps[] = [];
  private readonly light: ReturnType<typeof buildLighthouseLight>;
  private readonly glass: MeshStandardMaterial[] = [];

  constructor(
    private readonly marks: SeaMarks,
    private readonly level: number,
    root: Object3D,
  ) {
    const { lighthouse, ship, buoys } = marks.layout;
    const tower = buildLighthouse();
    tower.position.set(lighthouse.x, lighthouse.ground, lighthouse.z);
    faceHeading(tower, lighthouse.headingDeg);
    root.add(tower);
    this.light = buildLighthouseLight();
    this.light.group.position.copy(tower.position);
    this.lamps.push(this.light.lamps);
    root.add(this.light.group);

    this.ship = buildShip();
    this.ship.position.set(ship.x, level, ship.z);
    faceHeading(this.ship, ship.headingDeg);
    const shipLights = new Lamps(shipLamps(), 'ship-lamps');
    this.ship.add(shipLights.object);
    this.lamps.push(shipLights);
    root.add(this.ship);

    this.buoys = buoys.map((buoy, index) => {
      const group = buildBuoy(buoy.kind);
      group.position.set(buoy.x, level, buoy.z);
      const lamp = new Lamps([buoyLamp(buoy.kind, index)], 'buoy-lamp');
      group.add(lamp.object);
      this.lamps.push(lamp);
      root.add(group);
      return group;
    });
    for (const thing of [tower, this.ship]) {
      thing.traverse((object) => {
        const material = (object as Mesh).material as MeshStandardMaterial | undefined;
        if (material?.name === GLOWS_AT_NIGHT && !this.glass.includes(material)) {
          this.glass.push(material);
        }
      });
    }
    this.update(0);
  }

  /**
   * Puts the ship and the buoys where they are at `time` (simulated seconds), turns the
   * beams of the lighthouse, and switches the lamps on as far as `lampsOn` says (0 by
   * day, 1 in the dark).
   */
  update(time: number, lampsOn = 0): void {
    this.moveWithTheSea(time);
    for (const lamps of this.lamps) {
      lamps.update(time, lampsOn);
    }
    for (const glass of this.glass) {
      glass.emissiveIntensity = lampsOn * GLASS_GLOW;
    }
    const { beams, beam } = this.light;
    beams.visible = lampsOn > 0;
    // Turning about y by an angle takes +x towards -z; the beams turn towards +z.
    beams.rotation.y = -lighthouseBeamAngle(time);
    if (beam.uniforms.uOn) {
      beam.uniforms.uOn.value = lampsOn;
    }
  }

  /** Frees the lamps. Call it before the place's root is freed. */
  dispose(): void {
    for (const lamps of this.lamps) {
      lamps.dispose();
    }
    this.lamps.length = 0;
  }

  private moveWithTheSea(time: number): void {
    const pose = this.marks.shipPose(time);
    this.ship.position.y = this.level + pose.heave;
    // Bow up turns +x towards +y; starboard up turns +z towards +y.
    this.ship.rotation.z = pose.pitch;
    this.ship.rotation.x = -pose.roll;

    this.buoys.forEach((group, index) => {
      const buoy = this.marks.buoyPose(index, time);
      group.position.y = buoy.y;
      // It stands square to the surface, which rises towards +x by leanX and +z by leanZ.
      group.rotation.z = Math.atan(buoy.leanX);
      group.rotation.x = -Math.atan(buoy.leanZ);
    });
  }
}
