import { formatDuration, formatWhen, type LogEntry, summaryText } from '../log/flightLog';
import type { FlightSummary } from '../log/flightRecording';

export interface FlightLogHost {
  /** The flights, newest first. */
  entries(): LogEntry[];
  /** "Beach · Pier landing": where a flight was flown, and which mission if any. */
  whereText(summary: FlightSummary): string;
  /** Seconds of the flight that is being written down right now, or null. */
  recordingSeconds(): number | null;
  /** Play a flight back. */
  onReplay(id: string): void;
  /** Save a flight as a file: one that can be opened again, or a table. */
  onSave(id: string, kind: 'json' | 'csv'): void;
  onRemove(id: string): void;
  /** A flight file the pilot picked. Resolves with what to tell them about it. */
  onOpenFile(file: File): Promise<string>;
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

/** Flights beyond this many have no number key. */
const NUMBERED = 9;

/**
 * The flight log: opened with /, a list of the latest flights. A flight is played back
 * with its number or with Enter, saved as a file with S (to open again) or T (a table),
 * taken out with Delete; O opens a saved flight file. While it is open it takes the
 * keyboard.
 */
export class FlightLogMenu {
  private readonly list = element('div', 'wm-list');
  private readonly note = element('p', 'fl-note');
  private readonly now = element('p', 'fl-now');
  private readonly picker = element('input', 'fl-picker');
  private readonly buttons: HTMLButtonElement[] = [];
  private rows: HTMLButtonElement[] = [];
  private shown: LogEntry[] = [];
  private highlighted = 0;
  private open = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly host: FlightLogHost,
  ) {
    root.replaceChildren();
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Flight log');

    const panel = element('div', 'wm-panel fl-panel');
    panel.append(element('h2', 'wm-heading', 'Flight log'));
    this.now.dataset.log = 'now';
    this.note.dataset.log = 'note';
    this.note.setAttribute('role', 'status');

    this.picker.type = 'file';
    this.picker.accept = '.json,application/json';
    this.picker.hidden = true;
    this.picker.dataset.log = 'file';
    this.picker.addEventListener('change', () => {
      const file = this.picker.files?.[0];
      this.picker.value = '';
      if (file) {
        void this.host.onOpenFile(file).then((text) => {
          this.fill();
          this.highlight(0);
          this.note.textContent = text;
        });
      }
    });

    const actions = element('div', 'fl-actions');
    const button = (text: string, name: string, act: () => void): void => {
      const node = element('button', 'fl-button', text);
      node.type = 'button';
      node.dataset.log = name;
      node.addEventListener('click', act);
      actions.append(node);
      this.buttons.push(node);
    };
    button('Replay', 'replay', () => {
      this.replay(this.highlighted);
    });
    button('Save flight file', 'save', () => {
      this.save('json');
    });
    button('Save table (CSV)', 'table', () => {
      this.save('csv');
    });
    button('Remove', 'remove', () => {
      this.remove();
    });
    button('Open a flight file…', 'open', () => {
      this.picker.click();
    });

    panel.append(
      this.now,
      this.list,
      actions,
      this.note,
      this.picker,
      element(
        'p',
        'wm-hint',
        '↑ ↓ and Enter, or the number: replay · S: save flight file · T: save table · ' +
          'Delete: remove · O: open a file · Esc closes',
      ),
    );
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
    this.note.textContent = '';
    this.fill();
    this.highlight(0);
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
      this.replay(Number(digit[1]) - 1);
    } else if (code === 'ArrowDown' || code === 'ArrowUp') {
      if (this.rows.length > 0) {
        const step = code === 'ArrowDown' ? 1 : -1;
        this.highlight((this.highlighted + step + this.rows.length) % this.rows.length);
      }
    } else if (code === 'Enter' || code === 'NumpadEnter') {
      this.replay(this.highlighted);
    } else if (code === 'KeyS') {
      this.save('json');
    } else if (code === 'KeyT') {
      this.save('csv');
    } else if (code === 'Delete') {
      this.remove();
    } else if (code === 'KeyO') {
      this.picker.click();
    } else if (code === 'Escape' || code === 'Slash') {
      this.close();
    }
    // Every other key is swallowed as well: nothing flies while the list is open.
    return true;
  }

  /** Builds the rows from the log as it is now. */
  private fill(): void {
    this.shown = this.host.entries();
    const seconds = this.host.recordingSeconds();
    this.now.textContent =
      seconds === null
        ? ''
        : `The flight you are in (${formatDuration(seconds)} so far) is added when its motors stop.`;
    this.now.hidden = seconds === null;
    this.rows = this.shown.map((entry, index) => {
      const row = element('button', 'wm-row');
      row.type = 'button';
      row.dataset.flight = entry.summary.id;
      row.dataset.kept = String(entry.kept);
      row.append(
        element('span', 'wm-number', index < NUMBERED ? String(index + 1) : ''),
        element(
          'span',
          'wm-name',
          `${formatWhen(entry.summary.startedAt)} · ${this.host.whereText(entry.summary)}`,
        ),
        element(
          'span',
          'wm-summary',
          entry.kept
            ? summaryText(entry.summary)
            : `${summaryText(entry.summary)} · its track was not kept`,
        ),
      );
      row.addEventListener('click', () => {
        this.highlight(index);
      });
      row.addEventListener('dblclick', () => {
        this.replay(index);
      });
      return row;
    });
    if (this.rows.length === 0) {
      this.list.replaceChildren(
        element(
          'p',
          'fl-empty',
          'No flights yet. Every flight is written down from the moment the motors start.',
        ),
      );
    } else {
      this.list.replaceChildren(...this.rows);
    }
  }

  private highlight(index: number): void {
    this.highlighted = Math.min(Math.max(0, index), Math.max(0, this.rows.length - 1));
    this.rows.forEach((row, at) => {
      row.classList.toggle('is-highlighted', at === this.highlighted);
    });
    this.rows[this.highlighted]?.scrollIntoView({ block: 'nearest' });
    const entry = this.shown[this.highlighted];
    this.buttons.forEach((button) => {
      const name = button.dataset.log;
      button.disabled = name === 'open' ? false : !entry || (name !== 'remove' && !entry.kept);
    });
  }

  private replay(index: number): void {
    const entry = this.shown[index];
    if (!entry) {
      return;
    }
    if (!entry.kept) {
      this.highlight(index);
      this.note.textContent = 'The track of that flight was not kept, so it cannot be played.';
      return;
    }
    this.close();
    this.host.onReplay(entry.summary.id);
  }

  private save(kind: 'json' | 'csv'): void {
    const entry = this.shown[this.highlighted];
    if (!entry) {
      return;
    }
    if (!entry.kept) {
      this.note.textContent = 'The track of that flight was not kept, so there is nothing to save.';
      return;
    }
    this.host.onSave(entry.summary.id, kind);
    this.note.textContent =
      kind === 'json'
        ? 'Saved as a flight file · it is with your downloads'
        : 'Saved as a table · it is with your downloads';
  }

  private remove(): void {
    const entry = this.shown[this.highlighted];
    if (!entry) {
      return;
    }
    this.host.onRemove(entry.summary.id);
    this.fill();
    this.highlight(this.highlighted);
    this.note.textContent = 'Flight removed from the log';
  }
}
