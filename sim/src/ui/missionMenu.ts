import type { Mission, MissionId } from '../missions/mission';
import type { BestResults } from '../missions/missionStorage';
import { bestText } from '../missions/missionText';
import { environmentInfo } from '../world/catalogue';

export interface MissionMenuHost {
  /** The mission that is flown right now, if any. */
  current(): MissionId | null;
  /** The best flights so far. */
  best(): BestResults;
  /** Called when the pilot has chosen a mission; null is free flight. */
  onChoose(id: MissionId | null): void;
  /** Called when the list opens and when it closes, whatever the outcome. */
  onOpenChange(open: boolean): void;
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
 * The list of training missions: opened with 0, a mission is chosen with the arrow keys
 * and Enter, with its number, or with a click. The last row leaves the mission for free
 * flight. While it is open it takes the keyboard.
 */
export class MissionMenu {
  private readonly rows: HTMLButtonElement[] = [];
  private readonly bests: HTMLElement[] = [];
  private highlighted = 0;
  private open = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly missions: readonly Mission[],
    private readonly host: MissionMenuHost,
  ) {
    root.replaceChildren();
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Choose a training mission');

    const panel = element('div', 'wm-panel');
    panel.append(element('h2', 'wm-heading', 'Training missions'));
    const list = element('div', 'wm-list');
    const addRow = (name: string, summary: string, id: MissionId | null): HTMLElement => {
      const index = this.rows.length;
      const row = element('button', 'wm-row');
      row.type = 'button';
      row.dataset.mission = id ?? 'free';
      const best = element('span', 'wm-summary mm-best');
      row.append(
        element('span', 'wm-number', String(index + 1)),
        element('span', 'wm-name', name),
        element('span', 'wm-summary', summary),
        best,
      );
      row.addEventListener('click', () => {
        this.choose(index);
      });
      this.rows.push(row);
      list.append(row);
      return best;
    };
    for (const mission of missions) {
      this.bests.push(
        addRow(
          mission.name,
          `${environmentInfo(mission.place).name} · ${mission.summary}`,
          mission.id,
        ),
      );
    }
    addRow('Free flight', 'No mission: fly where and how you like.', null).hidden = true;
    const hint = element('p', 'wm-hint', '↑ ↓ and Enter, or the number · Esc closes');
    panel.append(list, hint);
    root.append(panel);
    // A click beside the panel closes the list.
    root.addEventListener('click', (event) => {
      if (event.target === root) {
        this.close();
      }
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  show(): void {
    if (this.open) {
      return;
    }
    this.open = true;
    const best = this.host.best();
    this.missions.forEach((mission, index) => {
      const cell = this.bests[index];
      if (cell) {
        cell.textContent = bestText(best[mission.id]);
      }
    });
    const current = this.missions.findIndex((mission) => mission.id === this.host.current());
    this.highlight(current >= 0 ? current : 0);
    this.root.hidden = false;
    this.host.onOpenChange(true);
  }

  close(): void {
    if (!this.open) {
      return;
    }
    this.open = false;
    this.root.hidden = true;
    this.host.onOpenChange(false);
  }

  /**
   * Handles a key while the list is open.
   * @returns true when the key was meant for the list and must go nowhere else
   */
  handleKey(code: string): boolean {
    if (!this.open) {
      return false;
    }
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (digit) {
      this.choose(Number(digit[1]) - 1);
    } else if (code === 'ArrowDown' || code === 'ArrowUp') {
      const step = code === 'ArrowDown' ? 1 : -1;
      this.highlight((this.highlighted + step + this.rows.length) % this.rows.length);
    } else if (code === 'Enter' || code === 'NumpadEnter') {
      this.choose(this.highlighted);
    } else if (code === 'Escape' || code === 'Digit0' || code === 'Numpad0') {
      this.close();
    }
    // Every other key is swallowed as well: nothing flies while the list is open.
    return true;
  }

  private highlight(index: number): void {
    this.highlighted = index;
    const current = this.host.current();
    this.rows.forEach((row, at) => {
      row.classList.toggle('is-highlighted', at === index);
      const id = this.missions[at]?.id ?? null;
      row.classList.toggle('is-current', id === current);
    });
  }

  private choose(index: number): void {
    if (index < 0 || index >= this.rows.length) {
      return;
    }
    this.close();
    this.host.onChoose(this.missions[index]?.id ?? null);
  }
}
