import type { AutoKind } from '../drone/autoFlight';

/** Simulation speeds that the − and = keys step through. */
export const TIME_SCALE_PRESETS = [0.1, 0.25, 0.5, 1, 2, 4, 8] as const;

const SLOWEST_PRESET = Math.min(...TIME_SCALE_PRESETS);
const FASTEST_PRESET = Math.max(...TIME_SCALE_PRESETS);

/** The next slower (direction -1) or faster (direction 1) preset from the current speed. */
export function nextTimeScale(current: number, direction: 1 | -1): number {
  const tolerance = 1e-9;
  if (direction === 1) {
    const faster = TIME_SCALE_PRESETS.filter((preset) => preset > current + tolerance);
    return faster.length > 0 ? Math.min(...faster) : FASTEST_PRESET;
  }
  const slower = TIME_SCALE_PRESETS.filter((preset) => preset < current - tolerance);
  return slower.length > 0 ? Math.max(...slower) : SLOWEST_PRESET;
}

/** The keys of the automatic flights, by their place on the keyboard. */
const AUTO_KEY_CODES = {
  Digit4: 'pullAway',
  Digit5: 'rocket',
  Digit6: 'circle',
  Digit7: 'helix',
  Digit8: 'orbit',
  Digit9: 'cruise',
} as const satisfies Record<string, AutoKind>;

export interface DebugActions {
  toggleOverlay(): void;
  toggleStickMonitor(): void;
  /** Switch to the next camera view. */
  nextCamera(): void;
  togglePause(): void;
  /** Advance one simulation step. Only called while paused. */
  stepOnce(): void;
  changeSpeed(direction: 1 | -1): void;
  /** Put the aircraft back where it started. */
  resetFlight(): void;
  /** Switch the sound on or off. */
  toggleSound(): void;
  /** Spoken messages on or off. */
  toggleVoice(): void;
  /** Open the flight stick setup. */
  openJoystickSetup(): void;
  /** Open the list of places to fly. */
  openWorldMenu(): void;
  /** Open the time of day panel. */
  openTimeMenu(): void;
  /** Open the graphics settings. */
  openQualityMenu(): void;
  /** Open the list of training missions. */
  openMissionMenu(): void;
  /** The map: small, large, off. */
  nextMap(): void;
  /** Open the flight log. */
  openFlightLog(): void;
  openSettings(): void;
  /** Connect a DJI remote controller that is plugged in by cable. */
  connectDjiRc(): void;
  /** The next choice for the obstacle sensors: brake, bypass, off. */
  nextAvoidance(): void;
  /** The next height limit: 120 m, 250 m, 500 m. */
  nextHeightLimit(): void;
  /** The drone camera's zoom: one step in (1) or out (-1). */
  changeZoom(direction: 1 | -1): void;
  /** The drone camera's exposure compensation: one step brighter (1) or darker (-1). */
  changeExposure(direction: 1 | -1): void;
  /** The next kind of grid lines: off, thirds, thirds with diagonals. */
  nextGrid(): void;
  /** Hide or show everything that lies on top of the picture. */
  toggleCleanView(): void;
  /** Ask for an automatic flight; asking for the one that is flown stops it. */
  startAuto(kind: AutoKind): void;
  isPaused(): boolean;
}

/**
 * Keyboard shortcuts for everything that is not flying: the view, the sound and the debug
 * tools. Keys are matched by position on the keyboard (`event.code`), so they are the
 * same on every keyboard layout.
 *
 *   ` or F2   show / hide the overlay
 *   I         show / hide the stick monitor
 *   V         next camera view
 *   M         sound on / off
 *   J         flight stick setup
 *   E         places to fly
 *   L         time of day
 *   G         graphics settings
 *   N         DJI controller by cable
 *   O         obstacle sensing: brake, bypass, off
 *   [ and ]   drone camera: zoom out / in
 *   ; and '   drone camera: darker / brighter (exposure compensation; hold to go on)
 *   Y         drone camera: grid lines
 *   U         clean view: nothing on top of the picture
 *   4 to 9    automatic flights: pull away, rocket, circle, helix, orbit, cruise control
 *   0         training missions
 *   Tab       the map: small, large, off
 *   /         the flight log
 *   P         pause / resume
 *   .         one step forward (while paused; hold to keep stepping)
 *   − and =   slower / faster
 *   Backspace put the aircraft back at the start
 *
 * @returns a function that removes the shortcuts again
 */
export function bindDebugKeys(target: Window, actions: DebugActions): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const element = event.target;
    if (
      element instanceof HTMLElement &&
      (element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName))
    ) {
      return;
    }

    switch (event.code) {
      case 'Backquote':
      case 'F2':
        if (!event.repeat) {
          actions.toggleOverlay();
        }
        break;
      case 'KeyI':
        if (!event.repeat) {
          actions.toggleStickMonitor();
        }
        break;
      case 'KeyV':
        if (!event.repeat) {
          actions.nextCamera();
        }
        break;
      case 'KeyM':
        if (!event.repeat) {
          actions.toggleSound();
        }
        break;
      case 'Comma':
        if (!event.repeat) {
          actions.toggleVoice();
        }
        break;
      case 'KeyJ':
        if (!event.repeat) {
          actions.openJoystickSetup();
        }
        break;
      case 'KeyE':
        if (!event.repeat) {
          actions.openWorldMenu();
        }
        break;
      case 'KeyL':
        if (!event.repeat) {
          actions.openTimeMenu();
        }
        break;
      case 'KeyG':
        if (!event.repeat) {
          actions.openQualityMenu();
        }
        break;
      case 'KeyN':
        if (!event.repeat) {
          actions.connectDjiRc();
        }
        break;
      case 'Digit0':
      case 'Numpad0':
        if (!event.repeat) {
          actions.openMissionMenu();
        }
        break;
      case 'Tab':
        if (!event.repeat) {
          actions.nextMap();
        }
        break;
      case 'Slash':
      case 'NumpadDivide':
        if (!event.repeat) {
          actions.openFlightLog();
        }
        break;
      case 'Escape':
        if (!event.repeat) {
          actions.openSettings();
        }
        break;
      case 'KeyO':
        if (!event.repeat) {
          actions.nextAvoidance();
        }
        break;
      case 'KeyQ':
        if (!event.repeat) {
          actions.nextHeightLimit();
        }
        break;
      case 'BracketLeft':
        if (!event.repeat) {
          actions.changeZoom(-1);
        }
        break;
      case 'BracketRight':
        if (!event.repeat) {
          actions.changeZoom(1);
        }
        break;
      case 'Semicolon':
        actions.changeExposure(-1);
        break;
      case 'Quote':
        actions.changeExposure(1);
        break;
      case 'KeyY':
        if (!event.repeat) {
          actions.nextGrid();
        }
        break;
      case 'KeyU':
        if (!event.repeat) {
          actions.toggleCleanView();
        }
        break;
      case 'Digit4':
      case 'Digit5':
      case 'Digit6':
      case 'Digit7':
      case 'Digit8':
      case 'Digit9':
        if (!event.repeat) {
          actions.startAuto(AUTO_KEY_CODES[event.code]);
        }
        break;
      case 'KeyP':
        if (!event.repeat) {
          actions.togglePause();
        }
        break;
      case 'Period':
        if (actions.isPaused()) {
          actions.stepOnce();
        }
        break;
      case 'Backspace':
        if (!event.repeat) {
          actions.resetFlight();
        }
        break;
      case 'Minus':
      case 'NumpadSubtract':
        actions.changeSpeed(-1);
        break;
      case 'Equal':
      case 'NumpadAdd':
        actions.changeSpeed(1);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  target.addEventListener('keydown', onKeyDown);
  return () => {
    target.removeEventListener('keydown', onKeyDown);
  };
}
