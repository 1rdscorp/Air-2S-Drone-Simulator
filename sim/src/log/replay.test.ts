import { describe, expect, it } from 'vitest';
import { madeUpFlight } from './logTestKit';
import { formatReplaySpeed, Replay, REPLAY_SPEEDS } from './replay';

describe('playing a flight back', () => {
  it('plays nothing at first', () => {
    const replay = new Replay();
    expect(replay.active).toBe(false);
    expect(replay.frame()).toBeNull();
    expect(replay.duration).toBe(0);
    replay.advance(5);
    replay.toggle();
    expect(replay.time).toBe(0);
    expect(replay.playing).toBe(false);
  });

  it('begins at the start, playing, as fast as it was flown', () => {
    const replay = new Replay();
    replay.start(madeUpFlight('a', 10));
    expect(replay).toMatchObject({ active: true, time: 0, playing: true, speed: 1, duration: 10 });
    replay.advance(2.5);
    expect(replay.time).toBe(2.5);
    expect(replay.frame()).toMatchObject({ time: 2.5, z: -12.5, y: 2.5, phase: 'flying' });
  });

  it('goes faster and slower through its speeds, and no further', () => {
    const replay = new Replay();
    replay.start(madeUpFlight('a', 100));
    replay.changeSpeed(1);
    expect(replay.speed).toBe(2);
    replay.advance(3);
    expect(replay.time).toBe(6);
    for (let i = 0; i < 10; i += 1) {
      replay.changeSpeed(1);
    }
    expect(replay.speed).toBe(REPLAY_SPEEDS[REPLAY_SPEEDS.length - 1]);
    for (let i = 0; i < 10; i += 1) {
      replay.changeSpeed(-1);
    }
    expect(replay.speed).toBe(REPLAY_SPEEDS[0]);
    replay.advance(4);
    expect(replay.time).toBe(7);
  });

  it('finds the next speed from one that is none of its own', () => {
    const replay = new Replay();
    replay.start(madeUpFlight('a'));
    replay.speed = 3;
    replay.changeSpeed(1);
    expect(replay.speed).toBe(8);
    replay.speed = 3;
    replay.changeSpeed(-1);
    expect(replay.speed).toBe(2);
    replay.speed = 100;
    replay.changeSpeed(-1);
    expect(replay.speed).toBe(4);
  });

  it('stands still when stopped, and goes on when asked', () => {
    const replay = new Replay();
    replay.start(madeUpFlight('a', 10));
    replay.advance(1);
    replay.toggle();
    replay.advance(5);
    expect(replay.time).toBe(1);
    replay.toggle();
    replay.advance(1);
    expect(replay.time).toBe(2);
  });

  it('stops at the end of the flight and begins again when asked to play', () => {
    const replay = new Replay();
    replay.start(madeUpFlight('a', 10));
    replay.advance(60);
    expect(replay).toMatchObject({ time: 10, playing: false, atEnd: true });
    expect(replay.frame()).toMatchObject({ time: 10, z: -50 });
    replay.toggle();
    expect(replay).toMatchObject({ time: 0, playing: true });
  });

  it('jumps to a moment, never beyond the flight', () => {
    const replay = new Replay();
    replay.start(madeUpFlight('a', 10));
    replay.seek(4);
    expect(replay.time).toBe(4);
    replay.seek(-3);
    expect(replay.time).toBe(0);
    replay.seek(99);
    expect(replay.time).toBe(10);
    replay.seek(Number.NaN);
    expect(replay.time).toBe(0);
    // A jump does not stop it.
    expect(replay.playing).toBe(true);
  });

  it('does not run backwards on a clock that does', () => {
    const replay = new Replay();
    replay.start(madeUpFlight('a', 10));
    replay.advance(3);
    replay.advance(-2);
    expect(replay.time).toBe(3);
  });

  it('forgets the flight when it is stopped for good', () => {
    const replay = new Replay();
    replay.start(madeUpFlight('a', 10));
    replay.advance(3);
    replay.stop();
    expect(replay).toMatchObject({ active: false, time: 0, playing: false, recording: null });
    expect(replay.frame()).toBeNull();
  });

  it('names a speed', () => {
    expect(formatReplaySpeed(1)).toBe('1×');
    expect(formatReplaySpeed(0.25)).toBe('0.25×');
  });
});
