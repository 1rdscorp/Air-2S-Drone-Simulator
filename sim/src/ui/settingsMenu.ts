import {
  neighbourChoice,
  neighbourRow,
  type SettingsRow,
  snappedValue,
  steppedValue,
} from './settingsRows';

export interface SettingsMenuHost {
  /** The rows, in the order they are shown; rows of one group follow one another. */
  rows: readonly SettingsRow[];
  /** Called when the screen opens and when it closes. */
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

/** What the screen keeps of one row, to show its value again. */
interface Shown {
  row: SettingsRow;
  line: HTMLElement;
  note: HTMLElement;
  buttons: HTMLButtonElement[];
  slider: HTMLInputElement | null;
  value: HTMLElement | null;
}

/**
 * The settings screen: opened with Esc or a click on the label in the corner. Every row
 * can be clicked; with the keyboard, ↑ ↓ choose a row, ← → change it and Enter presses
 * its button. A change counts at once and is kept. While the screen is open it takes
 * the keyboard and the simulation waits.
 */
export class SettingsMenu {
  private readonly shown: Shown[] = [];
  private readonly list: HTMLElement;
  private highlighted = 0;
  private open = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly host: SettingsMenuHost,
  ) {
    root.replaceChildren();
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Settings');

    const panel = element('div', 'wm-panel st-panel');
    panel.append(element('h2', 'wm-heading', 'Settings'));
    this.list = element('div', 'st-list');
    let group = '';
    host.rows.forEach((row, index) => {
      if (row.group !== group) {
        group = row.group;
        this.list.append(element('h3', 'st-group', group));
      }
      this.list.append(this.build(row, index));
    });
    const hint = element(
      'p',
      'wm-hint',
      '↑ ↓ choose · ← → change · Enter presses a button · Esc closes · every change is kept',
    );
    panel.append(this.list, hint);
    root.append(panel);
    // A click beside the panel closes it.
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
    this.host.onOpenChange(false);
  }

  /**
   * Handles a key while the screen is open.
   * @returns true when the key was meant for the screen and must go nowhere else
   */
  handleKey(code: string): boolean {
    if (!this.open) {
      return false;
    }
    const row = this.shown[this.highlighted]?.row;
    if (code === 'Escape') {
      this.close();
    } else if (code === 'ArrowDown' || code === 'ArrowUp') {
      this.highlight(
        neighbourRow(this.shown.length, this.highlighted, code === 'ArrowDown' ? 1 : -1),
      );
    } else if ((code === 'ArrowLeft' || code === 'ArrowRight') && row) {
      const direction = code === 'ArrowRight' ? 1 : -1;
      if (row.kind === 'choice') {
        row.set(neighbourChoice(row, direction));
      } else if (row.kind === 'range') {
        row.set(steppedValue(row, direction));
      }
      this.refresh();
    } else if ((code === 'Enter' || code === 'NumpadEnter' || code === 'Space') && row) {
      if (row.kind === 'action') {
        this.press(row);
      } else if (row.kind === 'choice') {
        // Enter goes through the choices, round and round.
        const at = row.options.findIndex((option) => option.value === row.get());
        const next = row.options[(at + 1) % row.options.length];
        if (next) {
          row.set(next.value);
        }
        this.refresh();
      }
    }
    // Every other key is swallowed as well: nothing flies while the screen is open.
    return true;
  }

  /** Shows what every row is set to now. */
  refresh(): void {
    this.shown.forEach((shown, at) => {
      const { row } = shown;
      shown.line.classList.toggle('is-highlighted', at === this.highlighted);
      const note = row.note?.() ?? '';
      shown.note.textContent = note;
      shown.note.hidden = note === '';
      if (row.kind === 'choice') {
        const current = row.get();
        shown.line.dataset.value = current;
        for (const button of shown.buttons) {
          const chosen = button.dataset.value === current;
          button.classList.toggle('is-chosen', chosen);
          button.setAttribute('aria-pressed', chosen ? 'true' : 'false');
        }
      } else if (row.kind === 'range') {
        const current = row.get();
        shown.line.dataset.value = String(current);
        if (shown.slider) {
          shown.slider.value = String(current);
        }
        if (shown.value) {
          shown.value.textContent = row.format(current);
        }
      } else {
        const [button] = shown.buttons;
        if (button) {
          button.textContent = row.button();
          button.disabled = row.enabled ? !row.enabled() : false;
        }
      }
    });
  }

  private build(row: SettingsRow, index: number): HTMLElement {
    const line = element('div', 'st-row');
    line.dataset.setting = row.id;
    const words = element('div', 'st-words');
    const note = element('span', 'st-note');
    words.append(element('span', 'st-label', row.label), note);
    const control = element('div', 'st-control');
    const buttons: HTMLButtonElement[] = [];
    let slider: HTMLInputElement | null = null;
    let value: HTMLElement | null = null;

    if (row.kind === 'choice') {
      for (const option of row.options) {
        const button = element('button', 'st-option', option.label);
        button.type = 'button';
        button.dataset.value = option.value;
        button.addEventListener('click', () => {
          this.highlighted = index;
          row.set(option.value);
          this.refresh();
        });
        buttons.push(button);
        control.append(button);
      }
    } else if (row.kind === 'range') {
      slider = element('input', 'st-slider');
      slider.type = 'range';
      slider.min = String(row.min);
      slider.max = String(row.max);
      slider.step = String(row.step);
      slider.setAttribute('aria-label', row.label);
      const input = slider;
      slider.addEventListener('input', () => {
        this.highlighted = index;
        row.set(snappedValue(row, Number(input.value)));
        this.refresh();
      });
      value = element('span', 'st-value');
      control.append(slider, value);
    } else {
      const button = element('button', 'st-option st-action');
      button.type = 'button';
      button.addEventListener('click', () => {
        this.highlighted = index;
        this.press(row);
      });
      buttons.push(button);
      control.append(button);
    }

    line.append(words, control);
    line.addEventListener('pointerenter', () => {
      this.highlight(index);
    });
    this.shown.push({ row, line, note, buttons, slider, value });
    return line;
  }

  private highlight(index: number): void {
    if (index === this.highlighted) {
      return;
    }
    this.highlighted = index;
    this.refresh();
    this.shown[index]?.line.scrollIntoView({ block: 'nearest' });
  }

  private press(row: Extract<SettingsRow, { kind: 'action' }>): void {
    if (row.enabled && !row.enabled()) {
      return;
    }
    if (row.closes) {
      this.close();
    }
    row.run();
    if (this.open) {
      this.refresh();
    }
  }
}
