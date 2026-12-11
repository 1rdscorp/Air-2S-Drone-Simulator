import { Fog, HemisphereLight, Scene } from 'three';
import { SkyDome } from '../sky/skyDome';
import type { SceneLight } from '../sky/skyModel';
import { shownColour } from '../sky/toneMap';
import { type ShadowAim, SunShadows } from './sunShadows';

/** What every place is drawn into: the scene with its sky, haze and lights. */
export interface BaseScene {
  scene: Scene;
  /** The sun and its shadows. Keep them on what is in view with `aimSun`. */
  sun: SunShadows;
  /** Light from the sky above and, weaker, from the ground below. */
  skyLight: HemisphereLight;
  /** The sky that is drawn behind everything. */
  sky: SkyDome;
}

/**
 * The empty stage: sky, haze and the lights. The ground and everything on it belong to
 * the environment that is loaded into it (see `sim/src/world/`). What the light is like
 * is decided by the time of day and the place (`applyLight`).
 * Units are metres, Y is up, north is -Z.
 *
 * @param shadowMapPx width of the shadow maps in pixels; tests use small ones
 */
export function createBaseScene(shadowMapPx?: number): BaseScene {
  const scene = new Scene();
  scene.fog = new Fog(0xffffff, 300, 1800);

  const sky = new SkyDome();
  scene.add(sky.mesh);

  const skyLight = new HemisphereLight(0xffffff, 0x444444, 1);
  skyLight.name = 'sky-light';
  scene.add(skyLight);

  const sun = new SunShadows(scene, shadowMapPx);

  return { scene, sun, skyLight, sky };
}

/** Gives the stage the light of a moment: the sky, the haze, the sun and the light from the sky. */
export function applyLight(base: BaseScene, light: SceneLight): void {
  base.sky.setLight(light);

  // Far things fade into the sky at the horizon.
  const fog = base.scene.fog as Fog;
  fog.color.setRGB(...light.horizon);
  fog.near = light.hazeStart;
  fog.far = light.hazeEnd;

  // The sun's lights and shadow maps serve the moon once the sun is down.
  base.sun.setLight(light.lightColor, light.lightStrength);
  base.skyLight.color.setRGB(...light.skyLightColor);
  base.skyLight.groundColor.setRGB(...light.groundLightColor);
  base.skyLight.intensity = light.skyLightStrength;
}

/**
 * Gives the haze its colour for a picture drawn at this exposure. On a clear day that is
 * the colour of the horizon as it is; in fog and under an overcast sky it is that colour
 * as the sky shows it, so that land in the haze cannot be told from the sky behind it.
 * @param beforeToneMapping true for a picture drawn for post-processing
 */
export function applyHaze(
  base: BaseScene,
  light: SceneLight,
  exposure: number,
  beforeToneMapping = false,
): void {
  const fog = base.scene.fog as Fog;
  const [r, g, b] = light.horizon;
  // With post-processing the haze is mixed in before the brightness is brought into
  // what a screen can show, as the sky is: there the colour of the horizon is right as
  // it is, in any weather.
  const share = beforeToneMapping ? 0 : light.hazeAsSky;
  if (share <= 0) {
    fog.color.setRGB(r, g, b);
    return;
  }
  const shown = shownColour(light.horizon, exposure);
  fog.color.setRGB(
    r + (shown[0] - r) * share,
    g + (shown[1] - g) * share,
    b + (shown[2] - b) * share,
  );
}

/** Aims the sun's shadows for the picture that is drawn next. */
export function aimSun(base: BaseScene, aim: ShadowAim): void {
  base.sun.aim(aim);
}
