import {
  formatClock,
  presetAt,
  presetHour,
  TIME_PRESET_IDS,
  TIME_PRESETS,
  TIME_SPEED_NAMES,
  TIME_SPEEDS,
  type TimePresetId,
  wrapHour,
} from '../sky/timeOfDay';
import { WEATHER_IDS, type WeatherId, WEATHERS } from '../sky/weather';

export interface TimeMenuHost {
  /** The time of day right now, the date and the latitude. */
  hour(): number;
  day(): number;
  latitudeDeg(): number;
  /** Seconds of the day that pass in one second of flight. */
  speed(): number;
  setHour(hour: number): void;
  setSpeed(speed: number): void;
  /** The weather, and how to change it. */
  weather(): WeatherId;
  setWeather(id: WeatherId): void;
  /** Called when the panel opens and when it closes. */
  onOpenChange(open: boolean): void;
}

/** The key that chooses each kind of weather while the panel is open: its first letter. */
export const WEATHER_KEYS: Record<WeatherId, string> = {
  clear: 'C',
  hazy: 'H',
  overcast: 'O',
  windy: 'W',
  fog: 'F',
};

/** The weather a key chooses, or null. `code` is the key's code, for example "KeyW". */
export function weatherForKey(code: string): WeatherId | null {
  return WEATHER_IDS.find((id) => code === `Key${WEATHER_KEYS[id]}`) ?? null;
}

/** The slider and the arrow keys move the time in steps of this many minutes. */
export const TIME_STEP_MIN = 5;
const STEPS_A_DAY = (24 * 60) / TIME_STEP_MIN;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

/** The hour `steps` slider steps on from `hour`, on a whole step. */
export function steppedHour(hour: number, steps: number): number {
  const at = Math.round((wrapHour(hour) * 60) / TIME_STEP_MIN) + steps;
  return wrapHour((at * TIME_STEP_MIN) / 60);
}

/** The time speed one slower (-1) or faster (1) than `speed`. */
export function nextTimeSpeed(speed: number, direction: 1 | -1): number {
  const speeds: readonly number[] = TIME_SPEEDS;
  if (direction === 1) {
    return speeds.find((item) => item > speed) ?? speeds[speeds.length - 1] ?? speed;
  }
  return [...speeds].reverse().find((item) => item < speed) ?? speeds[0] ?? speed;
}

/**
 * The time of day and weather panel: opened with L. The time is set with the slider or
 * the arrow keys, or one of six moments is chosen with its number or a click; − and = set
 * how fast the time passes while flying. The weather is chosen with its letter or a
 * click. It sits at the bottom of the screen so that the view, which changes with every
 * move, stays in sight. While it is open it takes the keyboard.
 */
export class TimeMenu {
  private readonly clock: HTMLElement;
  private readonly slider: HTMLInputElement;
  private readonly presets = new Map<
    TimePresetId,
    { button: HTMLButtonElement; at: HTMLElement }
  >();
  private readonly speeds = new Map<number, HTMLButtonElement>();
  private readonly weathers = new Map<WeatherId, HTMLButtonElement>();
  private readonly weatherSummary: HTMLElement;
  private open = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly host: TimeMenuHost,
  ) {
    root.replaceChildren();
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Time of day');

    const panel = element('div', 'tm-panel');
    const top = element('div', 'tm-top');
    this.clock = element('span', 'tm-clock');
    this.clock.dataset.time = 'clock';
    top.append(element('h2', 'tm-heading', 'Time of day'), this.clock);

    this.slider = element('input', 'tm-slider');
    this.slider.type = 'range';
    this.slider.min = '0';
    this.slider.max = String(STEPS_A_DAY - 1);
    this.slider.step = '1';
    this.slider.setAttribute('aria-label', 'Time of day');
    this.slider.addEventListener('input', () => {
      this.host.setHour((Number(this.slider.value) * TIME_STEP_MIN) / 60);
      this.refresh();
    });

    const presets = element('div', 'tm-presets');
    TIME_PRESET_IDS.forEach((id, index) => {
      const button = element('button', 'tm-preset');
      button.type = 'button';
      button.dataset.preset = id;
      const at = element('span', 'tm-at');
      button.append(
        element('span', 'tm-number', String(index + 1)),
        element('span', 'tm-name', TIME_PRESETS[id].name),
        at,
      );
      button.addEventListener('click', () => {
        this.choose(id);
      });
      this.presets.set(id, { button, at });
      presets.append(button);
    });

    const speeds = element('div', 'tm-speeds');
    speeds.append(element('span', 'tm-label', 'Time passes'));
    for (const speed of TIME_SPEEDS) {
      const button = element('button', 'tm-speed', TIME_SPEED_NAMES[speed] ?? `${speed}×`);
      button.type = 'button';
      button.dataset.speed = String(speed);
      button.addEventListener('click', () => {
        this.host.setSpeed(speed);
        this.refresh();
      });
      this.speeds.set(speed, button);
      speeds.append(button);
    }

    const weathers = element('div', 'tm-weathers');
    weathers.append(element('span', 'tm-label', 'Weather'));
    for (const id of WEATHER_IDS) {
      const button = element('button', 'tm-weather');
      button.type = 'button';
      button.dataset.weather = id;
      button.title = WEATHERS[id].summary;
      button.append(
        element('span', 'tm-number', WEATHER_KEYS[id]),
        element('span', 'tm-name', WEATHERS[id].name),
      );
      button.addEventListener('click', () => {
        this.host.setWeather(id);
        this.refresh();
      });
      this.weathers.set(id, button);
      weathers.append(button);
    }
    this.weatherSummary = element('p', 'tm-weather-summary');
    this.weatherSummary.dataset.time = 'weather';

    const hint = element(
      'p',
      'tm-hint',
      '← → move the time · 1 to 6 choose a moment · − = how fast it passes · ' +
        'C H O W F choose the weather · Esc closes',
    );
    panel.append(top, this.slider, presets, speeds, weathers, this.weatherSummary, hint);
    root.append(panel);
  }

  get isOpen(): boolean {
    return this.open;
  }

  show(): void {
    if (this.open) {
      return;
    }
    this.open = true;
    this.refresh();
    this.root.hidden = false;
    this.host.onOpenChange(true);
  }

  close(): void {
    if (!this.open) {
      return;
    }
    this.open = false;
    this.root.hidden = true;
    // The slider must not keep the keyboard once the panel is gone.
    this.slider.blur();
    this.host.onOpenChange(false);
  }

  /**
   * Handles a key while the panel is open.
   * @returns true when the key was meant for the panel and must go nowhere else
   */
  handleKey(code: string): boolean {
    if (!this.open) {
      return false;
    }
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    const preset = digit ? TIME_PRESET_IDS[Number(digit[1]) - 1] : undefined;
    const weather = weatherForKey(code);
    if (preset) {
      this.choose(preset);
    } else if (weather) {
      this.host.setWeather(weather);
    } else if (code === 'ArrowLeft' || code === 'ArrowRight') {
      this.host.setHour(steppedHour(this.host.hour(), code === 'ArrowRight' ? 1 : -1));
    } else if (code === 'ArrowUp' || code === 'ArrowDown') {
      this.host.setHour(
        steppedHour(this.host.hour(), (code === 'ArrowUp' ? 60 : -60) / TIME_STEP_MIN),
      );
    } else if (code === 'Minus' || code === 'Equal') {
      this.host.setSpeed(nextTimeSpeed(this.host.speed(), code === 'Equal' ? 1 : -1));
    } else if (code === 'Escape' || code === 'KeyL' || code === 'Enter' || code === 'NumpadEnter') {
      this.close();
      return true;
    }
    this.refresh();
    // Every other key is swallowed as well: nothing flies while the panel is open.
    return true;
  }

  private choose(id: TimePresetId): void {
    this.host.setHour(presetHour(id, this.host.day(), this.host.latitudeDeg()));
    this.refresh();
  }

  /** Shows the time, the moment and the speed that are set. */
  private refresh(): void {
    const hour = this.host.hour();
    const day = this.host.day();
    const latitude = this.host.latitudeDeg();
    this.clock.textContent = formatClock(hour);
    this.slider.value = String(Math.round((wrapHour(hour) * 60) / TIME_STEP_MIN) % STEPS_A_DAY);
    const current = presetAt(hour, day, latitude);
    for (const [id, { button, at }] of this.presets) {
      at.textContent = formatClock(presetHour(id, day, latitude));
      button.classList.toggle('is-current', id === current);
    }
    const speed = this.host.speed();
    for (const [value, button] of this.speeds) {
      button.classList.toggle('is-current', value === speed);
    }
    const weather = this.host.weather();
    for (const [id, button] of this.weathers) {
      button.classList.toggle('is-current', id === weather);
    }
    this.weatherSummary.textContent = WEATHERS[weather].summary;
  }
}

/**
 * The label in the corner that shows the time of day and says how to change it. Weather
 * other than a clear day is named too.
 */
export function timeLabelText(hour: number, weather: WeatherId = 'clear'): string {
  const parts = [formatClock(hour)];
  if (weather !== 'clear') {
    parts.push(WEATHERS[weather].name);
  }
  parts.push('L to change');
  return parts.join(' · ');
}
