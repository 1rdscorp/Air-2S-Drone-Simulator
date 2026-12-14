import { AIR_2S_SPECS } from '../drone/air2s.config';
import { QUALITY_IDS, type QualityId } from './params';

/**
 * The four graphics qualities, as plain numbers. Medium is the picture as it was before
 * there was a choice: nothing of it may change, because every reference picture of the
 * browser tests is a Medium picture. Low draws less; High and Ultra draw more, and go
 * through post-processing (`postProcess.ts`): glow round bright lights, a light colour
 * grade and smoother edges. Tune a quality here, never where it is used.
 */

/** How much of a place is drawn, as multiples of Medium. A place is told this when it loads. */
export interface PlaceDetail {
  /** Land stays fine this many times as far from the viewer. */
  land: number;
  /** Trees are drawn this many times as far. */
  trees: number;
  /** The water's surface has this many times as many points round the viewer. */
  water: number;
}

/** Medium: every place as it is written. */
export const PLACE_DETAIL_MEDIUM: PlaceDetail = { land: 1, trees: 1, water: 1 };

/** Post-processing: what is done to the finished picture. */
export interface PostSettings {
  /** Samples per pixel for smooth edges (multisampling). */
  samples: number;
  /** How strong the glow round bright lights is; 0 is none. */
  bloom: number;
  /** The colour grade: 0 leaves the colours alone, 1 is the full, still light, grade. */
  grade: number;
}

export interface QualitySettings {
  id: QualityId;
  name: string;
  /** One line for the settings panel. */
  summary: string;
  /** Width and height of each of the four shadow maps, in pixels. */
  shadowMapPx: number;
  detail: PlaceDetail;
  /** The picture has at most this many pixels for each pixel of the page. */
  maxPixelRatio: number;
  /** Null: the picture is drawn straight to the screen, as it always was. */
  post: PostSettings | null;
  /**
   * How wide a photo is, in pixels; its height follows the shape of the window. Ultra is
   * the real camera's 5472. A photo is never smaller than the picture on the screen.
   */
  photoWidthPx: number;
}

export const QUALITIES: Record<QualityId, QualitySettings> = {
  low: {
    id: 'low',
    name: 'Low',
    summary: 'For a laptop without a graphics card: less land and trees, coarser shadows',
    shadowMapPx: 1024,
    detail: { land: 0.75, trees: 0.6, water: 0.6 },
    maxPixelRatio: 1,
    post: null,
    photoWidthPx: 1920,
  },
  medium: {
    id: 'medium',
    name: 'Medium',
    summary: 'The plain picture, without glow or colour grade',
    shadowMapPx: 2048,
    detail: PLACE_DETAIL_MEDIUM,
    maxPixelRatio: 2,
    post: null,
    photoWidthPx: 2736,
  },
  high: {
    id: 'high',
    name: 'High',
    summary: 'Glow round lights, richer colours, smoother edges, finer land, more trees',
    shadowMapPx: 3072,
    detail: { land: 1.35, trees: 1.5, water: 1.4 },
    maxPixelRatio: 2,
    post: { samples: 4, bloom: 1, grade: 1 },
    photoWidthPx: 4104,
  },
  ultra: {
    id: 'ultra',
    name: 'Ultra',
    summary: 'For a strong graphics card: the sharpest shadows, the most land and trees',
    shadowMapPx: 4096,
    detail: { land: 1.8, trees: 2.2, water: 2 },
    maxPixelRatio: 2,
    post: { samples: 8, bloom: 1, grade: 1 },
    photoWidthPx: AIR_2S_SPECS.camera.photoWidthPx,
  },
};

export const QUALITY_LIST: readonly QualitySettings[] = QUALITY_IDS.map((id) => QUALITIES[id]);

/**
 * True for a renderer that draws without a graphics card (as headless test browsers
 * do). Such a one is slow whatever is chosen, and its pictures must stay the same from
 * run to run, so it gets Medium and a fixed resolution.
 * @param name what the browser calls its renderer (`UNMASKED_RENDERER_WEBGL`), or null
 */
export function isSoftwareRenderer(name: string | null): boolean {
  return name !== null && /swiftshader|llvmpipe|software|basic render/i.test(name);
}

/** What the pilot has chosen: one of the four, or left to the simulator. */
export type QualityChoice = QualityId | 'auto';

/** The quality that 'auto' stands for on this machine. */
export function automaticQuality(rendererName: string | null): QualityId {
  // Without a name nothing is known: the plain picture is the safe one.
  return rendererName === null || isSoftwareRenderer(rendererName) ? 'medium' : 'high';
}

/** The quality in use: what the address asks for, else what was chosen, else by machine. */
export function qualityInUse(
  asked: QualityId | null,
  chosen: QualityChoice,
  rendererName: string | null,
): QualityId {
  if (asked) {
    return asked;
  }
  return chosen === 'auto' ? automaticQuality(rendererName) : chosen;
}

/** True when changing from one quality to another needs the place to be loaded again. */
export function needsReload(from: QualitySettings, to: QualitySettings): boolean {
  return (
    from.detail.land !== to.detail.land ||
    from.detail.trees !== to.detail.trees ||
    from.detail.water !== to.detail.water
  );
}

/**
 * The most a picture may cost in each quality: triangles and draw calls of one picture
 * with all four shadow maps, the costliest kind there is, of the Beach from 120 m above
 * its start (land, palms, sea and things on the sand: everything a quality changes).
 * A browser test draws that picture in every quality and compares
 * (`e2e/quality.spec.ts`); a change that makes a quality much more costly fails there
 * and has to be meant. Measured: 0.95, 1.34, 1.77 and 2.64 million triangles and 452,
 * 585, 680 and 925 calls. The City and the Mountains cost up to half as much again.
 */
export const QUALITY_BUDGETS: Record<QualityId, { triangles: number; calls: number }> = {
  low: { triangles: 1_100_000, calls: 520 },
  medium: { triangles: 1_500_000, calls: 670 },
  high: { triangles: 2_000_000, calls: 780 },
  ultra: { triangles: 3_000_000, calls: 1060 },
};

/** The label in the corner: which quality, and how to change it. */
export function qualityLabelText(quality: QualitySettings, choice: QualityChoice): string {
  return `Graphics: ${quality.name}${choice === 'auto' ? ' (auto)' : ''} · G to change`;
}
