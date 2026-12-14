import { CAMERA_CHOSEN } from '../drone/air2s.config';

/**
 * The camera's features as plain numbers and words: digital zoom, exposure compensation,
 * grid lines, the size and the name of a photo, the kind and the bit rate of a video.
 * Nothing here touches the page or the renderer; `main.ts` and `videoRecorder.ts` do.
 *
 * Zoom, exposure compensation and grid lines belong to the aircraft's own camera: they
 * show in the drone camera view only. A photo and a video are of whatever view is on the
 * screen, without the display's text.
 */

// ---- Digital zoom -----------------------------------------------------------------------

export const ZOOM_STEPS: readonly number[] = CAMERA_CHOSEN.zoomSteps;
const NO_ZOOM = 1;

/** The zoom step nearest to a number, for a value from the address or a test. */
export function nearestZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) {
    return NO_ZOOM;
  }
  return ZOOM_STEPS.reduce(
    (best, step) => (Math.abs(step - zoom) < Math.abs(best - zoom) ? step : best),
    NO_ZOOM,
  );
}

/** The next step in (direction 1) or out (direction -1); stays at either end. */
export function nextZoom(current: number, direction: 1 | -1): number {
  const index = ZOOM_STEPS.indexOf(nearestZoom(current));
  const next = Math.min(Math.max(index + direction, 0), ZOOM_STEPS.length - 1);
  return ZOOM_STEPS[next] ?? NO_ZOOM;
}

/**
 * A field of view in degrees, narrowed by a zoom. Zooming in twice shows half as much
 * from side to side and from top to bottom, which is not half the angle.
 */
export function zoomedFovDeg(fovDeg: number, zoom: number): number {
  const half = Math.tan((fovDeg * Math.PI) / 360);
  return (Math.atan(half / Math.max(zoom, NO_ZOOM)) * 360) / Math.PI;
}

/** "1×", "2×" … */
export function formatZoom(zoom: number): string {
  return `${Number.isInteger(zoom) ? String(zoom) : zoom.toFixed(1)}×`;
}

// ---- Exposure compensation ----------------------------------------------------------------

/** Exposure compensation is kept as whole steps: three to one EV, nine either way. */
export const EV_STEPS_PER_STOP = CAMERA_CHOSEN.evStepsPerStop;
export const EV_LIMIT_STEPS = CAMERA_CHOSEN.evLimitStops * CAMERA_CHOSEN.evStepsPerStop;

/** The steps nearest to a number of EV, within the limits. */
export function evSteps(ev: number): number {
  if (!Number.isFinite(ev)) {
    return 0;
  }
  const steps = Math.round(ev * EV_STEPS_PER_STOP);
  return Math.min(Math.max(steps, -EV_LIMIT_STEPS), EV_LIMIT_STEPS) + 0;
}

/** One step brighter (direction 1) or darker (direction -1); stays at either end. */
export function nextEv(steps: number, direction: 1 | -1): number {
  return Math.min(Math.max(steps + direction, -EV_LIMIT_STEPS), EV_LIMIT_STEPS);
}

/** How many times brighter the picture is drawn: one EV doubles it. */
export function evFactor(steps: number): number {
  return 2 ** (steps / EV_STEPS_PER_STOP);
}

/** "EV 0", "EV +0.7", "EV −1.3", as cameras write it. */
export function formatEv(steps: number): string {
  if (steps === 0) {
    return 'EV 0';
  }
  const stops = Math.abs(steps) / EV_STEPS_PER_STOP;
  const text = Number.isInteger(stops) ? `${stops}.0` : stops.toFixed(1);
  return `EV ${steps > 0 ? '+' : '−'}${text}`;
}

// ---- Grid lines ---------------------------------------------------------------------------

export const GRIDS = ['off', 'thirds', 'diagonals'] as const;
export type GridId = (typeof GRIDS)[number];

export const GRID_NAMES: Record<GridId, string> = {
  off: 'Grid lines off',
  thirds: 'Grid lines · thirds',
  diagonals: 'Grid lines · thirds, diagonals and centre',
};

export function nextGrid(current: GridId): GridId {
  return GRIDS[(GRIDS.indexOf(current) + 1) % GRIDS.length] ?? 'off';
}

/** A line of the grid, from one edge of the picture (0) to the other (1). */
export interface GridLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * The lines of a grid over a picture that is 1 wide and 1 high: two upright and two
 * level lines at the thirds, and for the fuller grid the two diagonals. The centre mark
 * is drawn by the overlay itself, because it must not stretch with the picture.
 */
export function gridLines(grid: GridId): GridLine[] {
  if (grid === 'off') {
    return [];
  }
  const lines: GridLine[] = [];
  for (const at of [1 / 3, 2 / 3]) {
    lines.push({ x1: at, y1: 0, x2: at, y2: 1 }, { x1: 0, y1: at, x2: 1, y2: at });
  }
  if (grid === 'diagonals') {
    lines.push({ x1: 0, y1: 0, x2: 1, y2: 1 }, { x1: 0, y1: 1, x2: 1, y2: 0 });
  }
  return lines;
}

// ---- Photos -------------------------------------------------------------------------------

export interface PictureSize {
  width: number;
  height: number;
}

/**
 * The size of a photo: as wide as the quality asks for, never smaller than the picture
 * on the screen, and never larger than the graphics card can draw. It has the shape of
 * the screen's picture, so a photo shows exactly what the screen shows. Both sides are
 * even numbers.
 * @param wantedWidth the width the graphics quality gives a photo
 * @param screen the picture on the screen, in its own pixels
 * @param largestSide the longest side the graphics card can draw
 */
export function photoSize(
  wantedWidth: number,
  screen: PictureSize,
  largestSide: number,
): PictureSize {
  const even = (value: number): number => Math.max(2, Math.round(value / 2) * 2);
  const aspect = screen.width / Math.max(screen.height, 1);
  let width = Math.max(wantedWidth, screen.width);
  let height = width / aspect;
  const shrink = Math.min(1, largestSide / width, largestSide / height);
  width *= shrink;
  height *= shrink;
  const size = { width: even(width), height: even(height) };
  // Rounding to even numbers must not push a side over the limit.
  if (size.width > largestSide) {
    size.width -= 2;
  }
  if (size.height > largestSide) {
    size.height -= 2;
  }
  return size;
}

// ---- Files --------------------------------------------------------------------------------

const two = (value: number): string => String(value).padStart(2, '0');

/**
 * The name of a saved file: the day and the time it was made, as the pilot's own clock
 * shows them, and its number in this visit, so two files of the same second differ.
 * For example `Air2S-20261214-153012-003.jpg`.
 */
export function captureFileName(taken: Date, sequence: number, extension: string): string {
  const day = `${taken.getFullYear()}${two(taken.getMonth() + 1)}${two(taken.getDate())}`;
  const time = `${two(taken.getHours())}${two(taken.getMinutes())}${two(taken.getSeconds())}`;
  return `Air2S-${day}-${time}-${String(sequence).padStart(3, '0')}.${extension}`;
}

/** "640 KB", "3.4 MB": the size of a saved file. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1_000_000) {
    return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  }
  const megabytes = bytes / 1_000_000;
  return `${megabytes < 100 ? megabytes.toFixed(1) : Math.round(megabytes)} MB`;
}

// ---- Video --------------------------------------------------------------------------------

export interface VideoType {
  /** What the recorder is asked for. */
  mimeType: string;
  /** The ending of the file. */
  extension: 'mp4' | 'webm';
}

/**
 * The kinds of video file, best first: MP4 plays everywhere, and WebM is what every
 * browser that records at all can make.
 */
export const VIDEO_TYPES: readonly VideoType[] = [
  { mimeType: 'video/mp4;codecs=avc1.640028', extension: 'mp4' },
  { mimeType: 'video/mp4', extension: 'mp4' },
  { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
  { mimeType: 'video/webm', extension: 'webm' },
];

/** The best kind of video this browser can record, or null when it can record none. */
export function pickVideoType(supported: (mimeType: string) => boolean): VideoType | null {
  return VIDEO_TYPES.find((type) => supported(type.mimeType)) ?? null;
}

/** Bits per second for a video of a size: more for more pixels, within limits. */
export function videoBitrate(width: number, height: number): number {
  const wanted = width * height * CAMERA_CHOSEN.videoBitsPerPixel;
  return Math.round(
    Math.min(Math.max(wanted, CAMERA_CHOSEN.videoMinBitrate), CAMERA_CHOSEN.videoMaxBitrate),
  );
}

/** "00:07", "12:34": how long a recording has run. */
export function formatRecordingTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${two(Math.floor(whole / 60))}:${two(whole % 60)}`;
}

// ---- Words --------------------------------------------------------------------------------

/**
 * What is added to a message about zoom, exposure or grid lines when the view on the
 * screen is not the drone's camera, where they show.
 */
export const ONLY_IN_DRONE_CAMERA = ' · shows in the drone camera (V)';
