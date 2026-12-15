import { describe, expect, it } from 'vitest';
import { FLIGHT_PHASES } from '../drone/droneState';
import { AUTO_KINDS } from '../drone/autoFlight';
import {
  AUTO_KEYS,
  autoLabelText,
  autoStatusText,
  flightStatusText,
  PHASE_LABELS,
  returnButtonNames,
  takeoffButtonName,
} from './flightStatus';

describe('flightStatusText', () => {
  it('tells the pilot how to take off when the motors are off', () => {
    expect(flightStatusText('motorsOff', true, 'N', 'T')).toBe('Motors off · press T to take off');
  });

  it('says the aircraft is falling when the motors are off in the air', () => {
    expect(flightStatusText('motorsOff', false, 'N', 'T')).toBe('Motors stopped · falling');
  });

  it('offers both ways to lift off when the motors are running on the ground', () => {
    expect(flightStatusText('idle', true, 'N', 'T')).toBe(
      'Motors on · press T to take off, or push the throttle up',
    );
  });

  it('shows the flight mode and how to land while flying', () => {
    expect(flightStatusText('flying', false, 'N', 'T')).toBe(
      'Flying · Normal mode · press T to land',
    );
    expect(flightStatusText('flying', false, 'C', 'T')).toContain('Cine mode');
    expect(flightStatusText('flying', false, 'S', 'T')).toContain('Sport mode');
  });

  it('shows take-off and landing in progress', () => {
    expect(flightStatusText('takingOff', false, 'N', 'T')).toBe('Taking off…');
    expect(flightStatusText('landing', false, 'N', 'T')).toBe('Landing… · press T to cancel');
  });

  it('names the button of the device in use', () => {
    expect(flightStatusText('motorsOff', true, 'N', 'Start')).toContain('press Start to');
  });

  it('says so when the aircraft is in the water', () => {
    expect(flightStatusText('crashed', true, 'N', 'T')).toBe(
      'Crashed · back at the start in a moment',
    );
    expect(flightStatusText('crashed', false, 'N', 'T', true)).toBe(
      'In the water · back at the start in a moment',
    );
  });

  it('has a text for every phase', () => {
    for (const phase of FLIGHT_PHASES) {
      expect(flightStatusText(phase, phase !== 'flying', 'N', 'T').length).toBeGreaterThan(5);
      expect(PHASE_LABELS[phase].length).toBeGreaterThan(3);
    }
  });
});

describe('takeoffButtonName', () => {
  it('is T on the keyboard and Start on a gamepad', () => {
    expect(takeoffButtonName('keyboard')).toBe('T');
    expect(takeoffButtonName('gamepad')).toBe('Start');
    expect(takeoffButtonName('ble-bridge')).toBe('the take-off button');
  });
});

describe('takeoffButtonName with a flight stick', () => {
  it("names the stick's own button when it has one, and the T key when it has not", () => {
    expect(takeoffButtonName('joystick', true)).toBe('the take-off button');
    expect(takeoffButtonName('joystick', false)).toBe('T');
    expect(takeoffButtonName('gamepad', true)).toBe('Start');
  });
});

describe('battery and return to home in the status line', () => {
  it('says how far it is to home and how to stop the return', () => {
    expect(flightStatusText('returning', false, 'N', 'T', false, { distance: 412.4 })).toBe(
      'Returning to home · 412 m to go · press H to cancel',
    );
    expect(
      flightStatusText('returning', false, 'S', 'Start', false, { distance: 8, rthButton: 'Y' }),
    ).toBe('Returning to home · 8 m to go · press Y to cancel');
  });

  it('counts down to the return the battery asks for, and says how to stay out', () => {
    expect(flightStatusText('flying', false, 'N', 'T', false, { returnIn: 6.2 })).toBe(
      'Low battery · returning to home in 7 s · press Space to stay out',
    );
    expect(
      flightStatusText('flying', false, 'N', 'T', false, { returnIn: 0.01, pauseButton: 'B' }),
    ).toBe('Low battery · returning to home in 1 s · press B to stay out');
    expect(flightStatusText('flying', false, 'N', 'T', false, { returnIn: 0 })).toBe(
      'Flying · Normal mode · press T to land',
    );
  });

  it('says that a landing forced by the battery cannot be stopped', () => {
    expect(flightStatusText('landing', false, 'N', 'T', false, { landingForced: true })).toBe(
      'Battery critically low · landing · it can be steered, not stopped',
    );
    expect(flightStatusText('landing', false, 'N', 'T')).toBe('Landing… · press T to cancel');
  });

  it('says on the ground that the battery is too low, and what helps', () => {
    expect(flightStatusText('motorsOff', true, 'N', 'T', false, { batteryTooLow: true })).toBe(
      'Battery too low to fly · Backspace fits a full one',
    );
    expect(flightStatusText('idle', true, 'N', 'T', false, { batteryTooLow: true })).toContain(
      'battery too low to fly',
    );
    // In the air it is the landing that matters, not this.
    expect(flightStatusText('motorsOff', false, 'N', 'T', false, { batteryTooLow: true })).toBe(
      'Motors stopped · falling',
    );
  });

  it('names the buttons of the device in use', () => {
    expect(returnButtonNames('keyboard')).toEqual({ rth: 'H', pause: 'Space' });
    expect(returnButtonNames('gamepad')).toEqual({ rth: 'Y', pause: 'B' });
    // A flight stick or a DJI controller on a cable: the keyboard does it.
    expect(returnButtonNames('joystick')).toEqual({ rth: 'H', pause: 'Space' });
  });
});

describe('the status line without the controller', () => {
  const lost = { unheard: 'signal' as const, distance: 412.4 };

  it('counts down to what the aircraft will do about a lost signal', () => {
    expect(flightStatusText('flying', false, 'N', 'T', false, { ...lost, failsafeIn: 3.2 })).toBe(
      'Signal lost · hovering · returning to home in 4 s',
    );
    expect(
      flightStatusText('flying', false, 'N', 'T', false, {
        ...lost,
        failsafeIn: 0.4,
        failsafe: 'land',
      }),
    ).toBe('Signal lost · hovering · landing in 1 s');
  });

  it('says that it only hovers when that was chosen, or when it has already acted', () => {
    expect(
      flightStatusText('flying', false, 'N', 'T', false, {
        ...lost,
        failsafeIn: 3,
        failsafe: 'hover',
      }),
    ).toBe('Signal lost · hovering until it is back');
    expect(flightStatusText('flying', false, 'N', 'T', false, { ...lost, failsafeIn: 0 })).toBe(
      'Signal lost · hovering until it is back',
    );
  });

  it('offers no button while nothing the pilot presses is heard', () => {
    expect(flightStatusText('returning', false, 'N', 'T', false, lost)).toBe(
      'Signal lost · returning to home · 412 m to go',
    );
    expect(flightStatusText('landing', false, 'N', 'T', false, lost)).toBe('Signal lost · landing');
    // The battery's landing says what it always says.
    expect(
      flightStatusText('landing', false, 'N', 'T', false, { ...lost, landingForced: true }),
    ).toBe('Battery critically low · landing · it can be steered, not stopped');
  });

  it('names a controller that is gone as that', () => {
    expect(
      flightStatusText('flying', false, 'N', 'T', false, { unheard: 'controller', failsafeIn: 6 }),
    ).toBe('Controller not connected · hovering · returning to home in 6 s');
    expect(
      flightStatusText('returning', false, 'N', 'T', false, {
        unheard: 'controller',
        distance: 80,
      }),
    ).toBe('Controller not connected · returning to home · 80 m to go');
  });

  it('is the usual line once the signal is back', () => {
    expect(flightStatusText('returning', false, 'N', 'T', false, { distance: 80 })).toBe(
      'Returning to home · 80 m to go · press H to cancel',
    );
  });
});

describe('automatic flights in the status line', () => {
  const circle = { kind: 'circle', back: false, progress: 0.62 } as const;

  it('says how far a shot has come and how to stop it', () => {
    expect(flightStatusText('flying', false, 'N', 'T', false, { auto: circle })).toBe(
      'Circle · 62 % · press Space to stop',
    );
    expect(
      flightStatusText('flying', false, 'N', 'Start', false, { auto: circle, pauseButton: 'B' }),
    ).toBe('Circle · 62 % · press B to stop');
    expect(autoStatusText({ kind: 'helix', back: true, progress: 1 }, 'Space')).toBe(
      'Helix · flying back to the start · press Space to stop',
    );
    expect(autoStatusText({ kind: 'rocket', back: false, progress: 1.4 }, 'Space')).toBe(
      'Rocket · 100 % · press Space to stop',
    );
  });

  it('says what the sticks do in an orbit and in cruise control', () => {
    expect(autoStatusText({ kind: 'orbit', back: false, progress: 1 }, 'Space')).toBe(
      'Orbit · roll: speed · pitch: distance · throttle: height · press Space to stop',
    );
    expect(autoStatusText({ kind: 'cruise', back: false, progress: 1 }, 'Space')).toBe(
      'Cruise control · the sticks add to what is held · press Space to stop',
    );
  });

  it('does not say "hovering" of a shot that goes on without a signal', () => {
    expect(
      flightStatusText('flying', false, 'N', 'T', false, {
        auto: circle,
        unheard: 'signal',
        failsafeIn: 4,
      }),
    ).toBe('Signal lost · circle goes on · returning to home in 4 s');
    expect(
      flightStatusText('flying', false, 'N', 'T', false, {
        auto: circle,
        unheard: 'signal',
        failsafe: 'hover',
      }),
    ).toBe('Signal lost · circle goes on');
  });

  it('leaves the low battery countdown in front', () => {
    expect(
      flightStatusText('flying', false, 'N', 'T', false, { auto: circle, returnIn: 7 }),
    ).toContain('returning to home in 7 s');
  });

  it('names the keys in the corner label, or the flight that is flown', () => {
    const idle = autoLabelText(null);
    for (const kind of AUTO_KINDS) {
      expect(idle).toContain(`${AUTO_KEYS[kind]} `);
    }
    expect(idle).toBe('Auto: 4 pull away · 5 rocket · 6 circle · 7 helix · 8 orbit · 9 cruise');
    expect(autoLabelText('pullAway')).toBe('Auto: pull away · Space to stop');
  });
});
