import {
  formatEv,
  formatRecordingTime,
  formatZoom,
  type GridId,
  gridLines,
} from '../camera/cameraFeatures';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** What the overlay shows for one picture. */
export interface CameraOverlayView {
  /** True in the drone camera view, where zoom, exposure and grid lines show. */
  droneCamera: boolean;
  zoom: number;
  /** Exposure compensation, in steps. */
  ev: number;
  grid: GridId;
  /** How long the recording has run, in seconds; null when nothing is recorded. */
  recordingSeconds: number | null;
  /**
   * Where the subject of an automatic flight is in the picture, as shares of its width
   * and height from the top left; null when there is none, or it is out of view.
   */
  subject?: { x: number; y: number } | null;
}

/** How long the picture blinks after a photo, and how long the clean view's note stays, in ms. */
const FLASH_MS = 160;
const CLEAN_NOTE_MS = 3500;

/**
 * What the camera's features put on top of the picture:
 *
 *   the grid lines, over the whole picture, in the drone camera view
 *   a strip above the status line: "REC 00:12" while a video is recorded, and in the
 *   drone camera view the zoom and the exposure compensation
 *   a short blink when a photo is taken
 *   a note when the clean view is switched on, because nothing else says how to leave it
 *   a ring round the subject of an automatic flight, in every view
 *
 * Parts are shown and hidden with `hidden`, never with `visibility`: picture tests hide
 * the whole overlay that way. Every value carries a `data-hud` name, like the flight
 * display's. None of this is in a photo or a video: they are taken from the 3D view.
 */
export class CameraOverlay {
  private readonly grid: HTMLElement;
  private readonly lines: SVGSVGElement;
  private readonly rec: HTMLElement;
  private readonly recTime: HTMLElement;
  private readonly zoom: HTMLElement;
  private readonly ev: HTMLElement;
  private readonly strip: HTMLElement;
  private readonly blink: HTMLElement;
  private readonly note: HTMLElement;
  private readonly subject: HTMLElement;
  private shownSubject = '';
  private shown = '';
  private shownGrid: GridId | null = null;
  private blinkTimer: number | null = null;
  private noteTimer: number | null = null;

  constructor(root: HTMLElement) {
    root.replaceChildren();

    this.grid = document.createElement('div');
    this.grid.id = 'camera-grid';
    this.grid.hidden = true;
    this.lines = document.createElementNS(SVG_NS, 'svg');
    this.lines.setAttribute('viewBox', '0 0 1 1');
    this.lines.setAttribute('preserveAspectRatio', 'none');
    this.lines.setAttribute('aria-hidden', 'true');
    // The centre mark is not part of the stretched drawing: it keeps its shape.
    const centre = document.createElement('i');
    centre.className = 'cam-centre';
    this.grid.append(this.lines, centre);

    this.strip = document.createElement('div');
    this.strip.id = 'camera-strip';
    this.strip.hidden = true;

    this.rec = document.createElement('span');
    this.rec.className = 'cam-rec';
    this.rec.hidden = true;
    const dot = document.createElement('i');
    dot.className = 'cam-rec-dot';
    this.recTime = document.createElement('span');
    this.recTime.dataset.hud = 'rec';
    this.rec.append(dot, 'REC ', this.recTime);

    this.zoom = document.createElement('span');
    this.zoom.className = 'cam-value';
    this.zoom.dataset.hud = 'zoom';
    this.ev = document.createElement('span');
    this.ev.className = 'cam-value';
    this.ev.dataset.hud = 'ev';
    this.strip.append(this.rec, this.zoom, this.ev);

    this.blink = document.createElement('div');
    this.blink.id = 'camera-flash';
    this.blink.hidden = true;

    this.note = document.createElement('p');
    this.note.id = 'clean-note';
    this.note.hidden = true;

    this.subject = document.createElement('i');
    this.subject.id = 'subject-mark';
    this.subject.dataset.hud = 'subject';
    this.subject.hidden = true;

    root.append(this.grid, this.subject, this.strip, this.blink, this.note);
  }

  update(view: CameraOverlayView): void {
    this.placeSubject(view.subject ?? null);
    const recording = view.recordingSeconds !== null;
    const time = recording ? formatRecordingTime(view.recordingSeconds ?? 0) : '';
    const key = `${view.droneCamera}|${view.zoom}|${view.ev}|${view.grid}|${time}|${recording}`;
    if (key === this.shown) {
      return;
    }
    this.shown = key;

    this.rec.hidden = !recording;
    this.recTime.textContent = time;
    this.zoom.hidden = !view.droneCamera;
    this.ev.hidden = !view.droneCamera;
    this.zoom.textContent = formatZoom(view.zoom);
    this.zoom.classList.toggle('is-set', view.zoom !== 1);
    this.ev.textContent = formatEv(view.ev);
    this.ev.classList.toggle('is-set', view.ev !== 0);
    this.strip.hidden = !recording && !view.droneCamera;
    this.strip.classList.toggle('is-recording', recording);

    const grid: GridId = view.droneCamera ? view.grid : 'off';
    if (grid !== this.shownGrid) {
      this.shownGrid = grid;
      this.drawGrid(grid);
    }
  }

  private placeSubject(spot: { x: number; y: number } | null): void {
    // To a tenth of a percent: finer than a pixel, and still nothing to do while it rests.
    const key = spot ? `${(spot.x * 100).toFixed(1)}|${(spot.y * 100).toFixed(1)}` : '';
    if (key === this.shownSubject) {
      return;
    }
    this.shownSubject = key;
    this.subject.hidden = spot === null;
    if (spot) {
      this.subject.style.left = `${(spot.x * 100).toFixed(1)}%`;
      this.subject.style.top = `${(spot.y * 100).toFixed(1)}%`;
    }
  }

  /** A short white blink over the picture: a photo was taken. */
  flash(): void {
    this.blink.hidden = false;
    if (this.blinkTimer !== null) {
      window.clearTimeout(this.blinkTimer);
    }
    this.blinkTimer = window.setTimeout(() => {
      this.blink.hidden = true;
      this.blinkTimer = null;
    }, FLASH_MS);
  }

  /** Says for a moment how to get the display back; an empty text takes the note away. */
  cleanNote(text: string): void {
    if (this.noteTimer !== null) {
      window.clearTimeout(this.noteTimer);
      this.noteTimer = null;
    }
    this.note.textContent = text;
    this.note.hidden = text === '';
    if (text !== '') {
      this.noteTimer = window.setTimeout(() => {
        this.note.hidden = true;
        this.noteTimer = null;
      }, CLEAN_NOTE_MS);
    }
  }

  private drawGrid(grid: GridId): void {
    const lines = gridLines(grid).map((line) => {
      const node = document.createElementNS(SVG_NS, 'line');
      node.setAttribute('x1', String(line.x1));
      node.setAttribute('y1', String(line.y1));
      node.setAttribute('x2', String(line.x2));
      node.setAttribute('y2', String(line.y2));
      return node;
    });
    this.lines.replaceChildren(...lines);
    this.grid.dataset.grid = grid;
    this.grid.hidden = grid === 'off';
    this.grid.classList.toggle('has-centre', grid === 'diagonals');
  }
}
