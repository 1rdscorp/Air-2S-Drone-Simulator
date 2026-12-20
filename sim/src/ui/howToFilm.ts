import { chapterLength, FILM, FilmClock, filmLength, formatFilmTime, lineAt } from '../howto/film';
import { drawFilm, SHEET } from './howToDraw';

export interface HowToFilmHost {
  /** Called when the film opens and when it closes. */
  onOpenChange(open: boolean): void;
}

/** What the voice of the film is doing. */
export type FilmVoiceState = 'silent' | 'playing' | 'failed';

/** The film as tests read it. */
export interface FilmSnapshot {
  open: boolean;
  /** The number of the chapter, from 0, and its name. */
  chapter: number;
  chapterId: string;
  /** Seconds into the chapter, and from the start of the film. */
  time: number;
  position: number;
  duration: number;
  playing: boolean;
  ended: boolean;
  caption: string;
  voice: FilmVoiceState;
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
 * The film "How to fly": drawings that move, a caption, and a voice. It looks and works
 * like a video (play, pause, chapters, a bar to click) but is drawn here, so it is sharp
 * at any size and needs only the nine short sound files of the voice. Without them, or
 * with the sound switched off, it runs silent with its captions.
 */
export class HowToFilm {
  private readonly clock = new FilmClock();
  private readonly canvas: HTMLCanvasElement;
  private readonly caption: HTMLElement;
  private readonly playButton: HTMLButtonElement;
  private readonly timeLabel: HTMLElement;
  private readonly fills: HTMLElement[] = [];
  private readonly sounds = new Map<string, HTMLAudioElement>();
  private voice: HTMLAudioElement | null = null;
  private voiceState: FilmVoiceState = 'silent';
  private soundOn = true;
  private volume = 1;
  private open = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly host: HowToFilmHost,
  ) {
    root.replaceChildren();
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'How to fly');

    const frame = element('div', 'hf-frame');
    this.canvas = element('canvas', 'hf-canvas');
    this.canvas.dataset.film = 'picture';
    this.canvas.addEventListener('click', () => {
      this.toggle();
    });
    this.caption = element('p', 'hf-caption');
    this.caption.dataset.film = 'caption';

    const bar = element('div', 'hf-bar');
    const button = (name: string, text: string, label: string, run: () => void) => {
      const node = element('button', 'hf-button', text);
      node.type = 'button';
      node.dataset.film = name;
      node.setAttribute('aria-label', label);
      node.addEventListener('click', run);
      return node;
    };
    this.playButton = button('play', '▶', 'Play', () => {
      this.toggle();
    });
    const track = element('div', 'hf-track');
    track.dataset.film = 'track';
    FILM.forEach((chapter, index) => {
      const part = element('button', 'hf-part');
      part.type = 'button';
      part.dataset.chapter = chapter.id;
      part.title = `${index + 1} · ${chapter.title}`;
      part.style.flexGrow = String(chapterLength(chapter));
      const fill = element('i', 'hf-fill');
      part.append(fill);
      part.addEventListener('click', (event) => {
        const box = part.getBoundingClientRect();
        const share = box.width > 0 ? (event.clientX - box.left) / box.width : 0;
        this.seek(index, share * chapterLength(chapter));
      });
      this.fills.push(fill);
      track.append(part);
    });
    this.timeLabel = element('span', 'hf-time');
    this.timeLabel.dataset.film = 'time';
    const close = button('close', 'Back to the menu', 'Back to the menu', () => {
      this.close();
    });
    close.classList.add('hf-close');
    bar.append(
      button('previous', '⏮', 'Chapter back', () => {
        this.step(-1);
      }),
      this.playButton,
      button('next', '⏭', 'Next chapter', () => {
        this.step(1);
      }),
      track,
      this.timeLabel,
      close,
    );
    const hint = element(
      'p',
      'wm-hint hf-hint',
      'Space plays and pauses · ← → chapters · Esc back to the menu · Voice: Roger, by ElevenLabs',
    );
    frame.append(this.canvas, this.caption, bar, hint);
    root.append(frame);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Opens the film at its start and plays it. */
  show(): void {
    if (this.open) {
      return;
    }
    this.open = true;
    this.root.hidden = false;
    this.clock.seek(0);
    this.host.onOpenChange(true);
    this.play();
    this.refresh();
  }

  close(): void {
    if (!this.open) {
      return;
    }
    this.open = false;
    this.clock.pause();
    this.stopVoice();
    this.root.hidden = true;
    this.host.onOpenChange(false);
  }

  /** Whether the voice may be heard, and how loud. */
  setSound(on: boolean, volume: number): void {
    this.volume = Math.min(Math.max(volume, 0), 1);
    if (this.voice) {
      this.voice.volume = this.volume;
    }
    if (on === this.soundOn) {
      return;
    }
    this.soundOn = on;
    if (!on) {
      this.stopVoice();
    } else if (this.open && this.clock.playing) {
      this.startVoice();
    }
  }

  play(): void {
    this.clock.play();
    this.startVoice();
    this.refresh();
  }

  pause(): void {
    this.clock.pause();
    this.stopVoice();
    this.refresh();
  }

  toggle(): void {
    if (this.clock.playing) {
      this.pause();
    } else {
      this.play();
    }
  }

  /** Goes to a chapter and a second of it; a film that plays goes on playing there. */
  seek(chapter: number, time = 0): void {
    this.clock.seek(chapter, time);
    if (this.clock.playing) {
      this.startVoice();
    }
    this.refresh();
  }

  /** A chapter on (1) or back (−1). */
  step(direction: 1 | -1): void {
    if (direction > 0) {
      this.clock.next();
    } else {
      this.clock.previous();
    }
    if (this.clock.playing) {
      this.startVoice();
    }
    this.refresh();
  }

  /**
   * Handles a key while the film is open.
   * @returns true when the film is open: no key goes anywhere else then
   */
  handleKey(code: string): boolean {
    if (!this.open) {
      return false;
    }
    if (code === 'Escape') {
      this.close();
    } else if (code === 'Space' || code === 'KeyK' || code === 'Enter') {
      this.toggle();
    } else if (code === 'ArrowRight') {
      this.step(1);
    } else if (code === 'ArrowLeft') {
      this.step(-1);
    } else if (code === 'Home') {
      this.seek(0);
    }
    return true;
  }

  /** Lets real time pass, and draws the moment. Called for every picture of the app. */
  update(seconds: number): void {
    if (!this.open) {
      return;
    }
    if (this.clock.playing) {
      const voice = this.voice;
      if (this.voiceState === 'playing' && voice && !voice.paused && !voice.ended) {
        this.clock.follow(voice.currentTime);
      }
      if (this.clock.advance(seconds)) {
        this.startVoice();
      }
      if (this.clock.ended) {
        this.stopVoice();
      }
    }
    this.refresh();
  }

  snapshot(): FilmSnapshot {
    const chapter = this.clock.current;
    return {
      open: this.open,
      chapter: this.clock.chapter,
      chapterId: chapter.id,
      time: this.clock.time,
      position: this.clock.position,
      duration: filmLength(),
      playing: this.clock.playing,
      ended: this.clock.ended,
      caption: lineAt(chapter, this.clock.time),
      voice: this.voiceState,
    };
  }

  /** The picture, the caption and the bar as the clock stands. */
  refresh(): void {
    if (!this.open) {
      return;
    }
    const clock = this.clock;
    const chapter = clock.current;
    const box = this.canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(Math.round(box.width * ratio), 2);
    const height = Math.max(Math.round((box.width * ratio * SHEET.height) / SHEET.width), 2);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const ctx = this.canvas.getContext('2d');
    if (ctx) {
      drawFilm(ctx, width, height, clock.chapter, clock.time);
    }
    const caption = lineAt(chapter, clock.time);
    if (this.caption.textContent !== caption) {
      this.caption.textContent = caption;
    }
    const state = clock.ended ? 'ended' : clock.playing ? 'playing' : 'paused';
    this.root.dataset.state = state;
    this.root.dataset.chapter = chapter.id;
    this.root.dataset.voice = this.voiceState;
    const sign = clock.playing ? '⏸' : clock.ended ? '↺' : '▶';
    if (this.playButton.textContent !== sign) {
      this.playButton.textContent = sign;
      this.playButton.setAttribute(
        'aria-label',
        clock.playing ? 'Pause' : clock.ended ? 'Play again' : 'Play',
      );
    }
    this.fills.forEach((fill, index) => {
      const share =
        index < clock.chapter
          ? 1
          : index > clock.chapter
            ? 0
            : clock.time / chapterLength(FILM[index] ?? chapter);
      fill.style.width = `${(Math.min(Math.max(share, 0), 1) * 100).toFixed(1)}%`;
    });
    const time = `${formatFilmTime(clock.position)} / ${formatFilmTime(filmLength())}`;
    if (this.timeLabel.textContent !== time) {
      this.timeLabel.textContent = time;
    }
  }

  /** Starts the voice of the chapter the clock is in, at the clock's second. */
  private startVoice(): void {
    this.stopVoice();
    const chapter = this.clock.current;
    if (!this.soundOn || this.clock.time >= chapter.seconds - 0.05) {
      return;
    }
    let sound = this.sounds.get(chapter.id);
    if (!sound) {
      // The site lives in a folder, so the address is relative to the page.
      sound = new Audio(`howto/${chapter.id}.mp3`);
      sound.preload = 'auto';
      this.sounds.set(chapter.id, sound);
    }
    const voice = sound;
    this.voice = voice;
    voice.volume = this.volume;
    try {
      voice.currentTime = this.clock.time;
    } catch {
      // Not loaded far enough to be moved: it plays from where it is and the clock follows.
    }
    voice.play().then(
      () => {
        if (this.voice === voice) {
          this.voiceState = 'playing';
        }
      },
      () => {
        // No file, no network, or the browser will not play yet: the film runs silent.
        if (this.voice === voice) {
          this.voiceState = 'failed';
        }
      },
    );
  }

  private stopVoice(): void {
    if (this.voice) {
      this.voice.pause();
      this.voice = null;
    }
    this.voiceState = 'silent';
  }
}
