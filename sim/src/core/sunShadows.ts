import { DirectionalLight, type Object3D, type Scene, ShaderChunk } from 'three';
import type { Rgb } from '../sky/skyModel';
import type { Vec3 } from '../world/collision';

/**
 * The sun as the renderer sees it, with shadows over the whole view.
 *
 * One shadow map cannot be both sharp and wide, so there are several, each for a
 * different area: a small one that follows the aircraft's own shadow, and wider and
 * wider ones round what the camera looks at ("cascades"). To the renderer each is a
 * directional light of its own. A small change to the renderer's shader text
 * (`installSunCascades`) makes it treat them all as one sun: the light is counted once,
 * and for every spot the shadow comes from the first, sharpest map that holds it.
 *
 * So: every directional light in the scene is this sun. Do not add another one.
 */

export interface Cascade {
  /** Half the width of the square of ground the map covers, in metres. */
  half: number;
  /** What the square is centred on: the spot where the aircraft's shadow falls, or what is in view. */
  follows: 'aircraft' | 'view';
  /**
   * The map is drawn again at most every so many pictures, and then only if there is a
   * reason: the view or the sun has moved. In between it is used as it is.
   */
  every: number;
  /** Without a reason it is still drawn again after this many pictures, for land and trees that have arrived since. */
  atLatest?: number;
  /** Only what is marked as big (`castsFarShadow`) is drawn into the map. */
  bigOnly?: boolean;
}

/**
 * The layer of the things that are drawn into the widest shadow map: land, buildings,
 * towers. A pixel of that map is metres wide, so a tree or an umbrella would be lost in
 * it anyway, and drawing thousands of them into it costs a great deal.
 */
export const FAR_SHADOW_LAYER = 1;

/** Marks something big enough to shade land kilometres away. It must cast shadows as well. */
export function castsFarShadow(object: Object3D): void {
  object.layers.enable(FAR_SHADOW_LAYER);
}

/**
 * The shadow maps, sharpest first. With maps of 2048 pixels a pixel of them is 8 mm,
 * 9 cm, 62 cm and 3.5 m wide: the aircraft's own shadow, trees and railings, buildings,
 * and mountains. The two widest hold a great deal of land and are costly to draw, so
 * they are drawn again only when needed, and never both for the same picture.
 * The graphics quality chooses the size of the maps (`setMapSize`).
 */
export const CASCADES: readonly Cascade[] = [
  { half: 8, follows: 'aircraft', every: 1 },
  { half: 90, follows: 'view', every: 1 },
  { half: 640, follows: 'view', every: 6, atLatest: 90 },
  { half: 3600, follows: 'view', every: 12, atLatest: 360, bigOnly: true },
];

/** A wide map stays where it is until the view has moved this share of its half width. */
const SLACK_SHARE = 0.12;
/**
 * While the flight stands still, a near map that still fits is drawn again after this
 * many pictures all the same: land and trees may have arrived since.
 */
export const STILL_AT_LATEST = 30;
/** ... or the sun by this much (one minus the cosine of a twentieth of a degree). */
const SUN_MOVED = 4e-7;

/** Width and height of every shadow map, in pixels. */
export const SHADOW_MAP_PX = 2048;

/** The aircraft's shadow is followed along the sunbeam for at most this far, in metres. */
export const LONGEST_BEAM_M = 600;
/** A wide map is centred this far ahead of the camera at the most, as a share of its half width. */
const LEAD_SHARE = 0.7;
/**
 * The sunlight never comes in flatter than this (the sine of its height, 0.7 degrees):
 * flatter than that, a shadow has no end and a shadow map nothing to hold on to.
 */
const LOWEST_SUN = 0.012;

/** The direction the sunlight is taken to come from: the sun's, but never flatter than `LOWEST_SUN`. */
export function sunlightDirection(sun: Vec3): Vec3 {
  if (sun.y >= LOWEST_SUN) {
    return sun;
  }
  const level = Math.hypot(sun.x, sun.z);
  const scale = level > 1e-9 ? Math.sqrt(1 - LOWEST_SUN * LOWEST_SUN) / level : 0;
  return scale === 0 ? { x: 0, y: 1, z: 0 } : { x: sun.x * scale, y: LOWEST_SUN, z: sun.z * scale };
}

/** Where a shadow map's camera stands and what it sees. */
export interface CascadeBox {
  /** Where the light stands, and the middle of the square it looks at. */
  position: Vec3;
  target: Vec3;
  half: number;
  /** From the light: where the map starts and where it ends, in metres. */
  near: number;
  far: number;
}

/** What the shadow maps are aimed by. */
export interface ShadowAim {
  /** Unit vector the sunlight comes from (see `sunlightDirection`). */
  sunDirection: Vec3;
  aircraft: Vec3;
  /** Height of the surface below the aircraft. */
  ground: number;
  camera: Vec3;
  /** Unit vector the camera looks along. */
  view: Vec3;
  /**
   * The simulated time the picture shows, in seconds. While it stays the same, nothing
   * in the world has moved: a paused flight, or a list that is open.
   */
  moment: number;
}

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** The two directions across a sunbeam, as the shadow camera has them: to its right, and up. */
function across(sun: Vec3): [Vec3, Vec3] {
  // The camera looks down the beam with the world's "up" as its own; straight overhead, north is up.
  const up = Math.abs(sun.y) > 0.9999 ? { x: 0, y: 0, z: -1 } : { x: 0, y: 1, z: 0 };
  let right = {
    x: up.y * sun.z - up.z * sun.y,
    y: up.z * sun.x - up.x * sun.z,
    z: up.x * sun.y - up.y * sun.x,
  };
  const length = Math.hypot(right.x, right.y, right.z);
  right = { x: right.x / length, y: right.y / length, z: right.z / length };
  return [
    right,
    {
      x: sun.y * right.z - sun.z * right.y,
      y: sun.z * right.x - sun.x * right.z,
      z: sun.x * right.y - sun.y * right.x,
    },
  ];
}

/**
 * The spot the aircraft's own shadow is looked for: where the sunbeam through the
 * aircraft meets the surface below it. That is not straight below a high aircraft but
 * further along the beam. With a low sun the beam is followed for `LONGEST_BEAM_M`.
 */
export function aircraftShadowSpot(aim: ShadowAim): Vec3 {
  const { aircraft, sunDirection: sun } = aim;
  const height = Math.max(aircraft.y - aim.ground, 0);
  const beam = Math.min(height / Math.max(sun.y, LOWEST_SUN), LONGEST_BEAM_M);
  return {
    x: aircraft.x - sun.x * beam,
    y: aircraft.y - sun.y * beam,
    z: aircraft.z - sun.z * beam,
  };
}

/**
 * The spot on the ground a wide map is centred on: where the camera looks, or, when
 * that is far off or it looks at the sky, a little ahead of it.
 */
export function viewFocus(aim: ShadowAim, half: number): Vec3 {
  const { camera, view, ground } = aim;
  const lead = half * LEAD_SHARE;
  const down = camera.y - ground;
  // How far along the line of sight the ground is; never, when the camera looks up or level.
  const toGround = view.y < -1e-6 && down > 0 ? down / -view.y : Infinity;
  const along = Math.min(toGround, lead);
  return { x: camera.x + view.x * along, y: ground, z: camera.z + view.z * along };
}

/**
 * Where the camera of a shadow map stands. The middle of its square moves in whole
 * pixels of the map, so shadows do not crawl while the camera moves.
 */
export function cascadeBox(cascade: Cascade, aim: ShadowAim, mapPx = SHADOW_MAP_PX): CascadeBox {
  const sun = aim.sunDirection;
  const focus =
    cascade.follows === 'aircraft' ? aircraftShadowSpot(aim) : viewFocus(aim, cascade.half);
  const [right, up] = across(sun);
  const pixel = (cascade.half * 2) / mapPx;
  const a = Math.round(dot(focus, right) / pixel) * pixel;
  const b = Math.round(dot(focus, up) / pixel) * pixel;
  const c = dot(focus, sun);
  const target = {
    x: right.x * a + up.x * b + sun.x * c,
    y: right.y * a + up.y * b + sun.y * c,
    z: right.z * a + up.z * b + sun.z * c,
  };
  // Towards the sun: far enough for whatever may stand in the light, a tower or a
  // mountain. Away from it: down to the ground below the square, a valley included.
  const towardsSun =
    cascade.follows === 'aircraft'
      ? LONGEST_BEAM_M + 100
      : Math.min(Math.max(1200, cascade.half * 4), 9000);
  const beyond = cascade.follows === 'aircraft' ? 200 : cascade.half * 2 + 400;
  return {
    position: {
      x: target.x + sun.x * towardsSun,
      y: target.y + sun.y * towardsSun,
      z: target.z + sun.z * towardsSun,
    },
    target,
    half: cascade.half,
    near: 1,
    far: towardsSun + beyond,
  };
}

const BLOCK_START = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
const BLOCK_LOOP_END = '#pragma unroll_loop_end';
const BLOCK_END = '#endif';

/** What the renderer does with the directional lights once they are one sun. */
const SUN_BLOCK = /* glsl */ `#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )

	// Sun cascades (sim/src/core/sunShadows.ts): every directional light is the same sun.
	// Each has a shadow map of a different area; the first one that holds this spot is asked.
	float sunShade = 1.0;

	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0

	if ( receiveShadow ) {

		bool sunFound = false;
		vec3 sunCoord;
		DirectionalLightShadow directionalLightShadow;

		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {

			sunCoord = vDirectionalShadowCoord[ i ].xyz / vDirectionalShadowCoord[ i ].w;

			if ( ! sunFound && sunCoord.x > 0.01 && sunCoord.x < 0.99 && sunCoord.y > 0.01 && sunCoord.y < 0.99 && sunCoord.z > 0.0 && sunCoord.z < 1.0 ) {

				directionalLightShadow = directionalLightShadows[ i ];
				sunShade = getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] );
				sunFound = true;

				#if ( UNROLLED_LOOP_INDEX == NUM_DIR_LIGHT_SHADOWS - 1 )

				// The widest map fades out towards its edge instead of ending in a line.
				sunShade = mix( sunShade, 1.0, smoothstep( 0.8, 0.98, 2.0 * max( abs( sunCoord.x - 0.5 ), abs( sunCoord.y - 0.5 ) ) ) );

				#endif

			}

		}
		#pragma unroll_loop_end

	}

	#endif

	DirectionalLight directionalLight = directionalLights[ 0 ];
	getDirectionalLightInfo( directionalLight, directLight );
	directLight.color *= sunShade;
	RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );

#endif`;

/**
 * The renderer's shader text for lights, with its part for directional lights replaced
 * by the one sun. Throws if that part is not where it is expected, for example after an
 * update of Three.js.
 */
export function withSunCascades(chunk: string): string {
  if (chunk.includes('float sunShade')) {
    return chunk; // done before
  }
  const start = chunk.indexOf(BLOCK_START);
  const loopEnd = start < 0 ? -1 : chunk.indexOf(BLOCK_LOOP_END, start);
  const end = loopEnd < 0 ? -1 : chunk.indexOf(BLOCK_END, loopEnd);
  const part = end < 0 ? '' : chunk.slice(start, end);
  if (
    !part.includes('getDirectionalLightInfo( directionalLight, directLight )') ||
    !part.includes('getShadow( directionalShadowMap[ i ]') ||
    !part.includes('RE_Direct( directLight')
  ) {
    throw new Error(
      "Sun shadows: the renderer's shader for directional lights is not what this was written for",
    );
  }
  return chunk.slice(0, start) + SUN_BLOCK + chunk.slice(end + BLOCK_END.length);
}

/** Makes the renderer treat all directional lights as one sun. Call once, before anything is drawn. */
export function installSunCascades(): void {
  ShaderChunk.lights_fragment_begin = withSunCascades(ShaderChunk.lights_fragment_begin);
}

/** The sun's lights, one for every shadow map, and the aiming of the maps. */
export class SunShadows {
  readonly lights: DirectionalLight[] = [];
  private picture = 0;
  private everything = true;
  private noTurns = false;
  private strength = 1;
  /** For every map: what it was last drawn for, and how many pictures ago. */
  private readonly drawn: ({ target: Vec3; sun: Vec3; moment: number; age: number } | null)[] =
    CASCADES.map(() => null);

  constructor(scene: Scene, mapPx = SHADOW_MAP_PX) {
    installSunCascades();
    CASCADES.forEach((cascade, index) => {
      const light = new DirectionalLight(0xffffff, 1);
      light.name = `sun-${index}`;
      light.castShadow = true;
      const { shadow } = light;
      shadow.mapSize.set(mapPx, mapPx);
      shadow.camera.left = -cascade.half;
      shadow.camera.right = cascade.half;
      shadow.camera.top = cascade.half;
      shadow.camera.bottom = -cascade.half;
      // A lit surface is moved a pixel of the map off itself before it is looked up, so
      // that it does not shade itself in stripes.
      shadow.normalBias = ((cascade.half * 2) / mapPx) * 1.5;
      shadow.bias = -0.00002;
      if (cascade.bigOnly) {
        // The renderer draws into a shadow map what is on the layers of the map's camera.
        shadow.camera.layers.set(FAR_SHADOW_LAYER);
      }
      // Drawn when `aim` says so, not by itself.
      shadow.autoUpdate = false;
      shadow.needsUpdate = false;
      scene.add(light, light.target);
      this.lights.push(light);
    });
  }

  /** Width and height of every shadow map in pixels: the graphics quality chooses it. */
  get mapSize(): number {
    return this.lights[0]?.shadow.mapSize.x ?? SHADOW_MAP_PX;
  }

  /** Gives every shadow map another size. The old maps are freed; all are drawn anew. */
  setMapSize(mapPx: number): void {
    if (mapPx === this.mapSize) {
      return;
    }
    CASCADES.forEach((cascade, index) => {
      const shadow = this.lights[index]?.shadow;
      if (!shadow) {
        return;
      }
      shadow.mapSize.set(mapPx, mapPx);
      shadow.normalBias = ((cascade.half * 2) / mapPx) * 1.5;
      // The renderer makes a new map of the new size when it next draws one.
      shadow.map?.dispose();
      shadow.map = null;
    });
    this.refreshAll();
  }

  /** The colour and strength of the sunlight. */
  setLight(color: Rgb, strength: number): void {
    this.strength = strength;
    for (const light of this.lights) {
      light.color.setRGB(color[0], color[1], color[2]);
      light.intensity = strength;
    }
  }

  /** Has every map drawn again with the next picture, whether it needs it or not. */
  refreshAll(): void {
    this.everything = true;
  }

  /**
   * Has every map that needs it drawn with the next picture, without waiting for its
   * turn. For a picture that follows a jump in time or place, when the turns of the
   * pictures before mean nothing.
   */
  refreshDue(): void {
    this.noTurns = true;
  }

  /**
   * Aims the maps for the picture that is drawn next. With the sun down nothing is
   * drawn into them: there is no sunlight to be shaded from.
   */
  aim(aim: ShadowAim): void {
    const up = this.strength > 0;
    this.picture++;
    CASCADES.forEach((cascade, index) => {
      const light = this.lights[index];
      if (!light) {
        return;
      }
      if (!up) {
        return;
      }
      const box = cascadeBox(cascade, aim, light.shadow.mapSize.x);
      const last = this.drawn[index] ?? null;
      if (last) {
        last.age++;
      }
      if (!this.everything && last) {
        const sunMoved = 1 - dot(aim.sunDirection, last.sun) > SUN_MOVED;
        if (cascade.every > 1) {
          // The widest maps take turns, so that two are never drawn for the same picture.
          const turn = this.noTurns || (this.picture + index * 3) % cascade.every === 0;
          const moved =
            Math.hypot(
              box.target.x - last.target.x,
              box.target.y - last.target.y,
              box.target.z - last.target.z,
            ) >
            cascade.half * SLACK_SHARE;
          const old = last.age >= (cascade.atLatest ?? cascade.every);
          if (!turn || !(moved || sunMoved || old)) {
            return;
          }
        } else {
          // A near map is drawn for every picture of a flight. While the flight stands
          // still and the map is where it was, it still shows what it should.
          const still =
            aim.moment === last.moment &&
            box.target.x === last.target.x &&
            box.target.y === last.target.y &&
            box.target.z === last.target.z &&
            aim.sunDirection.x === last.sun.x &&
            aim.sunDirection.y === last.sun.y &&
            aim.sunDirection.z === last.sun.z;
          if (still && last.age < STILL_AT_LATEST) {
            return;
          }
        }
      }
      this.drawn[index] = {
        target: box.target,
        sun: aim.sunDirection,
        moment: aim.moment,
        age: 0,
      };
      // A map is only moved when it is drawn again: until then it shows where it was.
      light.position.set(box.position.x, box.position.y, box.position.z);
      light.target.position.set(box.target.x, box.target.y, box.target.z);
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
      const camera = light.shadow.camera;
      if (camera.near !== box.near || camera.far !== box.far) {
        camera.near = box.near;
        camera.far = box.far;
        camera.updateProjectionMatrix();
      }
      light.shadow.needsUpdate = true;
    });
    if (up) {
      this.everything = false;
      this.noTurns = false;
    }
  }
}
