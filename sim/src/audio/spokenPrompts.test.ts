import { describe, expect, it } from 'vitest';
import { FLIGHT_EVENT_TYPES } from '../drone/flightEvents';
import {
  type Prompt,
  promptForEvent,
  Speaker,
  type SpeechParts,
  VOICE_TUNING,
} from './spokenPrompts';

describe('what is said for a flight event', () => {
  it('is short, plain words without marks a voice would stumble over', () => {
    let spoken = 0;
    for (const type of FLIGHT_EVENT_TYPES) {
      const prompt = promptForEvent({ type });
      if (!prompt) {
        continue;
      }
      spoken += 1;
      expect(prompt.text).toMatch(/^[A-Z][A-Za-z. ]+$/);
      expect(prompt.text.split(' ').length).toBeLessThanOrEqual(8);
      expect(prompt.text.endsWith('.')).toBe(false);
    }
    expect(spoken).toBeGreaterThan(25);
  });

  it('says the main moments of a flight', () => {
    expect(promptForEvent({ type: 'takeoffStarted' })?.text).toBe('Taking off');
    expect(promptForEvent({ type: 'landingStarted' })?.text).toBe('Landing');
    expect(promptForEvent({ type: 'homePointSet' })?.text).toBe('Home point set');
    expect(promptForEvent({ type: 'returnStarted' })?.text).toBe('Returning to home');
    expect(promptForEvent({ type: 'heightLimit', limit: 120 })?.text).toBe(
      'Maximum height reached',
    );
  });

  it('names an automatic flight as it begins, and says how it ended', () => {
    expect(promptForEvent({ type: 'autoStarted', auto: 'pullAway' })?.text).toBe('Pull away');
    expect(promptForEvent({ type: 'autoStarted', auto: 'cruise' })?.text).toBe('Cruise control');
    expect(promptForEvent({ type: 'autoFinished', auto: 'helix' })?.text).toBe('Shot complete');
    expect(promptForEvent({ type: 'autoStopped', auto: 'orbit' })?.text).toBe('Stopped');
    expect(promptForEvent({ type: 'autoStopped', auto: 'cruise' })?.text).toBe(
      'Cruise control off',
    );
    expect(promptForEvent({ type: 'autoBlocked', auto: 'rocket' })?.urgent).toBe(true);
    // Why one did not begin is on the display.
    expect(promptForEvent({ type: 'autoRefused', auto: 'orbit', reason: 'tooLow' })).toBeNull();
  });

  it('names the flight mode', () => {
    expect(promptForEvent({ type: 'modeChanged', mode: 'C' })?.text).toBe('Cine mode');
    expect(promptForEvent({ type: 'modeChanged', mode: 'N' })?.text).toBe('Normal mode');
    expect(promptForEvent({ type: 'modeChanged', mode: 'S' })?.text).toBe('Sport mode');
  });

  it('warnings are urgent, news is not', () => {
    for (const type of [
      'batteryLow',
      'batteryLanding',
      'signalLost',
      'windTooStrong',
      'crashed',
    ] as const) {
      expect(promptForEvent({ type })?.urgent).toBe(true);
    }
    for (const type of ['takeoffStarted', 'landed', 'signalRestored', 'returnStarted'] as const) {
      expect(promptForEvent({ type })?.urgent).toBe(false);
    }
  });

  it('leaves out what is heard another way', () => {
    for (const type of [
      'obstacleAhead',
      'obstacleBehind',
      'obstacleAbove',
      'touchedDown',
      'motorsStarted',
    ] as const) {
      expect(promptForEvent({ type })).toBeNull();
    }
  });
});

/** A stand-in for the browser's voice: it keeps what it was asked to say. */
function voice() {
  const log: string[] = [];
  const state = { speaking: false, pending: false };
  const parts: SpeechParts = {
    speak: (text, volume) => {
      log.push(`say "${text}" at ${volume}`);
      if (state.speaking) {
        state.pending = true;
      }
      state.speaking = true;
    },
    cancel: () => {
      log.push('cancel');
      state.speaking = false;
      state.pending = false;
    },
    speaking: () => state.speaking,
    pending: () => state.pending,
  };
  /** The voice has finished what it was saying; what waited is being said now. */
  const finish = (): void => {
    state.speaking = state.pending;
    state.pending = false;
  };
  return { parts, log, state, finish };
}

const NEWS: Prompt = { text: 'Taking off', urgent: false };
const MORE: Prompt = { text: 'Normal mode', urgent: false };
const WARNING: Prompt = { text: 'Low battery', urgent: true };

function speaker(parts: SpeechParts | null, enabled = true): Speaker {
  const made = new Speaker(parts, { enabled, volume: 0.7 });
  made.unlock();
  return made;
}

describe('the speaker', () => {
  it('says nothing before the first key press or click', () => {
    const { parts, log } = voice();
    const quiet = new Speaker(parts, { enabled: true, volume: 0.7 });
    expect(quiet.say(NEWS, 0)).toBe(false);
    expect(log).toEqual([]);
    quiet.unlock();
    expect(quiet.say(NEWS, 1)).toBe(true);
    expect(log).toEqual(['say "Taking off" at 0.7']);
  });

  it('says nothing where the browser has no voice, and says so', () => {
    const mute = speaker(null);
    expect(mute.available).toBe(false);
    expect(mute.say(NEWS, 0)).toBe(false);
    expect(mute.snapshot()).toEqual({ available: false, enabled: true, spoken: [] });
  });

  it('lets one prompt wait behind the one being said, and no more', () => {
    const { parts, log, finish } = voice();
    const talker = speaker(parts);
    expect(talker.say(NEWS, 0)).toBe(true);
    expect(talker.say(MORE, 0.1)).toBe(true);
    // A third would come far too late.
    expect(talker.say({ text: 'Landing', urgent: false }, 0.2)).toBe(false);
    expect(log).toEqual(['say "Taking off" at 0.7', 'say "Normal mode" at 0.7']);
    finish();
    expect(talker.say({ text: 'Landing', urgent: false }, 2)).toBe(true);
    expect(talker.snapshot().spoken).toEqual(['Taking off', 'Normal mode', 'Landing']);
  });

  it('a warning cuts off whatever is being said', () => {
    const { parts, log } = voice();
    const talker = speaker(parts);
    talker.say(NEWS, 0);
    talker.say(MORE, 0.1);
    expect(talker.say(WARNING, 0.2)).toBe(true);
    expect(log.slice(-2)).toEqual(['cancel', 'say "Low battery" at 0.7']);
  });

  it('does not say the same words twice in a row at once', () => {
    const { parts, finish } = voice();
    const talker = speaker(parts);
    expect(talker.say(WARNING, 10)).toBe(true);
    finish();
    expect(talker.say(WARNING, 10 + VOICE_TUNING.repeatRest - 0.5)).toBe(false);
    expect(talker.say(WARNING, 10 + VOICE_TUNING.repeatRest + 0.5)).toBe(true);
    // Other words in between, and they may be said again at once.
    finish();
    expect(talker.say(NEWS, 16)).toBe(true);
    finish();
    expect(talker.say(WARNING, 16.5)).toBe(true);
  });

  it('is silent while the sound is, and stops in the middle of a word', () => {
    const { parts, log } = voice();
    const talker = speaker(parts);
    talker.say(NEWS, 0);
    talker.setSilenced(true);
    expect(log.at(-1)).toBe('cancel');
    expect(talker.say(MORE, 1)).toBe(false);
    // Told again that it is silent, it does not cancel again.
    talker.setSilenced(true);
    expect(log.filter((line) => line === 'cancel')).toHaveLength(1);
    talker.setSilenced(false);
    expect(talker.say(MORE, 2)).toBe(true);
    // What came while it was silent is not said afterwards.
    expect(talker.snapshot().spoken).toEqual(['Taking off', 'Normal mode']);
  });

  it('can be switched off and on', () => {
    const { parts, log } = voice();
    const talker = speaker(parts, false);
    expect(talker.enabled).toBe(false);
    expect(talker.say(NEWS, 0)).toBe(false);
    talker.enabled = true;
    expect(talker.say(NEWS, 1)).toBe(true);
    talker.enabled = false;
    expect(log.at(-1)).toBe('cancel');
    expect(talker.say(WARNING, 2)).toBe(false);
    expect(talker.snapshot()).toEqual({ available: true, enabled: false, spoken: ['Taking off'] });
  });

  it('remembers only the latest prompts', () => {
    const { parts, finish } = voice();
    const talker = speaker(parts);
    for (let index = 0; index < 30; index++) {
      talker.say({ text: `Prompt ${index}`, urgent: false }, index * 10);
      finish();
    }
    const { spoken } = talker.snapshot();
    expect(spoken).toHaveLength(20);
    expect(spoken.at(-1)).toBe('Prompt 29');
  });

  it('keeps the loudness within what a voice can have', () => {
    const { parts, log } = voice();
    const loud = new Speaker(parts, { enabled: true, volume: 3 });
    loud.unlock();
    loud.say(NEWS, 0);
    expect(log).toEqual(['say "Taking off" at 1']);
  });
});
