import { AUTO_NAMES } from '../drone/autoFlight';
import type { FlightEvent } from '../drone/flightEvents';

/**
 * Messages the simulator says out loud, as the app of a camera drone does: "Taking off",
 * "Low battery", "Returning to home".
 *
 * The words are spoken by the browser's own voice (speech synthesis); there are no
 * recordings. `promptForEvent` has the words, `Speaker` decides what is said when, and is
 * given the browser's voice as a part, so both are tested without a loudspeaker.
 */

export interface Prompt {
  /** The words, as they are spoken. */
  text: string;
  /** An urgent prompt cuts off whatever is being said. */
  urgent: boolean;
}

const say = (text: string): Prompt => ({ text, urgent: false });
const warn = (text: string): Prompt => ({ text, urgent: true });

const MODE_NAMES = { C: 'Cine', N: 'Normal', S: 'Sport' } as const;

/**
 * What is said for a flight event, or null for an event that is not spoken. Short, plain
 * words: the display has the details. What already has a sound of its own that says
 * enough (the obstacle beeps, a knock on the ground) is not spoken.
 */
export function promptForEvent(event: FlightEvent): Prompt | null {
  switch (event.type) {
    case 'homePointSet':
      return say('Home point set');
    case 'takeoffStarted':
      return say('Taking off');
    case 'landingStarted':
      return say('Landing');
    case 'landingCancelled':
      return say('Landing cancelled');
    case 'landed':
      return say('Landed');
    case 'motorsCut':
      return warn('Motors stopped');
    case 'crashed':
      return warn('Crashed');
    case 'inWater':
      return warn('In the water');
    case 'modeChanged':
      return say(`${MODE_NAMES[event.mode ?? 'N']} mode`);
    case 'controlLost':
      return warn('Controller disconnected');
    case 'controlRestored':
      return say('Controller connected');
    case 'highWind':
      return warn('High wind. Fly with care');
    case 'windTooStrong':
      return warn('Wind too strong. Come lower');
    case 'returnStarted':
      return say('Returning to home');
    case 'batteryReturnStarted':
      return warn('Low battery. Returning to home');
    case 'returnCancelled':
      return say('Return to home cancelled');
    case 'homeReached':
      return say('Home point reached. Landing');
    case 'batteryLow':
      return warn('Low battery');
    case 'batteryReturnSoon':
      return warn('Battery only just enough to return to home');
    case 'batteryLanding':
      return warn('Battery critically low. Landing');
    case 'batteryEmpty':
      return warn('Battery empty');
    case 'takeoffRefused':
      return warn('Battery too low to take off');
    case 'obstacleRound':
      return say('Going round');
    case 'obstacleOver':
      return say('Climbing over');
    case 'signalWeak':
      return warn('Weak signal');
    case 'signalLost':
      return warn('Signal lost');
    case 'signalRestored':
      return say('Signal restored');
    case 'failsafeReturn':
      return warn('Returning to home');
    case 'failsafeLanding':
      return warn('Landing');
    case 'heightLimit':
      return say('Maximum height reached');
    case 'distanceLimit':
      return say('Maximum distance reached');
    case 'autoStarted':
      return say(event.auto ? AUTO_NAMES[event.auto] : 'Automatic flight');
    case 'autoFinished':
      return say('Shot complete');
    case 'autoStopped':
      return say(event.auto === 'cruise' ? 'Cruise control off' : 'Stopped');
    case 'autoBlocked':
      return warn('Stopped. Cannot go on from here');
    case 'autoRefused':
      // The display says why.
      return null;
    case 'motorsStarted':
    case 'motorsStopped':
    case 'takeoffComplete':
    case 'takeoffStopped':
    case 'liftedOff':
    case 'touchedDown':
    case 'hitGround':
    case 'backAtStart':
    case 'windEased':
    case 'batteryReturnDeclined':
    case 'failsafeHover':
    case 'obstacleAhead':
    case 'obstacleBehind':
    case 'obstacleAbove':
      return null;
  }
}

/** The browser's voice, as much of it as the speaker needs. */
export interface SpeechParts {
  /** Says the words, after whatever is still being said. */
  speak(text: string, volume: number): void;
  /** Stops at once and forgets what was waiting. */
  cancel(): void;
  /** True while something is being said. */
  speaking(): boolean;
  /** True while something waits to be said. */
  pending(): boolean;
}

export const VOICE_TUNING = {
  /** How fast the voice speaks; 1 is the browser's usual pace. */
  rate: 1.08,
  pitch: 1,
  /** The same words are not said twice within this many seconds. */
  repeatRest: 4,
} as const;

/**
 * The browser's own speech, or null where it has none. It speaks English with the first
 * English voice the machine has; which voice that is differs from machine to machine.
 */
export function browserSpeech(): SpeechParts | null {
  const scope = globalThis as unknown as {
    speechSynthesis?: SpeechSynthesis;
    SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance;
  };
  const synth = scope.speechSynthesis;
  const Utterance = scope.SpeechSynthesisUtterance;
  if (!synth || !Utterance) {
    return null;
  }
  const englishVoice = (): SpeechSynthesisVoice | null => {
    const voices = synth.getVoices();
    return (
      voices.find((voice) => voice.lang === 'en-US' && voice.localService) ??
      voices.find((voice) => voice.lang.toLowerCase().startsWith('en')) ??
      null
    );
  };
  return {
    speak(text, volume) {
      const utterance = new Utterance(text);
      utterance.lang = 'en-US';
      const voice = englishVoice();
      if (voice) {
        utterance.voice = voice;
      }
      utterance.rate = VOICE_TUNING.rate;
      utterance.pitch = VOICE_TUNING.pitch;
      utterance.volume = volume;
      synth.speak(utterance);
    },
    cancel: () => {
      synth.cancel();
    },
    speaking: () => synth.speaking,
    pending: () => synth.pending,
  };
}

/** What the voice is doing, for the sound label and for tests. */
export interface VoiceSnapshot {
  /** False where the browser cannot speak. */
  available: boolean;
  /** The pilot's choice: spoken messages on or off. */
  enabled: boolean;
  /** The most recent words handed to the browser's voice, oldest first. */
  spoken: string[];
}

const MAX_PROMPTS_REMEMBERED = 20;

/**
 * Says prompts with the browser's voice, one after the other and never in a pile: an
 * urgent prompt cuts off what is being said, an ordinary one waits its turn behind at
 * most the one being said, and gives way if something already waits. Nothing is said
 * before the first key press or click (browsers do not allow it), while the sound is
 * silenced, or with the voice switched off; what comes then is not kept for later.
 */
export class Speaker {
  private readonly parts: SpeechParts | null;
  private volume: number;
  private enabledValue: boolean;
  private unlocked = false;
  private silenced = false;
  private lastText = '';
  private lastAt = Number.NEGATIVE_INFINITY;
  private readonly spoken: string[] = [];

  /**
   * @param parts the browser's voice, or null where there is none
   * @param options whether the voice starts switched on, and how loud it is, 0 to 1
   */
  constructor(parts: SpeechParts | null, options: { enabled: boolean; volume: number }) {
    this.parts = parts;
    this.enabledValue = options.enabled;
    this.volume = Math.min(Math.max(options.volume, 0), 1);
  }

  /** How loud the voice is, 0 to 1, from now on. */
  setVolume(value: number): void {
    this.volume = Math.min(Math.max(value, 0), 1);
  }

  get available(): boolean {
    return this.parts !== null;
  }

  get enabled(): boolean {
    return this.enabledValue;
  }

  set enabled(value: boolean) {
    this.enabledValue = value;
    if (!value) {
      this.parts?.cancel();
    }
  }

  /** Call from the first key press or click: from then on the browser lets it speak. */
  unlock(): void {
    this.unlocked = true;
  }

  /** Silent while the sound is: muted, paused, or the page is in the background. */
  setSilenced(silenced: boolean): void {
    if (silenced !== this.silenced) {
      this.silenced = silenced;
      if (silenced) {
        this.parts?.cancel();
      }
    }
  }

  /**
   * Says a prompt, if it may be said now.
   * @param now seconds on any steady clock, to keep the same words from being repeated
   * @returns whether the words were handed to the browser's voice
   */
  say(prompt: Prompt, now: number): boolean {
    const parts = this.parts;
    if (!parts || !this.enabledValue || !this.unlocked || this.silenced) {
      return false;
    }
    if (prompt.text === this.lastText && now - this.lastAt < VOICE_TUNING.repeatRest) {
      return false;
    }
    if (prompt.urgent) {
      parts.cancel();
    } else if (parts.pending()) {
      // Something already waits behind what is being said: this one would come too late.
      return false;
    }
    parts.speak(prompt.text, this.volume);
    this.lastText = prompt.text;
    this.lastAt = now;
    this.spoken.push(prompt.text);
    if (this.spoken.length > MAX_PROMPTS_REMEMBERED) {
      this.spoken.shift();
    }
    return true;
  }

  snapshot(): VoiceSnapshot {
    return { available: this.available, enabled: this.enabledValue, spoken: [...this.spoken] };
  }
}
