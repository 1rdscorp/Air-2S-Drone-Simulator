/**
 * Dynamic resolution: when the pictures come too slowly, the picture is drawn with
 * fewer pixels and stretched to the screen, and with more again when there is time to
 * spare. It aims at 60 pictures a second. Plain numbers: it is told how long each
 * picture took and answers with the share of the full resolution to draw at.
 *
 * A browser never draws faster than the screen shows, so a fast machine looks exactly
 * like one that just keeps up: the time between pictures says when it is too slow, but
 * not how much room there is. So going down follows the measurement, and going up is
 * tried: one step, and if that was too much, back down and a longer wait before the
 * next try.
 */
export const DYNAMIC_RESOLUTION = {
  /** Pictures a second to hold. */
  targetFps: 60,
  /** Below this many, the picture gets fewer pixels. A little under the aim, so that a screen of 60 does not flicker between the two. */
  tooSlowFps: 55,
  /** The share of the full resolution, each way, never less than `lowest`. */
  lowest: 0.5,
  step: 0.1,
  /** Pictures are measured over this long before anything is decided, in seconds. */
  window: 0.75,
  /** After this long without being too slow, a step up is tried, in seconds. */
  tryUpAfter: 4,
  /** After a try that failed, the wait is this many times as long, up to `longestWait` seconds. */
  backOff: 2,
  longestWait: 60,
  /** A picture that took longer than this was not drawing: the page was hidden, a place loaded. */
  ignoreAbove: 0.4,
} as const;

export class DynamicResolution {
  /** The share of the full resolution to draw at now, `lowest` to 1. */
  scale = 1;

  private windowTime = 0;
  private windowFrames = 0;
  private goodFor = 0;
  private wait: number = DYNAMIC_RESOLUTION.tryUpAfter;
  /** The scale that was last found to be too much. */
  private tooMuch = Infinity;

  /** Forgets what was measured; the scale stays. Call when the view changes a great deal. */
  restart(): void {
    this.windowTime = 0;
    this.windowFrames = 0;
    this.goodFor = 0;
  }

  /** Back to the full resolution, as at the start. */
  reset(): void {
    this.restart();
    this.scale = 1;
    this.wait = DYNAMIC_RESOLUTION.tryUpAfter;
    this.tooMuch = Infinity;
  }

  /**
   * Tells it that a picture was drawn.
   * @param seconds real time since the picture before
   * @returns true when the scale has changed
   */
  frame(seconds: number): boolean {
    const rules = DYNAMIC_RESOLUTION;
    if (!(seconds > 0) || seconds > rules.ignoreAbove) {
      this.restart();
      return false;
    }
    this.windowTime += seconds;
    this.windowFrames += 1;
    if (this.windowTime < rules.window) {
      return false;
    }
    const fps = this.windowFrames / this.windowTime;
    const measured = this.windowTime;
    this.windowTime = 0;
    this.windowFrames = 0;

    if (fps < rules.tooSlowFps) {
      this.goodFor = 0;
      if (this.scale <= rules.lowest) {
        return false;
      }
      // A step up that did not hold: wait longer before the next one.
      if (this.scale >= this.tooMuch) {
        this.wait = Math.min(this.wait * rules.backOff, rules.longestWait);
      }
      this.tooMuch = this.scale;
      // The time of a picture goes roughly with its pixels: aim straight at the target,
      // but by one step at least.
      const wanted = this.scale * Math.sqrt(fps / rules.targetFps);
      const stepped = Math.floor(wanted / rules.step + 1e-9) * rules.step;
      this.scale = round(Math.max(Math.min(stepped, this.scale - rules.step), rules.lowest));
      return true;
    }

    this.goodFor += measured;
    if (this.scale < 1 && this.goodFor >= this.wait) {
      this.goodFor = 0;
      if (this.scale >= this.tooMuch) {
        // What was too much before holds now: the view has become easier to draw.
        this.wait = rules.tryUpAfter;
        this.tooMuch = Infinity;
      }
      this.scale = round(Math.min(this.scale + rules.step, 1));
      return true;
    }
    return false;
  }
}

/** Steps of a tenth add up to numbers like 0.7999999: tidy them. */
function round(scale: number): number {
  return Math.round(scale * 1000) / 1000;
}
