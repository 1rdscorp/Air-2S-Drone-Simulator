import type { DjiRcLink } from './djiRcLink';
import type { ControlSource, RawControls } from './types';

/**
 * A DJI remote controller on a USB cable as a control source: its two sticks and its
 * camera dial. Its buttons are not part of what the controller reports this way, so
 * take-off, landing and the flight modes stay on the keyboard; the stick command (both
 * sticks down and inward) works as on the real aircraft.
 */
export class DjiRcSource implements ControlSource {
  readonly id = 'dji-rc';
  readonly label = 'DJI controller';
  /** The sticks of a real controller return to their middle precisely. */
  readonly deadzone = 0.02;
  private lastPoll = 0;

  constructor(private readonly link: DjiRcLink) {}

  get connected(): boolean {
    return this.link.sticks(this.lastPoll) !== null;
  }

  poll(now: number): RawControls | null {
    this.lastPoll = now;
    const sticks = this.link.sticks(now);
    if (!sticks) {
      return null;
    }
    return {
      leftX: sticks.leftX,
      leftY: sticks.leftY,
      rightX: sticks.rightX,
      rightY: sticks.rightY,
      gimbal: sticks.dial,
      mode: null,
      buttons: {},
    };
  }
}
