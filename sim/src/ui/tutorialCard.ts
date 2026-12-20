/** What the card shows. */
export interface TutorialCardView {
  /** The small line on top, for example "Tutorial · step 2 of 7". */
  title: string;
  heading: string;
  body: string;
  /** How many steps are ticked off, and how many there are. */
  done: number;
  total: number;
  /** The name of the step, for tests; "closing" for the closing words. */
  step: string;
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
 * The card of the tutorial, at the left edge under the flight display. It lies on top of
 * the picture and takes no key; only its button can be clicked.
 */
export class TutorialCard {
  private readonly title: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly body: HTMLElement;
  private readonly dots: HTMLElement;
  private readonly button: HTMLButtonElement;
  private shown = '';

  /** @param onClose called when the pilot clicks "Skip the tutorial" or "Close" */
  constructor(
    private readonly root: HTMLElement,
    onClose: () => void,
  ) {
    root.replaceChildren();
    root.hidden = true;
    root.setAttribute('role', 'status');
    this.title = element('p', 'tu-title');
    this.title.dataset.tutorial = 'title';
    this.heading = element('p', 'tu-heading');
    this.heading.dataset.tutorial = 'heading';
    this.body = element('p', 'tu-body');
    this.body.dataset.tutorial = 'body';
    this.dots = element('div', 'tu-dots');
    this.button = element('button', 'tu-skip');
    this.button.type = 'button';
    this.button.dataset.tutorial = 'close';
    this.button.addEventListener('click', onClose);
    const foot = element('div', 'tu-foot');
    foot.append(this.dots, this.button);
    root.append(this.title, this.heading, this.body, foot);
  }

  /** Shows the card with these words, or hides it (null). */
  update(view: TutorialCardView | null): void {
    if (!view) {
      if (!this.root.hidden) {
        this.root.hidden = true;
        this.shown = '';
      }
      return;
    }
    const key = `${view.step}|${view.title}|${view.heading}|${view.body}|${view.done}`;
    if (key === this.shown) {
      return;
    }
    this.shown = key;
    const closing = view.step === 'closing';
    this.root.dataset.step = view.step;
    this.root.dataset.done = String(view.done);
    this.title.textContent = view.title;
    this.heading.textContent = view.heading;
    this.body.textContent = view.body;
    this.button.textContent = closing ? 'Close' : 'Skip the tutorial';
    this.dots.replaceChildren(
      ...Array.from({ length: view.total }, (_, at) =>
        element('i', at < view.done ? 'tu-dot is-done' : 'tu-dot'),
      ),
    );
    this.root.hidden = false;
  }
}
