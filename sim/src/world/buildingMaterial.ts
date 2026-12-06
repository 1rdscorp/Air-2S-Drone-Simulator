import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
} from 'three';
import { createRandom } from './terrain/noise';

/**
 * The walls of the city's buildings. Every building is a box in one colour; its windows
 * come from a small picture of windows that is made here from numbers and repeated over
 * the walls: one window to every bay along a wall and every storey up it.
 */

/** A wall has one window to every so many metres along it, and a storey is this high. */
export const BAY_M = 3.1;
export const STOREY_M = 3.4;

/** The picture holds this many windows each way, each this many pixels square. */
export const WINDOW_CELLS = 8;
export const WINDOW_CELL_PX = 32;

/** What kind of wall: all glass, single windows in a solid wall, or bands of windows. */
export type WindowStyle = 'glass' | 'punched' | 'strips';

/** Glass by day: it mirrors the sky, some panes more and some less. */
const GLASS_RGB = [96, 128, 158] as const;
const DARK_GLASS_RGB = [44, 58, 74] as const;
const BLIND_RGB = [204, 197, 181] as const;

/**
 * The picture of windows as plain numbers: red, green, blue and "how much window" for
 * every pixel, row by row from the bottom. Where the last number is 0 the wall keeps its
 * own colour. Every window is a little different, the same for the same seed.
 */
export function windowPixels(style: WindowStyle, seed: number): Uint8Array {
  const random = createRandom(seed ^ 0x77a1c3 ^ (style.length * 0x9e3779b1));
  const side = WINDOW_CELLS * WINDOW_CELL_PX;
  const data = new Uint8Array(side * side * 4);
  for (let row = 0; row < WINDOW_CELLS; row++) {
    for (let column = 0; column < WINDOW_CELLS; column++) {
      const light = 0.72 + random() * 0.56;
      const blind = random() < 0.2;
      for (let y = 0; y < WINDOW_CELL_PX; y++) {
        for (let x = 0; x < WINDOW_CELL_PX; x++) {
          let rgb: readonly number[] = DARK_GLASS_RGB;
          let shade = light;
          let window: number;
          if (style === 'glass') {
            // Glass from edge to edge: thin posts between the panes, a darker band at each floor.
            const post = x < 1 || x >= WINDOW_CELL_PX - 1;
            const floor = y < 7;
            rgb = GLASS_RGB;
            shade = floor ? 0.5 : light;
            window = post ? 0 : floor ? 0.8 : 0.62;
          } else if (style === 'punched') {
            // One window in the middle of its piece of wall, some with the blinds down.
            const inside = x >= 9 && x < 23 && y >= 8 && y < 26;
            rgb = blind && y >= 14 ? BLIND_RGB : DARK_GLASS_RGB;
            shade = blind && y >= 14 ? 1 : light;
            window = inside ? 1 : 0;
          } else {
            // A band of windows from one end of the wall to the other.
            const inside = y >= 10 && y < 25;
            const post = x < 1;
            window = inside && !post ? 1 : 0;
          }
          // The colour is written everywhere, wall included: far away the picture is
          // averaged, and the wall's share must not darken the glass.
          const at = ((row * WINDOW_CELL_PX + y) * side + column * WINDOW_CELL_PX + x) * 4;
          data[at] = Math.min(255, Math.round((rgb[0] ?? 0) * shade));
          data[at + 1] = Math.min(255, Math.round((rgb[1] ?? 0) * shade));
          data[at + 2] = Math.min(255, Math.round((rgb[2] ?? 0) * shade));
          data[at + 3] = Math.round(window * 255);
        }
      }
    }
  }
  return data;
}

/** The picture of windows as a texture that repeats. Free it when the city goes. */
export function createWindowTexture(style: WindowStyle, seed: number): DataTexture {
  const side = WINDOW_CELLS * WINDOW_CELL_PX;
  const texture = new DataTexture(windowPixels(style, seed), side, side, RGBAFormat);
  texture.name = `windows-${style}`;
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4; // walls are mostly seen at a slant
  texture.needsUpdate = true;
  return texture;
}

const VERTEX_DECLARATIONS = /* glsl */ `
varying vec4 vCityWall;
varying vec2 vCityRoof;
`;

/**
 * Every building is the same box, one metre each way, stretched to its size. From that
 * size each wall knows how many bays and storeys it has, so windows are never cut off at
 * a corner or at the roof.
 */
const VERTEX_BODY = /* glsl */ `
{
  vec3 citySize = vec3(instanceMatrix[0][0], instanceMatrix[1][1], instanceMatrix[2][2]);
  if (abs(normal.y) > 0.5) {
    // The roof: metres from its middle, and half its size.
    vCityWall = vec4(position.x * citySize.x, position.z * citySize.z, 0.0, 0.0);
    vCityRoof = citySize.xz * 0.5;
  } else {
    bool sideways = abs(normal.x) > 0.5;
    float along = sideways ? position.z : position.x;
    float width = sideways ? citySize.z : citySize.x;
    float bays = max(1.0, floor(width / ${BAY_M.toFixed(2)} + 0.5));
    float storeys = max(1.0, floor(citySize.y / ${STOREY_M.toFixed(2)} + 0.5));
    // A different stretch of the picture for every building.
    vec2 shift = floor(fract(vec2(instanceMatrix[3][0], instanceMatrix[3][2]) * vec2(0.137, 0.251)) * ${WINDOW_CELLS.toFixed(1)});
    vCityWall = vec4((along + 0.5) * bays + shift.x, position.y * storeys + shift.y, position.y * citySize.y, 1.0);
    vCityRoof = vec2(0.0);
  }
}
`;

const FRAGMENT_DECLARATIONS = /* glsl */ `
uniform sampler2D uCityWindows;
varying vec4 vCityWall;
varying vec2 vCityRoof;
float cityGlass = 0.0;
`;

const FRAGMENT_BODY = /* glsl */ `
if (vCityWall.w > 0.5) {
  vec4 pane = texture2D(uCityWindows, vCityWall.xy / ${WINDOW_CELLS.toFixed(1)});
  diffuseColor.rgb = mix(diffuseColor.rgb, pane.rgb, pane.a);
  cityGlass = smoothstep(0.1, 0.5, pane.a);
  // Darker towards the street, where less of the sky is seen.
  diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.0, 11.0, vCityWall.z));
} else {
  // A level roof: grey, with a lighter kerb round its edge.
  vec2 fromEdge = vCityRoof - abs(vCityWall.xy);
  float kerb = 1.0 - smoothstep(0.3, 0.55, min(fromEdge.x, fromEdge.y));
  vec3 roof = mix(diffuseColor.rgb, vec3(0.2, 0.21, 0.22), 0.7);
  diffuseColor.rgb = mix(roof, roof * 1.5 + 0.03, kerb);
}
`;

/** Roughness of glass; walls and roofs are 0.9. */
const GLASS_ROUGHNESS = 0.3;

const FRAGMENT_SHINE = /* glsl */ `
roughnessFactor = mix(roughnessFactor, ${GLASS_ROUGHNESS}, cityGlass);
`;

function insertAfter(source: string, marker: string, addition: string): string {
  if (!source.includes(marker)) {
    throw new Error(`Building material: the renderer's shader has no "${marker}" to build on`);
  }
  return source.replace(marker, `${marker}\n${addition}`);
}

/**
 * The material for buildings that are drawn as stretched boxes (an `InstancedMesh` of
 * `createBuildingBox`): the renderer's standard lit material, each building in its own
 * colour, with windows from `windows` on the walls and a grey roof.
 * TODO(step-18): windows that are lit at night.
 */
export function createBuildingMaterial(windows: DataTexture): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  material.name = `buildings-${windows.name}`;
  // Kept for whoever frees the material, and for the tests.
  material.userData = { windows };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCityWindows = { value: windows };
    shader.vertexShader = insertAfter(
      insertAfter(shader.vertexShader, '#include <common>', VERTEX_DECLARATIONS),
      '#include <begin_vertex>',
      VERTEX_BODY,
    );
    shader.fragmentShader = insertAfter(
      insertAfter(
        insertAfter(shader.fragmentShader, '#include <common>', FRAGMENT_DECLARATIONS),
        '#include <color_fragment>',
        FRAGMENT_BODY,
      ),
      '#include <roughnessmap_fragment>',
      FRAGMENT_SHINE,
    );
  };
  material.customProgramCacheKey = () => 'city-buildings';
  return material;
}
