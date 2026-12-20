import type { PlaceDetail } from '../core/quality';
import type { Object3D, WebGLRenderer } from 'three';
import type { SceneLight } from '../sky/skyModel';
import type { CollisionWorld, Gap, Vec3 } from './collision';

/** The places to fly. `test` is the plain test field, `hills` the terrain engine's own place. */
export const ENV_IDS = ['test', 'hills', 'mountains', 'city', 'ocean', 'beach'] as const;
export type EnvId = (typeof ENV_IDS)[number];

/**
 * Light and haze of a place on a clear day, with the sun well up. The time of day makes
 * the light of the moment from it (`sim/src/sky/skyModel.ts`).
 */
export interface LightingProfile {
  /** Colour of the sky as [red, green, blue], 0 to 255. The haze fades into it. */
  sky: readonly [number, number, number];
  /** Distance at which the haze starts and where it hides everything, in metres. */
  hazeStart: number;
  hazeEnd: number;
  /** Colour and strength of the sunlight. */
  sunColor: number;
  sunStrength: number;
  /** Light from the sky above and bounced light from the ground below, and their strength. */
  skyLightColor: number;
  groundLightColor: number;
  skyLightStrength: number;
}

/** What an environment is given to build itself with. */
export interface WorldContext {
  /** Everything that is drawn goes in here. The world manager puts it into the scene. */
  root: Object3D;
  /** Seed for everything generated: the same seed gives the same place. */
  seed: number;
  /** Tells the loading screen how far the loading is, 0 to 1. */
  progress(done: number): void;
  /**
   * How much of the place is drawn, by the graphics quality: land, trees and water as
   * multiples of what the place is written for. Left out: exactly that.
   */
  detail?: PlaceDetail;
}

/** What an environment is told every frame. */
export interface FrameState {
  /** Simulated time in seconds. Anything that moves must depend on this, never on real time. */
  simTime: number;
  camera: Vec3;
  aircraft: Vec3;
  /** The light of the moment, for what does its own lighting (the water) and for lamps. */
  light?: SceneLight;
  /** The hour of the clock, 0 to 24: for what follows the clock, such as lit windows. */
  hour?: number;
}

/** Numbers a place reports about itself, for the debug overlay and for tests. */
export type WorldStats = Record<string, number | boolean | string>;

/**
 * A place to fly. It says what is solid (`heightAt`, `raycast`), draws itself into the
 * root it is given, and gives everything back in `dispose`.
 */
export interface Environment extends CollisionWorld {
  readonly id: EnvId;
  /** Name shown to the pilot. */
  readonly name: string;
  /** Builds the place. May take a while; report how far it is with `ctx.progress`. */
  load(ctx: WorldContext): Promise<void>;
  /** Called for every drawn frame, for whatever moves in the place. */
  update(frame: FrameState): void;
  /** Frees every geometry, material and texture the place made. */
  dispose(): void;
  /** Where a flight starts. */
  readonly spawn: { position: Vec3; headingDeg: number };
  readonly lighting: LightingProfile;
  /**
   * The height of the land itself at a spot, without anything that stands on it. The
   * cameras stay above it. Left out by a place whose land is level at height 0.
   */
  landAt?(x: number, z: number): number;
  /**
   * The room that holds the height `y` over a spot: the surface below it and the underside
   * of whatever is above it (`Spans.gapFor` in `collision.ts`). Left out by a place in
   * which nothing can be flown under. Where it is there, it must agree with `heightAt`,
   * which is the same place seen from above.
   */
  spaceAt?(x: number, z: number, y: number, time: number, out: Gap): Gap;
  /**
   * Height of the water's surface over a spot at a moment (simulated seconds), waves
   * included, or null where there is none. Left out by a place without water. Where
   * there is water, `heightAt` gives the bed under it.
   */
  waterAt?(x: number, z: number, time: number): number | null;
  /**
   * The same height as the graphics card works it out for the picture. For tests, which
   * compare it with `waterAt`; it is slow.
   */
  probeWater?(renderer: WebGLRenderer, x: number, z: number, time: number): number | null;
  /**
   * What the place is doing right now. A place that builds itself bit by bit while it is
   * flown in reports `settled: true` once nothing more is on its way.
   */
  stats?(): WorldStats;
}

/** An entry in the list of places: what the pilot is shown before it is built. */
export interface EnvironmentInfo {
  id: EnvId;
  name: string;
  /** One line about the place. */
  summary: string;
  /**
   * Makes the place, or null when it has not been built yet. A place may arrive later:
   * its code is fetched only when it is first flown in, so a visit does not wait for
   * places it never opens.
   */
  create: (() => Environment | Promise<Environment>) | null;
}
