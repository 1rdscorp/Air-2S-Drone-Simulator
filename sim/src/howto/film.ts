/**
 * The film "How to fly", as plain numbers and words: its chapters, what is said in each
 * and when, and the clock that says where the film is. The pictures are drawn from the
 * chapter and the time in it (`ui/howToDraw.ts`); the voice is one sound file a chapter
 * (`public/howto/<id>.mp3`), spoken by the voice "Roger" of ElevenLabs.
 */

/** One sentence of the narration and the second of its chapter it begins at. */
export interface FilmLine {
  at: number;
  text: string;
}

export type ChapterId =
  'welcome' | 'devices' | 'cable' | 'sticks' | 'takeoff' | 'flying' | 'camera' | 'home' | 'more';

export interface FilmChapter {
  id: ChapterId;
  /** The heading on the picture. */
  title: string;
  /** How long the voice speaks, in seconds: the length of the sound file. */
  seconds: number;
  /** The sentences, in order; they are the captions. */
  lines: readonly FilmLine[];
}

export const FILM_CHOSEN = {
  /** Seconds of quiet after the voice of a chapter, before the next one begins. */
  gap: 0.9,
  /** "Back" within this many seconds of a chapter's start goes to the chapter before. */
  backWithin: 2,
  /** The clock follows the voice when the two are further apart than this, in seconds. */
  drift: 0.3,
} as const;

/**
 * The chapters. The seconds and the starts of the sentences are measured from the sound
 * files; when a file is recorded again, measure again.
 */
export const FILM: readonly FilmChapter[] = [
  {
    id: 'welcome',
    title: 'Welcome',
    seconds: 14.21,
    lines: [
      { at: 0, text: 'Welcome to the Air 2S drone simulator.' },
      {
        at: 2.92,
        text: "In the next two minutes, I'll show you how to set up your controller, take off, fly, and bring the aircraft home in one piece.",
      },
      { at: 10.64, text: 'Nothing here can break, so relax and try everything.' },
    ],
  },
  {
    id: 'devices',
    title: 'What you can fly with',
    seconds: 19.07,
    lines: [
      { at: 0, text: 'You can fly with four things.' },
      { at: 2.32, text: 'The keyboard works right away.' },
      { at: 4.4, text: 'A gamepad works as soon as you press one of its buttons.' },
      {
        at: 7.76,
        text: 'A flight stick needs a short setup first: press J, and answer its questions.',
      },
      { at: 12.96, text: "And the Air 2S's own controller, the DJI RC-N1, flies by USB cable." },
    ],
  },
  {
    id: 'cable',
    title: 'The DJI controller by cable',
    seconds: 29.73,
    lines: [
      {
        at: 0,
        text: 'To fly with the DJI controller, switch the real drone off first, and leave it off.',
      },
      {
        at: 6.16,
        text: 'Switch the controller on, and connect the port on its bottom edge to your computer with a USB cable.',
      },
      { at: 12.64, text: 'Then press N in the simulator, and choose the DJI port from the list.' },
      {
        at: 17.8,
        text: 'This needs Chrome or Edge, and on Windows, the driver that comes with DJI Assistant 2.',
      },
      {
        at: 24.12,
        text: "The controller's buttons aren't sent over the cable, so you still take off with T on the keyboard.",
      },
    ],
  },
  {
    id: 'sticks',
    title: 'The two sticks',
    seconds: 17.79,
    lines: [
      { at: 0, text: 'Two sticks fly the aircraft.' },
      { at: 2.32, text: 'The left stick climbs and descends, and turns the nose left and right.' },
      { at: 6.96, text: 'The right stick flies forward and back, and slides left and right.' },
      {
        at: 11.28,
        text: 'On the keyboard, W, A, S and D are the left stick, and the arrow keys are the right one.',
      },
    ],
  },
  {
    id: 'takeoff',
    title: 'Taking off',
    seconds: 15.96,
    lines: [
      { at: 0, text: 'The aircraft starts on the ground with its motors off.' },
      {
        at: 3.6,
        text: 'Press T, and it starts the motors, climbs to about a metre, and hovers there.',
      },
      { at: 8.88, text: 'Let go of everything, and it simply stays put.' },
      { at: 12.16, text: 'The line at the bottom of the screen always tells you what comes next.' },
    ],
  },
  {
    id: 'flying',
    title: 'Flying',
    seconds: 19.23,
    lines: [
      { at: 0, text: 'Start gently.' },
      { at: 1.52, text: 'Push forward a little, then let go, and watch it brake by itself.' },
      { at: 6.24, text: 'There are three flight modes.' },
      { at: 8.16, text: 'Cine is slow and smooth.' },
      { at: 10.64, text: 'Normal is the everyday one.' },
      { at: 12.56, text: 'And Sport is fast, with the obstacle sensors switched off.' },
      { at: 16.64, text: 'Keys one, two and three choose them.' },
    ],
  },
  {
    id: 'camera',
    title: 'The camera',
    seconds: 17.32,
    lines: [
      { at: 0, text: 'The camera tilts with R and F, from level to straight down.' },
      {
        at: 4.96,
        text: 'V changes the view: from behind the aircraft, through its camera, or a free one.',
      },
      { at: 10.88, text: 'B takes a photo, and C starts and stops a video.' },
      { at: 14.96, text: 'Both are saved as ordinary files.' },
    ],
  },
  {
    id: 'home',
    title: 'Coming home',
    seconds: 16.27,
    lines: [
      { at: 0, text: "When you're done, press H." },
      {
        at: 2.4,
        text: 'The aircraft climbs, flies back to where it took off, and lands by itself.',
      },
      { at: 7.64, text: 'Or fly back yourself, and press T to land.' },
      {
        at: 11.36,
        text: 'Keep an eye on the battery: when it runs low, the aircraft comes home on its own.',
      },
    ],
  },
  {
    id: 'more',
    title: 'There is more',
    seconds: 17.08,
    lines: [
      { at: 0, text: "There's a lot more to find." },
      { at: 2.08, text: 'Six places to fly, from mountains to a city at night.' },
      { at: 6, text: 'Any time of day, and any weather.' },
      { at: 8.56, text: 'And six training missions with a score.' },
      { at: 11.2, text: 'Press Escape any time for the settings.' },
      { at: 13.68, text: 'Now pick Fly from the menu, and have a good flight.' },
    ],
  },
];

/** How long a chapter is on the screen: the voice and the quiet after it. */
export function chapterLength(chapter: Readonly<FilmChapter>): number {
  return chapter.seconds + FILM_CHOSEN.gap;
}

/** The length of the whole film in seconds. */
export function filmLength(film: readonly FilmChapter[] = FILM): number {
  return film.reduce((sum, chapter) => sum + chapterLength(chapter), 0);
}

/** The sentence that is spoken at a moment of a chapter. */
export function lineAt(chapter: Readonly<FilmChapter>, time: number): string {
  let text = chapter.lines[0]?.text ?? '';
  for (const line of chapter.lines) {
    if (line.at <= time) {
      text = line.text;
    }
  }
  return text;
}

/** A time as the bar shows it: 1:05. */
export function formatFilmTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * Where the film is: which chapter, how far into it, and whether it runs. It is told how
 * much time has passed and knows nothing of pictures or sound.
 */
export class FilmClock {
  /** The number of the chapter, from 0. */
  chapter = 0;
  /** Seconds into the chapter. */
  time = 0;
  playing = false;
  /** The last chapter has been played to its end. */
  ended = false;

  constructor(private readonly film: readonly FilmChapter[] = FILM) {}

  get current(): FilmChapter {
    return this.film[this.chapter] as FilmChapter;
  }

  /** Seconds from the start of the film. */
  get position(): number {
    let before = 0;
    for (let index = 0; index < this.chapter; index += 1) {
      before += chapterLength(this.film[index] as FilmChapter);
    }
    return before + this.time;
  }

  /** Runs; a film that has ended begins again. */
  play(): void {
    if (this.ended) {
      this.seek(0);
    }
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
  }

  /**
   * Lets time pass.
   * @returns true when another chapter has begun
   */
  advance(seconds: number): boolean {
    if (!this.playing || !(seconds > 0)) {
      return false;
    }
    this.time += seconds;
    const length = chapterLength(this.current);
    if (this.time < length) {
      return false;
    }
    if (this.chapter === this.film.length - 1) {
      this.time = length;
      this.playing = false;
      this.ended = true;
      return false;
    }
    this.chapter += 1;
    this.time = 0;
    return true;
  }

  /** Goes to a chapter, and to a second of it. */
  seek(chapter: number, time = 0): void {
    this.chapter = Math.min(Math.max(Math.round(chapter), 0), this.film.length - 1);
    this.time = Math.min(Math.max(time, 0), chapterLength(this.current));
    this.ended = false;
  }

  /** Goes to a second of the whole film. */
  seekPosition(position: number): void {
    let left = Math.max(position, 0);
    for (let index = 0; index < this.film.length; index += 1) {
      const length = chapterLength(this.film[index] as FilmChapter);
      if (left < length || index === this.film.length - 1) {
        this.seek(index, Math.min(left, length - 0.01));
        return;
      }
      left -= length;
    }
  }

  /** The next chapter; in the last one nothing changes. */
  next(): void {
    if (this.chapter < this.film.length - 1) {
      this.seek(this.chapter + 1);
    }
  }

  /** The start of this chapter, or of the one before when this one has only just begun. */
  previous(): void {
    this.seek(this.time <= FILM_CHOSEN.backWithin ? this.chapter - 1 : this.chapter);
  }

  /**
   * Follows the voice: where the sound file is, the clock is, unless the two agree.
   * @param voiceTime seconds into the chapter's sound file
   */
  follow(voiceTime: number): void {
    if (
      this.playing &&
      voiceTime < this.current.seconds &&
      Math.abs(voiceTime - this.time) > FILM_CHOSEN.drift
    ) {
      this.time = voiceTime;
    }
  }
}
