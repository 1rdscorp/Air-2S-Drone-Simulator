import { describe, expect, it } from 'vitest';
import { memoryStorage } from '../log/logTestKit';
import {
  markTutorialSeen,
  Tutorial,
  TUTORIAL_CHOSEN,
  TUTORIAL_STEPS,
  tutorialAtStart,
  tutorialDevice,
  tutorialSeen,
  type TutorialView,
  tutorialWords,
} from './tutorial';

const onTheGround: TutorialView = {
  phase: 'motorsOff',
  onGround: true,
  height: 0,
  fromHome: 0,
  heading: 0,
  gimbalTilt: 0,
};
const hover = (change: Partial<TutorialView> = {}): TutorialView => ({
  ...onTheGround,
  phase: 'flying',
  onGround: false,
  height: 1.2,
  ...change,
});

describe('the tutorial', () => {
  it('shows nothing until it is started', () => {
    const tutorial = new Tutorial();
    expect(tutorial.status).toBe('off');
    expect(tutorial.step).toBeNull();
    expect(tutorial.watch(hover(), 1)).toBe(false);
    tutorial.start();
    expect(tutorial.status).toBe('running');
    expect(tutorial.step).toBe('takeOff');
    expect(tutorial.stepNumber).toBe(1);
  });

  it('ticks its steps off one by one, by what the aircraft does', () => {
    const tutorial = new Tutorial();
    tutorial.start();
    expect(tutorial.watch(onTheGround, 0.1)).toBe(false);
    // The motors run and it climbs by itself: not yet off the ground.
    expect(tutorial.watch({ ...onTheGround, phase: 'takingOff' }, 0.1)).toBe(false);
    expect(tutorial.watch(hover(), 0.1)).toBe(true);
    expect(tutorial.step).toBe('climb');

    expect(tutorial.watch(hover({ height: 6 }), 0.1)).toBe(false);
    expect(tutorial.watch(hover({ height: TUTORIAL_CHOSEN.climbToM }), 0.1)).toBe(true);
    expect(tutorial.step).toBe('turn');

    // Left and right add up; a small wiggle is not enough.
    tutorial.watch(hover({ height: 10, heading: 0.4 }), 0.1);
    tutorial.watch(hover({ height: 10, heading: 0 }), 0.1);
    expect(tutorial.step).toBe('turn');
    expect(tutorial.watch(hover({ height: 10, heading: -1 }), 0.1)).toBe(true);
    expect(tutorial.step).toBe('forward');

    expect(tutorial.watch(hover({ height: 10, fromHome: 12 }), 0.1)).toBe(false);
    expect(tutorial.watch(hover({ height: 10, fromHome: 30 }), 0.1)).toBe(true);
    expect(tutorial.step).toBe('camera');

    const down = (-45 * Math.PI) / 180;
    expect(tutorial.watch(hover({ height: 10, fromHome: 30, gimbalTilt: down }), 0.1)).toBe(true);
    expect(tutorial.step).toBe('home');
    expect(tutorial.stepsDone).toBe(5);

    expect(tutorial.watch(hover({ phase: 'returning', height: 20, fromHome: 25 }), 0.1)).toBe(true);
    expect(tutorial.step).toBe('land');
    expect(tutorial.watch(hover({ phase: 'landing', height: 3 }), 0.1)).toBe(false);
    expect(tutorial.watch(onTheGround, 0.1)).toBe(true);
    expect(tutorial.status).toBe('finished');
    expect(tutorial.step).toBeNull();
    expect(tutorial.stepsDone).toBe(TUTORIAL_STEPS.length);
  });

  it('takes its closing words away after a while', () => {
    const tutorial = new Tutorial();
    tutorial.start();
    tutorial.watch(hover({ height: 12, heading: 0 }), 0.1);
    tutorial.watch(hover({ height: 12, heading: 2, fromHome: 40, gimbalTilt: -1 }), 0.1);
    tutorial.watch(hover({ phase: 'returning' }), 0.1);
    tutorial.watch(onTheGround, 0.1);
    expect(tutorial.status).toBe('finished');
    expect(tutorial.watch(onTheGround, TUTORIAL_CHOSEN.closingSeconds - 1)).toBe(false);
    expect(tutorial.watch(onTheGround, 1)).toBe(true);
    expect(tutorial.status).toBe('off');
  });

  it('ticks off several steps at once for an aircraft that is already up', () => {
    const tutorial = new Tutorial();
    tutorial.start();
    expect(tutorial.watch(hover({ height: 20 }), 0.1)).toBe(true);
    expect(tutorial.step).toBe('turn');
  });

  it('asks for a take-off again after a landing or a crash in the middle', () => {
    const tutorial = new Tutorial();
    tutorial.start();
    tutorial.watch(hover({ height: 12 }), 0.1);
    expect(tutorial.step).toBe('turn');
    expect(tutorial.again).toBe(false);
    expect(tutorial.watch({ ...onTheGround, phase: 'crashed', onGround: false }, 0.1)).toBe(true);
    expect(tutorial.step).toBe('takeOff');
    expect(tutorial.again).toBe(true);
    // What was done stays done.
    expect(tutorial.watch(hover({ height: 1.2 }), 0.1)).toBe(true);
    expect(tutorial.step).toBe('turn');
  });

  it('counts a return that lands at once, close to home', () => {
    const tutorial = new Tutorial();
    tutorial.start();
    tutorial.watch(hover({ height: 12, heading: 0 }), 0.1);
    tutorial.watch(hover({ height: 12, heading: 2, fromHome: 40, gimbalTilt: -1 }), 0.1);
    expect(tutorial.step).toBe('home');
    tutorial.watch(hover({ phase: 'landing', height: 8 }), 0.1);
    expect(tutorial.step).toBe('land');
  });

  it('stops when told to', () => {
    const tutorial = new Tutorial();
    tutorial.start();
    tutorial.stop();
    expect(tutorial.status).toBe('off');
    expect(tutorial.watch(hover(), 0.1)).toBe(false);
  });
});

describe('the words of the tutorial', () => {
  it('name the keys of the keyboard in each stick mode', () => {
    expect(tutorialWords('climb', 'keyboard', 2).body).toContain('hold W');
    expect(tutorialWords('climb', 'keyboard', 1).body).toContain('hold the up arrow');
    expect(tutorialWords('forward', 'keyboard', 2).body).toContain('hold the up arrow');
    expect(tutorialWords('forward', 'keyboard', 3).body).toContain('hold W');
    expect(tutorialWords('turn', 'keyboard', 3).body).toContain('left or right arrow');
    expect(tutorialWords('turn', 'keyboard', 2).body).toContain('hold A or D');
  });

  it('name the sticks and buttons of a gamepad and of the DJI controller', () => {
    expect(tutorialWords('takeOff', 'gamepad', 2).body).toContain('Press Start');
    expect(tutorialWords('climb', 'gamepad', 2).body).toContain('push the left stick up');
    expect(tutorialWords('turn', 'rc', 2).body).toContain('push the left stick to one side');
    expect(tutorialWords('camera', 'gamepad', 2).body).toContain('left trigger');
    expect(tutorialWords('camera', 'rc', 2).body).toContain('camera dial');
    expect(tutorialWords('home', 'gamepad', 2).body).toContain('Press Y');
    // The DJI controller has no buttons here: the keyboard's are named.
    expect(tutorialWords('takeOff', 'rc', 2).body).toContain('Press T on the keyboard');
  });

  it('have something for every step and every device', () => {
    for (const step of TUTORIAL_STEPS) {
      for (const device of ['keyboard', 'gamepad', 'rc', 'stick'] as const) {
        const words = tutorialWords(step, device, 2);
        expect(words.heading.length).toBeGreaterThan(3);
        expect(words.body.length).toBeGreaterThan(20);
      }
    }
    expect(tutorialWords('takeOff', 'keyboard', 2, true).heading).toBe('Take off again');
  });

  it('tell the devices apart by the name of the control source', () => {
    expect(tutorialDevice('keyboard')).toBe('keyboard');
    expect(tutorialDevice('gamepad')).toBe('gamepad');
    expect(tutorialDevice('dji-rc')).toBe('rc');
    expect(tutorialDevice('joystick')).toBe('stick');
  });
});

describe('whether a visit begins with the tutorial', () => {
  it('does on the first visit only', () => {
    const storage = memoryStorage();
    expect(tutorialSeen(storage)).toBe(false);
    expect(tutorialAtStart(null, tutorialSeen(storage), false)).toBe(true);
    expect(markTutorialSeen(storage)).toBe(true);
    expect(tutorialSeen(storage)).toBe(true);
    expect(tutorialAtStart(null, tutorialSeen(storage), false)).toBe(false);
    expect(markTutorialSeen(null)).toBe(false);
    expect(tutorialSeen(null)).toBe(false);
  });

  it('follows the address, and never begins next to a mission', () => {
    expect(tutorialAtStart(true, true, false)).toBe(true);
    expect(tutorialAtStart(false, false, false)).toBe(false);
    expect(tutorialAtStart(true, false, true)).toBe(false);
  });
});
