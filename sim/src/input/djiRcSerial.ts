import type { DjiRcLink } from './djiRcLink';

/**
 * The browser's side of the cable link: finds the controller's serial port (Web Serial),
 * opens it, and passes bytes between the port and the `DjiRcLink`.
 */

/** The parts of the browser's serial port that are used here. */
export interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  /** Sets the control lines of the port. Not every port has them. */
  setSignals?(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
}

/** The parts of `navigator.serial` that are used here. */
export interface SerialLike {
  /** Lets the pilot choose a port. Only allowed in answer to a key press or a click. */
  requestPort(): Promise<SerialPortLike>;
  /** The ports the pilot has chosen before. */
  getPorts(): Promise<SerialPortLike[]>;
}

/** Speed of the port. It is a USB port underneath, so the number hardly matters. */
const BAUD_RATE = 115200;
/** How often the link is given the time, so it can ask its next question, in milliseconds. */
const TICK_MS = 5;

export function browserSerial(): SerialLike | null {
  const serial = (navigator as unknown as { serial?: SerialLike }).serial;
  return serial ?? null;
}

function reasonOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/no port selected|cancel/i.test(text)) {
    return 'no port was chosen';
  }
  if (/failed to open|access denied|in use|already open/i.test(text)) {
    return 'the port could not be opened (is DJI Assistant 2 or another program using it?)';
  }
  return text || 'the port failed';
}

/** Keeps one controller connected. */
export class DjiRcSerial {
  private port: SerialPortLike | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Counts the connections, so that an old one that ends late does not disturb a new one. */
  private generation = 0;

  constructor(
    private readonly link: DjiRcLink,
    private readonly serial: SerialLike | null,
    private readonly now: () => number = () => performance.now(),
  ) {}

  get supported(): boolean {
    return this.serial !== null;
  }

  /** Lets the pilot choose the controller's port and connects to it. Needs a key press or a click. */
  async connect(): Promise<void> {
    if (!this.serial) {
      return;
    }
    await this.disconnect();
    let port: SerialPortLike;
    try {
      port = await this.serial.requestPort();
    } catch (error) {
      this.link.detach(reasonOf(error));
      return;
    }
    await this.open(port);
  }

  /** Connects again to a port the pilot chose on an earlier visit, if there is exactly one. */
  async reconnect(): Promise<void> {
    if (!this.serial || this.port) {
      return;
    }
    try {
      const ports = await this.serial.getPorts();
      const only = ports.length === 1 ? ports[0] : undefined;
      if (only) {
        await this.open(only);
      }
    } catch {
      // Nothing remembered, or not allowed: the pilot connects by hand.
    }
  }

  async disconnect(): Promise<void> {
    this.generation++;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const port = this.port;
    this.port = null;
    this.link.detach();
    try {
      await port?.close();
    } catch {
      // It was closed already, or its streams are still locked; either way it is gone for us.
    }
  }

  private async open(port: SerialPortLike): Promise<void> {
    const generation = ++this.generation;
    this.link.opening();
    try {
      await port.open({ baudRate: BAUD_RATE });
    } catch (error) {
      if (generation === this.generation) {
        this.link.detach(reasonOf(error));
      }
      return;
    }
    try {
      // "A program is listening." The community tools' serial library raises both lines
      // when it opens a port, and some devices wait for that before they talk.
      await port.setSignals?.({ dataTerminalReady: true, requestToSend: true });
    } catch {
      // A port without control lines: nothing to raise.
    }
    const writer = port.writable?.getWriter();
    const reader = port.readable?.getReader();
    if (!writer || !reader || generation !== this.generation) {
      this.link.detach('the port cannot be read');
      return;
    }
    this.port = port;
    this.link.attach({ write: (bytes) => writer.write(bytes) }, this.now());
    this.timer = setInterval(() => {
      this.link.tick(this.now());
    }, TICK_MS);

    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done || generation !== this.generation) {
          break;
        }
        this.link.receive(value, this.now());
      }
    } catch {
      // The cable was pulled or the controller switched off.
    } finally {
      reader.releaseLock();
      writer.releaseLock();
    }
    if (generation === this.generation) {
      // The port ended by itself.
      if (this.timer !== null) {
        clearInterval(this.timer);
        this.timer = null;
      }
      this.port = null;
      this.link.detach('the cable was unplugged or the controller switched off');
      try {
        await port.close();
      } catch {
        // Gone already.
      }
    }
  }
}
