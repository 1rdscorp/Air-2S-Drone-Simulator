import { describe, expect, it } from 'vitest';
import { CAMERA_CHOSEN } from '../drone/air2s.config';
import {
  type RecorderLike,
  type RecorderParts,
  type Recording,
  VideoRecorder,
} from './videoRecorder';

/** A stand-in for the browser's recorder: it hands over pieces when told to. */
class FakeRecorder implements RecorderLike {
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  started: number | undefined | null = null;
  stopped = false;

  start(timesliceMs?: number): void {
    this.started = timesliceMs;
  }

  /** The browser hands over what is left and then says it has stopped. */
  stop(): void {
    this.stopped = true;
    this.piece('end');
    this.onstop?.();
  }

  piece(text: string): void {
    this.ondataavailable?.({ data: new Blob([text]) });
  }
}

class Bench {
  readonly recorders: FakeRecorder[] = [];
  readonly options: { mimeType: string; videoBitsPerSecond: number }[] = [];
  readonly saved: Recording[] = [];
  readonly failed: string[] = [];
  tracksStopped = 0;
  supported: (mimeType: string) => boolean = (type) => type.startsWith('video/webm');
  canCapture = true;
  createThrows = false;
  /** A recorder that hands over nothing at all. */
  silent = false;

  readonly parts: RecorderParts = {
    supports: (mimeType) => this.supported(mimeType),
    capture: () =>
      this.canCapture
        ? {
            getTracks: () => [
              {
                stop: () => {
                  this.tracksStopped += 1;
                },
              },
            ],
          }
        : null,
    create: (_stream, options) => {
      if (this.createThrows) {
        throw new Error('no');
      }
      const recorder = new FakeRecorder();
      if (this.silent) {
        recorder.stop = () => {
          recorder.stopped = true;
          recorder.onstop?.();
        };
      }
      this.recorders.push(recorder);
      this.options.push(options);
      return recorder;
    },
  };

  readonly video = new VideoRecorder(this.parts, {
    onSaved: (recording) => this.saved.push(recording),
    onFailed: (message) => this.failed.push(message),
  });

  get recorder(): FakeRecorder {
    const recorder = this.recorders.at(-1);
    if (!recorder) {
      throw new Error('nothing was recorded');
    }
    return recorder;
  }
}

const HD = { width: 1920, height: 1080 };

describe('VideoRecorder', () => {
  it('records until it is stopped and hands the file over', async () => {
    const bench = new Bench();
    expect(bench.video.state).toBe('idle');
    expect(bench.video.start(1000, HD)).toBeNull();
    expect(bench.video.state).toBe('recording');
    expect(bench.video.size).toEqual(HD);
    expect(bench.recorder.started).toBe(1000);
    expect(bench.options[0]?.mimeType).toBe('video/webm;codecs=vp9');
    expect(bench.options[0]?.videoBitsPerSecond).toBeGreaterThan(CAMERA_CHOSEN.videoMinBitrate);

    bench.recorder.piece('one ');
    bench.recorder.piece('two ');
    expect(bench.video.seconds(3500)).toBeCloseTo(2.5, 9);

    bench.video.stop(5000);
    expect(bench.video.state).toBe('idle');
    expect(bench.saved).toHaveLength(1);
    const recording = bench.saved[0];
    expect(recording?.seconds).toBeCloseTo(4, 9);
    expect(recording?.ended).toBe('stopped');
    expect(recording?.type.extension).toBe('webm');
    expect(recording?.size).toEqual(HD);
    expect(recording?.blob.type).toBe('video/webm');
    expect(await recording?.blob.text()).toBe('one two end');
    expect(bench.tracksStopped).toBe(1);
    expect(bench.video.seconds(9000)).toBe(0);
    expect(bench.video.size).toBeNull();
  });

  it('records MP4 where the browser can', () => {
    const bench = new Bench();
    bench.supported = () => true;
    expect(bench.video.videoType()?.extension).toBe('mp4');
    bench.video.start(0, HD);
    bench.video.stop(1000);
    expect(bench.saved[0]?.type.extension).toBe('mp4');
    expect(bench.saved[0]?.blob.type).toBe('video/mp4');
  });

  it('says so where the browser cannot record', () => {
    const none = new Bench();
    none.supported = () => false;
    expect(none.video.videoType()).toBeNull();
    expect(none.video.start(0, HD)).toMatch(/cannot record/);
    expect(none.video.state).toBe('idle');

    const noStream = new Bench();
    noStream.canCapture = false;
    expect(noStream.video.start(0, HD)).toMatch(/cannot record/);

    const broken = new Bench();
    broken.createThrows = true;
    expect(broken.video.start(0, HD)).toMatch(/could not be started/);
    expect(broken.video.state).toBe('idle');
    expect(broken.tracksStopped).toBe(1);
  });

  it('does not start a second recording over the first', () => {
    const bench = new Bench();
    bench.video.start(0, HD);
    expect(bench.video.start(10, HD)).toMatch(/already/);
    expect(bench.recorders).toHaveLength(1);
  });

  it('ends by itself at the time limit', () => {
    const bench = new Bench();
    bench.video.start(0, HD);
    const limitMs = CAMERA_CHOSEN.videoLimitSeconds * 1000;
    bench.video.update(limitMs - 1);
    expect(bench.video.state).toBe('recording');
    bench.video.update(limitMs);
    expect(bench.video.state).toBe('idle');
    expect(bench.saved[0]?.ended).toBe('limit');
    expect(bench.saved[0]?.seconds).toBeCloseTo(CAMERA_CHOSEN.videoLimitSeconds, 6);
  });

  it('keeps the reason it was ended for', () => {
    const bench = new Bench();
    bench.video.start(0, HD);
    bench.video.stop(2000, 'resized');
    expect(bench.saved[0]?.ended).toBe('resized');
    // A second stop does nothing.
    bench.video.stop(3000);
    expect(bench.saved).toHaveLength(1);
  });

  it('reports a recording that came out empty', () => {
    const bench = new Bench();
    bench.silent = true;
    bench.video.start(0, HD);
    bench.video.stop(500);
    expect(bench.saved).toHaveLength(0);
    expect(bench.failed).toEqual(['The video recording came out empty']);
    expect(bench.video.state).toBe('idle');
    // The next one starts as usual.
    bench.silent = false;
    expect(bench.video.start(600, HD)).toBeNull();
  });

  it('hands over what there is when the browser ends the recording itself', () => {
    const bench = new Bench();
    bench.video.start(0, HD);
    bench.recorder.piece('some');
    bench.recorder.onstop?.();
    expect(bench.video.state).toBe('idle');
    expect(bench.saved[0]?.ended).toBe('error');
  });
});
