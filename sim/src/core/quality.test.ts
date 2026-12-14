import { describe, expect, it } from 'vitest';
import { AIR_2S_SPECS } from '../drone/air2s.config';
import { QUALITY_IDS } from './params';
import {
  automaticQuality,
  isSoftwareRenderer,
  needsReload,
  PLACE_DETAIL_MEDIUM,
  QUALITIES,
  QUALITY_BUDGETS,
  QUALITY_LIST,
  qualityInUse,
  qualityLabelText,
} from './quality';
import { SHADOW_MAP_PX } from './sunShadows';

const SWIFTSHADER =
  'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)';
const RTX = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 (0x00002786) Direct3D11 vs_5_0 ps_5_0, D3D11)';

describe('the four qualities', () => {
  it('are listed from low to ultra, each under its own name', () => {
    expect(QUALITY_LIST.map((quality) => quality.id)).toEqual(['low', 'medium', 'high', 'ultra']);
    for (const id of QUALITY_IDS) {
      expect(QUALITIES[id].id).toBe(id);
      expect(QUALITIES[id].name).not.toBe('');
      expect(QUALITIES[id].summary).not.toBe('');
    }
  });

  it('keep Medium the picture it always was: no post-processing, every place as written', () => {
    const { medium } = QUALITIES;

    expect(medium.post).toBeNull();
    expect(medium.detail).toEqual({ land: 1, trees: 1, water: 1 });
    expect(medium.detail).toBe(PLACE_DETAIL_MEDIUM);
    expect(medium.shadowMapPx).toBe(SHADOW_MAP_PX);
    expect(medium.maxPixelRatio).toBe(2);
  });

  it('take a larger photo with every step up, the real camera’s size at the top', () => {
    const widths = QUALITY_LIST.map((quality) => quality.photoWidthPx);
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
    expect(new Set(widths).size).toBe(widths.length);
    expect(QUALITIES.ultra.photoWidthPx).toBe(AIR_2S_SPECS.camera.photoWidthPx);
    for (const width of widths) {
      expect(width % 2).toBe(0);
    }
  });

  it('draw more, and never less, with every step up', () => {
    for (let index = 1; index < QUALITY_LIST.length; index++) {
      const below = QUALITY_LIST[index - 1];
      const above = QUALITY_LIST[index];
      if (!below || !above) {
        throw new Error('a quality is missing');
      }
      expect(above.shadowMapPx).toBeGreaterThanOrEqual(below.shadowMapPx);
      expect(above.detail.land).toBeGreaterThan(below.detail.land);
      expect(above.detail.trees).toBeGreaterThan(below.detail.trees);
      expect(above.detail.water).toBeGreaterThan(below.detail.water);
      expect(above.maxPixelRatio).toBeGreaterThanOrEqual(below.maxPixelRatio);
      expect(above.post?.samples ?? 0).toBeGreaterThanOrEqual(below.post?.samples ?? 0);
      expect(QUALITY_BUDGETS[above.id].triangles).toBeGreaterThan(
        QUALITY_BUDGETS[below.id].triangles,
      );
      expect(QUALITY_BUDGETS[above.id].calls).toBeGreaterThan(QUALITY_BUDGETS[below.id].calls);
    }
  });

  it('post-process High and Ultra: glow, grade and smooth edges', () => {
    expect(QUALITIES.low.post).toBeNull();
    for (const id of ['high', 'ultra'] as const) {
      const post = QUALITIES[id].post;
      expect(post?.bloom).toBeGreaterThan(0);
      expect(post?.grade).toBeGreaterThan(0);
      expect(post?.samples).toBeGreaterThanOrEqual(4);
    }
    expect(QUALITIES.ultra.shadowMapPx).toBe(4096);
  });
});

describe('choosing a quality', () => {
  it('knows a renderer without a graphics card by its name', () => {
    expect(isSoftwareRenderer(SWIFTSHADER)).toBe(true);
    expect(isSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(isSoftwareRenderer('Microsoft Basic Render Driver')).toBe(true);
    expect(isSoftwareRenderer(RTX)).toBe(false);
    expect(isSoftwareRenderer('Apple M2')).toBe(false);
    expect(isSoftwareRenderer(null)).toBe(false);
  });

  it('takes High by itself with a graphics card, and the plain picture without', () => {
    expect(automaticQuality(RTX)).toBe('high');
    expect(automaticQuality(SWIFTSHADER)).toBe('medium');
    expect(automaticQuality(null)).toBe('medium');
  });

  it('puts the address before the choice, and the choice before the machine', () => {
    expect(qualityInUse('low', 'ultra', RTX)).toBe('low');
    expect(qualityInUse(null, 'ultra', SWIFTSHADER)).toBe('ultra');
    expect(qualityInUse(null, 'auto', RTX)).toBe('high');
    expect(qualityInUse(null, 'auto', SWIFTSHADER)).toBe('medium');
  });

  it('loads the place again only when what is drawn of it changes', () => {
    expect(needsReload(QUALITIES.medium, QUALITIES.high)).toBe(true);
    expect(needsReload(QUALITIES.low, QUALITIES.medium)).toBe(true);
    expect(needsReload(QUALITIES.high, QUALITIES.high)).toBe(false);
    expect(needsReload(QUALITIES.high, { ...QUALITIES.high, shadowMapPx: 1024, post: null })).toBe(
      false,
    );
  });

  it('names the quality in the corner, and says when the simulator chose it', () => {
    expect(qualityLabelText(QUALITIES.high, 'high')).toBe('Graphics: High · G to change');
    expect(qualityLabelText(QUALITIES.medium, 'auto')).toBe(
      'Graphics: Medium (auto) · G to change',
    );
  });
});
