import { describe, expect, it } from 'vitest';
import {
  buildPacket,
  DumlReader,
  headerChecksum,
  packetChecksum,
  parseSticks,
  readSticksRequest,
  simulatorModeRequest,
  STICK_REPLY_LENGTH,
  stickReply,
} from './duml';

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(' ');

/** The request the community tools send, byte for byte, with sequence number 0x34eb. */
const KNOWN_REQUEST = '55 0d 04 33 0a 06 eb 34 40 06 01 74 24';

describe('DUML packets', () => {
  it('builds the stick request exactly as the tools that are known to work', () => {
    expect(hex(readSticksRequest(0x34eb))).toBe(KNOWN_REQUEST);
  });

  it('has both checksums right for that request', () => {
    const bytes = KNOWN_REQUEST.split(' ').map((pair) => parseInt(pair, 16));

    expect(headerChecksum(bytes, 3)).toBe(0x33);
    expect(packetChecksum(bytes, 11)).toBe(0x2474);
  });

  it('builds the simulator mode request: one more byte, the same addresses', () => {
    const packet = simulatorModeRequest(7);

    expect(packet).toHaveLength(14);
    expect(Array.from(packet.slice(0, 3))).toEqual([0x55, 14, 0x04]);
    expect(Array.from(packet.slice(4, 12))).toEqual([0x0a, 0x06, 7, 0, 0x40, 0x06, 0x24, 0x01]);
    expect(packet[3]).toBe(headerChecksum(packet, 3));
    expect(packet[12]! | (packet[13]! << 8)).toBe(packetChecksum(packet, 12));
  });

  it('refuses a packet that would not fit the length field', () => {
    expect(() =>
      buildPacket({
        sender: 1,
        receiver: 2,
        sequence: 0,
        type: 0,
        set: 0,
        id: 0,
        payload: new Uint8Array(1011),
      }),
    ).toThrow(/longer/);
  });
});

describe('stick answers', () => {
  const sticks = { leftX: -0.5, leftY: 1, rightX: 0.25, rightY: -1, dial: 0.5 };

  it('are 38 bytes long and carry the five controls', () => {
    const reply = stickReply(sticks);
    const read = parseSticks(reply);

    expect(reply).toHaveLength(STICK_REPLY_LENGTH);
    expect(read?.leftX).toBeCloseTo(-0.5, 2);
    expect(read?.leftY).toBe(1);
    expect(read?.rightX).toBeCloseTo(0.25, 2);
    expect(read?.rightY).toBe(-1);
    expect(read?.dial).toBeCloseTo(0.5, 2);
  });

  it('hold each control as a number from 364 to 1684, 1024 in the middle, low byte first', () => {
    const reply = stickReply({ leftX: 0, leftY: -1, rightX: 1, rightY: 0, dial: 0 });
    const raw = (at: number): number => reply[at]! | (reply[at + 1]! << 8);

    expect(raw(13)).toBe(1684); // right stick, left / right
    expect(raw(16)).toBe(1024); // right stick, up / down
    expect(raw(19)).toBe(364); // left stick, up / down
    expect(raw(22)).toBe(1024); // left stick, left / right
    expect(raw(25)).toBe(1024); // the dial
  });

  it('never read a control as more than full travel', () => {
    const reply = stickReply({ leftX: 0, leftY: 0, rightX: 0, rightY: 0, dial: 0 });
    reply[13] = 0xff;
    reply[14] = 0x0f; // 4095: far beyond the end stop

    expect(parseSticks(reply)?.rightX).toBe(1);
  });

  it('are not read out of a packet that is something else', () => {
    expect(parseSticks(readSticksRequest(1))).toBeNull();
    const other = buildPacket({
      sender: 6,
      receiver: 10,
      sequence: 0,
      type: 0x80,
      set: 0x06,
      id: 0x24, // the answer to "simulator mode"
      payload: new Uint8Array(25),
    });
    expect(other).toHaveLength(STICK_REPLY_LENGTH);
    expect(parseSticks(other)).toBeNull();
  });
});

describe('finding packets in the stream', () => {
  const a = stickReply({ leftX: 0.1, leftY: 0.2, rightX: 0.3, rightY: 0.4, dial: 0 }, 1);
  const b = stickReply({ leftX: -1, leftY: -1, rightX: 1, rightY: 1, dial: 1 }, 2);

  it('finds packets that arrive whole, several at once', () => {
    const reader = new DumlReader();
    const found = reader.push(Uint8Array.from([...a, ...b]));

    expect(found.map(hex)).toEqual([hex(a), hex(b)]);
    expect(reader.packets).toBe(2);
    expect(reader.discarded).toBe(0);
  });

  it('puts a packet together that arrives in pieces of any size', () => {
    const stream = [...a, ...b];
    for (const piece of [1, 2, 3, 5, 7, 37, 40]) {
      const reader = new DumlReader();
      const found: Uint8Array[] = [];
      for (let at = 0; at < stream.length; at += piece) {
        found.push(...reader.push(stream.slice(at, at + piece)));
      }
      expect(found.map(hex), `pieces of ${piece}`).toEqual([hex(a), hex(b)]);
    }
  });

  it('skips noise between packets, start marks that are none included', () => {
    const reader = new DumlReader();
    const noise = [0x00, 0x55, 0x55, 0x0d, 0x04, 0x99, 0xff, 0x55];
    const found = reader.push(Uint8Array.from([...noise, ...a, 0x12, 0x34, ...b]));

    expect(found.map(hex)).toEqual([hex(a), hex(b)]);
    expect(reader.discarded).toBe(noise.length + 2);
  });

  it('throws away a packet that was damaged on the way, and goes on with the next', () => {
    const reader = new DumlReader();
    const damaged = Uint8Array.from(a);
    damaged[20] = (damaged[20] ?? 0) ^ 0xff;
    const found = reader.push(Uint8Array.from([...damaged, ...b]));

    expect(found.map(hex)).toEqual([hex(b)]);
    expect(reader.packets).toBe(1);
  });

  it('can hand out a packet with a wrong second checksum, when told not to be strict', () => {
    const reader = new DumlReader(false);
    const damaged = Uint8Array.from(a);
    damaged[damaged.length - 2] = (damaged[damaged.length - 2] ?? 0) ^ 0x01;
    const found = reader.push(Uint8Array.from([...damaged, ...b]));

    expect(found.map(hex)).toEqual([hex(damaged), hex(b)]);
    expect(reader.checksumFailures).toBe(1);
    // A wrong header checksum is never let through: that is how packets are found at all.
    const noHeader = Uint8Array.from(a);
    noHeader[3] = (noHeader[3] ?? 0) ^ 0x01;
    expect(new DumlReader(false).push(noHeader)).toEqual([]);
  });

  it('waits for the rest of a packet rather than giving up on it', () => {
    const reader = new DumlReader();

    expect(reader.push(a.slice(0, 20))).toEqual([]);
    expect(reader.push(a.slice(20, 37))).toEqual([]);
    expect(reader.push(a.slice(37)).map(hex)).toEqual([hex(a)]);
  });
});
