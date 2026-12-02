import { describe, expect, it } from 'vitest';
import {
  ASK_AGAIN_AFTER_MS,
  ASK_EVERY_MS,
  djiRcDebugText,
  djiRcLabelText,
  DjiRcLink,
  STALE_AFTER_MS,
} from './djiRcLink';
import { DjiRcSource } from './djiRcSource';
import { buildPacket, stickReply } from './duml';
import type { ControlSource } from './types';

const CENTRED = { leftX: 0, leftY: 0, rightX: 0, rightY: 0, dial: 0 };

/** A link with a stand-in for the port that keeps what was written to it. */
function make() {
  const link = new DjiRcLink();
  const written: Uint8Array[] = [];
  const writer = {
    write: (bytes: Uint8Array) => {
      written.push(bytes);
    },
  };
  /** The command ids of what was written: 0x24 simulator mode, 0x01 "send your sticks". */
  const asked = (): number[] => written.map((packet) => packet[10] ?? -1);
  return { link, written, writer, asked };
}

describe('the conversation with the controller', () => {
  it('is off until a port is opened', () => {
    const { link } = make();

    expect(link.status(0)).toMatchObject({ state: 'off', sticks: null, answers: 0 });
    link.tick(10);
    link.receive(stickReply(CENTRED), 20); // nothing is listening
    expect(link.status(30).state).toBe('off');
  });

  it('tells the controller a simulator is listening, then asks for the sticks', () => {
    const { link, writer, asked } = make();
    link.opening();
    expect(link.status(0).state).toBe('opening');

    link.attach(writer, 1000);

    expect(asked()).toEqual([0x24, 0x01]);
    expect(link.status(1000).state).toBe('waiting');
  });

  it('asks again as soon as it has an answer, but not more than about 66 times a second', () => {
    const { link, writer, asked } = make();
    link.attach(writer, 0);

    link.receive(stickReply(CENTRED), 4); // the answer comes quickly
    expect(asked().filter((id) => id === 0x01)).toHaveLength(1); // too soon to ask again
    link.tick(ASK_EVERY_MS - 1);
    expect(asked().filter((id) => id === 0x01)).toHaveLength(1);
    link.tick(ASK_EVERY_MS);
    expect(asked().filter((id) => id === 0x01)).toHaveLength(2);

    // A slow answer: the next question goes out with it.
    link.receive(stickReply(CENTRED), ASK_EVERY_MS + 40);
    expect(asked().filter((id) => id === 0x01)).toHaveLength(3);
  });

  it('asks again when no answer comes, and tells of the simulator again now and then', () => {
    const { link, writer, asked } = make();
    link.attach(writer, 0);

    link.tick(ASK_AGAIN_AFTER_MS - 1);
    expect(asked()).toEqual([0x24, 0x01]);
    link.tick(ASK_AGAIN_AFTER_MS);
    expect(asked()).toEqual([0x24, 0x01, 0x01]);
    for (let now = 0; now <= 2100; now += 5) {
      link.tick(now);
    }
    expect(asked().filter((id) => id === 0x24)).toHaveLength(2);
    expect(link.status(2100).state).toBe('waiting');
  });

  it('gives a new sequence number to every question', () => {
    const { link, writer, written } = make();
    link.attach(writer, 0);
    link.tick(200);
    link.tick(400);
    const numbers = written.map((packet) => (packet[6] ?? 0) | ((packet[7] ?? 0) << 8));

    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it('reads the sticks out of the answers and counts them', () => {
    const { link, writer } = make();
    link.attach(writer, 0);

    link.receive(stickReply({ leftX: 0, leftY: 1, rightX: -0.5, rightY: 0, dial: 0 }), 10);

    expect(link.status(10)).toMatchObject({ state: 'receiving', answers: 1, perSecond: 1 });
    expect(link.sticks(10)?.leftY).toBe(1);
    expect(link.sticks(10)?.rightX).toBeCloseTo(-0.5, 2);
  });

  it('measures how many answers arrive per second', () => {
    const { link, writer } = make();
    link.attach(writer, 0);
    for (let now = 20; now <= 3000; now += 20) {
      link.receive(stickReply(CENTRED), now);
    }

    expect(link.status(3000).perSecond).toBe(50);
    expect(link.status(3600).perSecond).toBe(20); // they stopped 0.6 s ago
  });

  it('takes an answer that arrives in pieces, and ignores packets that are something else', () => {
    const { link, writer } = make();
    link.attach(writer, 0);
    const reply = stickReply({ ...CENTRED, rightY: 1 });
    const other = buildPacket({
      sender: 6,
      receiver: 10,
      sequence: 1,
      type: 0x80,
      set: 6,
      id: 0x24,
    });

    link.receive(other, 5);
    link.receive(reply.slice(0, 11), 6);
    expect(link.sticks(6)).toBeNull();
    link.receive(reply.slice(11), 7);

    expect(link.sticks(7)?.rightY).toBe(1);
    expect(link.status(7)).toMatchObject({ answers: 1, otherPackets: 1, strayBytes: 0 });
  });

  it('does not fly with old news: after 0.4 s of silence the sticks are gone', () => {
    const { link, writer } = make();
    link.attach(writer, 0);
    link.receive(stickReply({ ...CENTRED, leftY: 1 }), 10);

    expect(link.sticks(10 + STALE_AFTER_MS)).not.toBeNull();
    expect(link.sticks(11 + STALE_AFTER_MS)).toBeNull();
    link.tick(11 + STALE_AFTER_MS);
    expect(link.status(11 + STALE_AFTER_MS)).toMatchObject({ state: 'silent', sticks: null });

    // And it comes back by itself when the controller answers again.
    link.receive(stickReply(CENTRED), 2000);
    expect(link.status(2000).state).toBe('receiving');
  });

  it('forgets everything when the port goes, and says why', () => {
    const { link, writer, written } = make();
    link.attach(writer, 0);
    link.receive(stickReply(CENTRED), 10);

    link.detach('the cable was unplugged');
    const count = written.length;
    link.tick(500);

    expect(link.status(500)).toMatchObject({
      state: 'failed',
      problem: 'the cable was unplugged',
      sticks: null,
      answers: 0,
    });
    expect(written).toHaveLength(count); // nothing more is written
    link.detach();
    expect(link.status(600)).toMatchObject({ state: 'off', problem: null });
  });

  it('is not upset by a port that refuses to be written to', () => {
    const link = new DjiRcLink();

    expect(() => {
      link.attach({ write: () => Promise.reject(new Error('gone')) }, 0);
      link.attach(
        {
          write: () => {
            throw new Error('gone');
          },
        },
        0,
      );
    }).not.toThrow();
  });
});

describe('the label', () => {
  const status = (
    state: Parameters<typeof djiRcLabelText>[0]['state'],
    problem: string | null = null,
  ) => ({
    state,
    problem,
    perSecond: 62,
    answers: 0,
    otherPackets: 0,
    strayBytes: 0,
    checksumFailures: 0,
    lastOther: null,
    sticks: null,
  });

  it('says how to connect, how the link is doing, and what went wrong', () => {
    expect(djiRcLabelText(status('off'), true)).toBe('DJI controller by cable · N to connect');
    expect(djiRcLabelText(status('opening'), true)).toContain('opening');
    expect(djiRcLabelText(status('waiting'), true)).toContain('no answer yet');
    expect(djiRcLabelText(status('receiving'), true)).toBe(
      'DJI controller connected · 62 per second',
    );
    expect(djiRcLabelText(status('silent'), true)).toContain('no answer any more');
    expect(djiRcLabelText(status('failed', 'no port was chosen'), true)).toBe(
      'DJI controller: no port was chosen · N to try again',
    );
  });

  it('asks for a report when the controller answers with something else', () => {
    expect(djiRcLabelText({ ...status('waiting'), otherPackets: 12 }, true)).toContain(
      'not with stick positions',
    );
  });

  it('says so where the browser cannot do it', () => {
    expect(djiRcLabelText(status('off'), false)).toContain('not possible in this browser');
  });
});

describe('finding out what an unknown controller does', () => {
  it('uses an answer whose second checksum is not as expected, and counts it', () => {
    const { link, writer } = make();
    link.attach(writer, 0);
    const reply = stickReply({ ...CENTRED, leftY: 1 });
    reply[reply.length - 1] = (reply[reply.length - 1] ?? 0) ^ 0xff;

    link.receive(reply, 10);

    expect(link.sticks(10)?.leftY).toBe(1);
    expect(link.status(10)).toMatchObject({ answers: 1, checksumFailures: 1 });
  });

  it('keeps the start of the last packet that was not a stick answer', () => {
    const { link, writer } = make();
    link.attach(writer, 0);
    const other = buildPacket({
      sender: 6,
      receiver: 10,
      sequence: 1,
      type: 0x80,
      set: 6,
      id: 0x24,
    });

    link.receive(other, 5);

    expect(link.status(5).lastOther).toBe(
      '13 bytes: 55 0d 04 33 06 0a 01 00 80 06 24 ' + hexTail(other),
    );
  });

  it('puts everything into one line for a report', () => {
    const { link, writer } = make();
    link.attach(writer, 0);
    link.receive(stickReply({ leftX: 0, leftY: 1, rightX: -0.5, rightY: 0, dial: 0.25 }), 10);

    expect(djiRcDebugText(link.status(10))).toBe(
      'receiving · 1/s · 1 answers · 0 other packets · 0 stray bytes · 0 bad checksums · ' +
        'L 0.00 1.00 R -0.50 0.00 dial 0.25',
    );
    link.detach('the cable was unplugged');
    expect(djiRcDebugText(link.status(20))).toContain('failed');
    expect(djiRcDebugText(link.status(20))).toContain('the cable was unplugged');
  });
});

/** The last two bytes of a packet as hex. */
function hexTail(packet: Uint8Array): string {
  return Array.from(packet.slice(11), (byte) => byte.toString(16).padStart(2, '0')).join(' ');
}

describe('the controller as a control source', () => {
  it('is not there until stick positions arrive', () => {
    const { link } = make();
    const source = new DjiRcSource(link);

    expect(source.poll(0)).toBeNull();
    expect(source.connected).toBe(false);
  });

  it('reports the two sticks and the dial, and no buttons', () => {
    const { link, writer } = make();
    const source = new DjiRcSource(link);
    link.attach(writer, 0);
    link.receive(stickReply({ leftX: -1, leftY: 0.5, rightX: 1, rightY: -0.5, dial: 1 }), 10);

    const controls = source.poll(20);

    expect(source.connected).toBe(true);
    expect(controls?.leftX).toBe(-1);
    expect(controls?.leftY).toBeCloseTo(0.5, 2);
    expect(controls?.rightX).toBe(1);
    expect(controls?.rightY).toBeCloseTo(-0.5, 2);
    expect(controls?.gimbal).toBe(1);
    expect(controls?.mode).toBeNull();
    expect(controls?.buttons).toEqual({});
    expect((source as ControlSource).stickMode).toBeUndefined(); // the pilot's stick mode applies
  });

  it('is lost when the answers stop: the aircraft then hovers, as with the real link', () => {
    const { link, writer } = make();
    const source = new DjiRcSource(link);
    link.attach(writer, 0);
    link.receive(stickReply({ ...CENTRED, rightY: 1 }), 10);

    expect(source.poll(100)).not.toBeNull();
    expect(source.poll(1000)).toBeNull();
    expect(source.connected).toBe(false);
  });
});
