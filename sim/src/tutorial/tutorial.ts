import type { SettingsStorage } from '../core/graphicsSettings';
import type { FlightPhase } from '../drone/droneState';
import type { StickMode } from '../input/types';

/**
 * The first flight with a guide: seven small things to do, one after the other, each
 * ticked off by what the aircraft does. Plain numbers and words; the card that shows it
 * is `ui/tutorialCard.ts`. The tutorial only watches: it never flies, never pauses and
 * takes no key.
 */

/** The numbers of the tutorial. Chosen. */
export const TUTORIAL_CHOSEN = {
  /** Off the ground counts from this height above the home point, in metres. */
  offGroundM: 1,
  /** The height to climb to, in metres above the home point. */
  climbToM: 10,
  /** How far to turn, in degrees, to the left and to the right added up. */
  turnDeg: 90,
  /** How far from the home point to fly, in metres. */
  awayM: 30,
  /** How far down to tilt the camera, in degrees below level. */
  cameraDownDeg: 40,
  /** How long the closing words stay, in seconds of flight. */
  closingSeconds: 20,
} as const;

export const TUTORIAL_STEPS = [
  'takeOff',
  'climb',
  'turn',
  'forward',
  'camera',
  'home',
  'land',
] as const;
export type TutorialStep = (typeof TUTORIAL_STEPS)[number];

/** `off`: not shown. `running`: a step is asked for. `finished`: the closing words. */
export type TutorialStatus = 'off' | 'running' | 'finished';

/** What the tutorial looks at after every step of the simulation. */
export interface TutorialView {
  phase: FlightPhase;
  onGround: boolean;
  /** Metres above the home point. */
  height: number;
  /** Metres from the home point, level. */
  fromHome: number;
  /** Radians, not wrapped. */
  heading: number;
  /** Radians against the horizon; down is negative. */
  gimbalTilt: number;
}

const inTheAir = (view: TutorialView): boolean =>
  (view.phase === 'flying' || view.phase === 'returning' || view.phase === 'landing') &&
  !view.onGround;

/** The steps that need the aircraft in the air; on the ground they wait for a take-off. */
const AIR_STEPS: readonly TutorialStep[] = ['climb', 'turn', 'forward', 'camera', 'home'];

export class Tutorial {
  private state: TutorialStatus = 'off';
  private readonly done = new Set<TutorialStep>();
  private turned = 0;
  private lastHeading: number | null = null;
  private closing = 0;

  get status(): TutorialStatus {
    return this.state;
  }

  /** The step that is asked for, or null when none is. */
  get step(): TutorialStep | null {
    if (this.state !== 'running') {
      return null;
    }
    return TUTORIAL_STEPS.find((step) => !this.done.has(step)) ?? null;
  }

  /** The step's place in the list, from 1. */
  get stepNumber(): number {
    const step = this.step;
    return step ? TUTORIAL_STEPS.indexOf(step) + 1 : 0;
  }

  /** How many of the steps are ticked off. */
  get stepsDone(): number {
    return this.state === 'finished' ? TUTORIAL_STEPS.length : this.done.size;
  }

  /** True when the aircraft has to take off again before the steps go on. */
  get again(): boolean {
    return this.step === 'takeOff' && this.done.size > 0;
  }

  /** Begins at the first step. */
  start(): void {
    this.state = 'running';
    this.done.clear();
    this.turned = 0;
    this.lastHeading = null;
    this.closing = 0;
  }

  /** Ends it without the closing words: skipped, or something else has begun. */
  stop(): void {
    this.state = 'off';
  }

  /**
   * Looks at the aircraft after a step of the simulation.
   * @param dt seconds of flight since the last look
   * @returns true when what the card shows has changed
   */
  watch(view: Readonly<TutorialView>, dt: number): boolean {
    if (this.state === 'finished') {
      this.closing += dt;
      if (this.closing >= TUTORIAL_CHOSEN.closingSeconds) {
        this.state = 'off';
        return true;
      }
      return false;
    }
    if (this.state !== 'running') {
      return false;
    }
    const before = this.step;
    const againBefore = this.again;
    const flying = inTheAir(view);

    // Down again before the flight was done (a landing, a crash): take off once more.
    if (!flying && before && AIR_STEPS.includes(before) && !motorsCarry(view.phase)) {
      this.done.delete('takeOff');
      this.lastHeading = null;
    }

    if (this.step === 'turn' && flying) {
      if (this.lastHeading !== null) {
        this.turned += Math.abs(view.heading - this.lastHeading);
      }
      this.lastHeading = view.heading;
    }
    let step = this.step;
    // One look can tick off several steps: an aircraft put into a hover is off the
    // ground and high enough at once.
    for (let guard = 0; guard < TUTORIAL_STEPS.length && step; guard++) {
      if (!this.reached(step, view, flying)) {
        break;
      }
      this.done.add(step);
      if (step === 'takeOff' || step === 'climb') {
        this.turned = 0;
        this.lastHeading = view.heading;
      }
      step = this.step;
    }
    if (TUTORIAL_STEPS.every((each) => this.done.has(each))) {
      this.state = 'finished';
      this.closing = 0;
      return true;
    }
    return this.step !== before || this.again !== againBefore;
  }

  private reached(step: TutorialStep, view: Readonly<TutorialView>, flying: boolean): boolean {
    const rules = TUTORIAL_CHOSEN;
    switch (step) {
      case 'takeOff':
        return flying && view.phase === 'flying' && view.height >= rules.offGroundM;
      case 'climb':
        return flying && view.height >= rules.climbToM;
      case 'turn':
        return flying && this.turned >= (rules.turnDeg * Math.PI) / 180;
      case 'forward':
        return flying && view.fromHome >= rules.awayM;
      case 'camera':
        return flying && view.gimbalTilt <= (-rules.cameraDownDeg * Math.PI) / 180;
      case 'home':
        return view.phase === 'returning' || view.phase === 'landing';
      case 'land':
        return view.phase === 'motorsOff' && view.onGround;
    }
  }
}

const motorsCarry = (phase: FlightPhase): boolean =>
  phase === 'takingOff' || phase === 'flying' || phase === 'landing' || phase === 'returning';

/** What the pilot flies with, as far as the words of the tutorial differ. */
export type TutorialDevice = 'keyboard' | 'gamepad' | 'rc' | 'stick';

/** The device from the name of the control source in use. */
export function tutorialDevice(sourceId: string): TutorialDevice {
  if (sourceId === 'gamepad') {
    return 'gamepad';
  }
  if (sourceId === 'dji-rc') {
    return 'rc';
  }
  return sourceId === 'joystick' ? 'stick' : 'keyboard';
}

/** Which stick, and which way of it, has each control in a stick mode. */
const STICKS: Record<
  StickMode,
  Record<'climb' | 'turn' | 'forward', { stick: 'left' | 'right'; axis: 'up' | 'side' }>
> = {
  1: {
    climb: { stick: 'right', axis: 'up' },
    turn: { stick: 'left', axis: 'side' },
    forward: { stick: 'left', axis: 'up' },
  },
  2: {
    climb: { stick: 'left', axis: 'up' },
    turn: { stick: 'left', axis: 'side' },
    forward: { stick: 'right', axis: 'up' },
  },
  3: {
    climb: { stick: 'right', axis: 'up' },
    turn: { stick: 'right', axis: 'side' },
    forward: { stick: 'left', axis: 'up' },
  },
};

/** How to move one control, in the words of the device: "hold W", "left stick up". */
function moveWords(
  control: 'climb' | 'turn' | 'forward',
  device: TutorialDevice,
  stickMode: StickMode,
): string {
  if (device === 'stick') {
    return {
      climb: 'push your climb control up',
      turn: 'use your turn control',
      forward: 'push your stick forward',
    }[control];
  }
  const { stick, axis } = STICKS[stickMode][control];
  if (device === 'keyboard') {
    if (axis === 'up') {
      return stick === 'left' ? 'hold W' : 'hold the up arrow';
    }
    return stick === 'left' ? 'hold A or D' : 'hold the left or right arrow';
  }
  return `push the ${stick} stick ${axis === 'up' ? 'up' : 'to one side'}`;
}

/** The words of a step: a heading and what to do. */
export interface TutorialWords {
  heading: string;
  body: string;
}

/**
 * The words for a step, fitted to what the pilot flies with.
 * @param again true when the aircraft has to take off again in the middle
 */
export function tutorialWords(
  step: TutorialStep,
  device: TutorialDevice,
  stickMode: StickMode,
  again = false,
): TutorialWords {
  const rules = TUTORIAL_CHOSEN;
  const takeOffKey = device === 'gamepad' ? 'Press Start' : 'Press T on the keyboard';
  const homeKey = device === 'gamepad' ? 'Press Y' : 'Press H on the keyboard';
  switch (step) {
    case 'takeOff':
      return again
        ? {
            heading: 'Take off again',
            body: `${takeOffKey}. The steps go on where you were.`,
          }
        : {
            heading: 'Take off',
            body: `${takeOffKey}. The motors start and the aircraft climbs to a hover by itself.`,
          };
    case 'climb':
      return {
        heading: `Climb to ${rules.climbToM} m`,
        body:
          `To climb, ${moveWords('climb', device, stickMode)}. ` +
          'The flight display shows the height. Let go and the aircraft hovers.',
      };
    case 'turn':
      return {
        heading: 'Turn a quarter of the way round',
        body: `To turn on the spot, ${moveWords('turn', device, stickMode)}. The compass at the top turns with you.`,
      };
    case 'forward':
      return {
        heading: `Fly ${rules.awayM} m away`,
        body:
          `To fly forward, ${moveWords('forward', device, stickMode)}. ` +
          'The map shows where you are, and the yellow H where you started.',
      };
    case 'camera':
      return {
        heading: 'Tilt the camera down',
        body:
          device === 'gamepad'
            ? 'Hold the left trigger until the camera looks well down. V changes the view; the second one is the camera itself.'
            : device === 'rc'
              ? 'Turn the camera dial until the camera looks well down. V changes the view; the second one is the camera itself.'
              : 'Hold F until the camera looks well down (R tilts it up again). V changes the view; the second one is the camera itself.',
      };
    case 'home':
      return {
        heading: 'Come home',
        body: `${homeKey}: return to home. The aircraft flies back to where it started, by itself.`,
      };
    case 'land':
      return {
        heading: 'Let it land',
        body: 'It comes down over the home point and stops its motors. Wait for it, or steer: flight pause (Space) gives you the sticks back, and T lands where you are.',
      };
  }
}

/** The closing words, once every step is done. */
export const TUTORIAL_CLOSING: TutorialWords = {
  heading: 'That was the first flight',
  body: 'Press 0 for training missions, E for other places to fly, L for the time of day and the weather, and Esc for the settings. Have a good flight.',
};

/** Where it is kept that the tutorial was done or skipped. */
export const TUTORIAL_STORAGE_KEY = 'air2s-sim.tutorial';

/** True when the tutorial was done or skipped in this browser before. */
export function tutorialSeen(storage: SettingsStorage | null): boolean {
  try {
    return storage?.getItem(TUTORIAL_STORAGE_KEY) === 'seen';
  } catch {
    return false;
  }
}

/** Notes that the tutorial was done or skipped. Returns false when the browser would not keep it. */
export function markTutorialSeen(storage: SettingsStorage | null): boolean {
  try {
    storage?.setItem(TUTORIAL_STORAGE_KEY, 'seen');
    return storage !== null;
  } catch {
    return false;
  }
}

/**
 * Whether a visit begins with the tutorial.
 * @param asked what the address says (`?tutorial=1|0`), or null
 * @param seen whether it was done or skipped before
 * @param busy true when the visit begins with something else: a mission
 */
export function tutorialAtStart(asked: boolean | null, seen: boolean, busy: boolean): boolean {
  if (busy) {
    return false;
  }
  return asked ?? !seen;
}
