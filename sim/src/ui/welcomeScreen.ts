/** One line of the welcome screen's menu. */
export interface WelcomeItem {
  /** A short name in small letters, for `data-welcome` and tests. */
  id: string;
  label: string;
  /** A line of small print next to the label. */
  note: string;
  run: () => void;
}

export interface WelcomeHost {
  items: readonly WelcomeItem[];
  /** The line under the name: where the flight will begin. */
  subtitle: () => string;
  /** The small print in the corner: the version. */
  footer: string;
  /** The user guide, linked next to the version; it opens in a tab of its own. */
  guide?: { label: string; url: string };
  /** Called when the screen opens and when it closes. */
  onOpenChange(open: boolean): void;
}

/** What a key does on the welcome screen. */
export interface WelcomeKey {
  /** The line that is highlighted afterwards. */
  highlight: number;
  /** The line to run, or null. */
  run: number | null;
}

/**
 * What a key means on the welcome screen: ↑ ↓ choose a line, Enter takes it, a number
 * takes that line at once. Any other key changes nothing.
 * @param count how many lines the menu has
 */
export function welcomeKey(code: string, highlighted: number, count: number): WelcomeKey {
  if (code === 'ArrowDown') {
    return { highlight: (highlighted + 1) % count, run: null };
  }
  if (code === 'ArrowUp') {
    return { highlight: (highlighted + count - 1) % count, run: null };
  }
  if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
    return { highlight: highlighted, run: highlighted };
  }
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  if (digit) {
    const index = Number(digit[1]) - 1;
    if (index < count) {
      return { highlight: index, run: index };
    }
  }
  return { highlight: highlighted, run: null };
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
 * The welcome screen: the simulator's name and a menu, over the place that is ready to
 * be flown in. It is what a visit begins with. While it is open it takes the keyboard
 * and nothing flies; the lists it opens (places, flight log, settings) lie on top of it.
 */
export class WelcomeScreen {
  private readonly buttons: HTMLButtonElement[] = [];
  private readonly subtitle: HTMLElement;
  private highlighted = 0;
  private open = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly host: WelcomeHost,
  ) {
    root.replaceChildren();
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Welcome');

    const side = element('div', 'wl-side');
    side.append(element('p', 'wl-kicker', 'Flight simulator'));
    side.append(element('h1', 'wl-title', 'Air 2S Drone Simulator'));
    this.subtitle = element('p', 'wl-subtitle');
    this.subtitle.dataset.welcome = 'subtitle';
    const menu = element('nav', 'wl-menu');
    host.items.forEach((item, index) => {
      const button = element('button', 'wl-item');
      button.type = 'button';
      button.dataset.welcome = item.id;
      button.append(
        element('span', 'wl-key', String(index + 1)),
        element('span', 'wl-label', item.label),
        element('span', 'wl-note', item.note),
      );
      button.addEventListener('mouseenter', () => {
        this.highlight(index);
      });
      button.addEventListener('click', () => {
        this.highlight(index);
        item.run();
      });
      this.buttons.push(button);
      menu.append(button);
    });
    const hint = element('p', 'wl-hint', '↑ ↓ choose · Enter takes it · or press its number');
    const footer = element('p', 'wl-footer', host.footer);
    if (host.guide) {
      const link = document.createElement('a');
      link.className = 'wl-guide';
      link.dataset.welcome = 'guide';
      link.href = host.guide.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = host.guide.label;
      footer.append(' · ', link);
    }
    side.append(this.subtitle, menu, hint, footer);
    root.append(side);
    this.highlight(0);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** The name of the line that is highlighted. */
  get item(): string {
    return this.host.items[this.highlighted]?.id ?? '';
  }

  show(): void {
    if (this.open) {
      return;
    }
    this.open = true;
    this.highlight(0);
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

  /** Shows the line under the name again, after the place has changed. */
  refresh(): void {
    this.subtitle.textContent = this.host.subtitle();
  }

  /**
   * Handles a key while the screen is open.
   * @returns true when the screen is open: no key reaches the aircraft then
   */
  handleKey(code: string): boolean {
    if (!this.open) {
      return false;
    }
    const key = welcomeKey(code, this.highlighted, this.host.items.length);
    this.highlight(key.highlight);
    if (key.run !== null) {
      this.host.items[key.run]?.run();
    }
    return true;
  }

  /** Highlights a line of the menu. */
  choose(index: number): void {
    this.highlight(index);
  }

  private highlight(index: number): void {
    this.highlighted = index;
    this.buttons.forEach((button, each) => {
      button.classList.toggle('highlighted', each === index);
    });
  }
}
