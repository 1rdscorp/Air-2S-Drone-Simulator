import { CAMERA_CHOSEN } from '../drone/air2s.config';
import { pickVideoType, type PictureSize, videoBitrate, type VideoType } from './cameraFeatures';

/**
 * Records the 3D view to a video file.
 *
 * The browser does the work: the canvas gives a stream of its pictures and a
 * `MediaRecorder` packs them into a file, piece by piece. This class is the part around
 * it that can be tested without a browser: when a recording may start, how long it has
 * run, when it ends by itself, and what is handed over at the end. It is told the time
 * and is given the browser's parts as `RecorderParts`.
 *
 * The video has no sound, like the real aircraft's.
 */

/** The part of the browser's `MediaRecorder` that is used. */
export interface RecorderLike {
  start(timesliceMs?: number): void;
  stop(): void;
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((event: unknown) => void) | null;
}

/** A stream of pictures; its tracks are stopped when the recording ends. */
export interface StreamLike {
  getTracks(): { stop(): void }[];
}

/** What the browser provides. */
export interface RecorderParts {
  /** True when the browser can record this kind of video. */
  supports(mimeType: string): boolean;
  /** The canvas as a stream of pictures, or null where the browser cannot give one. */
  capture(framesPerSecond: number): StreamLike | null;
  /** A recorder for the stream; may throw. */
  create(
    stream: StreamLike,
    options: { mimeType: string; videoBitsPerSecond: number },
  ): RecorderLike;
}

/** A finished recording. */
export interface Recording {
  blob: Blob;
  type: VideoType;
  /** How long it ran, in seconds. */
  seconds: number;
  size: PictureSize;
  /** Why it ended. */
  ended: StopReason;
}

/**
 * Why a recording ended: the pilot stopped it, it reached its time limit, the picture
 * changed its size (a video has one size), or the browser reported an error.
 */
export type StopReason = 'stopped' | 'limit' | 'resized' | 'error';

export type RecorderState = 'idle' | 'recording' | 'finishing';

export interface RecorderEvents {
  /** The file is complete. */
  onSaved(recording: Recording): void;
  /** Nothing usable was recorded. */
  onFailed(message: string): void;
}

/** The pieces of the file arrive this often, in milliseconds. */
const PIECE_MS = 1000;

export class VideoRecorder {
  private current: RecorderState = 'idle';
  private recorder: RecorderLike | null = null;
  private stream: StreamLike | null = null;
  private pieces: Blob[] = [];
  private type: VideoType | null = null;
  private startedMs = 0;
  private endedMs = 0;
  private picture: PictureSize = { width: 0, height: 0 };
  private reason: StopReason = 'stopped';

  constructor(
    private readonly parts: RecorderParts,
    private readonly events: RecorderEvents,
  ) {}

  get state(): RecorderState {
    return this.current;
  }

  /** The size of the video being recorded; null when none is. */
  get size(): PictureSize | null {
    return this.current === 'idle' ? null : { ...this.picture };
  }

  /** The kind of video this browser can record, or null when it can record none. */
  videoType(): VideoType | null {
    try {
      return pickVideoType((mimeType) => this.parts.supports(mimeType));
    } catch {
      return null;
    }
  }

  /**
   * Starts a recording of pictures of this size.
   * @returns null when it has started, else why it could not
   */
  start(nowMs: number, picture: PictureSize): string | null {
    if (this.current !== 'idle') {
      return 'A recording is already running';
    }
    const type = this.videoType();
    if (!type) {
      return 'This browser cannot record video';
    }
    let stream: StreamLike | null = null;
    try {
      stream = this.parts.capture(CAMERA_CHOSEN.videoFps);
      if (!stream) {
        return 'This browser cannot record video';
      }
      const recorder = this.parts.create(stream, {
        mimeType: type.mimeType,
        videoBitsPerSecond: videoBitrate(picture.width, picture.height),
      });
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          this.pieces.push(event.data);
        }
      };
      recorder.onstop = () => {
        this.finish();
      };
      recorder.onerror = () => {
        this.stop(performance.now(), 'error');
      };
      this.pieces = [];
      recorder.start(PIECE_MS);
      this.recorder = recorder;
    } catch {
      stopTracks(stream);
      return 'The video recording could not be started';
    }
    this.stream = stream;
    this.type = type;
    this.picture = { ...picture };
    this.startedMs = nowMs;
    this.reason = 'stopped';
    this.current = 'recording';
    return null;
  }

  /** Ends the recording; the file follows in `onSaved` once the browser has finished it. */
  stop(nowMs: number, reason: StopReason = 'stopped'): void {
    if (this.current !== 'recording' || !this.recorder) {
      return;
    }
    this.current = 'finishing';
    this.endedMs = nowMs;
    this.reason = reason;
    try {
      this.recorder.stop();
    } catch {
      this.finish();
    }
  }

  /** How long the recording has run, in seconds; 0 when none is running. */
  seconds(nowMs: number): number {
    if (this.current === 'idle') {
      return 0;
    }
    const end = this.current === 'recording' ? nowMs : this.endedMs;
    return Math.max(0, (end - this.startedMs) / 1000);
  }

  /** To be called for every picture: ends a recording that has reached its limit. */
  update(nowMs: number): void {
    if (this.current === 'recording' && this.seconds(nowMs) >= CAMERA_CHOSEN.videoLimitSeconds) {
      this.stop(nowMs, 'limit');
    }
  }

  private finish(): void {
    if (this.current === 'idle') {
      return;
    }
    // The browser may end a recording by itself, for example when its stream ends.
    if (this.current === 'recording') {
      this.endedMs = performance.now();
      this.reason = 'error';
    }
    const seconds = Math.max(0, (this.endedMs - this.startedMs) / 1000);
    const type = this.type;
    const pieces = this.pieces;
    stopTracks(this.stream);
    this.stream = null;
    this.recorder = null;
    this.pieces = [];
    this.current = 'idle';
    if (!type || pieces.length === 0) {
      this.events.onFailed('The video recording came out empty');
      return;
    }
    this.events.onSaved({
      blob: new Blob(pieces, { type: type.mimeType.split(';')[0] ?? type.mimeType }),
      type,
      seconds,
      size: { ...this.picture },
      ended: this.reason,
    });
  }
}

function stopTracks(stream: StreamLike | null): void {
  try {
    for (const track of stream?.getTracks() ?? []) {
      track.stop();
    }
  } catch {
    // A stream that cannot be stopped is left to the browser.
  }
}

/** The browser's own parts, for a canvas. */
export function browserRecorderParts(canvas: HTMLCanvasElement): RecorderParts {
  return {
    supports: (mimeType) =>
      typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mimeType),
    capture: (framesPerSecond) =>
      typeof canvas.captureStream === 'function' ? canvas.captureStream(framesPerSecond) : null,
    create: (stream, options) => {
      const recorder = new MediaRecorder(stream as MediaStream, options);
      const wrapped: RecorderLike = {
        start: (timesliceMs) => {
          recorder.start(timesliceMs);
        },
        stop: () => {
          recorder.stop();
        },
        ondataavailable: null,
        onstop: null,
        onerror: null,
      };
      recorder.ondataavailable = (event) => wrapped.ondataavailable?.(event);
      recorder.onstop = () => wrapped.onstop?.();
      recorder.onerror = (event) => wrapped.onerror?.(event);
      return wrapped;
    },
  };
}
