/**
 * DUML: the packet format DJI devices use on their USB serial port. Only the small part
 * needed to ask a remote controller for its stick positions is here.
 *
 * Nothing of this is published by DJI. It follows open community tools that read the
 * RC-N1 this way (see docs/PLAN.md, Sources) and is checked against a request frame taken
 * from them. A packet looks like this:
 *
 *   0      0x55, the start mark
 *   1-2    length of the whole packet (10 bits) and the protocol version (6 bits, here 1)
 *   3      checksum of bytes 0 to 2
 *   4, 5   sender and receiver
 *   6-7    sequence number
 *   8      command type
 *   9, 10  command set and command id
 *   11...  payload
 *   last 2 checksum of everything before them
 *
 * Numbers of more than one byte have the low byte first.
 */

const START = 0x55;
const VERSION = 1;
/** Bytes of a packet that are not payload. */
export const DUML_OVERHEAD = 13;
/** The length field has ten bits. */
const MAX_LENGTH = 0x3ff;

/** Who is talking: a PC program, and the remote controller it talks to. */
const PC = 0x0a;
const REMOTE_CONTROLLER = 0x06;
/** Command type "request, answer wanted", and the command set of remote controllers. */
const REQUEST = 0x40;
const RC_COMMANDS = 0x06;
const CMD_READ_STICKS = 0x01;
const CMD_SIMULATOR_MODE = 0x24;

function table(make: (value: number) => number): Uint16Array {
  const out = new Uint16Array(256);
  for (let i = 0; i < 256; i++) {
    out[i] = make(i);
  }
  return out;
}

/** The checksum tables: the common 8-bit "Maxim" and 16-bit "X.25" ones, bit-reversed. */
const CRC8_TABLE = table((value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++) {
    crc = crc & 1 ? (crc >>> 1) ^ 0x8c : crc >>> 1;
  }
  return crc;
});
const CRC16_TABLE = table((value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++) {
    crc = crc & 1 ? (crc >>> 1) ^ 0x8408 : crc >>> 1;
  }
  return crc;
});
/** DJI starts its checksums from these values rather than from zero. */
const CRC8_SEED = 0x77;
const CRC16_SEED = 0x3692;

/** Checksum of the first `length` bytes, as used for the packet header. */
export function headerChecksum(bytes: ArrayLike<number>, length: number): number {
  let crc = CRC8_SEED;
  for (let i = 0; i < length; i++) {
    crc = CRC8_TABLE[((bytes[i] ?? 0) ^ crc) & 0xff] ?? 0;
  }
  return crc;
}

/** Checksum of the first `length` bytes, as used for the whole packet. */
export function packetChecksum(bytes: ArrayLike<number>, length: number): number {
  let crc = CRC16_SEED;
  for (let i = 0; i < length; i++) {
    crc = (crc >>> 8) ^ (CRC16_TABLE[((bytes[i] ?? 0) ^ crc) & 0xff] ?? 0);
  }
  return crc;
}

export interface DumlCommand {
  sender: number;
  receiver: number;
  sequence: number;
  type: number;
  set: number;
  id: number;
  payload?: ArrayLike<number>;
}

/** Builds one packet, checksums included. */
export function buildPacket(command: DumlCommand): Uint8Array {
  const payload = command.payload ?? [];
  const length = DUML_OVERHEAD + payload.length;
  if (length > MAX_LENGTH) {
    throw new Error(`A DUML packet cannot be longer than ${MAX_LENGTH} bytes`);
  }
  const packet = new Uint8Array(length);
  packet[0] = START;
  packet[1] = length & 0xff;
  packet[2] = (length >> 8) | (VERSION << 2);
  packet[3] = headerChecksum(packet, 3);
  packet[4] = command.sender;
  packet[5] = command.receiver;
  packet[6] = command.sequence & 0xff;
  packet[7] = (command.sequence >> 8) & 0xff;
  packet[8] = command.type;
  packet[9] = command.set;
  packet[10] = command.id;
  for (let i = 0; i < payload.length; i++) {
    packet[11 + i] = payload[i] ?? 0;
  }
  const crc = packetChecksum(packet, length - 2);
  packet[length - 2] = crc & 0xff;
  packet[length - 1] = crc >> 8;
  return packet;
}

/** "Send me your stick positions." */
export function readSticksRequest(sequence: number): Uint8Array {
  return buildPacket({
    sender: PC,
    receiver: REMOTE_CONTROLLER,
    sequence,
    type: REQUEST,
    set: RC_COMMANDS,
    id: CMD_READ_STICKS,
  });
}

/**
 * "A simulator is listening." Without it the controller answers only slowly. It is what
 * DJI's own simulator software sends.
 */
export function simulatorModeRequest(sequence: number): Uint8Array {
  return buildPacket({
    sender: PC,
    receiver: REMOTE_CONTROLLER,
    sequence,
    type: REQUEST,
    set: RC_COMMANDS,
    id: CMD_SIMULATOR_MODE,
    payload: [1],
  });
}

/**
 * Finds whole packets in the bytes that arrive from the serial port. Bytes come in
 * pieces of any size, and other traffic or noise may lie between packets; only packets
 * whose two checksums are right are passed on.
 */
export class DumlReader {
  private buffer: number[] = [];
  /** Packets handed out, and bytes thrown away as not part of any good packet. */
  packets = 0;
  discarded = 0;
  /** Packets handed out although their second checksum was wrong (only when not strict). */
  checksumFailures = 0;

  /**
   * @param strict when false, a packet with a good header is handed out even if the
   *   checksum over the whole packet is wrong. The tools this follows check neither, and
   *   it is not known for certain that every controller fills in the second one the same way.
   */
  constructor(private readonly strict = true) {}

  /** Takes in a piece of the stream and returns the packets completed by it. */
  push(chunk: ArrayLike<number>): Uint8Array[] {
    for (let i = 0; i < chunk.length; i++) {
      this.buffer.push(chunk[i] ?? 0);
    }
    const found: Uint8Array[] = [];
    for (;;) {
      const start = this.buffer.indexOf(START);
      if (start < 0) {
        this.discarded += this.buffer.length;
        this.buffer = [];
        break;
      }
      if (start > 0) {
        this.discarded += start;
        this.buffer.splice(0, start);
      }
      if (this.buffer.length < 4) {
        break; // the header is not complete yet
      }
      const length = (this.buffer[1] ?? 0) | (((this.buffer[2] ?? 0) & 0x03) << 8);
      const headerGood =
        length >= DUML_OVERHEAD && headerChecksum(this.buffer, 3) === this.buffer[3];
      if (!headerGood) {
        // Not a packet after all: this 0x55 was something else. Look on from the next byte.
        this.discarded++;
        this.buffer.shift();
        continue;
      }
      if (this.buffer.length < length) {
        break; // the rest is still on its way
      }
      const crc = packetChecksum(this.buffer, length - 2);
      const given = (this.buffer[length - 2] ?? 0) | ((this.buffer[length - 1] ?? 0) << 8);
      if (crc !== given) {
        if (this.strict) {
          this.discarded++;
          this.buffer.shift();
          continue;
        }
        this.checksumFailures++;
      }
      found.push(Uint8Array.from(this.buffer.slice(0, length)));
      this.buffer.splice(0, length);
      this.packets++;
    }
    return found;
  }
}

/** The controls of a DJI remote controller as it reports them, each from -1 to 1. */
export interface RcSticks {
  /** Right is positive, pushed away from the pilot is positive. */
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  /** The camera dial under the left index finger. */
  dial: number;
}

/** A stick answer is this long, and its values lie between these numbers. */
export const STICK_REPLY_LENGTH = 38;
const RAW_CENTRE = 1024;
const RAW_TRAVEL = 660; // 364 at one end, 1684 at the other

function control(packet: Uint8Array, at: number): number {
  const raw = (packet[at] ?? 0) | ((packet[at + 1] ?? 0) << 8);
  return Math.min(Math.max((raw - RAW_CENTRE) / RAW_TRAVEL, -1), 1);
}

/**
 * Reads the stick positions out of a packet, or returns null if the packet is something
 * else. Where each control sits in the answer was found by trying, by the authors of the
 * community tools.
 */
export function parseSticks(packet: Uint8Array): RcSticks | null {
  const isStickAnswer =
    packet.length === STICK_REPLY_LENGTH &&
    packet[9] === RC_COMMANDS &&
    packet[10] === CMD_READ_STICKS;
  if (!isStickAnswer) {
    return null;
  }
  return {
    rightX: control(packet, 13),
    rightY: control(packet, 16),
    leftY: control(packet, 19),
    leftX: control(packet, 22),
    dial: control(packet, 25),
  };
}

/** Makes a stick answer as a controller would send it. For tests and for trying things out. */
export function stickReply(sticks: RcSticks, sequence = 0): Uint8Array {
  const payload = new Uint8Array(STICK_REPLY_LENGTH - DUML_OVERHEAD);
  const put = (at: number, value: number): void => {
    const raw = Math.round(RAW_CENTRE + Math.min(Math.max(value, -1), 1) * RAW_TRAVEL);
    payload[at - 11] = raw & 0xff;
    payload[at - 10] = raw >> 8;
  };
  put(13, sticks.rightX);
  put(16, sticks.rightY);
  put(19, sticks.leftY);
  put(22, sticks.leftX);
  put(25, sticks.dial);
  return buildPacket({
    sender: REMOTE_CONTROLLER,
    receiver: PC,
    sequence,
    type: 0x80, // an answer
    set: RC_COMMANDS,
    id: CMD_READ_STICKS,
    payload,
  });
}
