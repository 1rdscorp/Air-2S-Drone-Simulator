import {
  DumlReader,
  parseSticks,
  type RcSticks,
  readSticksRequest,
  simulatorModeRequest,
} from './duml';

/**
 * The cable link to a DJI remote controller (RC-N1 and its relatives): the simulator asks
 * for the stick positions over the controller's USB serial port, again and again, and the
 * controller answers.
 *
 * This file is the conversation itself and knows nothing about browsers: it is told the
 * time, handed the bytes that arrive, and writes through whatever it is given. The
 * browser's serial port is wrapped in `djiRcSerial.ts`.
 */

/**
 *   off        not connected, and not asked to
 *   opening    the port is being opened
 *   waiting    the port is open, the controller has not answered yet
 *   receiving  stick positions are arriving
 *   silent     they were arriving and have stopped
 *   failed     the port could not be opened, or broke
 */
export type RcLinkState = 'off' | 'opening' | 'waiting' | 'receiving' | 'silent' | 'failed';

export interface RcLinkStatus {
  state: RcLinkState;
  /** What went wrong, in words, when something did. */
  problem: string | null;
  /** Stick answers in the last second. */
  perSecond: number;
  /** Stick answers and other good packets so far, and bytes that belonged to no packet. */
  answers: number;
  otherPackets: number;
  strayBytes: number;
  /** Packets whose second checksum was not what was expected. They are used all the same. */
  checksumFailures: number;
  /** The start of the last packet that was not a stick answer, as hex, for finding out what it is. */
  lastOther: string | null;
  /** The latest stick positions, or null when there are none or they are too old. */
  sticks: RcSticks | null;
}

/** Something bytes can be written to: the serial port, or a stand-in for it in tests. */
export interface RcWriter {
  write(bytes: Uint8Array): Promise<void> | void;
}

/** The next question is asked no sooner than this after the last one, in milliseconds. */
export const ASK_EVERY_MS = 15;
/** A question that got no answer is asked again after this long. */
export const ASK_AGAIN_AFTER_MS = 150;
/** While the controller is silent it is told about the simulator again this often. */
const SIMULATOR_MODE_EVERY_MS = 2000;
/** Stick positions older than this are not flown with: the link counts as lost. */
export const STALE_AFTER_MS = 400;

export class DjiRcLink {
  private writer: RcWriter | null = null;
  private reader = new DumlReader(false);
  private lastOther: string | null = null;
  private state: RcLinkState = 'off';
  private problem: string | null = null;
  private sequence = 1;
  private lastAsked = -Infinity;
  private lastSimulatorMode = -Infinity;
  private answered = true;
  private latest: RcSticks | null = null;
  private latestAt = -Infinity;
  private answers = 0;
  private otherPackets = 0;
  private recent: number[] = [];

  /** The port is being opened. */
  opening(): void {
    this.reset('opening');
  }

  /** The port is open: start asking. */
  attach(writer: RcWriter, now: number): void {
    this.reset('waiting');
    this.writer = writer;
    this.tick(now);
  }

  /** The port is closed or broken. `problem` is shown to the pilot. */
  detach(problem: string | null = null): void {
    this.reset(problem === null ? 'off' : 'failed');
    this.problem = problem;
  }

  /** Bytes that arrived from the port. */
  receive(chunk: ArrayLike<number>, now: number): void {
    if (!this.writer) {
      return;
    }
    for (const packet of this.reader.push(chunk)) {
      const sticks = parseSticks(packet);
      if (!sticks) {
        this.otherPackets++;
        this.lastOther =
          `${packet.length} bytes: ` +
          Array.from(packet.slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join(' ');
        continue;
      }
      this.latest = sticks;
      this.latestAt = now;
      this.answers++;
      this.recent.push(now);
      this.answered = true;
      this.state = 'receiving';
    }
    this.tick(now);
  }

  /** Call often (every few milliseconds): asks the next question when it is due. */
  tick(now: number): void {
    if (!this.writer) {
      return;
    }
    if (this.state === 'receiving' && now - this.latestAt > STALE_AFTER_MS) {
      this.state = 'silent';
    }
    const due = this.answered
      ? now - this.lastAsked >= ASK_EVERY_MS
      : now - this.lastAsked >= ASK_AGAIN_AFTER_MS;
    if (!due) {
      return;
    }
    if (this.state !== 'receiving' && now - this.lastSimulatorMode >= SIMULATOR_MODE_EVERY_MS) {
      this.lastSimulatorMode = now;
      this.send(simulatorModeRequest(this.nextSequence()));
    }
    this.lastAsked = now;
    this.answered = false;
    this.send(readSticksRequest(this.nextSequence()));
  }

  /** The stick positions to fly with right now, or null when there are none fresh enough. */
  sticks(now: number): RcSticks | null {
    return this.latest && now - this.latestAt <= STALE_AFTER_MS ? this.latest : null;
  }

  status(now: number): RcLinkStatus {
    while (this.recent.length > 0 && (this.recent[0] ?? 0) <= now - 1000) {
      this.recent.shift();
    }
    return {
      state: this.state,
      problem: this.problem,
      perSecond: this.recent.length,
      answers: this.answers,
      otherPackets: this.otherPackets,
      strayBytes: this.reader.discarded,
      checksumFailures: this.reader.checksumFailures,
      lastOther: this.lastOther,
      sticks: this.sticks(now),
    };
  }

  private reset(state: RcLinkState): void {
    this.writer = null;
    this.reader = new DumlReader(false);
    this.lastOther = null;
    this.state = state;
    this.problem = null;
    this.lastAsked = -Infinity;
    this.lastSimulatorMode = -Infinity;
    this.answered = true;
    this.latest = null;
    this.latestAt = -Infinity;
    this.answers = 0;
    this.otherPackets = 0;
    this.recent = [];
  }

  private nextSequence(): number {
    this.sequence = (this.sequence + 1) & 0xffff;
    return this.sequence;
  }

  private send(packet: Uint8Array): void {
    try {
      const done = this.writer?.write(packet);
      if (done instanceof Promise) {
        done.catch(() => {
          // A write that fails means the port is going away; the reader notices that.
        });
      }
    } catch {
      // As above.
    }
  }
}

/** Everything known about the link in one line, for the debug overlay and for reports. */
export function djiRcDebugText(status: RcLinkStatus): string {
  const parts = [
    status.state,
    `${status.perSecond}/s`,
    `${status.answers} answers`,
    `${status.otherPackets} other packets`,
    `${status.strayBytes} stray bytes`,
    `${status.checksumFailures} bad checksums`,
  ];
  if (status.sticks) {
    const { leftX, leftY, rightX, rightY, dial } = status.sticks;
    parts.push(
      `L ${leftX.toFixed(2)} ${leftY.toFixed(2)} R ${rightX.toFixed(2)} ${rightY.toFixed(2)} dial ${dial.toFixed(2)}`,
    );
  }
  if (status.lastOther) {
    parts.push(`last other: ${status.lastOther}`);
  }
  if (status.problem) {
    parts.push(status.problem);
  }
  return parts.join(' · ');
}

/** The line that tells the pilot about the cable link, and how to start it. */
export function djiRcLabelText(status: RcLinkStatus, supported: boolean): string {
  if (!supported) {
    return 'DJI controller by cable: not possible in this browser';
  }
  switch (status.state) {
    case 'off':
      return 'DJI controller by cable · N to connect';
    case 'opening':
      return 'DJI controller: opening the port…';
    case 'waiting':
      return status.otherPackets + status.strayBytes > 0
        ? 'DJI controller: it answers, but not with stick positions · press F2 and send what it says'
        : 'DJI controller: port open, no answer yet · N to choose another port';
    case 'receiving':
      return `DJI controller connected · ${status.perSecond} per second`;
    case 'silent':
      return 'DJI controller: no answer any more · N to connect again';
    case 'failed':
      return `DJI controller: ${status.problem ?? 'the port failed'} · N to try again`;
  }
}
