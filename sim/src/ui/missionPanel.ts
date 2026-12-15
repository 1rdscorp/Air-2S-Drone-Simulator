import type { GoalPointer } from '../missions/goalPointer';
import type { PanelText, ResultText } from '../missions/missionText';

/** What the mission's part of the display shows for one picture. */
export interface MissionView {
  name: string;
  /** How the mission stands, for the colour of the panel. */
  status: 'ready' | 'running' | 'complete' | 'failed';
  text: PanelText;
  /** Where the next goal is in the picture and how far away; null without one. */
  pointer: (GoalPointer & { distance: string }) | null;
  /** The result, once the mission is over and until it is put away. */
  result: ResultText | null;
}

export interface MissionPanelHost {
  /** Fly the mission again. */
  onAgain(): void;
  /** Open the list of missions. */
  onList(): void;
  /** Leave the mission for free flight. */
  onLeave(): void;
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

/** Writes to the page only when the words have changed. */
function writer(node: HTMLElement): (text: string) => void {
  let last: string | null = null;
  return (text) => {
    if (text !== last) {
      last = text;
      node.textContent = text;
    }
  };
}

/**
 * The mission on the display: a panel with the goal and the clock, a pointer to the next
 * goal, and the result when it is over. Everything is inside one element, which picture
 * tests hide; parts are shown and hidden with `hidden`.
 */
export class MissionPanel {
  private readonly panel = element('div', 'mp-panel');
  private readonly name = element('span', 'mp-name');
  private readonly clock = element('span', 'mp-clock');
  private readonly step = element('span', 'mp-step');
  private readonly goal = element('span', 'mp-goal');
  private readonly par = element('span', 'mp-par');
  private readonly pointer = element('div', 'mp-pointer');
  private readonly arrow = element('i', 'mp-arrow');
  private readonly distance = element('span', 'mp-distance');
  private readonly result = element('div', 'mp-result');
  private readonly resultTitle = element('h2', 'mp-result-title');
  private readonly resultStars = element('p', 'mp-result-stars');
  private readonly resultScore = element('p', 'mp-result-score');
  private readonly resultBest = element('p', 'mp-result-best');
  private readonly resultLines = element('dl', 'mp-result-lines');
  private readonly write: Record<
    'name' | 'clock' | 'step' | 'goal' | 'par' | 'distance',
    (text: string) => void
  >;
  private shownResult: ResultText | null = null;

  constructor(root: HTMLElement, host: MissionPanelHost) {
    root.replaceChildren();
    this.panel.dataset.mission = 'panel';
    this.clock.dataset.mission = 'clock';
    this.step.dataset.mission = 'step';
    this.goal.dataset.mission = 'goal';
    this.name.dataset.mission = 'name';
    this.pointer.dataset.mission = 'pointer';
    this.result.dataset.mission = 'result';
    this.resultScore.dataset.mission = 'score';
    this.resultStars.dataset.mission = 'stars';
    const head = element('div', 'mp-head');
    head.append(this.name, this.clock);
    this.panel.append(head, this.step, this.goal, this.par);
    this.pointer.append(this.arrow, this.distance);

    const buttons = element('div', 'mp-result-buttons');
    const button = (text: string, action: () => void, quiet: boolean): void => {
      const node = element('button', quiet ? 'mp-button mp-quiet' : 'mp-button', text);
      node.type = 'button';
      node.addEventListener('click', action);
      buttons.append(node);
    };
    button('Again · Enter', () => host.onAgain(), false);
    button('Missions · 0', () => host.onList(), true);
    button('Free flight · Esc', () => host.onLeave(), true);
    this.result.append(
      this.resultTitle,
      this.resultStars,
      this.resultScore,
      this.resultBest,
      this.resultLines,
      buttons,
    );
    this.result.setAttribute('role', 'status');

    this.panel.hidden = true;
    this.pointer.hidden = true;
    this.result.hidden = true;
    root.append(this.panel, this.pointer, this.result);
    this.write = {
      name: writer(this.name),
      clock: writer(this.clock),
      step: writer(this.step),
      goal: writer(this.goal),
      par: writer(this.par),
      distance: writer(this.distance),
    };
  }

  /** Whether the result is on the screen. */
  get resultShown(): boolean {
    return !this.result.hidden;
  }

  /** Shows the mission as it stands; null when none is flown. */
  update(view: MissionView | null): void {
    this.panel.hidden = view === null;
    if (!view) {
      this.pointer.hidden = true;
      this.result.hidden = true;
      this.shownResult = null;
      return;
    }
    this.panel.dataset.status = view.status;
    this.write.name(view.name);
    this.write.clock(view.text.clock);
    this.write.step(view.text.step);
    this.write.goal(view.text.goal);
    this.goal.hidden = view.text.goal === '';
    this.write.par(view.text.par);

    const { pointer } = view;
    this.pointer.hidden = pointer === null;
    if (pointer) {
      this.pointer.style.left = `${(pointer.x * 100).toFixed(2)}%`;
      this.pointer.style.top = `${(pointer.y * 100).toFixed(2)}%`;
      this.pointer.dataset.inView = String(pointer.inView);
      this.arrow.style.transform = `rotate(${pointer.angleDeg.toFixed(1)}deg)`;
      this.write.distance(pointer.distance);
    }

    this.result.hidden = view.result === null;
    if (view.result && view.result !== this.shownResult) {
      this.shownResult = view.result;
      const { result } = view;
      this.result.dataset.outcome = view.status;
      this.resultTitle.textContent = result.title;
      this.resultStars.textContent = result.stars;
      this.resultStars.hidden = result.stars === '';
      this.resultScore.textContent = result.score;
      this.resultBest.textContent = result.best;
      this.resultBest.hidden = result.best === '';
      this.resultLines.replaceChildren(
        ...result.lines.flatMap((line) => [
          element('dt', 'mp-line-label', line.label),
          element('dd', 'mp-line-value', line.value),
          element('dd', 'mp-line-points', line.points),
        ]),
      );
      this.resultLines.hidden = result.lines.length === 0;
    }
    if (!view.result) {
      this.shownResult = null;
    }
  }
}
