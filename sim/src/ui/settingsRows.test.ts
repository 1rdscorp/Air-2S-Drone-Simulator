import { describe, expect, it } from 'vitest';
import {
  type ChoiceRow,
  formatShare,
  neighbourChoice,
  neighbourRow,
  type RangeRow,
  snappedValue,
  steppedValue,
} from './settingsRows';

const choice = (current: string): ChoiceRow => ({
  kind: 'choice',
  id: 'stick-mode',
  group: 'Controls',
  label: 'Stick mode',
  options: [
    { value: '1', label: 'Mode 1' },
    { value: '2', label: 'Mode 2' },
    { value: '3', label: 'Mode 3' },
  ],
  get: () => current,
  set: () => undefined,
});

const range = (current: number, step = 0.05): RangeRow => ({
  kind: 'range',
  id: 'volume',
  group: 'Sound',
  label: 'Volume',
  min: 0,
  max: 1,
  step,
  get: () => current,
  set: () => undefined,
  format: formatShare,
});

describe('the rows of the settings screen', () => {
  it('move a choice one to the side and stop at the ends', () => {
    expect(neighbourChoice(choice('2'), 1)).toBe('3');
    expect(neighbourChoice(choice('2'), -1)).toBe('1');
    expect(neighbourChoice(choice('3'), 1)).toBe('3');
    expect(neighbourChoice(choice('1'), -1)).toBe('1');
    // Something that is not offered counts as the first.
    expect(neighbourChoice(choice('9'), 1)).toBe('2');
  });

  it('move a slider by its own steps, without dust and within its ends', () => {
    expect(steppedValue(range(0.7), 1)).toBe(0.75);
    expect(steppedValue(range(0.7), -1)).toBe(0.65);
    expect(steppedValue(range(1), 1)).toBe(1);
    expect(steppedValue(range(0), -1)).toBe(0);
    // A number between two steps goes to a step.
    expect(steppedValue(range(0.72), 1)).toBe(0.75);
    let value = 0;
    for (let i = 0; i < 20; i++) {
      value = steppedValue(range(value), 1);
    }
    expect(value).toBe(1);
    expect(snappedValue({ ...range(0), min: 20, max: 500, step: 10 }, 123)).toBe(120);
    expect(snappedValue({ ...range(0), min: 20, max: 500, step: 10 }, 9000)).toBe(500);
  });

  it('move the highlight up and down without leaving the list', () => {
    expect(neighbourRow(5, 0, -1)).toBe(0);
    expect(neighbourRow(5, 0, 1)).toBe(1);
    expect(neighbourRow(5, 4, 1)).toBe(4);
    expect(neighbourRow(0, 0, 1)).toBe(0);
  });

  it('write a share as a percentage', () => {
    expect(formatShare(0.7)).toBe('70 %');
    expect(formatShare(0)).toBe('0 %');
  });
});
