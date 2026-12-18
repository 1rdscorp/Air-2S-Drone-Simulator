import { formatDistance, formatDuration } from '../log/flightLog';
import { formatReplaySpeed } from '../log/replay';

export interface ReplayBarHost {
  /** Play or stand still. */
  toggle(): void;
  /** Jump to a moment, in seconds from the start of the flight. */
  seek(seconds: number): void;
  /** Slower (-1) or faster (1). */
  changeSpeed(direction: 1 | -1): void;
  /** Back to flying. */
  leave(): void;
}

/** What the bar shows for one picture of a replay. */
export interface ReplayBarView {
  title: string;
  time: number;
  duration: number;
  playing: boolean;
  speed: number;
  /** Metres above home, m/s over the ground, level metres from home, percent of charge. */
  height: number;
  groundSpeed: number;
  fromHome: number;
  battery: number;
}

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

/**
 * The bar along the bottom while a flight is played back: play or stop, the moment on a
 * line that can be dragged, the speed, and the flight's numbers at that moment.
 */
export class ReplayBar {
  private readonly title = element('p', 'rb-title');
  private readonly play = element('button', 'rb-button rb-play');
  private readonly clock = element('span', 'rb-clock');
  private readonly line = element('input', 'rb-line');
  private readonly speed = element('span', 'rb-speed');
  private readonly numbers = element('p', 'rb-numbers');
  private dragging = false;
  private shownText = '';

  constructor(
    private readonly root: HTMLElement,
    host: ReplayBarHost,
  ) {
    root.replaceChildren();
    root.hidden = true;
    root.setAttribute('aria-label', 'Replay of a flight');

    this.play.type = 'button';
    this.play.dataset.replay = 'play';
    this.play.addEventListener('click', () => {
      host.toggle();
    });
    this.clock.dataset.replay = 'clock';
    this.line.type = 'range';
    this.line.min = '0';
    this.line.step = '0.1';
    this.line.dataset.replay = 'line';
    this.line.setAttribute('aria-label', 'Moment of the flight');
    this.line.addEventListener('pointerdown', () => {
      this.dragging = true;
    });
    const dropped = (): void => {
      this.dragging = false;
    };
    this.line.addEventListener('pointerup', dropped);
    this.line.addEventListener('pointercancel', dropped);
    this.line.addEventListener('input', () => {
      host.seek(Number(this.line.value));
    });
    // The keys belong to the replay as a whole, not to the line that was clicked last.
    this.line.addEventListener('keydown', (event) => {
      event.preventDefault();
    });
    this.line.tabIndex = -1;
    const slower = element('button', 'rb-button', '−');
    slower.type = 'button';
    slower.setAttribute('aria-label', 'Slower');
    slower.addEventListener('click', () => {
      host.changeSpeed(-1);
    });
    const faster = element('button', 'rb-button', '+');
    faster.type = 'button';
    faster.setAttribute('aria-label', 'Faster');
    faster.addEventListener('click', () => {
      host.changeSpeed(1);
    });
    this.speed.dataset.replay = 'speed';
    const leave = element('button', 'rb-button rb-leave', 'Back to flying');
    leave.type = 'button';
    leave.dataset.replay = 'leave';
    leave.addEventListener('click', () => {
      host.leave();
    });
    this.title.dataset.replay = 'title';
    this.numbers.dataset.replay = 'numbers';

    const controls = element('div', 'rb-controls');
    controls.append(this.play, this.clock, this.line, slower, this.speed, faster, leave);
    root.append(
      this.title,
      controls,
      this.numbers,
      element(
        'p',
        'rb-hint',
        'Space: play or stop · ← →: 5 s back or on · − =: slower, faster · V: view · ' +
          'drag and scroll: look round · Esc: back to flying',
      ),
    );
  }

  /** Shows the bar for a replay, or hides it (`null`). */
  update(view: ReplayBarView | null): void {
    this.root.hidden = view === null;
    if (!view) {
      this.shownText = '';
      return;
    }
    this.root.dataset.state = view.playing ? 'playing' : 'stopped';
    this.root.dataset.time = view.time.toFixed(2);
    if (!this.dragging) {
      this.line.max = String(view.duration);
      this.line.value = String(view.time);
    }
    const text: [string, string, string, string, string] = [
      view.title,
      view.playing ? 'Stop' : 'Play',
      `${formatDuration(view.time)} / ${formatDuration(view.duration)}`,
      formatReplaySpeed(view.speed),
      `Height ${Math.round(view.height)} m · Speed ${view.groundSpeed.toFixed(1)} m/s · ` +
        `From home ${formatDistance(view.fromHome)} · Battery ${Math.round(view.battery)} %`,
    ];
    const joined = text.join('|');
    if (joined === this.shownText) {
      return;
    }
    this.shownText = joined;
    [
      this.title.textContent,
      this.play.textContent,
      this.clock.textContent,
      this.speed.textContent,
      this.numbers.textContent,
    ] = text;
  }
}
