import { describe, expect, it } from 'vitest';
import {
  chapterLength,
  FILM,
  FILM_CHOSEN,
  FilmClock,
  filmLength,
  formatFilmTime,
  lineAt,
} from './film';

describe('the film', () => {
  it('has chapters with a name of their own, a length and sentences in order', () => {
    const ids = new Set(FILM.map((chapter) => chapter.id));
    expect(ids.size).toBe(FILM.length);
    for (const chapter of FILM) {
      expect(chapter.seconds).toBeGreaterThan(5);
      expect(chapter.lines[0]?.at).toBe(0);
      let last = -1;
      for (const line of chapter.lines) {
        expect(line.at).toBeGreaterThan(last);
        expect(line.at).toBeLessThan(chapter.seconds);
        expect(line.text.length).toBeGreaterThan(5);
        last = line.at;
      }
    }
  });

  it('is between two and four minutes long', () => {
    expect(filmLength()).toBeGreaterThan(120);
    expect(filmLength()).toBeLessThan(240);
  });

  it('says the sentence of the moment', () => {
    const chapter = FILM[0]!;
    expect(lineAt(chapter, 0)).toBe(chapter.lines[0]!.text);
    expect(lineAt(chapter, chapter.lines[1]!.at + 0.1)).toBe(chapter.lines[1]!.text);
    expect(lineAt(chapter, 999)).toBe(chapter.lines.at(-1)!.text);
  });

  it('shows a time as minutes and seconds', () => {
    expect(formatFilmTime(0)).toBe('0:00');
    expect(formatFilmTime(65.9)).toBe('1:05');
    expect(formatFilmTime(-3)).toBe('0:00');
  });
});

describe('the clock of the film', () => {
  it('stands still until it is played', () => {
    const clock = new FilmClock();
    expect(clock.advance(5)).toBe(false);
    expect(clock.time).toBe(0);
    clock.play();
    clock.advance(5);
    expect(clock.time).toBe(5);
  });

  it('goes on to the next chapter after the quiet at the end of one', () => {
    const clock = new FilmClock();
    clock.play();
    expect(clock.advance(FILM[0]!.seconds + FILM_CHOSEN.gap / 2)).toBe(false);
    expect(clock.chapter).toBe(0);
    expect(clock.advance(FILM_CHOSEN.gap)).toBe(true);
    expect(clock.chapter).toBe(1);
    expect(clock.time).toBe(0);
  });

  it('ends after the last chapter and begins again when played', () => {
    const clock = new FilmClock();
    clock.seek(FILM.length - 1);
    clock.play();
    clock.advance(1000);
    expect(clock.ended).toBe(true);
    expect(clock.playing).toBe(false);
    expect(clock.position).toBeCloseTo(filmLength(), 5);
    clock.play();
    expect(clock.chapter).toBe(0);
    expect(clock.time).toBe(0);
    expect(clock.ended).toBe(false);
  });

  it('goes to a chapter, and keeps within the film', () => {
    const clock = new FilmClock();
    clock.seek(3, 4);
    expect(clock.chapter).toBe(3);
    expect(clock.time).toBe(4);
    clock.seek(99);
    expect(clock.chapter).toBe(FILM.length - 1);
    clock.seek(-2);
    expect(clock.chapter).toBe(0);
  });

  it('goes to a second of the whole film', () => {
    const clock = new FilmClock();
    const first = chapterLength(FILM[0]!);
    clock.seekPosition(first + 3);
    expect(clock.chapter).toBe(1);
    expect(clock.time).toBeCloseTo(3, 5);
    expect(clock.position).toBeCloseTo(first + 3, 5);
    clock.seekPosition(99999);
    expect(clock.chapter).toBe(FILM.length - 1);
  });

  it('steps a chapter on, and back to the start of this one or the one before', () => {
    const clock = new FilmClock();
    clock.next();
    expect(clock.chapter).toBe(1);
    clock.seek(1, 6);
    clock.previous();
    expect(clock.chapter).toBe(1);
    expect(clock.time).toBe(0);
    clock.previous();
    expect(clock.chapter).toBe(0);
    clock.seek(FILM.length - 1);
    clock.next();
    expect(clock.chapter).toBe(FILM.length - 1);
  });

  it('follows the voice when the two have come apart', () => {
    const clock = new FilmClock();
    clock.play();
    clock.advance(3);
    clock.follow(3.1);
    expect(clock.time).toBe(3);
    clock.follow(2.2);
    expect(clock.time).toBe(2.2);
    // In the quiet after the voice the clock runs by itself.
    clock.advance(FILM[0]!.seconds - 2.2 + FILM_CHOSEN.gap / 2);
    expect(clock.chapter).toBe(0);
    const time = clock.time;
    clock.follow(FILM[0]!.seconds);
    expect(clock.time).toBe(time);
  });
});
