import { QUALITY_IDS, type QualityId } from '../core/params';
import { QUALITIES, type QualityChoice } from '../core/quality';

/** What the panel shows and changes. */
export interface QualityMenuHost {
  /** What the pilot has chosen, and the quality that is in use for it. */
  choice(): QualityChoice;
  inUse(): QualityId;
  /** The quality that "Automatic" stands for on this machine. */
  automatic(): QualityId;
  /** A quality asked for in the address overrules the choice while the page is open. */
  askedByAddress(): QualityId | null;
  dynamicResolution(): boolean;
  /** False where it cannot be used: without a graphics card. */
  dynamicResolutionAvailable(): boolean;
  onChoose(choice: QualityChoice): void;
  onDynamicResolution(on: boolean): void;
  /** Called when the panel opens and when it closes. */
  onOpenChange(open: boolean): void;
}

/** The choices in the order they are listed: automatic first, then low to ultra. */
export const QUALITY_CHOICES: readonly QualityChoice[] = ['auto', ...QUALITY_IDS];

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

/** The entry to highlight after moving one up or down; the list goes round. */
export function nextQualityChoice(from: number, step: 1 | -1): number {
  return (from + step + QUALITY_CHOICES.length) % QUALITY_CHOICES.length;
}

/**
 * The graphics settings: opened with G or a click on the label in the corner. A quality
 * is chosen with the arrow keys and Enter, with its number, or with a click; D switches
 * dynamic resolution. While it is open it takes the keyboard and the simulation waits.
 */
export class QualityMenu {
  private readonly rows: HTMLButtonElement[] = [];
  private readonly summaries: HTMLElement[] = [];
  private readonly dynamic: HTMLButtonElement;
  private readonly note: HTMLElement;
  private highlighted = 0;
  private open = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly host: QualityMenuHost,
  ) {
    root.replaceChildren();
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Graphics settings');

    const panel = element('div', 'wm-panel');
    panel.append(element('h2', 'wm-heading', 'Graphics'));
    const list = element('div', 'wm-list');
    QUALITY_CHOICES.forEach((choice, index) => {
      const row = element('button', 'wm-row');
      row.type = 'button';
      row.dataset.quality = choice;
      const summary = element(
        'span',
        'wm-summary',
        choice === 'auto' ? '' : QUALITIES[choice].summary,
      );
      row.append(
        element('span', 'wm-number', String(index + 1)),
        element('span', 'wm-name', choice === 'auto' ? 'Automatic' : QUALITIES[choice].name),
        summary,
      );
      row.addEventListener('click', () => {
        this.choose(index);
      });
      this.rows.push(row);
      this.summaries.push(summary);
      list.append(row);
    });

    this.dynamic = element('button', 'wm-row qm-dynamic');
    this.dynamic.type = 'button';
    this.dynamic.dataset.setting = 'dynamic-resolution';
    this.dynamic.addEventListener('click', () => {
      this.toggleDynamic();
    });
    this.note = element('p', 'wm-hint qm-note');
    const hint = element(
      'p',
      'wm-hint',
      '↑ ↓ and Enter, or the number · D dynamic resolution · Esc closes',
    );
    panel.append(list, this.dynamic, this.note, hint);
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
    this.highlighted = Math.max(QUALITY_CHOICES.indexOf(this.host.choice()), 0);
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
   * Handles a key while the panel is open.
   * @returns true when the key was meant for the panel and must go nowhere else
   */
  handleKey(code: string): boolean {
    if (!this.open) {
      return false;
    }
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (digit) {
      this.choose(Number(digit[1]) - 1);
    } else if (code === 'ArrowDown' || code === 'ArrowUp') {
      this.highlighted = nextQualityChoice(this.highlighted, code === 'ArrowDown' ? 1 : -1);
      this.refresh();
    } else if (code === 'Enter' || code === 'NumpadEnter') {
      this.choose(this.highlighted);
    } else if (code === 'KeyD') {
      this.toggleDynamic();
    } else if (code === 'Escape' || code === 'KeyG') {
      this.close();
    }
    // Every other key is swallowed as well: nothing flies while the panel is open.
    return true;
  }

  /** Shows what is chosen and in use now. */
  refresh(): void {
    const { host } = this;
    const choice = host.choice();
    this.rows.forEach((row, at) => {
      row.classList.toggle('is-highlighted', at === this.highlighted);
      row.classList.toggle('is-current', QUALITY_CHOICES[at] === choice);
    });
    const auto = this.summaries[0];
    if (auto) {
      auto.textContent = `Chosen for this computer: ${QUALITIES[host.automatic()].name}`;
    }
    const available = host.dynamicResolutionAvailable();
    const on = available && host.dynamicResolution();
    this.dynamic.disabled = !available;
    this.dynamic.classList.toggle('is-current', on);
    this.dynamic.replaceChildren(
      element('span', 'wm-number', 'D'),
      element('span', 'wm-name', `Dynamic resolution: ${on ? 'on' : 'off'}`),
      element(
        'span',
        'wm-summary',
        available
          ? 'Fewer pixels when the picture comes slower than 60 a second'
          : 'Not without a graphics card',
      ),
    );
    const asked = host.askedByAddress();
    this.note.textContent = asked
      ? `The address of this page asks for ${QUALITIES[asked].name}; a choice here takes its place.`
      : 'Changing how much land and how many trees are drawn loads the place again.';
  }

  private toggleDynamic(): void {
    if (!this.host.dynamicResolutionAvailable()) {
      return;
    }
    this.host.onDynamicResolution(!this.host.dynamicResolution());
    this.refresh();
  }

  private choose(index: number): void {
    const choice = QUALITY_CHOICES[index];
    if (choice === undefined) {
      return;
    }
    this.close();
    this.host.onChoose(choice);
  }
}
