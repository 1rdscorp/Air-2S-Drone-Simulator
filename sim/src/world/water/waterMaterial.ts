import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  SRGBColorSpace,
  type Texture,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type { LightingProfile } from '../environment';
import { createRandom } from '../terrain/noise';
import { WAVE_HEIGHT_GLSL, WAVE_SLOTS, type WaveUniforms } from './waveShader';
import { MAX_SHAPE_WAVES } from './waves';

/** What a stretch of water looks like. Colours are ordinary screen colours (0xrrggbb). */
export interface WaterLook {
  /** Colour of the water where it is shallow and where it is deep. */
  shallow: number;
  deep: number;
  foam: number;
  /** Depth at which the colour is about two thirds of the way from shallow to deep, in metres. */
  depthFade: number;
  /** Depth at which the bed is about two thirds hidden, in metres. Clear water: a large number. */
  clarity: number;
  /** Foam lies where the water is shallower than this, in metres. 0: no foam. */
  foamDepth: number;
  /**
   * What the water mirrors low down instead of the sky: the land that stands round it.
   * `upToDeg` is how far above the horizon that land reaches. Left out for open water.
   */
  mirror?: { color: number; upToDeg: number };
}

/** Side of the texture that breaks up ripples and foam, in pixels. */
const NOISE_PX = 128;

/**
 * Three sheets of soft grey blobs that repeat without a seam, one each in red, green and
 * blue. They keep ripples and foam from looking ruled with a ruler.
 */
export function createWaterNoise(seed: number): DataTexture {
  const random = createRandom(seed ^ 0x1f83d9ab);
  const data = new Uint8Array(NOISE_PX * NOISE_PX * 4);
  for (let channel = 0; channel < 3; channel++) {
    const grid = 32;
    const points = new Float32Array(grid * grid);
    for (let i = 0; i < points.length; i++) {
      points[i] = random();
    }
    const at = (x: number, y: number): number => points[(y % grid) * grid + (x % grid)] ?? 0;
    for (let py = 0; py < NOISE_PX; py++) {
      for (let px = 0; px < NOISE_PX; px++) {
        const gx = (px / NOISE_PX) * grid;
        const gy = (py / NOISE_PX) * grid;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const tx = gx - x0;
        const ty = gy - y0;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
        const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
        data[(py * NOISE_PX + px) * 4 + channel] = Math.round((top + (bottom - top) * sy) * 255);
      }
    }
  }
  for (let i = 3; i < data.length; i += 4) {
    data[i] = 255;
  }
  const texture = new DataTexture(data, NOISE_PX, NOISE_PX, RGBAFormat);
  texture.name = 'water-noise';
  texture.colorSpace = NoColorSpace; // plain numbers, not a colour
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
${WAVE_HEIGHT_GLSL}
uniform vec2 uCentre;
uniform float uLevel;
uniform float uReachScale;
varying vec3 vWorld;

void main() {
  // The grid travels with the viewer; the waves are looked up where each point is in the world.
  vec2 place = position.xz + uCentre;
  float lift = waveHeightAt(place, length(position.xz), uReachScale);
  vWorld = vec3(place.x, uLevel + lift, place.y);
  vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${WAVE_HEIGHT_GLSL}
uniform vec3 uBody;
uniform sampler2D uDepthMap;
uniform vec4 uDepthArea;
uniform float uOpenDepth;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uFoam;
uniform float uDepthFade;
uniform float uClarity;
uniform float uFoamDepth;
uniform vec3 uSky;
uniform vec3 uZenith;
uniform vec4 uMirror;
uniform vec3 uSunDirection;
uniform vec3 uSunLight;
uniform vec3 uBodyLight;
uniform sampler2D uNoise;
uniform vec4 uDrift;
uniform float uLap;
varying vec3 vWorld;

void main() {
  vec2 place = vWorld.xz;
  // A lake ends at its rim; the sea (radius 0) does not end.
  if (uBody.z > 0.0 && distance(place, uBody.xy) > uBody.z) discard;

  float depth = uOpenDepth;
  if (uDepthArea.w > 0.5) {
    depth = texture2D(uDepthMap, (place - uDepthArea.xy) * uDepthArea.z).r;
  }

  // How much water one pixel covers. A wave much shorter than that cannot be drawn as a
  // wave; it is counted as roughness instead, which widens the sun's glitter.
  float footprint = max(length(dFdx(place)), length(dFdy(place)));
  vec2 slope = vec2(0.0);
  float lost = 0.0;
  float lift = 0.0;
  for (int i = 0; i < ${WAVE_SLOTS}; i++) {
    vec4 wave = uWaves[i];
    float len = uWaveLengths[i];
    float keep = 1.0 - smoothstep(0.15 * len, 0.45 * len, footprint);
    float swing = waveSwing(i, place);
    float steep = wave.z * 6.2831853 / len;
    slope += keep * wave.z * cos(swing) * wave.xy;
    lost += (1.0 - keep) * 0.5 * steep * steep;
    if (i < ${MAX_SHAPE_WAVES}) {
      lift += wave.z * sin(swing);
    }
  }
  // A soft wobble on top, so that the ripples never line up into a visible pattern.
  vec3 grain = texture2D(uNoise, place * 0.043 + uDrift.xy).rgb;
  vec3 fineGrain = texture2D(uNoise, place * 0.83 - uDrift.xy * 5.0).rgb;
  float nearby = 1.0 - smoothstep(0.02, 0.35, footprint);
  slope += (grain.rg - 0.5) * 0.05 + (fineGrain.rg - 0.5) * 0.07 * nearby;

  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 toEye = normalize(cameraPosition - vWorld);
  float facing = max(dot(normal, toEye), 0.0);
  // Water mirrors little seen from above and almost everything seen at a flat angle.
  float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);

  // What is mirrored: the sky, darker towards its top, and low down the land round the water.
  vec3 bounce = reflect(-toEye, normal);
  bounce.y = abs(bounce.y);
  vec3 mirrored = mix(uSky, uZenith, pow(bounce.y, 0.55));
  if (uMirror.w > 0.0) {
    float rim = uMirror.w * (0.8 + 0.4 * grain.b);
    float land = 1.0 - smoothstep(rim * 0.45, rim, bounce.y);
    mirrored = mix(mirrored, uMirror.rgb * uBodyLight, land * 0.85);
  }

  // The sun's glitter: bright where a wave tilts the surface to mirror the sun to the eye.
  vec3 halfway = normalize(uSunDirection + toEye);
  float nh = max(dot(normal, halfway), 0.001);
  float spread = 0.003 + 2.0 * lost;
  float tan2 = (1.0 - nh * nh) / (nh * nh);
  float lobe = exp(-tan2 / spread) / (3.14159 * spread * nh * nh * nh * nh);
  float sunFresnel = 0.02 + 0.98 * pow(1.0 - max(dot(halfway, toEye), 0.0), 5.0);
  vec3 glitter = uSunLight * min(lobe * sunFresnel / (4.0 * max(facing, 0.08)), 16.0);

  // The water itself: its colour by depth, and how much of the bed still shows through.
  float deepShare = 1.0 - exp(-max(depth, 0.0) / uDepthFade);
  vec3 body = mix(uShallow, uDeep, deepShare) * uBodyLight;
  float hidden = 1.0 - exp(-max(depth, 0.0) / uClarity);
  float alpha = mix(0.22, 1.0, hidden);

  vec3 colour = mix(body, mirrored, fresnel) + glitter;
  alpha = clamp(mix(alpha, 1.0, fresnel) + dot(glitter, vec3(0.33)), 0.0, 1.0);

  // Foam where the water is thin over the bed: a broken band that laps at the shore.
  if (uFoamDepth > 0.0) {
    float wet = depth + lift;
    float edge = 1.0 - smoothstep(0.0, uFoamDepth, wet);
    float specks = texture2D(uNoise, place * 0.29 + uDrift.zw).b * 0.6
      + texture2D(uNoise, place * 0.081 - uDrift.zw).g * 0.4;
    float lap = 0.5 + 0.5 * sin(wet / uFoamDepth * 6.0 + uLap + specks * 6.0);
    float foam = edge * smoothstep(0.42, 0.62, specks * 0.6 + edge * 0.45 + lap * 0.25);
    foam *= 1.0 - smoothstep(0.6, 3.0, footprint);
    colour = mix(colour, uFoam * uBodyLight, foam);
    alpha = max(alpha, foam * 0.92);
  }

  gl_FragColor = vec4(colour, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export interface WaterMaterialOptions {
  look: WaterLook;
  lighting: LightingProfile;
  waves: WaveUniforms;
  noise: Texture;
  /** Height of the still water, in metres. */
  level: number;
  /** A lake: its centre and radius. Left out for water without an end. */
  bounds?: { x: number; z: number; radius: number };
  /** Depth of the water over its bed, as a texture over a square. Left out: `openDepth` everywhere. */
  depthMap?: { texture: Texture; x0: number; z0: number; side: number };
  /** Depth where there is no depth map, in metres. */
  openDepth: number;
  /** Unit vector towards the sun. */
  sunDirection: { x: number; y: number; z: number };
  /** Width of a square of the grid divided by its distance from the viewer. */
  cellPerDistance: number;
}

function linear(color: number): Vector3 {
  const c = new Color().setHex(color, SRGBColorSpace);
  return new Vector3(c.r, c.g, c.b);
}

/** How a material's uniforms are reached by the code that moves the water. */
export interface WaterUniforms extends WaveUniforms {
  uCentre: { value: Vector2 };
  uDrift: { value: Vector4 };
  uLap: { value: number };
}

/**
 * The material of the water: sky and land mirrored by angle, the sun's glitter, colour
 * and clearness by depth, foam at the shore, and the haze of the place.
 */
export function createWaterMaterial(options: WaterMaterialOptions): ShaderMaterial {
  const { look, lighting, bounds, depthMap, sunDirection } = options;
  const [red, green, blue] = lighting.sky;
  const sky = new Color().setRGB(red / 255, green / 255, blue / 255, SRGBColorSpace);
  const sun = new Color().setHex(lighting.sunColor, SRGBColorSpace);
  const skyLight = new Color().setHex(lighting.skyLightColor, SRGBColorSpace);
  // Light that falls on a level surface: the sun by its height, and the sky.
  const sunShare = (lighting.sunStrength * Math.max(sunDirection.y, 0)) / Math.PI;
  const skyShare = lighting.skyLightStrength / Math.PI;
  const mirror = look.mirror;

  const material = new ShaderMaterial({
    name: 'water',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    fog: true,
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      ...options.waves,
      uCentre: { value: new Vector2() },
      uLevel: { value: options.level },
      // A wave is drawn in the grid as long as four squares or more fit into its length.
      uReachScale: { value: 1 / (4 * options.cellPerDistance) },
      uBody: { value: new Vector3(bounds?.x ?? 0, bounds?.z ?? 0, bounds?.radius ?? 0) },
      uDepthMap: { value: depthMap?.texture ?? options.noise },
      uDepthArea: {
        value: depthMap
          ? new Vector4(depthMap.x0, depthMap.z0, 1 / depthMap.side, 1)
          : new Vector4(0, 0, 1, 0),
      },
      uOpenDepth: { value: options.openDepth },
      uShallow: { value: linear(look.shallow) },
      uDeep: { value: linear(look.deep) },
      uFoam: { value: linear(look.foam) },
      uDepthFade: { value: look.depthFade },
      uClarity: { value: look.clarity },
      uFoamDepth: { value: look.foamDepth },
      // TODO(step-17): the sky and the time of day decide these.
      uSky: { value: new Vector3(sky.r, sky.g, sky.b) },
      uZenith: { value: new Vector3(sky.r * 0.5, sky.g * 0.66, sky.b * 0.92) },
      uMirror: {
        value: mirror
          ? new Vector4(
              ...linear(mirror.color).toArray(),
              Math.sin((mirror.upToDeg * Math.PI) / 180),
            )
          : new Vector4(0, 0, 0, 0),
      },
      uSunDirection: { value: new Vector3(sunDirection.x, sunDirection.y, sunDirection.z) },
      uSunLight: {
        value: new Vector3(sun.r, sun.g, sun.b).multiplyScalar(lighting.sunStrength),
      },
      uBodyLight: {
        value: new Vector3(
          sun.r * sunShare + skyLight.r * skyShare,
          sun.g * sunShare + skyLight.g * skyShare,
          sun.b * sunShare + skyLight.b * skyShare,
        ),
      },
      uNoise: { value: options.noise },
      uDrift: { value: new Vector4() },
      uLap: { value: 0 },
    },
  });
  return material;
}
