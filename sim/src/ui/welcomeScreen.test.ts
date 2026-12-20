import { describe, expect, it } from 'vitest';
import { welcomeKey } from './welcomeScreen';

describe('keys on the welcome screen', () => {
  it('chooses a line with the arrows, round the ends', () => {
    expect(welcomeKey('ArrowDown', 0, 6)).toEqual({ highlight: 1, run: null });
    expect(welcomeKey('ArrowDown', 5, 6)).toEqual({ highlight: 0, run: null });
    expect(welcomeKey('ArrowUp', 0, 6)).toEqual({ highlight: 5, run: null });
  });

  it('takes the highlighted line with Enter', () => {
    expect(welcomeKey('Enter', 2, 6)).toEqual({ highlight: 2, run: 2 });
    expect(welcomeKey('NumpadEnter', 0, 6)).toEqual({ highlight: 0, run: 0 });
  });

  it('takes a line by its number', () => {
    expect(welcomeKey('Digit1', 3, 6)).toEqual({ highlight: 0, run: 0 });
    expect(welcomeKey('Digit6', 0, 6)).toEqual({ highlight: 5, run: 5 });
    expect(welcomeKey('Numpad4', 0, 6)).toEqual({ highlight: 3, run: 3 });
  });

  it('leaves everything as it is for a number without a line and for any other key', () => {
    expect(welcomeKey('Digit7', 2, 6)).toEqual({ highlight: 2, run: null });
    expect(welcomeKey('KeyT', 2, 6)).toEqual({ highlight: 2, run: null });
    expect(welcomeKey('Escape', 2, 6)).toEqual({ highlight: 2, run: null });
  });
});
