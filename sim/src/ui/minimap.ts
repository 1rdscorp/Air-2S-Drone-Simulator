import { type Sample, trackPoint } from '../log/flightRecording';
import {
  keepOnMap,
  MAP_CHOSEN,
  type MapImage,
  type MapMode,
  type MapPoint,
  type MapView,
  scaleLabel,
  toMap,
  trackStride,
} from '../map/mapModel';

/** What the map is to show for one picture. */
export interface MinimapFrame {
  mode: MapMode;
  view: MapView;
  aircraft: { x: number; z: number; heading: number };
  /** The home point, or null before the motors were first started. */
  home: { x: number; z: number } | null;
  /** The next goal of a training mission, if any. */
  goal: { x: number; z: number } | null;
  /** The way flown, and how many of its points lie behind the aircraft. */
  track: readonly Sample[];
  flown: number;
  image: MapImage | null;
}

/** Where things were drawn, in CSS pixels of the map; for tests. */
export interface MinimapShown {
  mode: MapMode;
  size: number;
  halfSpan: number;
  aircraft: { x: number; y: number };
  home: { x: number; y: number; outside: boolean } | null;
  goal: { x: number; y: number; outside: boolean } | null;
  trackPoints: number;
  imageVersion: number;
  draws: number;
}

const COLOURS = {
  empty: '#1b2430',
  track: 'rgb(255 122 89 / 95%)',
  trackAhead: 'rgb(255 255 255 / 45%)',
  home: '#ffd166',
  goal: '#7ee787',
  aircraft: '#ffffff',
  outline: 'rgb(13 17 23 / 85%)',
  text: '#e6edf3',
} as const;

/** Markers stay this many CSS pixels inside the edge of the map. */
const MARGIN_PX = 9;

/**
 * The map in the corner: the land from above with north up, the aircraft in the middle
 * as an arrow that points where its nose points, the home point, the way flown and the
 * next goal of a mission. A canvas drawn with the browser's 2D drawing, on top of the
 * 3D view; it is never part of a photo or a video.
 */
export class Minimap {
  private readonly context: CanvasRenderingContext2D | null;
  private readonly land: HTMLCanvasElement;
  private landVersion = 0;
  private lastKey = '';
  private readonly point: MapPoint = { x: 0, y: 0, outside: false };
  private readonly spot = { x: 0, z: 0 };
  private shownNow: MinimapShown = {
    mode: 'off',
    size: 0,
    halfSpan: 0,
    aircraft: { x: 0, y: 0 },
    home: null,
    goal: null,
    trackPoints: 0,
    imageVersion: 0,
    draws: 0,
  };

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d');
    this.land = document.createElement('canvas');
    canvas.hidden = true;
  }

  get shown(): MinimapShown {
    return this.shownNow;
  }

  update(frame: MinimapFrame): void {
    const { canvas, context } = this;
    canvas.hidden = frame.mode === 'off';
    canvas.dataset.map = frame.mode;
    canvas.classList.toggle('is-large', frame.mode === 'large');
    if (frame.mode === 'off' || !context) {
      this.shownNow = { ...this.shownNow, mode: frame.mode };
      this.lastKey = '';
      return;
    }
    const size = canvas.clientWidth;
    if (size <= 0) {
      return;
    }
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const pixels = Math.round(size * ratio);
    if (canvas.width !== pixels || canvas.height !== pixels) {
      canvas.width = pixels;
      canvas.height = pixels;
      this.lastKey = '';
    }
    const { view, aircraft, home, goal, image } = frame;
    // Nothing that shows has moved: the map is left as it is.
    const key = [
      pixels,
      view.halfSpan,
      ((aircraft.x / view.halfSpan) * size).toFixed(1),
      ((aircraft.z / view.halfSpan) * size).toFixed(1),
      aircraft.heading.toFixed(2),
      home ? `${home.x.toFixed(1)},${home.z.toFixed(1)}` : '',
      goal ? `${goal.x.toFixed(1)},${goal.z.toFixed(1)}` : '',
      frame.track.length,
      frame.flown,
      image?.version ?? 0,
    ].join('|');
    if (key === this.lastKey) {
      return;
    }
    this.lastKey = key;

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.fillStyle = COLOURS.empty;
    context.fillRect(0, 0, size, size);
    if (image) {
      this.drawLand(context, image, view, size);
    }
    const trackPoints = this.drawTrack(context, frame, size);
    const goalAt = goal ? this.drawGoal(context, view, goal, size) : null;
    const homeAt = home ? this.drawHome(context, view, home, size) : null;
    const at = toMap(view, aircraft.x, aircraft.z, size, this.point);
    const aircraftAt = { x: at.x, y: at.y };
    this.drawAircraft(context, aircraftAt.x, aircraftAt.y, aircraft.heading, size);
    this.drawFrame(context, view, size);
    this.shownNow = {
      mode: frame.mode,
      size,
      halfSpan: view.halfSpan,
      aircraft: aircraftAt,
      home: homeAt,
      goal: goalAt,
      trackPoints,
      imageVersion: image?.version ?? 0,
      draws: this.shownNow.draws + 1,
    };
  }

  private drawLand(
    context: CanvasRenderingContext2D,
    image: MapImage,
    view: MapView,
    size: number,
  ): void {
    if (this.landVersion !== image.version) {
      this.land.width = image.cells;
      this.land.height = image.cells;
      const data = new ImageData(image.cells, image.cells);
      data.data.set(image.pixels);
      this.land.getContext('2d')?.putImageData(data, 0, 0);
      this.landVersion = image.version;
    }
    const corner = toMap(view, image.centreX - image.half, image.centreZ - image.half, size, {
      x: 0,
      y: 0,
      outside: false,
    });
    const side = (image.half / view.halfSpan) * size;
    context.imageSmoothingEnabled = true;
    context.drawImage(this.land, corner.x, corner.y, side, side);
  }

  private drawTrack(context: CanvasRenderingContext2D, frame: MinimapFrame, size: number): number {
    const { track, view } = frame;
    if (track.length < 2) {
      return 0;
    }
    const stride = trackStride(track.length, MAP_CHOSEN.trackPoints);
    let drawn = 0;
    const line = (from: number, to: number, colour: string): void => {
      if (to - from < 1) {
        return;
      }
      context.beginPath();
      for (
        let index = from;
        index <= to;
        index += index + stride > to && index < to ? to - index : stride
      ) {
        const sample = track[index];
        if (!sample) {
          break;
        }
        const spot = trackPoint(sample, this.spot);
        const at = toMap(view, spot.x, spot.z, size, this.point);
        if (index === from) {
          context.moveTo(at.x, at.y);
        } else {
          context.lineTo(at.x, at.y);
        }
        drawn += 1;
      }
      context.lineWidth = 2;
      context.lineJoin = 'round';
      context.strokeStyle = colour;
      context.stroke();
    };
    const flown = Math.min(track.length - 1, Math.max(0, frame.flown - 1));
    // What is still to come (in a replay) first, then the way flown on top of it.
    line(flown, track.length - 1, COLOURS.trackAhead);
    line(0, flown, COLOURS.track);
    return drawn;
  }

  private drawHome(
    context: CanvasRenderingContext2D,
    view: MapView,
    home: { x: number; z: number },
    size: number,
  ): { x: number; y: number; outside: boolean } {
    const at = keepOnMap(toMap(view, home.x, home.z, size, this.point), size, MARGIN_PX);
    context.beginPath();
    context.arc(at.x, at.y, 7, 0, Math.PI * 2);
    context.fillStyle = COLOURS.home;
    context.fill();
    context.lineWidth = 1.5;
    context.strokeStyle = COLOURS.outline;
    context.stroke();
    context.fillStyle = '#0d1117';
    context.font = '700 9px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('H', at.x, at.y + 0.5);
    return { x: at.x, y: at.y, outside: at.outside };
  }

  private drawGoal(
    context: CanvasRenderingContext2D,
    view: MapView,
    goal: { x: number; z: number },
    size: number,
  ): { x: number; y: number; outside: boolean } {
    const at = keepOnMap(toMap(view, goal.x, goal.z, size, this.point), size, MARGIN_PX);
    context.beginPath();
    context.moveTo(at.x, at.y - 6.5);
    context.lineTo(at.x + 6.5, at.y);
    context.lineTo(at.x, at.y + 6.5);
    context.lineTo(at.x - 6.5, at.y);
    context.closePath();
    context.fillStyle = COLOURS.goal;
    context.fill();
    context.lineWidth = 1.5;
    context.strokeStyle = COLOURS.outline;
    context.stroke();
    return { x: at.x, y: at.y, outside: at.outside };
  }

  private drawAircraft(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    heading: number,
    size: number,
  ): void {
    const scale = size > 300 ? 1.4 : 1;
    context.save();
    context.translate(x, y);
    // Heading 0 is north, which is up; it grows turning right, as the canvas turns.
    context.rotate(heading);
    context.scale(scale, scale);
    context.beginPath();
    context.moveTo(0, -10);
    context.lineTo(7, 8);
    context.lineTo(0, 4);
    context.lineTo(-7, 8);
    context.closePath();
    context.fillStyle = COLOURS.aircraft;
    context.fill();
    context.lineWidth = 1.5;
    context.lineJoin = 'round';
    context.strokeStyle = COLOURS.outline;
    context.stroke();
    context.restore();
  }

  /** North, and how long a distance is on the map. */
  private drawFrame(context: CanvasRenderingContext2D, view: MapView, size: number): void {
    const label = (text: string, x: number, y: number, align: CanvasTextAlign): void => {
      context.font = '700 11px system-ui, sans-serif';
      context.textAlign = align;
      context.textBaseline = 'alphabetic';
      context.lineWidth = 3;
      context.strokeStyle = COLOURS.outline;
      context.strokeText(text, x, y);
      context.fillStyle = COLOURS.text;
      context.fillText(text, x, y);
    };
    label('N', size / 2, 14, 'center');
    const scale = scaleLabel(view.halfSpan);
    const bar = size / 4;
    const right = size - 10;
    const bottom = size - 9;
    context.beginPath();
    context.moveTo(right - bar, bottom - 4);
    context.lineTo(right - bar, bottom);
    context.lineTo(right, bottom);
    context.lineTo(right, bottom - 4);
    context.lineWidth = 3.5;
    context.strokeStyle = COLOURS.outline;
    context.stroke();
    context.lineWidth = 1.5;
    context.strokeStyle = COLOURS.text;
    context.stroke();
    label(scale.text, right - bar / 2, bottom - 6, 'center');
  }
}
