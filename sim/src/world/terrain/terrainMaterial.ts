import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { createRandom } from './noise';

const DEG = Math.PI / 180;

/**
 * How the land is coloured. Each point takes its colour from how high it is and how
 * steep: `low` in the hollows, `mid` in between, `high` on the tops, and `steep` wherever
 * the slope is too steep for anything to grow. Colours are hex numbers, heights metres,
 * slopes degrees from level.
 */
export interface TerrainLook {
  low: number;
  mid: number;
  high: number;
  steep: number;
  /** Below this height the land is `low`; it blends into `mid` over `lowBlend` metres above it. */
  lowBelow: number;
  lowBlend: number;
  /** From this height the land blends into `high`, complete `highBlend` metres further up. */
  highAbove: number;
  highBlend: number;
  /** The slope at which `steep` begins to show, and the slope at which it has taken over. */
  steepFrom: number;
  steepTo: number;
  /** The borders between the colours wander up and down by this much, in metres. */
  borderWander: number;
  /** Light and dark speckle of the ground, 0 (none) to about 0.3. */
  grain: number;
  /**
   * Colour of ground that is covered by growth, such as the floor of a wood, for land
   * with a cover rule (`TerrainShape.cover`). Left out, cover does not show on the land.
   */
  cover?: number;
  /**
   * Wet ground beside water, such as the sand a wave has just left: below the height
   * `below` the ground takes this colour and shines, fading out over `blend` metres above.
   */
  wet?: { color: number; below: number; blend: number };
  /**
   * Bare rock on ground much steeper than `steep` is: the face of a cliff. It begins to
   * show at the slope `from` and has taken over at `to`, in degrees, and is banded
   * lighter and darker by height, as layers of rock are. From the height `above`, ground
   * that is merely `steep` is pale rock as well, not the `steep` colour of low ground.
   */
  cliff?: { color: number; from: number; to: number; above: number };
}

/** Side of the speckle texture in pixels, and the size of ground one copy covers, fine and broad, in metres. */
export const DETAIL_TEXTURE_PX = 128;
const DETAIL_FINE_M = 4;
const DETAIL_BROAD_M = 70;

/**
 * A grey speckle that repeats without a seam. It breaks up the flat colours, close up
 * and from afar, and gives the eye something to judge speed and height by.
 */
export function createDetailTexture(seed: number): DataTexture {
  const size = DETAIL_TEXTURE_PX;
  const random = createRandom(seed ^ 0x51ed270b);
  const values = new Float32Array(size * size);
  // Soft blobs of several sizes, each wrapping round at the edges.
  const layers: [number, number][] = [
    [8, 0.4],
    [16, 0.3],
    [32, 0.2],
    [64, 0.1],
  ];
  for (const [grid, weight] of layers) {
    const points = new Float32Array(grid * grid);
    for (let i = 0; i < points.length; i++) {
      points[i] = random();
    }
    const at = (x: number, y: number): number => points[(y % grid) * grid + (x % grid)] ?? 0;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const gx = (px / size) * grid;
        const gy = (py / size) * grid;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const tx = gx - x0;
        const ty = gy - y0;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
        const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
        values[py * size + px] =
          (values[py * size + px] ?? 0) + (top + (bottom - top) * sy) * weight;
      }
    }
  }

  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < values.length; i++) {
    const grey = Math.round(Math.min(Math.max(values[i] ?? 0, 0), 1) * 255);
    data[i * 4] = grey;
    data[i * 4 + 1] = grey;
    data[i * 4 + 2] = grey;
    data[i * 4 + 3] = 255;
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.name = 'terrain-detail';
  texture.colorSpace = NoColorSpace; // plain numbers, not a colour
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** The values the colouring is steered by, as the graphics card gets them. */
export interface TerrainUniforms {
  uTerrainLow: { value: Color };
  uTerrainMid: { value: Color };
  uTerrainHigh: { value: Color };
  uTerrainSteep: { value: Color };
  /** lowBelow, lowBlend, highAbove, highBlend */
  uTerrainHeights: { value: Vector4 };
  /** Cosine of the slope where `steep` is complete, and of the slope where it begins. */
  uTerrainSteepness: { value: Vector2 };
  /** Repeats per metre of the fine and the broad speckle, and the strength of the speckle. */
  uTerrainDetail: { value: Vector3 };
  uTerrainWander: { value: number };
  uTerrainCover: { value: Color };
  uTerrainDetailMap: { value: DataTexture };
  uTerrainWet: { value: Color };
  /** Height below which the ground is wet, and the metres over which that fades out above it. */
  uTerrainWetHeights: { value: Vector2 };
  uTerrainCliff: { value: Color };
  /** Cosine of the slope where the rock of a cliff is complete and of the slope where it begins, and `above`. */
  uTerrainCliffness: { value: Vector3 };
}

export function terrainUniforms(look: TerrainLook, detail: DataTexture): TerrainUniforms {
  return {
    uTerrainLow: { value: new Color(look.low) },
    uTerrainMid: { value: new Color(look.mid) },
    uTerrainHigh: { value: new Color(look.high) },
    uTerrainSteep: { value: new Color(look.steep) },
    uTerrainHeights: {
      value: new Vector4(look.lowBelow, look.lowBlend, look.highAbove, look.highBlend),
    },
    uTerrainSteepness: {
      value: new Vector2(Math.cos(look.steepTo * DEG), Math.cos(look.steepFrom * DEG)),
    },
    uTerrainDetail: { value: new Vector3(1 / DETAIL_FINE_M, 1 / DETAIL_BROAD_M, look.grain) },
    uTerrainWander: { value: look.borderWander },
    uTerrainCover: { value: new Color(look.cover ?? look.low) },
    uTerrainDetailMap: { value: detail },
    uTerrainWet: { value: new Color(look.wet?.color ?? look.low) },
    uTerrainWetHeights: { value: new Vector2(look.wet?.below ?? 0, look.wet?.blend ?? 1) },
    uTerrainCliff: { value: new Color(look.cliff?.color ?? look.steep) },
    uTerrainCliffness: {
      value: new Vector3(
        Math.cos((look.cliff?.to ?? 90) * DEG),
        Math.cos((look.cliff?.from ?? 89) * DEG),
        look.cliff?.above ?? 0,
      ),
    },
  };
}

const VERTEX_DECLARATIONS = /* glsl */ `
varying vec3 vTerrainPosition;
varying vec3 vTerrainNormal;
#ifdef TERRAIN_COVER
attribute float cover;
varying float vTerrainCover;
#endif
`;

const VERTEX_BODY = /* glsl */ `
vTerrainPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
vTerrainNormal = normal;
#ifdef TERRAIN_COVER
vTerrainCover = cover;
#endif
`;

const FRAGMENT_DECLARATIONS = /* glsl */ `
uniform vec3 uTerrainLow;
uniform vec3 uTerrainMid;
uniform vec3 uTerrainHigh;
uniform vec3 uTerrainSteep;
uniform vec4 uTerrainHeights;
uniform vec2 uTerrainSteepness;
uniform vec3 uTerrainDetail;
uniform float uTerrainWander;
uniform vec3 uTerrainCover;
uniform sampler2D uTerrainDetailMap;
varying vec3 vTerrainPosition;
varying vec3 vTerrainNormal;
#ifdef TERRAIN_COVER
varying float vTerrainCover;
#endif
#ifdef TERRAIN_WET
uniform vec3 uTerrainWet;
uniform vec2 uTerrainWetHeights;
float terrainWetness = 0.0;
#endif
#ifdef TERRAIN_CLIFF
uniform vec3 uTerrainCliff;
uniform vec3 uTerrainCliffness;
#endif
`;

const FRAGMENT_BODY = /* glsl */ `
{
  float fine = texture2D(uTerrainDetailMap, vTerrainPosition.xz * uTerrainDetail.x).r;
  float broad = texture2D(uTerrainDetailMap, vTerrainPosition.xz * uTerrainDetail.y).r;

  // By height: low ground, middle, tops. The borders wander a little.
  float height = vTerrainPosition.y + (broad - 0.5) * 2.0 * uTerrainWander;
  float low = 1.0 - smoothstep(uTerrainHeights.x, uTerrainHeights.x + uTerrainHeights.y, height);
  float high = smoothstep(uTerrainHeights.z, uTerrainHeights.z + uTerrainHeights.w, height);
  vec3 ground = mix(uTerrainMid, uTerrainLow, low);
  ground = mix(ground, uTerrainHigh, high);

  #ifdef TERRAIN_COVER
  // By what grows there, its edge frayed by the speckle.
  ground = mix(ground, uTerrainCover, smoothstep(0.25, 0.6, vTerrainCover + (fine - 0.5) * 0.3));
  #endif

  // By slope: bare where it is too steep.
  float upward = normalize(vTerrainNormal).y + (fine - 0.5) * 0.05;
  float steep = 1.0 - smoothstep(uTerrainSteepness.x, uTerrainSteepness.y, upward);
  float cliff = 0.0;
  #ifdef TERRAIN_CLIFF
  // High up, steep ground is weathered rock, not the sand of a dune's face.
  float rocky = smoothstep(uTerrainCliffness.z, uTerrainCliffness.z + 6.0, height);
  ground = mix(ground, mix(uTerrainSteep, uTerrainCliff * 1.25, rocky), steep);
  // The face of a cliff: bare rock, in bands that follow the height and waver, streaked
  // down its face where the rain runs.
  cliff = 1.0 - smoothstep(uTerrainCliffness.x, uTerrainCliffness.y, upward);
  float band = texture2D(uTerrainDetailMap, vec2(vTerrainPosition.y * 0.05 + broad * 0.45, 0.37)).r;
  float streak = texture2D(uTerrainDetailMap, vec2(dot(vTerrainPosition.xz, vec2(0.017, 0.013)), vTerrainPosition.y * 0.006)).r;
  ground = mix(ground, uTerrainCliff * (0.82 + 0.3 * band + 0.16 * (streak - 0.5)), cliff);
  #else
  ground = mix(ground, uTerrainSteep, steep);
  #endif

  float speckle = (fine + broad) - 1.0;
  ground *= 1.0 + speckle * uTerrainDetail.z;

  #ifdef TERRAIN_WET
  // Wet by the water: darker, and smooth enough to shine. Its upper edge is a little ragged.
  float wetTop = uTerrainWetHeights.x + (fine - 0.5) * 0.12;
  terrainWetness = 1.0 - smoothstep(wetTop, wetTop + uTerrainWetHeights.y, vTerrainPosition.y);
  // Wet rock is the rock, darker; wet sand has a colour of its own.
  vec3 wetGround = mix(uTerrainWet * (1.0 + speckle * uTerrainDetail.z * 0.4), ground * 0.5, cliff);
  ground = mix(ground, wetGround, terrainWetness);
  #endif

  diffuseColor.rgb = ground;
}
`;

/** Roughness of ground that is thoroughly wet; dry ground is 1. */
const WET_ROUGHNESS = 0.42;

const FRAGMENT_WET_SHINE = /* glsl */ `
#ifdef TERRAIN_WET
roughnessFactor = mix(roughnessFactor, ${WET_ROUGHNESS}, terrainWetness);
#endif
`;

function insertAfter(source: string, marker: string, addition: string): string {
  if (!source.includes(marker)) {
    throw new Error(`Terrain material: the renderer's shader has no "${marker}" to build on`);
  }
  return source.replace(marker, `${marker}\n${addition}`);
}

/**
 * The material all land is drawn with: the renderer's standard lit material (light,
 * shadow and haze as everything else), with the colour worked out per pixel from height
 * and slope. Dispose of the material and of `detail` when the land goes.
 */
export function createTerrainMaterial(
  look: TerrainLook,
  detail: DataTexture,
): MeshStandardMaterial & { userData: { uniforms: TerrainUniforms } } {
  const uniforms = terrainUniforms(look, detail);
  const material = new MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.name = 'terrain';
  material.userData = { uniforms };
  if (look.cover !== undefined) {
    material.defines = { ...material.defines, TERRAIN_COVER: '' };
  }
  const wet = look.wet !== undefined;
  if (wet) {
    material.defines = { ...material.defines, TERRAIN_WET: '' };
  }
  const cliff = look.cliff !== undefined;
  if (cliff) {
    material.defines = { ...material.defines, TERRAIN_CLIFF: '' };
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = insertAfter(
      insertAfter(shader.vertexShader, '#include <common>', VERTEX_DECLARATIONS),
      '#include <begin_vertex>',
      VERTEX_BODY,
    );
    shader.fragmentShader = insertAfter(
      insertAfter(shader.fragmentShader, '#include <common>', FRAGMENT_DECLARATIONS),
      '#include <map_fragment>',
      FRAGMENT_BODY,
    );
    if (wet) {
      shader.fragmentShader = insertAfter(
        shader.fragmentShader,
        '#include <roughnessmap_fragment>',
        FRAGMENT_WET_SHINE,
      );
    }
  };
  material.customProgramCacheKey = () =>
    `terrain${look.cover === undefined ? '' : '-with-cover'}${wet ? '-wet' : ''}${cliff ? '-cliff' : ''}`;
  return material as MeshStandardMaterial & { userData: { uniforms: TerrainUniforms } };
}
