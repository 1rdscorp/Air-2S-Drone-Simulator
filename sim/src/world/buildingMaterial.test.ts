import { MeshStandardMaterial, RepeatWrapping, ShaderChunk, SRGBColorSpace } from 'three';
import { describe, expect, it } from 'vitest';
import {
  BAY_M,
  createBuildingMaterial,
  createWindowTexture,
  LIT_WINDOWS,
  setWindowsLit,
  STOREY_M,
  WINDOW_CELL_PX,
  WINDOW_CELLS,
  windowPixels,
  windowsLit,
  type WindowStyle,
} from './buildingMaterial';

const SIDE = WINDOW_CELLS * WINDOW_CELL_PX;
const STYLES: WindowStyle[] = ['glass', 'punched', 'strips'];

/** How much window a pixel is, 0 to 255. Rows count from the bottom. */
const windowAt = (data: Uint8Array, x: number, y: number): number =>
  data[(y * SIDE + x) * 4 + 3] ?? -1;
const colourAt = (data: Uint8Array, x: number, y: number): number[] =>
  Array.from(data.slice((y * SIDE + x) * 4, (y * SIDE + x) * 4 + 3));

type Compile = (
  shader: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string },
  renderer: null,
) => void;
const shader = () => ({
  uniforms: {} as Record<string, unknown>,
  vertexShader: 'A\n#include <common>\nB\n#include <begin_vertex>\nC',
  fragmentShader:
    'D\n#include <common>\nE\n#include <color_fragment>\nF\n#include <roughnessmap_fragment>\nG\n#include <emissivemap_fragment>\nH',
});

describe('the picture of windows', () => {
  it.each(STYLES)('is %s for the whole picture, the same for the same seed', (style) => {
    const data = windowPixels(style, 3);

    expect(data).toHaveLength(SIDE * SIDE * 4);
    expect(windowPixels(style, 3)).toEqual(data);
    expect(windowPixels(style, 4)).not.toEqual(data);
  });

  it('is a different picture for each kind of wall', () => {
    const [glass, punched, strips] = STYLES.map((style) => windowPixels(style, 1));

    expect(glass).not.toEqual(punched);
    expect(punched).not.toEqual(strips);
  });

  it('has one window in the middle of every piece of a wall with single windows', () => {
    const data = windowPixels('punched', 1);
    const half = WINDOW_CELL_PX / 2;

    for (let row = 0; row < WINDOW_CELLS; row++) {
      for (let column = 0; column < WINDOW_CELLS; column++) {
        const x = column * WINDOW_CELL_PX;
        const y = row * WINDOW_CELL_PX;
        expect(windowAt(data, x + half, y + half)).toBe(255);
        // Wall all the way round it.
        expect(windowAt(data, x, y + half)).toBe(0);
        expect(windowAt(data, x + WINDOW_CELL_PX - 1, y + half)).toBe(0);
        expect(windowAt(data, x + half, y)).toBe(0);
        expect(windowAt(data, x + half, y + WINDOW_CELL_PX - 1)).toBe(0);
      }
    }
  });

  it('has bands of windows that run on from one piece of wall to the next', () => {
    const data = windowPixels('strips', 1);
    const half = WINDOW_CELL_PX / 2;

    for (let x = 1; x < SIDE; x += 5) {
      if (x % WINDOW_CELL_PX === 0) {
        continue; // a thin post
      }
      expect(windowAt(data, x, half), `x ${x}`).toBe(255);
      expect(windowAt(data, x, 2), `x ${x}`).toBe(0);
      expect(windowAt(data, x, WINDOW_CELL_PX - 2), `x ${x}`).toBe(0);
    }
  });

  it('is nearly all glass for a glass wall, through which the colour of the building shows', () => {
    const data = windowPixels('glass', 1);
    let glass = 0;
    for (let i = 3; i < data.length; i += 4) {
      glass += (data[i] ?? 0) > 0 ? 1 : 0;
      expect(data[i]).toBeLessThan(255); // tinted: never all window
    }
    expect(glass / (SIDE * SIDE)).toBeGreaterThan(0.9);
    // Thin posts between the panes.
    expect(windowAt(data, 0, WINDOW_CELL_PX / 2)).toBe(0);
  });

  it('makes every window a little different, and draws some blinds', () => {
    const data = windowPixels('punched', 1);
    const half = WINDOW_CELL_PX / 2;
    const middles = new Set<string>();
    let blinds = 0;
    for (let row = 0; row < WINDOW_CELLS; row++) {
      for (let column = 0; column < WINDOW_CELLS; column++) {
        const colour = colourAt(
          data,
          column * WINDOW_CELL_PX + half,
          row * WINDOW_CELL_PX + half + 4,
        );
        middles.add(colour.join());
        blinds += (colour[0] ?? 0) > 150 ? 1 : 0;
      }
    }
    expect(middles.size).toBeGreaterThan(20);
    expect(blinds).toBeGreaterThan(3);
    expect(blinds).toBeLessThan(WINDOW_CELLS * WINDOW_CELLS * 0.5);
  });

  it('writes the colour of the glass under the wall too, so that far away the two do not mix dark', () => {
    const data = windowPixels('punched', 1);

    // A pixel of wall beside a window has the window's colour and no window in it.
    expect(windowAt(data, 2, 16)).toBe(0);
    expect(colourAt(data, 2, 16).reduce((sum, part) => sum + part, 0)).toBeGreaterThan(60);
  });

  it('is a texture that repeats and is smoothed for the distance', () => {
    const texture = createWindowTexture('strips', 1);

    expect(texture.image.width).toBe(SIDE);
    expect(texture.image.height).toBe(SIDE);
    expect(texture.wrapS).toBe(RepeatWrapping);
    expect(texture.wrapT).toBe(RepeatWrapping);
    expect(texture.generateMipmaps).toBe(true);
    expect(texture.colorSpace).toBe(SRGBColorSpace);
    expect(texture.name).toBe('windows-strips');
  });
});

describe('the material of the buildings', () => {
  it('counts a storey and a bay at about the size of a real one', () => {
    expect(STOREY_M).toBeGreaterThan(2.8);
    expect(STOREY_M).toBeLessThan(4);
    expect(BAY_M).toBeGreaterThan(2.5);
    expect(BAY_M).toBeLessThan(4);
  });

  it('adds windows and roofs to the renderer’s shader and keeps everything that was there', () => {
    const windows = createWindowTexture('glass', 1);
    const material = createBuildingMaterial(windows);
    const target = shader();

    (material.onBeforeCompile as unknown as Compile)(target, null);

    expect(target.uniforms.uCityWindows).toEqual({ value: windows });
    expect(material.userData.windows).toBe(windows);
    expect(target.vertexShader).toMatch(/^A\n#include <common>\n[\s\S]*varying vec4 vCityWall/);
    expect(target.vertexShader).toMatch(
      /#include <begin_vertex>\n[\s\S]*instanceMatrix[\s\S]*\nC$/,
    );
    expect(target.vertexShader).toContain(`${STOREY_M.toFixed(2)}`);
    expect(target.vertexShader).toContain(`${BAY_M.toFixed(2)}`);
    expect(target.fragmentShader.startsWith('D\n#include <common>')).toBe(true);
    expect(target.fragmentShader).toMatch(
      /#include <color_fragment>\n[\s\S]*texture2D\(uCityWindows[\s\S]*\nF\n/,
    );
    expect(target.fragmentShader).toMatch(
      /#include <roughnessmap_fragment>\n[\s\S]*roughnessFactor = mix\([\s\S]*\nG\n/,
    );
  });

  it('fails loudly if the renderer’s shader has changed and there is nothing to build on', () => {
    const material = createBuildingMaterial(createWindowTexture('glass', 1));
    const target = { ...shader(), fragmentShader: 'no markers here' };

    expect(() => {
      (material.onBeforeCompile as unknown as Compile)(target, null);
    }).toThrow(/Building material/);
  });

  it('builds on parts that the renderer’s standard material really has', () => {
    const vertex = ShaderChunk.meshphysical_vert;
    const fragment = ShaderChunk.meshphysical_frag;

    for (const marker of ['#include <common>', '#include <begin_vertex>']) {
      expect(vertex).toContain(marker);
    }
    for (const marker of [
      '#include <common>',
      '#include <color_fragment>',
      '#include <roughnessmap_fragment>',
    ]) {
      expect(fragment).toContain(marker);
    }
    // The colour of each building is in place before the windows are laid over it.
    expect(fragment.indexOf('#include <color_fragment>')).toBeLessThan(
      fragment.indexOf('#include <roughnessmap_fragment>'),
    );
  });

  it('is compiled once for all buildings, apart from other standard materials', () => {
    const a = createBuildingMaterial(createWindowTexture('glass', 1));
    const b = createBuildingMaterial(createWindowTexture('strips', 1));

    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
    expect(new MeshStandardMaterial().customProgramCacheKey()).not.toBe(a.customProgramCacheKey());
    expect(a.name).not.toBe(b.name);
  });
});

describe('lit windows', () => {
  it('are dark by day, whatever the hour', () => {
    for (const style of STYLES) {
      for (const hour of [0, 6, 12, 18, 23]) {
        expect(windowsLit(hour, 0, style)).toBe(0);
      }
    }
  });

  it('are many in the evening and few in the small hours', () => {
    for (const style of STYLES) {
      const evening = windowsLit(19, 1, style);
      const small = windowsLit(3, 1, style);
      expect(evening).toBeGreaterThan(0.3);
      expect(small).toBeGreaterThan(0.02);
      expect(small).toBeLessThan(evening / 3);
    }
  });

  it('go out in homes later than in offices', () => {
    expect(windowsLit(22, 1, 'punched')).toBeGreaterThan(windowsLit(22, 1, 'glass') * 2);
    expect(windowsLit(22, 1, 'glass')).toBe(windowsLit(22, 1, 'strips'));
  });

  it('change steadily with the hour, round midnight too, and with the lamps', () => {
    for (const style of STYLES) {
      for (let hour = 0; hour < 24; hour += 0.05) {
        const step = Math.abs(windowsLit(hour + 0.05, 1, style) - windowsLit(hour, 1, style));
        expect(step, `${style} at ${hour.toFixed(2)}`).toBeLessThan(0.02);
      }
      expect(windowsLit(24, 1, style)).toBeCloseTo(windowsLit(0, 1, style), 9);
      expect(windowsLit(-1, 1, style)).toBeCloseTo(windowsLit(23, 1, style), 9);
      expect(windowsLit(20, 0.5, style)).toBeCloseTo(windowsLit(20, 1, style) / 2, 9);
    }
  });

  it('are handed to the shader: share lit, bays lit together, brightness', () => {
    const material = createBuildingMaterial(createWindowTexture('strips', 1), 'strips');
    const target = shader();
    (material.onBeforeCompile as unknown as Compile)(target, null);
    const lit = target.uniforms.uCityLit as { value: { x: number; y: number; z: number } };

    expect(lit.value.x).toBe(0);
    expect(lit.value.y).toBe(LIT_WINDOWS.strips.run);
    expect(lit.value.z).toBe(LIT_WINDOWS.strips.brightness);
    expect(target.fragmentShader).toMatch(
      /#include <emissivemap_fragment>\s*totalEmissiveRadiance \+= cityLamp;\s*H$/,
    );

    setWindowsLit(material, 20, 1);
    expect(lit.value.x).toBe(windowsLit(20, 1, 'strips'));
    setWindowsLit(material, 20, 0);
    expect(lit.value.x).toBe(0);
  });
});
